// Per-landing journal of hidden caches found and opened. Cleared with the
// landing; banked into the hold before a return transport is published.
import { startGroundCache, replayGroundCache } from '../../src/groundCache.mjs';
import type { GroundSnapshot } from './groundSquadSession.ts';

export const GROUND_CACHE_KEY = 'shadowops.star-adventures.ground-cache.v1';
export type CacheEntry =
  | { type: 'detect'; cache: string; officer: string; snapshot: GroundSnapshot }
  | { type: 'take'; cache: string; officer: string; item: string; snapshot: GroundSnapshot };
export type CacheJournal = { version: 1; entries: CacheEntry[] };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

/** A stored journal that replays under the current rules, or a fresh one. */
export function loadGroundCache(world: unknown, storage: Store): CacheJournal {
  try {
    const raw = storage?.getItem(GROUND_CACHE_KEY);
    if (!raw) return startGroundCache() as CacheJournal;
    const journal = JSON.parse(raw) as CacheJournal;
    replayGroundCache(world, journal);
    return journal;
  } catch { return startGroundCache() as CacheJournal; }
}
export function saveGroundCache(journal: CacheJournal, storage: Store): boolean {
  if (!storage) return false;
  try {
    const raw = JSON.stringify(journal);
    storage.setItem(GROUND_CACHE_KEY, raw);
    return storage.getItem(GROUND_CACHE_KEY) === raw;
  } catch { return false; }
}
export function clearGroundCache(storage: Store): void {
  try { storage?.removeItem(GROUND_CACHE_KEY); } catch { /* storage blocked */ }
}
