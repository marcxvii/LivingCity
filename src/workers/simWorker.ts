import { ECONOMY_CONFIG } from '../content/buildings';
import { CitySimulation } from '../simulation/cityEngine';
import { getEffectiveVisualSeason } from '../simulation/seasonsAndCivic';
import { HomeVisit, type HomeCommand } from '../simulation/homeVisit';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './protocol';

let visit = new HomeVisit();
let visiting = false;
function syncHome(dt: number, command?: HomeCommand) {
  const view = visit.update(sim.getState(), dt, command);
  visiting = !!view;
  post({ type: 'HOME_VIEW', view });
}

let sim = CitySimulation.createNew();
let selectedBuildingId: number | null = null;
let selectedResidentId: number | null = null;
let compareIdA: number | null = null;
let compareIdB: number | null = null;
let lastGeoVersion = -1;
let lastTickMs = performance.now();
let hudAccumMs = 0;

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
      landscape: st.landscape,
      version: v,
      roads: [...st.roads],
      connectedRoads: [...st.connectedRoads],
      roadSources: sim.getRoadSourcesSnapshot(),
      lockedRoads: sim.getLockedRoadsSnapshot(),
      roadStyles: sim.getRoadStylesSnapshot(),
      buildings: structuredClone(st.buildings),
    },
  });
}

function sendHud() {
  post({
    type: 'HUD_SNAPSHOT',
    hud: sim.buildHudSnapshot(selectedBuildingId, selectedResidentId, compareIdA, compareIdB),
  });
}

function sendRenderSync(reset = false) {
  if (visiting && !sim.getState().speed) syncHome(0);
  const buf = sim.buildResidentSyncBuffer();
  const st = sim.getState();
  post(
    {
      type: 'RENDER_SYNC',
      residents: buf,
      hour: sim.currentHour,
      reset,
      day: st.day,
      visualSeason: getEffectiveVisualSeason(st),
    },
    [buf.buffer],
  );
}

let cafeToken = 0;
function syncCafe(error = '') {
  post({ type: 'CAFE_VIEW', token: ++cafeToken, seat: sim.cafeSeat, error });
}

