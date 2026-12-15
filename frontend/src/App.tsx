import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import episode from '../../content/episodes/border-signal.json';
import { currentNode } from '../../src/episode.mjs';
import { applyCrewAction, campaignFacts, MAX_CREW_ACTIONS } from '../../src/crewSession.mjs';
import { STATIONS, OFFICERS, officerAt, stationForChoice } from '../../src/crew.mjs';
import { pushEscapeLayer } from './escapeLayer';
import { FirstPersonView, type ViewState, type ExplorationEvent, type LandingSite } from './components/FirstPersonView';
import { TacticalViewSwitcher } from './components/TacticalViewSwitcher';
import { DualMandatePanel } from './components/DualMandatePanel';
import { BridgeCombatReport } from './components/BridgeCombatReport';
import { ShipCargoPanel } from './components/ShipCargoPanel';
import { readShipLab, analyseShipCargo } from './shipResearchSession';
import { readSpentItems, spendEmergencyCellAboard } from './shipConsumablesSession';
import { readOuterArray, clearOuterArray, outerArrayFact } from './outerArraySession';
import { GameShell, useGamePresentation } from './components/GameShell';
import world from '../../content/scenes/meridian.json';
import { startExploration } from '../../src/spatial.mjs';
import { shipFieldGear } from '../../src/shipResearch.mjs';
import { captainOrders, issueCaptainOrder } from '../../src/captainOrders.mjs';
import { availableConsoleOrders, issueConsoleOrder } from '../../src/consoleOrders.mjs';
import { startAwayTeam, selectAwayOfficer, investigateProbe, PROBE_FINDING } from '../../src/awayTeam.mjs';
import { reconcileObservedProbe } from '../../src/observedMandate.mjs';
import { startMandate } from '../../src/dualMandate.mjs';
import { performMedicalEvacuation, EVACUATION_INCIDENT, bestAwayMedic, MEDICAL_THRESHOLD } from '../../src/medicalEvacuation.mjs';
import { abandonRescue, returnAfterAbandonedRescue } from '../../src/abandonRescue.mjs';
import { recoverSensorCore } from '../../src/sensorCoreRecovery.mjs';
import { MANDATE_DEFINITION, restoreMandateSession, persistMandateSession, type MandateState } from './mandateSession';
import { restoreSession, persistSession, restoreSpatialSession, persistSpatialSession, restoreAwaySession, persistAwaySession, localStorageOrNull, type SessionState } from './session';
import { explorationWorld, loadGroundCombat } from './groundCombatSession';
import { atPerimeterStation, atSquadPerimeterStation, newPerimeterHistory, perimeterResolution, persistPerimeterSession, restorePerimeterSession } from './perimeterSession';
import type { CombatReplayHistory } from './isoScenarioCombatReplay';

const FieldEncounter = lazy(() => import('./components/IsoScenarioLab').then(module => ({ default: module.IsoScenarioLab })));
type Command = { id: string; label: string; next: string; effects?: Record<string, number> };
const stationNames: Record<string, string> = { command: 'Mando', science: 'Ciencia', diplomacy: 'Diplomacia', tactical: 'Táctica', engineering: 'Ingeniería', medicine: 'Medicina' };

const outcomeText: Record<string, string> = {
  'peaceful-resolution': 'Paz negociada',
  'tactical-resolution': 'Victoria táctica',
  withdrawal: 'Retirada estratégica',
  'civilians-sheltered': 'Civiles en el refugio',
};
const choiceKinds: Record<string, string> = {
  scan: 'CIENCIA', broadcast: 'CIENCIA', hail: 'DIPLOMACIA', mediate: 'DIPLOMACIA',
  intercept: 'TÁCTICA', disable: 'TÁCTICA', disengage: 'NAVEGACIÓN', withdraw: 'NAVEGACIÓN', ultimatum: 'MANDO',
  'present-samples': 'CIENCIA · PRUEBAS DEL ARRAY', 'open-shelter': 'DIPLOMACIA · REFUGIO DEL ARRAY',
};
const spanishText: Record<string, string> = {
  distress: 'Una nave científica dañada emite una advertencia junto a la frontera disputada. La tripulación espera tus órdenes.',
  analysis: 'Los sensores revelan que el supuesto disparo es una descarga natural. Ambas naves reaccionan a datos erróneos.',
  parley: 'Los dos capitanes aceptan un alto el fuego si consigues establecer un canal neutral.',
  intervention: 'Tu intervención protege a la tripulación civil, pero una descarga alcanza el casco de tu nave.',
  peace: 'La ciencia y el diálogo evitan el enfrentamiento. Ambas tripulaciones sobreviven.',
  costly: 'La amenaza termina, aunque los daños obligan a reparar la nave.',
  withdrawal: 'Tu nave escapa. La disputa sigue sin resolverse.',
  sheltered: 'La tripulación civil espera a salvo en el refugio de K-47, con el soporte vital que respaldaste. La disputa continúa, pero ya sin ellos en medio.',
};
const spanishChoices: Record<string, string> = {
  scan: 'Analizar las lecturas anómalas',
  hail: 'Abrir un canal diplomático',
  intercept: 'Interponer la nave para proteger a los civiles',
  broadcast: 'Enviar los hallazgos a ambas naves',
  withdraw: 'Retirarse con las pruebas',
  mediate: 'Coordinar un rescate conjunto',
  ultimatum: 'Presentar un ultimátum',
  disable: 'Inutilizar los motores del agresor',
  disengage: 'Romper contacto y escapar',
  'present-samples': 'Presentar las muestras verificadas del array',
  'open-shelter': 'Llevar a la tripulación civil al refugio de K-47',
};

