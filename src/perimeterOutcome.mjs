// The optional K-47 perimeter is settled by the in-place landing encounter
// (decided 2026-12-15): a ceasefire or victory on the map, whether contact
// came from walking into the contacts or from hailing them at the beacon.
// The proof is the resolved encounter record itself, replayed. Pure rules.
import { replayGroundCombat } from './groundCombat.mjs';

const fail = message => { throw new RangeError(message); };
const KEYS = ['alerts', 'beat', 'gear', 'journal', 'resolved', 'start', 'version'];

/** 'truce' | 'victory' proven by a resolved encounter record, or throws. */
export function perimeterEncounterOutcome(world, record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record) ||
    Object.keys(record).some(key => !KEYS.includes(key)) || record.version !== 1 ||
    !Array.isArray(record.start) || !Array.isArray(record.journal) ||
    (record.gear !== undefined && !Array.isArray(record.gear)) ||
    (record.alerts !== undefined && !Array.isArray(record.alerts))) fail('Invalid perimeter record');
  if (record.resolved !== 'truce' && record.resolved !== 'victory') fail('Perimeter not resolved');
  // Only the encounter's own commands: the record cannot carry later salvage.
  const state = replayGroundCombat(world, record.start, record.journal, record.gear ?? [], record.beat ?? 0,
    record.alerts ?? []);
  if (state.phase !== record.resolved) fail('Perimeter outcome does not match its encounter');
  return record.resolved;
}