self.onmessage = (ev: MessageEvent<WorkerInboundMessage>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'CAFE':
      if (msg.command && msg.command.token !== cafeToken) break;
      syncCafe(sim.orderCoffee(msg.command));
      sendHud();
      break;
    case 'HOME_ACTION':
      syncHome(0, msg.command);
      break;
    case 'INIT':
      sim = CitySimulation.createNew(msg.cityName, msg.seed, msg.gameMode ?? 'life_economy', msg.landscape);
      syncCafe();
      selectedBuildingId = null;
      selectedResidentId = null;
      compareIdA = null;
      compareIdB = null;
      lastTickMs = performance.now();
      visit = new HomeVisit();
      if (visiting) syncHome(0);
      lastGeoVersion = -1;
      sendGeometryIfChanged(true);
      sendHud();
      sendRenderSync(true);
      break;
    case 'SET_GAME_MODE': {
      const result = sim.setGameMode(msg.gameMode);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'LOAD_STATE':
      sim = CitySimulation.fromState(msg.state);
      syncCafe();
      selectedBuildingId = null;
      selectedResidentId = null;
      lastTickMs = performance.now();
      visit = new HomeVisit();
      if (visiting) syncHome(0);
      lastGeoVersion = -1;
      sendGeometryIfChanged(true);
      sendHud();
      sendRenderSync(true);
      break;
    case 'SET_SPEED':
      lastTickMs = performance.now();
      sim.setSpeed(msg.speed);
      sendRenderSync(msg.speed === 0);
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
    case 'SET_COMPARE_IDS':
      compareIdA = msg.idA;
      compareIdB = msg.idB;
      sendHud();
      break;
    case 'PLACE_BUILDING': {
      const result = sim.placeBuilding(msg.defId, msg.gx, msg.gz, msg.rotation, {
        autoRoad: msg.autoRoad,
        yawDeg: msg.yawDeg,
        customDesign: msg.customDesign,
        commercialDesign: msg.commercialDesign,
        sourceBlueprintId: msg.sourceBlueprintId,
        sourceBlueprintName: msg.sourceBlueprintName,
        sourceCommercialBlueprintId: msg.sourceCommercialBlueprintId,
        sourceCommercialBlueprintName: msg.sourceCommercialBlueprintName,
      });
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'MOVE_BUILDING': {
      const result = sim.moveBuilding(msg.buildingId, msg.gx, msg.gz, msg.rotation, msg.autoRoad ?? true, msg.yawDeg);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'UPDATE_HOUSE_DESIGN': {
      const result = sim.updateHouseDesign(msg.buildingId, msg.design, msg.yawDeg);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'UPDATE_COMMERCIAL_DESIGN': {
      const result = sim.updateCommercialDesign(msg.buildingId, msg.design);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_ENTREPRENEURSHIP_ENABLED': {
      const result = sim.setEntrepreneurshipEnabled(msg.enabled);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_BUILDING_ENTREPRENEUR_TOGGLE': {
      const result = sim.setBuildingEntrepreneurToggle(msg.buildingId, msg.allowed);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'RECRUIT_ENTREPRENEUR': {
      const result = sim.recruitEntrepreneurForShop(msg.buildingId);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'PLAYER_INJECT_SHOP_CAPITAL': {
      const result = sim.playerInjectShopCapital(msg.buildingId, msg.amount);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'TOGGLE_PIN_FAMILY': {
      const result = sim.togglePinFamily(msg.familyId);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'TOGGLE_PIN_RESIDENT': {
      const result = sim.togglePinResident(msg.residentId);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_BUILDING_DECOR_LOCK': {
      const result = sim.setBuildingDecorLock(msg.buildingId, msg.locked);
      sendGeometryIfChanged();
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_BUILDING_PRESERVED': {
      const result = sim.setBuildingPreserved(msg.buildingId, msg.preserved);
      sendGeometryIfChanged();
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'TOGGLE_SPECIALTY': {
      const result = sim.toggleSpecialty(msg.specialtyId, msg.enabled);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'LAUNCH_FESTIVAL': {
      const result = sim.launchFestival(msg.kind);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_SEASON_LOCK': {
      const result = sim.setSeasonLock(msg.season);
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'ACQUIRE_PROPERTY': {
      const result = sim.acquirePropertyForPlayer(msg.buildingId);
      sendGeometryIfChanged();
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'DECIDE_STAY':
    case 'SET_BOOKINGS_PAUSED': {
      const result = msg.type === 'DECIDE_STAY'
        ? sim.decideStay(msg.travelerId, msg.accept)
        : sim.setBookingsPaused(msg.buildingId, msg.paused);
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_PROPERTY_MODE': {
      const result = sim.setPropertyMode(msg.buildingId, msg.mode, {
        askingRentDaily: msg.askingRentDaily,
        askingSalePrice: msg.askingSalePrice,
      });
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'UPDATE_PROPERTY_PRICE': {
      const result = sim.updatePropertyPrice(msg.buildingId, {
        askingRentDaily: msg.askingRentDaily,
        askingSalePrice: msg.askingSalePrice,
      });
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'TOGGLE_ROAD_LOCK': {
      const result = sim.toggleRoadLock(msg.gx, msg.gz);
      sendGeometryIfChanged();
      sendHud();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'PLACE_ROAD_LINE': {
      const result = sim.placeRoadLine(msg.x0, msg.z0, msg.x1, msg.z1, msg.styleSelection);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'PLACE_ROAD_CELLS': {
      const result = sim.placeRoadCells(msg.cells, msg.styleSelection);
      sendGeometryIfChanged();
      sendHud();
      sendRenderSync();
      post({ type: 'COMMAND_RESULT', requestId: msg.requestId, result });
      break;
    }
    case 'SET_ROAD_STYLE': {
      const result = sim.setRoadStyleCells(msg.cells, msg.styleSelection);
      sendGeometryIfChanged();
      sendHud();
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
      sendRenderSync(true);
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
    sim.advanceHours(dtHours);
    sendGeometryIfChanged();
    sendRenderSync();
  }

  if (visiting && speed) syncHome(dtMs / 1000);
  hudAccumMs += dtMs;
  if (hudAccumMs >= 260) {
    hudAccumMs = 0;
    sendHud();
  }
}, 50);
