# OCR evaluation — local photo reader

This report records how accurately DreamLand's on-device photo reader extracts printed survey-plan values. All sample plans, extracted candidates, owner-box coordinates and the manual ground truth stayed in gitignored local folders; this report contains only privacy-safe aggregate counts, timings and findings. No plan images, names, addresses, registration details, bearings, distances or areas are reproduced here.

> Photo import is **experimental** and proposes readings only. Every reading still has to be assigned and checked by the owner, and boundaries remain for visualization only — confirm them with a licensed surveyor.

## Capture checks, condition detection, prep ablation, gate, real-photo set and recognizer spike (v0.6.0 follow-up, experimental)

This follow-up adds on-load capture quality checks, capture-condition detection, a switchable non-generative photo-prep pipeline with conditional steps, full lighting-set ablations, a capture-gate evaluation, a separately reported local real-photo-style test set and a local alternative-recognizer spike. The local benchmark script (`npm run eval:ocr`, `scripts/ocr-eval.mjs`) runs the real on-device reader in a local headless browser on every evaluated plan and every simulated owner box. Plan images, ground-truth values, crop coordinates and detailed per-box readings remain in gitignored local storage (`.scratch/ocr-eval/` and the existing gitignored local plan corpus); only aggregate counts are published here. No external request is made.

**Scoring.** The same eight evaluated plans and 107 simulated owner boxes from the crop evaluation are used. For each field type: **exact** matches within `1e-6` (for bearings, after converting the complete bearing to decimal degrees); **near** is a non-exact reading within 1% for distances/areas or 1° for bearings; **wrong** is a non-blank reading outside the near window; **blank** is no candidate; **wrong + high confidence** is any non-exact, non-blank reading with confidence at or above **80%** (including near-misses, the stricter guardrail used to keep prep steps). **High-confidence total** counts non-blank readings at or above 80%; **high-confidence correct** counts the exact ones among them (so high-confidence total minus high-confidence correct includes near-misses and wrong readings). Every table reports those two columns.

**Capture checks and conditional prep.** `capture-quality.ts` now also measures `illuminationRange` (spread of the 90th-percentile paper brightness across a 4×4 grid) and `textSkewDegrees` (projection-profile skew of dark ink pixels from −15° to +15°), exposes them from `capture.ts`/`assessLoadedImage`, and assigns one dominant condition per image (`detectCaptureCondition`). Priority order is **shadowed** (illumination range ≥ 80), **angled** (absolute text skew ≥ 4°), **dim** (mean luminance ≤ 165 and luminance standard deviation ≤ 60), **bright** (mean luminance ≥ 220 with clipped highlights under 5%) and **far** (long edge ≤ 1200 px). The existing blur, exposure, glare and size warnings and the severe-finding retake prompt are unchanged. `prepForCaptureCondition` maps detected conditions to conditional prep: shadowed enables background flattening + CLAHE; far enables background flattening; bright, dim and angled leave every step off. `DEFAULT_PREP_PIPELINE` remains the all-off default, and the crop reader is created only with the condition-mapped steps for the loaded photo. No new runtime dependency, model or external request was added.

**Original-scan prep ablation (all steps off by default).** Each prep step is added alone to a baseline with every step off, in the pipeline order perspective/deskew from page corners → background flattening → adaptive threshold or CLAHE → plain bilinear upscale. A step is kept only when it raises total exact matches **and** does not raise wrong-with-high-confidence readings versus baseline.

