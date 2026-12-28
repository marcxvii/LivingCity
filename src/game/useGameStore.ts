import { create } from 'zustand';
import type { BuildingCategory, BuildingDefId } from '../content/buildings';
import type { CathedralInteractionState } from '../features/cathedral/CathedralInteriorScene';
import type { HouseBlueprint } from '../house/blueprintTypes';
import { applyStylePreset } from '../house/housePresets';
import { mirrorHouseDesign } from '../house/houseTransforms';
import type { HouseDesign } from '../house/houseTypes';
import type { CommercialBlueprint, CommercialCustomizableDefId, CommercialDesign } from '../content/commercial';
import type { LightingMode, ViewMode } from '../renderer/CityRenderer';
import type { GameMode, HudSnapshot } from '../simulation/types';
import type { RoadDrawMode, RoadStyleSelection } from '../world/roadStyles';

export type ActiveTool =
  | { kind: 'select' }
  | {
      kind: 'build';
      defId: BuildingDefId;
      rotation: number;
      yawDeg?: number;
      blueprintId?: string;
      blueprintName?: string;
      blueprintBaseDesign?: HouseDesign;
      blueprintDesign?: HouseDesign;
      blueprintCost?: number;
      mirroredX?: boolean;
      styleVariantId?: string;
      commercialDesign?: CommercialDesign;
      commercialBlueprintId?: string;
      commercialBlueprintName?: string;
    }
  | { kind: 'move'; buildingId: number; rotation: number; yawDeg?: number }
  | { kind: 'lock_road' }
  | { kind: 'demolish' };

export interface ToastItem {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'error';
}

export interface PerfStats {
  backend: 'WebGPU' | 'WebGL2' | 'Init';
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  rendererLabel: string;
  medianFrameMs?: number;
  p99FrameMs?: number;
  maxFrameMs?: number;
  slowFrames50ms?: number;
  sampleCount?: number;
  lastFrameMs?: number;
  usedJsHeapMb?: number;
}

export interface DialogueState {
  speaker: string;
  text: string;
  replies: Array<{ label: string; next?: number }>;
}

export interface WalkHousePrompt {
  confirmCoffee?: boolean;
  action?: string;
  balcony: boolean;
  hearsOutside: boolean;
  buildingId: number;
  label: string;
  inside: boolean;
  occupantCount: number;
  homeCount: number;
}

