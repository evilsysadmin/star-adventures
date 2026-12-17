// In-place turn-based combat on the landing map (decided 2026-12-03).
// Pure, deterministic rules: no React, renderer, storage, clock or RNG.
// The authored scene supplies terrain and hostile contacts; crew skills
// decide who can hit harder, negotiate a ceasefire or treat a wounded ally,
// so the same encounter plays differently with different away teams.
import { OFFICERS } from './crew.mjs';
import { groundSalvageCatalog } from './groundSalvage.mjs';
import { groundPatrolWorld } from './groundPatrol.mjs';

export const GROUND_COMBAT_RULES = Object.freeze({
  actionsPerRound: 3,
  moveRange: 5,
  fireRange: 6,
  parleyRange: 2,
  officerHp: 3,
  hostileHp: 2,
  hostileMove: 3,
});
// Perception (decided 2026-12-15): a contact sees ahead of itself, in a 90°
// cone up to `sight` cells with line of sight, and hears anyone within
// `hearing` cells (Manhattan) in any direction. Approaching from behind or
// the side is a real stealth route.
export const GROUND_PERCEPTION = Object.freeze({ sight: 3, hearing: 1 });
// The team's posture (Away Team roadmap step 5, decided 2026-12-16): how far
// it moves in one beat of the patrols, how far its noise carries and how far
// a contact can make it out. Walking is the original rule, unchanged.
export const DEFAULT_GROUND_STANCE = 'walk';
export const GROUND_STANCES = Object.freeze({
  walk: Object.freeze({ cellsPerBeat: 4, hearing: 1, sight: 3 }),
  run: Object.freeze({ cellsPerBeat: 8, hearing: 3, sight: 3 }),
  crawl: Object.freeze({ cellsPerBeat: 2, hearing: 0, sight: 2 }),
});
/** The posture's rules; throws on an unknown posture. */
export function groundStance(stance = DEFAULT_GROUND_STANCE) {
  if (!Object.hasOwn(GROUND_STANCES, stance)) fail('Invalid stance');
  return GROUND_STANCES[stance];
}
const FACING = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
// Recovered devices the ship has identified. They travel with the team.
// Comms and jammer make a fight easier to avoid; the Aegis carbine (decided
// 2026-12-15) lets one officer without heavy-fire training hit as hard.
export const PULSE_CARBINE = 'pulse-carbine';
export const GROUND_FIELD_GEAR = Object.freeze({
  'encrypted-comms': Object.freeze({ radioParley: true }),
  // Blinds the contacts' sensors (sight 3 → 1); it cannot stop them hearing.
  'sensor-jammer': Object.freeze({ sightPenalty: 2 }),
  [PULSE_CARBINE]: Object.freeze({ heavyFire: true }),
});
/** The carried devices that matter in an encounter, in recorded order. */
export function groundCombatGear(gear) {
  return Object.freeze(gear.filter(id => Object.hasOwn(GROUND_FIELD_GEAR, id)));
}
// Skill thresholds (crew.mjs scale 1-5).
const HEAVY_FIRE_TACTICAL = 4;
const PARLEY_DIPLOMACY = 2;
const PARLEY_TACTICAL = 4;
const TREAT_MEDICINE = 4;

export class GroundCombatError extends Error {
  constructor(message) { super(message); this.name = 'GroundCombatError'; }
}
const fail = message => { throw new GroundCombatError(message); };
const key = (x, y) => x + ',' + y;
const OFFSETS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const HEADINGS = { '0,-1': 'N', '1,0': 'E', '0,1': 'S', '-1,0': 'W' };
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const skills = id => OFFICERS.find(officer => officer.id === id)?.skills ?? null;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function surface(world, needHostiles = false) {
  const scene = world?.scenes?.surface;
  if (!scene || !Number.isSafeInteger(scene.width) || !Number.isSafeInteger(scene.height) ||
      !Array.isArray(scene.walls) || !Array.isArray(scene.objects)) fail('Invalid surface scene');
  if (needHostiles && (!Array.isArray(scene.hostiles) || !scene.hostiles.length))
    fail('Scene has no hostile contacts');
  return scene;
}
const inside = (scene, x, y) => Number.isSafeInteger(x) && Number.isSafeInteger(y) &&
  x >= 0 && y >= 0 && x < scene.width && y < scene.height;
