// Postures and time on the landing map (Away Team roadmap step 5, decided
// 2026-12-16). An order takes as many patrol beats as its longest walk needs
// at the team's posture, so distance matters: the patrols keep walking their
// rounds while the team crosses the map. Pure rules, no UI or clock.
import { DEFAULT_GROUND_STANCE, GroundCombatError, groundAlarm, groundStance } from './groundCombat.mjs';
import { MAX_PATROL_BEAT, groundPatrolWorld } from './groundPatrol.mjs';

const fail = message => { throw new GroundCombatError(message); };
const isCell = cell => cell && Number.isSafeInteger(cell.x) && Number.isSafeInteger(cell.y);

/**
 * Patrol beats an order of this many cells takes; never less than one.
 * @param {number} cells @param {string} [stance] @returns {number}
 */
export function groundStanceBeats(cells, stance = DEFAULT_GROUND_STANCE) {
  if (!Number.isSafeInteger(cells) || cells < 0) fail('Invalid walk length');
  return Math.max(1, Math.ceil(cells / groundStance(stance).cellsPerBeat));
}

/**
 * Walks the team in this posture from patrol beat `beat`.
 *
 * Walkers advance one cell per step together; step s happens while the
 * patrols stand at beat + floor((s - 1) / cellsPerBeat), posed with the
 * landing's `alerts`. The first step at which any walker, or any officer
 * standing in `others`, is noticed is where every walker stops:
 * { contact: { step, beat, stops, combat, alerts }, beats } with the beats
 * the order took until then. combat is true when a contact sees the team or
 * hears it while alerted; otherwise the contacts only heard it, and `alerts`
 * holds the new alerts to add to the landing's. Unnoticed: { contact: null,
 * beats }, the beats the whole order takes.
 * @param {any} world
 * @param {Array<{officerId: string, path: Array<{x: number, y: number}>}>} walks
 * @param {{beat?: number, stance?: string, gear?: string[], others?: Array<{id: string, x: number, y: number}>, alerts?: Array<{hostile: string, beat: number, x: number, y: number}>}} [options]
 * @returns {{contact: {step: number, beat: number, stops: Array<{officerId: string, x: number, y: number}>, combat: boolean, alerts: Array<{hostile: string, beat: number, x: number, y: number}>} | null, beats: number}}
 */
export function groundStanceWalk(world, walks, { beat = 0, stance = DEFAULT_GROUND_STANCE, gear = [], others = [], alerts = [] } = {}) {
  if (!Array.isArray(walks)) fail('Invalid walks');
  for (const walk of walks)
    if (!walk || typeof walk.officerId !== 'string' || !Array.isArray(walk.path) ||
        !walk.path.length || !walk.path.every(isCell)) fail('Invalid walks');
  if (!Array.isArray(others) || !others.every(officer => typeof officer?.id === 'string' && isCell(officer)))
    fail('Invalid standing officers');
  if (!Number.isSafeInteger(beat) || beat < 0 || beat > MAX_PATROL_BEAT) fail('Invalid patrol beat');
  groundPatrolWorld(world, beat, alerts); // refuses malformed alerts before any beat passes
  const { cellsPerBeat } = groundStance(stance);
  const at = (walk, step) => walk.path[Math.min(step, walk.path.length - 1)];
  const longest = Math.max(0, ...walks.map(walk => walk.path.length - 1));
  const standing = others.map(({ id, x, y }) => ({ id, x, y, stance }));
  for (let step = 1; step <= longest; step++) {
    const posed = Math.min(beat + Math.floor((step - 1) / cellsPerBeat), MAX_PATROL_BEAT);
    const officers = [...walks.map(walk => ({ id: walk.officerId, ...at(walk, step), stance })), ...standing];
    const alarm = groundAlarm(groundPatrolWorld(world, posed, alerts), officers, gear);
    if (alarm.combat || alarm.heard.length)
      return { contact: { step, beat: posed, stops: walks.map(walk => {
        const { x, y } = at(walk, step);
        return { officerId: walk.officerId, x, y };
      }), combat: alarm.combat,
      alerts: alarm.heard.map(({ hostile, x, y }) => ({ hostile, beat: posed, x, y })) }, beats: posed - beat + 1 };
  }
  return { contact: null, beats: groundStanceBeats(longest, stance) };
}
