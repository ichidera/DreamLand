import { minDistanceBetweenPolygonBoundaries, polygonArea } from '../geometry/polygon';
import type { Vec2 } from '../geometry/vec';
import type { PlotGeometry } from '../survey/traverse';
import { intersectionArea, unionInsideArea } from './clipping';
import { footprintPolygon } from './footprint';
import type { VisionItem } from './types';

export type PlacementStatus = 'inside' | 'crossing' | 'outside';

export interface ItemFit {
  itemId: string;
  footprintAreaM2: number;
  insideAreaM2: number;
  outsideAreaM2: number;
  /** 0…1 */
  fractionInside: number;
  placement: PlacementStatus;
  /** Distance from the footprint to the nearest boundary — only when fully inside. */
  clearanceM: number | null;
  /** Ids of other items this footprint overlaps. */
  overlappingWith: string[];
}

export interface OverlapPair {
  a: string;
  b: string;
  areaM2: number;
}

export interface FitSummary {
  plotAreaM2: number;
  /** Union of every footprint, clipped to the plot. No double counting. */
  usedAreaM2: number;
  openSpaceAreaM2: number;
  /** 0…100 */
  coveragePct: number;
  items: Record<string, ItemFit>;
  itemsOutside: string[];
  overlapPairs: OverlapPair[];
}

/** Anything smaller than this is numerical noise, not a real sliver. */
const AREA_EPS_SQM = 1e-4;
const OVERLAP_EPS_SQM = 1e-3;

export function computeFit(plot: PlotGeometry, items: VisionItem[]): FitSummary {
  const plotPoly = plot.vertices;
  const plotAreaM2 = plot.areaM2;
  const footprints: Vec2[][] = items.map((item) => footprintPolygon(item));
  const itemFits: Record<string, ItemFit> = {};

  items.forEach((item, index) => {
    const footprint = footprints[index];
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
      overlappingWith: [],
    };
  });

  const overlapPairs: OverlapPair[] = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const areaM2 = intersectionArea(footprints[i], footprints[j]);
      if (areaM2 > OVERLAP_EPS_SQM) {
        overlapPairs.push({ a: items[i].id, b: items[j].id, areaM2 });
        itemFits[items[i].id].overlappingWith.push(items[j].id);
        itemFits[items[j].id].overlappingWith.push(items[i].id);
      }
    }
  }

  const usedAreaM2 = Math.min(unionInsideArea(plotPoly, footprints), plotAreaM2);
  const openSpaceAreaM2 = Math.max(plotAreaM2 - usedAreaM2, 0);
  const coveragePct = plotAreaM2 > 0 ? (usedAreaM2 / plotAreaM2) * 100 : 0;
  const itemsOutside = items.filter((item) => itemFits[item.id].placement !== 'inside').map((item) => item.id);

  return {
    plotAreaM2,
    usedAreaM2,
    openSpaceAreaM2,
    coveragePct,
    items: itemFits,
    itemsOutside,
    overlapPairs,
  };
}