// Terrain that blocks both movement and sight; units only block movement.
const terrain = scene => new Set([...scene.walls, ...scene.objects].map(cell => key(cell.x, cell.y)));
const freeze = state => Object.freeze({
  ...state,
  officers: Object.freeze(state.officers.map(unit => Object.freeze({ ...unit }))),
  hostiles: Object.freeze(state.hostiles.map(unit => Object.freeze({ ...unit }))),
  log: Object.freeze([...state.log]),
});
const clone = state => ({
  ...state,
  officers: state.officers.map(unit => ({ ...unit })),
  hostiles: state.hostiles.map(unit => ({ ...unit })),
  log: [...state.log],
});
const living = units => units.filter(unit => unit.hp > 0);

/**
 * Sight between two cell centres: every cell the segment crosses (sampled
 * finely, endpoints excluded) must be free of walls and station footprints.
 */
export function groundLineOfSight(world, from, to) {
  const scene = surface(world);
  const opaque = terrain(scene);
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(from.x + (to.x - from.x) * t), y = Math.round(from.y + (to.y - from.y) * t);
    if ((x === from.x && y === from.y) || (x === to.x && y === to.y)) continue;
    if (opaque.has(key(x, y))) return false;
  }
  return true;
}
const inRange = (a, b, range) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= range * range;

/** Shortest 4-way route (excluding start) to `goal`, or null. */
function route(scene, blocked, start, goal, maxSteps = Infinity) {
  const startKey = key(start.x, start.y), goalKey = key(goal.x, goal.y);
  if (startKey === goalKey) return [];
  const previous = new Map([[startKey, null]]);
  const queue = [{ ...start, depth: 0 }];
  for (let i = 0; i < queue.length && !previous.has(goalKey); i++) {
    const current = queue[i];
    if (current.depth >= maxSteps) continue;
    for (const [dx, dy] of OFFSETS) {
      const x = current.x + dx, y = current.y + dy, next = key(x, y);
      if (!inside(scene, x, y) || previous.has(next) || blocked.has(next)) continue;
      previous.set(next, key(current.x, current.y));
      queue.push({ x, y, depth: current.depth + 1 });
    }
  }
  if (!previous.has(goalKey)) return null;
  const path = [];
  for (let cell = goalKey; cell !== startKey; cell = previous.get(cell)) {
    const [x, y] = cell.split(',').map(Number);
    path.push({ x, y });
  }
  return path.reverse();
}
function unitBlockers(scene, state, except) {
  const blocked = terrain(scene);
  for (const unit of [...state.officers, ...state.hostiles])
    if (unit.hp > 0 && unit !== except) blocked.add(key(unit.x, unit.y));
  return blocked;
}

/** How far contacts see and hear the team, with the devices it carries. */
export function groundPerception(gear = []) {
  const penalty = Math.max(0, ...gear.map(id => GROUND_FIELD_GEAR[id]?.sightPenalty ?? 0));
  return { sight: Math.max(0, GROUND_PERCEPTION.sight - penalty), hearing: GROUND_PERCEPTION.hearing };
}

/**
 * How a contact notices this officer — 'heard', 'seen' — or null. The
 * officer's posture (officer.stance, walking when absent) sets how far it is
 * heard and caps how far it is seen; devices only ever blind sight.
 */
