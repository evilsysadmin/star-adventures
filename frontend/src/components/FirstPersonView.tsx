import { requestCaptainTransport } from '../../../src/captainOrders.mjs';
import { bankOnReturn } from '../shipSalvageSession';
import { FIELD_GEAR_EFFECTS } from '../shipResearchSession';
import type { BridgeCrewRoster } from '../bridge/bridgeInterior';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import world from '../../../content/scenes/meridian.json';
import { startExploration, applyExploration, faceTile } from '../../../src/spatial.mjs';
import { BridgeScene } from './BridgeScene';
import { BridgeInteriorView } from './BridgeInteriorView';
import { GroundSquadSelection, type GroundCombatView, type GroundCombatCommand, type GroundSalvageView, type GroundTruceTermsView, type GroundCacheView, type SurfaceHostile } from './GroundSquadSelection';
import type { GroundLootItem } from './GroundLootPanel';
import {
  groundAlarm, groundCombatGear, groundCarbineCarrier, combatMovePreview, combatReachable, combatShotPreview, combatParleyPreview, combatTreat,
  groundLootPreview, groundRecoveredEquipment,
} from '../../../src/groundCombat.mjs';
import { groundPatrolWorld, groundPatrolNext, MAX_PATROL_BEAT } from '../../../src/groundPatrol.mjs';
import { loadPatrolBeat, loadPatrolAlerts, savePatrolBeat, clearPatrolBeat, type PatrolAlert } from '../groundPatrolSession';
import { groundStanceWalk } from '../../../src/groundStance.mjs';
import { loadGroundStance, saveGroundStance, clearGroundStance, isGroundStance, type GroundStance } from '../groundStanceSession';
import {
  loadGroundCombat, saveGroundCombat, clearGroundCombat, combatState, explorationWorld,
  describeCombatEvent, combatSight, COMBAT_RULES, type CombatRecord, type CombatCommand,
} from '../groundCombatSession';
import { playGameCue } from '../gameAudio';
import { SHOT_DURATION_MS } from '../isoFirePlayback';
import { resolvedLootPreview, appendResolvedSalvage, truceTermsPreview, appendTruceTerms } from '../../../src/groundResolvedSalvage.mjs';
import { emergencyReturnOffer } from '../../../src/groundSquadInteractions.mjs';
import { groundCaches, replayGroundCache, groundCacheDetectPreview, groundCacheTakePreview, detectGroundCache, takeFromGroundCache } from '../../../src/groundCache.mjs';
import { loadGroundCache, saveGroundCache, clearGroundCache, type CacheJournal } from '../groundCacheSession';
import { GroundWideTrial } from './GroundWideTrial';
import { K47_WIDE_TRIAL_ACTIVE_KEY } from '../../../src/groundWideTrialSave.mjs';
import { recallToBridge } from '../../../src/recallToBridge.mjs';
import { useGroundRealtime } from '../hooks/useGroundRealtime';
import { planGroundSquadRoute, reachableGroundSquadCells, groundSurfaceCellPath } from '../../../src/groundSquadRoute.mjs';
import { groundStationUse,groundReturnOffer } from '../../../src/groundSquadInteractions.mjs';
import { startAwayTeam } from '../../../src/awayTeam.mjs';
import { localStorageOrNull } from '../session';
import {
  restoreGroundSnapshot, matchesGroundAnchor, groundOfficers, moveGroundOfficer,
  moveGroundFormation, persistGroundSnapshot, clearGroundSnapshot, type GroundSnapshot,
  groundAppendedWalks, rememberGroundSnapshot, type GroundWalk,
} from '../groundSquadSession';
import { missionWaypoint, type WaypointCommand } from '../missionWaypoint';

const stationLabels: Record<string, string> = {
  helm: 'Navegación', science: 'Ciencia', comms: 'Comunicaciones', tactical: 'Táctica', captain: 'Mando',
};
function StationIcon({ station }: { station: string }) {
  return <svg className="captain-station-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {station === 'helm' ? <><circle cx="16" cy="16" r="12"/><path d="m21 10-3 8-8 4 4-8 7-4Z"/></>
      : station === 'science' ? <><circle cx="16" cy="16" r="2"/><ellipse cx="16" cy="16" rx="5" ry="13"/><ellipse cx="16" cy="16" rx="5" ry="13" transform="rotate(60 16 16)"/><ellipse cx="16" cy="16" rx="5" ry="13" transform="rotate(120 16 16)"/></>
      : station === 'comms' ? <><path d="M16 17v11m-3 0h6"/><circle cx="16" cy="14" r="2"/><path d="M11 9a7 7 0 0 0 0 10m10-10a7 7 0 0 1 0 10M7 5a13 13 0 0 0 0 18M25 5a13 13 0 0 1 0 18"/></>
      : station === 'tactical' ? <><circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="5"/><path d="M16 1v7m0 16v7M1 16h7m16 0h7"/></>
      : station === 'captain' ? <><path d="M4 23 8 11l8-5 8 5 4 12-7-3-5 3-5-3-7 3Z"/><path d="M10 16h12M16 11v9"/></>
      : <><circle cx="11" cy="9" r="2"/><circle cx="21" cy="9" r="2"/><path d="M11 12v13m-4-8 4-4 4 4m-4 3-4 8m4-8 4 8m6-16v13m-4-8 4-4 4 4m-4 3-4 8m4-8 4 8"/></>}
  </svg>;
}

export type ViewState = {
  version: number; area: string; x: number; y: number; heading: string;
  pending: null | { id: string; to: string };
};
type SceneObject = { id: string; x: number; y: number; label: string; type: string; action?: string; to?: string };
type Scene = { title: string; width: number; height: number; walls: Array<{x:number;y:number}>; objects: SceneObject[] };
export type ExplorationEvent = { type: string; label?: string; area?: string; action?: string; stationId?: string };
type Command = 'forward' | 'backward' | 'turn-left' | 'turn-right' | 'use' | 'confirm' | 'decline';
const HEADINGS = ['N', 'E', 'S', 'W'];
const ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const HORIZON = 240;
const WIDTH = 960;
const HEIGHT = 480;