| Setup / condition | Field | Total | Exact | Near | Wrong | Blank | Wrong + high confidence | High-confidence total | High-confidence correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline (all off) | Distance | 47 | 15 (31.9%) | 2 | 8 | 22 | 0 | 4 | 4 |
| Baseline (all off) | Bearing | 47 | 7 (14.9%) | 0 | 14 | 26 | 0 | 2 | 2 |
| Baseline (all off) | Area | 13 | 11 (84.6%) | 0 | 2 | 0 | 0 | 7 | 7 |
| Baseline (all off) | **total** | **107** | **33 (30.8%)** | **2** | **24** | **48** | **0** | **13** | **13** |
| Perspective / deskew | Distance | 47 | 15 (31.9%) | 2 | 8 | 22 | 0 | 4 | 4 |
| Perspective / deskew | Bearing | 47 | 7 (14.9%) | 0 | 14 | 26 | 0 | 2 | 2 |
| Perspective / deskew | Area | 13 | 11 (84.6%) | 0 | 2 | 0 | 0 | 7 | 7 |
| Perspective / deskew | **total** | **107** | **33 (30.8%)** | **2** | **24** | **48** | **0** | **13** | **13** |
| Background flattening | Distance | 47 | 17 (36.2%) | 2 | 11 | 17 | 0 | 6 | 6 |
| Background flattening | Bearing | 47 | 6 (12.8%) | 0 | 17 | 24 | 0 | 2 | 2 |
| Background flattening | Area | 13 | 10 (76.9%) | 0 | 2 | 1 | 0 | 7 | 7 |
| Background flattening | **total** | **107** | **33 (30.8%)** | **2** | **30** | **42** | **0** | **15** | **15** |
| Adaptive threshold | Distance | 47 | 7 (14.9%) | 1 | 12 | 27 | 0 | 4 | 4 |
| Adaptive threshold | Bearing | 47 | 5 (10.6%) | 0 | 11 | 31 | 1 | 3 | 2 |
| Adaptive threshold | Area | 13 | 8 (61.5%) | 0 | 3 | 2 | 0 | 3 | 3 |
| Adaptive threshold | **total** | **107** | **20 (18.7%)** | **1** | **26** | **60** | **1** | **10** | **9** |
| CLAHE | Distance | 47 | 22 (46.8%) | 2 | 6 | 17 | 0 | 7 | 7 |
| CLAHE | Bearing | 47 | 5 (10.6%) | 0 | 18 | 24 | 1 | 3 | 2 |
| CLAHE | Area | 13 | 8 (61.5%) | 0 | 3 | 2 | 0 | 6 | 6 |
| CLAHE | **total** | **107** | **35 (32.7%)** | **2** | **27** | **43** | **1** | **16** | **15** |
| Plain 2x upscale | Distance | 47 | 15 (31.9%) | 2 | 9 | 21 | 2 | 11 | 9 |
| Plain 2x upscale | Bearing | 47 | 5 (10.6%) | 0 | 21 | 21 | 3 | 6 | 3 |
| Plain 2x upscale | Area | 13 | 9 (69.2%) | 0 | 2 | 2 | 0 | 4 | 4 |
| Plain 2x upscale | **total** | **107** | **29 (27.1%)** | **2** | **32** | **44** | **5** | **21** | **16** |

**Retained original prep steps: none.** Perspective/deskew was unchanged on these already straight scans. Background flattening kept total exact matches at 33 but raised wrong readings from 24 to 30 (still 0 wrong at high confidence). Adaptive threshold fell to 20 exact and added one high-confidence error. CLAHE raised exact matches by 2 (33 → 35) but added one wrong-with-high-confidence reading, so the guardrail drops it. Plain 2x upscale fell to 29 exact and added five wrong-with-high-confidence readings. `DEFAULT_PREP_PIPELINE` therefore keeps every step off; only the condition-specific mapping below turns steps on.

**Lighting stress set and full ablation matrix.** The same eight plans and 107 boxes were transformed synthetically from the original scans and reported separately: **bright** (brightness 1.35, contrast 0.95), **dim** (brightness 0.55), **shadowed** (diagonal black gradient fading to transparent), **angled** (8° rotation at 86% scale on a neutral background) and **far** (55% resolution). Boxes were remapped through each transform. These are synthetic stress conditions, not real photographs. Every prep step was re-run on every condition; each row below scores all 107 boxes for that condition. `WrongHC` is wrong with confidence ≥ 80; `Hi-conf total` is non-blank readings at or above 80% and `Hi-conf correct` is the exact ones among them.

