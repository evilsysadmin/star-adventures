// Patrol clock of the current landing: one beat per accepted order. Cleared
// with the landing, like the encounter and the caches; F5 keeps it.
import { MAX_PATROL_BEAT } from '../../src/groundPatrol.mjs';

export const PATROL_BEAT_KEY = 'shadowops.star-adventures.patrol-beat.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

/** The stored beat, or 0 when absent or not a valid beat. */
export function loadPatrolBeat(storage: Store): number {
  try {
    const raw = storage?.getItem(PATROL_BEAT_KEY);
    if (!raw) return 0;
    const saved = JSON.parse(raw) as { version?: unknown; beat?: unknown };
    const beat = saved?.version === 1 ? saved.beat : null;
    return Number.isSafeInteger(beat) && (beat as number) >= 0 && (beat as number) <= MAX_PATROL_BEAT
      ? beat as number : 0;
  } catch { return 0; }
}
export function savePatrolBeat(beat: number, storage: Store): boolean {
  if (!storage) return false;
  try {
    const raw = JSON.stringify({ version: 1, beat });
    storage.setItem(PATROL_BEAT_KEY, raw);
    return storage.getItem(PATROL_BEAT_KEY) === raw;
  } catch { return false; }
}
export function clearPatrolBeat(storage: Store): void {
  try { storage?.removeItem(PATROL_BEAT_KEY); } catch { /* storage blocked */ }
}