export function App() {
  const game = useGamePresentation();
  const [initialSession] = useState(() => restoreSession(episode, localStorageOrNull()));
  const [session, setSession] = useState<SessionState>(() => initialSession.state);
  const [initialSpatial] = useState(() => restoreSpatialSession(world, localStorageOrNull()));
  const [exploration, setExploration] = useState<ViewState>(() => initialSpatial.state);
  const [initialAway] = useState(() => restoreAwaySession(localStorageOrNull()));
  const [awayTeam, setAwayTeam] = useState(() => initialAway.state);
  const [initialMandate] = useState(() => restoreMandateSession(localStorageOrNull()));
  const [mandate, setMandate] = useState<MandateState>(() => initialMandate.state);
  const [medicalNotice, setMedicalNotice] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  // Presentation-only mobile surface disclosure; never changes campaign state.
  const [missionBriefExpanded, setMissionBriefExpanded] = useState(false);
  const [coreNotice, setCoreNotice] = useState<string | null>(null);
  const rescueRun = session.actions.filter(action => action.type === 'restart').length;
  const [initialPerimeter] = useState(() => initialSession.restored
    ? restorePerimeterSession(localStorageOrNull(), rescueRun)
    : { history: newPerimeterHistory(), active: false, notice: 'Perímetro nuevo · sin órdenes guardadas', status: 'missing' });
  const [fieldHistory, setFieldHistory] = useState(initialPerimeter.history);
  const [perimeterNotice, setPerimeterNotice] = useState(initialPerimeter.notice);
  const [perimeterWarning, setPerimeterWarning] = useState(initialPerimeter.status === 'incompatible' || initialPerimeter.status === 'unavailable');
  const [fieldEncounterOpen, setFieldEncounterOpen] = useState(() =>
    initialPerimeter.active && (atPerimeterStation(world, initialSpatial.state) ||
      atSquadPerimeterStation(explorationWorld(world, loadGroundCombat(world, localStorageOrNull())), initialSpatial.state, initialAway.state.squad,
        localStorageOrNull())));
  const fieldResolution = useMemo(() => perimeterResolution(fieldHistory), [fieldHistory]);
  const [activeStation, setActiveStation] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const crewRoster = useRef<HTMLDetailsElement>(null);
  const transportRequest = useRef<((site?: LandingSite) => void) | null>(null);
  useEffect(() => { if (game.paused) setStatusOpen(false); }, [game.paused]);
  const [explorationKey, setExplorationKey] = useState(0);
  // Cargo is banked in storage just before the return to the bridge is
  // published, so entering the bridge is the moment to read it again.
  const [shipLab, setShipLab] = useState(() => readShipLab(world, localStorageOrNull()));
  // Single-use devices already spent (null: unreadable, so none can be used).
  const [spentItems, setSpentItems] = useState(() => readSpentItems(world, localStorageOrNull()));
  // Mission 002 stores its own decisions before the team is beamed up.
  const [outerArray, setOuterArray] = useState(() => readOuterArray(localStorageOrNull()));
  const [confirmRestart, setConfirmRestart] = useState(false);
  useEffect(() => {
    if (exploration.area === 'bridge') {
      setShipLab(readShipLab(world, localStorageOrNull()));
      setSpentItems(readSpentItems(world, localStorageOrNull()));
      setOuterArray(readOuterArray(localStorageOrNull()));
    }
    setConfirmRestart(false);
  }, [exploration.area]);
  // Identified devices go down with whichever team lands next.
  const fieldGear = useMemo(() => shipFieldGear(shipLab.entries.map(entry => entry.item)
    .filter(item => spentItems ? !spentItems.includes(item.instanceId) : item.id !== 'energy-cell')) as readonly string[],
  [shipLab, spentItems]);
  const spendEmergencyCell = useCallback(() => {
    const spent = spendEmergencyCellAboard(world, localStorageOrNull());
    if (spent) setSpentItems(readSpentItems(world, localStorageOrNull()));
    return spent;
  }, []);
  const unidentifiedCargo = shipLab.status === 'ready' ? shipLab.entries.filter(entry => entry.analyst).length : 0;
  const state = session.episodeState;
  // A fresh/recovered crew campaign cannot adopt an orphaned field result.
  // Write the empty field slot before the recovered crew checkpoint.
  useEffect(() => {
    if (!initialSession.restored)
      persistPerimeterSession(initialPerimeter.history, rescueRun, false, localStorageOrNull());
  }, [initialSession, initialPerimeter]);
  useEffect(() => { persistSession(episode, session, localStorageOrNull()); }, [session]);
  useEffect(() => { persistSpatialSession(world, exploration, localStorageOrNull()); }, [exploration]);
  useEffect(() => { persistAwaySession(awayTeam, localStorageOrNull()); }, [awayTeam]);
  useEffect(() => { persistMandateSession(mandate, localStorageOrNull()); }, [mandate]);
  useEffect(() => {
    if (awayTeam.findings.includes(PROBE_FINDING)) {
      setMandate(before => reconcileObservedProbe(MANDATE_DEFINITION, before, awayTeam));
    }
  }, [awayTeam]);
  const node = currentNode(episode, state);
  const terminal = typeof node.outcome === 'string';
  // Map existing validated crew assignments to physical bridge positions.
  // Navigation has no dedicated staffing role yet; Engineering covers its
  // decorative helm post without changing command authorization or skill rolls.
  const bridgeCrew = useMemo(() => ({
    captain: officerAt(session.crew, 'command'),
    helm: officerAt(session.crew, 'engineering'),
    science: officerAt(session.crew, 'science'),
    comms: officerAt(session.crew, 'diplomacy'),
    tactical: officerAt(session.crew, 'tactical'),
  }), [session.crew]);
  // A visible story beat follows the *physical* rescue and return. Never
  // mistake legacy/simulated archive completion for an actual evacuation.
  const rescued = mandate.orders.evacuate === 'completed' &&
    mandate.incidents.some(incident => incident.id === EVACUATION_INCIDENT);
  const seated = game.immersive && exploration.area === 'bridge';
  // The finished expedition opens an order in the border dispute. It is a
  // recorded command, so the options survive F5 exactly as they were earned.
  const facts = campaignFacts(session);
  const arrayFact = rescued ? outerArrayFact(outerArray) : null;
  useEffect(() => {
    if (arrayFact) setSession(previous => campaignFacts(previous).includes(arrayFact) ||
      previous.actions.length >= MAX_CREW_ACTIONS ? previous
      : applyCrewAction(episode, previous, { type: 'learn', fact: arrayFact }));
  }, [arrayFact]);
  // Point at the new order only from where it can still be given.
  const offersArrayOrder = (id: string) => arrayFact !== null && facts.includes(arrayFact) &&
    (episode.nodes as Record<string, { choices?: Array<{ requires?: string }> }>)[id]
      .choices?.some(choice => choice.requires === arrayFact) === true;
  const borderHint = offersArrayOrder(state.nodeId) ? 'now'
    : node.choices?.some((choice: { next: string }) => offersArrayOrder(choice.next)) ? 'later' : null;
  const access = seated ? captainOrders(world, exploration, episode, state, activeStation, facts)
    : availableConsoleOrders(world, exploration, episode, state, facts);
  const openedConsole = access.console?.id === activeStation ? access.console : null;
  const choices: Command[] = openedConsole ? access.choices : [];
  const savePerimeter = useCallback((history: CombatReplayHistory, active: boolean) => {
    setFieldHistory(history);
    const saved = persistPerimeterSession(history, rescueRun, active, localStorageOrNull());
    setPerimeterNotice(saved ? 'Perímetro guardado' : 'Perímetro temporal · no se ha podido guardar');
    setPerimeterWarning(!saved);
    return saved;
  }, [rescueRun]);
  const returnAbandonedTeam = (resolved: MandateState) => {
    const returned = returnAfterAbandonedRescue(world, exploration, MANDATE_DEFINITION, resolved);
    if (fieldEncounterOpen) savePerimeter(fieldHistory, false);
    setFieldEncounterOpen(false);
    setActiveStation(null);
    setExploration(returned);
    setExplorationKey(key => key + 1);
  };
  const confirmRescueAbandonment = () => {
    const resolved = abandonRescue(MANDATE_DEFINITION, mandate);
    if (exploration.area === 'surface') returnAbandonedTeam(resolved);
    setMandate(resolved);
    setConfirmAbandon(false);
  };
  // Tactical science uses the actual selected officer. The legacy camera
  // position remains unchanged; findings still flow through the same away-team
  // checkpoint and observed-evidence reconciliation as the classic view.
  const onGroundProbe = useCallback((pose: ViewState, officerId: string): string => {
    try {
      const outcome = investigateProbe(world, pose, session.crew, awayTeam, officerId);
      setAwayTeam(outcome.state);
      const name = OFFICERS.find(officer => officer.id === officerId)?.name ?? officerId;
      return outcome.report.result === 'success'
        ? `${name}: firma mineral registrada en la bitácora.`
        : `${name}: ciencia ${outcome.report.skill}/5, análisis insuficiente. Prueba con un especialista.`;
    } catch {
      return awayTeam.findings.includes(PROBE_FINDING)
        ? 'La sonda ya fue investigada; el hallazgo está guardado.'
        : 'No se puede investigar esta sonda desde la posición actual.';
    }
  }, [session.crew, awayTeam]);

  // In the elevated view the physically adjacent selected officer performs
  // the medical action. The classic camera stays at its original position;
  // the canonical mandate journal remains the only source of rescue truth.
  const onGroundMedical = useCallback((pose: ViewState, officerId: string): string => {
    try {
      const outcome = performMedicalEvacuation(
        MANDATE_DEFINITION, mandate, world, pose, session.crew, awayTeam, officerId, fieldGear
      );
      setMandate(outcome.state);
      const name = OFFICERS.find(officer => officer.id === officerId)?.name ?? officerId;
      const message = outcome.report.result === 'evacuated'
        ? `Evacuación completada por ${name}${outcome.report.medkit ? ' con el botiquín de campaña' : ''}. Los civiles están a salvo y constan en el diario.`
        : `Asistencia insuficiente: ${name}, medicina ${outcome.report.skill}/5. Prueba con otro especialista.`;
      setMedicalNotice(message);
      return message;
    } catch {
      const message = mandate.orders.evacuate !== 'active'
        ? 'El rescate ya consta en el registro oficial o fue cerrado.'
        : 'La intervención médica no está disponible desde esta posición.';
      setMedicalNotice(message);
      return message;
    }
  }, [mandate, session.crew, awayTeam, fieldGear]);

  // A selected deployed officer can contact the real optional perimeter
  // encounter without moving the independent legacy camera/group anchor.
  // FirstPersonView validates the officer's saved adjacent pose via
  // groundStationUse before calling this handler.
  const onGroundPerimeter = useCallback((_pose: ViewState, _officerId: string): string => {
    if (exploration.area !== 'surface' || exploration.pending !== null)
      return 'La baliza no está disponible durante esta operación.';
    if (fieldResolution !== null) return 'El perímetro ya está resuelto.';
    savePerimeter(fieldHistory, true);
    setFieldEncounterOpen(true);
    return 'Contacto táctico iniciado en la baliza.';
  }, [exploration.area, exploration.pending, fieldResolution, fieldHistory, savePerimeter]);

  // Both views use one mission handler. Tactical callers supply the
  // validated operator pose and ID; classic group interaction omits the ID.
  const onGroundArchive = useCallback((pose: ViewState, officerId?: string): string => {
    try {
      const outcome = recoverSensorCore(
        MANDATE_DEFINITION, mandate, world, pose, session.crew, awayTeam, officerId, fieldGear
      );
      setMandate(outcome.state);
      const officer = OFFICERS.find(item => item.id === outcome.report.officerId)?.name;
      const success=outcome.report.result==='core-recovered';
      const notice=success
        ? `Núcleo asegurado por ${officer}${outcome.report.credentials?' con las credenciales del datapad':''}. Registro clasificado actualizado.`
        : `Acceso insuficiente: ${officer}, capacidad técnica ${outcome.report.skill}/5. Prueba con otro especialista.`;
      setCoreNotice(notice);
      return success?'Archivo procesado. Consulta el canal reservado.':notice;
    } catch {
      const notice=mandate.orders['recover-core'] !== 'active'
        ? 'La directiva ya está resuelta; el núcleo no puede recuperarse dos veces.'
        : 'No es posible completar la extracción de este archivo.';
      setCoreNotice(notice);
      return 'Archivo no disponible. Consulta el canal reservado.';
    }
  },[mandate,session.crew,awayTeam,fieldGear]);

  const onSpatialEvent = useCallback((position: ViewState, event: ExplorationEvent) => {
    setExploration(position);
    setActiveStation(event.type === 'station' && position.area === 'bridge' ? (event.stationId ?? null) : null);
    if (game.immersive && event.type === 'station' && position.area === 'bridge') game.setJournalOpen(true);
    if (event.type === 'area-entered') setFieldEncounterOpen(false);
    if (event.type === 'station' && event.action === 'secure-perimeter' && !fieldResolution) {
      savePerimeter(fieldHistory, true);
      setFieldEncounterOpen(true);
    }
    if (event.type === 'station' && event.action === 'inspect-probe') {
      try {
        const outcome = investigateProbe(world, position, session.crew, awayTeam);
        setAwayTeam(outcome.state);
      } catch {
        // An already resolved probe cannot award the finding again.
      }
    }
    if (event.type === 'station' && event.action === 'extract-sensor-core') {
      onGroundArchive(position);
    }
    if (event.type === 'station' && event.action === 'assist-evacuees') {
      try {
        const outcome = performMedicalEvacuation(
          MANDATE_DEFINITION, mandate, world, position, session.crew, awayTeam, null, fieldGear
        );
        setMandate(outcome.state);
        const name = OFFICERS.find(officer => officer.id === outcome.report.officerId)?.name;
        setMedicalNotice(outcome.report.result === 'evacuated'
          ? `Evacuación completada por ${name}. Los civiles están a salvo y constan en el diario.`
          : `Asistencia insuficiente: mejor médico ${name}, habilidad ${outcome.report.skill}/5. Regresa al puente y cambia el equipo.`);
      } catch {
        setMedicalNotice(mandate.orders.evacuate === 'completed'
          ? 'El rescate ya consta en el registro oficial.'
          : 'La intervención no puede completarse en este momento.');
      }
    }
  }, [session.crew, awayTeam, mandate, fieldResolution, fieldHistory, savePerimeter, game.immersive, game.setJournalOpen,onGroundArchive,fieldGear]);
  // Starting over also erases the outer array, so ask once when there is
  // something decided there to lose.
  const askRestart = () => {
    if (!confirmRestart && readOuterArray(localStorageOrNull()).progress > 0) { setConfirmRestart(true); return; }
    restart();
  };
  const restart = () => {
    setConfirmRestart(false);
    clearOuterArray(localStorageOrNull());
    setOuterArray(readOuterArray(null));
    game.setJournalOpen(false);
    setSession(prev => applyCrewAction(episode, prev, { type: 'restart' }));
    setAwayTeam(previous => ({ ...startAwayTeam(), squad: [...previous.squad] }));
    // A new rescue must not inherit the previous mission's completed orders.
    setMandate(startMandate(MANDATE_DEFINITION));
    setExploration(startExploration(world));
    setActiveStation(null);
    setMedicalNotice(null);
    setConfirmAbandon(false);
    setCoreNotice(null);
    setFieldEncounterOpen(false);
    const freshField = newPerimeterHistory();
    setFieldHistory(freshField);
    const fieldSaved = persistPerimeterSession(freshField, rescueRun + 1, false, localStorageOrNull());
    setPerimeterNotice(fieldSaved ? 'Perímetro nuevo' : 'Perímetro temporal · no se ha podido guardar');
    setPerimeterWarning(!fieldSaved);
    setExplorationKey(key => key + 1);
  };
  const openAwayTeamPreparation = () => {
    if (game.immersive) game.setJournalOpen(true);
    requestAnimationFrame(() => {
      document.querySelector<HTMLSelectElement>('[data-testid="away-slot-0"]')?.focus();
    });
  };
  const openShipCargo = () => {
    if (game.immersive) game.setJournalOpen(true);
    requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="ship-cargo"]');
      panel?.scrollIntoView({ block: 'start', behavior: 'auto' });
      panel?.focus({ preventScroll: true });
    });
  };
  const returnToDeployment = () => {
    if (game.immersive) game.setJournalOpen(false);
    requestAnimationFrame(() => {
      if (seated) {
        transportRequest.current?.();
        return;
      }
      const target = document.querySelector<HTMLElement>(
        exploration.area === 'surface' ? '[data-testid="ground-squad-board"]' : '[data-testid="explore-forward"]'
      ) ?? document.querySelector<HTMLElement>('[data-testid="explore-forward"]');
      target?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
      target?.focus({ preventScroll: true });
    });
  };
  const returnFromFieldEncounter = () => {
    savePerimeter(fieldHistory, false);
    setFieldEncounterOpen(false);
    // Return to the actual surface viewport, not the tactical journal.
    requestAnimationFrame(() => {
      document.querySelector('[data-testid="mission-transmission"]')
        ?.scrollIntoView({ block: 'start', behavior: 'auto' });
      document.querySelector<HTMLElement>('[data-testid="ground-squad-board"]')
        ?.focus({ preventScroll: true });
    });
  };
  const select = (id: string) => setSession(prev => seated
    ? issueCaptainOrder(world, exploration, episode, prev, activeStation, id)
    : issueConsoleOrder(world, exploration, episode, prev, id));

  useEffect(() => {
    const keyHandler = (event: KeyboardEvent) => {
      if (game.menu || game.atTitle || game.pocOpen) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (terminal && event.key.toLowerCase() === 'r') { event.preventDefault(); askRestart(); return; }
      const index = Number(event.key) - 1;
      if (event.key >= '1' && event.key <= '9' && choices[index]) {
        event.preventDefault();
        select(choices[index].id);
      }
    };
    window.addEventListener('keydown', keyHandler);
    return () => window.removeEventListener('keydown', keyHandler);
  }, [choices, terminal, confirmRestart, game.menu, game.atTitle, game.pocOpen]);

  // Surface-only objective disclosure; no new mission state.
  const objectivesAvailable=exploration.area==='surface'&&!fieldEncounterOpen&&!game.paused&&!exploration.pending;
  useEffect(()=>{
    if(!objectivesAvailable)return;
    const onKey=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey||
        event.key.toLowerCase()!=='o')return;
      const target=event.target;
      if(target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)))return;
      event.preventDefault();setMissionBriefExpanded(open=>!open);
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[objectivesAvailable]);
  useEffect(()=>{
    if(!objectivesAvailable||!missionBriefExpanded)return;
    return pushEscapeLayer(()=>{setMissionBriefExpanded(false);return true;});
  },[objectivesAvailable,missionBriefExpanded]);
  useEffect(()=>{setMissionBriefExpanded(false);},[exploration.area]);
  const last = state.log.at(-1);
  const showDamage = state.stats.shipDamage > 0;
  const abandoned = mandate.orders.evacuate === 'refused';
  const missionPhase = abandoned ? 'abandoned' : rescued
    ? exploration.area === 'bridge' ? 'debrief' : 'extract'
    : exploration.area === 'bridge' ? 'briefing' : 'field';
  const missionBeat = {
    abandoned: {
      title: 'RESCATE ABANDONADO',
      story: 'Has cerrado la orden de evacuación sin rescatar a los civiles. La decisión figura en el registro oficial.',
      next: exploration.area === 'bridge' ? 'Puedes continuar con las demás órdenes. Reiniciar desde el diario comienza una partida nueva.'
        : 'Ordena la extracción del equipo para volver al puente.',
    },
    briefing: {
      title: 'TRANSMISIÓN ENTRANTE',
      story: 'Un SOS del puesto científico interrumpe la guardia. Hay civiles esperando asistencia. Tu primera orden es preparar el equipo de rescate.',
      next: seated ? 'Elige a un oficial con Medicina y ordena el transporte desde tu puesto de mando.'
        : 'Elige a un oficial con Medicina y localiza el acceso a la sala de transporte en la parte posterior del puente.',
    },
    field: {
      title: 'MISIÓN EN SUPERFICIE',
      story: 'El equipo ha desembarcado. El puesto de socorro está al este de la zona de llegada; la evacuación requiere capacidad médica real.',
      next: 'Atiende a los civiles en el puesto de socorro. La baliza del perímetro permite un encuentro táctico opcional; no bloquea el rescate.',
    },
    extract: {
      title: 'RESCATE CONFIRMADO',
      story: 'El puesto de socorro confirma la evacuación. El resultado ya consta en el registro oficial de servicio.',
      next: 'Vuelve al punto de llegada y usa el transporte de regreso al puente.',
    },
    debrief: {
      title: 'REGRESO AL PUENTE',
      story: 'El equipo ha regresado. Los civiles están a salvo y el rescate consta en el registro de servicio de la nave.',
      next: outerArray.complete ? 'Las dos misiones de K-47 están cerradas. Consulta el archivo de órdenes o prepara una partida nueva.'
        : seated ? 'Decide qué recibe la energía del array exterior. El rescate consta en el archivo de órdenes.'
          : 'Usa el transporte del puente para desembarcar en el array exterior. El rescate consta en el archivo de órdenes.',
    },
  }[missionPhase];
  const medic = bestAwayMedic(session.crew, awayTeam, fieldGear);
  const medicName = OFFICERS.find(officer => officer.id === medic.officerId)!.name;
  const medicalReady = medic.skill >= MEDICAL_THRESHOLD;
  const missionProgress = { briefing: 0, field: 1, extract: 2, debrief: 3, abandoned: -1 }[missionPhase];
  const surfaceObjectives=exploration.area==='surface'&&!fieldEncounterOpen;
  const primaryObjective=abandoned?'Extraer al equipo':rescued?'Regresar a la Meridian':
    mandate.orders.evacuate==='active'?'Evacuar a los civiles':'Revisar el estado del rescate';
  const primaryDestination=abandoned?'Regreso al puente':rescued?'Punto de llegada · transporte':
    mandate.orders.evacuate==='active'?'Puesto de socorro · sector este':'Consulta el registro de servicio';
  const surveyStatus=mandate.orders['survey-probe'];
  const objectiveStatus=(status:string)=>({active:'Pendiente',completed:'Completado',failed:'Fallido',refused:'Rechazado'} as Record<string,string>)[status]??'Sin registrar';

  return (
    <GameShell presentation={game} location={exploration.area === 'bridge' ? 'PUENTE · CUBIERTA 01' : 'EQUIPO DE DESEMBARCO'}
      transportPending={!!exploration.pending} canOpenPoc={!fieldEncounterOpen}>
    <div className="app-shell">
      <a href="#orders" className="skip-link" onClick={() => { if (game.immersive) game.setJournalOpen(true); }}>Ir a las órdenes</a>
      <header className="masthead">
        <div className="brand-mark" aria-hidden="true">✦</div>
        <div className="brand-block"><div className="brand-name">STAR <span>ADVENTURES</span></div><div className="brand-caption">SHADOWOPS · EXPLORACIÓN Y MANDO</div></div>
        <nav className="bridge-navigation" aria-label="Navegación del juego">
          <a href="#exploration">{exploration.area === 'bridge' ? 'Puente' : 'Superficie'}</a>
          <a href="#orders">Diario de misión</a>
        </nav>
        <div className="masthead-right"><span className="status-dot" /> PARTIDA LOCAL</div>
        {!game.immersive && <button type="button" className="classic-game-menu" data-testid="game-menu-open"
          onClick={() => game.setMenu('pause')}>Menú del juego</button>}
      </header>

      <main className="bridge-layout">
        <section className="hero-panel" aria-labelledby="mission-title">
          <div className="eyebrow"><span className="eyebrow-line" /> MISIÓN 001 <span className="eyebrow-muted">/ SECTOR DISPUTADO</span></div>
          <h1 id="mission-title">Ecos en la <em>frontera</em></h1>
          {seated && <aside className="bridge-status" data-testid="bridge-status" data-expanded={statusOpen} aria-label="Estado de la nave y tripulación">
            <button type="button" className="bridge-status-toggle" aria-expanded={statusOpen} aria-controls="bridge-status-details"
              disabled={game.paused} onClick={() => setStatusOpen(open => !open)}>◇ Estado de la nave <span aria-hidden="true">{statusOpen ? '×' : '▾'}</span></button>
            <div id="bridge-status-details" className="bridge-status-details">
            <div className="bridge-status-heading"><span>◇ &nbsp;ESTADO DE LA NAVE</span><span className={showDamage ? 'bridge-status-alert' : 'bridge-status-ok'}>● {showDamage ? 'Daños registrados' : 'Sin daños'}</span></div>
            <svg className="bridge-status-ship" viewBox="0 0 260 74" role="img" aria-label="Esquema de la nave Meridian">
              <g fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M17 38 84 30 115 31 140 20 204 18 239 28 204 37 140 39 116 45 84 45 17 38Z"/><path d="M84 30 99 17 161 17 182 21 M84 45 103 57 163 57 181 40 M100 34 200 29 M101 41 200 33"/><ellipse cx="188" cy="28" rx="47" ry="9"/><path d="M30 38h41 M112 22h55 M115 53h51"/></g>
            </svg>
            <div className="bridge-status-name">USS MERIDIAN <small>Nave de exploración</small></div>
            <div className="bridge-status-facts"><span>Daño acumulado</span><strong data-testid="bridge-damage">{state.stats.shipDamage}</strong><span>Órdenes registradas</span><strong>{state.log.length}</strong></div>
            <div className="bridge-status-section">♟ &nbsp;TRIPULACIÓN ASIGNADA</div>
            <div className="bridge-status-crew">{STATIONS.map(station => <div key={station}><span>{stationNames[station]}</span><strong>{officerAt(session.crew, station).name}</strong></div>)}</div>
            <button type="button" className="bridge-status-manage" onClick={() => { setStatusOpen(false); if (crewRoster.current) crewRoster.current.open = true; game.setJournalOpen(true); }}>Gestionar tripulación <span aria-hidden="true">›</span></button>
            </div>
          </aside>}
          <section className={`mission-transmission mission-transmission-${missionPhase}${surfaceObjectives?' mission-objective-hud':''}`} data-testid="mission-transmission" data-brief-expanded={missionBriefExpanded ? "true" : "false"} aria-label="Transmisión y progreso de la misión">
            <div className="mission-transmission-top">
              <span className="mission-transmission-kicker"><span className="mission-transmission-beacon" aria-hidden="true" /> CANAL DE SERVICIO · PRIORIDAD ALTA</span>
              <span className="mission-transmission-phase" data-testid="mission-phase">{missionBeat.title}</span>
            {surfaceObjectives&&<div className="mission-objective-primary" data-testid="surface-primary-objective" aria-live="polite">
              <small>OBJETIVO PRINCIPAL</small>
              <strong>{primaryObjective}</strong>
              <span>{primaryDestination}</span>
            </div>}
              <button type="button" className="mission-brief-toggle"
                data-testid="mission-brief-toggle" aria-expanded={missionBriefExpanded}
                aria-label={missionBriefExpanded ? 'Contraer informe de misión' : 'Ampliar informe de misión'}
                aria-keyshortcuts={surfaceObjectives?'O':undefined}
                onClick={() => setMissionBriefExpanded(expanded => !expanded)}>
                {surfaceObjectives?<><span className="mission-objective-toggle-label">Objetivos</span><kbd>O</kbd></>:<span aria-hidden="true">{missionBriefExpanded ? '−' : '+'}</span>}
              </button>
            </div>
            {surfaceObjectives&&missionBriefExpanded&&<section className="mission-objective-details" data-testid="surface-objectives-detail" aria-label="Objetivos del desembarco">
              {mandate.orders.evacuate==='active'&&<p data-testid="surface-medical-readiness" className="mission-objective-requirement">
                {medicalReady?'Capacidad médica preparada':'Capacidad médica insuficiente'} · {medicName} ({medic.skill}/{MEDICAL_THRESHOLD}){medic.medkit?' con botiquín':''}
              </p>}
              <h3>Objetivos secundarios</h3>
              <div data-testid="surface-objective-survey"><span>Investigar la sonda científica</span><small>{objectiveStatus(surveyStatus)}</small></div>
              <div data-testid="surface-objective-perimeter"><span>Establecer contacto en la baliza</span><small>{fieldResolution==='truce'?'Tregua':fieldResolution==='victory'?'Resuelto':'Opcional'}</small></div>
              <small className="mission-objective-hint">O / Esc · cerrar · Las órdenes reservadas están en el diario.</small>
            </section>}
            {missionPhase === 'debrief' && <section className="mission-next-order" data-testid="outer-array-order"
              data-progress={outerArray.progress} aria-label="Misión 002, array exterior">
              <h2>MISIÓN 002 · ARRAY EXTERIOR</h2>
              <p>{outerArray.complete
                ? outerArray.powerRoute === 'life-support'
                  ? `Informe recibido: el refugio tiene soporte vital de respaldo. Las muestras llegaron selladas, sin verificar.${borderHint === 'now' ? ' En la frontera, Comunicaciones ya puede ofrecerlo a la nave civil.' : borderHint ? ' En la frontera, Comunicaciones podrá ofrecerlo si intervienes.' : ''}`
                  : `Informe recibido: las muestras están verificadas. El refugio sigue sin soporte vital de respaldo.${borderHint === 'now' ? ' En la frontera, Ciencia ya puede usarlas para probar que el disparo fue un pulso natural.' : borderHint ? ' En la frontera, Ciencia podrá usarlas como prueba si abres un canal o intervienes.' : ''}`
                : outerArray.progress > 0
                  ? `El relé ya alimenta ${outerArray.powerRoute === 'life-support' ? 'el soporte vital' : 'el laboratorio'}. Faltan las muestras del laboratorio.`
                  : 'El array se queda sin energía y el relé solo puede alimentar una cosa: el soporte vital del refugio o el laboratorio que analiza las muestras.'}</p>
              {!outerArray.complete && seated && <button type="button" className="mission-prepare-team" data-testid="outer-array-deploy"
                disabled={!!exploration.pending || game.paused} onClick={() => transportRequest.current?.('outer')}>
                {outerArray.progress > 0 ? 'Volver al array' : 'Desembarcar en el array'} <span aria-hidden="true">→</span>
              </button>}
            </section>}
            <p className="mission-transmission-story">{missionBeat.story}</p>
            {fieldResolution && missionPhase !== 'debrief' && <p className="mission-transmission-optional" data-testid="field-resolution">{fieldResolution === 'truce'
              ? 'PERÍMETRO · Alto el fuego negociado por el equipo. El rescate sigue su curso.'
              : 'PERÍMETRO · Amenazas neutralizadas. El rescate sigue su curso.'}</p>}
            {perimeterWarning && <p
              className="mission-transmission-optional" data-testid="perimeter-save-notice" role="status">{perimeterNotice}</p>}
            <p className="mission-transmission-next" data-testid="mission-next"><strong>SIGUIENTE PASO</strong> {missionBeat.next}</p>
            {exploration.area === 'bridge' && (missionPhase === 'briefing' || unidentifiedCargo > 0) && <div className="mission-bridge-actions">
            {missionPhase === 'briefing' && <button type="button" className="mission-prepare-team" data-testid="mission-prepare-team"
              disabled={!!exploration.pending || game.paused} onClick={openAwayTeamPreparation}>
              Preparar equipo <span aria-hidden="true">→</span>
            </button>}
            {unidentifiedCargo > 0 && <button type="button" className="mission-open-cargo" data-testid="mission-open-cargo"
              aria-label={`Bodega: ${unidentifiedCargo} ${unidentifiedCargo === 1 ? 'equipo recuperado' : 'equipos recuperados'} sin analizar`}
              disabled={!!exploration.pending || game.paused} onClick={openShipCargo}>
              Bodega ({unidentifiedCargo})
            </button>}
            </div>}
            {mandate.orders.evacuate === 'active' && <div className={`mission-abandon ${confirmAbandon ? 'is-confirming' : ''}`}>
              {!confirmAbandon ? <button type="button" data-testid="mission-abandon" onClick={() => setConfirmAbandon(true)}>Abandonar misión de rescate</button> : <div role="group" aria-label="Confirmar abandono del rescate">
                <p>La evacuación quedará rechazada y los civiles no constarán como rescatados.{exploration.area === 'surface' ? ' El equipo regresará al puente.' : ''}</p>
                <button type="button" data-testid="mission-abandon-confirm" onClick={confirmRescueAbandonment}>Confirmar abandono</button>
                <button type="button" onClick={() => setConfirmAbandon(false)}>Continuar misión</button>
              </div>}
            </div>}
            {abandoned && exploration.area === 'surface' && <button type="button" className="mission-return-abandoned" data-testid="abandoned-return" disabled={!!exploration.pending} onClick={() => returnAbandonedTeam(mandate)}>Extraer equipo y volver al puente</button>}
            {!abandoned && <div className="mission-transmission-route" role="list" aria-label="Progreso del rescate">
              {['Desembarco', 'Evacuación', 'Regreso'].map((step, index) => (
                <span role="listitem" key={step} data-state={missionProgress > index ? 'done' : missionProgress === index ? 'current' : 'pending'}>
                  <span aria-hidden="true">{missionProgress > index ? '✓' : String(index + 1).padStart(2, '0')}</span>{step}
                </span>
              ))}
            </div>}
            {missionPhase === 'debrief' && (
              <div className="mission-return-report" data-testid="mission-return-report" aria-label="Informe de regreso">
                <div className="mission-return-facts">
                  <span><strong>EVACUACIÓN</strong> Civiles a salvo</span>
                  <span data-testid="mission-perimeter-outcome"><strong>PERÍMETRO</strong> {fieldResolution === 'truce'
                    ? 'Tregua negociada'
                    : fieldResolution === 'victory'
                      ? 'Amenazas neutralizadas'
                      : 'Sin resolución táctica registrada'}</span>
                </div>
                <button type="button" data-testid="mission-replay" onClick={askRestart}>{confirmRestart ? 'Se borrará el array · Confirmar' : 'Repetir rescate ↻'}</button>
              </div>
            )}
          </section>
          {fieldEncounterOpen && exploration.area === 'surface' ? (
            <section id="exploration" className="field-encounter-scene" data-testid="field-encounter-scene" aria-label="Encuentro del perímetro">
              <div className="field-encounter-return">
                <span>SUPERFICIE · BALIZA DEL PERÍMETRO</span>
                <button type="button" data-testid="field-encounter-return"
                  onClick={returnFromFieldEncounter}>Volver a explorar ↩</button>
              </div>
              <Suspense fallback={<p role="status">Preparando el encuentro táctico…</p>}>
                <FieldEncounter fieldEncounter fieldHistory={fieldHistory} fieldNotice={perimeterNotice}
                  onFieldProgress={history => savePerimeter(history, true)} onReturnToSurface={returnFromFieldEncounter} />
              </Suspense>
            </section>
          ) : (
            <FirstPersonView key={explorationKey} fieldGear={fieldGear}
              onSpendEmergencyCell={fieldGear.includes('energy-cell') ? spendEmergencyCell : undefined} alert={showDamage} terminal={terminal} initialState={exploration}
              paused={game.paused} captainMode={game.immersive} prototypeViews={!game.immersive || game.preferences.prototypes}
              outerArray={rescued ? { complete: outerArray.complete } : null} bridgeCrew={bridgeCrew}
              transportRequestRef={transportRequest}
              medicalReadiness={{ name: medicName, skill: medic.skill, required: MEDICAL_THRESHOLD }}
              focusedStation={game.journalOpen ? activeStation : null}
              onCaptainStation={id => { setActiveStation(id); game.setJournalOpen(true); }}
              perimeterResolved={fieldResolution !== null}
              missionTargetId={!game.preferences.hints ? null : missionPhase === 'briefing' ? 'transporter'
                : missionPhase === 'field' ? 'relief-point'
                : missionPhase === 'extract' || (missionPhase === 'abandoned' && exploration.area === 'surface') ? 'beam-out' : null}
              onSpatialEvent={onSpatialEvent} onGroundProbe={onGroundProbe} onGroundMedical={onGroundMedical}
              onGroundPerimeter={onGroundPerimeter} onGroundArchive={onGroundArchive}
              squad={awayTeam.squad.map((id: string) => {
                const officer = OFFICERS.find(candidate => candidate.id === id)!;
                return { id: officer.id, name: officer.name };
              })} />
          )}
          {((!game.immersive && exploration.area === 'bridge') || (game.immersive && game.pocOpen)) &&
            <TacticalViewSwitcher gameOverlay={game.immersive} onClose={() => game.setPocOpen(false)} />}
          <div className="stat-band" aria-label="Estado de la expedición">
            <div className="stat"><div className="stat-heading">CIENCIA</div><div className="stat-value" data-testid="science-score">{state.stats.science.toString().padStart(2, '0')}</div><span className="stat-sub">EVIDENCIA</span></div>
            <div className="stat"><div className="stat-heading">DIPLOMACIA</div><div className="stat-value" data-testid="diplomacy-score">{state.stats.diplomacy.toString().padStart(2, '0')}</div><span className="stat-sub">INFLUENCIA</span></div>
            <div className={`stat ${showDamage ? 'stat-warning' : ''}`}><div className="stat-heading">DAÑO RECIBIDO</div><div className="stat-value" data-testid="damage-score">{state.stats.shipDamage.toString().padStart(2, '0')}</div><span className="stat-sub">CASCO / SISTEMAS</span></div>
          </div>
        </section>

        <section className="orders-panel" id="orders" aria-labelledby="orders-title">
          {game.immersive && <button type="button" className="game-journal-close" data-testid="game-journal-close"
            onClick={() => game.setJournalOpen(false)}>← Volver a explorar <span aria-hidden="true">×</span></button>}
          <div className="panel-topline"><span>{openedConsole ? `01 / ${openedConsole.label.toUpperCase()}` : '01 / DIARIO DE MISIÓN'}</span><span className="panel-diamond" aria-hidden="true">◆</span></div>
          <div className="officer"><span className="officer-avatar" aria-hidden="true">C</span><div><div className="officer-role">OFICIAL AL MANDO</div><div className="officer-name">{officerAt(session.crew, 'command').name}</div></div><span className="comms-live" aria-label="Canal activo">ENLACE ABIERTO</span></div>
          <details ref={crewRoster} className="crew-roster" data-testid="crew-roster">
            <summary><span>TRIPULACIÓN · SEIS OFICIALES</span><span className="crew-roster-action">Gestionar puestos ▾</span></summary>
            <div className="station-grid">
              {STATIONS.map(station => {
                const assigned = officerAt(session.crew, station);
                return <label className="station-field" key={station}>
                  <span className="station-title">{stationNames[station]}</span>
                  <select data-testid={`station-${station}`} aria-label={`Asignar ${stationNames[station]}`} value={assigned.id} onChange={event => setSession(prev => applyCrewAction(episode, prev, { type: 'assign', station, officerId: event.target.value }))}>
                    {OFFICERS.map(officer => <option key={officer.id} value={officer.id}>{officer.name}</option>)}
                  </select>
                  <span className="station-rating">HABILIDAD {assigned.skill}/5 · NIVEL {assigned.level} · {assigned.xp} XP</span>
                </label>;
              })}
            </div>
          </details>
          <section className="away-squad" data-testid="away-squad" aria-label="Equipo de desembarco">
            <div className="away-squad-heading">
              <span>{exploration.area === 'bridge' ? 'PREPARACIÓN · EQUIPO DE DESEMBARCO' : 'EQUIPO EN SUPERFICIE'}</span>
              <span>3 OFICIALES</span>
            </div>
            <div className="away-squad-slots">
              {awayTeam.squad.map((id: string, slot: number) => (
                <label key={slot} className="away-squad-slot">
                  <span className="away-squad-number">0{slot + 1}</span>
                  <select data-testid={`away-slot-${slot}`} aria-label={`Oficial de desembarco ${slot + 1}`}
                    value={id} disabled={exploration.area !== 'bridge' || !!exploration.pending}
                    onChange={event => setAwayTeam(previous => selectAwayOfficer(previous, slot, event.target.value, exploration))}>
                    {OFFICERS.map(officer => (
                      <option key={officer.id} value={officer.id}
                        disabled={awayTeam.squad.includes(officer.id) && officer.id !== id}>{officer.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {missionPhase === 'briefing' && <div className={`away-readiness ${medicalReady ? 'is-ready' : 'needs-medic'}`} data-testid="away-medical-readiness" role="status">
              <strong>{medicalReady ? 'Equipo preparado para el rescate' : 'El equipo necesita más capacidad médica'}</strong>
              <span>{medicName} · Medicina {medic.skill}/5{medic.medkit ? ' con el botiquín de campaña' : ''} {medicalReady ? '· suficiente para atender a los civiles' : `· se necesita ${MEDICAL_THRESHOLD}/5 para atender a los civiles`}</span>
              {!medicalReady && <span>Puedes cambiar un oficial por alguien con Medicina antes de partir, o desplegar este equipo y regresar después.</span>}
            </div>}
            {missionPhase === 'briefing' && !exploration.pending && <div className="away-next-step">
              <span>{seated ? 'Revisa el equipo y confirma el transporte a la superficie.' : 'Después, sigue la ruta hasta el transporte en el puente.'}</span>
              <button type="button" data-testid="away-continue-transport" onClick={returnToDeployment}>{seated ? 'Continuar al desembarco' : 'Volver al puente'} <span aria-hidden="true">→</span></button>
            </div>}
            <p className="away-finding" data-testid="away-finding">
              {awayTeam.findings.includes(PROBE_FINDING)
                ? 'Sonda investigada: firma mineral registrada en la bitácora.'
                : awayTeam.lastReport?.result === 'insufficient-science'
                  ? `Investigación insuficiente · habilidad científica ${awayTeam.lastReport.skill}/5. Regresa a la nave para cambiar de especialistas.`
                  : exploration.area === 'bridge' ? 'Sonda pendiente. Selecciona especialistas antes del teletransporte.' : 'Sonda pendiente. Acércate e investígala con el equipo desplegado.'}
            </p>
            {medicalNotice && <p className="away-finding" data-testid="medical-report" aria-live="polite">{medicalNotice}</p>}
            {coreNotice && <p className="away-finding" data-testid="core-report" aria-live="polite">{coreNotice}</p>}
          </section>
          {exploration.area === 'bridge' && <ShipCargoPanel lab={shipLab} spent={spentItems ?? []} onAnalyse={(officer, item) => {
            const result = analyseShipCargo(world, localStorageOrNull(), officer, item);
            setShipLab(readShipLab(world, localStorageOrNull()));
            return result;
          }} />}
          {exploration.area === 'bridge' && <BridgeCombatReport />}
          <div className="divider-fine" />
          <div aria-live="polite" aria-atomic="true" className="narrative" data-testid="narrative">
            <div className="panel-label">{terminal ? 'INFORME FINAL' : 'SITUACIÓN ACTUAL'}</div>
            <h2 id="orders-title">{terminal ? outcomeText[node.outcome!] : openedConsole ? `Consola · ${openedConsole.label}` : exploration.area === 'bridge' ? seated ? 'Selecciona un oficial del puente' : 'Accede a una estación del puente' : 'Exploración de superficie'}</h2>
            <p>{last?.check === 'failed' ? `La orden fracasa: ${last.officerId ? OFFICERS.find(officer => officer.id === last.officerId)?.name : 'el oficial'} carece de preparación para ejecutar esta maniobra. La misión queda sin resolver.` : (spanishText[state.nodeId] ?? node.text)}</p>
          </div>
          <div className="decision-section">
            <div className="decision-heading"><span>{terminal ? 'MISIÓN COMPLETADA' : openedConsole ? 'ÓRDENES DE ESTA ESTACIÓN' : seated ? 'SELECCIONA UN OFICIAL' : 'ACÉRCATE A UNA CONSOLA'}</span>{!terminal && openedConsole && <span>{choices.length} OPCIONES</span>}</div>
            {terminal ? (
              <div className="ending" data-testid="ending"><span className="ending-icon" aria-hidden="true">✧</span><div><strong>Registro de misión cerrado</strong><p>{state.log.length} decisiones · {outcomeText[node.outcome!]}</p></div></div>
            ) : !openedConsole || choices.length === 0 ? (
              <div className="console-locked" data-testid="console-locked">
                <span aria-hidden="true">⌁</span>
                <p>{openedConsole ? seated ? 'Esta estación no dispone de órdenes para la situación actual. Selecciona otro oficial en el panel de mando.'
                  : 'Esta estación no dispone de órdenes para la situación actual. Busca otro puesto del puente.' :
                  seated ? 'Selecciona Ciencia, Comunicaciones, Táctica o Timón en tu panel de mando.' : exploration.area === 'bridge' ? 'Muévete por el puente y pulsa E delante de Ciencia, Comunicaciones, Táctica o el timón para dar una orden real.' :
                  'Estás en la superficie. Las operaciones de la nave solo se realizan desde el puente.'}</p>
              </div>
            ) : (
              <div className="choice-list">
                {choices.map((choice, index) => { const assigned = officerAt(session.crew, stationForChoice(choice.id)); const pivotal = ['broadcast', 'mediate', 'disable'].includes(choice.id); return (
                  <button key={choice.id} type="button" className="choice" onClick={() => select(choice.id)} data-testid={`choice-${choice.id}`}>
                    <span className="choice-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="choice-copy"><span className="choice-kind">{choiceKinds[choice.id] ?? 'MANDO'}</span><span className="choice-title">{spanishChoices[choice.id] ?? choice.label}</span><span className={`choice-staff ${pivotal && assigned.skill < 3 ? 'crew-risk' : ''}`} data-testid={`staff-${choice.id}`}>{assigned.name} · {stationNames[assigned.station]} {assigned.skill}/5{pivotal ? (assigned.skill >= 3 ? ' · PREPARADO' : ' · NO PREPARADO') : ''}</span></span>
                    <span className="choice-arrow" aria-hidden="true">↗</span>
                  </button>
                ); })}
              </div>
            )}
          </div>
          <DualMandatePanel awayTeam={awayTeam} exploration={exploration} commandMode={game.immersive ? 'seated' : 'walking'}
            accessedStationId={openedConsole?.id ?? null} mandate={mandate}
            setMandate={setMandate} initialNotice={initialMandate.notice} />
          <div className="orders-footer"><span className="shortcut-hint">{terminal ? 'R · REINICIAR MISIÓN' : openedConsole ? 'TECLAS 1–3 · ORDEN DE LA CONSOLA' : 'FLECHAS / WASD · E PARA USAR'}</span><button className="restart-button" type="button" onClick={askRestart}>{confirmRestart ? 'Se borrará todo · Confirmar' : terminal ? 'Nueva misión ↗' : 'Reiniciar ↺'}</button></div>
        </section>
      </main>

      <footer className="footer-line"><span>✦ SHADOWOPS <span className="footer-muted">/ DIARIO DEL CAPITÁN</span></span><span aria-live="polite">{last ? `ÚLTIMA ORDEN: ${spanishChoices[last.choiceId] ?? last.choiceId}` : initialSession.notice}</span></footer>
    </div>
    </GameShell>
  );
}