| Condition | Setup | Total | Exact | Near | Wrong | Blank | WrongHC | Hi-conf total | Hi-conf correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | Baseline (all off) | 107 | 33 (30.8%) | 2 | 24 | 48 | 0 | 13 | 13 |
| Original | Perspective / deskew | 107 | 33 (30.8%) | 2 | 24 | 48 | 0 | 13 | 13 |
| Original | Background flattening | 107 | 33 (30.8%) | 2 | 30 | 42 | 0 | 15 | 15 |
| Original | Adaptive threshold | 107 | 20 (18.7%) | 1 | 26 | 60 | 1 | 10 | 9 |
| Original | CLAHE | 107 | 35 (32.7%) | 2 | 27 | 43 | 1 | 16 | 15 |
| Original | Plain 2x upscale | 107 | 29 (27.1%) | 2 | 32 | 44 | 5 | 21 | 16 |
| Bright | Baseline (all off) | 107 | 28 (26.2%) | 2 | 29 | 48 | 1 | 12 | 11 |
| Bright | Perspective / deskew | 107 | 28 (26.2%) | 2 | 29 | 48 | 1 | 12 | 11 |
| Bright | Background flattening | 107 | 27 (25.2%) | 0 | 29 | 51 | 1 | 12 | 11 |
| Bright | Adaptive threshold | 107 | 14 (13.1%) | 3 | 24 | 66 | 3 | 12 | 9 |
| Bright | CLAHE | 107 | 30 (28.0%) | 0 | 28 | 49 | 2 | 14 | 12 |
| Bright | Plain 2x upscale | 107 | 24 (22.4%) | 1 | 22 | 60 | 0 | 13 | 13 |
| Dim | Baseline (all off) | 107 | 0 (0.0%) | 0 | 0 | 107 | 0 | 0 | 0 |
| Dim | Perspective / deskew | 107 | 0 (0.0%) | 0 | 0 | 107 | 0 | 0 | 0 |
| Dim | Background flattening | 107 | 8 (7.5%) | 0 | 13 | 86 | 1 | 3 | 2 |
| Dim | Adaptive threshold | 107 | 0 (0.0%) | 0 | 3 | 104 | 0 | 0 | 0 |
| Dim | CLAHE | 107 | 0 (0.0%) | 0 | 0 | 107 | 0 | 0 | 0 |
| Dim | Plain 2x upscale | 107 | 0 (0.0%) | 0 | 0 | 107 | 0 | 0 | 0 |
| Shadowed | Baseline (all off) | 107 | 11 (10.3%) | 1 | 5 | 90 | 1 | 6 | 5 |
| Shadowed | Perspective / deskew | 107 | 3 (2.8%) | 0 | 6 | 98 | 1 | 1 | 0 |
| Shadowed | Background flattening | 107 | 20 (18.7%) | 1 | 22 | 64 | 1 | 9 | 8 |
| Shadowed | Adaptive threshold | 107 | 11 (10.3%) | 1 | 25 | 70 | 3 | 7 | 4 |
| Shadowed | CLAHE | 107 | 18 (16.8%) | 1 | 11 | 77 | 1 | 10 | 9 |
| Shadowed | Plain 2x upscale | 107 | 9 (8.4%) | 1 | 6 | 91 | 0 | 6 | 6 |
| Angled | Baseline (all off) | 107 | 14 (13.1%) | 1 | 36 | 56 | 2 | 7 | 5 |
| Angled | Perspective / deskew | 107 | 7 (6.5%) | 0 | 36 | 64 | 2 | 5 | 3 |
| Angled | Background flattening | 107 | 11 (10.3%) | 2 | 30 | 64 | 3 | 8 | 5 |
| Angled | Adaptive threshold | 107 | 6 (5.6%) | 0 | 38 | 63 | 2 | 5 | 3 |
| Angled | CLAHE | 107 | 8 (7.5%) | 0 | 31 | 68 | 4 | 9 | 5 |
| Angled | Plain 2x upscale | 107 | 10 (9.3%) | 1 | 32 | 64 | 2 | 8 | 6 |
| Far | Baseline (all off) | 107 | 7 (6.5%) | 0 | 10 | 90 | 0 | 3 | 3 |
| Far | Perspective / deskew | 107 | 7 (6.5%) | 0 | 10 | 90 | 0 | 3 | 3 |
| Far | Background flattening | 107 | 11 (10.3%) | 0 | 12 | 84 | 0 | 4 | 4 |
| Far | Adaptive threshold | 107 | 1 (0.9%) | 2 | 16 | 88 | 0 | 1 | 1 |
| Far | CLAHE | 107 | 5 (4.7%) | 0 | 9 | 93 | 0 | 2 | 2 |
| Far | Plain 2x upscale | 107 | 5 (4.7%) | 0 | 5 | 97 | 0 | 1 | 1 |

**Lighting findings.** Bright scans lose about a quarter of exact matches (33 → 28) and have one high-confidence error; shadowed scans fall to 11/107 (6 high-confidence readings, 5 correct); angled scans fall to 14/107 (7 high-confidence, 5 correct); far plans fall to 7/107 (3 high-confidence, all correct). The dim synthetic condition produced only blank candidates because the darkened crops fell below the reader's usable range.

**Conditional prep decisions.** A step is enabled for a condition only when its single-step ablation raises exact matches versus that condition's baseline without raising wrong-with-high-confidence readings. Under that rule:

- **Shadowed:** background flattening qualifies (+9 exact, 11 → 20; WrongHC stays 1) and CLAHE qualifies (+7 exact, 11 → 18; WrongHC stays 1), so shadowed enables both in pipeline order (background flattening then CLAHE).
- **Far:** background flattening qualifies (+4 exact, 7 → 11; WrongHC stays 0), so far enables background flattening only. Perspective ties baseline, CLAHE/upscale fall to 5, adaptive threshold falls to 1.
- **Bright:** no step qualifies. CLAHE gains 2 exact but raises WrongHC 1 → 2; background flattening loses 1 exact; perspective ties; adaptive threshold and upscale lose exact matches.
- **Dim:** background flattening gains 8 exact (0 → 8) but raises WrongHC 0 → 1, so it fails the guardrail; every other step gains no exact matches.
- **Angled:** no step qualifies. All steps lose exact matches versus 14; perspective falls to 7, and background flattening/CLAHE also raise WrongHC.

The combined conditional reader was then run on all conditions through the same condition detector:

| Condition | Exact | Near | Wrong | Blank | WrongHC | Hi-conf total | Hi-conf correct |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 32 (29.9%) | 2 | 24 | 49 | 0 | 14 | 14 |
| Bright | 28 (26.2%) | 2 | 29 | 48 | 1 | 12 | 11 |
| Dim | 0 (0.0%) | 0 | 0 | 107 | 0 | 0 | 0 |
| Shadowed | 16 (15.0%) | 3 | 13 | 75 | 1 | 7 | 6 |
| Angled | 14 (13.1%) | 1 | 36 | 56 | 2 | 7 | 5 |
| Far | 11 (10.3%) | 0 | 12 | 84 | 0 | 4 | 4 |

