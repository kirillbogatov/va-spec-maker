import { describe, expect, it, vi } from 'vitest';
import { createBytesCache, sameBytes } from './dbCache';

describe('sameBytes', () => {
  it('compares content, length and unaligned views', () => {
    const a = Uint8Array.from([1, 2, 3, 4, 5, 6, 7]);
    expect(sameBytes(a, Uint8Array.from(a))).toBe(true);
    expect(sameBytes(a, Uint8Array.from([1, 2, 3, 4, 5, 6, 8]))).toBe(false);
    expect(sameBytes(a, a.subarray(0, 6))).toBe(false);
    const buf = new Uint8Array(9); buf.set(a, 1);
    expect(sameBytes(a, buf.subarray(1, 8))).toBe(true);
    expect(sameBytes(undefined, a)).toBe(false);
  });
});

describe('createBytesCache', () => {
  it('reuses the value only while stored bytes are unchanged', async () => {
    let n = 0;
    const close = vi.fn();
    const cache = createBytesCache(async () => ++n, close);
    const v1 = Uint8Array.from([1, 2]);
    expect(await cache.get(v1)).toEqual({ value: 1, reused: false });
    expect(await cache.get(Uint8Array.from([1, 2]))).toEqual({ value: 1, reused: true });
    // Сохранили новые байты из этого же значения — кэш остаётся годным.
    cache.remember(Uint8Array.from([3]));
    expect(await cache.get(Uint8Array.from([3]))).toEqual({ value: 1, reused: true });
    // Другая вкладка записала иначе — открываем заново и закрываем старое.
    expect(await cache.get(Uint8Array.from([4]))).toEqual({ value: 2, reused: false });
    expect(close).toHaveBeenCalledWith(1);
    cache.drop();
    expect(close).toHaveBeenCalledWith(2);
  });

  it('never reuses a value opened without stored bytes', async () => {
    let n = 0;
    const cache = createBytesCache(async () => ++n, () => {});
    await cache.get(undefined);
    expect((await cache.get(undefined)).reused).toBe(false);
  });
});