export function groundNotice(world, hostile, officer, gear = []) {
  const posture = groundStance(officer.stance ?? DEFAULT_GROUND_STANCE);
  const hearing = posture.hearing;
  const sight = Math.min(groundPerception(gear).sight, posture.sight);
  if (manhattan(officer, hostile) <= hearing) return 'heard';
  const [fx, fy] = FACING[hostile.heading] ?? [0, 0];
  const dx = officer.x - hostile.x, dy = officer.y - hostile.y;
  const ahead = dx * fx + dy * fy, aside = Math.abs(dx * fy - dy * fx);
  if (ahead > 0 && aside <= ahead && inRange(officer, hostile, sight) &&
      groundLineOfSight(world, hostile, officer)) return 'seen';
  return null;
}

/** The cells a contact would notice an officer in this posture on, for the map. */
export function groundNoticeCells(world, hostile, gear = [], stance = DEFAULT_GROUND_STANCE) {
  groundStance(stance);
  const scene = surface(world), cells = [];
  for (let y = 0; y < scene.height; y++) for (let x = 0; x < scene.width; x++)
    if ((x !== hostile.x || y !== hostile.y) && groundNotice(world, hostile, { x, y, stance }, gear))
      cells.push({ x, y });
  return cells;
}

/** Officer/contact pairs where the contact notices the officer. */
export function groundContacts(world, officers, hostiles = surface(world).hostiles ?? [], gear = []) {
  const pairs = [];
  for (const officer of officers) for (const hostile of hostiles) {
    if ((hostile.hp ?? 1) <= 0) continue;
    if (groundNotice(world, hostile, officer, gear)) pairs.push({ officer: officer.id, hostile: hostile.id });
  }
  return pairs;
}

/**
 * What the contacts do about these officers, in a world posed for the beat
 * (Away Team roadmap step 6, decided 2026-12-17). Seen by any contact, or
 * heard by one already alerted, is combat. Heard alone alerts that contact:
 * { combat: false, heard: [{ hostile, officer, x, y }] }, one entry per
 * contact, at the first officer it heard. Nobody noticed: heard is empty.
 * @param {any} world @param {any[]} officers @param {string[]} [gear]
 * @returns {{combat: boolean, heard: Array<{hostile: string, officer: string, x: number, y: number}>}}
 */
export function groundAlarm(world, officers, gear = []) {
  const heard = [];
  for (const hostile of surface(world).hostiles ?? []) {
    if ((hostile.hp ?? 1) <= 0) continue;
    for (const officer of officers) {
      const how = groundNotice(world, hostile, officer, gear);
      if (how === 'seen' || (how && hostile.alerted)) return { combat: true, heard: [] };
      if (how && !heard.some(entry => entry.hostile === hostile.id))
        heard.push({ hostile: hostile.id, officer: officer.id, x: officer.x, y: officer.y });
    }
  }
  return { combat: false, heard };
}

/** Index of the first cell of a walk where that officer would make contact, or -1. */
export function firstContactOnPath(world, officerId, path, hostiles = surface(world).hostiles ?? []) {
  return path.findIndex(cell => groundContacts(world, [{ id: officerId, ...cell }], hostiles).length > 0);
}

/**
 * A walk that meets a contact on the way stops there (Away Team roadmap,
 * perception step). The walking officers advance one cell per step
 * together; the first step at which any of them is seen or heard is where
 * every walker stops. Returns { step, stops } or null if the whole walk
 * stays unnoticed. walks: [{ officerId, path: [start, ..., end] }].
 */
export function groundWalkContact(world, walks, gear = []) {
  if (!Array.isArray(walks)) fail('Invalid walks');
  for (const walk of walks)
    if (!walk || typeof walk.officerId !== 'string' || !Array.isArray(walk.path) || !walk.path.length) fail('Invalid walks');
  const at = (walk, step) => walk.path[Math.min(step, walk.path.length - 1)];
  const longest = Math.max(0, ...walks.map(walk => walk.path.length - 1));
  for (let step = 1; step <= longest; step++) {
    const officers = walks.map(walk => ({ id: walk.officerId, ...at(walk, step) }));
    if (groundContacts(world, officers, undefined, gear).length)
      return { step, stops: walks.map(walk => ({ officerId: walk.officerId, x: at(walk, step).x, y: at(walk, step).y })) };
  }
  return null;
}

