# About

## What this is

A web application that lets landowners **see their vision for their land**. A landowner brings in their plot, places what they imagine on it (a house, a farm, a road, trees, a fence), and sees it laid out to scale.

It is a visualization tool. It is not a professional or legal surveying product.

## Who it's for

Landowners, especially first-time owners or people who have bought land and are still working out what to do with it. They don't need to know surveying, CAD or design software.

## The problem

A landowner usually has a land document (a survey plan) full of bearings, distances and stamps, and a picture in their head. Nothing connects the two. It's hard to tell how big a plot really feels, whether a building fits, where a road should go, or how a plan would look next to the boundaries.

## What it does

1. **Bring in the plot.** The owner uploads a picture of their survey plan or enters the plot's dimensions or corner points.
2. **See the land.** The app draws the plot's shape to scale, with its size and boundaries.
3. **Place the vision.** The owner drags buildings, roads, crops, trees and open space onto the plot.
4. **Check how it fits.** The app shows sizes, distances to the boundary and how much of the plot is used.
5. **Keep and share.** The owner saves their layouts, compares options and shares an image with family, partners or a builder.

## Reference material

The project uses survey plans as inputs and design references. The two styles gathered so far:

- **Nigerian property plan**: metres, whole-circle bearings, corner beacons, proposed roads, surveyor and state-office stamps.
- **US topographic and boundary survey**: feet, quadrant bearings, contours, trees, setbacks and easements.

Both share the same core: a title block, a boundary shape, labelled corners, a bearing and distance on each edge, an area, a north arrow and a scale. The app's data model starts from those.

## What this is not

- Not a replacement for a licensed surveyor.
- Not a source of legal boundaries, titles or approvals.
- Not a design or engineering package. Layouts are for imagining and planning conversations.

Every screen that shows a plot carries a notice: *"For visualization only. Confirm boundaries with a licensed surveyor."*

## Principles

- **Simple first.** If a landowner needs a manual, it's too complicated.
- **Visual first.** Pictures and drag-and-drop over forms and numbers.
- **Honest.** Clear about what it can and can't promise.
- **Private.** A landowner's plot and plans belong to them. Real plans with names and stamps are never used as public samples.

## Status

Version 0.6.0 keeps DreamLand a local-first, browser-only visualization aid: enter a plot with simple shapes (rectangle, four sides + area estimate, or grid sketch) or locally import a survey plan, place, resize and zoom around a vision for the land, check how it fits, save and compare alternatives side by side, and export a printable sheet/PDF or locally share a flat image or true orbiting 3D illustration with a privacy-safe summary. Houses can stay simple flat boxes or take optional illustration styles — flat, gable or hip roofs, pitch and ridge direction, curated wall/roof colours, windows and a door — or start from editable house presets labelled “Typical, edit freely”. Those style details, storeys (~3 m each) and facade openings affect only the 3D illustration; fit checks, snapping, measuring and coverage still use the flat footprint. Estimated outlines are explicitly labelled as not surveyed, including on export and print sheets. Photo import is labelled **experimental**: the owner zoom-scans the plan beside the assignment table and draws a small box around one value to read, with an explicit whole-page fallback. The owner still confirms every reading; current accuracy and ablations are published in [`OCR-EVALUATION.md`](OCR-EVALUATION.md). DreamLand does not replace a licensed surveyor or produce legal boundaries.

The Privacy Policy, Terms of Use and separate optional Data contribution consent page are plain-language project documents, not legal advice. Today DreamLand has no accounts, backend, analytics, ads or external runtime requests; plots, layouts, photo reading and optional corrections stay in the browser, while GitHub Pages (when used for hosting) processes standard request logs under its own privacy statement. The correction log and contribution consent are both off by default. No contribution upload endpoint exists: the consent screen can only preview, remove items from and download a local JSON package for you to send yourself, so nothing is transmitted automatically. Adding such an endpoint would change the privacy and no-network story and would require updated legal pages and fresh consent before use.