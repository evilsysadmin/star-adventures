import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startCrew } from '../src/crew.mjs';
import { startAwayTeam, selectAwayOfficer } from '../src/awayTeam.mjs';
import { validateWorld } from '../src/spatial.mjs';
import {
  MandateError, startMandate, applyMandateAction, publicMandateReport, classifiedMandateReport,
  serializeMandateCheckpoint, deserializeMandateCheckpoint,
} from '../src/dualMandate.mjs';
import {
  performMedicalEvacuation, bestAwayMedic, MEDICAL_THRESHOLD, EVACUATION_STATION_ACTION, EVACUATION_INCIDENT, FIELD_MEDKIT,
} from '../src/medicalEvacuation.mjs';

const definition = JSON.parse(readFileSync(new URL('../content/mandates/outpost-orders.json', import.meta.url)));
const originalWorld = JSON.parse(readFileSync(new URL('../content/scenes/meridian.json', import.meta.url)));
const world = originalWorld;
const noReliefStation = structuredClone(world);
noReliefStation.scenes.surface.objects = noReliefStation.scenes.surface.objects.filter(
  item => item.action !== EVACUATION_STATION_ACTION
);
const front = { version: 1, area: 'surface', x: 5, y: 4, heading: 'E', pending: null };
const onBridge = { ...front, area: 'bridge' };
const fromOtherSide = { ...front, heading: 'W' };

test('medical preview matches the rescue expert, including crew experience', () => {
  const crew = startCrew();
  const away = startAwayTeam();
  assert.deepEqual(bestAwayMedic(crew, away), { officerId: 'mira', skill: 4 });
  assert.ok(bestAwayMedic(crew, away).skill >= MEDICAL_THRESHOLD);
  const bridge = { version: 1, area: 'bridge', x: 3, y: 5, heading: 'N', pending: null };
  let weaker = selectAwayOfficer(away, 0, 'varela', bridge);
  weaker = selectAwayOfficer(weaker, 2, 'solan', bridge);
  assert.deepEqual(bestAwayMedic(crew, weaker), { officerId: 'varela', skill: 1 });
  assert.ok(bestAwayMedic(crew, weaker).skill < MEDICAL_THRESHOLD);
  crew.progression.solan = { xp: 400, level: 5 };
  assert.deepEqual(bestAwayMedic(crew, weaker), { officerId: 'solan', skill: 3 });
  const result = performMedicalEvacuation(definition, startMandate(definition), world, front, crew, weaker);
  assert.deepEqual(result.report, { result: 'evacuated', officerId: 'solan', skill: 3 });
});

test('one real medical intervention rescues civilians and persists official + classified truth', () => {
  assert.equal(validateWorld(world), true);
  const starting = startMandate(definition);
  const attempt = performMedicalEvacuation(definition, starting, world, front, startCrew(), startAwayTeam());
  assert.deepEqual(attempt.report, { result: 'evacuated', officerId: 'mira', skill: 4 });
  assert.equal(attempt.state.orders.evacuate, 'completed');
  assert.deepEqual(publicMandateReport(definition, attempt.state).incidents.find(x => x.id === EVACUATION_INCIDENT), {
    id: EVACUATION_INCIDENT, kind: 'rescue', orderId: 'evacuate',
  });
  const classified = classifiedMandateReport(definition, attempt.state);
  assert.deepEqual(classified.incidents.find(x => x.id === EVACUATION_INCIDENT).knownBy, ['captain', 'mira']);
  assert.deepEqual(starting.actions, []);
  const replayed = deserializeMandateCheckpoint(definition,
    serializeMandateCheckpoint(definition, attempt.state));
  assert.deepEqual(replayed, attempt.state);
  assert.deepEqual(publicMandateReport(definition, replayed), publicMandateReport(definition, attempt.state));
});

test('underqualified squad cannot turn a rescue request into reported success', () => {
  const bridge = { version: 1, area: 'bridge', x: 3, y: 5, heading: 'N', pending: null };
  let away = startAwayTeam();
  away = selectAwayOfficer(away, 0, 'varela', bridge);
  away = selectAwayOfficer(away, 1, 'solan', bridge);
  away = selectAwayOfficer(away, 2, 'dorn', bridge);
  const state = startMandate(definition);
  const result = performMedicalEvacuation(definition, state, world, front, startCrew(), away);
  assert.deepEqual(result.report, { result: 'insufficient-medical', officerId: 'varela', skill: 1 });
  assert.equal(result.state, state, 'failed competence check must not mutate existing events');
  assert.deepEqual(result.state.incidents, []);
  assert.equal(publicMandateReport(definition, state).orders.find(x => x.id === 'evacuate').status, 'active');
});

