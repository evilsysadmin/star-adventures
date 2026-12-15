// Hidden surface caches: a qualified scientist who has one in sight detects
// it; then any officer beside it can take what it holds. Every entry carries
// the route snapshot that proves where the officer stood. Pure rules: no UI,
// storage or randomness. Local replay integrity only, not anti-cheat.
import { OFFICERS } from './crew.mjs';
import { startAwayTeam } from './awayTeam.mjs';
import { replayGroundSquadPositions } from './groundSquadPositions.mjs';
import { groundVisionCells } from './groundFogOfWar.mjs';
import { groundCacheCatalog } from './groundSalvage.mjs';

export const CACHE_SCIENCE = 3;
export const GROUND_CACHE_VERSION = 1;
const fail = message => { throw new RangeError(message); };
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join('|') === keys.slice().sort().join('|');
const refuse = reason => ({ ok: false, reason, items: [] });

export const startGroundCache = () => ({ version: GROUND_CACHE_VERSION, entries: [] });
export const groundCaches = world => world.scenes.surface.caches ?? [];

// Positions are replayed on bare terrain: an encounter may have cleared
// contacts the route later crossed, and caches never depend on them.
function terrain(world) {
  const surface = world.scenes.surface;
  return { ...world, scenes: { ...world.scenes, surface: { ...surface, hostiles: [] } } };
}
function standing(world, snapshot, officerId) {
  if (!snapshot || !Array.isArray(snapshot.squad) || !snapshot.squad.includes(officerId)) return null;
  const away = { ...startAwayTeam(), squad: [...snapshot.squad] };
  return replayGroundSquadPositions(terrain(world), away, snapshot).officers
    .find(officer => officer.id === officerId) ?? null;
}
function find(world, cacheId) {
  return groundCaches(world).find(cache => cache.id === cacheId) ?? null;
}
function state(world, journal) {
  if (!exact(journal, ['version', 'entries']) || journal.version !== GROUND_CACHE_VERSION ||
    !Array.isArray(journal.entries)) fail('Invalid cache journal');
  const limit = groundCaches(world).reduce((n, cache) => n + 1 + groundCacheCatalog(cache.id).length, 0);
  if (journal.entries.length > limit) fail('Invalid cache journal');
  let current = { detected: [], taken: [] };
  for (const entry of journal.entries) current = apply(world, current, entry);
  return current;
}
function detection(world, current, snapshot, officerId, cacheId) {
  const cache = find(world, cacheId);
  if (!cache) return refuse('unknown-cache');
  if (current.detected.some(item => item.cache === cacheId)) return refuse('already-detected');
  const officer = OFFICERS.find(item => item.id === officerId);
  const at = standing(world, snapshot, officerId);
  if (!officer || !at) return refuse('not-deployed');
  if (officer.skills.science < CACHE_SCIENCE) return refuse('not-a-scientist');
  if (!groundVisionCells(world.scenes.surface, [at]).has(cache.x + ',' + cache.y)) return refuse('out-of-sight');
  return { ok: true, items: [] };
}
function access(world, current, snapshot, officerId, cacheId) {
  const cache = find(world, cacheId);
  if (!cache) return refuse('unknown-cache');
  if (!current.detected.some(item => item.cache === cacheId)) return refuse('undetected');
  const at = standing(world, snapshot, officerId);
  if (!at) return refuse('not-deployed');
  if (Math.abs(at.x - cache.x) + Math.abs(at.y - cache.y) > 1) return refuse('too-far');
  const taken = new Set(current.taken.map(item => item.instanceId));
  return { ok: true, items: groundCacheCatalog(cacheId).filter(item => !taken.has(item.instanceId)) };
}
function apply(world, current, entry) {
  const detect = exact(entry, ['type', 'cache', 'officer', 'snapshot']) && entry.type === 'detect';
  const take = exact(entry, ['type', 'cache', 'officer', 'item', 'snapshot']) && entry.type === 'take';
  if (!detect && !take) fail('Invalid cache entry');
  const preview = (detect ? detection : access)(world, current, entry.snapshot, entry.officer, entry.cache);
  if (!preview.ok) fail('Cache order not possible: ' + preview.reason);
  if (detect) return { ...current, detected: [...current.detected, { cache: entry.cache, officer: entry.officer }] };
  const item = preview.items.find(candidate => candidate.instanceId === entry.item);
  if (!item) fail('Cache item unavailable');
  return { ...current, taken: [...current.taken, { ...item, recoveredBy: entry.officer, source: entry.cache }] };
}

/** What this landing has found and taken, rebuilt from the journal. */
export function replayGroundCache(world, journal) {
  const current = state(world, journal);
  return Object.freeze({
    detected: Object.freeze(current.detected.map(item => Object.freeze({ ...item }))),
    taken: Object.freeze(current.taken.map(item => Object.freeze({ ...item }))),
  });
}
export function groundCacheDetectPreview(world, journal, snapshot, officerId, cacheId) {
  return detection(world, state(world, journal), snapshot, officerId, cacheId);
}
export function groundCacheTakePreview(world, journal, snapshot, officerId, cacheId) {
  return access(world, state(world, journal), snapshot, officerId, cacheId);
}
function append(world, journal, entry) {
  const raw = JSON.stringify(entry.snapshot);
  if (typeof raw !== 'string' || raw.length > 100_000) fail('Invalid cache snapshot');
  const next = { version: GROUND_CACHE_VERSION, entries: [...journal.entries, { ...entry, snapshot: JSON.parse(raw) }] };
  state(world, next);
  return next;
}
/** Record a detection, never mutating the caller's journal. */
export function detectGroundCache(world, journal, snapshot, officerId, cacheId) {
  return append(world, journal, { type: 'detect', cache: cacheId, officer: officerId, snapshot });
}
/** Record one item taken from a detected cache. */
export function takeFromGroundCache(world, journal, snapshot, officerId, cacheId, instanceId) {
  return append(world, journal, { type: 'take', cache: cacheId, officer: officerId, item: instanceId, snapshot });
}
