/** 极简 KV 适配层：SSR / 隐私模式下不炸 */
export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const memory = new Map<string, string>();

export const store: Store = {
  get(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key, value) {
    memory.set(key, value);
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      /* 隐私模式：内存态即可 */
    }
  },
  remove(key) {
    memory.delete(key);
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export const readNumber = (key: string, fallback = 0): number => {
  const raw = store.get(key);
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

export const readFlag = (key: string, fallback = false): boolean => {
  const raw = store.get(key);
  return raw === null ? fallback : raw === '1';
};

export const writeFlag = (key: string, on: boolean) => store.set(key, on ? '1' : '0');

/** 命名空间，避免多个游戏撞 key */
export const namespaced = (prefix: string) => ({
  key: (k: string) => `${prefix}.${k}`,
  getNumber: (k: string, f = 0) => readNumber(`${prefix}.${k}`, f),
  setNumber: (k: string, v: number) => store.set(`${prefix}.${k}`, String(v)),
  getFlag: (k: string, f = false) => readFlag(`${prefix}.${k}`, f),
  setFlag: (k: string, v: boolean) => writeFlag(`${prefix}.${k}`, v),
});