The combined shadowed pipeline scores 16/107 exact, +5 over its 11/107 baseline, with WrongHC unchanged at 1; it recovers less than either single step alone because the two steps overlap in which shadowed/background labels they rescue, but it still satisfies the guardrail and keeps both individually helpful steps conditional on the detected shadowed condition. Far's conditional pipeline matches its single-step result at 11/107 (+4). Bright, dim and angled are unchanged from their baselines because no step qualified. Original conditional scores 32/107 versus 33/107 baseline (-1 exact, WrongHC 0 both): four small original scans have long edges at or below 1200 px and are detected as **far**, so they receive background flattening even though the scans are unmodified; the detector cannot distinguish a small original scan from a downscaled far photo by size alone. This small trade-off is reported rather than hidden, and `DEFAULT_PREP_PIPELINE` still has every step off.

**Capture gate evaluation.** The lighting set has 40 images (8 plans × 5 conditions). An image is **passing** only when every one of its evaluated ground-truth boxes is an exact match; **failing** means at least one box misses. Using the final conditional reader's outcomes, 39 images fail and 1 passes. Several possible gate definitions were compared; recall is the share of failing images flagged, and false-alarm share is the share of flagged images that read correctly (the one passing image):

| Gate definition | Flagged images | Flagged failing | Flagged passing | Recall of failing | False-alarm share of flagged |
| --- | ---: | ---: | ---: | ---: | ---: |
| Retake prompt (`retakeRecommended`, severe finding) | 10 | 9 | 1 | 23.1% | 10.0% |
| Any quality warning (`warnings.length > 0`) | 29 | 28 | 1 | 71.8% | 3.4% |
| Detected capture condition (`detectedCondition !== null`) | 40 | 39 | 1 | 100.0% | 2.5% |
| Any warning or detected condition | 40 | 39 | 1 | 100.0% | 2.5% |

The severe-only retake prompt is intentionally narrow and catches fewer than a quarter of failing lighting images; the full advisory warning gate catches 28 of 39 with one false alarm; condition detection flags every lighting image because every lighting transform meets one condition threshold, giving 100% recall with the sole passing image (a bright scan) still flagged as a condition. The gate is advisory and never blocks a reading.

**Real-photo test set (local camera-simulated, reported separately).** The bench supports a separate local manifest at `.scratch/ocr-eval/real-photos/manifest.json` (override with `--photo-set=...`; all assets must stay inside gitignored `.scratch/ocr-eval/`). Because no physical camera is available in this environment, the set is a clearly labelled **camera-simulated** test set, not authentic camera photographs: three synthetic vector survey-plan sheets rendered on paper, warped onto a desk scene with a homography and lit as 12 JPEGs (four lighting scenes per sheet: daylight, warm-lamp, shadowed and dim-glare) with glare, noise and JPEG compression; boxes were mapped through the same homography. It contains 60 ground-truth boxes and everything stays local. Baseline (all off) and conditional readers were scored separately with the same metrics:

| Scene | Reader | Total | Exact | Near | Wrong | Blank | WrongHC | Hi-conf total | Hi-conf correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Daylight | Baseline | 15 | 9 (60.0%) | 1 | 1 | 4 | 0 | 6 | 6 |
| Daylight | Conditional | 15 | 9 (60.0%) | 1 | 1 | 4 | 0 | 6 | 6 |
| Warm lamp | Baseline | 15 | 8 (53.3%) | 0 | 3 | 4 | 0 | 5 | 5 |
| Warm lamp | Conditional | 15 | 8 (53.3%) | 0 | 3 | 4 | 0 | 5 | 5 |
| Shadowed | Baseline | 15 | 6 (40.0%) | 0 | 0 | 9 | 0 | 5 | 5 |
| Shadowed | Conditional | 15 | 7 (46.7%) | 0 | 3 | 5 | 0 | 5 | 5 |
| Dim-glare | Baseline | 15 | 0 (0.0%) | 0 | 0 | 15 | 0 | 0 | 0 |
| Dim-glare | Conditional | 15 | 1 (6.7%) | 0 | 4 | 10 | 0 | 0 | 0 |
| **Overall** | **Baseline** | **60** | **23 (38.3%)** | **1** | **4** | **32** | **0** | **16** | **16** |
| **Overall** | **Conditional** | **60** | **25 (41.7%)** | **1** | **11** | **23** | **0** | **16** | **16** |

| Reader | Field | Total | Exact | Near | Wrong | Blank | WrongHC | Hi-conf total | Hi-conf correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | Distance | 24 | 14 (58.3%) | 0 | 1 | 9 | 0 | 13 | 13 |
| Baseline | Bearing | 24 | 9 (37.5%) | 1 | 3 | 11 | 0 | 3 | 3 |
| Baseline | Area | 12 | 0 (0.0%) | 0 | 0 | 12 | 0 | 0 | 0 |
| Conditional | Distance | 24 | 16 (66.7%) | 0 | 6 | 2 | 0 | 13 | 13 |
| Conditional | Bearing | 24 | 9 (37.5%) | 1 | 5 | 9 | 0 | 3 | 3 |
| Conditional | Area | 12 | 0 (0.0%) | 0 | 0 | 12 | 0 | 0 | 0 |

