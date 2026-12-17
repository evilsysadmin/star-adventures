// Hostile patrols on the landing map (decided 2026-12-15). Each contact with
// an authored patrol cycles through its poses, one per beat; the landing's
// beat count and its alerts are the only inputs, so every pose is
// deterministic and the same beat always replays the same positions.
//
// Alerts (Away Team roadmap step 6, decided 2026-12-17): a contact that only
// hears the team is alerted, not fighting. From the next beat it stands where
// it heard the noise, turned towards it, for GROUND_WATCH_BEATS beats; then it
// takes up its round where it left it. Pure rules, no UI or clock.
const fail = message => { throw new RangeError(message); };
export const MAX_PATROL_BEAT = 100000;
/** Beats an alerted contact stands watching where it heard the noise. */
export const GROUND_WATCH_BEATS = 2;
const MAX_ALERTS = 256;

function checkBeat(beat) {
  if (!Number.isSafeInteger(beat) || beat < 0 || beat > MAX_PATROL_BEAT) fail('Invalid patrol beat');
}
const isAlert = alert => alert && typeof alert.hostile === 'string' &&
  Number.isSafeInteger(alert.beat) && alert.beat >= 0 && alert.beat <= MAX_PATROL_BEAT &&
  Number.isSafeInteger(alert.x) && Number.isSafeInteger(alert.y);
/**
 * The alerts of a landing, by contact. Each is { hostile, beat, x, y }: the
 * beat the contact heard the team and the cell the noise came from. A
 * contact cannot be alerted again while it is still watching: that is combat.
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} alerts
 */
function alertsByHostile(alerts) {
  if (!Array.isArray(alerts) || alerts.length > MAX_ALERTS || !alerts.every(isAlert)) fail('Invalid alerts');
  const byHostile = new Map();
  for (const alert of alerts) {
    const mine = byHostile.get(alert.hostile) ?? [];
    const last = mine[mine.length - 1];
    if (last && alert.beat <= last.beat + GROUND_WATCH_BEATS) fail('Invalid alerts');
    mine.push(alert); byHostile.set(alert.hostile, mine);
  }
  return byHostile;
}
/** The heading from a cell towards another, along the longer axis. */
function toward(from, to, heading) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!dx && !dy) return heading;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
  return dy > 0 ? 'S' : 'N';
}
function poseOne(hostile, beat, mine = []) {
  if (!hostile.patrol && !mine.length) return hostile;
  const { patrol, ...standing } = hostile;
  const at = step => (patrol ? patrol[step % patrol.length] : hostile);
  let shift = 0;
  for (const alert of mine) {
    if (alert.beat > beat) break;
    if (beat <= alert.beat + GROUND_WATCH_BEATS) {
      const { x, y, heading } = at(alert.beat - shift);
      return { ...standing, x, y, heading: beat === alert.beat ? heading : toward({ x, y }, alert, heading), alerted: true };
    }
    shift += GROUND_WATCH_BEATS;
  }
  const { x, y, heading } = at(beat - shift);
  return { ...standing, x, y, heading };
}
/**
 * Where each authored contact stands, and faces, at this beat. A posed
 * contact is a snapshot: it carries no route, so the posed world is itself
 * a valid world of standing contacts. A contact that heard the team at this
 * beat or is still watching for it carries alerted: true.
 * @param {any[]} hostiles @param {number} beat
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 */
export function groundPatrolPose(hostiles, beat, alerts = []) {
  checkBeat(beat);
  const byHostile = alertsByHostile(alerts);
  return hostiles.map(hostile => poseOne(hostile, beat, byHostile.get(hostile.id)));
}
/**
 * The world as it stands at this beat: same terrain, posed contacts.
 * @param {any} world @param {number} beat
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 */
export function groundPatrolWorld(world, beat, alerts = []) {
  checkBeat(beat);
  alertsByHostile(alerts);
  const scene = world?.scenes?.surface;
  if (!scene?.hostiles?.some(hostile => hostile.patrol) && !alerts.length) return world;
  return { ...world, scenes: { ...world.scenes,
    surface: { ...scene, hostiles: groundPatrolPose(scene.hostiles, beat, alerts) } } };
}
/**
 * The pose a contact takes next, for a hint on the map; null if it stands still.
 * @param {any} hostile @param {number} beat
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 */
export function groundPatrolNext(hostile, beat, alerts = []) {
  checkBeat(beat);
  const mine = alertsByHostile(alerts).get(hostile.id) ?? [];
  if (!hostile.patrol && !mine.length) return null;
  const { x, y, heading } = poseOne(hostile, beat + 1, mine);
  return { x, y, heading };
}
