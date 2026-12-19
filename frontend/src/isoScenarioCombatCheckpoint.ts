// V3 combat snapshots store only authored commands. Injury, defeat, enemy
// positions and mission state must always be reconstructed by pure replay.
// Existing v1 training and v2 hostile saves are never read or overwritten.
import {
  type MissionAction, type ScenarioId,
} from './isoScenarioCampaign.ts';
import { readScenarioEnvelope, writeScenarioEnvelope } from './isoScenarioCheckpoint.ts';
import {
  replayHostileEncounterCommands,
} from './isoScenarioHostileCheckpoint.ts';
import {
  replayCombatEncounter, type CombatEncounter,
} from './isoScenarioCombatEncounter.ts';

export const COMBAT_ENCOUNTER_CHECKPOINT_VERSION = 3;
export const COMBAT_ENCOUNTER_SAVE_KEY = 'shadowops.star-adventures.combat-encounter.v3';

export type CombatEncounterHistory = Readonly<{
  scenarioId: ScenarioId;
  actions: readonly MissionAction[];
  encounter: CombatEncounter;
}>;

export function replayCombatEncounterCommands(
  scenarioId: ScenarioId, commands: readonly MissionAction[],
): CombatEncounterHistory {
  // V2 already uses the strict v1 action parser and verifies hostile occupancy.
  const parsed = replayHostileEncounterCommands(scenarioId, commands);
  const encounter = replayCombatEncounter(parsed.scenarioId, parsed.actions);
  return Object.freeze({
    scenarioId: parsed.scenarioId,
    actions: Object.freeze([...parsed.actions]),
    encounter,
  });
}

export function serializeCombatEncounterCheckpoint(
  scenarioId: ScenarioId, commands: readonly MissionAction[],
): string {
  const history = replayCombatEncounterCommands(scenarioId, commands);
  return writeScenarioEnvelope(COMBAT_ENCOUNTER_CHECKPOINT_VERSION, history, 'Combat encounter');
}

export function deserializeCombatEncounterCheckpoint(raw: string): CombatEncounterHistory {
  const { scenarioId, actions } = readScenarioEnvelope(raw, COMBAT_ENCOUNTER_CHECKPOINT_VERSION, 'combat encounter');
  return replayCombatEncounterCommands(scenarioId, actions as MissionAction[]);
}
