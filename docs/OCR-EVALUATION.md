# OCR evaluation — local photo reader

This report records how accurately the v0.2.0 local photo reader reads real survey-plan images. The OCR pipeline is unchanged in v0.3.0. All sample plans, extracted candidates and the manual ground truth stayed in gitignored local folders; this report contains only privacy-safe aggregate counts, timings and findings. No plan images, names, addresses, registration details, bearings, distances or areas are reproduced here.

> The photo reader proposes candidates only. Every reading still has to be assigned and checked by the owner, and boundaries remain for visualization only — confirm them with a licensed surveyor.

## Result

**Current OCR is not yet dependable on real survey plans.** On eight distinct, legible plans it read about one in seven distances, no complete bearings and about one in seven stated areas correctly.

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

## What was tested

### Fresh-clone setup

A clean clone was made inside the gitignored scratch area and validated without copying local state:

1. `npm ci` ran the `postinstall` step, which created the gitignored `public/ocr/` folder (14.1 MB: Tesseract worker, three LSTM WebAssembly builds and the English traineddata model).
2. The production build succeeded and its preview server was served locally.
3. A real local plan was imported in Edge through the production UI. Photo import produced 11 candidates in about 7 seconds. Network capture confirmed only same-origin requests served by the app; no external or CDN requests were made.

If `public/ocr/` is missing, the reader now stops with a clear message telling the owner to run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`) and reload. It does not fall back to a remote service.

### Accuracy scoring method

- All ten local files were run through the production import flow in Edge and their candidate chips were recorded locally. No real plan data left the machine or entered this repository.
- Ground truth was transcribed manually from each plan's **legible boundary labels and stated plot area only**.
- Excluded from ground truth: coordinate tables, road/easement/right-of-way notes, ties, scale bars, spot elevations and other annotations that are not boundary readings.
- **Distances and areas** had to match the transcribed numeric value exactly (within `1e-6`).
- **Bearings** had to match the complete bearing — degrees, minutes and seconds — after conversion to decimal degrees (within `1e-6`). A degree-only fragment does not count, even if it is close to the right direction.
- **Curved boundaries:** each legible boundary segment was counted once, using its arc length for the distance and chord bearing for the bearing.
- **Duplicates and resolution:** a byte-identical duplicate and a too-low-resolution copy were still processed and reported, but left out of accuracy denominators.
- **Candidates:** numeric candidates could satisfy a distance or an area slot; each candidate was used at most once and gave priority to a matching distance slot. Bearings only counted against bearing slots. Remaining candidates counted as extra noise.

## Why readings were missed

- **Bearings lose minutes and seconds.** Tesseract frequently returned degree-only fragments such as `89°` where the plan printed a full degree/minute/second bearing. Without the minutes and seconds, the full bearing cannot be assigned, so all 47 bearings were scored as misses.
- **Dense plans read poorly.** Small, tightly packed labels and linework left most plans with only a handful of candidates; two files produced no candidates at all.
- **Area units and digits are hard.** Unsupported unit text (`AC`, `SF`, `SQR MTRS`) and misread leading digits caused most area misses.
- **Speed varies widely.** Reads took roughly 10–68 seconds per file on the test machine, well above what most owners will wait without clear progress feedback.

## Scope and limitations

- This evaluates printed measurement extraction only: boundary distances, boundary bearings and stated areas. It does not score corner-point tables, trees/markers, stamps, handwriting or tilted/low-light photos.
- Results come from one browser (Edge) on one machine with the shipped `eng` model and default preprocessing/rotation strategy. Different hardware, photos or future model/preprocessing changes may produce different counts.
- The evaluation is intentionally small and manual. It is a reality check for v0.2.0, not a benchmark for surveying accuracy.
- Because OCR is unreliable on real plans today, DreamLand keeps the owner in the loop: nothing is auto-placed, every reading is editable, unreadable fields stay blank, and the import reminder asks the owner to check every value before trusting the import.
