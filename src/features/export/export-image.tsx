import { renderToStaticMarkup } from 'react-dom/server';
import type { PlotGeometry } from '../../domain/survey/traverse';
import type { LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import type { VisionItem } from '../../domain/vision/types';
import type { PlotViewMode } from '../plot-view/projection/project';
import { EXPORT_HEIGHT, EXPORT_WIDTH, ExportSheet } from './ExportSheet';

const EXPORT_SCALE = 1.5;

function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'plot';
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not render the layout image.'));
    image.src = url;
  });
}

export interface ExportInput {
  plotName: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  viewMode?: PlotViewMode;
}

export function exportFileName(plotName: string): string {
  return `${slugify(plotName)}-dreamland.png`;
}

/** Trigger a browser download for an already-created local blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

/** Render the export sheet and return it as a PNG blob (no server involved). */
export async function renderPlotPng(input: ExportInput): Promise<Blob> {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const markup = renderToStaticMarkup(<ExportSheet {...input} dateLabel={dateLabel} />);
  const svgBlob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${markup}`], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const image = await loadImage(svgUrl);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(EXPORT_WIDTH * EXPORT_SCALE);
    canvas.height = Math.round(EXPORT_HEIGHT * EXPORT_SCALE);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available in this browser.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) throw new Error('Could not encode the image.');
    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/** Render the export sheet and download it as a PNG (no server involved). */
export async function downloadPlotImage(input: ExportInput): Promise<void> {
  const pngBlob = await renderPlotPng(input);
  downloadBlob(pngBlob, exportFileName(input.plotName));
}
