import type { AppState } from './types';

export const STORAGE_KEY = 'agile-project-hub:v1';

/** Comprobación estructural mínima para no cargar datos corruptos. */
export function isAppState(x: unknown): x is AppState {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return s.version === 1 && Array.isArray(s.projects) && Array.isArray(s.items) && Array.isArray(s.sprints)
    && s.projects.every((p) => p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string' && Array.isArray((p as { dod?: unknown }).dod))
    && s.items.every((i) => i && typeof i === 'object' && typeof (i as { id?: unknown }).id === 'string'
      && Array.isArray((i as { dodChecked?: unknown }).dodChecked) && Array.isArray((i as { pointsHistory?: unknown }).pointsHistory))
    && s.sprints.every((p) => p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string');
}

export function loadState(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): AppState | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAppState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveState(state: AppState, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): boolean {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
    return !!storage;
  } catch {
    return false;
  }
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}
