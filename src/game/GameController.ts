import type { Landscape } from '../world/mapConfig';
import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import type { PolicyId } from '../content/policies';
import type { CitySpecialtyId, FestivalKind, SeasonId } from '../content/seasonsAndCivic';
import { GameAudio } from '../audio/GameAudio';
import {
  deleteBlueprint,
  getBlueprint,
  listBlueprints,
  saveBlueprint,
} from '../persistence/blueprintStore';
import {
  deleteCommercialBlueprint,
  listCommercialBlueprints,
  saveCommercialBlueprint,
} from '../persistence/commercialBlueprintStore';
import {
  computeCommercialDecorCost,
  generateCommercialBlueprintSvg,
  getCommercialExtraCustomerCap,
  getDefaultCommercialDesign,
  getThemePreset,
  isCommercialCustomizable,
  normalizeCommercialDesign,
  type CommercialBlueprint,
  type CommercialCustomizableDefId,
  type CommercialDesign,
} from '../content/commercial';
import {
  deleteSaveSlot,
  listSaveSlots,
  loadGameSlot,
  saveGameSlot,
  type SaveSlotRecord,
} from '../persistence/saveStore';
import { CityRenderer, type HouseEditorCameraMode, type LightingMode } from '../renderer/CityRenderer';
import type { RoofDisplayMode } from '../renderer/HouseMeshBuilder';
import type {
  DecorActionOutcome,
  DecorBrushState,
} from '../renderer/firstPersonDecor';
import type { FirstPersonDecorCallbacks } from '../renderer/CityRenderer';
import type { BlueprintBaseDefId, HouseBlueprint } from '../house/blueprintTypes';
import {
  applyStylePreset,
  createCompactHouseDesign,
  createDefaultCustomHouseDesign,
} from '../house/housePresets';
import {
  computeBlueprintPlacementCost,
  createBlueprintFromDesign,
  mirrorHouseDesign,
} from '../house/houseTransforms';
import type { HouseDesign } from '../house/houseTypes';
import { validateHouseDesign } from '../house/houseValidation';
import { isEditableResidentialDef } from '../simulation/cityEngine';
import type { GameMode, PropertyMode, SimSpeed } from '../simulation/types';
import type { GridCell, RoadDrawMode, RoadStyleSelection } from '../world/roadStyles';
import type { WorkerInboundMessage, WorkerOutboundMessage } from '../workers/protocol';
import { useGameStore, type ActiveTool } from './useGameStore';

export interface HoverHint {
  gx: number | null;
  gz: number | null;
  cost?: number;
  warning?: string;
  autoAdded?: number;
  autoRemoved?: number;
  autoKept?: number;
  autoBlocked?: boolean;
}

class GameController {
  private worker: Worker | null = null;
  private renderer: CityRenderer | null = null;
  private audio = new GameAudio();
  private reqSeq = 1;
  private pendingCommands = new Map<number, { kind: string }>();
  private unlockedCountPrev = 0;
  private autosaveTimer: number | null = null;
  private selectedBuildingId: number | null = null;
  private selectedResidentId: number | null = null;
  private hoverListeners = new Set<(hint: HoverHint) => void>();
  private mountToken = 0;
  private storeUnsub: (() => void) | null = null;

  onHoverChange(cb: (hint: HoverHint) => void): () => void {
    this.hoverListeners.add(cb);
    return () => this.hoverListeners.delete(cb);
  }

  private emitHover(hint: HoverHint) {
    for (const cb of this.hoverListeners) cb(hint);
  }

