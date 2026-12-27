import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import { GameAudio } from '../audio/GameAudio';
import {
  deleteSaveSlot,
  listSaveSlots,
  loadGameSlot,
  saveGameSlot,
  type SaveSlotRecord,
} from '../persistence/saveStore';
import { CityRenderer } from '../renderer/CityRenderer';
import type { SimSpeed } from '../simulation/types';
import type { WorkerInboundMessage, WorkerOutboundMessage } from '../workers/protocol';
import { useGameStore } from './useGameStore';

export interface HoverHint {
  gx: number | null;
  gz: number | null;
  cost?: number;
  warning?: string;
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

    // Check existing auto-save
    const auto = await loadGameSlot('slot_auto');
    if (token !== this.mountToken) return;
    store.setHasAutoSave(Boolean(auto));

    // Start dedicated Web Worker for simulation
    const worker = new Worker(new URL('../workers/simWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<WorkerOutboundMessage>) => {
      if (token !== this.mountToken) return;
      this.handleWorkerMessage(ev.data);
    };
    this.worker = worker;

    // Initialize WebGPU Three.js renderer (guard strictly against React StrictMode unmount/remount races!)
    const renderer = await CityRenderer.create(
      container,
      {
        onCellHover: (gx, gz, cost, warning) => {
          if (token !== this.mountToken) return;
          this.emitHover({ gx, gz, cost, warning });
        },
        onPlaceBuilding: (defId, gx, gz, rotation) => this.placeBuilding(defId, gx, gz, rotation),
        onPlaceRoadLine: (x0, z0, x1, z1) => this.placeRoadLine(x0, z0, x1, z1),
        onDemolish: (gx, gz) => this.demolish(gx, gz),
        onSelectBuilding: (id) => this.selectBuilding(id),
        onSelectResident: (id) => this.selectResident(id),
        onPerfUpdate: (perf) => {
          if (token === this.mountToken) useGameStore.getState().setPerf(perf);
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

    // Sync initial empty world geometry & start paused gentle title orbit
    this.post({ type: 'INIT', cityName: '晴岚湾', seed: 20261227 });
    this.post({ type: 'SET_SPEED', speed: 0 });
    this.renderer.setTitleOrbit(true);
    this.renderer.setTool(useGameStore.getState().tool);

    // Expose read-only test handle for Playwright automated verification
    (window as unknown as { __livingCity?: unknown }).__livingCity = {
      getHud: () => useGameStore.getState().hud,
      getPerf: () => useGameStore.getState().perf,
      getCameraPose: () => this.renderer?.getCameraPose(),
      setCameraPose: (p: { targetX: number; targetZ: number; distance: number; yaw: number; pitch: number }) =>
        this.renderer?.setCameraPose(p),
      startNewGame: (name?: string) => this.startNewGame(name),
      placeRoadLine: (x0: number, z0: number, x1: number, z1: number) => this.placeRoadLine(x0, z0, x1, z1),
      placeBuilding: (defId: BuildingDefId, gx: number, gz: number, rotation = 0) =>
        this.placeBuilding(defId, gx, gz, rotation),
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

    // Sync store tool/audio changes into renderer & WebAudio
    this.storeUnsub = useGameStore.subscribe((state, prev) => {
      if (state.tool !== prev.tool) {
        this.renderer?.setTool(state.tool);
      }
      if (state.followResidentId !== prev.followResidentId) {
        this.renderer?.setSelection(this.selectedBuildingId, state.followResidentId);
      }
      if (state.audioEnabled !== prev.audioEnabled) {
        this.audio.setEnabled(state.audioEnabled);
      }
      if (state.audioVolume !== prev.audioVolume) {
        this.audio.setVolume(state.audioVolume);
      }
    });

    // Global keyboard shortcuts
    window.addEventListener('keydown', this.handleKeyDown);

    // Periodic silent autosave every 60s once playing
    this.autosaveTimer = window.setInterval(() => {
      if (useGameStore.getState().started) {
        this.saveSlot('slot_auto', true);
      }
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

    if (e.code === 'Escape') {
      store.setTool({ kind: 'select' });
      store.setActiveCategory(null);
      store.setShowMilestones(false);
      store.setShowDiagnostics(false);
      store.setShowSettings(false);
      store.setShowSaves(false);
      this.selectBuilding(null);
      this.selectResident(null);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      const next: SimSpeed = (store.hud?.speed ?? 1) === 0 ? 1 : 0;
      this.setSpeed(next);
      return;
    }
    if (e.code === 'KeyR' && store.tool.kind === 'build') {
      store.rotateBuildTool();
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
      if (hit.def) {
        store.setTool({ kind: 'build', defId: hit.def, rotation: 0 });
      }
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
      case 'RENDER_SYNC':
        this.renderer?.syncResidents(msg.residents);
        break;
      case 'HUD_SNAPSHOT': {
        const unlockedLen = msg.hud.milestone.unlockedIds.length;
        if (store.started && unlockedLen > this.unlockedCountPrev) {
          this.audio.playMilestone();
          const lastId = msg.hud.milestone.unlockedIds[unlockedLen - 1];
          store.pushToast(`里程碑 #${lastId} 达成！新建筑已解锁，发展补贴已到账。`, 'good');
        }
        this.unlockedCountPrev = unlockedLen;
        this.renderer?.setEconomyContext(msg.hud.treasury, msg.hud.milestone.unlockedIds);
        store.setHud(msg.hud);
        break;
      }
      case 'COMMAND_RESULT': {
        const pending = this.pendingCommands.get(msg.requestId);
        this.pendingCommands.delete(msg.requestId);
        if (msg.result.ok) {
          if (pending?.kind === 'demolish') {
            this.audio.playDemolish();
          } else if (pending?.kind === 'place' || pending?.kind === 'road') {
            this.audio.playPlace(pending.kind === 'road' ? 1.08 : 0.96);
          } else {
            this.audio.playClick();
          }
          if (msg.result.warning) {
            store.pushToast(msg.result.warning, 'warn');
          } else if (pending?.kind !== 'road' || (msg.result.placedIds?.length ?? 0) > 1) {
            store.pushToast(msg.result.message, 'info');
          }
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
          if (msg.slotId === 'slot_auto') {
            useGameStore.getState().setHasAutoSave(ok);
          } else {
            useGameStore.getState().pushToast(ok ? `已保存存档「${st.cityName} · 第 ${st.day} 天」` : '保存失败', ok ? 'good' : 'error');
          }
        });
        break;
      }
    }
  }

  startNewGame(cityName = '晴岚湾'): void {
    const store = useGameStore.getState();
    this.unlockedCountPrev = 0;
    this.selectedBuildingId = null;
    this.selectedResidentId = null;
    store.setFollowResidentId(null);
    store.setTool({ kind: 'select' });
    store.setActiveCategory(null);
    store.setStarted(true);
    this.renderer?.setTitleOrbit(false);
    // Frame the pre-built west main road end (-100, -4), open buildable meadow, AND the Azure River & bridge together!
    this.renderer?.setCameraPose({ targetX: -72, targetZ: -4, distance: 120, yaw: -0.46, pitch: 0.52 });
    store.setActiveCategory('road');
    store.setTool({ kind: 'build', defId: 'road', rotation: 0 });
    this.post({ type: 'INIT', cityName, seed: 20261227 });
    this.post({ type: 'SET_SPEED', speed: 1 });
    this.audio.playMilestone();
  }

  async continueAutoSave(): Promise<void> {
    await this.loadSlot('slot_auto');
  }

  setSpeed(speed: SimSpeed): void {
    this.audio.playClick();
    this.post({ type: 'SET_SPEED', speed });
  }

  setCityName(name: string): void {
    this.post({ type: 'SET_CITY_NAME', name });
  }

  placeBuilding(defId: BuildingDefId, gx: number, gz: number, rotation = 0): void {
    const def = BUILDING_DEFS[defId];
    if (!def) return;
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'place' });
    this.post({ type: 'PLACE_BUILDING', requestId: reqId, defId, gx, gz, rotation });
  }

  placeRoadLine(x0: number, z0: number, x1: number, z1: number): void {
    const reqId = this.reqSeq++;
    this.pendingCommands.set(reqId, { kind: 'road' });
    this.post({ type: 'PLACE_ROAD_LINE', requestId: reqId, x0, z0, x1, z1 });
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
    if (id !== null) {
      this.selectedBuildingId = null;
    }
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
    store.setStarted(true);
    store.setShowSaves(false);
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

  focusStarterRoad(): void {
    this.renderer?.setCameraPose({ targetX: -72, targetZ: -4, distance: 116, yaw: -0.46, pitch: 0.52 });
  }

  dispose(): void {
    this.mountToken++;
    this.cleanupInstances();
  }
}

export const gameController = new GameController();
