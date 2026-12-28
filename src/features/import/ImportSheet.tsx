import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { uid } from '../../domain/shared/ids';
import type { SurveyDraft } from '../../domain/survey/draft';
import type { NormalizedBox, ReadingCandidate } from '../../domain/survey/import/candidates';
import {
  CAPTURE_WARNING_LABELS,
  type CaptureAssessment,
  type CaptureCondition,
} from '../../domain/survey/import/capture-quality';
import { cropLikelyTooSmall } from '../../domain/survey/import/crop';
import { prepForCaptureCondition } from '../../domain/survey/import/prep';
import type { SurveyReading } from '../../domain/survey/import/reading';
import { readingToDraft } from '../../domain/survey/import/reading-to-draft';
import { cornerLabel } from '../../domain/survey/labels';
import { parseNumberInput, type LengthUnit } from '../../domain/units/units';
import { Notice } from '../../ui/Notice';
import { CorrectionsPanel } from './CorrectionsPanel';
import {
  ImportImageStage,
  type ImportReadMode,
  type ImportReadStatus,
} from './ImportImageStage';
import { ImportTargets } from './ImportTargets';
import {
  candidateValueError,
  correctionFieldFor,
  describeTarget,
  isCompatible,
  sameTarget,
  targetKey,
  type AssignTarget,
  type SideRow,
} from './assignment';
import { makeCandidateCrop, recordCorrection } from './corrections';
import { LegalLinks } from '../legal/LegalLinks';
import { CORRECTION_STORAGE_FAILURE_MESSAGE } from '../../ui/storageMessages';
import { assessLoadedImage } from './reader/capture';
import { createCropReader, type CropReader } from './reader/crop-ocr';
import { isAcceptedImage, readPlanFromBitmap, type ReadProgress } from './reader/ocr';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const INITIAL_SIDE_COUNT = 4;
const LOW_CONFIDENCE = 55;
const MAX_LOW_CONFIDENCE_NOTES = 5;
const MAX_PLOT_NAME = 80;
const READ_ERROR_FALLBACK = 'The photo could not be read. Try a sharper, well-lit image — or type the measurements instead.';
const CROP_READ_ERROR_FALLBACK =
  'The selected box could not be read. Try a slightly larger box, zoom in, or type the value instead.';
const CROP_TOO_SMALL_MESSAGE =
  'This crop is too small to read reliably. Zoom in or retake the photo so the number is larger — or type the value in the form instead.';
const CROP_EMPTY_MESSAGE =
  'No clear value was read in that box. Try a slightly larger box, zoom in, or type the value in the form instead.';
const FLASH_DURATION_MS = 3200;

interface ImportSheetProps {
  onClose: () => void;
  onApply: (draft: SurveyDraft, flags: string[]) => void;
}

function createInitialRows(): SideRow[] {
  return Array.from({ length: INITIAL_SIDE_COUNT }, () => ({ id: uid('side') }));
}

function defaultPlotName(fileName: string): string {
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || 'Imported plot').slice(0, MAX_PLOT_NAME);
}

function makeAssignmentMap(
  assignments: Record<string, AssignTarget>,
  candidateById: Map<string, ReadingCandidate>,
): Map<string, ReadingCandidate> {
  const map = new Map<string, ReadingCandidate>();
  for (const [candidateId, target] of Object.entries(assignments)) {
    const candidate = candidateById.get(candidateId);
    if (candidate) map.set(targetKey(target), candidate);
  }
  return map;
}