// Outdoor scenery is fixed to compass/world directions, not to the screen.
// It never participates in the walkability, targeting or interaction model.
function drawSurfaceSkyline(ctx: CanvasRenderingContext2D, heading: string) {
  const angle = ANGLES[HEADINGS.indexOf(heading)];
  // A fixed celestial bearing makes the sky legible as a place: the pale
  // satellite appears above the northern ridge and disappears when facing E.
  const northBearing = -Math.PI / 2;
  const delta = Math.atan2(Math.sin(northBearing - angle), Math.cos(northBearing - angle));
  const halfFov = Math.PI / 5.4;
  if (Math.abs(delta) < halfFov + .08) {
    const moonX = WIDTH / 2 + delta / halfFov * WIDTH / 2;
    const glow = ctx.createRadialGradient(moonX, 100, 8, moonX, 100, 78);
    glow.addColorStop(0, '#d4d2c1a8');
    glow.addColorStop(.45, '#a3b9b15c');
    glow.addColorStop(1, '#a3b9b100');
    ctx.fillStyle = glow;
    ctx.fillRect(moonX - 78, 22, 156, 156);
    ctx.fillStyle = '#d4d1b7';
    ctx.beginPath(); ctx.arc(moonX, 100, 23, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#aeb5aa55';
    ctx.beginPath(); ctx.arc(moonX - 7, 95, 7, 0, Math.PI * 2); ctx.fill();
  }
  for (const layer of [
    { base: 88, color: '#536574', phase: .6 },
    { base: 36, color: '#59625e', phase: 2.1 },
  ]) {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON);
    for (let x = 0; x <= WIDTH; x += 6) {
      const bearing = angle + (x / WIDTH - .5) * (Math.PI / 2.7);
      const ridge = 24 * Math.sin(bearing * 3 + layer.phase)
        + 14 * Math.sin(bearing * 9 - layer.phase)
        + 7 * Math.sin(bearing * 17 + layer.phase);
      ctx.lineTo(x, HORIZON - layer.base - ridge);
    }
    ctx.lineTo(WIDTH, HORIZON);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSurfaceGround(ctx: CanvasRenderingContext2D, state: ViewState, scene: Scene) {
  const angle = ANGLES[HEADINGS.indexOf(state.heading)];
  const forwardX = Math.cos(angle), forwardY = Math.sin(angle);
  const focal = WIDTH / (2 * Math.tan(Math.PI / 5.4));
  // Sparse deterministic stones are anchored to map coordinates. Turning or
  // walking changes their projection instead of sliding a screen-space decal.
  for (let y = 1; y < scene.height - 1; y++) {
    for (let x = 1; x < scene.width - 1; x++) {
      const seed = (x * 73 + y * 151 + x * y * 19) >>> 0;
      if (seed % 4 === 0) continue;
      const dx = x + .17 + (seed % 7) * .09 - (state.x + .5);
      const dy = y + .18 + (seed % 5) * .11 - (state.y + .5);
      const depth = dx * forwardX + dy * forwardY;
      if (depth < .45 || depth > 7) continue;
      const lateral = -dx * forwardY + dy * forwardX;
      const screenX = WIDTH / 2 + lateral / depth * focal;
      const screenY = HORIZON + 165 / (depth + .3);
      if (screenX < -12 || screenX > WIDTH + 12 || screenY > HEIGHT - 42) continue;
      const radius = Math.max(1, 7 / (depth + .5));
      ctx.fillStyle = seed % 3 ? '#9e947765' : '#273f415c';
      ctx.beginPath();
      ctx.ellipse(screenX, screenY, radius * 1.8, radius * .6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawScene(canvas: HTMLCanvasElement, state: ViewState, alert: boolean, activeStation: string | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scene = (world.scenes as Record<string, Scene>)[state.area];
  const walls = new Set(scene.walls.map(cell => cell.x + ',' + cell.y));
  const targets = new Map(scene.objects.map(target => [target.x + ',' + target.y, target]));
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const ceiling = ctx.createLinearGradient(0, 0, 0, HORIZON);
  if (state.area === 'surface') {
    ceiling.addColorStop(0, '#111c2d'); ceiling.addColorStop(.68, '#394b59');
    ceiling.addColorStop(1, '#806d68');
  } else {
    ceiling.addColorStop(0, '#06101c'); ceiling.addColorStop(1, '#294353');
  }
  ctx.fillStyle = ceiling; ctx.fillRect(0, 0, WIDTH, HORIZON);
  if (state.area === 'surface') drawSurfaceSkyline(ctx, state.heading);
  const floor = ctx.createLinearGradient(0, HORIZON, 0, HEIGHT);
  if (state.area === 'surface') {
    floor.addColorStop(0, '#635c51'); floor.addColorStop(1, '#1c292b');
  } else {
    floor.addColorStop(0, '#1d313c'); floor.addColorStop(1, '#09141e');
  }
  ctx.fillStyle = floor; ctx.fillRect(0, HORIZON, WIDTH, HEIGHT);
  if (state.area === 'bridge') {
    // A deck, not an infinite wireframe: perspective walkway and ceiling
    // light wells are decorative only. Navigation stays in spatial.mjs.
    const deck = ctx.createLinearGradient(0, HORIZON, 0, HEIGHT);
    deck.addColorStop(0, '#223e4c'); deck.addColorStop(1, '#0d202b');
    ctx.fillStyle = deck;
    ctx.beginPath();
    ctx.moveTo(449, HORIZON); ctx.lineTo(511, HORIZON);
    ctx.lineTo(826, HEIGHT); ctx.lineTo(134, HEIGHT);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#bda77b70'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(449, HORIZON); ctx.lineTo(134, HEIGHT);
    ctx.moveTo(511, HORIZON); ctx.lineTo(826, HEIGHT); ctx.stroke();
    ctx.fillStyle = '#162d3b';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(960, 0);
    ctx.lineTo(730, 67); ctx.lineTo(230, 67); ctx.closePath(); ctx.fill();
    for (let depth = 1; depth <= 4; depth++) {
      const perspective = 1 / (1 + depth * .72);
      const y = HORIZON - 215 * perspective;
      const halfWidth = 90 + 400 * perspective;
      ctx.strokeStyle = depth % 2 ? '#5c899480' : '#bda77b55';
      ctx.lineWidth = Math.max(2, 9 * perspective);
      ctx.beginPath(); ctx.moveTo(WIDTH / 2 - halfWidth, y);
      ctx.lineTo(WIDTH / 2 + halfWidth, y); ctx.stroke();
      ctx.fillStyle = '#a8dcd7a8';
      ctx.fillRect(WIDTH / 2 - 24 * perspective, y - 2, 48 * perspective, 3);
    }
  } else {
    // The relief outpost has a grounded, dusty approach instead of the
    // bridge's polished deck. These marks are scenery, never collision.
    const path = ctx.createLinearGradient(0, HORIZON, 0, HEIGHT);
    path.addColorStop(0, '#8a7b67'); path.addColorStop(1, '#3e4945');
    ctx.fillStyle = path;
    ctx.beginPath(); ctx.moveTo(465, HORIZON); ctx.lineTo(495, HORIZON);
    ctx.lineTo(760, HEIGHT); ctx.lineTo(200, HEIGHT); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c2aa805c'; ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(480 + side * 15, HORIZON);
      ctx.lineTo(480 + side * 280, HEIGHT); ctx.stroke();
    }
    for (let depth = 1; depth <= 6; depth++) {
      const y = HORIZON + 240 * (1 - 1 / (1 + depth * .65));
      const half = (y - HORIZON) * 1.16;
      ctx.strokeStyle = depth % 2 ? '#c3ad8055' : '#233d415e';
      ctx.beginPath(); ctx.moveTo(480 - half, y);
      ctx.lineTo(480 + half, y); ctx.stroke();
    }
  }
  if (state.area === 'surface') {
    drawSurfaceGround(ctx, state, scene);
  } else {
    // Bridge deck reference lines remain decorative; navigation is spatial.mjs.
    ctx.strokeStyle = '#9dbfc619'; ctx.lineWidth = 2;
    for (let n = -8; n <= 8; n++) {
      ctx.beginPath(); ctx.moveTo(WIDTH/2 + n*32, HORIZON); ctx.lineTo(WIDTH/2 + n*148, HEIGHT); ctx.stroke();
    }
    for (let n = 1; n < 8; n++) {
      const y = HORIZON + 230 * (1 - 1/(n*.5+1));
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH,y); ctx.stroke();
    }
  }
  const angle = ANGLES[HEADINGS.indexOf(state.heading)];
  const wallColumn = 3;
  for (let col = 0; col < WIDTH; col += wallColumn) {
    const offset = (col / WIDTH - .5) * (Math.PI / 2.7);
    const ray = angle + offset;
    let distance = .03;
    let hitObject: SceneObject | undefined;
    let hitWall = false;
    let hitX = state.x;
    let hitY = state.y;
    while(distance < 14) {
      hitX = Math.floor(state.x + .5 + Math.cos(ray)*distance);
      hitY = Math.floor(state.y + .5 + Math.sin(ray)*distance);
      const key = hitX + ',' + hitY;
      hitObject = targets.get(key);
      hitWall = hitX < 0 || hitY < 0 || hitX >= scene.width || hitY >= scene.height || walls.has(key);
      if(hitObject || hitWall) break;
      distance += .035;
    }
    const corrected = Math.max(.19, distance * Math.cos(offset));
    const fullHeight = Math.min(HEIGHT * 1.65, HEIGHT*.94 / corrected);
    // The planetary perimeter is a low rocky escarpment, not an indoor wall
    // reaching to the ceiling. Keep its base/depth and all collision unchanged.
    const height = state.area === 'surface' && !hitObject ? fullHeight * .64 : fullHeight;
    const top = HORIZON + fullHeight / 2 - height;
    const fog = Math.max(.18, 1 - corrected/12);
    const edge = (Math.floor(distance*10)%4===0) ? 1.04 : 1;
    const base = state.area === 'surface'
      ? hitObject ? hitObject.type === 'transition' ? [47, 111, 117] : [80, 98, 97]
        : [118, 108, 94]
      : hitObject ? hitObject.type === 'transition' ? [45, 117, 117] : [43, 89, 101]
        : [73, 112, 136];
    ctx.fillStyle = `rgb(${base.map(channel=>Math.round(channel*fog*edge)).join(',')})`;
    ctx.fillRect(col, top, wallColumn+1, height);
    ctx.fillStyle = `rgba(8,19,30,${Math.min(.88, .22 + corrected*.045)})`;
    ctx.fillRect(col, top+height*.83, wallColumn+1, height*.17);
    if (state.area === 'bridge') {
      // Every strip is attached to the ray-hit cell. Turning and walking
      // therefore reveal the same architectural panels from new angles.
      const contactX = state.x + .5 + Math.cos(ray) * distance;
      const contactY = state.y + .5 + Math.sin(ray) * distance;
      const along = Math.abs(Math.sin(ray)) >= Math.abs(Math.cos(ray))
        ? contactX - Math.floor(contactX) : contactY - Math.floor(contactY);
      const rib = along < .07 || along > .93;
      const trim = Math.max(2, height * .018);
      if (rib) {
        ctx.fillStyle = '#0a1b28d9';
        ctx.fillRect(col, top, wallColumn + 1, height * .83);
      } else {
        ctx.fillStyle = '#b5a17988';
        ctx.fillRect(col, top + height * .18, wallColumn + 1, trim);
        ctx.fillStyle = '#6d9fa477';
        ctx.fillRect(col, top + height * .78, wallColumn + 1, trim);
        if (hitObject?.type === 'station') {
          // Recessed display and readable illuminated controls replace the
          // solid, full-height teal slab seen on the initial bridge.
          if (along > .13 && along < .87) {
            ctx.fillStyle = '#061923ed';
            ctx.fillRect(col, top + height * .27, wallColumn + 1, height * .37);
            ctx.fillStyle = '#164354';
            ctx.fillRect(col, top + height * .30, wallColumn + 1, height * .25);
            ctx.fillStyle = hitObject.action === 'tactical' ? '#e5a17b' : '#78d9c8';
            ctx.fillRect(col, top + height * .43, wallColumn + 1, Math.max(2, height * .017));
            if (Math.floor(along * 30) % 5 === 0) {
              ctx.fillStyle = '#b7e7d5b0';
              ctx.fillRect(col, top + height * .33, wallColumn + 1, height * .065);
            }
          }
          ctx.fillStyle = '#d1b68c';
          ctx.fillRect(col, top + height * .67, wallColumn + 1, Math.max(2, height * .02));
          if (Math.floor(along * 22) % 3 === 0) {
            ctx.fillStyle = '#70b6b1';
            ctx.fillRect(col, top + height * .70, wallColumn + 1, height * .035);
          }
        } else if (hitObject?.type === 'transition') {
          if (along > .14 && along < .86) {
            ctx.fillStyle = '#0b303c';
            ctx.fillRect(col, top + height * .25, wallColumn + 1, height * .48);
            ctx.fillStyle = '#8ee5d1';
            ctx.fillRect(col, top + height * .30, wallColumn + 1, Math.max(2, height * .018));
            ctx.fillRect(col, top + height * .67, wallColumn + 1, Math.max(2, height * .018));
          }
        } else if (Math.floor(along * 12) % 4 === 0) {
          ctx.fillStyle = '#9dbfc32b';
          ctx.fillRect(col, top + height * .30, wallColumn + 1, height * .37);
        }
      }
    }
    if (state.area === 'surface') {
      // Outpost masonry and rock strata are attached to the *ray-hit tile*,
      // so the same structures remain in place when the player turns.
      const contactX = state.x + .5 + Math.cos(ray) * distance;
      const contactY = state.y + .5 + Math.sin(ray) * distance;
      const along = Math.abs(Math.sin(ray)) >= Math.abs(Math.cos(ray))
        ? contactX - Math.floor(contactX) : contactY - Math.floor(contactY);
      const seam = along < .055 || along > .945;
      if (seam) {
        ctx.fillStyle = '#182e32b8';
        ctx.fillRect(col, top, wallColumn + 1, height * .83);
      } else if (hitObject) {
        // Distinct physical landmarks: science, medical relief, perimeter
        // warning and transporter, rather than identical anonymous slabs.
        const accent = hitObject.type === 'transition' ? '#9cebd3'
          : hitObject.action === 'assist-evacuees' ? '#efc88c'
          : hitObject.action === 'secure-perimeter' ? '#eaa18a'
          : hitObject.action === 'extract-sensor-core' ? '#b4b8f0' : '#8dded6';
        ctx.fillStyle = '#152e36ed';
        ctx.fillRect(col, top + height * .19, wallColumn + 1, height * .59);
        if (along > .13 && along < .87) {
          ctx.fillStyle = '#09212ae8';
          ctx.fillRect(col, top + height * .28, wallColumn + 1, height * .37);
          ctx.fillStyle = accent;
          ctx.fillRect(col, top + height * .33, wallColumn + 1, Math.max(2, height * .024));
          ctx.fillRect(col, top + height * .60, wallColumn + 1, Math.max(2, height * .018));
          if (Math.floor(along * 24) % 5 === 0) {
            ctx.fillStyle = '#b6d6d7a8';
            ctx.fillRect(col, top + height * .43, wallColumn + 1, height * .085);
          }
        }
        ctx.fillStyle = '#d1bb9870';
        ctx.fillRect(col, top + height * .74, wallColumn + 1, Math.max(2, height * .017));
      } else {
        // Horizontal sediment bands and sparse fissures break the flat walls
        // without fake interactive props or random texture flicker.
        const stratum = (hitX * 13 + hitY * 7) % 4;
        ctx.fillStyle = '#e2c8a326';
        ctx.fillRect(col, top + height * (.26 + stratum * .025), wallColumn + 1, Math.max(2, height * .016));
        ctx.fillStyle = '#23383b66';
        ctx.fillRect(col, top + height * .65, wallColumn + 1, Math.max(2, height * .028));
        if (Math.floor(along * 19 + hitX * 3 + hitY * 5) % 9 === 0) {
          ctx.fillStyle = '#263e4088';
          ctx.fillRect(col, top + height * .36, wallColumn + 1, height * .23);
        }
      }
    }
    if(hitObject && Math.floor(hitX+hitY)%2===0) {
      ctx.fillStyle = hitObject.type === 'transition' ? '#7be3d2' : '#f0cc8c';
      ctx.globalAlpha = Math.max(.12, Math.min(.65, fog));
      ctx.fillRect(col, top+height*.32, wallColumn+1, Math.max(2,height*.04));
      ctx.globalAlpha = 1;
    }
  }
  // At interaction range, a real outpost landmark must not collapse into
  // a full-screen anonymous wall. Show its recessed, readable faceplate,
  // tied strictly to the object on the cell the player is facing.
  const front = faceTile(state);
  const surfaceFocus = state.area === 'surface' && !activeStation
    ? scene.objects.find(item => item.x === front.x && item.y === front.y) : undefined;
  if (surfaceFocus) {
    const medical = surfaceFocus.action === 'assist-evacuees';
    const security = surfaceFocus.action === 'secure-perimeter';
    const transport = surfaceFocus.type === 'transition';
    const accent = medical ? '#e6c392' : security ? '#ec9e8b'
      : transport ? '#8ae4d1' : '#a6c4e5';
    const title = medical ? 'PUESTO DE SOCORRO' : security ? 'CONTROL DEL PERÍMETRO'
      : transport ? 'TRANSPORTE DE REGRESO'
        : surfaceFocus.action === 'inspect-probe' ? 'SONDA CIENTÍFICA' : 'ARCHIVO DE SENSORES';
    const instruction = medical ? 'E · ASISTIR A LOS CIVILES' : security ? 'E · ESTABLECER CONTACTO'
      : transport ? 'E · SOLICITAR TRANSPORTE' : 'E · INSPECCIONAR';
    // Bevelled inset is a close-up of the same ray-hit station, not a
    // teleport, popup choice or invented mission state.
    ctx.fillStyle = '#071720e8'; ctx.fillRect(142, 78, 676, 294);
    ctx.fillStyle = '#263d42'; ctx.fillRect(154, 90, 652, 270);
    ctx.fillStyle = '#0c222b'; ctx.fillRect(174, 110, 612, 230);
    ctx.strokeStyle = '#8d9d8b'; ctx.lineWidth = 3;
    ctx.strokeRect(154, 90, 652, 270);
    ctx.fillStyle = accent; ctx.fillRect(174, 110, 612, 6);
    ctx.fillStyle = '#152f39'; ctx.fillRect(192, 139, 576, 178);
    ctx.strokeStyle = '#668b8c'; ctx.lineWidth = 2;
    ctx.strokeRect(192, 139, 576, 178);
    ctx.fillStyle = accent; ctx.font = 'bold 29px system-ui';
    ctx.fillText(title, 216, 180, 510);
    ctx.fillStyle = '#d5e5dc'; ctx.font = 'bold 23px system-ui';
    ctx.fillText(instruction, 216, 289, 500);
    ctx.fillStyle = accent;
    if (medical) {
      ctx.fillRect(681, 199, 18, 65); ctx.fillRect(658, 222, 64, 18);
    } else if (transport) {
      ctx.strokeStyle = accent; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(687, 231, 33, 46, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeStyle = accent; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(688, 229, 32, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(688, 206); ctx.lineTo(688, 252);
      ctx.moveTo(665, 229); ctx.lineTo(711, 229); ctx.stroke();
    }
    ctx.fillStyle = '#bbd0c5'; ctx.font = 'bold 15px system-ui';
    ctx.fillText('PUESTO DE CAMPO  /  INTERFAZ LOCAL', 216, 209, 420);
  }
  // Adjacent live station gets a readable embedded console; no fabricated telemetry.
  const station = scene.objects.find(item => item.type === 'station' &&
    item.x === front.x && item.y === front.y && item.id === activeStation);
  if (station) {
    const isScience = station.action === 'science';
    const accent = isScience ? '#8ee9df' : station.action === 'tactical' ? '#ffb899' : '#cfdfb0';
    const display = ctx.createLinearGradient(140, 65, 760, 370);
    display.addColorStop(0, '#061923'); display.addColorStop(1, '#153947');
    ctx.fillStyle = '#06101df0'; ctx.fillRect(108, 52, 744, 331);
    ctx.fillStyle = display; ctx.fillRect(127, 69, 706, 295);
    ctx.strokeStyle = '#668f98'; ctx.lineWidth = 3; ctx.strokeRect(127, 69, 706, 295);
    ctx.fillStyle = accent; ctx.fillRect(148, 92, 4, 46);
    ctx.font = 'bold 24px system-ui'; ctx.fillText(station.label.toUpperCase(), 170, 113);
    ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#9cb9bf';
    ctx.fillText('INTERFAZ DE ESTACIÓN · ÓRDENES DISPONIBLES A LA DERECHA', 170, 137);
    ctx.strokeStyle = '#92bac444'; ctx.lineWidth = 1;
    for(let x = 154; x <= 810; x += 26) {
      ctx.beginPath(); ctx.moveTo(x, 172); ctx.lineTo(x, 334); ctx.stroke();
    }
    for(let y = 180; y < 336; y += 26) {
      ctx.beginPath(); ctx.moveTo(155, y); ctx.lineTo(806, y); ctx.stroke();
    }
    ctx.strokeStyle = accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(482, 253, 108, 65, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = .55;
    ctx.beginPath(); ctx.ellipse(482, 253, 68, 43, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0c2e3c'; ctx.fillRect(158, 343, 645, 8);
    ctx.fillStyle = accent; ctx.fillRect(158, 343, 146, 8);
  }
  const edge = ctx.createLinearGradient(0, 0, WIDTH, 0);
  edge.addColorStop(0, '#020610d9');edge.addColorStop(.25, '#02061000');
  edge.addColorStop(.75, '#02061000');edge.addColorStop(1, '#020610d9');
  ctx.fillStyle = edge;ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.strokeStyle = alert ? '#efa481' : '#9de0d6';ctx.lineWidth = 2;
  ctx.beginPath();ctx.moveTo(470,HORIZON);ctx.lineTo(478,HORIZON);
  ctx.moveTo(482,HORIZON);ctx.lineTo(490,HORIZON);
  ctx.moveTo(480,HORIZON-10);ctx.lineTo(480,HORIZON-3);
  ctx.moveTo(480,HORIZON+3);ctx.lineTo(480,HORIZON+10);ctx.stroke();
  ctx.fillStyle = '#08131cc9';ctx.fillRect(0,HEIGHT-40,WIDTH,40);
  ctx.fillStyle = '#a8c5c8';ctx.font = 'bold 14px system-ui';
  ctx.fillText(state.area === 'bridge' ? 'USS MERIDIAN  /  PUENTE 01' : 'EQUIPO DE DESEMBARCO  /  SUPERFICIE',19,HEIGHT-15);
  ctx.textAlign = 'right';ctx.fillText(`POS ${state.x}:${state.y}  ·  ${state.heading}`,WIDTH-19,HEIGHT-15);ctx.textAlign = 'left';
}

const WAYPOINT_ORDERS: Record<WaypointCommand, string> = {
  forward: '↑ AVANZA', 'turn-left': '↶ GIRA A LA IZQUIERDA',
  'turn-right': 'GIRA A LA DERECHA ↷', use: 'E · INTERACTÚA',
};

// Presentation only: how each officer walks from one ground journal to the
// regrouped one around a new anchor (shared by the move and its preview).
function regroupWalks(world: unknown, ids: string[], before: GroundSnapshot | null, after: GroundSnapshot | null): GroundWalk[] {
  const walks: GroundWalk[] = [];
  if (!before || !after) return walks;
  const from = groundOfficers(world, ids, before);
  for (const officer of groundOfficers(world, ids, after)) {
    const start = from.find(item => item.id === officer.id);
    if (!start || (start.x === officer.x && start.y === officer.y)) continue;
    const path = groundSurfaceCellPath(world, start, officer);
    if (path && path.length > 1) walks.push({officerId: officer.id, path});
  }
  return walks;
}

export type LandingSite = 'k47' | 'outer';
const NO_GEAR: readonly string[] = [];

export function FirstPersonView({ alert, terminal, initialState, onSpatialEvent, onGroundProbe, onGroundMedical, onEncounterResolved, onGroundArchive, squad = [], missionTargetId = null, perimeterResolved = false, fieldGear = NO_GEAR, paused = false, captainMode = false, prototypeViews = true, outerArray = null, onCaptainStation, bridgeCrew, focusedStation = null, transportRequestRef, medicalReadiness, onSpendEmergencyCell }: { onSpendEmergencyCell?: () => boolean; alert: boolean; terminal: boolean; initialState?: ViewState; onSpatialEvent?: (state: ViewState, event: ExplorationEvent) => void; onGroundProbe?: (pose: ViewState, officerId: string) => string; onGroundMedical?: (pose: ViewState, officerId: string) => string; onEncounterResolved?: (record: CombatRecord) => void; onGroundArchive?: (pose: ViewState, officerId: string) => string; squad?: { id: string; name: string }[]; missionTargetId?: string | null; perimeterResolved?: boolean; fieldGear?: readonly string[]; paused?: boolean; captainMode?: boolean; prototypeViews?: boolean; outerArray?: { complete: boolean } | null; onCaptainStation?: (id: string) => void; bridgeCrew: BridgeCrewRoster; focusedStation?: string | null; transportRequestRef?: { current: ((site?: LandingSite) => void) | null }; medicalReadiness?: { name: string; skill: number; required: number } }) {
  // In-place landing combat (src/groundCombat.mjs). The encounter always
  // replays on the authored world; exploration uses the world it leaves
  // behind (contacts gone once the encounter is resolved).
  const [combatRecord, setCombatRecord] = useState<CombatRecord | null>(() =>
    loadGroundCombat(world, localStorageOrNull()));
  const fieldGearRef = useRef(fieldGear);
  fieldGearRef.current = fieldGear;
  const combatRef = useRef(combatRecord);
  combatRef.current = combatRecord;
  // Hidden caches found and opened on this landing (src/groundCache.mjs).
  const [cacheJournal, setCacheJournal] = useState<CacheJournal>(() =>
    loadGroundCache(world, localStorageOrNull()));
  const cacheRef = useRef(cacheJournal);
  cacheRef.current = cacheJournal;
  const liveWorld = useMemo(() => {
    try { return explorationWorld(world, combatRecord); } catch { return world; }
  }, [combatRecord]);
  const liveWorldRef = useRef(liveWorld);
  liveWorldRef.current = liveWorld;
  // Patrol clock (decided 2026-12-15): each accepted order is one beat, and
  // the contacts stand where their round puts them at that beat.
  const [patrolBeat, setPatrolBeat] = useState(() => loadPatrolBeat(localStorageOrNull()));
  const patrolBeatRef = useRef(patrolBeat);
  patrolBeatRef.current = patrolBeat;
  // Contacts that heard the team (roadmap step 6, decided 2026-12-17) walk
  // to the noise, look and walk back; the alerts pose them, and travel with
  // the clock.
  const [patrolAlerts, setPatrolAlerts] = useState<PatrolAlert[]>(() => loadPatrolAlerts(localStorageOrNull()));
  const alertsRef = useRef(patrolAlerts);
  alertsRef.current = patrolAlerts;
  // The team's posture (roadmap step 5): pace, noise and silhouette. Changing
  // it is free; every later order is timed and noticed by it.
  const [stance, setStanceState] = useState<GroundStance>(() => loadGroundStance(localStorageOrNull()));
  const stanceRef = useRef(stance);
  stanceRef.current = stance;
  const posedWorld = useMemo(() => {
    try { return groundPatrolWorld(liveWorld, patrolBeat, patrolAlerts); } catch { return liveWorld; }
  }, [liveWorld, patrolBeat, patrolAlerts]);
  const posedAt = (beat: number) => {
    try { return groundPatrolWorld(liveWorldRef.current, beat, alertsRef.current); } catch { return liveWorldRef.current; }
  };
  // Cells the contacts stand on now: no order may end on or walk through them.
  const crossesContact = (paths: ReadonlyArray<ReadonlyArray<{x:number;y:number}>>) => {
    const held = new Set(((posedAt(patrolBeatRef.current).scenes.surface as {hostiles?: SurfaceHostile[]})
      .hostiles ?? []).map(hostile => hostile.x + ',' + hostile.y));
    return paths.some(path => path.some(cell => held.has(cell.x + ',' + cell.y)));
  };
  const [exploration, setExploration] = useState<ViewState>(() => initialState ?? startExploration(liveWorldRef.current));
  const [event, setEvent] = useState<ExplorationEvent | null>(null);
  const [extractionNotice,setExtractionNotice]=useState('');
  const [showMap, setShowMap] = useState(false);
  // Planetary exploration starts with visible, selectable officers. F5 on a
  // surface checkpoint returns straight to this view; the classic camera
  // stays reachable explicitly for interactions not yet migrated.
  const [showSquad, setShowSquad] = useState(() =>
    (initialState ?? startExploration(liveWorldRef.current)).area === 'surface');
  const [wideTrial,setWideTrial]=useState(()=>{
    if(!outerArray||(initialState??startExploration(liveWorldRef.current)).area!=='surface')return false;
    try{return localStorageOrNull()?.getItem(K47_WIDE_TRIAL_ACTIVE_KEY)==='yes';}
    catch{return false;}
  });
  const enterWideTrial=()=>{
    try{localStorageOrNull()?.setItem(K47_WIDE_TRIAL_ACTIVE_KEY,'yes');}catch{/* optional */}
    setWideTrial(true);
  };
  const exitWideTrial=()=>{
    try{localStorageOrNull()?.removeItem(K47_WIDE_TRIAL_ACTIVE_KEY);}catch{/* optional */}
    setWideTrial(false);
  };
  // The captain picks where to land in the transport dialog. The open order is
  // the default, also when F5 restores a pending confirmation.
  const [landingChoice, setLandingChoice] = useState<LandingSite | null>(null);
  const outerArrayPending = !!outerArray && !outerArray.complete;
  const landingSite: LandingSite = outerArrayPending ? landingChoice ?? 'outer' : 'k47';
  const landingSiteRef = useRef(landingSite);
  landingSiteRef.current = landingSite;
  const [groundSnapshot, setGroundSnapshot] = useState<GroundSnapshot | null>(() =>
    restoreGroundSnapshot(liveWorldRef.current, initialState ?? startExploration(liveWorldRef.current),
      squad.map(officer => officer.id), localStorageOrNull()));
  const groundRef = useRef(groundSnapshot);
  const squadKey = squad.map(officer => officer.id).join(',');
  const squadIds = squad.map(officer => officer.id);
  const realtime = useGroundRealtime({
    legacy:groundSnapshot,ids:squadIds,
    surface:exploration.area==='surface',showSquad:showSquad&&!wideTrial,paused:paused||!!exploration.pending,
  });
  // A bridge transition cannot carry a planetary sandbox into another area.
  // Its independent motion save is retained for the next explicit opt-in.
  useEffect(()=>{
    if(exploration.area!=='surface')exitWideTrial();
  },[exploration.area]);
  const [bridgeFallback, setBridgeFallback] = useState(false);
  const [previewStation, setPreviewStation] = useState<string | null>(null);
  const useCompatibleBridge = useCallback(() => setBridgeFallback(true), []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(exploration);
  const area = (liveWorldRef.current.scenes as Record<string, Scene>)[exploration.area];
  const front = faceTile(exploration);
  const facing = area.objects.find(object => object.x === front.x && object.y === front.y);
  const seated = captainMode && exploration.area === 'bridge';
  const bridgePose = seated ? { ...exploration, ...liveWorldRef.current.scenes.bridge.spawn } as ViewState : exploration;
  const waypoint = seated ? null : missionWaypoint(liveWorldRef.current, exploration, missionTargetId);
  const dispatch = useCallback((type: Command) => {
    // Sync ref prevents dropped turns when two keyboard events arrive before React rerenders.
    const previousArea = stateRef.current.area;
    const result = applyExploration(liveWorldRef.current, stateRef.current, { type });
    if (!result) return;
    if(previousArea==='surface'&&result.state.area==='bridge'&&result.event.type==='area-entered'){
      // Bank cargo before advancing the spatial state or clearing the encounter.
      const transfer=bankOnReturn(world,combatRef.current,localStorageOrNull());
      const cached=transfer.ok?bankOnReturn(world,cacheRef.current,localStorageOrNull()):transfer;
      if(!cached.ok){
        setExtractionNotice('No se ha podido guardar el equipo recuperado. El transporte sigue pendiente; reinténtalo.');
        return;
      }
    }
    setExtractionNotice('');
    if (type === 'decline' || result.state.area !== previousArea) setLandingChoice(null);
    if (result.state.area !== previousArea) {
      // Enter surface in squad mode, return to bridge in its native view.
      // This runs only on actual area transitions, never when the player
      // deliberately switches to the classic camera in the same area.
      setShowSquad(result.state.area === 'surface');
      if (result.state.area === 'surface' && landingSiteRef.current === 'outer') enterWideTrial();
    }
    stateRef.current = result.state;
    setExploration(result.state);
    setEvent(result.event);
    onSpatialEvent?.(result.state, result.event);
  }, [onSpatialEvent]);
  // Every beam-down, return or recall: the team has really changed place.
  const heardArea = useRef(exploration.area);
  useEffect(() => {
    if (heardArea.current !== exploration.area) playGameCue('transport');
    heardArea.current = exploration.area;
  }, [exploration.area]);
  // The ground sidecar is invalidated only after the classic group anchor
  // actually moves, or when the team changes/returns to the ship.
  useEffect(() => {
    if (exploration.area !== 'surface') {
      groundRef.current = null;
      setGroundSnapshot(null);
      clearGroundSnapshot(localStorageOrNull());
      // A new landing starts a new encounter, and finds caches afresh.
      clearGroundCombat(localStorageOrNull());
      combatRef.current = null;
      setCombatRecord(null);
      clearGroundCache(localStorageOrNull());
      clearPatrolBeat(localStorageOrNull());
      patrolBeatRef.current = 0;
      setPatrolBeat(0);
      alertsRef.current = [];
      setPatrolAlerts([]);
      clearGroundStance(localStorageOrNull());
      stanceRef.current = 'walk';
      setStanceState('walk');
      const fresh = loadGroundCache(world, null);
      cacheRef.current = fresh;
      setCacheJournal(fresh);
      return;
    }
    if (exploration.pending) return;
    if (groundRef.current && matchesGroundAnchor(groundRef.current, exploration, squadIds)) return;
    const before = groundRef.current;
    const live = liveWorldRef.current;
    const restored = rememberGroundSnapshot(live, squadIds, before,
      restoreGroundSnapshot(live, exploration, squadIds, localStorageOrNull()));
    groundRef.current = restored;
    setGroundSnapshot(restored);
    if (before && restored) persistGroundSnapshot(live, squadIds, restored, localStorageOrNull());
  }, [exploration.area, exploration.x, exploration.y, exploration.pending, squadKey]);

  // A qualified scientist who now has a hidden cache in sight detects it.
  // Never during an encounter. (Classic orders only: the continuous beta
  // mode has its own movement and no proven cells.)
  const detectCaches = (snapshot: GroundSnapshot | null) => {
    if (!snapshot || (combatRef.current && !combatRef.current.resolved)) return;
    let journal = cacheRef.current;
    for (const cache of groundCaches(world) as {id:string}[]) {
      for (const officerId of snapshot.squad) {
        try {
          if (!groundCacheDetectPreview(world, journal, snapshot, officerId, cache.id).ok) continue;
          journal = detectGroundCache(world, journal, snapshot, officerId, cache.id) as CacheJournal;
          break;
        } catch { /* not provable from this snapshot */ }
      }
    }
    if (journal === cacheRef.current || !saveGroundCache(journal, localStorageOrNull())) return;
    cacheRef.current = journal;
    setCacheJournal(journal);
  };
  // Contact: once an accepted order leaves an officer within contact range
  // and sight of a live contact, exploration pauses and the encounter starts
  // in place, from the cells the officers really occupy.
  // The beacon hails the contacts instead (decided 2026-12-15): the same
  // encounter starts on this map, from where the team stands.
  const engageIfContact = (snapshot: GroundSnapshot | null, hailed = false,
    beat = patrolBeatRef.current): boolean => {
    // Walking keeps its old rule; a hail needs a landing with no encounter yet.
    if (!snapshot || (combatRef.current && (hailed || !combatRef.current.resolved))) return false;
    const live = posedAt(beat);
    try {
      const officers = groundOfficers(live, squadIds, snapshot);
      // Only devices with a use in a fight enter the encounter record.
      const gear = [...groundCombatGear(fieldGearRef.current)];
      const postured = officers.map(officer => ({...officer, stance: stanceRef.current}));
      // Seen, or heard by a contact already alerted: only that is a fight.
      if (!hailed && !groundAlarm(live, postured, gear).combat) return false;
      // The beat and alerts are part of the proof: the encounter replays
      // from those poses.
      const alerts = alertsRef.current;
      const record: CombatRecord = {version: 1, journal: [], resolved: null,
        start: officers.map(({id, x, y}) => ({id, x, y})), ...(gear.length ? {gear} : {}),
        ...(beat ? {beat} : {}), ...(alerts.length ? {alerts} : {})};
      combatState(world, record);
      saveGroundCombat(record, localStorageOrNull());
      combatRef.current = record;
      setCombatRecord(record);
      playGameCue('alert');
      return true;
    } catch { return false; /* not a valid encounter: exploration continues */ }
  };
  // Each order takes the patrol beats its longest walk needs (roadmap step
  // 5, decided 2026-12-16): the patrols keep walking their rounds while the
  // team crosses the map. A walk stops where the contacts first notice a
  // walker or an officer left standing (step 6): each walker's order is cut
  // to its cell at that step, and the encounter starts there, in that beat.
  type TimedWalk = {halted: {snapshot: GroundSnapshot; walks: GroundWalk[]} | null; beats: number};
  const timeWalk = (current: GroundSnapshot, walks: GroundWalk[]): TimedWalk => {
    const before = patrolBeatRef.current;
    let halt: {step: number; beat: number; stops: Array<{officerId: string; x: number; y: number}>} | null;
    let beats = 1;
    try {
      const moving = new Set(walks.map(walk => walk.officerId));
      const others = groundOfficers(liveWorldRef.current, squadIds, current)
        .filter(officer => !moving.has(officer.id)).map(({id, x, y}) => ({id, x, y}));
      const timed = groundStanceWalk(liveWorldRef.current, walks, {beat: before,
        stance: stanceRef.current, gear: [...groundCombatGear(fieldGearRef.current)], others,
        alerts: alertsRef.current});
      halt = timed.contact;
      beats = timed.beats;
    } catch { return {halted: null, beats: 1}; }
    if (!halt) return {halted: null, beats};
    const ends = new Map(walks.map(walk => [walk.officerId, walk.path]));
    const moves = halt.stops.filter(stop => {
      const path = ends.get(stop.officerId)!;
      return path[0].x !== stop.x || path[0].y !== stop.y;
    });
    // Noticed only where the walk ends: the order stands as given.
    if (halt.stops.every(stop => {
      const end = ends.get(stop.officerId)!.at(-1)!;
      return end.x === stop.x && end.y === stop.y;
    })) return {halted: null, beats};
    const live = liveWorldRef.current;
    let snapshot = current, pending = moves;
    // A walker may stop where another still stands: settle them in passes.
    for (let pass = 0; pending.length && pass <= moves.length; pass++) {
      pending = pending.filter(stop => {
        try {
          const moved = moveGroundOfficer(live, squadIds, snapshot, stop.officerId, {x: stop.x, y: stop.y});
          if (!moved.moved) return true;
          snapshot = moved.snapshot;
          return false;
        } catch { return true; }
      });
    }
    if (pending.length) return {halted: null, beats};
    let walked: GroundWalk[] = [];
    try { walked = groundAppendedWalks(live, squadIds, current, snapshot); } catch { /* no animation */ }
    return {halted: {snapshot, walks: walked}, beats};
  };
  // An accepted order of `beats` beats: the team arrives, in the order's
  // last beat, where the contacts could already see it, or the patrols take
  // their next step and may find it there.
  // A contact that only heard the team is alerted, not fighting: the team
  // stays in this beat, with one order to get out of its sight.
  const setBeat = (beat: number) => {
    patrolBeatRef.current = beat;
    setPatrolBeat(beat);
    savePatrolBeat(beat, localStorageOrNull(), alertsRef.current);
  };
  // The contacts that hear the team at this beat, alerted; their names.
  const alertIfHeard = (snapshot: GroundSnapshot | null, beat: number): string[] => {
    if (!snapshot || (combatRef.current && !combatRef.current.resolved)) return [];
    const live = posedAt(beat);
    try {
      const officers = groundOfficers(live, squadIds, snapshot)
        .map(officer => ({...officer, stance: stanceRef.current}));
      const alarm = groundAlarm(live, officers, [...groundCombatGear(fieldGearRef.current)]);
      if (alarm.combat || !alarm.heard.length) return [];
      const next = [...alertsRef.current, ...alarm.heard.map(({hostile, x, y}) => ({hostile, beat, x, y}))];
      groundPatrolWorld(liveWorldRef.current, beat, next);
      alertsRef.current = next;
      setPatrolAlerts(next);
      const hostiles = (live.scenes.surface as {hostiles?: SurfaceHostile[]}).hostiles ?? [];
      return alarm.heard.map(({hostile}) =>
        hostiles.find(item => item.id === hostile)?.label.split(' ').at(-1) ?? hostile);
    } catch { return []; }
  };
  /** Combat, the names of the contacts that heard the team, or nothing. */
  const noticedAt = (snapshot: GroundSnapshot | null, beat: number): 'combat' | string[] | null => {
    if (engageIfContact(snapshot, false, beat)) return 'combat';
    const heard = alertIfHeard(snapshot, beat);
    return heard.length ? heard : null;
  };
  const orderAccepted = (snapshot: GroundSnapshot | null, beats = 1): string[] => {
    const before = patrolBeatRef.current;
    const arrived = Math.min(before + Math.max(1, beats) - 1, MAX_PATROL_BEAT);
    const noticed = noticedAt(snapshot, arrived);
    if (noticed) {
      if (arrived !== before || noticed !== 'combat') setBeat(arrived);
      return noticed === 'combat' ? [] : noticed;
    }
    if (combatRef.current && !combatRef.current.resolved) return [];
    const after = Math.min(arrived + 1, MAX_PATROL_BEAT);
    setBeat(after);
    const later = noticedAt(snapshot, after);
    if (Array.isArray(later)) setBeat(after);
    return Array.isArray(later) ? later : [];
  };
  // A new posture for the whole team, taken where it stands: no beat passes.
  const changeStance = (next: string) => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || !isGroundStance(next)) return false;
    if (combatRef.current && !combatRef.current.resolved) return false;
    stanceRef.current = next;
    setStanceState(next);
    saveGroundStance(next, localStorageOrNull());
    return true;
  };
  // Holding position is an order too: the patrols take their step.
  const waitBeat = () => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending) return false;
    if (combatRef.current && !combatRef.current.resolved) return false;
    const current = groundRef.current;
    if (!current || !matchesGroundAnchor(current, stateRef.current, squadIds)) return false;
    orderAccepted(current);
    return true;
  };
  const moveWholeSquad = useCallback((destination: { x:number; y:number }) => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending) return false;
    const commands = planGroundSquadRoute(liveWorldRef.current, stateRef.current, destination);
    if (!commands || commands.length === 0) return false;
    // Only the final canonical pose is committed; the same movement/obstacle
    // rules validate every intermediate step and existing F5 saves stay valid.
    let next = stateRef.current;
    for (const type of commands as Command[]) {
      const result = applyExploration(liveWorldRef.current, next, { type });
      if (!result || result.event.type === 'blocked') return false;
      next = result.state;
    }
    const before = groundRef.current;
    // Deliberate regroup: a whole-team order makes one new canonical anchor.
    // Its independent preview begins with fresh, non-overlapping positions.
    const live = liveWorldRef.current;
    const fresh = restoreGroundSnapshot(live, next, squadIds, null);
    // Keep terrain learned on accepted walks, without changing contact logic.
    const walks = regroupWalks(live, squadIds, before, fresh);
    if (crossesContact(walks.map(walk => walk.path))) return false;
    // Noticed on the way: the team stops there as individual orders, and the
    // group anchor stays where it was.
    const timed: TimedWalk = before && matchesGroundAnchor(before, stateRef.current, squadIds)
      ? timeWalk(before, walks) : {halted: null, beats: 1};
    const halted = timed.halted;
    if (halted) {
      groundRef.current = halted.snapshot;
      setGroundSnapshot(halted.snapshot);
      persistGroundSnapshot(live, squadIds, halted.snapshot, localStorageOrNull());
      const heard = orderAccepted(halted.snapshot, timed.beats);
      detectCaches(halted.snapshot);
      return {moved: true, walks: halted.walks, halted: true, ...(heard.length ? {heard} : {})};
    }
    stateRef.current = next;
    setExploration(next);
    setEvent({type:'moved'});
    onSpatialEvent?.(next, {type:'moved'});
    const relocated = rememberGroundSnapshot(live, squadIds, before, fresh,
      walks.flatMap(walk => walk.path));
    groundRef.current = relocated;
    setGroundSnapshot(relocated);
    if (relocated) persistGroundSnapshot(live, squadIds, relocated, localStorageOrNull());
    const heard = orderAccepted(relocated, timed.beats);
    detectCaches(relocated);
    return {moved: true, walks, ...(heard.length ? {heard} : {})};
  }, [paused, showSquad, onSpatialEvent, squadKey]);

  const moveSelected = useCallback((destination: {x:number;y:number}, selection: string[]) => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending) return false;
    const current = groundRef.current;
    if (!current || !matchesGroundAnchor(current, stateRef.current, squadIds)) return false;
    if (selection.length === squadIds.length && squadIds.length > 0 &&
        current.commands.length === 0) return moveWholeSquad(destination);
    if (!selection.length || selection.length > squadIds.length) return false;
    try {
      // The legacy group anchor remains untouched by dispersed/partial moves.
      // Formations are committed only after every per-officer route succeeds.
      const moved = selection.length === 1
        ? moveGroundOfficer(liveWorldRef.current, squadIds, current, selection[0], destination)
        : moveGroundFormation(liveWorldRef.current, squadIds, current, selection, destination);
      if (!moved.moved) return false;
      // Only an accepted canonical BFS route can drive sprite animation.
      // Game state and F5 restoration remain immediately authoritative.
      // Formations animate every officer's leg, replayed with the same
      // shortest-route rule as the authoritative journal.
      let walks: GroundWalk[] | null = null;
      try { walks = groundAppendedWalks(liveWorldRef.current, squadIds, current, moved.snapshot); } catch { /* no animation */ }
      // Without replayed legs, at least no officer may stop on a contact.
      if (crossesContact(walks ? walks.map(walk => walk.path)
        : [groundOfficers(liveWorldRef.current, squadIds, moved.snapshot)])) return false;
      const timed: TimedWalk = walks ? timeWalk(current, walks) : {halted: null, beats: 1};
      const halted = timed.halted;
      const snapshot = halted?.snapshot ?? moved.snapshot;
      if (halted) walks = halted.walks;
      const stopped = !!halted;
      groundRef.current = snapshot;
      setGroundSnapshot(snapshot);
      persistGroundSnapshot(liveWorldRef.current, squadIds, snapshot, localStorageOrNull());
      const heard = orderAccepted(snapshot, timed.beats);
      detectCaches(snapshot);
      return walks ? {moved: true, walks, ...(stopped ? {halted: true} : {}), ...(heard.length ? {heard} : {})} : true;
    } catch {
      // Occupancy, wall, blocked route or corrupt state: no movement event.
      return false;
    }
  }, [paused, showSquad, moveWholeSquad, squadKey]);
  // Dry run of moveSelected: identical rules, nothing committed or saved.
  const previewSelected = useCallback((destination: {x:number;y:number}, selection: string[]):
    {ok:boolean;paths:Array<Array<{x:number;y:number}>>} => {
    const none = {ok:false,paths:[]};
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending) return none;
    const current = groundRef.current;
    if (!current || !matchesGroundAnchor(current, stateRef.current, squadIds)) return none;
    if (!selection.length || selection.length > squadIds.length) return none;
    try {
      if (selection.length === squadIds.length && current.commands.length === 0) {
        const commands = planGroundSquadRoute(liveWorldRef.current, stateRef.current, destination);
        if (!commands || commands.length === 0) return none;
        let next = stateRef.current;
        for (const type of commands as Command[]) {
          const result = applyExploration(liveWorldRef.current, next, { type });
          if (!result || result.event.type === 'blocked') return none;
          next = result.state;
        }
        // Same routes the confirmed order will animate.
        const paths = regroupWalks(liveWorldRef.current, squadIds, current,
          restoreGroundSnapshot(liveWorldRef.current, next, squadIds, null)).map(walk => walk.path);
        return crossesContact(paths) ? none : {ok:true,paths};
      }
      if (selection.length === 1) {
        const moved = moveGroundOfficer(liveWorldRef.current, squadIds, current, selection[0], destination);
        const start = groundOfficers(liveWorldRef.current, squadIds, current).find(officer => officer.id === selection[0]);
        const paths = moved.moved && start ? [[{x:start.x,y:start.y},...moved.route]] : null;
        return paths && !crossesContact(paths) ? {ok:true,paths} : none;
      }
      const formation = moveGroundFormation(liveWorldRef.current, squadIds, current, selection, destination);
      if (!formation.moved) return none;
      const paths = groundAppendedWalks(liveWorldRef.current, squadIds, current, formation.snapshot)
        .map(walk => walk.path);
      return crossesContact(paths) ? none : {ok:true,paths};
    } catch { return none; }
  }, [paused, showSquad, squadKey]);
  // Bulk reachability for the walkable-floor highlight, when the rules allow
  // it in one search: the classic whole-squad order (same BFS as the
  // planner). Other selections fall back to per-cell previews or none.
  const reachableSelected = useCallback((selection: string[]): ReadonlySet<string> | null => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending) return null;
    const current = groundRef.current;
    if (!current || !matchesGroundAnchor(current, stateRef.current, squadIds)) return null;
    if (selection.length !== squadIds.length || current.commands.length !== 0) return null;
    try { return new Set(reachableGroundSquadCells(liveWorldRef.current, stateRef.current)); } catch { return null; }
  }, [paused, showSquad, squadKey]);
  const useGroundStation = useCallback((officerId: string, stationId: 'probe' | 'relief-point' | 'perimeter-uplink' | 'sensor-vault'): string => {
    if (paused || !showSquad || stateRef.current.area !== 'surface' || stateRef.current.pending)
      return 'Interacción no disponible durante esta operación.';
    const current = groundRef.current;
    if (!current || !matchesGroundAnchor(current, stateRef.current, squadIds))
      return 'No hay un equipo táctico validado para interactuar.';
    try {
      const action = realtime.state
        ? realtime.station(officerId,stationId)
        : groundStationUse(liveWorldRef.current, {...startAwayTeam(), squad: squadIds}, current, officerId, stationId);
      if (stationId === 'probe' && action.event.action === 'inspect-probe')
        return onGroundProbe?.(action.pose as ViewState, officerId) ?? 'Investigación no disponible.';
      if (stationId === 'relief-point' && action.event.action === 'assist-evacuees')
        return onGroundMedical?.(action.pose as ViewState, officerId) ?? 'Asistencia médica no disponible.';
      if (stationId === 'perimeter-uplink' && action.event.action === 'secure-perimeter') {
        if (realtime.state) return 'Vuelve a las órdenes por turnos para abrir canal desde la baliza.';
        if (perimeterResolved) return 'El perímetro ya está resuelto.';
        if (combatRef.current) return combatRef.current.resolved
          ? 'Los contactos de este desembarco ya están resueltos.' : 'El encuentro ya está en curso.';
        const name = squad.find(officer => officer.id === officerId)?.name ?? 'El oficial';
        return engageIfContact(current, true)
          ? name + ' abre canal desde la baliza: los contactos responden.'
          : 'No se ha podido abrir el canal desde la baliza.';
      }
      if (stationId==='sensor-vault' && action.event.action==='extract-sensor-core')
        return onGroundArchive?.(action.pose as ViewState, officerId) ?? 'Archivo no disponible.';
      return 'Esta estación no admite la acción solicitada.';
    } catch {
      return stationId === 'probe'
        ? 'Selecciona un oficial junto a la sonda para investigarla.'
        : stationId === 'relief-point'
          ? 'Selecciona un oficial junto al puesto de socorro para atender a los civiles.'
          : stationId==='sensor-vault'?'Selecciona un oficial junto al archivo de sensores.'
          : 'Selecciona un oficial junto a la baliza para establecer contacto.';
    }
  }, [paused, showSquad, onGroundProbe, onGroundMedical, perimeterResolved, onGroundArchive,
    squadKey, realtime.state, realtime.station]);
  // A resolved encounter settles the optional perimeter, however it began.
  useEffect(() => {
    if (combatRecord?.resolved) onEncounterResolved?.(combatRecord);
  }, [combatRecord?.resolved]);

  const requestGroundReturn = useCallback((officerId:string):string=>{
    const anchor=stateRef.current,current=groundRef.current,record=combatRef.current;
    if(paused||!showSquad||wideTrial||anchor.area!=='surface'||anchor.pending||
       !current||!matchesGroundAnchor(current,anchor,squadIds)||record&&!record.resolved)
      return 'Transporte no disponible durante esta operación.';
    try{
      if(record&&combatState(world,record).officers.find(o=>o.id===officerId)?.hp===0)
        return 'Selecciona un oficial operativo para solicitar transporte.';
      const result=realtime.state
        ?realtime.returnOffer(officerId,anchor)
        :groundReturnOffer(liveWorldRef.current,{...startAwayTeam(),squad:squadIds},current,anchor,officerId);
      const next=result.state as ViewState;
      stateRef.current=next;setExploration(next);setEvent(result.event);
      onSpatialEvent?.(next,result.event);
      return 'Transporte solicitado. Confirma el regreso de todo el equipo.';
    }catch{return 'El oficial debe detenerse junto al transportador.';}
  },[paused,showSquad,wideTrial,squadKey,realtime.state,realtime.returnOffer,onSpatialEvent]);

  // The Aegis energy cell powers the transport lock from wherever the team
  // stands, even mid-encounter. It is spent before the return is offered,
  // so F5 or a failed save cannot hand it back; the return then confirms.
  const emergencyReturn = useCallback(():string=>{
    const anchor=stateRef.current;
    if(paused||!showSquad||wideTrial||anchor.area!=='surface'||anchor.pending||!onSpendEmergencyCell)
      return 'Evacuación de emergencia no disponible.';
    let offer:{state:unknown;event:ExplorationEvent};
    try{offer=emergencyReturnOffer(liveWorldRef.current,anchor) as typeof offer;}
    catch{return 'Evacuación de emergencia no disponible.';}
    if(!onSpendEmergencyCell())return 'No se ha podido usar la célula energética.';
    const next=offer.state as ViewState;
    stateRef.current=next;setExploration(next);setEvent(offer.event);
    onSpatialEvent?.(next,offer.event);
    dispatch('confirm');
    return 'Evacuación de emergencia en curso.';
  },[paused,showSquad,wideTrial,onSpendEmergencyCell,onSpatialEvent,dispatch]);

  const requestTransport = useCallback((site?: LandingSite) => {
    setLandingChoice(site ?? null);
    const result = requestCaptainTransport(liveWorldRef.current, stateRef.current);
    stateRef.current = result.state; setExploration(result.state); setEvent(result.event);
    onSpatialEvent?.(result.state, result.event);
  }, [onSpatialEvent]);
  const recallOuterArray = useCallback(() => {
    const state = recallToBridge(liveWorldRef.current, stateRef.current) as ViewState;
    const entered: ExplorationEvent = { type: 'area-entered', area: 'bridge' };
    setShowSquad(false);
    stateRef.current = state; setExploration(state); setEvent(entered);
    onSpatialEvent?.(state, entered);
  }, [onSpatialEvent]);
  useEffect(() => {
    if (!transportRequestRef) return;
    transportRequestRef.current = seated ? requestTransport : null;
    return () => { transportRequestRef.current = null; };
  }, [seated, requestTransport, transportRequestRef]);
  useEffect(() => {
    if (canvas.current && (exploration.area !== 'bridge' || bridgeFallback))
      drawScene(canvas.current, exploration, alert, event?.type === 'station' ? (event.stationId ?? null) : null);
  }, [exploration, alert, showMap, showSquad, event, bridgeFallback]);
  useEffect(() => {
    const onKey = (key: KeyboardEvent) => {
      if (paused || (seated && !exploration.pending)) return;
      if (showMap || showSquad || key.repeat || key.defaultPrevented || key.altKey || key.ctrlKey || key.metaKey) return;
      if (key.target instanceof HTMLElement &&
          (key.target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(key.target.tagName))) return;
      const lookup: Record<string, Command> = {
        ArrowUp: 'forward', ArrowDown: 'backward', ArrowLeft: 'turn-left', ArrowRight: 'turn-right',
        w: 'forward', s: 'backward', a: 'turn-left', d: 'turn-right', e: 'use',
      };
      let command = lookup[key.key.length === 1 ? key.key.toLowerCase() : key.key];
      if (exploration.pending) {
        if (key.key === 'Escape') command = 'decline';
        else if (key.key === 'Enter') command = 'confirm';
        else return;
      }
      if (!command) return;
      key.preventDefault();
      dispatch(command);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, exploration.pending, showMap, showSquad, paused, seated]);
  // Keep the replayed encounter for its fallen contacts after resolution.
  // The live combat view still closes exactly as before.
  const replayedCombat = useMemo(() => {
    if (!combatRecord) return null;
    try { return combatState(world, combatRecord); } catch { return null; }
  }, [combatRecord]);
  const combat = combatRecord?.resolved ? null : replayedCombat;
  const fallenContacts = replayedCombat?.hostiles.filter(hostile=>hostile.hp===0)??[];
  const commitCombat = (journal: CombatCommand[]): boolean => {
    const current = combatRef.current;
    if (!current || current.resolved) return false;
    const record: CombatRecord = {...current, journal};
    try { combatState(world, record); } catch { return false; }
    saveGroundCombat(record, localStorageOrNull());
    combatRef.current = record;
    setCombatRecord(record);
    return true;
  };
  const combatMoveOrder = useCallback((destination: {x:number;y:number}, selection: string[]) => {
    const record = combatRef.current;
    if (paused || !record || record.resolved || selection.length !== 1) return false;
    const state = combatState(world, record);
    const preview = combatMovePreview(world, state, selection[0], destination);
    const from = state.officers.find(officer => officer.id === selection[0]);
    if (!preview.ok || !from) return false;
    if (!commitCombat([...record.journal, {type: 'move', officer: selection[0], x: destination.x, y: destination.y}]))
      return false;
    return {moved: true, walks: [{officerId: selection[0], path: [{x: from.x, y: from.y}, ...(preview.path ?? [])]}]};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);
  const combatPreview = useCallback((destination: {x:number;y:number}, selection: string[]) => {
    const record = combatRef.current;
    if (!record || record.resolved || selection.length !== 1) return {ok: false, paths: []};
    const state = combatState(world, record);
    const preview = combatMovePreview(world, state, selection[0], destination);
    const from = state.officers.find(officer => officer.id === selection[0]);
    return preview.ok && from ? {ok: true, paths: [[{x: from.x, y: from.y}, ...(preview.path ?? [])]]} : {ok: false, paths: []};
  }, []);
  const combatReach = useCallback((selection: string[]) => {
    const record = combatRef.current;
    if (!record || record.resolved || selection.length !== 1) return new Set<string>();
    return new Set<string>(combatReachable(world, combatState(world, record), selection[0]));
  }, []);
  const combatView: GroundCombatView | null = combat && combatRecord ? {
    phase: combat.phase, round: combat.round, officers: combat.officers, maxHp: COMBAT_RULES.officerHp,
    sight: combatSight(combatRecord, combat),
    log: combat.log.map(event => describeCombatEvent(event, combat.hostiles)).filter(Boolean),
    events: combat.log,
    shot: (officerId, hostileId) => combatShotPreview(world, combat, officerId, hostileId),
    carbine: groundCarbineCarrier(combat),
    parley: officerId => combatParleyPreview(world, combat, officerId),
    treatTarget: officerId => {
      const order = [...combat.officers].sort((a, b) => a.hp - b.hp || (a.id < b.id ? -1 : 1));
      for (const target of order) {
        try { combatTreat(world, combat, officerId, target.id); return target.id; } catch { /* next */ }
      }
      return null;
    },
    loot: (officerId, hostileId) => groundLootPreview(world, combat, officerId, hostileId),
    recovered: officerId => groundRecoveredEquipment(combat, officerId),
    command: (command: GroundCombatCommand) => {
      const current=combatRef.current;
      return !!current&&commitCombat([...current.journal, command as CombatCommand]);
    },
    retry: () => { if (combat.phase === 'defeat') commitCombat([]); },
    finish: () => {
      if (combat.phase !== 'victory' && combat.phase !== 'truce') return;
      if(combatRef.current!==combatRecord||combatRef.current.resolved)return;
      const resolved: CombatRecord = {...combatRecord, resolved: combat.phase};
      const live = explorationWorld(world, resolved);
      // The squad stays exactly where the fight left it: the encounter's
      // moves join the ground journal, replayed in the now-clear area.
      let snapshot = groundRef.current;
      try {
        for (const command of combatRecord.journal) {
          if (command.type !== 'move' || !snapshot) continue;
          const moved = moveGroundOfficer(live, squadIds, snapshot, command.officer, {x: command.x, y: command.y});
          if (moved.moved) snapshot = moved.snapshot;
        }
      } catch { snapshot = groundRef.current; }
      saveGroundCombat(resolved, localStorageOrNull());
      combatRef.current = resolved;
      liveWorldRef.current = live;
      setCombatRecord(resolved);
      if (snapshot) {
        groundRef.current = snapshot;
        setGroundSnapshot(snapshot);
        persistGroundSnapshot(live, squadIds, snapshot, localStorageOrNull());
      }
    },
  } : null;
  // Victory is a presentation transition, not another player decision.
  // Wait for the accepted final shot's shared timeline (plus a short
  // readability margin), then commit the same canonical finish exactly once.
  // This also resolves an interrupted terminal journal after F5, and works
  // when the player has switched away from the elevated board.
  const finishCombatRef=useRef(combatView?.finish);
  finishCombatRef.current=combatView?.finish;
  const settling=combat?.phase==='victory'||combat?.phase==='truce';
  useEffect(()=>{
    if(!settling||paused||!combatRecord||combatRecord.resolved||exploration.area!=='surface')return;
    const timer=window.setTimeout(()=>finishCombatRef.current?.(),SHOT_DURATION_MS+250);
    return ()=>window.clearTimeout(timer);
  },[settling,paused,combatRecord,exploration.area]);
  // Only the canonical classic route journal proves current integer cells.
  // Continuous beta mode may display recovered gear but cannot pick up from
  // a stale classic position. Both modes use the same encounter record.
  // One validated batch and one durable write. A rejected item or storage
  // error leaves every item in the source; never spend combat AP here.
  const takeResolvedItems=(officerId:string,hostileId:string,items:readonly string[])=>{
    const record=combatRef.current,snapshot=groundRef.current;
    if(paused||realtime.state||!showSquad||wideTrial||stateRef.current.area!=='surface'||
      stateRef.current.pending||!record?.resolved||!snapshot||!items.length||
      !matchesGroundAnchor(snapshot,stateRef.current,squadIds))return false;
    try{
      let next=record;
      for(const item of items)next=appendResolvedSalvage(world,next,snapshot,officerId,hostileId,item) as CombatRecord;
      if(!saveGroundCombat(next,localStorageOrNull()))return false;
      combatRef.current=next;setCombatRecord(next);return true;
    }catch{return false;}
  };
  const salvageView: GroundSalvageView|null = combatRecord?.resolved&&replayedCombat&&groundSnapshot ? {
    officers:replayedCombat.officers,
    loot:(officerId,hostileId)=>{
      if(realtime.state)return {ok:false,reason:'realtime-unavailable',items:[]};
      try{return resolvedLootPreview(world,combatRecord,groundSnapshot,officerId,hostileId);}
      catch{return {ok:false,reason:'invalid-position',items:[]};}
    },
    recovered:officerId=>groundRecoveredEquipment(replayedCombat,officerId),
    take:(officerId,hostileId,item)=>takeResolvedItems(officerId,hostileId,[item]),
    takeAll:takeResolvedItems,
  }:null;
  // Terms of a ceasefire: its negotiator may demand one device from a
  // surviving contact, once. Nothing is searched; nothing depends on position.
  const truceTerms: GroundTruceTermsView|null = (()=>{
    if(combatRecord?.resolved!=='truce'||!replayedCombat)return null;
    const negotiator=replayedCombat.log.find(event=>event.type==='truce')?.officer;
    if(!negotiator)return null;
    for(const hostile of replayedCombat.hostiles){
      let preview:{ok:boolean;items:readonly GroundLootItem[]};
      try{preview=truceTermsPreview(world,combatRecord,negotiator,hostile.id);}catch{continue;}
      if(!preview.ok||!preview.items.length)continue;
      return {negotiator,hostile:{id:hostile.id,label:hostile.label},items:preview.items,
        demand:(instanceId:string)=>{
          const record=combatRef.current;
          if(paused||stateRef.current.area!=='surface'||stateRef.current.pending||record?.resolved!=='truce')return false;
          try{
            const next=appendTruceTerms(world,record,negotiator,hostile.id,instanceId) as CombatRecord;
            if(!saveGroundCombat(next,localStorageOrNull()))return false;
            combatRef.current=next;setCombatRecord(next);return true;
          }catch{return false;}
        }};
    }
    return null;
  })();
  // Detected caches on this landing, with the same proven-position rules as
  // the journal. Taking is a classic-mode order, outside any encounter.
  const cacheViews: GroundCacheView[] = (()=>{
    try{
      const found=replayGroundCache(world,cacheJournal) as {detected:readonly {cache:string;officer:string}[];
        taken:readonly (GroundLootItem&{source:string;recoveredBy:string})[]};
      return found.detected.flatMap(({cache:id,officer})=>{
        const cache=(groundCaches(world) as {id:string;label:string;x:number;y:number}[]).find(item=>item.id===id);
        if(!cache)return [];
        return [{id,label:cache.label,x:cache.x,y:cache.y,detectedBy:officer,
          recovered:(officerId:string)=>found.taken.filter(item=>item.source===id&&item.recoveredBy===officerId),
          preview:(officerId:string)=>{
            const snapshot=groundRef.current;
            if(realtime.state||combat||!snapshot)return {ok:false,reason:'unavailable',items:[]};
            try{return groundCacheTakePreview(world,cacheRef.current,snapshot,officerId,id);}
            catch{return {ok:false,reason:'invalid-position',items:[]};}
          },
          take:(officerId:string,items:readonly string[])=>{
            const snapshot=groundRef.current;
            if(paused||realtime.state||combat||!snapshot||!items.length||stateRef.current.area!=='surface'||
              stateRef.current.pending||!matchesGroundAnchor(snapshot,stateRef.current,squadIds))return false;
            try{
              const next=items.reduce((journal,item)=>
                takeFromGroundCache(world,journal,snapshot,officerId,id,item) as CacheJournal,cacheRef.current);
              if(!saveGroundCache(next,localStorageOrNull()))return false;
              cacheRef.current=next;setCacheJournal(next);return true;
            }catch{return false;}
          }}];
      });
    }catch{return [];}
  })();
  const surfaceHostiles = (combat ? combat.hostiles
    : (posedWorld.scenes.surface as {hostiles?: SurfaceHostile[]}).hostiles ?? []) as SurfaceHostile[];
  // Where each patrolling contact steps next, so the team can time a crossing.
  const patrolNext = combat ? [] : ((liveWorld.scenes.surface as {hostiles?: SurfaceHostile[]}).hostiles ?? [])
    .flatMap(hostile => {
      try {
        const next = groundPatrolNext(hostile, patrolBeat, patrolAlerts, liveWorld.scenes.surface) as {x:number;y:number;heading:string} | null;
        return next ? [{id: hostile.id, ...next}] : [];
      } catch { return []; }
    });
  return (
    <section id="exploration" className={`firstperson firstperson-${exploration.area}${exploration.area === 'surface' && showSquad ? ' firstperson-is-squad' : ''}${exploration.area === 'surface' && showSquad && wideTrial ? ' firstperson-is-wide' : ''}`} aria-label="Exploración del puente y del equipo de desembarco">
      <div className="firstperson-top">
        <span className="firstperson-name" data-testid="explore-area">{wideTrial ? 'K-47 · Array exterior' : area.title}</span>
        {/* The way back out of an earlier view stays even after hiding them. */}
        {exploration.area === 'surface' && !showMap && !wideTrial && (prototypeViews || !showSquad) && <button type="button" className="firstperson-map-toggle" data-testid="ground-squad-toggle"
          disabled={paused || !!exploration.pending} onClick={() => setShowSquad(value => !value)}>
          {showSquad ? 'Exploración clásica' : 'Volver al equipo'}
        </button>}
        {!wideTrial && (prototypeViews || showMap) && <button type="button" className="firstperson-map-toggle" data-testid="explore-map-toggle" onClick={() => { setShowSquad(false); setShowMap(m => !m); }}>
          {showMap ? 'Volver al puente' : 'Mapa táctico'}
        </button>}
      </div>
      {showMap ? <BridgeScene alert={alert} terminal={terminal} /> : (
        <>
          <div className="firstperson-render-stage">
          {exploration.area === 'surface' && showSquad && wideTrial
            ? <GroundWideTrial key={squadKey} squad={squad} paused={paused || !!exploration.pending} onExtract={recallOuterArray}/>
            : exploration.area === 'surface' && showSquad && groundSnapshot
            ? <GroundSquadSelection squad={squad} position={exploration} missionTargetId={missionTargetId}
                officers={combat ? groundOfficers(liveWorldRef.current, squadIds, groundSnapshot).map(officer => {
                  const engaged = combat.officers.find(item => item.id === officer.id);
                  return engaged ? {...officer, x: engaged.x, y: engaged.y} : officer;
                }) : realtime.state ? realtime.state.motion.officers.map(officer=>({
                  ...officer,heading:'N',
                })) : groundOfficers(liveWorldRef.current, squadIds, groundSnapshot)}
                snapshot={groundSnapshot}
                onMove={combat?combatMoveOrder:realtime.state?realtime.order:moveSelected}
                previewMove={combat?combatPreview:realtime.state?realtime.preview:previewSelected}
                reachableMove={combat?combatReach:realtime.state?undefined:reachableSelected}
                hostiles={surfaceHostiles} patrolNext={patrolNext} fallenContacts={fallenContacts} combat={combatView} salvage={salvageView} mapWorld={liveWorld}
                realtime={!combat&&!!realtime.state} realtimeFog={combat?null:realtime.vision}
                realtimeMovingIds={realtime.state?.motion.officers
                  .filter(officer=>officer.route.length>0).map(officer=>officer.id)??[]}
                onRealtimeStop={realtime.stop}
                onWait={waitBeat}
                stance={combat || realtime.state || !patrolNext.length ? undefined : stance}
                onStance={changeStance}
                onRealtimeToggle={combat?undefined:()=>realtime.state?realtime.disable():realtime.enable()}
                onInspectProbe={id => useGroundStation(id, 'probe')}
                onAssistCivilians={id => useGroundStation(id, 'relief-point')}
                onPerimeterContact={id => useGroundStation(id, 'perimeter-uplink')}
                onRecoverArchive={id=>useGroundStation(id,'sensor-vault')}
                truceTerms={truceTerms} caches={cacheViews}
                onEmergencyReturn={onSpendEmergencyCell&&!wideTrial?emergencyReturn:undefined}
                fieldGear={fieldGear}
                onReturnTransport={requestGroundReturn}
                allowWholeMove={!combat && groundSnapshot.commands.length === 0}
                disabled={paused || !!exploration.pending} />
            : exploration.area === 'bridge' && !bridgeFallback
            ? <BridgeInteriorView pose={{ ...bridgePose, seated }} alert={alert} roster={bridgeCrew}
                focusedStation={seated ? (previewStation ?? focusedStation) : null} onUnavailable={useCompatibleBridge} />
            : <canvas key={exploration.area} ref={canvas} className="firstperson-canvas" data-testid="compatible-firstperson-canvas" width={WIDTH} height={HEIGHT} role="img"
                aria-label={`Perspectiva en primera persona: ${area.title}, posición ${exploration.x} ${exploration.y}, rumbo ${exploration.heading}`} />}
          {exploration.area === 'bridge' && !bridgeFallback && <div className="bridge-lens" aria-hidden="true">
            <span className="bridge-lens-deck">MERIDIAN <b>PUENTE · 01</b></span>
            <span className="bridge-reticle">+</span>
            <span className="bridge-lens-mode">{seated ? 'PUESTO DEL CAPITÁN' : 'EXPLORACIÓN EN PRIMERA PERSONA'}</span>
          </div>}
          </div>
          <div className="firstperson-hud">
            <span data-testid="explore-heading">{seated ? 'CAPITÁN · MANDO DE LA NAVE' : `RUMBO ${exploration.heading} · ${exploration.x}:${exploration.y}`} </span>
            <span data-testid="explore-target">{seated ? `Mando: ${bridgeCrew.captain.name} · selecciona una estación` : facing ? `OBJETIVO: ${facing.label}` : 'Observando la estancia'}</span>
          </div>
          {waypoint && !showSquad && <div className="firstperson-waypoint" data-testid="mission-waypoint"
            data-action={waypoint.action} role="status" aria-live="polite">
            <span className="firstperson-waypoint-label">RUTA DE MISIÓN · {waypoint.label}</span>
            <strong data-testid="mission-waypoint-command">{WAYPOINT_ORDERS[waypoint.action]}</strong>
            <span className="firstperson-waypoint-steps">{waypoint.steps === 0 ? 'Objetivo al alcance' : `${waypoint.steps} ${waypoint.steps === 1 ? 'casilla' : 'casillas'} por recorrer`}</span>
          </div>}
          {showSquad ? null : seated ? <div className="captain-controls" aria-label="Puesto del capitán" data-testid="captain-controls">
            {liveWorldRef.current.scenes.bridge.objects.filter(item => item.type === 'station').map(item =>
              <button key={item.id} type="button" disabled={paused || !!exploration.pending}
                aria-label={item.id === 'comms' ? 'Comunicaciones' : undefined} data-testid={`captain-${item.id}`}
                onPointerEnter={() => setPreviewStation(item.id)}
                onPointerLeave={() => setPreviewStation(null)}
                onFocus={() => setPreviewStation(item.id)}
                onBlur={() => setPreviewStation(null)}
                onClick={() => { setPreviewStation(null); onCaptainStation?.(item.id); }}>
                <StationIcon station={item.id} />
                <span className="captain-station-copy"><strong>{item.id === 'comms' ? <><span className="captain-label-full">Comunicaciones</span><span className="captain-label-short">Comunic.</span></> : stationLabels[item.id] ?? item.label}</strong>
                  <small>{bridgeCrew[item.id as keyof BridgeCrewRoster]?.name}</small></span></button>)}
            <button type="button" disabled={paused || !!exploration.pending} data-testid="captain-transport"
              onClick={() => requestTransport()}><StationIcon station="transport" /><span className="captain-station-copy"><strong>Desembarcar</strong><small>Equipo de superficie</small></span><span className="captain-station-arrow" aria-hidden="true">›</span></button>
          </div> : <div className="firstperson-controls" aria-label="Control de exploración">
            <button type="button" disabled={!!exploration.pending || paused} data-testid="explore-left" onClick={() => dispatch('turn-left')}>↶ Girar</button>
            <button type="button" disabled={!!exploration.pending || paused} data-testid="explore-forward" onClick={() => dispatch('forward')}>↑ Avanzar</button>
            <button type="button" disabled={!!exploration.pending || paused} data-testid="explore-backward" onClick={() => dispatch('backward')}>↓ Retroceder</button>
            <button type="button" disabled={!!exploration.pending || paused} data-testid="explore-right" onClick={() => dispatch('turn-right')}>Girar ↷</button>
            <button type="button" disabled={!!exploration.pending || paused} data-testid="explore-use" className="firstperson-interact" onClick={() => dispatch('use')}>E · Usar</button>
          </div>}
          {exploration.area === 'surface' && <div className="away-party" data-testid="away-party">
            <span className="away-party-label">EQUIPO DESPLEGADO</span>
            <div className="away-party-members">
              {squad.map(officer => <span key={officer.id} className="away-party-member">
                <span className="away-party-portrait" aria-hidden="true">{officer.name.split(' ').map(part => part[0]).join('')}</span>
                {officer.name}
              </span>)}
            </div>
          </div>}
          <p className="firstperson-feedback" data-testid="explore-feedback" aria-live="polite">
            {showSquad ? 'Selecciona oficiales y elige un destino u objetivo en el mapa para dar la orden.' : seated ? 'Tu tripulación espera órdenes. Ciencia y diplomacia pueden resolver el conflicto sin combatir.' : event?.type === 'station' ? event.action === 'inspect-probe' ? 'Sonda investigada. Consulta el informe del equipo.' :
              event.action === 'assist-evacuees' ? 'Puesto de socorro: consulta el resultado del equipo médico en el diario.' :
              event.action === 'extract-sensor-core' ? 'Archivo de sensores: consulta el resultado de la extracción en el canal reservado.' :
               event.action === 'secure-perimeter' ? perimeterResolved
                 ? 'El perímetro ya está resuelto. Continúa la misión en superficie.'
                 : 'Baliza: abre el canal desde la vista del equipo para alertar a los contactos.' :
                `${event.label}: consola seleccionada. Consulta las órdenes de esta estación.` :
              event?.type === 'blocked' ? 'Paso bloqueado.' :
              event?.type === 'nothing-to-use' ? 'No hay nada a tu alcance.' :
              event?.type === 'transition-declined' ? 'Permaneces en la misma casilla. Puedes volver a usar el acceso.' :
              event?.type === 'area-entered' ? 'Transporte completado. Equipo listo para continuar la misión.' :
              'Flechas o WASD · E para interactuar · mueve la mirada antes de usar una estación.'}
          </p>
          {exploration.pending && (
            <div className="firstperson-dialog-backdrop">
              <div role="dialog" aria-modal="true" aria-labelledby="transport-title" className="firstperson-dialog">
                <h3 id="transport-title">{exploration.pending.to === 'surface' ? 'Confirmar desembarco' : 'Confirmar regreso al puente'}</h3>
                {exploration.pending.to === 'surface'
                  ? <p>El equipo de {squad.map(officer => officer.name).join(', ')} se desplegará en la superficie.</p>
                  : <p>El equipo regresará al puente de la Meridian.</p>}
                {exploration.pending.to === 'surface' && outerArrayPending && <div className="transport-sites" role="radiogroup" aria-label="Destino del desembarco">
                  {([['outer', 'Array exterior', 'Misión 002 · relé y laboratorio'], ['k47', 'Puesto científico', 'Zona del rescate']] as const).map(([site, name, detail]) =>
                    <label key={site} data-testid={`transport-site-${site}`}>
                      <input type="radio" name="landing-site" checked={landingSite === site} onChange={() => setLandingChoice(site)} />
                      <span><strong>{name}</strong><small>{detail}</small></span>
                    </label>)}
                </div>}
                {exploration.pending.to === 'surface' && landingSite === 'k47' && medicalReadiness && medicalReadiness.skill < medicalReadiness.required &&
                  <p className="transport-medical-warning" data-testid="transport-medical-warning">Medicina insuficiente para el rescate: {medicalReadiness.name} tiene {medicalReadiness.skill}/5 y se necesita {medicalReadiness.required}/5. Puedes partir igualmente.</p>}
                {exploration.pending.to === 'surface' && landingSite === 'k47' && fieldGear.length > 0 &&
                  <div className="transport-gear" data-testid="transport-gear"><strong>Equipo identificado a bordo</strong>
                    <ul>{fieldGear.map(id => <li key={id}>{FIELD_GEAR_EFFECTS[id]}</li>)}</ul></div>}
                {extractionNotice&&<p role="alert" data-testid="transport-salvage-warning">{extractionNotice}</p>}
                <div className="firstperson-dialog-actions">
                  <button type="button" autoFocus data-testid="transport-decline" onClick={() => dispatch('decline')}>Cancelar</button>
                  <button type="button" data-testid="transport-confirm" onClick={() => dispatch('confirm')}>{exploration.pending.to === 'surface' ? 'Desembarcar equipo' : 'Volver al puente'}</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