/** Contact: the squad, where it actually stands, meets the authored hostiles. */
export function startGroundCombat(world, officers, gear = []) {
  const scene = surface(world, true);
  if (!Array.isArray(gear) || new Set(gear).size !== gear.length ||
      gear.some(id => !Object.hasOwn(GROUND_FIELD_GEAR, id))) fail('Invalid field gear');
  if (!Array.isArray(officers) || officers.length < 1 || officers.length > 6) fail('Invalid squad');
  const seen = new Set(), blocked = terrain(scene);
  for (const hostile of scene.hostiles) seen.add(key(hostile.x, hostile.y));
  const ids = new Set();
  for (const officer of officers) {
    if (!skills(officer?.id) || ids.has(officer.id) || !inside(scene, officer.x, officer.y) ||
        blocked.has(key(officer.x, officer.y)) || seen.has(key(officer.x, officer.y)))
      fail('Invalid officer placement');
    ids.add(officer.id); seen.add(key(officer.x, officer.y));
  }
  const { actionsPerRound, officerHp, hostileHp } = GROUND_COMBAT_RULES;
  return freeze({
    version: 1, phase: 'squad', round: 1,
    officers: officers.map(({ id, x, y }) => ({ id, x, y, hp: officerHp, ap: actionsPerRound })),
    hostiles: scene.hostiles.map(({ id, label, x, y, heading }) =>
      ({ id, label, x, y, heading, hp: hostileHp })),
    log: [{ type: 'contact', round: 1 }],
    ...(gear.length ? { gear: Object.freeze([...gear]) } : {}),
  });
}

/** Who carries the carbine: the first officer of the landing order who
 *  lacks heavy-fire training. Fixed at contact; it is not handed over. */
export function groundCarbineCarrier(state) {
  if (!state.gear?.includes(PULSE_CARBINE)) return null;
  return state.officers.find(unit => skills(unit.id).tactical < HEAVY_FIRE_TACTICAL)?.id ?? null;
}

function actor(state, officerId) {
  if (state.phase !== 'squad') fail('Combat is not awaiting squad orders');
  const officer = state.officers.find(unit => unit.id === officerId);
  if (!officer || officer.hp <= 0) fail('Officer cannot act');
  if (officer.ap < 1) fail('No orders left this round');
  return officer;
}

/** Where this officer could go with one order, or why not (no state change). */
export function combatMovePreview(world, state, officerId, target) {
  const scene = surface(world);
  const officer = state.officers.find(unit => unit.id === officerId);
  if (state.phase !== 'squad') return { ok: false, reason: 'not-squad-phase' };
  if (!officer || officer.hp <= 0) return { ok: false, reason: 'officer-down' };
  if (officer.ap < 1) return { ok: false, reason: 'no-orders' };
  if (!inside(scene, target?.x, target?.y)) return { ok: false, reason: 'outside' };
  const path = route(scene, unitBlockers(scene, state, officer), officer, target, GROUND_COMBAT_RULES.moveRange);
  if (!path || !path.length) return { ok: false, reason: 'unreachable' };
  return { ok: true, path };
}

