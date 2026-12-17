// Patrol clock of the current landing: the beat, and the alerts of contacts
// that heard the team (roadmap step 6). Cleared with the landing, like the
// encounter and the caches; F5 keeps it. Alerts are an optional field of the
// same version-1 record: older saves simply have none.
import { MAX_PATROL_BEAT, groundPatrolPose } from '../../src/groundPatrol.mjs';

export const PATROL_BEAT_KEY = 'shadowops.star-adventures.patrol-beat.v1';
export type PatrolAlert = { hostile: string; beat: number; x: number; y: number };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

function readRecord(storage: Store): { beat: number; alerts: PatrolAlert[] } {
  try {
    const raw = storage?.getItem(PATROL_BEAT_KEY);
    if (!raw) return { beat: 0, alerts: [] };
    const saved = JSON.parse(raw) as { version?: unknown; beat?: unknown; alerts?: unknown };
    const beat = saved?.version === 1 ? saved.beat : null;
    if (!Number.isSafeInteger(beat) || (beat as number) < 0 || (beat as number) > MAX_PATROL_BEAT)
      return { beat: 0, alerts: [] };
    const alerts = (saved.alerts ?? []) as PatrolAlert[];
    try {
      // The rules refuse malformed alerts; none may come after the clock.
      groundPatrolPose([], 0, alerts);
      if (alerts.some(alert => alert.beat > (beat as number))) throw new RangeError('Invalid alerts');
      return { beat: beat as number, alerts: alerts.map(({ hostile, beat: at, x, y }) => ({ hostile, beat: at, x, y })) };
    } catch { return { beat: beat as number, alerts: [] }; }
  } catch { return { beat: 0, alerts: [] }; }
}
/** The stored beat, or 0 when absent or not a valid beat. */
export function loadPatrolBeat(storage: Store): number {
  return readRecord(storage).beat;
}
/** The stored alerts of this landing; none when absent or not valid. */
export function loadPatrolAlerts(storage: Store): PatrolAlert[] {
  return readRecord(storage).alerts;
}
export function savePatrolBeat(beat: number, storage: Store, alerts: readonly PatrolAlert[] = []): boolean {
  if (!storage) return false;
  try {
    const raw = JSON.stringify({ version: 1, beat, ...(alerts.length ? { alerts } : {}) });
    storage.setItem(PATROL_BEAT_KEY, raw);
    return storage.getItem(PATROL_BEAT_KEY) === raw;
  } catch { return false; }
}
export function clearPatrolBeat(storage: Store): void {
  try { storage?.removeItem(PATROL_BEAT_KEY); } catch { /* storage blocked */ }
}
