// Browser session for in-place landing combat. The pure rules live in
// src/groundCombat.mjs; this module only stores the contact positions and
// the order journal, and rebuilds state by replay (saved state is never
// trusted). After a resolved encounter it derives the exploration world.
import {
  replayGroundCombat, groundWorldAfterCombat, GROUND_COMBAT_RULES,
} from '../../src/groundCombat.mjs';

import { replayResolvedSalvage } from '../../src/groundResolvedSalvage.mjs';
import type { GroundSnapshot } from './groundSquadSession';

export const GROUND_COMBAT_KEY = 'shadowops.star-adventures.ground-combat.v1';
export type CombatCell = {id: string; x: number; y: number};
export type CombatCommand =
  | {type: 'move'; officer: string; x: number; y: number}
  | {type: 'fire'; officer: string; hostile: string}
  | {type: 'parley'; officer: string}
  | {type: 'treat'; officer: string; target: string}
  | {type: 'end-turn'}
  | {type: 'loot'; officer: string; hostile: string; item: string};
export type CombatRecord = {
  version: 1;
  start: CombatCell[];
  journal: CombatCommand[];
  resolved: null | 'victory' | 'truce';
  /** Field devices carried when contact was made; absent without any. */
  gear?: string[];
  /** Patrol beat at contact (where the contacts stood); absent means 0. */
  beat?: number;
  /** Alerts of the landing up to contact (they pose the contacts); absent without any. */
  alerts?: Array<{hostile: string; beat: number; x: number; y: number}>;
  salvage?: Array<{officer:string;hostile:string;item:string;snapshot:GroundSnapshot}|
    {officer:string;hostile:string;item:string;terms:true}>;
};
export type CombatOfficer = {id: string; x: number; y: number; hp: number; ap: number};
export type CombatHostile = {id: string; label: string; x: number; y: number; heading: string; hp: number};
export type CombatLogEvent = {type: string; round: number; officer?: string; hostile?: string;
  target?: string; item?: string; damage?: number; remainingHp?: number; hp?: number; path?: Array<{x:number;y:number}>};
export type CombatState = {
  version: 1; phase: 'squad' | 'victory' | 'truce' | 'defeat'; round: number;
  officers: readonly CombatOfficer[]; hostiles: readonly CombatHostile[]; log: readonly CombatLogEvent[];
};
export const COMBAT_RULES = GROUND_COMBAT_RULES as {
  actionsPerRound: number; moveRange: number; fireRange: number; parleyRange: number;
  officerHp: number; hostileHp: number; hostileMove: number;
};

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

export function combatState(world: unknown, record: CombatRecord): CombatState {
  if(record.resolved) return replayResolvedSalvage(world,record) as CombatState;
  if(Object.hasOwn(record,'salvage')) throw new RangeError('Unresolved salvage journal');
  return replayGroundCombat(world, record.start, record.journal, record.gear, record.beat ?? 0, record.alerts ?? []) as CombatState;
}

/** A stored encounter that replays under the current rules, or null. */
export function loadGroundCombat(world: unknown, storage: Store): CombatRecord | null {
  try {
    const raw = storage?.getItem(GROUND_COMBAT_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as CombatRecord;
    if (record?.version !== 1 || !Array.isArray(record.start) || !Array.isArray(record.journal) ||
        ![null, 'victory', 'truce'].includes(record.resolved)) return null;
    const state = combatState(world, record);
    if (record.resolved && state.phase !== record.resolved) return null;
    return record;
  } catch {
    return null;
  }
}

export function saveGroundCombat(record: CombatRecord, storage: Store): boolean {
  if(!storage)return false;
  try { storage.setItem(GROUND_COMBAT_KEY, JSON.stringify(record)); return true; }
  catch { return false; }
}

export function clearGroundCombat(storage: Store): void {
  try { storage?.removeItem(GROUND_COMBAT_KEY); } catch { /* storage blocked */ }
}

/** The surface the squad explores: authored, or as a resolved fight left it. */
export function explorationWorld<W>(world: W, record: CombatRecord | null): W {
  if (!record?.resolved) return world;
  return groundWorldAfterCombat(world, combatState(world, record)) as W;
}

/**
 * Where the squad's eyes are during an encounter, from the replayed state:
 * `now` is every officer's current cell, `trail` every cell an officer stood
 * on or walked through since contact. Fog memory derives from this, so
 * terrain seen mid-fight is never forgotten, also after F5.
 */
export function combatSight(record: CombatRecord, state: CombatState):
  {now: Array<{x: number; y: number}>; trail: Array<{x: number; y: number}>} {
  const trail = record.start.map(({x, y}) => ({x, y}));
  for (const event of state.log) {
    if (event.type === 'move' && event.path) trail.push(...event.path.map(({x, y}) => ({x, y})));
  }
  return {now: state.officers.map(({x, y}) => ({x, y})), trail};
}

const OFFICER_NAMES: Record<string, string> = {venn: 'Venn', dorn: 'Dorn', mira: 'Mira'};
const who = (id?: string) => (id && OFFICER_NAMES[id]) ?? id ?? '';
/** Short Spanish line for a combat log event (presentation only). */
export function describeCombatEvent(event: CombatLogEvent, hostiles: readonly CombatHostile[]): string {
  const foe = (id?: string) => hostiles.find(h => h.id === id)?.label ?? id ?? '';
  switch (event.type) {
    case 'contact': return 'Contacto hostil. Turno del equipo.';
    case 'move': return who(event.officer) + ' avanza.';
    case 'fire': return who(event.officer) + ' dispara a ' + foe(event.hostile) + ' (−' + event.damage + ')' +
      (event.remainingHp === 0 ? ': abatido.' : '.');
    case 'truce': return who(event.officer) + ' consigue un alto el fuego.';
    case 'treat': return who(event.officer) + ' atiende a ' + who(event.target) + ' (PV ' + event.hp + ').';
    case 'loot': return who(event.officer) + ' recupera equipo de ' + foe(event.hostile) + '.';
    case 'end-turn': return 'Fin del turno ' + event.round + '. Turno enemigo.';
    case 'hostile-move': return foe(event.hostile) + ' se acerca.';
    case 'hostile-fire': return foe(event.hostile) + ' dispara a ' + who(event.officer) +
      (event.remainingHp === 0 ? ': abatido.' : ' (PV ' + event.remainingHp + ').');
    case 'victory': return 'Contactos neutralizados.';
    case 'defeat': return 'El equipo ha caído.';
    default: return '';
  }
}

export const SHOT_REASONS: Record<string, string> = {
  'no-line-of-sight': 'Sin línea de visión', 'out-of-range': 'Fuera de alcance',
  'no-orders': 'Sin órdenes', 'officer-down': 'Oficial abatido', 'target-down': 'Ya abatido',
  'not-squad-phase': 'Turno enemigo', 'not-a-negotiator': 'No sabe negociar',
  'too-far': 'Demasiado lejos', 'select-one': 'Elige un oficial', unreachable: 'Sin ruta en una orden', outside: 'Fuera del mapa',
};