/** Every cell one move order can reach for this officer (empty if it cannot act). */
export function combatReachable(world, state, officerId) {
  const scene = surface(world);
  const officer = state.officers.find(unit => unit.id === officerId);
  if (state.phase !== 'squad' || !officer || officer.hp <= 0 || officer.ap < 1) return [];
  const blocked = unitBlockers(scene, state, officer);
  const seen = new Set([key(officer.x, officer.y)]), out = [];
  const queue = [{ x: officer.x, y: officer.y, depth: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    if (current.depth >= GROUND_COMBAT_RULES.moveRange) continue;
    for (const [dx, dy] of OFFSETS) {
      const x = current.x + dx, y = current.y + dy, next = key(x, y);
      if (!inside(scene, x, y) || seen.has(next) || blocked.has(next)) continue;
      seen.add(next); out.push(next);
      queue.push({ x, y, depth: current.depth + 1 });
    }
  }
  return out;
}

/** Exploration world after a resolved encounter: the area is clear. Downed
 *  contacts are gone and, under a ceasefire, the live ones stand down and
 *  withdraw, so no contact can end up on a cell the squad's saved route uses. */
export function groundWorldAfterCombat(world, state) {
  if (!['victory', 'truce'].includes(state.phase)) fail('Encounter is not resolved');
  const scene = surface(world);
  return { ...world, scenes: { ...world.scenes, surface: { ...scene, hostiles: [] } } };
}

/** Move up to moveRange cells around terrain and units; costs one order. */
export function combatMove(world, state, officerId, target) {
  const scene = surface(world);
  const next = clone(state);
  const officer = actor(next, officerId);
  if (!inside(scene, target?.x, target?.y)) fail('Destination outside map');
  const path = route(scene, unitBlockers(scene, next, officer), officer, target, GROUND_COMBAT_RULES.moveRange);
  if (!path || !path.length) fail('Destination unreachable this order');
  officer.x = target.x; officer.y = target.y; officer.ap -= 1;
  next.log.push({ type: 'move', round: next.round, officer: officerId, path });
  return freeze(next);
}

/** What a shot from this officer at this contact would do, or why not. */
export function combatShotPreview(world, state, officerId, hostileId) {
  const scene = surface(world);
  const officer = state.officers.find(unit => unit.id === officerId);
  const hostile = state.hostiles.find(unit => unit.id === hostileId);
  if (state.phase !== 'squad') return { ok: false, reason: 'not-squad-phase' };
  if (!officer || officer.hp <= 0) return { ok: false, reason: 'officer-down' };
  if (officer.ap < 1) return { ok: false, reason: 'no-orders' };
  if (!hostile || hostile.hp <= 0) return { ok: false, reason: 'target-down' };
  if (!inRange(officer, hostile, GROUND_COMBAT_RULES.fireRange)) return { ok: false, reason: 'out-of-range' };
  if (!groundLineOfSight({ scenes: { surface: scene } }, officer, hostile)) return { ok: false, reason: 'no-line-of-sight' };
  const trained = skills(officerId).tactical >= HEAVY_FIRE_TACTICAL;
  const carbine = !trained && groundCarbineCarrier(state) === officerId;
  const damage = trained || carbine ? 2 : 1;
  return { ok: true, damage, remainingHp: Math.max(0, hostile.hp - damage), ...(carbine ? { carbine: true } : {}) };
}

export function combatFire(world, state, officerId, hostileId) {
  const preview = combatShotPreview(world, state, officerId, hostileId);
  if (!preview.ok) fail('Shot not possible: ' + preview.reason);
  const next = clone(state);
  const officer = actor(next, officerId);
  const hostile = next.hostiles.find(unit => unit.id === hostileId);
  officer.ap -= 1;
  hostile.hp = preview.remainingHp;
  next.log.push({ type: 'fire', round: next.round, officer: officerId, hostile: hostileId,
    damage: preview.damage, remainingHp: hostile.hp });
  if (!living(next.hostiles).length) {
    next.phase = 'victory';
    next.log.push({ type: 'victory', round: next.round });
  }
  return freeze(next);
}

/** Ceasefire: a qualified negotiator, close and in sight of a live contact,
 *  or on the contacts' own channel once their communicator is deciphered. */
export function combatParleyPreview(world, state, officerId) {
  const officer = state.officers.find(unit => unit.id === officerId);
  if (state.phase !== 'squad') return { ok: false, reason: 'not-squad-phase' };
  if (!officer || officer.hp <= 0) return { ok: false, reason: 'officer-down' };
  if (officer.ap < 1) return { ok: false, reason: 'no-orders' };
  const crew = skills(officerId);
  if (!(crew.diplomacy >= PARLEY_DIPLOMACY || crew.tactical >= PARLEY_TACTICAL))
    return { ok: false, reason: 'not-a-negotiator' };
  const near = living(state.hostiles).some(hostile => manhattan(officer, hostile) <= GROUND_COMBAT_RULES.parleyRange &&
    groundLineOfSight(world, officer, hostile));
  if (near) return { ok: true };
  return state.gear?.some(id => GROUND_FIELD_GEAR[id].radioParley)
    ? { ok: true, radio: true } : { ok: false, reason: 'too-far' };
}

export function combatParley(world, state, officerId) {
  const preview = combatParleyPreview(world, state, officerId);
  if (!preview.ok) fail('Ceasefire not possible: ' + preview.reason);
  const next = clone(state);
  actor(next, officerId).ap -= 1;
  next.phase = 'truce';
  next.log.push({ type: 'truce', round: next.round, officer: officerId });
  return freeze(next);
}

/** A trained medic restores one point to themself or an adjacent ally. */
export function combatTreat(world, state, medicId, targetId) {
  const next = clone(state);
  const medic = actor(next, medicId);
  if (skills(medicId).medicine < TREAT_MEDICINE) fail('Officer is not a medic');
  const target = next.officers.find(unit => unit.id === targetId);
  if (!target || target.hp <= 0) fail('Target cannot be treated');
  if (manhattan(medic, target) > 1) fail('Target not adjacent');
  if (target.hp >= GROUND_COMBAT_RULES.officerHp) fail('Target is unhurt');
  medic.ap -= 1;
  target.hp += 1;
  next.log.push({ type: 'treat', round: next.round, officer: medicId, target: targetId, hp: target.hp });
  return freeze(next);
}

function nearestOfficer(hostile, officers) {
  return [...officers].sort((a, b) => manhattan(hostile, a) - manhattan(hostile, b) || byId(a, b))[0];
}
function hostileShot(world, next, hostile) {
  const targets = living(next.officers).filter(officer =>
    inRange(hostile, officer, GROUND_COMBAT_RULES.fireRange) && groundLineOfSight(world, hostile, officer));
  if (!targets.length) return false;
  const target = nearestOfficer(hostile, targets);
  target.hp = Math.max(0, target.hp - 1);
  if (target.hp === 0) target.ap = 0;
  next.log.push({ type: 'hostile-fire', round: next.round, hostile: hostile.id, officer: target.id,
    remainingHp: target.hp });
  return true;
}

/** Squad hands over; every live contact acts once: it shoots the nearest
 *  officer in range and sight, otherwise it closes in (moving costs its shot,
 *  so the squad always gets a turn to react to an approach). */
export function combatEndTurn(world, state) {
  const scene = surface(world);
  if (state.phase !== 'squad') fail('Combat is not awaiting squad orders');
  const next = clone(state);
  next.log.push({ type: 'end-turn', round: next.round });
  for (const hostile of living(next.hostiles).sort(byId)) {
    if (!living(next.officers).length) break;
    if (hostileShot(world, next, hostile)) continue;
    const goal = nearestOfficer(hostile, living(next.officers));
    const blocked = unitBlockers(scene, next, hostile);
    blocked.delete(key(goal.x, goal.y));
    const path = (route(scene, blocked, hostile, goal) ?? []).slice(0, -1)
      .slice(0, GROUND_COMBAT_RULES.hostileMove);
    if (path.length) {
      const last = path.at(-1), before = path.at(-2) ?? hostile;
      hostile.heading = HEADINGS[key(last.x - before.x, last.y - before.y)] ?? hostile.heading;
      hostile.x = last.x; hostile.y = last.y;
      next.log.push({ type: 'hostile-move', round: next.round, hostile: hostile.id, path });
    }
  }
  if (!living(next.officers).length) {
    next.phase = 'defeat';
    next.log.push({ type: 'defeat', round: next.round });
    return freeze(next);
  }
  next.round += 1;
  for (const officer of next.officers) officer.ap = officer.hp > 0 ? GROUND_COMBAT_RULES.actionsPerRound : 0;
  return freeze(next);
}

/** Inventory ownership is a read-only projection of accepted loot events.
 * Existing combat journals have no such events and restore unchanged. */
export function groundRecoveredEquipment(state,officerId){
  return Object.freeze(state.log.filter(event=>event.type==='loot'&&event.officer===officerId)
    .flatMap(event=>groundSalvageCatalog(event.hostile).filter(item=>item.instanceId===event.item)));
}

/** Inspect only a fallen contact reachable by a living officer.
 * This first slice covers the active squad turn. Post-encounter exploration
 * will require its own verified position history before accepting transfers. */
export function groundLootPreview(world,state,officerId,hostileId){
  const officer=state.officers.find(unit=>unit.id===officerId);
  const hostile=state.hostiles.find(unit=>unit.id===hostileId);
  if(state.phase!=='squad')return {ok:false,reason:'not-squad-phase',items:[]};
  if(!officer||officer.hp<=0)return {ok:false,reason:'officer-down',items:[]};
  if(!hostile||hostile.hp!==0)return {ok:false,reason:'not-fallen',items:[]};
  if(manhattan(officer,hostile)>1)return {ok:false,reason:'too-far',items:[]};
  if(!groundLineOfSight(world,officer,hostile))return {ok:false,reason:'no-line-of-sight',items:[]};
  const taken=new Set(state.log.filter(event=>event.type==='loot').map(event=>event.item));
  return {ok:true,items:groundSalvageCatalog(hostile.id).filter(item=>!taken.has(item.instanceId))};
}
export function combatLoot(world,state,officerId,hostileId,instanceId){
  const preview=groundLootPreview(world,state,officerId,hostileId);
  if(!preview.ok)fail('Loot not possible: '+preview.reason);
  const item=preview.items.find(entry=>entry.instanceId===instanceId);
  if(!item)fail('Loot item unavailable');
  const next=clone(state);
  actor(next,officerId).ap-=1;
  next.log.push(Object.freeze({type:'loot',round:next.round,officer:officerId,hostile:hostileId,item:item.instanceId}));
  return freeze(next);
}

const COMMANDS = {
  move: (world, state, c) => combatMove(world, state, c.officer, { x: c.x, y: c.y }),
  fire: (world, state, c) => combatFire(world, state, c.officer, c.hostile),
  parley: (world, state, c) => combatParley(world, state, c.officer),
  treat: (world, state, c) => combatTreat(world, state, c.officer, c.target),
  'end-turn': (world, state) => combatEndTurn(world, state),
  loot: (world, state, c) => combatLoot(world, state, c.officer, c.hostile, c.item),
};
/** Rebuild combat from the contact positions and the order journal. */
/**
 * Replays an encounter that began at patrol `beat` (0: the authored poses),
 * with the contacts posed by the landing's alerts up to then.
 * @param {any} world @param {any[]} officers @param {any[]} commands
 * @param {string[]} [gear] @param {number} [beat]
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 */
export function replayGroundCombat(world, officers, commands, gear = [], beat = 0, alerts = []) {
  if (!Array.isArray(commands) || commands.length > 2048) fail('Invalid combat journal');
  let state = startGroundCombat(groundPatrolWorld(world, beat, alerts), officers, gear);
  for (const command of commands) {
    const apply = COMMANDS[command?.type];
    if (!apply) fail('Unknown combat command');
    state = apply(world, state, command);
  }
  return state;
}