**Real-photo findings and limits.** Baseline reads 23/60 exact (38.3%) with all 16 high-confidence readings correct and 0 WrongHC; conditional reads 25/60 (41.7%) with the same 16 high-confidence readings all correct and 0 WrongHC. The gain is only +1 in shadowed and +1 in dim-glare, while Wrong rises from 4 to 11 and Blank falls 32 → 23; daylight and warm-lamp are unchanged. The detector labels six photos as shadowed (the three shadowed and three dim-glare scenes) and leaves six unlabelled (daylight and warm-lamp), after thresholds were calibrated to avoid treating moderate warm-lamp gradient variation as a shadow. All 12 areas are blank and these sheets use simpler synthetic layouts than real plans. This set is a local pipeline sanity check only: it is camera-simulated, not hand-held phone photography, and no claim of real-camera accuracy is made.

**Alternative local browser recognizer spike (not shipped).** One alternative local ONNX/WASM recognizer — Guten OCR browser (`@gutenye/ocr-browser` 1.4.9 with PP-OCRv4 ONNX Runtime Web) — was installed and bundled only under gitignored `.scratch/ocr-eval/spike/guten/`, run against the same 107 original crops, then passed through the same DreamLand candidate normalization/selection and scoring rules (a spike only; no runtime dependency, bundle or network request was added to the app). The table below compares it with the Tesseract baseline on the same boxes; Guten rows are normalized-candidate results, not shipped defaults.

| Recognizer | Field | Exact | Near | Wrong | Blank | WrongHC | Hi-conf total | Hi-conf correct |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tesseract baseline | Distance | 15 / 47 | 2 | 8 | 22 | 0 | 4 | 4 |
| Guten spike (normalized) | Distance | 19 / 47 | 3 | 4 | 21 | 5 | 24 | 19 |
| Tesseract baseline | Bearing | 7 / 47 | 0 | 14 | 26 | 0 | 2 | 2 |
| Guten spike (normalized) | Bearing | 3 / 47 | 0 | 14 | 30 | 12 | 14 | 2 |
| Tesseract baseline | Area | 11 / 13 | 0 | 2 | 0 | 0 | 7 | 7 |
| Guten spike (normalized) | Area | 12 / 13 | 0 | 0 | 1 | 0 | 12 | 12 |
| **Tesseract baseline** | **Total** | **33 / 107 (30.8%)** | **2** | **24** | **48** | **0** | **13** | **13** |
| **Guten spike (normalized)** | **Total** | **34 / 107 (31.8%)** | **3** | **18** | **52** | **17** | **50** | **33** |

Guten's normalized output edges Tesseract by one exact match overall (34 vs 33), mostly from distances (19 vs 15) and areas (12 vs 11), but complete bearings are much worse (3 vs 7), it returns more blanks (52 vs 48), and critically it has **17 wrong-with-high-confidence readings** (50 high-confidence readings, only 33 correct) versus Tesseract's 0 wrong-high-confidence (13 of 13 correct). It therefore violates the project's guardrail and is not shipped. Before app normalization/candidate selection, Guten's highest-confidence raw line per crop scored 5 exact, 0 near, 76 wrong, 26 blank, 62 WrongHC, 66 high-confidence with 4 correct — showing that most of the spike's improvement came from multi-line extraction plus DreamLand's parser rather than raw top-line accuracy.

**On-load checks and tests.** When a photo loads, the app analyses a bounded local copy for blur (Laplacian variance), exposure (256-bin luminance histogram mean/spread), glare (clipped highlight share, with normal white page background excluded), image size, illumination range and text skew. Each concern and condition threshold is a named constant in `capture-quality.ts`; synthetic-image unit tests cover the metrics, condition priority, blur/exposure/glare/size warnings and retake behaviour, and `prep.test.ts` covers each prep step, pipeline switches, the conditional mapping and the all-off default. Detailed per-box results, stress transforms, photo-set images, ground truth and spike assets stayed only in gitignored `.scratch/ocr-eval/`.

## Current crop reader (v0.4.0 + follow-up, experimental)

The primary photo-import path now asks the owner to draw a small box around one value (or tap one), reads only that crop locally, and keeps the plan beside the assignment table. A warm Tesseract worker is reused across boxes in one import session.

**Result on the same eight distinct evaluable plans, with 107 simulated owner boxes:**

| Measure | Earlier whole-page baseline | Owner-selected crop reader |
| --- | ---: | ---: |
| Distances | 7 / 47 (15%) | **15 / 47 (31.9%)** |
| Complete bearings | 0 / 47 (0%) | **7 / 47 (14.9%)** |
| Stated areas | 2 / 13 (15%) | **11 / 13 (84.6%)** |
| Exact values matched | 9 | **33** |
| Candidates produced | 49 | 59 |
| Extra / unmatched candidates (noise) | 40 | 26 |
| Boxes that returned no candidate | — | 48 / 107 |
| Runtime on the eight evaluated plans | 240 s | **79.0 s** latest run (130.3 s earlier; 107 boxes, one reused local worker) |