interface GameUiState {
  started: boolean;
  selectedStartMode: GameMode;
  loading: boolean;
  loadProgress: number;
  loadLabel: string;
  viewMode: ViewMode;
  weather: import('../renderer/Meadow').Weather;
  lightingMode: LightingMode;
  activeCategory: BuildingCategory | 'demolish' | null;
  tool: ActiveTool;
  autoRoadEnabled: boolean;
  roadDrawMode: RoadDrawMode;
  roadStyleSelection: RoadStyleSelection;
  editingHouse: {
    buildingId: number;
    design: HouseDesign;
    yawDeg: number;
  } | null;
  editingCommercial: {
    buildingId: number;
    defId: CommercialCustomizableDefId;
    design: CommercialDesign;
  } | null;
  hud: HudSnapshot | null;
  followResidentId: number | null;
  cathedralState: CathedralInteractionState | null;
  dialogue: DialogueState | null;
  nearCityCathedral: boolean;
  walkHousePrompt: WalkHousePrompt | null;
  showGuide: boolean;
  showMilestones: boolean;
  showDiagnostics: boolean;
  showPolicies: boolean;
  showDirectory: boolean;
  showBlueprints: boolean;
  blueprintLibraryTab: 'house' | 'commercial';
  blueprints: HouseBlueprint[];
  commercialBlueprints: CommercialBlueprint[];
  showPropertyModal: boolean;
  propertyModalTab: 'compare' | 'ledger';
  compareIds: [number | null, number | null];
  showMemoryAlbum: boolean;
  memoryAlbumTab: 'families' | 'twins' | 'chronicle';
  memoryFocusFamilyId: number | null;
  memoryTwinIds: [number | null, number | null];
  showSeasonModal: boolean;
  seasonModalTab: 'seasons' | 'specialties' | 'projects';
  showSettings: boolean;
  showSaves: boolean;
  showPerfHud: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  hasAutoSave: boolean;
  toasts: ToastItem[];
  perf: PerfStats;
  setStarted: (v: boolean) => void;
  setSelectedStartMode: (m: GameMode) => void;
  setLoading: (loading: boolean, label?: string, pct?: number) => void;
  setViewMode: (v: ViewMode) => void;
  setLightingMode: (m: LightingMode) => void;
  setActiveCategory: (cat: BuildingCategory | 'demolish' | null) => void;
  setTool: (tool: ActiveTool) => void;
  setAutoRoadEnabled: (v: boolean) => void;
  setRoadDrawMode: (mode: RoadDrawMode) => void;
  setRoadStyleSelection: (style: RoadStyleSelection) => void;
  setEditingHouse: (h: { buildingId: number; design: HouseDesign; yawDeg: number } | null) => void;
  setEditingCommercial: (c: { buildingId: number; defId: CommercialCustomizableDefId; design: CommercialDesign } | null) => void;
  setBlueprintLibraryTab: (tab: 'house' | 'commercial') => void;
  setCommercialBlueprints: (list: CommercialBlueprint[]) => void;
  rotateBuildTool: (stepDeg?: number) => void;
  mirrorBuildToolX: () => void;
  setBuildStyleVariant: (presetId: string | undefined) => void;
  setHud: (hud: HudSnapshot) => void;
  setFollowResidentId: (id: number | null) => void;
  setCathedralState: (st: CathedralInteractionState | null) => void;
  setDialogue: (d: DialogueState | null) => void;
  setNearCityCathedral: (v: boolean) => void;
  setWalkHousePrompt: (p: WalkHousePrompt | null) => void;
  setShowGuide: (v: boolean) => void;
  setShowMilestones: (v: boolean) => void;
  setShowDiagnostics: (v: boolean) => void;
  setShowPolicies: (v: boolean) => void;
  setShowDirectory: (v: boolean) => void;
  setShowBlueprints: (v: boolean) => void;
  setBlueprints: (list: HouseBlueprint[]) => void;
  setShowPropertyModal: (v: boolean, tab?: 'compare' | 'ledger') => void;
  setPropertyModalTab: (tab: 'compare' | 'ledger') => void;
  setCompareIds: (ids: [number | null, number | null]) => void;
  addCompareBuilding: (id: number) => void;
  setShowMemoryAlbum: (v: boolean, tab?: 'families' | 'twins' | 'chronicle', focusFamilyId?: number | null) => void;
  setMemoryAlbumTab: (tab: 'families' | 'twins' | 'chronicle') => void;
  setShowSeasonModal: (v: boolean, tab?: 'seasons' | 'specialties' | 'projects') => void;
  setSeasonModalTab: (tab: 'seasons' | 'specialties' | 'projects') => void;
  setMemoryTwinIds: (ids: [number | null, number | null]) => void;
  openTwinComparisonFor: (buildingId: number) => void;
  setShowSettings: (v: boolean) => void;
  setShowSaves: (v: boolean) => void;
  setShowPerfHud: (v: boolean) => void;
  setAudioEnabled: (v: boolean) => void;
  setAudioVolume: (v: number) => void;
  setHasAutoSave: (v: boolean) => void;
  pushToast: (text: string, tone?: ToastItem['tone']) => void;
  setPerf: (perf: PerfStats) => void;
}

let toastSeq = 1;

