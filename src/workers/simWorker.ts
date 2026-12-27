import { ECONOMY_CONFIG } from '../content/buildings';
import { CitySimulation } from '../simulation/cityEngine';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './protocol';

let sim = CitySimulation.createNew();
let selectedBuildingId: number | null = null;
let selectedResidentId: number | null = null;
let lastGeoVersion = -1;
let lastTickMs = performance.now();
let simAccumHours = 0;
let hudAccumMs = 0;
let renderSyncAccumMs = 0;

function post(msg: WorkerOutboundMessage, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, transfer);
  } else {
    self.postMessage(msg);
  }
}

function sendGeometryIfChanged(force = false) {
  const v = sim.getGeometryVersion();
  if (!force && v === lastGeoVersion) return;
  lastGeoVersion = v;
  const st = sim.getState();
  post({
    type: 'WORLD_GEOMETRY',
    geometry: {
      version: v,
      roads: [...st.roads],
      connectedRoads: [...st.connectedRoads],
      buildings: structuredClone(st.buildings),
    },
  });
}

function sendHud() {
  post({
    type: 'HUD_SNAPSHOT',
    hud: sim.buildHudSnapshot(selectedBuildingId, selectedResidentId),
  });
}

function sendRenderSync() {
  const buf = sim.buildResidentSyncBuffer();
  const st = sim.getState();
  post(
    {
      type: 'RENDER_SYNC',
      residents: buf,
      hour: st.hour,
      day: st.day,
    },
    [buf.buffer],
  );
}

self.onmessage = (ev: MessageEvent<WorkerInboundMessage>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'INIT':
      sim = CitySimulation.createNew(msg.cityName, msg.seed);
      selectedBuildingId = null;
      selectedResidentId = null;
      simAccumHours = 0;
      lastGeoVersion = -1;
      sendGeometryIfChanged(true);
      sendHud();
      sendRenderSync();
      break;
    case 'LOAD_STATE':
      sim = CitySimulation.fromState(msg.state);
      selectedBuildingId = null;
      selectedResidentId = null;
      simAccumHours = 0;
      lastGeoVersion = -1;
      sendGeometryIfChanged(true);
      sendHud();
      sendRenderSync();
      break;
    case 'SET_SPEED':
      sim.setSpeed(msg.speed);
      sendHud();
      break;
    case 'SET_CITY_NAME':
      sim.setCityName(msg.name);
      sendHud();
      break;
    case 'SET_POLICY': {
      const result = sim.setPolicy(msg.policyId, msg.enabled);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SELECT':
      selectedBuildingId = msg.buildingId;
      selectedResidentId = msg.residentId;
      sendHud();
      break;
    case 'PLACE_BUILDING': {
      const result = sim.placeBuilding(msg.defId, msg.gx, msg.gz, msg.rotation);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'PLACE_ROAD_LINE': {
      const result = sim.placeRoadLine(msg.x0, msg.z0, msg.x1, msg.z1);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'DEMOLISH': {
      const result = sim.demolishAtCell(msg.gx, msg.gz);
      if (selectedBuildingId !== null && !sim.getBuildingById(selectedBuildingId)) {
        selectedBuildingId = null;
      }
      if (selectedResidentId !== null && !sim.getResidentById(selectedResidentId)) {
        selectedResidentId = null;
      }
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'UNDO': {
      const result = sim.undo();
      if (selectedBuildingId !== null && !sim.getBuildingById(selectedBuildingId)) {
        selectedBuildingId = null;
      }
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'REQUEST_SAVE':
      post({ type: 'SAVE_READY', slotId: msg.slotId, state: structuredClone(sim.getState()) });
      break;
    case 'ADVANCE_HOURS_DEBUG':
      sim.advanceHours(msg.hours);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      break;
  }
};

// Fixed-timestep simulation loop inside Worker (~20 Hz wake, independent of renderer frame rate!)
setInterval(() => {
  const now = performance.now();
  const dtMs = Math.min(200, Math.max(0, now - lastTickMs));
  lastTickMs = now;

  const speed = sim.getState().speed;
  if (speed > 0) {
    const dtHours = (dtMs / 1000 / ECONOMY_CONFIG.realSecondsPerGameHourAt1x) * speed;
    simAccumHours += dtHours;
    let steps = 0;
    while (simAccumHours >= ECONOMY_CONFIG.simStepHours && steps < 12) {
      sim.step(ECONOMY_CONFIG.simStepHours);
      simAccumHours -= ECONOMY_CONFIG.simStepHours;
      steps++;
    }
    if (steps > 0) sendGeometryIfChanged();
  }

  renderSyncAccumMs += dtMs;
  if (renderSyncAccumMs >= 120) {
    renderSyncAccumMs = 0;
    sendRenderSync();
  }

  hudAccumMs += dtMs;
  if (hudAccumMs >= 260) {
    hudAccumMs = 0;
    sendHud();
  }
}, 50);
