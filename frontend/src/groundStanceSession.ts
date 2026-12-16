// The team's posture on the current landing (Away Team roadmap step 5,
// decided 2026-12-16). Cleared with the landing, like the patrol clock; F5
// keeps it. Walking is the default and needs no record.
import { DEFAULT_GROUND_STANCE, GROUND_STANCES } from '../../src/groundCombat.mjs';

export const STANCE_KEY = 'shadowops.star-adventures.stance.v1';
export type GroundStance = 'walk' | 'run' | 'crawl';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

export const isGroundStance = (value: unknown): value is GroundStance =>
  typeof value === 'string' && Object.hasOwn(GROUND_STANCES, value);

/** The stored posture, or walking when absent or not a posture. */
export function loadGroundStance(storage: Store): GroundStance {
  try {
    const raw = storage?.getItem(STANCE_KEY);
    if (!raw) return DEFAULT_GROUND_STANCE as GroundStance;
    const saved = JSON.parse(raw) as { version?: unknown; stance?: unknown };
    return saved?.version === 1 && isGroundStance(saved.stance)
      ? saved.stance : DEFAULT_GROUND_STANCE as GroundStance;
  } catch { return DEFAULT_GROUND_STANCE as GroundStance; }
}
export function saveGroundStance(stance: GroundStance, storage: Store): boolean {
  if (!storage || !isGroundStance(stance)) return false;
  try {
    const raw = JSON.stringify({ version: 1, stance });
    storage.setItem(STANCE_KEY, raw);
    return storage.getItem(STANCE_KEY) === raw;
  } catch { return false; }
}
export function clearGroundStance(storage: Store): void {
  try { storage?.removeItem(STANCE_KEY); } catch { /* storage blocked */ }
}
