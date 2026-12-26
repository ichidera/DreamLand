import type { PlotGeometry } from '../../domain/survey/traverse';
import type { LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import type { VisionItem } from '../../domain/vision/types';
import { ExportSheet } from '../export/ExportSheet';
import type { CameraAngles, PlotViewMode } from '../plot-view/projection/project';

interface PrintSheetProps {
  plotName: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  viewMode: PlotViewMode;
  cameraAngles?: CameraAngles;
  shapeNote?: string | null;
}

/**
 * Hidden on screen and shown only by the browser's print stylesheet. Reuses the
 * export sheet so the printable page has the same layout, legend, prominent
 * estimate banner and mandatory notice.
 */
export function PrintSheet({
  plotName,
  geometry,
  items,
  fit,
  unit,
  viewMode,
  cameraAngles,
  shapeNote = null,
}: PrintSheetProps) {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return (
    <div className="print-sheet" aria-hidden="true" data-testid="print-sheet">
      <ExportSheet
        plotName={plotName}
        geometry={geometry}
        items={items}
        fit={fit}
        unit={unit}
        dateLabel={dateLabel}
        viewMode={viewMode}
        cameraAngles={cameraAngles}
        shapeNote={shapeNote}
      />
    </div>
  );
}
