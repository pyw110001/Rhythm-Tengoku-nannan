import { MAX_CALIBRATION_MS } from './rhythm.ts';

export const catNames = { mallow: 'Mallow', milk: 'milk' } as const;
export type Cat = keyof typeof catNames;

export function isCat(value: unknown): value is Cat {
  return value === 'mallow' || value === 'milk';
}

export interface GameSettings {
  cat: Cat;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  offsetMs: number;
  hillKeyMode: boolean;
}

const OFFSET_STORAGE_KEY = 'mallow-workshop/offset-ms';
const SETTINGS_STORAGE_KEY = 'mallow-town/settings-v1';

const DEFAULT_SETTINGS: GameSettings = {
  cat: 'mallow',
  bgmVolume: 1,
  sfxVolume: 1,
  muted: false,
  offsetMs: 0,
  hillKeyMode: false,
};

type SettingsListener = (settings: GameSettings) => void;

const listeners = new Set<SettingsListener>();
let state: GameSettings = { ...DEFAULT_SETTINGS };
let lastStorageRef: Storage | null = null;
let hydrated = false;

function clampVolume(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampOffset(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const rounded = Math.round(Math.max(-MAX_CALIBRATION_MS, Math.min(MAX_CALIBRATION_MS, value)));
  return rounded === 0 ? 0 : rounded;
}

function getStorage(): Storage | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function hydrateFromStorage(storage: Storage): GameSettings {
  const next: GameSettings = { ...DEFAULT_SETTINGS };
  try {
    const rawSettings = storage.getItem(SETTINGS_STORAGE_KEY);
    if (typeof rawSettings === 'string' && rawSettings.length > 0) {
      const parsed = JSON.parse(rawSettings) as Partial<GameSettings> | null;
      if (parsed && typeof parsed === 'object') {
        if (isCat(parsed.cat)) next.cat = parsed.cat;
        if (typeof parsed.bgmVolume === 'number') {
          next.bgmVolume = clampVolume(parsed.bgmVolume, DEFAULT_SETTINGS.bgmVolume);
        }
        if (typeof parsed.sfxVolume === 'number') {
          next.sfxVolume = clampVolume(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume);
        }
        if (typeof parsed.muted === 'boolean') {
          next.muted = parsed.muted;
        }
        if (typeof parsed.hillKeyMode === 'boolean') {
          next.hillKeyMode = parsed.hillKeyMode;
        }
      }
    }
  } catch {
    // Ignore malformed JSON or storage read errors and fall back to defaults.
  }

  try {
    const rawOffset = storage.getItem(OFFSET_STORAGE_KEY);
    if (typeof rawOffset === 'string' && rawOffset.trim().length > 0) {
      const parsedOffset = Number(rawOffset);
      if (Number.isFinite(parsedOffset)) {
        next.offsetMs = clampOffset(parsedOffset, DEFAULT_SETTINGS.offsetMs);
      }
    }
  } catch {
    // Ignore storage read errors for offset.
  }

  return next;
}

function syncStorage(): void {
  const storage = getStorage();
  if (storage !== null) {
    if (!hydrated || storage !== lastStorageRef) {
      state = hydrateFromStorage(storage);
      lastStorageRef = storage;
      hydrated = true;
    }
  } else {
    if (lastStorageRef !== null) {
      lastStorageRef = null;
    }
    hydrated = true;
  }
}

function persist(next: GameSettings): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(OFFSET_STORAGE_KEY, String(next.offsetMs));
  } catch {
    // Private contexts or quota limits may reject writes; keep in-memory state.
  }
  try {
    const payload = {
      cat: next.cat,
      bgmVolume: next.bgmVolume,
      sfxVolume: next.sfxVolume,
      muted: next.muted,
      hillKeyMode: next.hillKeyMode,
    };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Private contexts or quota limits may reject writes; keep in-memory state.
  }
}

export function getSettings(): GameSettings {
  syncStorage();
  return { ...state };
}

export function updateSettings(patch: Partial<GameSettings>): GameSettings {
  syncStorage();
  const next: GameSettings = {
    cat: isCat(patch.cat) ? patch.cat : state.cat,
    bgmVolume: patch.bgmVolume !== undefined ? clampVolume(patch.bgmVolume, state.bgmVolume) : state.bgmVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clampVolume(patch.sfxVolume, state.sfxVolume) : state.sfxVolume,
    muted: patch.muted !== undefined ? Boolean(patch.muted) : state.muted,
    offsetMs: patch.offsetMs !== undefined ? clampOffset(patch.offsetMs, state.offsetMs) : state.offsetMs,
    hillKeyMode: patch.hillKeyMode !== undefined ? Boolean(patch.hillKeyMode) : state.hillKeyMode,
  };

  const changed = next.cat !== state.cat
    || next.bgmVolume !== state.bgmVolume
    || next.sfxVolume !== state.sfxVolume
    || next.muted !== state.muted
    || next.offsetMs !== state.offsetMs
    || next.hillKeyMode !== state.hillKeyMode;

  state = next;
  persist(state);

  if (changed) {
    const snapshot = { ...state };
    for (const listener of listeners) {
      listener({ ...snapshot });
    }
  }

  return { ...state };
}

export function stepOffset(deltaMs: number): GameSettings {
  const current = getSettings();
  if (!Number.isFinite(deltaMs)) return current;
  return updateSettings({ offsetMs: current.offsetMs + deltaMs });
}

export function resetOffset(): GameSettings {
  return updateSettings({ offsetMs: 0 });
}

export function subscribeSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function formatSignedMs(ms: number): string {
  const value = Number.isFinite(ms) ? Math.round(ms) : 0;
  const normalized = value === 0 ? 0 : value;
  return normalized > 0 ? `+${normalized} ms` : `${normalized} ms`;
}
