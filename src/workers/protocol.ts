import type { BuildingDefId } from '../content/buildings';
import type { PolicyId } from '../content/policies';
import type {
  BuildingInstance,
  CitySimState,
  CommandResult,
  HudSnapshot,
  SimSpeed,
} from '../simulation/types';

export interface WorldGeometrySnapshot {
  version: number;
  roads: number[];
  connectedRoads: number[];
  buildings: BuildingInstance[];
}

export type WorkerInboundMessage =
  | { type: 'INIT'; cityName: string; seed?: number }
  | { type: 'LOAD_STATE'; state: CitySimState }
  | { type: 'SET_SPEED'; speed: SimSpeed }
  | { type: 'SET_CITY_NAME'; name: string }
  | { type: 'SET_POLICY'; requestId: number; policyId: PolicyId; enabled: boolean }
  | { type: 'SELECT'; buildingId: number | null; residentId: number | null }
  | { type: 'PLACE_BUILDING'; requestId: number; defId: BuildingDefId; gx: number; gz: number; rotation: number }
  | { type: 'PLACE_ROAD_LINE'; requestId: number; x0: number; z0: number; x1: number; z1: number }
  | { type: 'DEMOLISH'; requestId: number; gx: number; gz: number }
  | { type: 'UNDO'; requestId: number }
  | { type: 'REQUEST_SAVE'; slotId: string }
  | { type: 'ADVANCE_HOURS_DEBUG'; hours: number };

export type WorkerOutboundMessage =
  | { type: 'HUD_SNAPSHOT'; hud: HudSnapshot }
  | { type: 'WORLD_GEOMETRY'; geometry: WorldGeometrySnapshot }
  | { type: 'RENDER_SYNC'; reset: boolean; residents: Float32Array; hour: number; day: number }
  | { type: 'COMMAND_RESULT'; requestId: number; result: CommandResult }
  | { type: 'SAVE_READY'; slotId: string; state: CitySimState };
