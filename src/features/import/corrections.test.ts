import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearCorrections,
  isCorrectionLogEnabled,
  readCorrections,
  recordCorrection,
  setCorrectionLogEnabled,
} from './corrections';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.values.set(key, value);
  }
}

let storage: MemoryStorage;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

const input = {
  field: 'distance' as const,
  beforeText: '41.2',
  afterText: '47',
  units: 'm' as const,
  confidence: 42,
  cropDataUrl: 'data:image/jpeg;base64,abc',
};

describe('corrections storage', () => {
  it('distinguishes a disabled log from a failed storage write', () => {
    expect(recordCorrection(input)).toEqual({ status: 'disabled' });

    expect(setCorrectionLogEnabled(true)).toBe(true);
    const saved = recordCorrection(input);
    expect(saved.status).toBe('saved');
    if (saved.status === 'saved') expect(saved.entry.cropDataUrl).toBe(input.cropDataUrl);

    storage.failWrites = true;
    expect(recordCorrection({ ...input, beforeText: '30.1', afterText: '31' })).toEqual({
      status: 'storage-error',
    });
    expect(readCorrections()).toHaveLength(1);
  });

  it('reports failed consent and clear writes', () => {
    expect(setCorrectionLogEnabled(true)).toBe(true);
    storage.failWrites = true;

    expect(setCorrectionLogEnabled(false)).toBe(false);
    expect(isCorrectionLogEnabled()).toBe(true);
    expect(clearCorrections()).toBe(false);

    storage.failWrites = false;
    expect(clearCorrections()).toBe(true);
    expect(setCorrectionLogEnabled(false)).toBe(true);
    expect(isCorrectionLogEnabled()).toBe(false);
  });
});