  async mount(container: HTMLElement): Promise<void> {
    const token = ++this.mountToken;
    this.cleanupInstances();

    const store = useGameStore.getState();
    store.setLoading(true, '正在启动城市模拟核心…', 8);

    const auto = await loadGameSlot('slot_auto');
    if (token !== this.mountToken) return;
    store.setHasAutoSave(Boolean(auto));
    const bps = await listBlueprints();
    if (token !== this.mountToken) return;
    store.setBlueprints(bps);

    const worker = new Worker(new URL('../workers/simWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<WorkerOutboundMessage>) => {
      if (token !== this.mountToken) return;
      this.handleWorkerMessage(ev.data);
    };
    this.worker = worker;

    const renderer = await CityRenderer.create(
      container,
      {
        onCellHover: (gx, gz, cost, warning, autoMeta) => {
          if (token === this.mountToken) this.emitHover({ gx, gz, cost, warning, ...autoMeta });
        },
        onPlaceBuilding: (defId, gx, gz, rotation, yawDeg, meta) =>
          this.placeBuilding(defId, gx, gz, rotation, undefined, yawDeg, meta),
        onMoveBuilding: (buildingId, gx, gz, rotation, yawDeg) => this.moveBuilding(buildingId, gx, gz, rotation, undefined, yawDeg),
        onToggleRoadLock: (gx, gz) => this.toggleRoadLock(gx, gz),
        onCancelTool: () => {
          useGameStore.getState().setTool({ kind: 'select' });
          this.audio.playClick();
        },
        onPlaceRoadLine: (x0, z0, x1, z1, styleSelection) => this.placeRoadLine(x0, z0, x1, z1, styleSelection),
        onPlaceRoadCells: (cells, styleSelection) => this.placeRoadCells(cells, styleSelection),
        onSetRoadStyle: (cells, styleSelection) => this.setRoadStyleCells(cells, styleSelection),
        onDemolish: (gx, gz) => this.demolish(gx, gz),
        onSelectBuilding: (id) => this.selectBuilding(id),
        onSelectResident: (id) => this.selectResident(id),
        onPerfUpdate: (perf) => {
          if (token === this.mountToken) useGameStore.getState().setPerf(perf);
        },
        onCathedralState: (st) => {
          if (token === this.mountToken) useGameStore.getState().setCathedralState(st);
        },
        onDialogueChange: (d) => {
          if (token === this.mountToken) useGameStore.getState().setDialogue(d);
        },
        onNearCityCathedral: (near) => {
          if (token === this.mountToken) useGameStore.getState().setNearCityCathedral(near);
        },
        onCafe: command => this.post({ type: 'CAFE', command }),
        onHomeAction: command => this.post({ type: 'HOME_ACTION', command }),
        onWalkHousePrompt: (prompt) => {
          if (token !== this.mountToken) return;
          this.audio.setWindowOpen(!!prompt?.hearsOutside);
          useGameStore.getState().setWalkHousePrompt(prompt);
        },
      },
      (label, pct) => {
        if (token === this.mountToken) useGameStore.getState().setLoading(true, label, pct);
      },
    );
    if (token !== this.mountToken) {
      renderer.dispose();
      worker.terminate();
      return;
    }
    this.renderer = renderer;

    this.post({ type: 'INIT', cityName: '晴岚湾', seed: 20261227 });
    this.post({ type: 'SET_SPEED', speed: 0 });
    this.renderer.setTitleOrbit(true);
    this.renderer.setTool(useGameStore.getState().tool);
    this.renderer.setAutoRoadEnabled(useGameStore.getState().autoRoadEnabled);
    this.renderer.setRoadDrawMode(useGameStore.getState().roadDrawMode);
    this.renderer.setRoadStyleSelection(useGameStore.getState().roadStyleSelection);
    this.renderer.setLightingMode(useGameStore.getState().lightingMode);

    (window as unknown as { __livingCity?: unknown }).__livingCity = {
      getHud: () => useGameStore.getState().hud,
      getPerf: () => this.renderer?.getPerfSnapshot() ?? useGameStore.getState().perf,
      resetPerfWindow: () => this.renderer?.resetPerfWindow(),
      getGeometry: () => this.renderer?.getGeometrySnapshot(),
      getViewMode: () => this.renderer?.getViewMode(),
      getCameraPose: () => this.renderer?.getCameraPose(),
      setCameraPose: (p: { targetX: number; targetZ: number; distance: number; yaw: number; pitch: number }) =>
        this.renderer?.setCameraPose(p),
      startNewGame: (name?: string, gameMode?: GameMode, seed?: number) => this.startNewGame(name, gameMode, seed),
      setGameMode: (mode: GameMode) => this.setGameMode(mode),
      placeRoadLine: (x0: number, z0: number, x1: number, z1: number, styleSelection?: RoadStyleSelection) =>
        this.placeRoadLine(x0, z0, x1, z1, styleSelection),
      placeRoadCells: (cells: GridCell[], styleSelection?: RoadStyleSelection) =>
        this.placeRoadCells(cells, styleSelection),
      setRoadStyleCells: (cells: GridCell[], styleSelection: RoadStyleSelection) =>
        this.setRoadStyleCells(cells, styleSelection),
      setRoadDrawMode: (mode: RoadDrawMode) => useGameStore.getState().setRoadDrawMode(mode),
      setRoadStyleSelection: (style: RoadStyleSelection) => useGameStore.getState().setRoadStyleSelection(style),
      placeBuilding: (
        defId: BuildingDefId,
        gx: number,
        gz: number,
        rotation = 0,
        autoRoad?: boolean,
        yawDeg?: number,
        meta?: {
          customDesign?: HouseDesign;
          sourceBlueprintId?: string;
          sourceBlueprintName?: string;
          commercialDesign?: CommercialDesign;
          sourceCommercialBlueprintId?: string;
          sourceCommercialBlueprintName?: string;
        },
      ) => this.placeBuilding(defId, gx, gz, rotation, autoRoad, yawDeg, meta),
      listBlueprints: () => listBlueprints(),
      listCommercialBlueprints: () => listCommercialBlueprints(),
      saveCommercialBlueprintFromBuilding: (buildingId: number, name: string) =>
        this.saveCommercialBlueprintFromBuilding(buildingId, name),
      startPlaceCommercialBlueprint: (id: string) => this.startPlaceCommercialBlueprint(id),
      deleteCommercialBlueprint: (id: string) => this.deleteCommercialBlueprintById(id),
      updateCommercialDesign: (buildingId: number, design: CommercialDesign) =>
        this.saveCommercialDesign(buildingId, design),
      openCommercialEditor: (buildingId: number) => this.openCommercialEditor(buildingId),
      setEntrepreneurshipEnabled: (enabled: boolean) => this.setEntrepreneurshipEnabled(enabled),
      setBuildingEntrepreneurToggle: (buildingId: number, allowed: boolean) =>
        this.setBuildingEntrepreneurToggle(buildingId, allowed),
      recruitEntrepreneurForShop: (buildingId: number) => this.recruitEntrepreneurForShop(buildingId),
      playerInjectShopCapital: (buildingId: number, amount?: number) =>
        this.playerInjectShopCapital(buildingId, amount),
      togglePinFamily: (familyId: number) => this.togglePinFamily(familyId),
      togglePinResident: (residentId: number) => this.togglePinResident(residentId),
      setBuildingDecorLock: (buildingId: number, locked: boolean) => this.setBuildingDecorLock(buildingId, locked),
      setBuildingPreserved: (buildingId: number, preserved: boolean) => this.setBuildingPreserved(buildingId, preserved),
      openMemoryAlbum: (tab?: 'families' | 'twins' | 'chronicle', familyId?: number | null) =>
        useGameStore.getState().setShowMemoryAlbum(true, tab, familyId),
      toggleSpecialty: (specialtyId: CitySpecialtyId, enabled: boolean) =>
        this.toggleSpecialty(specialtyId, enabled),
      launchFestival: (kind?: FestivalKind) => this.launchFestival(kind),
      setSeasonLock: (season: SeasonId | null) => this.setSeasonLock(season),
      openSeasonModal: (tab?: 'seasons' | 'specialties' | 'projects') =>
        useGameStore.getState().setShowSeasonModal(true, tab),
      enterFestivalFirstPerson: () => this.enterFestivalFirstPerson(),
      getSeatedCustomerCount: () => this.renderer?.getSeatedCustomerCount() ?? 0,
      saveBlueprintFromBuilding: (buildingId: number, name: string) => this.saveBlueprintFromBuilding(buildingId, name),
      duplicateBlueprint: (id: string, newName?: string) => this.duplicateBlueprint(id, newName),
      deleteBlueprint: (id: string) => this.deleteBlueprintById(id),
      startPlaceBlueprint: (id: string, opts?: { mirrorX?: boolean; styleVariantId?: string }) =>
        this.startPlaceBlueprint(id, opts),
      moveBuilding: (buildingId: number, gx: number, gz: number, rotation?: number, autoRoad?: boolean, yawDeg?: number) =>
        this.moveBuilding(buildingId, gx, gz, rotation, autoRoad, yawDeg),
      openHouseEditor: (buildingId: number) => this.openHouseEditor(buildingId),
      saveHouseDesign: (buildingId: number, design: HouseDesign, yawDeg?: number) =>
        this.saveHouseDesign(buildingId, design, yawDeg),
      acquireProperty: (buildingId: number) => this.acquireProperty(buildingId),
      setPropertyMode: (
        buildingId: number,
        mode: PropertyMode,
        opts?: { askingRentDaily?: number; askingSalePrice?: number },
      ) => this.setPropertyMode(buildingId, mode, opts),
      updatePropertyPrice: (
        buildingId: number,
        opts: { askingRentDaily?: number; askingSalePrice?: number },
      ) => this.updatePropertyPrice(buildingId, opts),
      openPropertyModal: (tab: 'compare' | 'ledger' = 'compare', compareIds?: [number | null, number | null]) => {
        const s = useGameStore.getState();
        if (compareIds) {
          s.setCompareIds(compareIds);
          this.post({ type: 'SET_COMPARE_IDS', idA: compareIds[0], idB: compareIds[1] });
        }
        s.setShowPropertyModal(true, tab);
      },
      setHouseEditorCamera: (mode: HouseEditorCameraMode) => this.setHouseEditorCamera(mode),
      setDecorBrush: (brush: DecorBrushState) => this.setDecorBrush(brush),
      setDecorCallbacks: (cbs: FirstPersonDecorCallbacks) => this.setDecorCallbacks(cbs),
      triggerFirstPersonDecorAction: () => this.triggerFirstPersonDecorAction(),
      triggerFirstPersonDecorDelete: () => this.triggerFirstPersonDecorDelete(),
      getFirstPersonDecorState: () => this.getFirstPersonDecorState(),
      closeHouseEditor: () => this.closeHouseEditor(),
      startMoveBuilding: (buildingId: number) => this.startMoveBuilding(buildingId),
      toggleRoadLock: (gx: number, gz: number) => this.toggleRoadLock(gx, gz),
      setAutoRoadEnabled: (v: boolean) => this.setAutoRoadEnabled(v),
      setTool: (t: ActiveTool) => useGameStore.getState().setTool(t),
      setPolicy: (id: PolicyId, enabled: boolean) => this.setPolicy(id, enabled),
      setLightingMode: (m: LightingMode) => this.setLightingMode(m),
      enterFirstPersonCity: () => this.enterFirstPersonCity(),
      enterFirstPersonAtHouse: (buildingId: number, spawnMode?: 'street' | 'door' | 'inside') =>
        this.enterFirstPersonAtHouse(buildingId, spawnMode),
      toggleWalkHouse: () => this.renderer?.toggleWalkHouse() ?? false,
      setFirstPersonPose: (x: number, z: number, yaw: number, pitch?: number, groundY?: number) =>
        this.renderer?.setFirstPersonPose(x, z, yaw, pitch, groundY),
      getWalkState: () => this.renderer?.getWalkState() ?? null,
      enterCathedral: () => this.enterCathedralInterior(),
      jumpCathedralPreset: (id: string) => this.jumpCathedralPreset(id),
      returnToCityMode: () => this.returnToCityMode(),
      demolish: (gx: number, gz: number) => this.demolish(gx, gz),
      setSpeed: (s: SimSpeed) => this.setSpeed(s),
      advanceHours: (h: number) => this.post({ type: 'ADVANCE_HOURS_DEBUG', hours: h }),
      selectBuilding: (id: number | null) => this.selectBuilding(id),
      selectResident: (id: number | null) => this.selectResident(id),
      saveSlot: (slotId: string) => this.saveSlot(slotId),
      loadSlot: (slotId: string) => this.loadSlot(slotId),
      undo: () => this.undo(),
      focusOnWorld: (wx: number, wz: number, dist?: number) => this.renderer?.focusOnWorld(wx, wz, dist),
    };

    this.storeUnsub = useGameStore.subscribe((state, prev) => {
      if (state.tool !== prev.tool) this.renderer?.setTool(state.tool);
      if (state.autoRoadEnabled !== prev.autoRoadEnabled) this.renderer?.setAutoRoadEnabled(state.autoRoadEnabled);
      if (state.roadDrawMode !== prev.roadDrawMode) this.renderer?.setRoadDrawMode(state.roadDrawMode);
      if (state.roadStyleSelection !== prev.roadStyleSelection) this.renderer?.setRoadStyleSelection(state.roadStyleSelection);
      if (state.weather !== prev.weather && this.renderer) this.renderer.weather = state.weather;
      if (state.lightingMode !== prev.lightingMode) this.renderer?.setLightingMode(state.lightingMode);
      if (state.followResidentId !== prev.followResidentId) {
        this.renderer?.setSelection(this.selectedBuildingId, state.followResidentId);
      }
      if (state.compareIds !== prev.compareIds) {
        this.post({ type: 'SET_COMPARE_IDS', idA: state.compareIds[0], idB: state.compareIds[1] });
      }
      if (state.audioEnabled !== prev.audioEnabled) this.audio.setEnabled(state.audioEnabled);
      if (state.audioVolume !== prev.audioVolume) this.audio.setVolume(state.audioVolume);
    });

    window.addEventListener('keydown', this.handleKeyDown);
    this.autosaveTimer = window.setInterval(() => {
      if (useGameStore.getState().started) this.saveSlot('slot_auto', true);
    }, 60000);

    store.setLoading(false, '就绪', 100);
  }

  private cleanupInstances(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    if (this.autosaveTimer !== null) {
      clearInterval(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    if (this.storeUnsub) {
      this.storeUnsub();
      this.storeUnsub = null;
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const store = useGameStore.getState();
    if (!store.started) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;

    if (store.viewMode === 'house_editor') {
      if (e.code === 'Escape') this.closeHouseEditor();
      return;
    }
    if (store.viewMode !== 'city' || this.renderer?.getViewMode() !== 'city' || store.loading) {
      if (e.code === 'Space') e.preventDefault();
      if (store.loading) return;
      if (e.code === 'Escape') this.returnToCityMode();
      return;
    }

    if (e.code === 'Escape') {
      store.setTool({ kind: 'select' });
      store.setActiveCategory(null);
      store.setShowMilestones(false);
      store.setShowDiagnostics(false);
      store.setShowPolicies(false);
      store.setShowDirectory(false);
      store.setShowBlueprints(false);
      store.setShowPropertyModal(false);
      store.setShowSettings(false);
      store.setShowSaves(false);
      this.selectBuilding(null);
      this.selectResident(null);
      return;
    }
    if (e.code === 'Space') {
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (!e.repeat) this.setSpeed((store.hud?.speed ?? 1) === 0 ? 1 : 0);
      return;
    }
    if (e.code === 'KeyR' && (store.tool.kind === 'build' || store.tool.kind === 'move')) {
      store.rotateBuildTool(e.shiftKey ? 15 : undefined);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyQ' && (store.tool.kind === 'build' || store.tool.kind === 'move')) {
      store.rotateBuildTool(-15);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyE' && (store.tool.kind === 'build' || store.tool.kind === 'move')) {
      store.rotateBuildTool(15);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyE' && store.tool.kind === 'select' && store.hud?.selectedBuilding && isEditableResidentialDef(store.hud.selectedBuilding.defId)) {
      this.openHouseEditor(store.hud.selectedBuilding.id);
      return;
    }
    if (e.code === 'KeyM' && store.hud?.selectedBuilding) {
      this.startMoveBuilding(store.hud.selectedBuilding.id);
      return;
    }
    if (e.code === 'KeyF' && store.tool.kind === 'build' && store.tool.blueprintBaseDesign) {
      store.mirrorBuildToolX();
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyF' && store.tool.kind === 'build' && store.tool.defId === 'road' && store.roadDrawMode === 'curve') {
      this.renderer?.flipCurveBend();
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyK') {
      store.setShowBlueprints(!store.showBlueprints);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyJ') {
      store.setShowMemoryAlbum(!store.showMemoryAlbum);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyV') {
      store.setShowSeasonModal(!store.showSeasonModal);
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyL') {
      store.setActiveCategory('road');
      store.setTool(store.tool.kind === 'lock_road' ? { kind: 'select' } : { kind: 'lock_road' });
      this.audio.playClick();
      return;
    }
    if (e.code === 'KeyB') {
      store.setActiveCategory('demolish');
      store.setTool({ kind: 'demolish' });
      this.audio.playClick();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      this.undo();
      return;
    }
    const catMap: Record<string, { cat: 'road' | 'residential' | 'commercial' | 'employment' | 'civic' | 'landscape'; def?: BuildingDefId }> = {
      Digit1: { cat: 'road', def: 'road' },
      Digit2: { cat: 'residential' },
      Digit3: { cat: 'commercial' },
      Digit4: { cat: 'employment' },
      Digit5: { cat: 'civic' },
      Digit6: { cat: 'landscape', def: 'decor_tree' },
    };
    const hit = catMap[e.code];
    if (hit) {
      store.setActiveCategory(hit.cat);
      if (hit.def) store.setTool({ kind: 'build', defId: hit.def, rotation: 0 });
      this.audio.playClick();
    }
  };

  private post(msg: WorkerInboundMessage) {
    this.worker?.postMessage(msg);
  }

  private handleWorkerMessage(msg: WorkerOutboundMessage) {
    const store = useGameStore.getState();
    switch (msg.type) {
      case 'WORLD_GEOMETRY':
        this.renderer?.applyWorldGeometry(msg.geometry);
        break;
      case 'CAFE_VIEW':
        this.renderer?.syncCafe(msg.token,msg.seat);
        if (msg.error) store.pushToast(msg.error, 'warn');
        break;
      case 'HOME_VIEW':
        this.renderer?.syncHome(msg.view);
        break;
      case 'RENDER_SYNC':
        this.renderer?.syncResidents(msg.residents, msg.hour, msg.reset, msg.visualSeason);
        break;
      case 'HUD_SNAPSHOT': {
        if (this.renderer) this.renderer.day = msg.hud.day;
        const unlockedLen = msg.hud.milestone.unlockedIds.length;
        if (store.started && unlockedLen > this.unlockedCountPrev) {
          this.audio.playMilestone();
          const lastId = msg.hud.milestone.unlockedIds[unlockedLen - 1];
          store.pushToast(`里程碑 #${lastId} 达成！新建筑已解锁，发展补贴已到账。`, 'good');
        }
        this.unlockedCountPrev = unlockedLen;
        this.renderer?.setEconomyContext(
          msg.hud.treasury,
          msg.hud.milestone.unlockedIds,
          msg.hud.population,
          msg.hud.gameMode,
        );
        this.renderer?.setVisualSeason(msg.hud.seasonInfo.visualSeason);
        this.renderer?.setActiveFestival(msg.hud.activeFestival);
        store.setHud(msg.hud);
        break;
      }
      case 'COMMAND_RESULT': {
        const pending = this.pendingCommands.get(msg.requestId);
        this.pendingCommands.delete(msg.requestId);
        if (msg.result.ok) {
          if (pending?.kind === 'demolish') this.audio.playDemolish();
          else if (pending?.kind === 'place' || pending?.kind === 'road' || pending?.kind === 'move') {
            this.audio.playPlace(pending.kind === 'road' ? 1.08 : 0.96);
            if (pending.kind === 'move') {
              const st = useGameStore.getState();
              if (st.tool.kind === 'move') st.setTool({ kind: 'select' });
            }
          } else this.audio.playClick();
          if (msg.result.warning) store.pushToast(msg.result.warning, 'warn');
          else if (pending?.kind !== 'road' || (msg.result.placedIds?.length ?? 0) > 1) store.pushToast(msg.result.message, 'info');
        } else {
          this.audio.playError();
          store.pushToast(msg.result.message, 'error');
        }
        break;
      }
      case 'SAVE_READY': {
        const st = msg.state;
        const record: SaveSlotRecord = {
          slotId: msg.slotId,
          cityName: st.cityName,
          day: st.day,
          population: st.residents.length,
          treasury: Math.round(st.treasury),
          savedAt: Date.now(),
          schemaVersion: st.schemaVersion,
          simState: st,
          cameraState: this.renderer?.getCameraPose(),
        };
        saveGameSlot(record).then((ok) => {
          if (msg.slotId === 'slot_auto') useGameStore.getState().setHasAutoSave(ok);
          else useGameStore.getState().pushToast(ok ? `已保存存档「${st.cityName} · 第 ${st.day} 天」` : '保存失败', ok ? 'good' : 'error');
        });
        break;
      }
    }
  }

  previewLandscape(landscape: Landscape) {
    this.renderer?.previewLandscape(landscape);
  }

  startNewGame(cityName = '晴岚湾', gameMode?: GameMode, seed = 20261227, landscape: Landscape = 'valley'): void {
    const store = useGameStore.getState();
    const mode: GameMode = gameMode ?? store.selectedStartMode;
    this.unlockedCountPrev = 0;
    this.selectedBuildingId = null;
    this.selectedResidentId = null;
    this.renderer?.setSelection(null, null);
    store.setSelectedStartMode(mode);
    store.setFollowResidentId(null);
    store.setViewMode('city');
    store.setStarted(true);
    this.renderer?.setTitleOrbit(false);
    this.renderer?.setCameraPose({ targetX: -72, targetZ: -4, distance: 120, yaw: -0.46, pitch: 0.52 });
    store.setActiveCategory('residential');
    store.setTool({ kind: 'build', defId: 'house_detached', rotation: 0 });
    this.post({ type: 'INIT', cityName, seed, gameMode: mode, landscape });
    this.post({ type: 'SET_SPEED', speed: 1 });
    this.audio.playMilestone();
  }

  setGameMode(gameMode: GameMode): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'mode' });
    useGameStore.getState().setSelectedStartMode(gameMode);
    this.post({ type: 'SET_GAME_MODE', requestId: reqId, gameMode });
  }

  async continueAutoSave(): Promise<void> {
    await this.loadSlot('slot_auto');
  }

  async enterFirstPersonCity(options?: {
    focusBuildingId?: number;
    spawnMode?: 'street' | 'door' | 'inside';
  }): Promise<void> {
    if (!this.renderer) return;
    const store = useGameStore.getState();
    store.setTool({ kind: 'select' });
    store.setActiveCategory(null);
    store.setShowDirectory(false);
    store.setShowPolicies(false);
    store.setShowMilestones(false);
    store.setShowDiagnostics(false);
    store.setShowBlueprints(false);
    store.setShowPropertyModal(false);
    this.selectBuilding(null);
    this.selectResident(null);
    store.setFollowResidentId(null);
    store.setViewMode('first_person_city');
    const renderer = this.renderer;
    try {
      await renderer.enterFirstPersonCity(options);
    } catch (error) {
      if (renderer === this.renderer) this.returnToCityMode();
      store.pushToast('无法进入街景，' + String(error), 'error');
      return;
    }
    this.audio.playClick();
  }

  async enterFirstPersonAtHouse(
    buildingId: number,
    spawnMode: 'street' | 'door' | 'inside' = 'street',
  ): Promise<void> {
    await this.enterFirstPersonCity({ focusBuildingId: buildingId, spawnMode });
  }

  confirmCafe(pay: boolean) {
    this.renderer?.confirmCafe(pay);
  }

  toggleWalkHouse(): void {
    if (this.renderer?.useHomeAction()) {
      this.audio.playClick();
    }
  }

  async enterCathedralInterior(): Promise<void> {
    if (!this.renderer) return;
    const store = useGameStore.getState();
    const visitors = store.hud?.cathedralVisitors ?? [];
    store.setLoading(true, '正在步入圣光大教堂…', 10);
    try {
      await this.renderer.enterCathedralInterior(visitors, (label, pct) => store.setLoading(true, label, pct));
      store.setViewMode('cathedral_interior');
    } catch (err) {
      store.pushToast(`无法进入圣光大教堂：${String(err)}`, 'error');
    } finally {
      store.setLoading(false, '就绪', 100);
    }
  }

  jumpCathedralPreset(presetId: string): void {
    this.renderer?.jumpCathedralPreset(presetId);
  }

  handleCathedralInteract(): void {
    this.renderer?.handleCathedralInteract();
  }

  advanceDialogue(nextIdx?: number): void {
    this.renderer?.advanceDialogue(nextIdx);
  }

  returnToCityMode(): void {
    this.renderer?.returnToCityMode();
    useGameStore.getState().setViewMode('city');
    this.audio.playClick();
  }

  setLightingMode(mode: LightingMode): void {
    useGameStore.getState().setLightingMode(mode);
  }

  setPolicy(policyId: PolicyId, enabled: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'policy' });
    this.post({ type: 'SET_POLICY', requestId: reqId, policyId, enabled });
  }

  focusStarterRoad(): void {
    this.renderer?.setCameraPose({ targetX: -72, targetZ: -4, distance: 116, yaw: -0.46, pitch: 0.52 });
  }

  setSpeed(speed: SimSpeed): void {
    this.audio.playClick();
    this.post({ type: 'SET_SPEED', speed });
  }

  setCityName(name: string): void {
    this.post({ type: 'SET_CITY_NAME', name });
  }

  placeBuilding(
    defId: BuildingDefId,
    gx: number,
    gz: number,
    rotation = 0,
    autoRoad?: boolean,
    yawDeg?: number,
    meta?: {
      customDesign?: HouseDesign;
      sourceBlueprintId?: string;
      sourceBlueprintName?: string;
      commercialDesign?: CommercialDesign;
      sourceCommercialBlueprintId?: string;
      sourceCommercialBlueprintName?: string;
    },
  ): void {
    if (!BUILDING_DEFS[defId]) return;
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'place' });
    this.post({
      type: 'PLACE_BUILDING',
      requestId: reqId,
      defId,
      gx,
      gz,
      rotation,
      yawDeg,
      autoRoad: autoRoad ?? useGameStore.getState().autoRoadEnabled,
      customDesign: meta?.customDesign,
      commercialDesign: meta?.commercialDesign,
      sourceBlueprintId: meta?.sourceBlueprintId,
      sourceBlueprintName: meta?.sourceBlueprintName,
      sourceCommercialBlueprintId: meta?.sourceCommercialBlueprintId,
      sourceCommercialBlueprintName: meta?.sourceCommercialBlueprintName,
    });
  }

  async refreshBlueprints(): Promise<HouseBlueprint[]> {
    const [list, cList] = await Promise.all([listBlueprints(), listCommercialBlueprints()]);
    useGameStore.getState().setBlueprints(list);
    useGameStore.getState().setCommercialBlueprints(cList);
    return list;
  }

  openCommercialEditor(buildingId: number): void {
    const geo = this.renderer?.getGeometrySnapshot();
    const b = geo?.buildings.find((x) => x.id === buildingId);
    if (!b || !isCommercialCustomizable(b.defId)) return;
    const design = normalizeCommercialDesign(b.commercialDesign, b.defId);
    useGameStore.getState().setEditingCommercial({
      buildingId,
      defId: b.defId,
      design,
    });
    this.audio.playClick();
  }

  saveCommercialDesign(buildingId: number, design: CommercialDesign): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'design' });
    this.post({ type: 'UPDATE_COMMERCIAL_DESIGN', requestId: reqId, buildingId, design });
    useGameStore.getState().setEditingCommercial(null);
  }

  async saveCommercialBlueprint(params: {
    name: string;
    baseDefId: CommercialCustomizableDefId;
    design: CommercialDesign;
  }): Promise<CommercialBlueprint | null> {
    const cleanDesign = normalizeCommercialDesign(params.design, params.baseDefId);
    const now = Date.now();
    const bp: CommercialBlueprint = {
      id: `cbp_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: params.name.trim().slice(0, 28) || cleanDesign.signText,
      version: 1,
      schemaVersion: 1,
      baseDefId: params.baseDefId,
      design: cleanDesign,
      themeLabel: getThemePreset(cleanDesign.theme).name,
      outdoorSeats: cleanDesign.outdoorSeats,
      extraCapacity: getCommercialExtraCustomerCap(cleanDesign),
      materialCost: BUILDING_DEFS[params.baseDefId].cost + computeCommercialDecorCost(cleanDesign),
      thumbnailDataUrl: generateCommercialBlueprintSvg(cleanDesign, params.baseDefId === 'mixed_shophouse'),
      createdAt: now,
      updatedAt: now,
    };
    const ok = await saveCommercialBlueprint(bp);
    if (!ok) {
      useGameStore.getState().pushToast('保存商业蓝图失败', 'error');
      return null;
    }
    await this.refreshBlueprints();
    this.audio.playMilestone();
    useGameStore.getState().pushToast(`已保存商业蓝图「${bp.name}」（${bp.outdoorSeats} 露台位 · $${bp.materialCost}）`, 'good');
    return bp;
  }

  async saveCommercialBlueprintFromBuilding(buildingId: number, name: string): Promise<CommercialBlueprint | null> {
    const geo = this.renderer?.getGeometrySnapshot();
    const b = geo?.buildings.find((x) => x.id === buildingId);
    if (!b || !isCommercialCustomizable(b.defId)) return null;
    return this.saveCommercialBlueprint({
      name,
      baseDefId: b.defId,
      design: normalizeCommercialDesign(b.commercialDesign ?? getDefaultCommercialDesign(b.defId), b.defId),
    });
  }

  async startPlaceCommercialBlueprint(id: string): Promise<boolean> {
    const list = await listCommercialBlueprints();
    const bp = list.find((x) => x.id === id);
    if (!bp) {
      useGameStore.getState().pushToast('未找到指定商业蓝图', 'error');
      return false;
    }
    const store = useGameStore.getState();
    store.setShowBlueprints(false);
    store.setActiveCategory(null);
    store.setTool({
      kind: 'build',
      defId: bp.baseDefId,
      rotation: 0,
      commercialDesign: structuredClone(bp.design),
      commercialBlueprintId: bp.id,
      commercialBlueprintName: bp.name,
    });
    this.audio.playClick();
    store.pushToast(`已选择商业蓝图「${bp.name}」：点击地块摆放，Esc 结束`, 'info');
    return true;
  }

  async deleteCommercialBlueprintById(id: string): Promise<boolean> {
    const ok = await deleteCommercialBlueprint(id);
    await this.refreshBlueprints();
    if (ok) useGameStore.getState().pushToast('已移除商业蓝图（已建商铺不受影响）', 'info');
    return ok;
  }

  setEntrepreneurshipEnabled(enabled: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'policy' });
    this.post({ type: 'SET_ENTREPRENEURSHIP_ENABLED', requestId: reqId, enabled });
  }

  setBuildingEntrepreneurToggle(buildingId: number, allowed: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'SET_BUILDING_ENTREPRENEUR_TOGGLE', requestId: reqId, buildingId, allowed });
  }

  recruitEntrepreneurForShop(buildingId: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'RECRUIT_ENTREPRENEUR', requestId: reqId, buildingId });
  }

  playerInjectShopCapital(buildingId: number, amount = 160): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'PLAYER_INJECT_SHOP_CAPITAL', requestId: reqId, buildingId, amount });
  }

  togglePinFamily(familyId: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'TOGGLE_PIN_FAMILY', requestId: reqId, familyId });
  }

  togglePinResident(residentId: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'TOGGLE_PIN_RESIDENT', requestId: reqId, residentId });
  }

  setBuildingDecorLock(buildingId: number, locked: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'SET_BUILDING_DECOR_LOCK', requestId: reqId, buildingId, locked });
  }

  setBuildingPreserved(buildingId: number, preserved: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'SET_BUILDING_PRESERVED', requestId: reqId, buildingId, preserved });
  }

  toggleSpecialty(specialtyId: CitySpecialtyId, enabled: boolean): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'policy' });
    this.post({ type: 'TOGGLE_SPECIALTY', requestId: reqId, specialtyId, enabled });
  }

  launchFestival(kind?: FestivalKind): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'place' });
    this.post({ type: 'LAUNCH_FESTIVAL', requestId: reqId, kind });
  }

  setSeasonLock(season: SeasonId | null): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'policy' });
    this.post({ type: 'SET_SEASON_LOCK', requestId: reqId, season });
  }

  async enterFestivalFirstPerson(): Promise<void> {
    const fest = useGameStore.getState().hud?.activeFestival;
    if (!fest) return;
    useGameStore.getState().setShowSeasonModal(false);
    await this.enterFirstPersonCity({ focusBuildingId: fest.venueBuildingId, spawnMode: 'street' });
  }

  async saveBlueprintFromDesign(params: {
    name: string;
    baseDefId: BlueprintBaseDefId;
    design: HouseDesign;
    defaultYawDeg?: number;
    existingId?: string;
  }): Promise<HouseBlueprint | null> {
    const ev = validateHouseDesign(params.design);
    if (!ev.valid) {
      useGameStore.getState().pushToast('当前户型存在阻挡或重叠冲突，修复后再存为蓝图', 'error');
      return null;
    }
    const existing = params.existingId ? await getBlueprint(params.existingId) : null;
    const bp = createBlueprintFromDesign({
      id: existing?.id,
      name: params.name,
      baseDefId: params.baseDefId,
      design: params.design,
      defaultYawDeg: params.defaultYawDeg ?? 0,
      version: existing ? existing.version + 1 : 1,
      createdAt: existing?.createdAt,
    });
    const ok = await saveBlueprint(bp);
    if (!ok) {
      useGameStore.getState().pushToast('保存蓝图失败（本地存储不可用）', 'error');
      return null;
    }
    await this.refreshBlueprints();
    this.audio.playMilestone();
    useGameStore.getState().pushToast(
      `已保存蓝图「${bp.name}」（v${bp.version} · ${bp.bedroomCount}室${bp.bedCapacity}床 · $${bp.materialCost}）`,
      'good',
    );
    return bp;
  }

  async saveBlueprintFromBuilding(buildingId: number, name: string): Promise<HouseBlueprint | null> {
    const geo = this.renderer?.getGeometrySnapshot();
    const b = geo?.buildings.find((item) => item.id === buildingId);
    if (!b || !isEditableResidentialDef(b.defId)) {
      useGameStore.getState().pushToast('此类建筑暂不支持存为住宅蓝图', 'error');
      return null;
    }
    const design = structuredClone(
      b.customDesign ?? (b.defId === 'house_custom' ? createDefaultCustomHouseDesign() : createCompactHouseDesign()),
    );
    return this.saveBlueprintFromDesign({
      name,
      baseDefId: b.defId,
      design,
      defaultYawDeg: b.yawDeg ?? b.rotation * 90,
    });
  }

  async duplicateBlueprint(id: string, newName?: string): Promise<HouseBlueprint | null> {
    const src = await getBlueprint(id);
    if (!src) return null;
    const copy = createBlueprintFromDesign({
      name: newName?.trim() || `${src.name} 副本`,
      baseDefId: src.baseDefId,
      design: src.design,
      defaultYawDeg: src.defaultYawDeg,
      version: 1,
    });
    const ok = await saveBlueprint(copy);
    if (ok) {
      await this.refreshBlueprints();
      useGameStore.getState().pushToast(`已另存蓝图「${copy.name}」`, 'good');
    }
    return ok ? copy : null;
  }

  async renameBlueprint(id: string, newName: string): Promise<boolean> {
    const clean = newName.trim();
    if (!clean) return false;
    const src = await getBlueprint(id);
    if (!src) return false;
    const updated: HouseBlueprint = { ...src, name: clean, updatedAt: Date.now() };
    const ok = await saveBlueprint(updated);
    if (ok) {
      await this.refreshBlueprints();
      useGameStore.getState().pushToast(`蓝图已重命名为「${clean}」`, 'info');
    }
    return ok;
  }

  async deleteBlueprintById(id: string): Promise<boolean> {
    const ok = await deleteBlueprint(id);
    if (ok) {
      const store = useGameStore.getState();
      if (store.tool.kind === 'build' && store.tool.blueprintId === id) {
        store.setTool({ kind: 'select' });
      }
      await this.refreshBlueprints();
      store.pushToast('已从个人蓝图库移除（已建房屋不受影响）', 'info');
    }
    return ok;
  }

  async startPlaceBlueprint(
    id: string,
    opts?: { mirrorX?: boolean; styleVariantId?: string },
  ): Promise<boolean> {
    const bp = await getBlueprint(id);
    if (!bp) {
      useGameStore.getState().pushToast('未找到指定蓝图', 'error');
      return false;
    }
    const baseDesign = structuredClone(bp.design);
    const styled = opts?.styleVariantId ? applyStylePreset(baseDesign, opts.styleVariantId) : baseDesign;
    const activeDesign = opts?.mirrorX ? mirrorHouseDesign(styled, 'x') : structuredClone(styled);
    const cost = computeBlueprintPlacementCost(bp.baseDefId, activeDesign);
    const yawDeg = bp.defaultYawDeg ?? 0;
    const rotation = Math.round(yawDeg / 90) % 4;
    const store = useGameStore.getState();
    store.setShowBlueprints(false);
    // Keep the viewport clear while batch-stamping blueprint copies across the city.
    store.setActiveCategory(null);
    store.setTool({
      kind: 'build',
      defId: bp.baseDefId,
      rotation,
      yawDeg,
      blueprintId: bp.id,
      blueprintName: bp.name,
      blueprintBaseDesign: baseDesign,
      blueprintDesign: activeDesign,
      blueprintCost: cost,
      mirroredX: Boolean(opts?.mirrorX),
      styleVariantId: opts?.styleVariantId,
    });
    this.audio.playClick();
    store.pushToast(`已选择蓝图「${bp.name}」：可连续点击批量摆放，F 镜像，Esc 结束`, 'info');
    return true;
  }

  startMoveBuilding(buildingId: number): void {
    const hud = useGameStore.getState().hud;
    const b = hud?.selectedBuilding?.id === buildingId ? hud.selectedBuilding : null;
    const rotation = b?.rotation ?? 0;
    useGameStore.getState().setActiveCategory(null);
    useGameStore.getState().setTool({ kind: 'move', buildingId, rotation, yawDeg: b?.yawDeg });
    this.audio.playClick();
  }

  moveBuilding(buildingId: number, gx: number, gz: number, rotation = 0, autoRoad?: boolean, yawDeg?: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'move' });
    this.post({
      type: 'MOVE_BUILDING',
      requestId: reqId,
      buildingId,
      gx,
      gz,
      rotation,
      yawDeg,
      autoRoad: autoRoad ?? useGameStore.getState().autoRoadEnabled,
    });
  }

  openHouseEditor(buildingId: number): void {
    const geo = this.renderer?.getGeometrySnapshot();
    const b = geo?.buildings.find((x) => x.id === buildingId);
    if (!b || !isEditableResidentialDef(b.defId)) return;
    const design = structuredClone(
      b.customDesign ?? (b.defId === 'house_custom' ? createDefaultCustomHouseDesign() : createCompactHouseDesign()),
    );
    const yawDeg = b.yawDeg ?? b.rotation * 90;
    const store = useGameStore.getState();
    store.setTool({ kind: 'select' });
    store.setActiveCategory(null);
    store.setEditingHouse({ buildingId, design, yawDeg });
    store.setViewMode('house_editor');
    this.selectBuilding(buildingId);
    this.renderer?.enterHouseEditor(buildingId, design, yawDeg, 'iso', 'hide');
    this.audio.playClick();
  }

  updateHouseEditorPreview(
    design: HouseDesign,
    yawDeg: number,
    roofMode: RoofDisplayMode,
    opts?: { selectedItemId?: string | null; conflictItemIds?: string[]; entranceClear?: boolean; activeFloor?: 1 | 2 | 'all' },
  ): void {
    this.renderer?.updateHouseEditorPreview(design, yawDeg, roofMode, opts);
  }

  setHouseEditorCamera(mode: HouseEditorCameraMode): void {
    this.renderer?.setHouseEditorCamera(mode);
  }

  setDecorBrush(brush: DecorBrushState): void {
    this.renderer?.setDecorBrush(brush);
  }

  setDecorCallbacks(callbacks: FirstPersonDecorCallbacks): void {
    this.renderer?.setDecorCallbacks(callbacks);
  }

  triggerFirstPersonDecorAction(): DecorActionOutcome {
    return this.renderer?.triggerFirstPersonDecorAction() ?? { changed: false };
  }

  triggerFirstPersonDecorDelete(): DecorActionOutcome {
    return this.renderer?.triggerFirstPersonDecorDelete() ?? { changed: false };
  }

  getFirstPersonDecorState(): {
    hit: unknown;
    preview: { valid: boolean; reason?: string } | null;
    localX: number;
    localZ: number;
    yaw: number;
    pitch: number;
  } | null {
    return this.renderer?.getFirstPersonDecorState() ?? null;
  }

  saveHouseDesign(buildingId: number, design: HouseDesign, yawDeg?: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'design' });
    this.post({ type: 'UPDATE_HOUSE_DESIGN', requestId: reqId, buildingId, design, yawDeg });
    this.closeHouseEditor();
  }

  acquireProperty(buildingId: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({ type: 'ACQUIRE_PROPERTY', requestId: reqId, buildingId });
  }

  decideStay(travelerId: number, accept: boolean): void {
    const requestId = this.reqSeq++;
    this.pendingCommands.set(requestId, { kind: 'property' });
    this.post({ type: 'DECIDE_STAY', requestId, travelerId, accept });
  }

  setBookingsPaused(buildingId: number, paused: boolean): void {
    const requestId = this.reqSeq++;
    this.pendingCommands.set(requestId, { kind: 'property' });
    this.post({ type: 'SET_BOOKINGS_PAUSED', requestId, buildingId, paused });
  }

  setPropertyMode(
    buildingId: number,
    mode: PropertyMode,
    opts?: { askingRentDaily?: number; askingSalePrice?: number },
  ): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({
      type: 'SET_PROPERTY_MODE',
      requestId: reqId,
      buildingId,
      mode,
      askingRentDaily: opts?.askingRentDaily,
      askingSalePrice: opts?.askingSalePrice,
    });
  }

  updatePropertyPrice(
    buildingId: number,
    opts: { askingRentDaily?: number; askingSalePrice?: number },
  ): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'property' });
    this.post({
      type: 'UPDATE_PROPERTY_PRICE',
      requestId: reqId,
      buildingId,
      askingRentDaily: opts.askingRentDaily,
      askingSalePrice: opts.askingSalePrice,
    });
  }

  closeHouseEditor(): void {
    this.renderer?.exitHouseEditor();
    const store = useGameStore.getState();
    store.setEditingHouse(null);
    store.setViewMode('city');
    this.audio.playClick();
  }

  toggleRoadLock(gx: number, gz: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'lock' });
    this.post({ type: 'TOGGLE_ROAD_LOCK', requestId: reqId, gx, gz });
  }

  setAutoRoadEnabled(enabled: boolean): void {
    useGameStore.getState().setAutoRoadEnabled(enabled);
    this.audio.playClick();
  }

  placeRoadLine(x0: number, z0: number, x1: number, z1: number, styleSelection?: RoadStyleSelection): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'road' });
    this.post({
      type: 'PLACE_ROAD_LINE',
      requestId: reqId,
      x0,
      z0,
      x1,
      z1,
      styleSelection: styleSelection ?? useGameStore.getState().roadStyleSelection,
    });
  }

  placeRoadCells(cells: GridCell[], styleSelection?: RoadStyleSelection): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'road' });
    this.post({
      type: 'PLACE_ROAD_CELLS',
      requestId: reqId,
      cells,
      styleSelection: styleSelection ?? useGameStore.getState().roadStyleSelection,
    });
  }

  setRoadStyleCells(cells: GridCell[], styleSelection: RoadStyleSelection): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'lock' });
    this.post({ type: 'SET_ROAD_STYLE', requestId: reqId, cells, styleSelection });
  }

  demolish(gx: number, gz: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'demolish' });
    this.post({ type: 'DEMOLISH', requestId: reqId, gx, gz });
  }

  undo(): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'undo' });
    this.post({ type: 'UNDO', requestId: reqId });
  }

  selectBuilding(id: number | null): void {
    this.selectedBuildingId = id;
    if (id !== null) {
      this.selectedResidentId = null;
      useGameStore.getState().setFollowResidentId(null);
    }
    this.renderer?.setSelection(this.selectedBuildingId, useGameStore.getState().followResidentId);
    this.post({ type: 'SELECT', buildingId: this.selectedBuildingId, residentId: this.selectedResidentId });
  }

  selectResident(id: number | null, follow = false): void {
    this.selectedResidentId = id;
    if (id !== null) this.selectedBuildingId = null;
    useGameStore.getState().setFollowResidentId(follow && id !== null ? id : null);
    this.renderer?.setSelection(this.selectedBuildingId, useGameStore.getState().followResidentId);
    this.post({ type: 'SELECT', buildingId: this.selectedBuildingId, residentId: this.selectedResidentId });
  }

  toggleFollowResident(id: number): void {
    const cur = useGameStore.getState().followResidentId;
    useGameStore.getState().setFollowResidentId(cur === id ? null : id);
  }

  focusOnWorld(wx: number, wz: number, dist = 64): void {
    this.renderer?.focusOnWorld(wx, wz, dist);
  }

  focusOnBuilding(buildingId: number, dist = 60): void {
    this.selectBuilding(buildingId);
    this.renderer?.focusOnBuilding(buildingId, dist);
  }

  saveSlot(slotId: string, silent = false): void {
    this.post({ type: 'REQUEST_SAVE', slotId });
    if (!silent) this.audio.playClick();
  }

  async loadSlot(slotId: string): Promise<boolean> {
    const rec = await loadGameSlot(slotId);
    if (!rec) {
      useGameStore.getState().pushToast('未找到指定存档', 'error');
      return false;
    }
    this.unlockedCountPrev = rec.simState.unlockedMilestones.length;
    this.selectedBuildingId = null;
    this.selectedResidentId = null;
    const store = useGameStore.getState();
    store.setFollowResidentId(null);
    store.setViewMode('city');
    store.setStarted(true);
    store.setShowSaves(false);
    this.renderer?.returnToCityMode();
    this.renderer?.setTitleOrbit(false);
    if (rec.cameraState) this.renderer?.setCameraPose(rec.cameraState);
    this.post({ type: 'LOAD_STATE', state: rec.simState });
    this.audio.playMilestone();
    store.pushToast(`已读取存档「${rec.cityName} · 第 ${rec.day} 天」`, 'good');
    return true;
  }

  async listSaves() {
    return await listSaveSlots();
  }

  async deleteSave(slotId: string) {
    await deleteSaveSlot(slotId);
    if (slotId === 'slot_auto') useGameStore.getState().setHasAutoSave(false);
  }

  dispose(): void {
    this.audio.setWindowOpen(false);
    this.mountToken++;
    this.cleanupInstances();
  }
}

export const gameController = new GameController();
