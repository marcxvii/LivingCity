import type { Landscape } from '../world/mapConfig';
import type { BuildingDefId } from '../content/buildings';
import type { PolicyId } from '../content/policies';
import type {
  BuildingInstance,
  CitySimState,
  CommandResult,
  GameMode,
  HudSnapshot,
  PropertyMode,
  SimSpeed,
} from '../simulation/types';
import type { RoadSource } from '../world/autoRoad';
import type { GridCell, RoadStyleId, RoadStyleSelection } from '../world/roadStyles';
import type { HouseDesign } from '../house/houseTypes';
import type { CommercialDesign } from '../content/commercial';
import type { CitySpecialtyId, FestivalKind, SeasonId } from '../content/seasonsAndCivic';

export interface WorldGeometrySnapshot {
  landscape?: Landscape;
  version: number;
  roads: number[];
  connectedRoads: number[];
  roadSources: Record<number, RoadSource>;
  lockedRoads: number[];
  roadStyles: Record<number, RoadStyleId>;
  buildings: BuildingInstance[];
}

export type WorkerInboundMessage =
  | { type: 'CAFE'; command: import('../simulation/cafe').CafeCommand }
  | { type: 'HOME_ACTION'; command: import('../simulation/homeVisit').HomeCommand }
  | { type: 'INIT'; landscape?: Landscape; cityName: string; seed?: number; gameMode?: GameMode }
  | { type: 'LOAD_STATE'; state: CitySimState }
  | { type: 'SET_SPEED'; speed: SimSpeed }
  | { type: 'SET_GAME_MODE'; requestId: number; gameMode: GameMode }
  | { type: 'SET_CITY_NAME'; name: string }
  | { type: 'SET_POLICY'; requestId: number; policyId: PolicyId; enabled: boolean }
  | { type: 'SELECT'; buildingId: number | null; residentId: number | null }
  | { type: 'SET_COMPARE_IDS'; idA: number | null; idB: number | null }
  | { type: 'PLACE_BUILDING'; requestId: number; defId: BuildingDefId; gx: number; gz: number; rotation: number; yawDeg?: number; autoRoad?: boolean; customDesign?: HouseDesign; commercialDesign?: CommercialDesign; sourceBlueprintId?: string; sourceBlueprintName?: string; sourceCommercialBlueprintId?: string; sourceCommercialBlueprintName?: string }
  | { type: 'MOVE_BUILDING'; requestId: number; buildingId: number; gx: number; gz: number; rotation: number; yawDeg?: number; autoRoad?: boolean }
  | { type: 'UPDATE_HOUSE_DESIGN'; requestId: number; buildingId: number; design: HouseDesign; yawDeg?: number }
  | { type: 'UPDATE_COMMERCIAL_DESIGN'; requestId: number; buildingId: number; design: CommercialDesign }
  | { type: 'SET_ENTREPRENEURSHIP_ENABLED'; requestId: number; enabled: boolean }
  | { type: 'SET_BUILDING_ENTREPRENEUR_TOGGLE'; requestId: number; buildingId: number; allowed: boolean }
  | { type: 'RECRUIT_ENTREPRENEUR'; requestId: number; buildingId: number }
  | { type: 'PLAYER_INJECT_SHOP_CAPITAL'; requestId: number; buildingId: number; amount?: number }
  | { type: 'TOGGLE_PIN_FAMILY'; requestId: number; familyId: number }
  | { type: 'TOGGLE_PIN_RESIDENT'; requestId: number; residentId: number }
  | { type: 'SET_BUILDING_DECOR_LOCK'; requestId: number; buildingId: number; locked: boolean }
  | { type: 'SET_BUILDING_PRESERVED'; requestId: number; buildingId: number; preserved: boolean }
  | { type: 'TOGGLE_SPECIALTY'; requestId: number; specialtyId: CitySpecialtyId; enabled: boolean }
  | { type: 'LAUNCH_FESTIVAL'; requestId: number; kind?: FestivalKind }
  | { type: 'SET_SEASON_LOCK'; requestId: number; season: SeasonId | null }
  | { type: 'ACQUIRE_PROPERTY'; requestId: number; buildingId: number }
  | { type: 'DECIDE_STAY'; requestId: number; travelerId: number; accept: boolean }
  | { type: 'SET_BOOKINGS_PAUSED'; requestId: number; buildingId: number; paused: boolean }
  | { type: 'SET_PROPERTY_MODE'; requestId: number; buildingId: number; mode: PropertyMode; askingRentDaily?: number; askingSalePrice?: number }
  | { type: 'UPDATE_PROPERTY_PRICE'; requestId: number; buildingId: number; askingRentDaily?: number; askingSalePrice?: number }
  | { type: 'TOGGLE_ROAD_LOCK'; requestId: number; gx: number; gz: number }
  | { type: 'PLACE_ROAD_LINE'; requestId: number; x0: number; z0: number; x1: number; z1: number; styleSelection?: RoadStyleSelection }
  | { type: 'PLACE_ROAD_CELLS'; requestId: number; cells: GridCell[]; styleSelection?: RoadStyleSelection }
  | { type: 'SET_ROAD_STYLE'; requestId: number; cells: GridCell[]; styleSelection: RoadStyleSelection }
  | { type: 'DEMOLISH'; requestId: number; gx: number; gz: number }
  | { type: 'UNDO'; requestId: number }
  | { type: 'REQUEST_SAVE'; slotId: string }
  | { type: 'ADVANCE_HOURS_DEBUG'; hours: number };

export type WorkerOutboundMessage =
  | { type: 'CAFE_VIEW'; token: number; seat: import('../simulation/cafe').CafeSeat | null; error: string }
  | { type: 'HOME_VIEW'; view: import('../simulation/homeVisit').HomeView | null }
  | { type: 'HUD_SNAPSHOT'; hud: HudSnapshot }
  | { type: 'WORLD_GEOMETRY'; geometry: WorldGeometrySnapshot }
  | { type: 'RENDER_SYNC'; reset: boolean; residents: Float32Array; hour: number; day: number; visualSeason: SeasonId }
  | { type: 'COMMAND_RESULT'; requestId: number; result: CommandResult }
  | { type: 'SAVE_READY'; slotId: string; state: CitySimState };
