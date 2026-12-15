// Hostile patrols on the landing map (decided 2026-12-15). Each contact with
// an authored patrol cycles through its poses, one per beat; the landing's
// beat count is the only input, so every pose is deterministic and the
// same beat always replays the same positions. Pure rules, no UI or clock.
const fail = message => { throw new RangeError(message); };
export const MAX_PATROL_BEAT = 100000;

function checkBeat(beat) {
  if (!Number.isSafeInteger(beat) || beat < 0 || beat > MAX_PATROL_BEAT) fail('Invalid patrol beat');
}
/**
 * Where each authored contact stands, and faces, at this beat. A posed
 * contact is a snapshot: it carries no route, so the posed world is itself
 * a valid world of standing contacts.
 */
export function groundPatrolPose(hostiles, beat) {
  checkBeat(beat);
  return hostiles.map(hostile => {
    if (!hostile.patrol) return hostile;
    const { patrol, ...standing } = hostile;
    const { x, y, heading } = patrol[beat % patrol.length];
    return { ...standing, x, y, heading };
  });
}
/** The world as it stands at this beat: same terrain, posed contacts. */
export function groundPatrolWorld(world, beat) {
  checkBeat(beat);
  const scene = world?.scenes?.surface;
  if (!scene?.hostiles?.some(hostile => hostile.patrol)) return world;
  return { ...world, scenes: { ...world.scenes,
    surface: { ...scene, hostiles: groundPatrolPose(scene.hostiles, beat) } } };
}
/** The pose a contact takes next, for a hint on the map; null if it stands still. */
export function groundPatrolNext(hostile, beat) {
  checkBeat(beat);
  if (!hostile.patrol) return null;
  const { x, y, heading } = hostile.patrol[(beat + 1) % hostile.patrol.length];
  return { x, y, heading };
}