The crop reader is a clear improvement, especially for stated areas, but it is still experimental: fewer than a third of distances and about one in seven complete bearings were read exactly. Of the 59 crop candidates, 10 were given a different candidate kind from the box being read (for example a numeric value proposed as an area or bearing), so the owner still has to confirm the kind as well as the value.

**Per-box speed:** 107 boxes in one browser session with the worker kept warm took 79.0 s in the latest run (about 0.73 s per box on average; median 0.55 s, 90th percentile 1.13 s). An earlier run of the same boxes took 130.3 s (about 1.2 s per box; median 0.99 s, 90th percentile 1.9 s), so machine load matters; the first box in a session also pays the local engine startup cost.

### What was tested — crop ablations

Each change was evaluated separately and then combined on the same eight plans, same simulated owner boxes and same browser/OCR model. Values were counted as correct only on an exact match (within `1e-6`; bearings compared after conversion to decimal degrees, with full minutes and seconds required).

| Strategy | Distances | Bearings | Areas |
| --- | ---: | ---: | ---: |
| Crop baseline (no upscale, rotations, whitelist or single-line) | 2 / 47 (4.3%) | 0 / 47 (0%) | 6 / 13 (46.2%) |
| Baseline + upscaling | 7 / 47 (14.9%) | 2 / 47 (4.3%) | 10 / 13 (76.9%) |
| Baseline + rotation attempts | 6 / 47 (12.8%) | 0 / 47 (0%) | 6 / 13 (46.2%) |
| Baseline + restricted character whitelist | 2 / 47 (4.3%) | 0 / 47 (0%) | 5 / 13 (38.5%) |
| Baseline + single-line mode | 2 / 47 (4.3%) | 0 / 47 (0%) | 8 / 13 (61.5%) |
| All four features combined | 15 / 47 (31.9%) | 4 / 47 (8.5%) | 7 / 13 (53.8%) |
| **Adopted default: upscaling + rotations** | **15 / 47 (31.9%)** | **7 / 47 (14.9%)** | **11 / 13 (84.6%)** |

The adopted-default row includes two bearings recovered by the follow-up tolerant delimiter normalisation described below; the other rows come from the earlier ablation run. A separate column or re-run of every ablation with tolerant parsing has not been done, so treat those rows as relative feature comparisons.

The restricted character set (`digits`, `.`, `°`, `'`, `"`, `N S E W`) and single-line mode did not earn their place as defaults: combined with upscaling and rotations they lost punctuation and area-unit context on small, low-contrast labels, and on their own they did not improve distance recall. They remain available as experiment options in the pure crop strategy, but the default uses upscaling plus rotation attempts with sparse-text mode. Stretch-contrast preprocessing was also removed from crop preparation after it amplified paper stripes on low-resolution crops.

### What was fixed while measuring

- **Neighbouring-label bleed:** source padding used to pull adjacent values into the crop. Crop preparation now keeps only a tiny source margin around the owner's box and adds synthetic white margin before upscaling, so adjacent labels stay out without clipping glyph edges.
- **Cross-rotation choice:** an unanchored fragment from a wrong rotation could outrank a clean upright value; candidate selection now rewards anchored readings and coverage.
- **Whitelist confidence quirk:** Tesseract can return clean whitelisted text with confidence 0; non-empty text now receives a conservative fallback confidence instead of being discarded.
- **Area units:** the candidate parser now recognises common acre (`AC`/acres), square-foot (`SF`), and square-metre (`SQ. METRES`, `SQR MTRS`) labels.
- **Low-resolution decimal gaps:** when OCR returns a space where a decimal point should be, the one-value crop parser normalises it back to a decimal.

### Why readings are still missed

- **Tiny table and plan text:** glyphs only a few source pixels high lose decimal points and punctuation even after upscaling (for example a distance decimal disappearing or a bearing losing minutes/seconds).
- **Split bearing labels:** some plans print degrees and minutes in separate fragments along a boundary; one axis-aligned crop around one number cannot reconstruct a complete bearing from both fragments.
- **Low-resolution copies:** blurred labels still produce blank or partial readings; clean, large print works best.
- **Small sample:** 47 distances, 47 bearings and 13 areas on eight plans is a reality check, not a benchmark. The earlier 15% distance result in particular was only a “clearly not good” signal; the crop result is better but still experimental. The test set should keep growing before any model training is considered.

### Owner guidance, rotation, near-misses and far/unparsed split (v0.4.0 follow-up)

**Why 48 boxes returned no candidate.** Local review of the 48 empty crops sorted them by the main actionable cause:

