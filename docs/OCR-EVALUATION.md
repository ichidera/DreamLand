# OCR evaluation — local photo reader

This report records how accurately DreamLand's on-device photo reader extracts printed survey-plan values. All sample plans, extracted candidates, owner-box coordinates and the manual ground truth stayed in gitignored local folders; this report contains only privacy-safe aggregate counts, timings and findings. No plan images, names, addresses, registration details, bearings, distances or areas are reproduced here.

> Photo import is **experimental** and proposes readings only. Every reading still has to be assigned and checked by the owner, and boundaries remain for visualization only — confirm them with a licensed surveyor.

## Capture checks, prep ablation and lighting set (v0.6.0 follow-up, experimental)

This follow-up adds on-load capture quality checks and a switchable, non-generative photo-prep pipeline to the local crop reader. The local benchmark script (`npm run eval:ocr`, `scripts/ocr-eval.mjs`) runs the real on-device reader in a local headless browser on every evaluated plan and every simulated owner box. Plan images, ground-truth values, crop coordinates and detailed per-box readings remain in gitignored local storage (`.scratch/ocr-eval/` and the existing gitignored local plan corpus); only aggregate counts are published here. No external request is made.

**Scoring.** The same eight evaluated plans and 107 simulated owner boxes from the crop evaluation are used. For each field type: **exact** matches within `1e-6` (for bearings, after converting the complete bearing to decimal degrees); **near** is a non-exact reading within 1% for distances/areas or 1° for bearings; **wrong** is a non-blank reading outside the near window; **blank** is no candidate; **wrong + high confidence** is any non-exact, non-blank reading with confidence at or above **80%** (including near-misses, the stricter guardrail used to keep prep steps).

**Prep ablation.** Each prep step is added alone to a baseline with every step off, in the pipeline order perspective/deskew from page corners → background flattening → adaptive threshold or CLAHE → plain bilinear upscale. A step is kept only when it raises total exact matches **and** does not raise wrong-with-high-confidence readings versus baseline.

| Setup / condition | Field | Total | Exact | Near | Wrong | Blank | Wrong + high confidence |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline (no prep) | distance | 47 | 15 (31.9%) | 2 | 8 | 22 | 0 |
| Baseline (no prep) | bearing | 47 | 7 (14.9%) | 0 | 14 | 26 | 0 |
| Baseline (no prep) | area | 13 | 11 (84.6%) | 0 | 2 | 0 | 0 |
| Baseline (no prep) | **total** | **107** | **33 (30.8%)** | **2** | **24** | **48** | **0** |
| Perspective / deskew | distance | 47 | 15 (31.9%) | 2 | 8 | 22 | 0 |
| Perspective / deskew | bearing | 47 | 7 (14.9%) | 0 | 14 | 26 | 0 |
| Perspective / deskew | area | 13 | 11 (84.6%) | 0 | 2 | 0 | 0 |
| Perspective / deskew | **total** | **107** | **33 (30.8%)** | **2** | **24** | **48** | **0** |
| Background flattening | distance | 47 | 17 (36.2%) | 2 | 11 | 17 | 0 |
| Background flattening | bearing | 47 | 6 (12.8%) | 0 | 17 | 24 | 0 |
| Background flattening | area | 13 | 10 (76.9%) | 0 | 2 | 1 | 0 |
| Background flattening | **total** | **107** | **33 (30.8%)** | **2** | **30** | **42** | **0** |
| Adaptive threshold | distance | 47 | 7 (14.9%) | 1 | 12 | 27 | 0 |
| Adaptive threshold | bearing | 47 | 5 (10.6%) | 0 | 11 | 31 | 1 |
| Adaptive threshold | area | 13 | 8 (61.5%) | 0 | 3 | 2 | 0 |
| Adaptive threshold | **total** | **107** | **20 (18.7%)** | **1** | **26** | **60** | **1** |
| CLAHE | distance | 47 | 22 (46.8%) | 2 | 6 | 17 | 0 |
| CLAHE | bearing | 47 | 5 (10.6%) | 0 | 18 | 24 | 1 |
| CLAHE | area | 13 | 8 (61.5%) | 0 | 3 | 2 | 0 |
| CLAHE | **total** | **107** | **35 (32.7%)** | **2** | **27** | **43** | **1** |
| Plain 2x bilinear upscale | distance | 47 | 15 (31.9%) | 2 | 9 | 21 | 2 |
| Plain 2x bilinear upscale | bearing | 47 | 5 (10.6%) | 0 | 21 | 21 | 3 |
| Plain 2x bilinear upscale | area | 13 | 9 (69.2%) | 0 | 2 | 2 | 0 |
| Plain 2x bilinear upscale | **total** | **107** | **29 (27.1%)** | **2** | **32** | **44** | **5** |

