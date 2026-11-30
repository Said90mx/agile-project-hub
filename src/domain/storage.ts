import type { AppState } from './types';

export const STORAGE_KEY = 'agile-project-hub:v1';

/** Comprobación estructural mínima para no cargar datos corruptos. */
export function isAppState(x: unknown): x is AppState {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return s.version === 2 && Array.isArray(s.projects) && Array.isArray(s.items) && Array.isArray(s.sprints)
    && s.projects.every((p) => p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string' && Array.isArray((p as { dod?: unknown }).dod))
    && s.items.every((i) => i && typeof i === 'object' && typeof (i as { id?: unknown }).id === 'string'
      && Array.isArray((i as { dodChecked?: unknown }).dodChecked) && Array.isArray((i as { pointsHistory?: unknown }).pointsHistory)
      && Array.isArray((i as { history?: unknown }).history) && Array.isArray((i as { dodEvidence?: unknown }).dodEvidence))
    && s.sprints.every((p) => p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string');
}

/**
 * Migra datos guardados por la V1.0 (version 1) al esquema V1.1 (version 2).
 * No inventa historial: las actividades anteriores quedan con historial y evidencia vacíos.
 */
export function migrate(x: unknown): unknown {
  if (!x || typeof x !== 'object') return x;
  const s = x as Record<string, unknown>;
  if (s.version !== 1 || !Array.isArray(s.items) || !Array.isArray(s.sprints)) return x;
  return {
    ...s,
    version: 2,
    items: s.items.map((i) => ({ history: [], dodEvidence: [], dodReview: null, ...(i as object) })),
    sprints: s.sprints.map((p) => ({ closedAt: null, ...(p as object) })),
  };
}

export function loadState(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): AppState | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = migrate(JSON.parse(raw));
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
