// Hostile patrols on the landing map (decided 2026-12-15). Each contact with
// an authored patrol cycles through its poses, one per beat; the landing's
// beat count and its alerts are the only inputs, so every pose is
// deterministic and the same beat always replays the same positions.
//
// Alerts (Away Team roadmap step 6, decided 2026-12-17): a contact that only
// hears the team is alerted, not fighting. It walks towards the noise, one
// cell a beat by the shortest way, up to the cell before it; it looks there
// for GROUND_WATCH_BEATS beats, walks back the same way and takes up its
// round where it left it. Pure rules, no UI or clock.
const fail = message => { throw new RangeError(message); };
export const MAX_PATROL_BEAT = 100000;
/** Beats an alerted contact stands looking where it heard the noise. */
export const GROUND_WATCH_BEATS = 2;
/** The farthest an alerted contact walks towards a noise, in cells. */
export const GROUND_INVESTIGATE_CELLS = 6;
const OFFSETS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const MAX_ALERTS = 256;

function checkBeat(beat) {
  if (!Number.isSafeInteger(beat) || beat < 0 || beat > MAX_PATROL_BEAT) fail('Invalid patrol beat');
}
const isAlert = alert => alert && typeof alert.hostile === 'string' &&
  Number.isSafeInteger(alert.beat) && alert.beat >= 0 && alert.beat <= MAX_PATROL_BEAT &&
  Number.isSafeInteger(alert.x) && Number.isSafeInteger(alert.y);
/**
 * The alerts of a landing, by contact. Each is { hostile, beat, x, y }: the
 * beat the contact heard the team and the cell the noise came from, in the
 * order they happened.
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} alerts
 */
function alertsByHostile(alerts) {
  if (!Array.isArray(alerts) || alerts.length > MAX_ALERTS || !alerts.every(isAlert)) fail('Invalid alerts');
  const byHostile = new Map();
  for (const alert of alerts) {
    const mine = byHostile.get(alert.hostile) ?? [];
    const last = mine[mine.length - 1];
    if (last && alert.beat <= last.beat) fail('Invalid alerts');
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
/**
 * The way a contact walks towards a noise: the shortest route over open
 * ground (walls and station footprints block it), up to the cell before the
 * noise and at most GROUND_INVESTIGATE_CELLS cells. [from] when it cannot
 * get closer, or knows no terrain.
 */
function routeToward(scene, from, to) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < scene.width && y < scene.height;
  if (!scene || !Number.isSafeInteger(scene.width) || !Number.isSafeInteger(scene.height) ||
      !Array.isArray(scene.walls) || !Array.isArray(scene.objects) || !inside(to.x, to.y)) return [from];
  const key = (x, y) => x + ',' + y;
  const blocked = new Set([...scene.walls, ...scene.objects].map(cell => key(cell.x, cell.y)));
  const parent = new Map([[key(from.x, from.y), null]]);
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === to.x && cell.y === to.y) {
      const route = [];
      for (let at = parent.get(key(cell.x, cell.y)); at; at = parent.get(key(at.x, at.y))) route.unshift(at);
      return route.slice(0, GROUND_INVESTIGATE_CELLS + 1);
    }
    for (const [dx, dy] of OFFSETS) {
      const x = cell.x + dx, y = cell.y + dy;
      if (!inside(x, y) || parent.has(key(x, y)) || (blocked.has(key(x, y)) && !(x === to.x && y === to.y))) continue;
      parent.set(key(x, y), cell); queue.push({ x, y });
    }
  }
  return [from];
}
/**
 * Each alert of one contact as an investigation: where it set out from, its
 * route and how many beats it is away from its round (span). A contact
 * cannot be alerted again while it investigates: that is combat.
 */
function investigations(hostile, mine, scene) {
  const at = step => (hostile.patrol ? hostile.patrol[step % hostile.patrol.length] : hostile);
  const plans = [];
  let shift = 0, busyUntil = -1;
  for (const alert of mine) {
    if (alert.beat <= busyUntil) fail('Invalid alerts');
    const origin = at(alert.beat - shift);
    const route = routeToward(scene, origin, alert);
    const span = 2 * (route.length - 1) + GROUND_WATCH_BEATS;
    plans.push({ alert, origin, route, span, shift });
    shift += span; busyUntil = alert.beat + span;
  }
  return plans;
}
/**
 * Where it is `t` beats into an investigation: the beat it heard, at its
 * round; out along the route facing its next cell; at the end facing the
 * noise, and looking for GROUND_WATCH_BEATS beats; back the same way, and at
 * its starting cell facing as its round had it.
 */
function investigating({ alert, origin, route }, t) {
  const out = route.length - 1, end = route[out];
  if (t === 0) return { x: origin.x, y: origin.y, heading: origin.heading };
  if (t < out) return { ...route[t], heading: toward(route[t], route[t + 1], origin.heading) };
  if (t <= out + GROUND_WATCH_BEATS) return { ...end, heading: toward(end, alert, origin.heading) };
  const back = 2 * out + GROUND_WATCH_BEATS - t;
  return { ...route[back], heading: back ? toward(route[back], route[back - 1], origin.heading) : origin.heading };
}
function poseOne(hostile, beat, plans = []) {
  if (!hostile.patrol && !plans.length) return hostile;
  const { patrol, ...standing } = hostile;
  const at = step => (patrol ? patrol[step % patrol.length] : hostile);
  let shift = 0;
  for (const plan of plans) {
    const t = beat - plan.alert.beat;
    if (t < 0) break;
    if (t <= plan.span) return { ...standing, ...investigating(plan, t), alerted: true };
    shift = plan.shift + plan.span;
  }
  const { x, y, heading } = at(beat - shift);
  return { ...standing, x, y, heading };
}
const plansOf = (hostiles, alerts, scene) => {
  const byHostile = alertsByHostile(alerts);
  return new Map(hostiles.map(hostile =>
    [hostile.id, investigations(hostile, byHostile.get(hostile.id) ?? [], scene)]));
};
/**
 * Where each authored contact stands, and faces, at this beat. A posed
 * contact is a snapshot: it carries no route, so the posed world is itself
 * a valid world of standing contacts. A contact that heard the team at this
 * beat or is still investigating carries alerted: true. Without the scene's
 * terrain an alerted contact cannot walk: it turns to the noise where it is.
 * @param {any[]} hostiles @param {number} beat
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 * @param {any} [scene]
 */
export function groundPatrolPose(hostiles, beat, alerts = [], scene = null) {
  checkBeat(beat);
  const plans = plansOf(hostiles, alerts, scene);
  return hostiles.map(hostile => poseOne(hostile, beat, plans.get(hostile.id)));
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
    surface: { ...scene, hostiles: groundPatrolPose(scene.hostiles, beat, alerts, scene) } } };
}
/**
 * The pose a contact takes next, for a hint on the map; null if it stands still.
 * @param {any} hostile @param {number} beat
 * @param {Array<{hostile: string, beat: number, x: number, y: number}>} [alerts]
 * @param {any} [scene]
 */
export function groundPatrolNext(hostile, beat, alerts = [], scene = null) {
  checkBeat(beat);
  const plans = plansOf([hostile], alerts, scene).get(hostile.id);
  if (!hostile.patrol && !plans.length) return null;
  const { x, y, heading } = poseOne(hostile, beat + 1, plans);
  return { x, y, heading };
}