| Main cause | Blank boxes | Detail |
| --- | ---: | --- |
| Too small, low-resolution or blurry | 41 / 48 | 28 had a crop short side of 16 source pixels or less; 20 came from a photo with a long edge of 1024 pixels or less; 7 met both. |
| Rotated, diagonal or overlapping label | 7 / 48 | Higher-resolution crops where angle, split labels or linework defeated the 30° rotation passes. |
| Covered by a stamp | 0 / 48 | None observed in the empty crops. |

Most empty crops were therefore a resolution problem rather than a missing OCR trick. When a crop returns nothing and meets either source-size threshold, the import dialog says: “This crop is too small to read reliably. Zoom in or retake the photo so the number is larger — or type the value in the form instead.” Many successful crops also meet those thresholds (51 of the 59 non-empty crops), so the hint is shown only after a miss and never suppresses a reading that worked.

Because 20 of the 48 blanks came from photos with a long edge of 1024 px or less, the dialog now also checks the image dimensions as soon as a photo loads. If the long edge is at most 1024 px it warns before the owner starts drawing: “This photo is quite small (width × height px). Numbers may be hard to read, so try a larger photo.” The empty state lists four short capture tips: hold the phone flat above the plan, use even light, fill the frame, and photograph the plan in sections so the numbers are large. The warning is advisory only and never blocks reading.

**Photo rotation.** The photo stage has 90° rotate-left and rotate-right controls; **Reset** restores zoom, pan and rotation. Boxes drawn in a rotated view are mapped back to source coordinates before OCR, and candidate overlays are mapped into the rotated view. This helps sideways photos and lets the owner orient the plan upright for reading. It is not a free-angle deskew: the 7 diagonal or overlapping blank crops are still limited by arbitrary label angles, split text and linework, and were not re-evaluated with the rotation control.

**Tolerant crop parsing.** Two complete-bearing misses were caused only by delimiter swaps in otherwise complete text: a minutes prime read as a double quote before seconds, or as a degree sign. Single-value crop normalisation now tolerates those swaps and a letter `o`/`O` where a degree sign belongs. On the same 107 boxes this lifted complete bearings from 5/47 to 7/47 and exact values from 31 to 33. Blank count (48), distance and area exact counts (15/47 and 11/13), candidate count (59) and kind mismatches (10) were unchanged. A decimal bearing whose degree sign was read as a double quote was left alone: treating decimal-plus-quote as a bearing would reclassify correct distance readings that also end in a quote marker, so that case remains a near-miss.

**Near-misses.** “Exact” still means an exact value match; bearings require the full degrees, minutes and seconds. Counting softer near-misses among the candidates that were produced, after the delimiter fix:

| Kind | Expected | Candidate produced | Exact | Near-miss (non-exact) | Far / unparsed | Blank |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bearings | 47 | 21 | 7 | **4** (3 within 1°; 1 one character off) | 10 | 26 |
| Distances | 47 | 25 | 15 | **2** (within 1%; 1 within 0.1) | 8 | 22 |
| Stated areas | 13 | 13 | 11 | **0** | 2 | 0 |

This corrects the earlier follow-up table: the local near-miss script parsed whole-circle bearings that included minutes incorrectly, which overstated bearing far/unparsed as 15 and hid five within-1° near-misses; two of those five are now exact after the delimiter fix. Distance and area counts were unaffected. After fixing the script, 6 of the 74 failed readings are near-misses (4 bearings and 2 distances). Closure-based correction suggestions were not added: targeting six cases still risks steering owners toward false fixes, and near-misses remain a small share of failures. Revisit that idea if a larger test set shows more near-misses.

**Far/unparsed split.** The far/unparsed bucket mixes recognisable wrong numbers with outputs that are unparseable for the box's expected kind:

| Kind | Far / unparsed | Parseable wrong number | Unparseable / wrong-kind output |
| --- | ---: | ---: | ---: |
| Bearings | 10 | 4 | 6 |
| Distances | 8 | 6 | 2 |
| Stated areas | 2 | 2 | 0 |

The 12 parseable wrong values (4 bearings, 6 distances, 2 areas) are valid readings that are far from the printed value — missing digits, shifted decimals or wrong leading digits. Only better recognition fixes them, so they show what a trained model would have to beat. The 8 unparseable or wrong-kind outputs (6 bearings and 2 distances) were not simple degree-symbol swaps: they were fragments or nearby numbers proposed as the wrong candidate kind, usually a distance-like fragment in a bearing box, with missing digits and no safe parser-only recovery. The two distance cases were bearing-form fragments without the missing distance digits. So none of the 8 unparseable outputs could be recovered safely by tolerant parsing; the two actual recoveries came from delimiter swaps in otherwise complete bearings, as described above. Exact match stays the headline metric either way; no fuzzy scoring was added.

**Owner timing.** The import-versus-typing timing comparison with real owners has not been run yet. No owner speed result is claimed, and photo import remains labelled **experimental**.

## Earlier whole-page baseline (v0.2.0 pipeline, unchanged in v0.3.0)

The original report below is kept for comparison. It evaluates the earlier whole-page reader: **current whole-page OCR was not dependable on real survey plans**, reading about one in seven distances, no complete bearings and about one in seven stated areas correctly.

