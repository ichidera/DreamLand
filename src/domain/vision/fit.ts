import {
  minDistanceBetweenPolygonBoundaries,
  minDistanceBetweenSegmentAndPolygonBoundary,
  polygonArea,
  segmentInsidePolygonFraction,
} from '../geometry/polygon';
import type { Vec2 } from '../geometry/vec';
import type { PlotGeometry } from '../survey/traverse';
import { intersectionArea, unionInsideArea } from './clipping';
import { fenceEndpoints, footprintPolygon } from './footprint';
import {
  ITEM_CATEGORIES,
  ITEM_META,
  isLineItem,
  type ItemCategory,
  type VisionItem,
} from './types';

export type PlacementStatus = 'inside' | 'crossing' | 'outside';

export interface ItemFit {
  itemId: string;
  /** 0 for fence lines, which have no area. */
  footprintAreaM2: number;
  insideAreaM2: number;
  outsideAreaM2: number;
  /** 0…1 (fraction of area for footprints, fraction of length for fences). */
  fractionInside: number;
  placement: PlacementStatus;
  /** Distance from the footprint (or fence line) to the nearest boundary — only when fully inside. */
  clearanceM: number | null;
  /** Fence length in metres, or null for area items. */
  lineLengthM: number | null;
  /** Ids of other items this footprint overlaps (always empty for fences). */
  overlappingWith: string[];
}

export interface OverlapPair {
  a: string;
  b: string;
  areaM2: number;
}

export interface FitSummary {
  plotAreaM2: number;
  /** Union of every area footprint, clipped to the plot. No double counting. Fences excluded. */
  usedAreaM2: number;
  /** Ground not covered by any area item (lawns still count as covered ground). */
  openSpaceAreaM2: number;
  /** 0…100 */
  coveragePct: number;
  /** Union area per land-use category inside the plot; 0 for categories with no items. */
  categoryAreasM2: Record<ItemCategory, number>;
  items: Record<string, ItemFit>;
  itemsOutside: string[];
  overlapPairs: OverlapPair[];
}

/** Anything smaller than this is numerical noise, not a real sliver. */
const AREA_EPS_SQM = 1e-4;
const OVERLAP_EPS_SQM = 1e-3;
const FRACTION_EPS = 1e-6;

function emptyCategoryAreas(): Record<ItemCategory, number> {
  return { built: 0, paved: 0, planted: 0, water: 0, open: 0 };
}

export function computeFit(plot: PlotGeometry, items: VisionItem[]): FitSummary {
  const plotPoly = plot.vertices;
  const plotAreaM2 = plot.areaM2;
  const footprints: Array<Vec2[] | null> = items.map((item) =>
    isLineItem(item) ? null : footprintPolygon(item),
  );
  const itemFits: Record<string, ItemFit> = {};

  items.forEach((item, index) => {
    const footprint = footprints[index];
    if (isLineItem(item)) {
      const [start, end] = fenceEndpoints(item);
      const fractionInside = segmentInsidePolygonFraction(start, end, plotPoly);
      let placement: PlacementStatus;
      if (fractionInside >= 1 - FRACTION_EPS) {
        placement = 'inside';
      } else if (fractionInside <= FRACTION_EPS) {
        placement = 'outside';
      } else {
        placement = 'crossing';
      }
      const clearanceM =
        placement === 'inside'
          ? minDistanceBetweenSegmentAndPolygonBoundary(start, end, plotPoly)
          : null;
      itemFits[item.id] = {
        itemId: item.id,
        footprintAreaM2: 0,
        insideAreaM2: 0,
        outsideAreaM2: 0,
        fractionInside,
        placement,
        clearanceM,
        lineLengthM: item.lengthM,
        overlappingWith: [],
      };
      return;
    }
    if (footprint === null) return;

    const footprintAreaM2 = polygonArea(footprint);
    const rawInside = intersectionArea(plotPoly, footprint);
    const insideAreaM2 = Math.min(Math.max(rawInside, 0), footprintAreaM2);
    const outsideAreaM2 = Math.max(footprintAreaM2 - insideAreaM2, 0);

    let placement: PlacementStatus;
    if (footprintAreaM2 - insideAreaM2 <= Math.max(AREA_EPS_SQM, footprintAreaM2 * 1e-6)) {
      placement = 'inside';
    } else if (insideAreaM2 <= AREA_EPS_SQM) {
      placement = 'outside';
    } else {
      placement = 'crossing';
    }

    const clearanceM =
      placement === 'inside' ? minDistanceBetweenPolygonBoundaries(footprint, plotPoly) : null;

    itemFits[item.id] = {
      itemId: item.id,
      footprintAreaM2,
      insideAreaM2,
      outsideAreaM2,
      fractionInside: footprintAreaM2 > 0 ? insideAreaM2 / footprintAreaM2 : 0,
      placement,
      clearanceM,
      lineLengthM: null,
      overlappingWith: [],
    };
  });

  const overlapPairs: OverlapPair[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const first = footprints[i];
    if (first === null) continue;
    for (let j = i + 1; j < items.length; j += 1) {
      const second = footprints[j];
      if (second === null) continue;
      const areaM2 = intersectionArea(first, second);
      if (areaM2 > OVERLAP_EPS_SQM) {
        overlapPairs.push({ a: items[i].id, b: items[j].id, areaM2 });
        itemFits[items[i].id].overlappingWith.push(items[j].id);
        itemFits[items[j].id].overlappingWith.push(items[i].id);
      }
    }
  }

  const areaFootprints = footprints.filter((footprint): footprint is Vec2[] => footprint !== null);
  const usedAreaM2 = Math.min(unionInsideArea(plotPoly, areaFootprints), plotAreaM2);
  const openSpaceAreaM2 = Math.max(plotAreaM2 - usedAreaM2, 0);
  const coveragePct = plotAreaM2 > 0 ? (usedAreaM2 / plotAreaM2) * 100 : 0;

  const categoryAreasM2 = emptyCategoryAreas();
  for (const category of ITEM_CATEGORIES) {
    const categoryFootprints: Vec2[][] = [];
    items.forEach((item, index) => {
      const footprint = footprints[index];
      if (footprint && ITEM_META[item.kind].category === category) {
        categoryFootprints.push(footprint);
      }
    });
    if (categoryFootprints.length > 0) {
      categoryAreasM2[category] = Math.min(unionInsideArea(plotPoly, categoryFootprints), plotAreaM2);
    }
  }

  const itemsOutside = items.filter((item) => itemFits[item.id].placement !== 'inside').map((item) => item.id);

  return {
    plotAreaM2,
    usedAreaM2,
    openSpaceAreaM2,
    coveragePct,
    categoryAreasM2,
    items: itemFits,
    itemsOutside,
    overlapPairs,
  };
}
