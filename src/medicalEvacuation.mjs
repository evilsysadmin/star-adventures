// A legitimate rescue order can only be completed by a physically deployed
// medical team at an authored outpost interaction point.
import { OFFICERS, validateCrew } from './crew.mjs';
import { validateAwayTeam } from './awayTeam.mjs';
import { validateWorld, validateExploration, faceTile } from './spatial.mjs';
import { MandateError, applyMandateAction, replayMandateActions } from './dualMandate.mjs';

export const EVACUATION_STATION_ACTION = 'assist-evacuees';
export const EVACUATION_ORDER = 'evacuate';
export const EVACUATION_INCIDENT = 'field-medical-evacuation';
export const MEDICAL_THRESHOLD = 3;
const fail = message => { throw new MandateError(message); };
// Recovered Aegis field medkit: one more point of medicine for the civilian
// response only. It makes a trained officer enough, not anyone a doctor.
export const FIELD_MEDKIT = 'field-medkit';
const KIT_BONUS = 1;
const validGear = gear => {
  if (!Array.isArray(gear) || gear.some(id => typeof id !== 'string')) fail('Invalid field gear');
  return gear.includes(FIELD_MEDKIT) ? KIT_BONUS : 0;
};
const medicine = (crew, officerId, kit) => {
  const officer = OFFICERS.find(candidate => candidate.id === officerId);
  const level = crew.progression[officerId].level;
  const base = Math.min(5, officer.skills.medicine + Math.floor((level - 1) / 2));
  const skill = Math.min(5, base + kit);
  return { officerId, skill, ...(base < MEDICAL_THRESHOLD && skill >= MEDICAL_THRESHOLD ? { medkit: true } : {}) };
};

function medicalEncounter(world, exploration, crew, away, operatorId = null, gear = []) {
  const kit = validGear(gear);
  validateWorld(world);
  validateExploration(world, exploration);
  validateCrew(crew);
  validateAwayTeam(away);
  if (exploration.area !== 'surface' || exploration.pending !== null)
    fail('Civilian medical response requires a deployed surface party');
  const ahead = faceTile(exploration);
  const station = world.scenes.surface.objects.find(item =>
    item.type === 'station' && item.action === EVACUATION_STATION_ACTION &&
    item.x === ahead.x && item.y === ahead.y);
  if (!station) fail('Medical response requires a faced, authored evacuation station');
  if (operatorId === null) return bestAwayMedic(crew, away, gear);
  if (typeof operatorId !== 'string' || !away.squad.includes(operatorId))
    fail('Medical operator must be a deployed officer');
  return medicine(crew, operatorId, kit);
}

/**
 * The same expert and effective skill used by the actual rescue.
 * @param {readonly string[]} [gear] Identified devices carried by the team.
 */
export function bestAwayMedic(crew, away, gear = []) {
  validateCrew(crew);
  validateAwayTeam(away);
  const kit = validGear(gear);
  const candidates = away.squad.map(officerId => medicine(crew, officerId, kit))
    .sort((a, b) => b.skill - a.skill);
  return candidates[0];
}

/** Validates the REAL location, roster and crew ability before recording success.
 * An insufficient medical squad cannot report rescued civilians or close the order.
 * Every accepted rescue generates replayable public evidence, not inferred UI state.
 */
/**
 * @param {string | null} [operatorId] Acting officer; null preserves classic best-medic selection.
 * @param {readonly string[]} [gear] Identified devices carried by the team.
 */
export function performMedicalEvacuation(definition, mandate, world, exploration, crew, away, operatorId = null, gear = []) {
  const medic = medicalEncounter(world, exploration, crew, away, operatorId, gear);
  const canonical = replayMandateActions(definition, mandate?.actions);
  if (JSON.stringify(canonical) !== JSON.stringify(mandate))
    fail('Untrusted evacuation history');
  const order = definition.orders.find(item =>
    item.id === EVACUATION_ORDER && item.channel === 'official');
  if (!order || !definition.actors.includes(medic.officerId))
    fail('Evacuation order or medical witness missing');
  if (mandate.orders[EVACUATION_ORDER] !== 'active')
    fail('Civilian order is already resolved');
  if (medic.skill < MEDICAL_THRESHOLD) {
    return { state: mandate, report: { result: 'insufficient-medical', ...medic } };
  }
  const observed = applyMandateAction(definition, mandate, {
    type: 'record', incidentId: EVACUATION_INCIDENT,
    orderId: EVACUATION_ORDER, kind: 'rescue',
    witnesses: [medic.officerId], public: true,
  });
  const state = applyMandateAction(definition, observed, {
    type: 'resolve', orderId: EVACUATION_ORDER,
    incidentId: EVACUATION_INCIDENT, status: 'completed',
  });
  return { state, report: { result: 'evacuated', ...medic } };
}
