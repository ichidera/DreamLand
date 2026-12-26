import { useCallback, useRef, useState } from 'react';

const DEFAULT_MAX_HISTORY = 60;
const COALESCE_WINDOW_MS = 700;

export interface HistoryState<T> {
  doc: T;
  past: T[];
  future: T[];
}

export interface UpdateOptions {
  /** Set false for live edits that should not create a history entry (e.g. drag frames). */
  history?: boolean;
  /** Consecutive updates with the same key inside a short window collapse into one undo step. */
  coalesceKey?: string;
}

interface HistoryUpdateFlags {
  history?: boolean;
  coalesce?: boolean;
}

function historyWithNextDoc<T>(
  state: HistoryState<T>,
  nextDoc: T,
  flags: HistoryUpdateFlags,
  maxHistory: number,
): HistoryState<T> {
  if (nextDoc === state.doc) return state;
  let { past, future } = state;
  if (flags.history !== false) {
    if (!flags.coalesce) past = [...past, state.doc].slice(-maxHistory);
    future = [];
  }
  return { doc: nextDoc, past, future };
}

/** Pure history transition used by the hook and by undo-step tests. */
export function applyHistoryUpdate<T>(
  state: HistoryState<T>,
  updater: (current: T) => T,
  flags: HistoryUpdateFlags = {},
  maxHistory = DEFAULT_MAX_HISTORY,
): HistoryState<T> {
  return historyWithNextDoc(state, updater(state.doc), flags, maxHistory);
}

export interface HistoryControls<T> {
  doc: T;
  update: (updater: (current: T) => T, options?: UpdateOptions) => void;
  replace: (updater: (current: T) => T) => void;
  reset: (next: T) => void;
  undo: () => void;
  redo: () => void;
  beginTransaction: () => void;
  endTransaction: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * State with undo/redo stacks and drag transactions.
 * A transaction records one snapshot from begin to end, no matter how many live updates happen.
 */
export function useHistoryState<T>(initial: T, maxHistory = DEFAULT_MAX_HISTORY): HistoryControls<T> {
  const [state, setState] = useState<HistoryState<T>>({ doc: initial, past: [], future: [] });
  const stateRef = useRef(state);
  const transactionRef = useRef<T | null>(null);
  const coalesceRef = useRef<{ key: string; at: number } | null>(null);

  const commitState = useCallback((next: HistoryState<T>) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const pushPast = (past: T[], snapshot: T): T[] => [...past, snapshot].slice(-maxHistory);

  const update = useCallback(
    (updater: (current: T) => T, options?: UpdateOptions) => {
      const current = stateRef.current;
      const nextDoc = updater(current.doc);
      if (nextDoc === current.doc) return;
      const historyEnabled = options?.history !== false && transactionRef.current === null;
      let coalesce = false;
      if (historyEnabled) {
        if (options?.coalesceKey) {
          const now = Date.now();
          const last = coalesceRef.current;
          coalesce = Boolean(last && last.key === options.coalesceKey && now - last.at <= COALESCE_WINDOW_MS);
          coalesceRef.current = { key: options.coalesceKey, at: now };
        } else {
          coalesceRef.current = null;
        }
      }
      commitState(historyWithNextDoc(current, nextDoc, { history: historyEnabled, coalesce }, maxHistory));
    },
    [commitState, maxHistory],
  );

  const replace = useCallback(
    (updater: (current: T) => T) => {
      const current = stateRef.current;
      const nextDoc = updater(current.doc);
      if (nextDoc === current.doc) return;
      commitState({ ...current, doc: nextDoc });
    },
    [commitState],
  );

  const reset = useCallback(
    (next: T) => {
      transactionRef.current = null;
      coalesceRef.current = null;
      commitState({ doc: next, past: [], future: [] });
    },
    [commitState],
  );

  const undo = useCallback(() => {
    const current = stateRef.current;
    if (current.past.length === 0) return;
    const previous = current.past[current.past.length - 1];
    coalesceRef.current = null;
    commitState({
      doc: previous,
      past: current.past.slice(0, -1),
      future: [current.doc, ...current.future].slice(0, maxHistory),
    });
  }, [commitState, maxHistory]);

  const redo = useCallback(() => {
    const current = stateRef.current;
    if (current.future.length === 0) return;
    const next = current.future[0];
    coalesceRef.current = null;
    commitState({
      doc: next,
      past: pushPast(current.past, current.doc),
      future: current.future.slice(1),
    });
  }, [commitState, maxHistory]);

  const beginTransaction = useCallback(() => {
    if (transactionRef.current !== null) return;
    transactionRef.current = stateRef.current.doc;
    coalesceRef.current = null;
  }, []);

  const endTransaction = useCallback(() => {
    const start = transactionRef.current;
    transactionRef.current = null;
    if (start === null) return;
    const current = stateRef.current;
    if (start === current.doc) return;
    commitState({
      doc: current.doc,
      past: pushPast(current.past, start),
      future: [],
    });
  }, [commitState, maxHistory]);

  return {
    doc: state.doc,
    update,
    replace,
    reset,
    undo,
    redo,
    beginTransaction,
    endTransaction,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
