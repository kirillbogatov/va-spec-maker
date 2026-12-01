/**
 * Кэш открытой базы между запросами.
 *
 * Раньше каждый запрос заново открывал SQLite из байтов IndexedDB: инициализация WASM, разбор файла,
 * схема и миграции. Теперь открытая база переиспользуется, если байты в IndexedDB совпадают с теми,
 * из которых она построена (или которые она последней записала). Сравнение по содержимому, а не по
 * отдельному счётчику версии, поэтому запись из другой вкладки — в том числе со старой версией
 * приложения — всегда сбрасывает кэш.
 */

/** Побайтовое сравнение; для выровненных массивов сравнивает по 4 байта. */
export function sameBytes(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.byteLength !== b.byteLength) return false;
  const n = a.byteLength;
  let i = 0;
  if (a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0) {
    const words = n >> 2;
    const x = new Uint32Array(a.buffer, a.byteOffset, words);
    const y = new Uint32Array(b.buffer, b.byteOffset, words);
    for (let j = 0; j < words; j++) if (x[j] !== y[j]) return false;
    i = words * 4;
  }
  for (; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

export interface CacheEntry<T> { bytes: Uint8Array | undefined; value: T }

/**
 * Хранит одно значение, построенное из байтов. `get` отдаёт кэш при совпадении байтов,
 * иначе закрывает старое значение и строит новое.
 */
export function createBytesCache<T>(open: (bytes: Uint8Array | undefined) => Promise<T>, close: (value: T) => void) {
  let entry: CacheEntry<T> | undefined;
  return {
    async get(bytes: Uint8Array | undefined): Promise<{ value: T; reused: boolean }> {
      if (entry && bytes && sameBytes(entry.bytes, bytes)) return { value: entry.value, reused: true };
      this.drop();
      const value = await open(bytes);
      entry = { bytes, value };
      return { value, reused: false };
    },
    /** Байты, которые теперь лежат в хранилище для текущего значения. */
    remember(bytes: Uint8Array): void {
      if (entry) entry.bytes = bytes;
    },
    drop(): void {
      if (!entry) return;
      const { value } = entry;
      entry = undefined;
      close(value);
    },
  };
}