**Retained prep steps: none.** Perspective/deskew was unchanged on these already straight scans. Background flattening kept total exact matches at 33 but shifted distance/area/bearing results and raised wrong readings from 24 to 30. Adaptive threshold fell to 20 exact and added one high-confidence error. CLAHE raised exact matches by 2 (33 → 35) but added one wrong-with-high-confidence reading, so the guardrail drops it. Plain 2x bilinear upscale fell to 29 exact and added five wrong-with-high-confidence readings. `DEFAULT_PREP_PIPELINE` therefore keeps every step off, while each step remains independently switchable for future datasets and ablations.

**Lighting stress set.** The same eight plans and 107 boxes were transformed synthetically from the original scans and reported separately: **bright** (brightness 1.35, contrast 0.95), **dim** (brightness 0.55), **shadowed** (diagonal black gradient fading to transparent), **angled** (8° rotation at 86% scale on a neutral background) and **far** (55% resolution). Boxes were remapped through each transform. These are synthetic stress conditions, not real photographs.

| Setup / condition | Field | Total | Exact | Near | Wrong | Blank | Wrong + high confidence |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original scan | distance | 47 | 15 (31.9%) | 2 | 8 | 22 | 0 |
| Original scan | bearing | 47 | 7 (14.9%) | 0 | 14 | 26 | 0 |
| Original scan | area | 13 | 11 (84.6%) | 0 | 2 | 0 | 0 |
| Original scan | **total** | **107** | **33 (30.8%)** | **2** | **24** | **48** | **0** |
| Bright | distance | 47 | 13 (27.7%) | 2 | 10 | 22 | 1 |
| Bright | bearing | 47 | 5 (10.6%) | 0 | 18 | 24 | 0 |
| Bright | area | 13 | 10 (76.9%) | 0 | 1 | 2 | 0 |
| Bright | **total** | **107** | **28 (26.2%)** | **2** | **29** | **48** | **1** |
| Dim | distance | 47 | 0 (0.0%) | 0 | 0 | 47 | 0 |
| Dim | bearing | 47 | 0 (0.0%) | 0 | 0 | 47 | 0 |
| Dim | area | 13 | 0 (0.0%) | 0 | 0 | 13 | 0 |
| Dim | **total** | **107** | **0 (0.0%)** | **0** | **0** | **107** | **0** |
| Shadowed | distance | 47 | 5 (10.6%) | 1 | 1 | 40 | 0 |
| Shadowed | bearing | 47 | 3 (6.4%) | 0 | 4 | 40 | 1 |
| Shadowed | area | 13 | 3 (23.1%) | 0 | 0 | 10 | 0 |
| Shadowed | **total** | **107** | **11 (10.3%)** | **1** | **5** | **90** | **1** |
| Angled (8°, 86% scale) | distance | 47 | 10 (21.3%) | 1 | 10 | 26 | 0 |
| Angled (8°, 86% scale) | bearing | 47 | 2 (4.3%) | 0 | 20 | 25 | 2 |
| Angled (8°, 86% scale) | area | 13 | 2 (15.4%) | 0 | 6 | 5 | 0 |
| Angled (8°, 86% scale) | **total** | **107** | **14 (13.1%)** | **1** | **36** | **56** | **2** |
| Far (55% resolution) | distance | 47 | 2 (4.3%) | 0 | 4 | 41 | 0 |
| Far (55% resolution) | bearing | 47 | 3 (6.4%) | 0 | 5 | 39 | 0 |
| Far (55% resolution) | area | 13 | 3 (23.1%) | 0 | 3 | 7 | 0 |
| Far (55% resolution) | **total** | **107** | **8 (7.5%)** | **0** | **12** | **87** | **0** |

**Lighting findings.** Bright scans lose about a quarter of exact matches (33 → 28); shadowed and angled scans fall to roughly one in ten or one in eight; far plans fall to 7.5% exact. The dim synthetic condition produced no candidates because the darkened crops fell below the reader's usable range. None of the lighting results were used to weaken the prep guardrail or add a pipeline step; they show that dim, shadowed, angled and small-text photos still need better capture or a retake, which is why the on-load checks ask for one when a problem is severe.

**On-load capture checks.** When a photo loads, the app analyses a bounded copy (local only) for blur (Laplacian variance), exposure (256-bin luminance histogram mean/spread), glare (clipped highlight share, with normal white page background excluded from the glare warning) and image size. Each concern produces at most one plain-language warning, and any severe finding sets a retake prompt; checks never block a reading. Thresholds are named constants in `capture-quality.ts` and are covered by synthetic-image unit tests, along with every prep step and pipeline switch.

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

- This evaluates printed measurement extraction only: boundary distances, boundary bearings and stated areas. It does not score corner-point tables, trees/markers, stamps, handwriting or unconstrained real photographs; the bright/dim/shadowed/angled/far lighting set is a synthetic stress test built from the same plan scans, not real captures.
- Results come from one browser (Edge) on one machine with the shipped `eng` model. Different hardware, photos or future model/preprocessing changes may produce different counts.
- The evaluation is intentionally small and manual. It is a reality check for local photo import, not a benchmark for surveying accuracy.
- Because OCR is still unreliable on real plans, DreamLand keeps the owner in the loop: nothing is auto-placed, every reading is editable, unreadable fields stay blank, and the import reminder asks the owner to check every value before trusting the import.
