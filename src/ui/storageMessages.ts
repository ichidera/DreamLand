/**
 * Owner-facing copy for browser storage failures. Every persistence failure
 * should tell the owner how to keep a copy of their work.
 */
export const STORAGE_FULL_OR_BLOCKED = 'Browser storage is full or blocked';

export const STORAGE_AUTOSAVE_FAILURE_MESSAGE = `${STORAGE_FULL_OR_BLOCKED}, so your latest changes may not be saved. Use Export project file now to keep a backup.`;

export const STORAGE_WRITE_FAILURE_MESSAGE = `${STORAGE_FULL_OR_BLOCKED}, so that change could not be saved. Use Export project file now to keep a backup.`;

export const IMPORT_BACKUP_FAILURE_MESSAGE = `${STORAGE_FULL_OR_BLOCKED}, so DreamLand could not save the automatic Undo copy of the plot open now. Export a project file first to keep a copy of that plot, or import without a local Undo copy.`;

export const CORRECTION_STORAGE_FAILURE_MESSAGE = `${STORAGE_FULL_OR_BLOCKED}, so that reading correction was not saved. Use Export project file now to keep a backup of your plot.`;

export const CONTRIBUTION_STORAGE_FAILURE_MESSAGE = `${STORAGE_FULL_OR_BLOCKED}, so your contribution choice could not be saved. Nothing was sent. Free some browser storage or clear site data, then try again.`;