export function ImportSheet({ onClose, onApply }: ImportSheetProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [captureAssessment, setCaptureAssessment] = useState<CaptureAssessment | null>(null);
  const [fileName, setFileName] = useState('');
  const [plotName, setPlotName] = useState('');
  const [status, setStatus] = useState<ImportReadStatus>('idle');
  const [readMode, setReadMode] = useState<ImportReadMode>(null);
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ReadingCandidate[]>([]);
  const [unit, setUnit] = useState<LengthUnit>('m');
  const [unitTouched, setUnitTouched] = useState(false);
  const [rows, setRows] = useState<SideRow[]>(createInitialRows);
  const [assignments, setAssignments] = useState<Record<string, AssignTarget>>({});
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [armedTarget, setArmedTarget] = useState<AssignTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [correctionRevision, setCorrectionRevision] = useState(0);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [correctionStorageError, setCorrectionStorageError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const chooseButtonRef = useRef<HTMLButtonElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const fileRef = useRef<File | null>(null);
  const cropReaderRef = useRef<CropReader | null>(null);
  const captureConditionRef = useRef<CaptureCondition | null>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const bitmapPromiseRef = useRef<Promise<ImageBitmap> | null>(null);
  const sessionRef = useRef(0);
  const loggedCorrectionsRef = useRef<Set<string>>(new Set());
  const flashTimerRef = useRef<number | null>(null);

  const disposeBitmaps = () => {
    const pending = bitmapPromiseRef.current;
    bitmapPromiseRef.current = null;
    if (pending) {
      void pending
        .then((bitmap) => bitmap.close())
        .catch(() => undefined);
    }
    if (bitmapRef.current) {
      bitmapRef.current.close();
      bitmapRef.current = null;
    }
  };

  const disposeCropReader = () => {
    const reader = cropReaderRef.current;
    cropReaderRef.current = null;
    if (reader) void reader.close();
  };

  const disposeImageSession = () => {
    sessionRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    disposeCropReader();
    disposeBitmaps();
  };

  const openBitmap = async (file: File, session: number): Promise<ImageBitmap> => {
    if (bitmapRef.current) return bitmapRef.current;
    if (!bitmapPromiseRef.current) {
      bitmapPromiseRef.current = createImageBitmap(file, { imageOrientation: 'from-image' });
    }
    const pending = bitmapPromiseRef.current;
    try {
      const bitmap = await pending;
      if (sessionRef.current !== session) {
        bitmap.close();
        const superseded = new Error('Reading was cancelled.');
        superseded.name = 'AbortError';
        throw superseded;
      }
      if (bitmapPromiseRef.current === pending) {
        bitmapPromiseRef.current = null;
        bitmapRef.current = bitmap;
      }
      return bitmap;
    } catch (error) {
      if (bitmapPromiseRef.current === pending) bitmapPromiseRef.current = null;
      throw error;
    }
  };

  const candidateById = useMemo(
    () => new Map(candidates.map((candidate) => [candidate.id, candidate])),
    [candidates],
  );
  const handleImageSize = useCallback(() => {
    const image = imageRef.current;
    const session = sessionRef.current;
    if (!image) {
      captureConditionRef.current = null;
      setCaptureAssessment(null);
      return;
    }
    try {
      const assessment = assessLoadedImage(image);
      if (sessionRef.current !== session) return;
      const nextCondition = assessment.detectedCondition;
      if (captureConditionRef.current !== nextCondition) {
        captureConditionRef.current = nextCondition;
        const existingReader = cropReaderRef.current;
        cropReaderRef.current = null;
        if (existingReader) void existingReader.close();
      }
      setCaptureAssessment(assessment);
    } catch {
      if (sessionRef.current !== session) return;
      captureConditionRef.current = null;
      setCaptureAssessment(null);
    }
  }, []);
  const assignmentByTarget = useMemo(
    () => makeAssignmentMap(assignments, candidateById),
    [assignments, candidateById],
  );
  const selectedCandidate = selectedCandidateId ? candidateById.get(selectedCandidateId) ?? null : null;
  const selectedError = selectedCandidate ? candidateValueError(selectedCandidate) : null;
  const assignmentCount = Object.keys(assignments).length;
  const invalidAssigned = useMemo(
    () => [...assignmentByTarget.values()].some((candidate) => candidateValueError(candidate) !== null),
    [assignmentByTarget],
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(
    () => () => {
      sessionRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      if (cropReaderRef.current) {
        void cropReaderRef.current.close();
        cropReaderRef.current = null;
      }
      const pending = bitmapPromiseRef.current;
      bitmapPromiseRef.current = null;
      if (pending) void pending.then((bitmap) => bitmap.close()).catch(() => undefined);
      if (bitmapRef.current) {
        bitmapRef.current.close();
        bitmapRef.current = null;
      }
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
        imageUrlRef.current = null;
      }
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!imageUrl) chooseButtonRef.current?.focus();
  }, [imageUrl]);

  const showSavedFlash = () => {
    setSavedFlash('Correction saved on this device.');
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setSavedFlash(null);
      flashTimerRef.current = null;
    }, FLASH_DURATION_MS);
  };

  const logCorrection = (candidate: ReadingCandidate, target: AssignTarget, silent = false) => {
    const field = correctionFieldFor(target);
    const edited = candidate.text.trim() !== candidate.originalText.trim();
    const reclassified =
      field === 'bearing'
        ? candidate.kind !== 'bearing'
        : field === 'area'
          ? candidate.kind !== 'area'
          : candidate.kind !== 'distance';
    if (!edited && !reclassified) return;
    const key = `${candidate.id}:${field}`;
    if (loggedCorrectionsRef.current.has(key)) return;
    const image = imageRef.current;
    const crop =
      image && image.complete && image.naturalWidth > 0
        ? makeCandidateCrop(image, image.naturalWidth, image.naturalHeight, candidate.bbox)
        : null;
    const result = recordCorrection({
      field,
      beforeText: candidate.originalText,
      afterText: candidate.text,
      units: unit,
      confidence: candidate.confidence,
      cropDataUrl: crop,
    });
    if (result.status === 'storage-error') {
      setCorrectionStorageError(CORRECTION_STORAGE_FAILURE_MESSAGE);
      setSavedFlash(null);
      return;
    }
    loggedCorrectionsRef.current.add(key);
    if (result.status === 'saved') {
      setCorrectionStorageError(null);
      if (!silent) {
        setCorrectionRevision((revision) => revision + 1);
        showSavedFlash();
      }
    }
  };

  const resetReadOutputs = () => {
    setCandidates([]);
    setAssignments({});
    setSelectedCandidateId(null);
    setArmedTarget(null);
    setNotice(null);
    setInfoMessage(null);
    setReadError(null);
    setProgress(null);
    setReadMode(null);
    loggedCorrectionsRef.current.clear();
  };

  const runCropRead = async (box: NormalizedBox) => {
    const file = fileRef.current;
    if (!file) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const session = sessionRef.current;
    setSavedFlash(null);
    setNotice(null);
    setInfoMessage(null);
    setReadError(null);
    setSelectedCandidateId(null);
    setStatus('reading');
    setReadMode('crop');
    setProgress({ phase: 'preparing', message: 'Preparing the selected box on this device…', progress: null });
    try {
      const bitmap = await openBitmap(file, session);
      if (controller.signal.aborted || sessionRef.current !== session) return;
      if (!cropReaderRef.current) {
        cropReaderRef.current = createCropReader({
          prep: prepForCaptureCondition(captureConditionRef.current),
        });
      }
      const result = await cropReaderRef.current.read(bitmap, box, {
        signal: controller.signal,
        onProgress: (next) => {
          if (!controller.signal.aborted && sessionRef.current === session) setProgress(next);
        },
      });
      if (controller.signal.aborted || sessionRef.current !== session) return;
      const candidate = result.candidate;
      setStatus('ready');
      setReadMode(null);
      setProgress(null);
      if (!candidate) {
        const tooSmall = cropLikelyTooSmall(box, bitmap.width, bitmap.height);
        setInfoMessage(tooSmall ? CROP_TOO_SMALL_MESSAGE : CROP_EMPTY_MESSAGE);
        return;
      }
      setCandidates((previous) => [...previous, candidate]);
      if (candidate.unitHint && !unitTouched) {
        setUnit(candidate.unitHint);
        setUnitTouched(true);
      }
      if (armedTarget && isCompatible(candidate, armedTarget) && candidateValueError(candidate) === null) {
        const targetDescription = describeTarget(armedTarget, rows);
        tryAssign(candidate, armedTarget);
        setInfoMessage(`Read “${candidate.text}” from the selected box and filled ${targetDescription}. Check it against the plan.`);
        return;
      }
      setSelectedCandidateId(candidate.id);
      if (armedTarget) {
        const wantsBearing = armedTarget.kind === 'side' && armedTarget.field === 'bearing';
        setArmedTarget(null);
        setNotice(
          wantsBearing
            ? 'That reading is a number, so it cannot fill a bearing column. Tap a distance or the stated area for it.'
            : 'That reading is a bearing, so it only fits a bearing column. Tap a bearing target for it.',
        );
      } else {
        setInfoMessage(`Read “${candidate.text}” from the selected box. Check it, then tap its field.`);
      }
    } catch (error) {
      if (controller.signal.aborted || sessionRef.current !== session) return;
      if (error instanceof Error && error.name === 'AbortError') return;
      setStatus('error');
      setReadMode(null);
      setProgress(null);
      setReadError(error instanceof Error && error.message ? error.message : CROP_READ_ERROR_FALLBACK);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const runWholeRead = async () => {
    const file = fileRef.current;
    if (!file) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const session = sessionRef.current;
    resetReadOutputs();
    setSavedFlash(null);
    setStatus('reading');
    setReadMode('whole');
    setProgress({ phase: 'preparing', message: 'Preparing your photo on this device…', progress: null });
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (controller.signal.aborted || sessionRef.current !== session) return;
      const result = await readPlanFromBitmap(bitmap, {
        signal: controller.signal,
        onProgress: (next) => {
          if (!controller.signal.aborted && sessionRef.current === session) setProgress(next);
        },
      });
      if (controller.signal.aborted || sessionRef.current !== session) return;
      setCandidates(result.candidates);
      setStatus('ready');
      setReadMode(null);
      setProgress(null);
      if (result.unitGuess) {
        setUnit(result.unitGuess);
        setUnitTouched(true);
      }
      if (result.empty) {
        setInfoMessage(
          'The experimental whole-page read found no values on this photo. Draw a box around one number instead, or type the measurements.',
        );
      } else if (result.rotationDeg !== 0) {
        setInfoMessage(
          `Whole-page read (experimental) treated the photo as rotated ${result.rotationDeg}°. Check each highlighted value — or draw a box around a value it missed.`,
        );
      } else {
        setInfoMessage(
          `Whole-page read (experimental) found ${result.candidates.length} reading${result.candidates.length === 1 ? '' : 's'}. It often misses values on real plans — draw a box around any value it missed.`,
        );
      }
    } catch (error) {
      if (controller.signal.aborted || sessionRef.current !== session) return;
      if (error instanceof Error && error.name === 'AbortError') return;
      setStatus('error');
      setReadMode(null);
      setProgress(null);
      setReadError(error instanceof Error && error.message ? error.message : READ_ERROR_FALLBACK);
    } finally {
      bitmap?.close();
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const handleFile = (file: File | null | undefined) => {
    if (!file) return;
    if (!isAcceptedImage(file)) {
      setFileError('Choose a JPG, PNG, WebP or BMP photo or scan of a plan.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('That photo is larger than 25 MB. Try a smaller photo or scan.');
      return;
    }
    setFileError(null);
    setReadError(null);
    disposeImageSession();
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    const url = URL.createObjectURL(file);
    imageUrlRef.current = url;
    fileRef.current = file;
    setImageUrl(url);
    captureConditionRef.current = null;
    setCaptureAssessment(null);
    setFileName(file.name);
    setPlotName(defaultPlotName(file.name));
    setRows(createInitialRows());
    setAssignments({});
    setUnit('m');
    setUnitTouched(false);
    setSavedFlash(null);
    setStatus('idle');
    resetReadOutputs();
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    handleFile(file);
  };

  const openFilePicker = () => fileInputRef.current?.click();

  const handleLoadSample = async () => {
    setFileError(null);
    setSampleLoading(true);
    try {
      const base = import.meta.env.BASE_URL || '/';
      const normalizedBase = base.endsWith('/') ? base : `${base}/`;
      const response = await fetch(`${normalizedBase}sample-plans/sample-survey-plan.png`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      handleFile(new File([blob], 'synthetic-sample-plan.png', { type: 'image/png' }));
    } catch {
      setFileError('The synthetic sample plan could not be loaded. Choose a photo from this device instead.');
    } finally {
      setSampleLoading(false);
    }
  };

  const handleWholeRead = () => {
    if (fileRef.current) void runWholeRead();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    handleFile(event.dataTransfer.files?.[0]);
  };

  const handleChipClick = (candidate: ReadingCandidate) => {
    setSavedFlash(null);
    if (armedTarget) {
      if (isCompatible(candidate, armedTarget) && candidateValueError(candidate) === null) {
        tryAssign(candidate, armedTarget);
        return;
      }
      const wantsBearing = armedTarget.kind === 'side' && armedTarget.field === 'bearing';
      setArmedTarget(null);
      setSelectedCandidateId(candidate.id);
      if (!isCompatible(candidate, armedTarget)) {
        setNotice(
          wantsBearing
            ? 'That reading is a number, so it cannot fill a bearing column. Tap a distance or the stated area for it.'
            : 'That reading is a bearing, so it only fits a bearing column. Tap a bearing target for it.',
        );
      } else {
        setNotice(null);
      }
      return;
    }
    setNotice(null);
    setSelectedCandidateId((previous) => (previous === candidate.id ? null : candidate.id));
  };

  const handleTargetClick = (target: AssignTarget) => {
    setSavedFlash(null);
    if (selectedCandidate) {
      tryAssign(selectedCandidate, target);
      return;
    }
    setNotice(null);
    setArmedTarget((previous) => (sameTarget(previous, target) ? null : target));
  };

  const tryAssign = (candidate: ReadingCandidate, target: AssignTarget) => {
    setInfoMessage(null);
    const error = candidateValueError(candidate);
    if (error) {
      setNotice(`Fix this value before assigning it: ${error}`);
      setSelectedCandidateId(candidate.id);
      setArmedTarget(null);
      return;
    }
    if (!isCompatible(candidate, target)) {
      setNotice(
        target.kind === 'side' && target.field === 'bearing'
          ? 'That reading is a number. A bearing column needs a bearing.'
          : 'That reading is a bearing. Pick a bearing column instead.',
      );
      setSelectedCandidateId(candidate.id);
      setArmedTarget(null);
      return;
    }
    logCorrection(candidate, target);
    const newKey = targetKey(target);
    setAssignments((previous) => {
      const next: Record<string, AssignTarget> = {};
      for (const [candidateId, existingTarget] of Object.entries(previous)) {
        if (candidateId === candidate.id) continue;
        if (targetKey(existingTarget) === newKey) continue;
        next[candidateId] = existingTarget;
      }
      next[candidate.id] = target;
      return next;
    });
    if (candidate.unitHint && !unitTouched) {
      setUnit(candidate.unitHint);
      setUnitTouched(true);
    }
    setSelectedCandidateId(null);
    setArmedTarget(null);
    setNotice(null);
  };

  const handleClearTarget = (target: AssignTarget) => {
    const key = targetKey(target);
    setAssignments((previous) => {
      const next: Record<string, AssignTarget> = {};
      for (const [candidateId, existingTarget] of Object.entries(previous)) {
        if (targetKey(existingTarget) !== key) next[candidateId] = existingTarget;
      }
      return next;
    });
    setArmedTarget((previous) => (sameTarget(previous, target) ? null : previous));
    setNotice(null);
    setSavedFlash(null);
  };

  const handleCandidateTextChange = (text: string) => {
    if (!selectedCandidateId) return;
    setCandidates((previous) =>
      previous.map((candidate) => (candidate.id === selectedCandidateId ? { ...candidate, text } : candidate)),
    );
    setNotice(null);
    setSavedFlash(null);
  };

  const handleUnitChange = (next: LengthUnit) => {
    setUnit(next);
    setUnitTouched(true);
    setNotice(null);
  };

  const handleAddRow = () => {
    setRows((previous) => [...previous, { id: uid('side') }]);
    setNotice(null);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((previous) => (previous.length <= 1 ? previous : previous.filter((row) => row.id !== rowId)));
    setAssignments((previous) => {
      const next: Record<string, AssignTarget> = {};
      for (const [candidateId, target] of Object.entries(previous)) {
        if (target.kind === 'side' && target.rowId === rowId) continue;
        next[candidateId] = target;
      }
      return next;
    });
    setArmedTarget((previous) =>
      previous?.kind === 'side' && previous.rowId === rowId ? null : previous,
    );
    setNotice(null);
  };

  const buildReading = (): SurveyReading => {
    const sides: SurveyReading['sides'] = [];
    rows.forEach((row, index) => {
      const distance = assignmentByTarget.get(
        targetKey({ kind: 'side', rowId: row.id, field: 'distance' }),
      );
      const bearing = assignmentByTarget.get(
        targetKey({ kind: 'side', rowId: row.id, field: 'bearing' }),
      );
      if (!distance && !bearing) return;
      const from = cornerLabel(index);
      const to = rows.length > 1 ? cornerLabel((index + 1) % rows.length) : '';
      sides.push({
        label: `${from}${to}` || `Side ${index + 1}`,
        distance: distance ? parseNumberInput(distance.text) : null,
        bearing: bearing ? bearing.text.trim() : '',
      });
    });
    const area = assignmentByTarget.get('area');
    const notes: string[] = [];
    for (const [candidateId, target] of Object.entries(assignments)) {
      if (notes.length >= MAX_LOW_CONFIDENCE_NOTES) break;
      const candidate = candidateById.get(candidateId);
      if (!candidate || candidate.confidence >= LOW_CONFIDENCE) continue;
      notes.push(
        `"${candidate.text}" (${describeTarget(target, rows)}) was read with low confidence (${Math.round(
          candidate.confidence,
        )}%). Check it against the plan.`,
      );
    }
    return {
      surveyTitle: plotName.trim() || defaultPlotName(fileName) || 'Imported plot',
      units: unit,
      statedArea: area ? parseNumberInput(area.text) : null,
      sides,
      trees: [],
      boundaryBox: { minX: null, minY: null, maxX: null, maxY: null },
      notes,
    };
  };

  const handleApply = () => {
    if (status === 'reading' || assignmentCount === 0 || invalidAssigned) return;
    for (const [candidateId, target] of Object.entries(assignments)) {
      const candidate = candidateById.get(candidateId);
      if (candidate) logCorrection(candidate, target, true);
    }
    const { draft, flags } = readingToDraft(buildReading());
    // Even a clean read is still OCR: keep one plain review reminder above any specific flags.
    onApply(draft, [
      'Read from a photo on this device. Check every measurement against your plan before relying on it.',
      ...flags,
    ]);
  };

  const applyDisabled = status === 'reading' || assignmentCount === 0 || invalidAssigned;
  const photoStatusLabel =
    status === 'reading'
      ? readMode === 'crop'
        ? 'Reading the selected box…'
        : 'Reading the whole photo…'
      : status === 'error'
        ? 'Could not finish reading'
        : candidates.length > 0
          ? `${candidates.length} reading${candidates.length === 1 ? '' : 's'} highlighted`
          : 'Draw a box around one value';

  const footerHint = !imageUrl
    ? 'Choose a photo to start — or type the measurements instead.'
    : status === 'reading'
      ? readMode === 'crop'
        ? 'Reading only the selected box on this device…'
        : 'Reading the whole photo on this device…'
      : assignmentCount === 0
        ? candidates.length > 0
          ? 'Choose a highlighted reading and tap its field to assign it.'
          : 'Draw a box around one value on the photo to read it.'
        : invalidAssigned
          ? 'An assigned value is not valid — tap its chip to fix it.'
          : 'You can still edit every number in the form afterwards.';

  return (
    <div className="import-overlay">
      <div
        ref={dialogRef}
        className="import-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        tabIndex={-1}
        data-testid="import-dialog"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/bmp"
          hidden
          aria-label="Choose a survey plan photo"
          onChange={handleFileInput}
          tabIndex={-1}
          data-testid="import-file-input"
        />

        <header className="import-header">
          <div>
            <p className="eyebrow">Experimental photo import · on this device</p>
            <div className="import-title-row">
              <h2 id="import-title">Read a survey photo</h2>
              <span className="experimental-badge">Experimental</span>
            </div>
            <p className="import-sub">
              Photo import is experimental and is not a dependable time-saver yet. Draw a box around one number or
              bearing — the reader looks only at that crop. You tap to assign it and check every value yourself. Your
              photo stays in this browser.
            </p>
          </div>
          <button
            type="button"
            className="import-close"
            onClick={onClose}
            aria-label="Close photo import"
            data-testid="import-close"
          >
            ×
          </button>
        </header>

        {imageUrl ? (
          <>
            <div className="import-body import-body--work">
              <section className="import-left" aria-label="Survey photo and highlighted readings">
                <div className="import-photo-bar">
                  <div className="import-photo-meta">
                    <strong title={fileName}>{fileName}</strong>
                    {photoStatusLabel && (
                      <span className={`import-status ${status === 'error' ? 'is-error' : ''}`.trim()}>
                        {status === 'reading' && <span className="import-status-dot" aria-hidden="true" />}
                        {photoStatusLabel}
                      </span>
                    )}
                  </div>
                  <div className="import-photo-actions">
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={openFilePicker}
                      data-testid="import-choose-another"
                    >
                      Choose another photo
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={handleWholeRead}
                      disabled={status === 'reading'}
                      title="Secondary fallback: scans the whole photo and often misses values"
                      data-testid="import-read-again"
                    >
                      Try whole-page read (experimental)
                    </button>
                  </div>
                </div>

                {fileError && (
                  <p className="import-alert" role="alert">
                    {fileError}
                  </p>
                )}
                {readError && (
                  <p className="import-alert" role="alert" data-testid="import-read-error">
                    {readError}
                  </p>
                )}
                {captureAssessment && captureAssessment.warnings.length > 0 && (
                  <div
                    className={`import-capture-warning ${captureAssessment.retakeRecommended ? 'is-severe' : ''}`.trim()}
                    role={captureAssessment.retakeRecommended ? 'alert' : 'status'}
                    data-testid="import-capture-warning"
                  >
                    <div className="import-capture-heading">
                      <strong>
                        {captureAssessment.retakeRecommended
                          ? 'Retake this photo before reading'
                          : 'Photo quality warning'}
                      </strong>
                      {captureAssessment.retakeRecommended && (
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={openFilePicker}
                          data-testid="import-retake"
                        >
                          Retake photo
                        </button>
                      )}
                    </div>
                    <p className="import-capture-note">
                      {captureAssessment.retakeRecommended
                        ? 'A severe quality problem may make numbers unreliable. Retake the photo if you can — you can still try reading this one.'
                        : 'This photo may be harder to read. Check each reading against the plan.'}
                    </p>
                    <ul className="import-capture-list">
                      {captureAssessment.warnings.map((warning) => (
                        <li
                          key={warning.code}
                          className={warning.severity === 'severe' ? 'is-severe' : undefined}
                          data-testid={`import-capture-${warning.code}`}
                        >
                          <strong>{CAPTURE_WARNING_LABELS[warning.code]}:</strong> {warning.message}
                          {warning.severity === 'severe' ? ' Retake recommended.' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {infoMessage && status !== 'reading' && (
                  <p className="import-info" role="status" data-testid="import-info">
                    {infoMessage}
                  </p>
                )}

                <ImportImageStage
                  imageUrl={imageUrl}
                  fileName={fileName}
                  status={status}
                  readMode={readMode}
                  candidates={candidates}
                  assignments={assignments}
                  selectedCandidateId={selectedCandidateId}
                  progress={progress}
                  imageRef={imageRef}
                  onChipClick={handleChipClick}
                  onReadCrop={(box) => {
                    void runCropRead(box);
                  }}
                  onImageSize={handleImageSize}
                />

                {candidates.length > 0 && (
                  <p className="import-legend" aria-hidden="true">
                    <span>
                      <em className="kind-bearing">B</em> bearing
                    </span>
                    <span>
                      <em className="kind-number">#</em> number
                    </span>
                    <span>
                      <em className="kind-area">A</em> area
                    </span>
                    <span className="import-legend-note">Tap a chip to pick it up · draw another box for the next value</span>
                  </p>
                )}
              </section>

              <section className="import-right" aria-label="Assign readings to fields">
                <ImportTargets
                  rows={rows}
                  assignmentByTarget={assignmentByTarget}
                  selectedCandidate={selectedCandidate}
                  selectedError={selectedError}
                  armedTarget={armedTarget}
                  notice={notice}
                  unit={unit}
                  unitTouched={unitTouched}
                  plotName={plotName}
                  onPlotNameChange={setPlotName}
                  onTargetClick={handleTargetClick}
                  onClearTarget={handleClearTarget}
                  onCandidateTextChange={handleCandidateTextChange}
                  onClearSelection={() => {
                    setSelectedCandidateId(null);
                    setNotice(null);
                  }}
                  onAddRow={handleAddRow}
                  onRemoveRow={handleRemoveRow}
                  onUnitChange={handleUnitChange}
                />

                <CorrectionsPanel revision={correctionRevision} />
                {savedFlash && (
                  <p className="import-saved" role="status" data-testid="import-saved-flash">
                    {savedFlash}
                  </p>
                )}
                {correctionStorageError && (
                  <p className="import-storage-error" role="alert" data-testid="correction-storage-error">
                    {correctionStorageError}
                  </p>
                )}
              </section>
            </div>
          </>
        ) : (
          <div className="import-body">
            <div className="import-empty">
              <div
                className={`import-drop ${dragging ? 'is-dragging' : ''}`.trim()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
              >
                <span className="import-drop-icon" aria-hidden="true">
                  <svg width="44" height="44" viewBox="0 0 48 48" fill="none" focusable="false">
                    <rect x="7" y="6" width="34" height="36" rx="4" stroke="currentColor" strokeWidth="2" />
                    <path d="M14 31l7-8 5 5 4-4 5 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="18" cy="16" r="3" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </span>
                <h3>Drop a survey plan here</h3>
                <p>Or choose a photo or scan from this device. Photo import is experimental.</p>
                <button
                  ref={chooseButtonRef}
                  type="button"
                  className="btn primary"
                  onClick={openFilePicker}
                  data-testid="import-choose-photo"
                >
                  Choose a photo
                </button>
                <button
                  type="button"
                  className="import-sample-button"
                  onClick={handleLoadSample}
                  disabled={sampleLoading}
                  data-testid="import-sample"
                >
                  {sampleLoading ? 'Loading the synthetic sample…' : 'Or try the synthetic sample plan'}
                </button>
                <small>JPG, PNG, WebP or BMP · up to 25 MB · nothing is uploaded</small>
                {fileError && (
                  <p className="import-alert" role="alert">
                    {fileError}
                  </p>
                )}
              </div>

              <aside className="import-empty-notes">
                <h3>How import works</h3>
                <ol>
                  <li>
                    <strong>Prepare the photo</strong> Your browser brightens it on this device. Nothing is sent over
                    the network.
                  </li>
                  <li>
                    <strong>Draw a box around one value</strong> The experimental reader looks only at that small crop,
                    trying a few rotations and scaling it up. It does not scan the whole plan automatically.
                  </li>
                  <li>
                    <strong>You assign it</strong> Tap the reading, then its row or field. Correct any misread value.
                    The plan stays beside the table and can be zoomed to check.
                  </li>
                  <li>
                    <strong>Checks still run</strong> Closure, area comparison and fit checks work exactly as they do
                    for typed measurements.
                  </li>
                </ol>
                <h3>Capture tips</h3>
                <ul>
                  <li>Hold the phone flat above the plan.</li>
                  <li>Use even light and avoid glare or shadows.</li>
                  <li>Fill the frame with the plan.</li>
                  <li>Or photograph the plan in sections so the numbers are large.</li>
                </ul>
                <h3>What to expect</h3>
                <p>
                  Photo import is <strong>experimental</strong> and not a dependable time-saver yet. On eight real plans,
                  the owner-selected crop reader read 15/47 distances, 7/47 complete bearings and 11/13 stated areas
                  exactly, so check every value. Clean, large print works best; handwriting, stamps, folds, split labels
                  and tilted photos may read poorly. Every number can be corrected, and you can always type the
                  measurements instead.
                </p>
              </aside>
            </div>
          </div>
        )}

        <Notice />

        <footer className="import-footer">
          <div className="import-footer-left">
            <button type="button" className="btn ghost" onClick={onClose}>
              Type measurements instead
            </button>
            <span className="import-footer-hint" data-testid="import-footer-hint">
              {footerHint}
            </span>
          </div>
          <div className="import-footer-right">
            <span className="import-footer-private">
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <rect x="3" y="7" width="10" height="7" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              Photo stays on this device
            </span>
            <button
              type="button"
              className="btn primary"
              onClick={handleApply}
              disabled={applyDisabled}
              data-testid="import-apply"
            >
              Use these numbers <span aria-hidden="true">→</span>
            </button>
          </div>
          <LegalLinks className="import-footer-legal" includeContribution={false} />
        </footer>
      </div>
    </div>
  );
}