export const useGameStore = create<GameUiState>((set) => ({
  started: false,
  selectedStartMode: 'life_economy',
  loading: true,
  loadProgress: 10,
  loadLabel: '正在准备晴岚湾地图…',
  viewMode: 'city',
  weather: 'auto',
  lightingMode: 'auto',
  activeCategory: null,
  tool: { kind: 'select' },
  autoRoadEnabled: true,
  roadDrawMode: 'line',
  roadStyleSelection: 'auto',
  editingHouse: null,
  editingCommercial: null,
  hud: null,
  followResidentId: null,
  cathedralState: null,
  dialogue: null,
  nearCityCathedral: false,
  walkHousePrompt: null,
  showGuide: true,
  showMilestones: false,
  showDiagnostics: false,
  showPolicies: false,
  showDirectory: false,
  showBlueprints: false,
  blueprintLibraryTab: 'house',
  blueprints: [],
  commercialBlueprints: [],
  showPropertyModal: false,
  propertyModalTab: 'compare',
  compareIds: [null, null],
  showMemoryAlbum: false,
  memoryAlbumTab: 'families',
  memoryFocusFamilyId: null,
  memoryTwinIds: [null, null],
  showSeasonModal: false,
  seasonModalTab: 'seasons',
  showSettings: false,
  showSaves: false,
  showPerfHud: true,
  audioEnabled: true,
  audioVolume: 0.65,
  hasAutoSave: false,
  toasts: [],
  perf: { backend: 'Init', fps: 0, frameMs: 0, drawCalls: 0, triangles: 0, rendererLabel: '初始化中' },
  setStarted: (started) => set({ started }),
  setSelectedStartMode: (selectedStartMode) => set({ selectedStartMode }),
  setLoading: (loading, label, pct) => set((s) => ({ loading, loadLabel: label ?? s.loadLabel, loadProgress: pct ?? s.loadProgress })),
  setViewMode: (viewMode) => set({ viewMode }),
  setLightingMode: (lightingMode) => set({ lightingMode }),
  setActiveCategory: (activeCategory) => set({ activeCategory }),
  setTool: (tool) => set({ tool }),
  setAutoRoadEnabled: (autoRoadEnabled) => set({ autoRoadEnabled }),
  setRoadDrawMode: (roadDrawMode) => set({ roadDrawMode }),
  setRoadStyleSelection: (roadStyleSelection) => set({ roadStyleSelection }),
  setEditingHouse: (editingHouse) => set({ editingHouse }),
  setEditingCommercial: (editingCommercial) => set({ editingCommercial }),
  setBlueprintLibraryTab: (blueprintLibraryTab) => set({ blueprintLibraryTab }),
  setCommercialBlueprints: (commercialBlueprints) => set({ commercialBlueprints }),
  rotateBuildTool: (stepDeg) =>
    set((s) => {
      if (s.tool.kind === 'build') {
        if (stepDeg !== undefined) {
          const baseYaw = s.tool.yawDeg ?? s.tool.rotation * 90;
          const nextYaw = ((baseYaw + stepDeg) % 360 + 360) % 360;
          const nextRot = Math.round(nextYaw / 90) % 4;
          return { tool: { ...s.tool, rotation: nextRot, yawDeg: nextYaw } };
        }
        const nextRot = (s.tool.rotation + 1) % 4;
        return { tool: { ...s.tool, rotation: nextRot, yawDeg: nextRot * 90 } };
      }
      if (s.tool.kind === 'move') {
        if (stepDeg !== undefined) {
          const baseYaw = s.tool.yawDeg ?? s.tool.rotation * 90;
          const nextYaw = ((baseYaw + stepDeg) % 360 + 360) % 360;
          const nextRot = Math.round(nextYaw / 90) % 4;
          return { tool: { ...s.tool, rotation: nextRot, yawDeg: nextYaw } };
        }
        const nextRot = (s.tool.rotation + 1) % 4;
        return { tool: { ...s.tool, rotation: nextRot, yawDeg: nextRot * 90 } };
      }
      return s;
    }),
  mirrorBuildToolX: () =>
    set((s) => {
      if (s.tool.kind !== 'build' || !s.tool.blueprintBaseDesign) return s;
      const nextMirrored = !s.tool.mirroredX;
      const base = s.tool.styleVariantId
        ? applyStylePreset(s.tool.blueprintBaseDesign, s.tool.styleVariantId)
        : s.tool.blueprintBaseDesign;
      const nextDesign = nextMirrored ? mirrorHouseDesign(base, 'x') : structuredClone(base);
      return { tool: { ...s.tool, mirroredX: nextMirrored, blueprintDesign: nextDesign } };
    }),
  setBuildStyleVariant: (presetId) =>
    set((s) => {
      if (s.tool.kind !== 'build' || !s.tool.blueprintBaseDesign) return s;
      const base = presetId
        ? applyStylePreset(s.tool.blueprintBaseDesign, presetId)
        : s.tool.blueprintBaseDesign;
      const nextDesign = s.tool.mirroredX ? mirrorHouseDesign(base, 'x') : structuredClone(base);
      return { tool: { ...s.tool, styleVariantId: presetId, blueprintDesign: nextDesign } };
    }),
  setHud: (hud) => set({ hud }),
  setFollowResidentId: (followResidentId) => set({ followResidentId }),
  setCathedralState: (cathedralState) => set({ cathedralState }),
  setDialogue: (dialogue) => set({ dialogue }),
  setNearCityCathedral: (nearCityCathedral) => set({ nearCityCathedral }),
  setWalkHousePrompt: (walkHousePrompt) => set({ walkHousePrompt }),
  setShowGuide: (showGuide) => set({ showGuide }),
  setShowMilestones: (showMilestones) => set({ showMilestones }),
  setShowDiagnostics: (showDiagnostics) => set({ showDiagnostics }),
  setShowPolicies: (showPolicies) => set({ showPolicies }),
  setShowDirectory: (showDirectory) => set({ showDirectory }),
  setShowBlueprints: (showBlueprints) => set({ showBlueprints }),
  setBlueprints: (blueprints) => set({ blueprints }),
  setShowPropertyModal: (showPropertyModal, tab) =>
    set((s) => ({ showPropertyModal, propertyModalTab: tab ?? s.propertyModalTab })),
  setPropertyModalTab: (propertyModalTab) => set({ propertyModalTab }),
  setCompareIds: (compareIds) => set({ compareIds }),
  addCompareBuilding: (id) =>
    set((s) => {
      const [a, b] = s.compareIds;
      if (a === id || b === id) {
        return { showPropertyModal: true, propertyModalTab: 'compare' };
      }
      if (a === null) return { compareIds: [id, b], showPropertyModal: true, propertyModalTab: 'compare' };
      if (b === null) return { compareIds: [a, id], showPropertyModal: true, propertyModalTab: 'compare' };
      return { compareIds: [b, id], showPropertyModal: true, propertyModalTab: 'compare' };
    }),
  setShowMemoryAlbum: (showMemoryAlbum, tab, focusFamilyId) =>
    set((s) => ({
      showMemoryAlbum,
      memoryAlbumTab: tab ?? s.memoryAlbumTab,
      memoryFocusFamilyId: focusFamilyId !== undefined ? focusFamilyId : s.memoryFocusFamilyId,
    })),
  setMemoryAlbumTab: (memoryAlbumTab) => set({ memoryAlbumTab }),
  setShowSeasonModal: (showSeasonModal, tab) =>
    set((s) => ({
      showSeasonModal,
      seasonModalTab: tab ?? s.seasonModalTab,
    })),
  setSeasonModalTab: (seasonModalTab) => set({ seasonModalTab }),
  setMemoryTwinIds: (memoryTwinIds) => set({ memoryTwinIds }),
  openTwinComparisonFor: (buildingId) =>
    set((s) => {
      const pairs = s.hud?.blueprintTwinPairs ?? [];
      const hit = pairs.find((p) => p.buildingIds.includes(buildingId));
      const ids: [number | null, number | null] = hit
        ? [hit.buildingIds[0] ?? null, hit.buildingIds[1] ?? null]
        : [buildingId, s.memoryTwinIds[0] === buildingId ? s.memoryTwinIds[1] : s.memoryTwinIds[0]];
      return {
        showMemoryAlbum: true,
        memoryAlbumTab: 'twins',
        memoryTwinIds: ids,
      };
    }),
  setShowSettings: (showSettings) => set({ showSettings }),
  setShowSaves: (showSaves) => set({ showSaves }),
  setShowPerfHud: (showPerfHud) => set({ showPerfHud }),
  setAudioEnabled: (audioEnabled) => set({ audioEnabled }),
  setAudioVolume: (audioVolume) => set({ audioVolume }),
  setHasAutoSave: (hasAutoSave) => set({ hasAutoSave }),
  pushToast: (text, tone = 'info') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3400);
  },
  setPerf: (perf) => set({ perf }),
}));