test('the recovered field medkit makes a trained officer enough, not anyone a medic', () => {
  const bridge = { version: 1, area: 'bridge', x: 3, y: 5, heading: 'N', pending: null };
  let away = startAwayTeam();
  away = selectAwayOfficer(away, 2, 'rhee', bridge); // Venn, Dorn, Rhee: no Mira.
  const kit = [FIELD_MEDKIT];
  const crew = startCrew();
  assert.deepEqual(bestAwayMedic(crew, away), { officerId: 'venn', skill: 2 });
  assert.deepEqual(bestAwayMedic(crew, away, kit), { officerId: 'venn', skill: 3, medkit: true });
  // Other devices do nothing here.
  assert.deepEqual(bestAwayMedic(crew, away, ['access-datapad', 'sensor-jammer']), { officerId: 'venn', skill: 2 });
  const without = performMedicalEvacuation(definition, startMandate(definition), world, front, crew, away, 'venn');
  assert.equal(without.report.result, 'insufficient-medical');
  const rescued = performMedicalEvacuation(definition, startMandate(definition), world, front, crew, away, 'venn', kit);
  assert.deepEqual(rescued.report, { result: 'evacuated', officerId: 'venn', skill: 3, medkit: true });
  assert.equal(rescued.state.orders.evacuate, 'completed');
  assert.deepEqual(rescued.state.incidents[0].witnesses, ['venn']);
  // One point is not a doctor: Dorn (1) is still refused with the kit.
  const dorn = performMedicalEvacuation(definition, startMandate(definition), world, front, crew, away, 'dorn', kit);
  assert.deepEqual(dorn.report, { result: 'insufficient-medical', officerId: 'dorn', skill: 2 });
  // A real medic does not need it, and the report does not claim it.
  const mira = performMedicalEvacuation(definition, startMandate(definition), world, front, crew, startAwayTeam(), 'mira', kit);
  assert.deepEqual(mira.report, { result: 'evacuated', officerId: 'mira', skill: 5 });
  // Still no remote rescue, no second award and no malformed gear.
  assert.throws(() => performMedicalEvacuation(definition, startMandate(definition), world, onBridge, crew, away, 'venn', kit));
  assert.throws(() => performMedicalEvacuation(definition, rescued.state, world, front, crew, away, 'venn', kit));
  assert.throws(() => bestAwayMedic(crew, away, FIELD_MEDKIT), /gear/);
});

test('bridge, incorrect orientation, missing relief station and pending transition fail closed', () => {
  const baseline = startMandate(definition);
  for (const [scene, position] of [
    [world, onBridge], [world, fromOtherSide], [noReliefStation, front],
    [world, { ...front, pending: { id:'beam-out', to:'bridge' } }],
  ]) {
    assert.throws(() => performMedicalEvacuation(definition, baseline, scene, position,
      startCrew(), startAwayTeam()));
  }
  assert.deepEqual(baseline.actions, []);
});

test('duplicate awards, inconsistent history and wrong source schema are rejected', () => {
  const initial = startMandate(definition);
  const first = performMedicalEvacuation(definition, initial, world, front,
    startCrew(), startAwayTeam()).state;
  assert.throws(() => performMedicalEvacuation(definition, first, world, front,
    startCrew(), startAwayTeam()), MandateError);
  const forged = { ...initial, orders: { ...initial.orders, evacuate: 'completed' } };
  assert.throws(() => performMedicalEvacuation(definition, forged, world, front,
    startCrew(), startAwayTeam()), MandateError);
  const withoutEvacuation = { ...definition, orders: definition.orders.filter(x => x.id !== 'evacuate') };
  assert.throws(() => performMedicalEvacuation(withoutEvacuation, startMandate(withoutEvacuation),
    world, front, startCrew(), startAwayTeam()), MandateError);
});

test('legacy narrative-lab rescue history is preserved but never treated as physical evidence', () => {
  let legacy = startMandate(definition);
  legacy = applyMandateAction(definition, legacy, {
    type: 'record', incidentId: 'survivors-evacuated', orderId: 'evacuate',
    kind: 'rescue', witnesses: ['mira'], public: true,
  });
  legacy = applyMandateAction(definition, legacy, {
    type: 'resolve', orderId: 'evacuate', incidentId: 'survivors-evacuated', status: 'completed',
  });
  const restored = deserializeMandateCheckpoint(definition, serializeMandateCheckpoint(definition, legacy));
  assert.deepEqual(restored, legacy, 'historic v1 saves must remain loadable');
  assert.notEqual(legacy.incidents[0].id, EVACUATION_INCIDENT);
  assert.throws(() => performMedicalEvacuation(definition, legacy, world, front,
    startCrew(), startAwayTeam()), MandateError, 'legacy closure must not silently award physical proof');
  const physical = performMedicalEvacuation(definition, startMandate(definition), world, front,
    startCrew(), startAwayTeam()).state;
  assert.equal(physical.incidents[0].id, EVACUATION_INCIDENT);
});