| Measure | Correct | Expected | Accuracy |
| --- | ---: | ---: | ---: |
| Distances | 7 | 47 | 15% |
| Full bearings | 0 | 47 | 0% |
| Stated areas | 2 | 13 | 15% |

| Candidate quality and runtime | Result |
| --- | ---: |
| Distinct plans evaluated | 8 |
| Files processed | 10 |
| Files excluded from accuracy scoring | 2 (one byte-identical duplicate, one too-low-resolution copy) |
| OCR candidates produced on the eight evaluated plans | 49 |
| Candidates matched to a ground-truth reading | 9 |
| Extra / unmatched candidates (noise) | 40 |
| Runtime, all 10 files | 276 s (about 4 min 36 s) |
| Runtime, 8 evaluated plans | 240 s (about 4 min 0 s) |

Most dense plans produced almost no usable candidate text. One of the eight evaluated plans supplied 4 of the 7 correct distances, 1 of the 2 correct areas and 23 of the 49 candidates; the others were mostly empty or noise. The two excluded files produced zero candidates.

### Fresh-clone setup

A clean clone was made inside the gitignored scratch area and validated without copying local state:

1. `npm ci` ran the `postinstall` step, which created the gitignored `public/ocr/` folder (14.1 MB: Tesseract worker, three LSTM WebAssembly builds and the English traineddata model).
2. The production build succeeded and its preview server was served locally.
3. A real local plan was imported in Edge through the production UI. Photo import produced 11 candidates in about 7 seconds. Network capture confirmed only same-origin requests served by the app; no external or CDN requests were made.

If `public/ocr/` is missing, the reader stops with a clear message telling the owner to run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`) and reload. It does not fall back to a remote service.

### Accuracy scoring method

- All ten local files were run through the production whole-page import flow in Edge and their candidate chips were recorded locally. No real plan data left the machine or entered this repository.
- Ground truth was transcribed manually from each plan's **legible boundary labels and stated plot area only**.
- Excluded from ground truth: coordinate tables, road/easement/right-of-way notes, ties, scale bars, spot elevations and other annotations that are not boundary readings.
- **Distances and areas** had to match the transcribed numeric value exactly (within `1e-6`).
- **Bearings** had to match the complete bearing — degrees, minutes and seconds — after conversion to decimal degrees (within `1e-6`). A degree-only fragment does not count, even if it is close to the right direction.
- **Curved boundaries:** each legible boundary segment was counted once, using its arc length for the distance and chord bearing for the bearing.
- **Duplicates and resolution:** a byte-identical duplicate and a too-low-resolution copy were still processed and reported, but left out of accuracy denominators.
- **Candidates:** numeric candidates could satisfy a distance or an area slot; each candidate was used at most once and gave priority to a matching distance slot. Bearings only counted against bearing slots. Remaining candidates counted as extra noise.
- **Crop simulation (v0.4.0):** owner boxes were placed locally around each ground-truth value's printed label, one box per reading; boxes and per-plan results stayed in gitignored scratch storage. The same eight plans and matching rules were used.

### Why whole-page readings were missed

- **Bearings lose minutes and seconds.** Tesseract frequently returned degree-only fragments where the plan printed a full degree/minute/second bearing. Without the minutes and seconds, the full bearing cannot be assigned, so all 47 bearings were scored as misses.
- **Dense plans read poorly.** Small, tightly packed labels and linework left most plans with only a handful of candidates; two files produced no candidates at all.
- **Area units and digits are hard.** Unsupported unit text (`AC`, `SF`, `SQR MTRS`) and misread leading digits caused most area misses.
- **Speed varies widely.** Reads took roughly 10–68 seconds per file on the test machine, well above what most owners will wait without clear progress feedback.

## Scope and limitations

- This evaluates printed measurement extraction only: boundary distances, boundary bearings and stated areas. It does not score corner-point tables, trees/markers, stamps, handwriting or unconstrained real photographs; the bright/dim/shadowed/angled/far lighting set is a synthetic stress test built from the same plan scans, not real captures. The separate "real-photo" test set is camera-simulated from synthetic plan sheets because no physical camera was available in this environment, not authentic hand-held photos.
- Capture-condition thresholds and conditional prep rules were calibrated on this small local set; real photos with combined conditions (for example dark and angled at once) or different paper, glare and printing may classify differently. The capture gate is advisory and never blocks a reading.
- The Guten recognizer was a local spike only; its assets, dependency and detailed results are confined to gitignored `.scratch/ocr-eval/spike/guten/` and it is not part of the app or a runtime dependency.
- Results come from one browser (Edge) on one machine with the shipped `eng` model. Different hardware, photos or future model/preprocessing changes may produce different counts.
- The evaluation is intentionally small and manual. It is a reality check for local photo import, not a benchmark for surveying accuracy.
- Because OCR is still unreliable on real plans, DreamLand keeps the owner in the loop: nothing is auto-placed, every reading is editable, unreadable fields stay blank, and the import reminder asks the owner to check every value before trusting the import.
