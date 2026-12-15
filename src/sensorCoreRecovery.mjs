// A covert retrieval can only occur at an authored physical station with a
// qualified officer actually deployed on the away squad. No renderer/IO imports.
import { OFFICERS, validateCrew } from './crew.mjs';
import { validateAwayTeam } from './awayTeam.mjs';
import { validateWorld, validateExploration, faceTile } from './spatial.mjs';
import { MandateError, applyMandateAction, replayMandateActions } from './dualMandate.mjs';

export const CORE_STATION_ACTION = 'extract-sensor-core';
export const CORE_ORDER = 'recover-core';
export const CORE_INCIDENT = 'field-core-extracted';
const TECHNICAL_THRESHOLD = 3;
// Identified device whose credentials open the archive to any deployed
// officer. It replaces the technical specialist, not the physical visit.
export const ARCHIVE_CREDENTIALS = 'access-datapad';
const fail = message => { throw new MandateError(message); };

// The optional operator is supplied only by the tactical station path after
// validating that officer's real pose. The classic group view retains its
// established strongest-deployed-specialist behavior when it is omitted.
/**
 * @param {string} [officerId] Explicit deployed technical operator, omitted for classic group use.
 * @param {readonly string[]} [gear] Identified devices carried by the team.
 */
export function recoverSensorCore(definition, mandate, world, exploration, crew, away, officerId = undefined, gear = []) {
  if (!Array.isArray(gear) || gear.some(id => typeof id !== 'string')) fail('Invalid field gear');
  validateWorld(world);
  validateExploration(world, exploration);
  validateCrew(crew);
  validateAwayTeam(away);
  const canonical = replayMandateActions(definition, mandate?.actions);
  if (JSON.stringify(canonical) !== JSON.stringify(mandate))
    fail('Untrusted covert recovery history');
  if (!definition.orders.some(item => item.id === CORE_ORDER && item.channel === 'covert') ||
      mandate.orders[CORE_ORDER] !== 'active') fail('No active covert recovery order');
  if (exploration.area !== 'surface' || exploration.pending !== null)
    fail('Covert retrieval requires physical deployment');
  const ahead = faceTile(exploration);
  const station = world.scenes.surface.objects.find(item =>
    item.type === 'station' && item.action === CORE_STATION_ACTION &&
    item.x === ahead.x && item.y === ahead.y);
  if (!station) fail('Sensor core must be physically faced at its authored station');
  if (officerId !== undefined && !away.squad.includes(officerId))
    fail('Selected technical operator is not deployed');
  const candidates = officerId === undefined ? away.squad : [officerId];
  const strongest = candidates.map(officerId => {
    const officer = OFFICERS.find(item => item.id === officerId);
    const levelBonus = Math.floor((crew.progression[officerId].level - 1) / 2);
    const skill = Math.min(5, Math.max(officer.skills.science, officer.skills.engineering) + levelBonus);
    return { officerId, skill };
  }).sort((a, b) => b.skill - a.skill)[0];
  if (!definition.actors.includes(strongest.officerId))
    fail('Covert technical witness absent from mandate');
  const credentials = strongest.skill < TECHNICAL_THRESHOLD && gear.includes(ARCHIVE_CREDENTIALS);
  if (strongest.skill < TECHNICAL_THRESHOLD && !credentials)
    return { state: mandate, report: { result: 'insufficient-technical', ...strongest } };
  const observed = applyMandateAction(definition, mandate, {
    type: 'record', incidentId: CORE_INCIDENT,
    orderId: CORE_ORDER, kind: 'evidence',
    witnesses: [strongest.officerId], public: false,
  });
  const state = applyMandateAction(definition, observed, {
    type: 'resolve', orderId: CORE_ORDER, incidentId: CORE_INCIDENT, status: 'completed',
  });
  return { state, report: { result: 'core-recovered', ...strongest, ...(credentials ? { credentials: true } : {}) } };
}
