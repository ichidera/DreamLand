import { useEffect, useMemo, useState } from 'react';
import type { PlotGeometry } from '../../domain/survey/traverse';
import type { LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import type { VisionItem } from '../../domain/vision/types';
import {
  downloadBlob,
  exportFileName,
  renderPlotPng,
  type ExportInput,
} from '../export/export-image';
import type { CameraAngles, PlotViewMode } from '../plot-view/projection/project';
import { Notice } from '../../ui/Notice';
import { ModalShell } from '../../ui/ModalShell';
import { buildShareSummary } from './share';
import './share.css';

type ShareNavigator = Navigator & {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
};

type RenderState =
  | { status: 'rendering' }
  | { status: 'ready'; blob: Blob; url: string }
  | { status: 'error'; message: string };

export interface ShareDialogProps {
  plotName: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  viewMode: PlotViewMode;
  cameraAngles?: CameraAngles;
  shapeNote?: string | null;
  onClose: () => void;
}

/**
 * Local sharing: render the PNG sheet in this browser, offer it to the device
 * Web Share sheet when files are supported, always allow a PNG download, and
 * provide a copyable plain-text summary. Nothing is uploaded.
 */
export function ShareDialog({
  plotName,
  geometry,
  items,
  fit,
  unit,
  viewMode,
  cameraAngles,
  shapeNote = null,
  onClose,
}: ShareDialogProps) {
  const safeName = plotName.trim() || 'My plot';
  const exportInput = useMemo<ExportInput>(
    () => ({ plotName: safeName, geometry, items, fit, unit, viewMode, cameraAngles, shapeNote }),
    [safeName, geometry, items, fit, unit, viewMode, cameraAngles, shapeNote],
  );
  const filename = useMemo(() => exportFileName(safeName), [safeName]);
  const summary = useMemo(
    () =>
      buildShareSummary({
        plotName: safeName,
        fit,
        itemCount: items.length,
        unit,
        viewMode,
      }),
    [safeName, fit, items.length, unit, viewMode],
  );
  const [renderState, setRenderState] = useState<RenderState>({ status: 'rendering' });
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let previewUrl: string | null = null;
    setRenderState({ status: 'rendering' });
    renderPlotPng(exportInput)
      .then((blob) => {
        if (cancelled) return;
        previewUrl = URL.createObjectURL(blob);
        setRenderState({ status: 'ready', blob, url: previewUrl });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setRenderState({
          status: 'error',
          message:
            error instanceof Error && error.message
              ? error.message
              : 'The image could not be created in this browser.',
        });
      });
    return () => {
      cancelled = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [exportInput]);

  const blob = renderState.status === 'ready' ? renderState.blob : null;
  const canNativeShare = useMemo(() => {
    if (!blob) return false;
    const nav = typeof navigator === 'undefined' ? null : (navigator as ShareNavigator);
    if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
    try {
      return nav.canShare({ files: [new File([blob], filename, { type: 'image/png' })] });
    } catch {
      return false;
    }
  }, [blob, filename]);

  const handleDownload = () => {
    if (!blob) return;
    downloadBlob(blob, filename);
    setActionMessage('PNG downloaded on this device.');
  };

  const handleNativeShare = async () => {
    if (!blob) return;
    const nav = navigator as ShareNavigator;
    if (!nav.share) return;
    setBusy(true);
    setActionMessage(null);
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      await nav.share({
        files: [file],
        title: `${safeName} — DreamLand`,
        text: summary,
      });
      setActionMessage('Shared from this device.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setActionMessage('Sharing cancelled — nothing was sent.');
      } else {
        downloadBlob(blob, filename);
        setActionMessage('Native sharing was not available, so the PNG was downloaded instead.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopySummary = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard is not available.');
      await navigator.clipboard.writeText(summary);
      setActionMessage('Summary copied — paste it into any message.');
    } catch {
      setActionMessage('Could not copy automatically — select the summary text and copy it.');
    }
  };

  return (
    <ModalShell
      onClose={onClose}
      labelledBy="share-dialog-title"
      className="share-modal"
      testId="share-dialog"
    >
      <header className="share-head">
        <div>
          <p className="eyebrow">Local share</p>
          <h2 id="share-dialog-title">Share this layout</h2>
          <p className="share-sub">
            Nothing is uploaded. The image and summary are created in this browser on your device.
          </p>
        </div>
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close share dialog"
          data-testid="share-close"
          autoFocus
        >
          ×
        </button>
      </header>

      <div className="share-layout">
        <div className="share-preview-panel">
          <div className="share-preview-frame">
            {renderState.status === 'rendering' && (
              <p className="share-preview-placeholder" role="status">
                Preparing the PNG on this device…
              </p>
            )}
            {renderState.status === 'error' && (
              <p className="share-preview-placeholder is-error" role="alert">
                {renderState.message} You can still copy the summary.
              </p>
            )}
            {renderState.status === 'ready' && (
              <img
                src={renderState.url}
                alt={`Shareable PNG sheet preview for ${safeName}`}
                data-testid="share-preview-image"
              />
            )}
          </div>
          <p className="share-preview-note">
            PNG sheet · 2400 × 1650 · includes the boundary notice
          </p>
          {shapeNote && (
            <p className="share-preview-note share-shape-note" data-testid="share-shape-note">
              {shapeNote}
            </p>
          )}
        </div>

        <div className="share-copy-panel">
          <div>
            <h3>Image and summary</h3>
            <p className="share-copy-sub">
              Use your device&apos;s share sheet when it supports images, download the PNG, or copy
              the plain-text summary into a message.
            </p>
          </div>
          <label className="field share-summary-field">
            <span>Privacy-safe summary</span>
            <textarea
              className="input share-summary-text"
              value={summary}
              readOnly
              rows={12}
              spellCheck={false}
              data-testid="share-summary"
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <div className="share-actions">
            {blob && canNativeShare && (
              <button
                type="button"
                className="btn primary"
                onClick={() => void handleNativeShare()}
                disabled={busy}
                data-testid="share-native"
              >
                Share image…
              </button>
            )}
            {blob && (
              <button
                type="button"
                className={canNativeShare ? 'btn ghost' : 'btn primary'}
                onClick={handleDownload}
                disabled={busy}
                data-testid="share-download"
              >
                Download PNG
              </button>
            )}
            <button
              type="button"
              className="btn ghost"
              onClick={() => void handleCopySummary()}
              data-testid="share-copy-summary"
            >
              Copy summary
            </button>
          </div>
          {actionMessage && (
            <p className="share-status" role="status" data-testid="share-status">
              {actionMessage}
            </p>
          )}
        </div>
      </div>

      <footer className="share-foot">
        <Notice />
        <button type="button" className="btn ghost" onClick={onClose}>
          Close
        </button>
      </footer>
    </ModalShell>
  );
}
