import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  BookMarked,
  Box,
  Check,
  CheckCircle2,
  DoorOpen,
  Eye,
  EyeOff,
  Home,
  LayoutGrid,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  EXTERIOR_WALL_MATERIALS,
  FLOOR_MATERIALS,
  FURNITURE_CATEGORIES,
  FURNITURE_DEFS,
  FURNITURE_LIST,
  INTERIOR_WALL_MATERIALS,
  ROOF_MATERIALS,
  ROOF_STYLES,
  type FurnitureCategory,
  type FurnitureDefId,
} from '../content/furniture';
import {
  addQuickBedroomPartition,
  applyStylePreset,
  clampDesignToBounds,
  DECOR_STYLE_PRESETS,
  makeHouseItemId,
} from '../house/housePresets';
import {
  HOUSE_LIMITS,
  type HouseDesign,
  type InteriorWall,
  type WallSide,
} from '../house/houseTypes';
import { getOpeningWorldPos, getWallDoorSegment, validateHouseDesign } from '../house/houseValidation';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { HouseEditorCameraMode } from '../renderer/CityRenderer';
import type { RoofDisplayMode } from '../renderer/HouseMeshBuilder';

type EditorTab = 'shell' | 'rooms' | 'furniture';

const WALL_LABELS: ReadonlyArray<{ id: WallSide; label: string }> = [
  { id: 'south', label: '南墙' },
  { id: 'north', label: '北墙' },
  { id: 'east', label: '东墙' },
  { id: 'west', label: '西墙' },
];

export function HouseEditorModal() {
  const editingHouse = useGameStore((s) => s.editingHouse);
  const hud = useGameStore((s) => s.hud);
  const [design, setDesign] = useState<HouseDesign>(() => editingHouse!.design);
  const [yawDeg, setYawDeg] = useState<number>(() => editingHouse!.yawDeg);
  const [tab, setTab] = useState<EditorTab>('shell');
  const [furnCat, setFurnCat] = useState<FurnitureCategory>('bedroom');
  const [cameraMode, setCameraMode] = useState<HouseEditorCameraMode>('iso');
  const [roofMode, setRoofMode] = useState<RoofDisplayMode>('hide');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [drawWallMode, setDrawWallMode] = useState(false);
  const [drawWallStart, setDrawWallStart] = useState<{ x: number; z: number } | null>(null);
  const [history, setHistory] = useState<HouseDesign[]>([]);
  const [future, setFuture] = useState<HouseDesign[]>([]);
  const [saveBpOpen, setSaveBpOpen] = useState(false);
  const [bpNameInput, setBpNameInput] = useState('');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<
    | null
    | { kind: 'furniture'; itemId: string; offsetX: number; offsetZ: number; snapshot: HouseDesign }
    | { kind: 'wall_stretch'; side: WallSide; snapshot: HouseDesign }
  >(null);

  const buildingDefId = useMemo(() => {
    const b = hud?.selectedBuilding;
    return b && b.id === editingHouse?.buildingId ? b.defId : 'house_custom';
  }, [hud?.selectedBuilding, editingHouse?.buildingId]);

  const maxBounds = useMemo(
    () =>
      buildingDefId === 'house_detached'
        ? { maxW: HOUSE_LIMITS.compactMaxSizeM, maxD: HOUSE_LIMITS.compactMaxSizeM }
        : { maxW: HOUSE_LIMITS.maxWidthM, maxD: HOUSE_LIMITS.maxDepthM },
    [buildingDefId],
  );

  const evaluation = useMemo(() => validateHouseDesign(design), [design]);
  const conflictSet = useMemo(() => new Set(evaluation.conflictItemIds), [evaluation.conflictItemIds]);

  // Sync live 3D house preview whenever design, angle, roof mode, selection, or conflicts change
  useEffect(() => {
    if (!editingHouse) return;
    gameController.updateHouseEditorPreview(design, yawDeg, roofMode, {
      selectedItemId,
      conflictItemIds: evaluation.conflictItemIds,
      entranceClear: evaluation.entranceClear,
    });
  }, [editingHouse, design, yawDeg, roofMode, selectedItemId, evaluation.conflictItemIds, evaluation.entranceClear]);

  // Commit a design change onto workbench undo stack
  const applyChange = (next: HouseDesign, pushUndo = true) => {
    const clamped = clampDesignToBounds(next, maxBounds);
    if (pushUndo) {
      setHistory((h) => [...h.slice(-24), design]);
      setFuture([]);
    }
    setDesign(clamped);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1]!;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [design, ...f]);
    setDesign(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0]!;
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, design]);
    setDesign(next);
  };

  const switchCamera = (mode: HouseEditorCameraMode) => {
    setCameraMode(mode);
    gameController.setHouseEditorCamera(mode);
  };

  const addFurniture = (defId: FurnitureDefId) => {
    const def = FURNITURE_DEFS[defId];
    // Pick a sensible free spot near center or slightly offset from existing items
    let px = 0;
    let pz = 0;
    if (def.wallMounted) {
      px = 0;
      pz = -design.depthM * 0.5 + HOUSE_LIMITS.exteriorWallThicknessM + 0.06;
    } else {
      const candidates: Array<[number, number]> = [
        [0, 0],
        [-1.8, 0.2],
        [1.8, 0.2],
        [-1.8, -1.5],
        [1.8, -1.5],
        [0, -1.5],
        [-1.2, 1.5],
        [1.2, 1.5],
      ];
      for (const [cx, cz] of candidates) {
        const test: HouseDesign = {
          ...design,
          furniture: [
            ...design.furniture,
            { id: '__probe__', defId, x: cx, z: cz, rotDeg: 0 },
          ],
        };
        const ev = validateHouseDesign(test);
        if (!ev.conflictItemIds.includes('__probe__')) {
          px = cx;
          pz = cz;
          break;
        }
      }
    }
    const id = makeHouseItemId('furn');
    applyChange({
      ...design,
      furniture: [...design.furniture, { id, defId, x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10, rotDeg: 0 }],
    });
    setSelectedItemId(id);
  };

  const selectedFurn = useMemo(
    () => design.furniture.find((f) => f.id === selectedItemId) ?? null,
    [design.furniture, selectedItemId],
  );
  const selectedWall = useMemo(
    () => design.interiorWalls.find((w) => w.id === selectedItemId) ?? null,
    [design.interiorWalls, selectedItemId],
  );

  // Convert SVG client coordinates to local house meters
  const svgSize = 280;
  const padPx = 28;
  const scale = useMemo(() => {
    const avail = svgSize - padPx * 2;
    return Math.min(avail / Math.max(design.widthM, 4.5), avail / Math.max(design.depthM, 4.5));
  }, [design.widthM, design.depthM]);

  const toSvgX = (lx: number) => svgSize * 0.5 + lx * scale;
  const toSvgY = (lz: number) => svgSize * 0.5 + lz * scale;
  const clientToLocal = (clientX: number, clientY: number): { x: number; z: number } => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, z: 0 };
    const sx = ((clientX - rect.left) / rect.width) * svgSize;
    const sy = ((clientY - rect.top) / rect.height) * svgSize;
    return { x: (sx - svgSize * 0.5) / scale, z: (sy - svgSize * 0.5) / scale };
  };

  const onSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawWallMode) return;
    const p = clientToLocal(e.clientX, e.clientY);
    const snapX = Math.max(-design.widthM * 0.5, Math.min(design.widthM * 0.5, Math.round(p.x * 2) / 2));
    const snapZ = Math.max(-design.depthM * 0.5, Math.min(design.depthM * 0.5, Math.round(p.z * 2) / 2));
    if (!drawWallStart) {
      setDrawWallStart({ x: snapX, z: snapZ });
    } else {
      // Snap to axis-aligned wall for crisp rooms
      const dx = Math.abs(snapX - drawWallStart.x);
      const dz = Math.abs(snapZ - drawWallStart.z);
      const ex = dx >= dz ? snapX : drawWallStart.x;
      const ez = dx >= dz ? drawWallStart.z : snapZ;
      if (Math.hypot(ex - drawWallStart.x, ez - drawWallStart.z) >= 1.2) {
        const wall: InteriorWall = {
          id: makeHouseItemId('wall'),
          x1: drawWallStart.x,
          z1: drawWallStart.z,
          x2: ex,
          z2: ez,
          hasDoor: true,
          doorOffsetRatio: 0.5,
          doorWidthM: 0.94,
        };
        applyChange({ ...design, interiorWalls: [...design.interiorWalls, wall] });
        setSelectedItemId(wall.id);
      }
      setDrawWallStart(null);
      setDrawWallMode(false);
    }
  };

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const p = clientToLocal(e.clientX, e.clientY);
    if (drag.kind === 'furniture') {
      const nx = Math.round((p.x - drag.offsetX) * 10) / 10;
      const nz = Math.round((p.z - drag.offsetZ) * 10) / 10;
      setDesign((prev) => ({
        ...prev,
        furniture: prev.furniture.map((it) => (it.id === drag.itemId ? { ...it, x: nx, z: nz } : it)),
      }));
    } else if (drag.kind === 'wall_stretch') {
      let nextW = drag.snapshot.widthM;
      let nextD = drag.snapshot.depthM;
      if (drag.side === 'east' || drag.side === 'west') {
        nextW = Math.max(HOUSE_LIMITS.minWidthM, Math.min(maxBounds.maxW, Math.round(Math.abs(p.x) * 2 * 4) / 4));
      } else {
        nextD = Math.max(HOUSE_LIMITS.minDepthM, Math.min(maxBounds.maxD, Math.round(Math.abs(p.z) * 2 * 4) / 4));
      }
      setDesign((prev) => clampDesignToBounds({ ...prev, widthM: nextW, depthM: nextD }, maxBounds));
    }
  };

  const onSvgPointerUp = () => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    setHistory((h) => [...h.slice(-24), drag.snapshot]);
    setFuture([]);
  };

  const halfW = design.widthM * 0.5;
  const halfD = design.depthM * 0.5;
  const doorPos = getOpeningWorldPos(design, design.frontDoor);
  const entryZoneCx = doorPos.x + doorPos.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);
  const entryZoneCz = doorPos.z + doorPos.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);

  if (!editingHouse) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3">
      {/* Top Floating Header Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="lc-panel flex items-center gap-2 rounded-2xl px-3.5 py-2">
          <Home size={18} className="text-[var(--lc-accent)]" />
          <span className="text-[15px] font-bold">住宅设计与装修</span>
          <span className="h-4 w-px bg-[var(--lc-border)]" />
          <div className="flex items-center gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-0.5">
            {([
              { id: 'iso', label: '3/4 立体', icon: <Box size={14} /> },
              { id: 'plan', label: '平面俯视', icon: <LayoutGrid size={14} /> },
              { id: 'eye', label: '人眼预览', icon: <Eye size={14} /> },
            ] as Array<{ id: HouseEditorCameraMode; label: string; icon: React.ReactNode }>).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchCamera(m.id)}
                className={`lc-btn flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-semibold ${
                  cameraMode === m.id ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink)] hover:bg-black/5'
                }`}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
          {cameraMode !== 'eye' && (
            <div className="flex items-center gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-0.5">
              {([
                { id: 'hide', label: '切顶', icon: <EyeOff size={13} /> },
                { id: 'cutaway', label: '透视', icon: <Box size={13} /> },
                { id: 'show', label: '屋顶', icon: <Home size={13} /> },
              ] as Array<{ id: RoofDisplayMode; label: string; icon: React.ReactNode }>).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoofMode(r.id)}
                  className={`lc-btn flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-semibold ${
                    roofMode === r.id ? 'bg-[#8a5210] text-white' : 'text-[var(--lc-ink-muted)] hover:bg-black/5'
                  }`}
                >
                  {r.icon}
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lc-panel flex items-center gap-1.5 rounded-2xl px-2.5 py-1.5">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            title="撤销上一步装修"
            className="lc-btn rounded-xl p-1.5 hover:bg-[var(--lc-surface-soft)] disabled:opacity-40"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="重做"
            className="lc-btn rounded-xl p-1.5 hover:bg-[var(--lc-surface-soft)] disabled:opacity-40"
          >
            <Redo2 size={16} />
          </button>
          <span className="mx-1 h-4 w-px bg-[var(--lc-border)]" />
          <button
            type="button"
            disabled={!evaluation.valid}
            title={evaluation.valid ? '将当前户型与装修存为个人蓝图（跨存档复用）' : '请先解决冲突后再保存蓝图'}
            onClick={() => {
              setBpNameInput(`${evaluation.bedroomCount}室${evaluation.bedCapacity}床住宅方案`);
              setSaveBpOpen((v) => !v);
            }}
            className="lc-btn flex items-center gap-1 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-3 py-1.5 text-[13px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)] disabled:opacity-40"
          >
            <BookMarked size={14} />
            存为蓝图
          </button>
          <button
            type="button"
            onClick={() => gameController.closeHouseEditor()}
            className="lc-btn flex items-center gap-1 rounded-xl bg-[var(--lc-surface-soft)] px-3 py-1.5 text-[13px] font-semibold hover:bg-black/10"
          >
            <X size={14} />
            放弃并返回
          </button>
          <button
            type="button"
            disabled={!evaluation.valid}
            title={evaluation.valid ? '保存并应用到城市' : '请先解决入户阻挡或家具重叠问题'}
            onClick={() => gameController.saveHouseDesign(editingHouse.buildingId, design, yawDeg)}
            className="lc-btn flex items-center gap-1 rounded-xl bg-[var(--lc-accent)] px-4 py-1.5 text-[13px] font-bold text-white hover:bg-[var(--lc-accent-hover)] disabled:cursor-not-allowed disabled:bg-gray-400"
          >
            <Check size={15} />
            保存并返回
          </button>
        </div>
      </div>

      {/* Optional Save Blueprint Inline Bar */}
      {saveBpOpen && (
        <div className="pointer-events-auto mt-2 flex items-center justify-end">
          <div className="lc-panel flex items-center gap-2 rounded-2xl px-3.5 py-2 text-[13px]">
            <BookMarked size={15} className="text-[var(--lc-accent)]" />
            <span className="font-semibold">蓝图名称：</span>
            <input
              type="text"
              autoFocus
              maxLength={28}
              value={bpNameInput}
              onChange={(e) => setBpNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && bpNameInput.trim()) {
                  gameController.saveBlueprintFromDesign({
                    name: bpNameInput,
                    baseDefId: buildingDefId === 'house_detached' ? 'house_detached' : 'house_custom',
                    design,
                    defaultYawDeg: yawDeg,
                  });
                  setSaveBpOpen(false);
                } else if (e.key === 'Escape') {
                  setSaveBpOpen(false);
                }
              }}
              className="w-[210px] rounded-lg border border-[var(--lc-border)] bg-white px-2.5 py-1 outline-none focus:border-[var(--lc-accent)]"
            />
            <button
              type="button"
              onClick={() => {
                if (bpNameInput.trim()) {
                  gameController.saveBlueprintFromDesign({
                    name: bpNameInput,
                    baseDefId: buildingDefId === 'house_detached' ? 'house_detached' : 'house_custom',
                    design,
                    defaultYawDeg: yawDeg,
                  });
                }
                setSaveBpOpen(false);
              }}
              className="lc-btn rounded-lg bg-[var(--lc-accent)] px-3 py-1 font-bold text-white"
            >
              保存蓝图
            </button>
            <button
              type="button"
              onClick={() => setSaveBpOpen(false)}
              className="lc-btn rounded-lg p-1 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Main Sides: Left Tool Panel + Right Interactive 2D Floorplan */}
      <div className="mt-3 flex flex-1 items-start justify-between gap-3 overflow-hidden">
        {/* Left Design Tools */}
        {cameraMode !== 'eye' ? (
          <div className="lc-panel lc-scroll pointer-events-auto flex max-h-full w-[300px] flex-col overflow-y-auto rounded-2xl p-3">
            {/* 3 Tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              {([
                { id: 'shell', label: '轮廓屋顶' },
                { id: 'rooms', label: '房间门窗' },
                { id: 'furniture', label: '家具软装' },
              ] as Array<{ id: EditorTab; label: string }>).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`lc-btn rounded-lg py-1.5 text-[13px] font-bold ${
                    tab === t.id ? 'bg-[var(--lc-surface-strong)] text-[var(--lc-accent)] shadow-sm' : 'text-[var(--lc-ink-muted)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'shell' && (
              <div className="mt-3 space-y-3 text-[13px]">
                <div className="space-y-2 rounded-xl bg-[var(--lc-surface-soft)] p-2.5">
                  <div className="font-bold text-[var(--lc-ink)]">拉墙尺寸与朝向</div>
                  <label className="block">
                    <div className="flex justify-between"><span>面宽（东西）</span><span className="tabular-nums font-bold">{design.widthM.toFixed(2)} m</span></div>
                    <input type="range" min={HOUSE_LIMITS.minWidthM} max={maxBounds.maxW} step={0.25} value={design.widthM}
                      onChange={(e) => applyChange({ ...design, widthM: Number(e.target.value) }, false)} className="w-full accent-[var(--lc-accent)]" />
                  </label>
                  <label className="block">
                    <div className="flex justify-between"><span>进深（南北）</span><span className="tabular-nums font-bold">{design.depthM.toFixed(2)} m</span></div>
                    <input type="range" min={HOUSE_LIMITS.minDepthM} max={maxBounds.maxD} step={0.25} value={design.depthM}
                      onChange={(e) => applyChange({ ...design, depthM: Number(e.target.value) }, false)} className="w-full accent-[var(--lc-accent)]" />
                  </label>
                  <label className="block">
                    <div className="flex justify-between"><span>层高</span><span className="tabular-nums font-bold">{design.wallHeightM.toFixed(2)} m</span></div>
                    <input type="range" min={HOUSE_LIMITS.minWallHeightM} max={HOUSE_LIMITS.maxWallHeightM} step={0.1} value={design.wallHeightM}
                      onChange={(e) => applyChange({ ...design, wallHeightM: Number(e.target.value) }, false)} className="w-full accent-[var(--lc-accent)]" />
                  </label>
                  <label className="block">
                    <div className="flex justify-between"><span>房屋朝向（任意角度）</span><span className="tabular-nums font-bold">{Math.round(yawDeg)}°</span></div>
                    <input type="range" min={0} max={359} step={1} value={Math.round(yawDeg)}
                      onChange={(e) => setYawDeg(Number(e.target.value))} className="w-full accent-[var(--lc-accent)]" />
                  </label>
                </div>

                <div>
                  <div className="mb-1.5 font-bold">屋顶造型</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOF_STYLES.map((rs) => (
                      <button
                        key={rs.id}
                        type="button"
                        onClick={() => applyChange({ ...design, roofStyle: rs.id })}
                        className={`lc-btn rounded-xl border px-2.5 py-2 text-left ${
                          design.roofStyle === rs.id
                            ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                            : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        <div className="font-bold">{rs.name}</div>
                        <div className="text-[11px] opacity-80">{rs.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 font-bold">一键配色风格</div>
                  <div className="flex flex-wrap gap-1.5">
                    {DECOR_STYLE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyChange(applyStylePreset(design, p.id))}
                        className={`lc-btn rounded-full border px-2.5 py-1 text-[12px] font-semibold ${
                          design.stylePreset === p.id
                            ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                            : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[var(--lc-border)] pt-2">
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-[var(--lc-ink-muted)]">外墙材质</div>
                    <div className="flex gap-1.5">
                      {EXTERIOR_WALL_MATERIALS.map((m) => (
                        <button key={m.id} type="button" title={m.name} onClick={() => applyChange({ ...design, exteriorWallMat: m.id })}
                          className={`h-6 w-6 rounded-lg border-2 ${design.exteriorWallMat === m.id ? 'border-[var(--lc-accent)] scale-110' : 'border-black/15'}`}
                          style={{ backgroundColor: m.color }} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-[var(--lc-ink-muted)]">屋顶瓦色</div>
                    <div className="flex gap-1.5">
                      {ROOF_MATERIALS.map((m) => (
                        <button key={m.id} type="button" title={m.name} onClick={() => applyChange({ ...design, roofMat: m.id })}
                          className={`h-6 w-6 rounded-lg border-2 ${design.roofMat === m.id ? 'border-[var(--lc-accent)] scale-110' : 'border-black/15'}`}
                          style={{ backgroundColor: m.color }} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-[var(--lc-ink-muted)]">室内墙面</div>
                    <div className="flex gap-1.5">
                      {INTERIOR_WALL_MATERIALS.map((m) => (
                        <button key={m.id} type="button" title={m.name} onClick={() => applyChange({ ...design, interiorWallMat: m.id })}
                          className={`h-6 w-6 rounded-lg border-2 ${design.interiorWallMat === m.id ? 'border-[var(--lc-accent)] scale-110' : 'border-black/15'}`}
                          style={{ backgroundColor: m.color }} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-[var(--lc-ink-muted)]">室内地板</div>
                    <div className="flex gap-1.5">
                      {FLOOR_MATERIALS.map((m) => (
                        <button key={m.id} type="button" title={m.name} onClick={() => applyChange({ ...design, floorMat: m.id })}
                          className={`h-6 w-6 rounded-lg border-2 ${design.floorMat === m.id ? 'border-[var(--lc-accent)] scale-110' : 'border-black/15'}`}
                          style={{ backgroundColor: m.color }} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'rooms' && (
              <div className="mt-3 space-y-3 text-[13px]">
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyChange(addQuickBedroomPartition(design))}
                    className="lc-btn flex items-center justify-center gap-1.5 rounded-xl bg-[var(--lc-accent)] py-2 font-bold text-white hover:bg-[var(--lc-accent-hover)]"
                  >
                    <Plus size={15} />
                    快速隔出卧室（带房门）
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDrawWallMode((v) => !v); setDrawWallStart(null); }}
                    className={`lc-btn flex items-center justify-center gap-1.5 rounded-xl border py-1.5 font-semibold ${
                      drawWallMode
                        ? 'border-[#c98b24] bg-[var(--lc-amber-soft)] text-[#8a5210]'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                    }`}
                  >
                    {drawWallMode ? '点击右侧平面图两点画墙（点击取消）' : '在平面图手画内隔墙'}
                  </button>
                </div>

                {selectedWall && (
                  <div className="space-y-2 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] p-2.5">
                    <div className="flex items-center justify-between font-bold">
                      <span>已选隔墙</span>
                      <button
                        type="button"
                        onClick={() => {
                          applyChange({ ...design, interiorWalls: design.interiorWalls.filter((w) => w.id !== selectedWall.id) });
                          setSelectedItemId(null);
                        }}
                        className="lc-btn rounded-lg p-1 text-[var(--lc-danger)] hover:bg-white/60"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <label className="flex items-center justify-between">
                      <span>留出房门洞口</span>
                      <input
                        type="checkbox"
                        checked={selectedWall.hasDoor}
                        onChange={(e) =>
                          applyChange({
                            ...design,
                            interiorWalls: design.interiorWalls.map((w) =>
                              w.id === selectedWall.id ? { ...w, hasDoor: e.target.checked } : w,
                            ),
                          })
                        }
                      />
                    </label>
                    {selectedWall.hasDoor && (
                      <label className="block">
                        <div className="flex justify-between"><span>房门位置</span><span className="tabular-nums">{Math.round(selectedWall.doorOffsetRatio * 100)}%</span></div>
                        <input
                          type="range" min={0.2} max={0.8} step={0.05}
                          value={selectedWall.doorOffsetRatio}
                          onChange={(e) =>
                            applyChange({
                              ...design,
                              interiorWalls: design.interiorWalls.map((w) =>
                                w.id === selectedWall.id ? { ...w, doorOffsetRatio: Number(e.target.value) } : w,
                              ),
                            }, false)
                          }
                          className="w-full accent-[var(--lc-accent)]"
                        />
                      </label>
                    )}
                  </div>
                )}

                <div className="space-y-2 rounded-xl bg-[var(--lc-surface-soft)] p-2.5">
                  <div className="flex items-center gap-1 font-bold"><DoorOpen size={14} />入户门位置</div>
                  <div className="grid grid-cols-4 gap-1">
                    {WALL_LABELS.map((wl) => (
                      <button
                        key={wl.id}
                        type="button"
                        onClick={() => applyChange({ ...design, frontDoor: { ...design.frontDoor, wall: wl.id, offsetM: 0 } })}
                        className={`lc-btn rounded-lg py-1 text-[12px] font-semibold ${
                          design.frontDoor.wall === wl.id ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        {wl.label}
                      </button>
                    ))}
                  </div>
                  <label className="block">
                    <div className="flex justify-between"><span>门洞偏移</span><span className="tabular-nums">{design.frontDoor.offsetM.toFixed(1)} m</span></div>
                    <input
                      type="range"
                      min={-(design.frontDoor.wall === 'north' || design.frontDoor.wall === 'south' ? halfW : halfD) + 1.1}
                      max={(design.frontDoor.wall === 'north' || design.frontDoor.wall === 'south' ? halfW : halfD) - 1.1}
                      step={0.1}
                      value={design.frontDoor.offsetM}
                      onChange={(e) => applyChange({ ...design, frontDoor: { ...design.frontDoor, offsetM: Number(e.target.value) } }, false)}
                      className="w-full accent-[var(--lc-accent)]"
                    />
                  </label>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[12px] text-[var(--lc-ink-muted)]">采光窗数量：{design.windows.length}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const wall = WALL_LABELS[design.windows.length % 4]!.id;
                        applyChange({
                          ...design,
                          windows: [
                            ...design.windows,
                            {
                              id: makeHouseItemId('win'),
                              wall,
                              offsetM: 0,
                              widthM: 1.4,
                              heightM: 1.25,
                              sillM: 0.9,
                              kind: 'window',
                            },
                          ],
                        });
                      }}
                      className="lc-btn rounded-lg bg-[var(--lc-surface-strong)] px-2 py-0.5 text-[12px] font-semibold text-[var(--lc-accent)]"
                    >
                      + 加窗
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-bold">已识别房间（{evaluation.rooms.length}）</div>
                  {evaluation.rooms.map((rm) => (
                    <div key={rm.id} className="flex items-center justify-between rounded-lg bg-[var(--lc-surface-soft)] px-2.5 py-1.5">
                      <span className="font-semibold">{rm.name}</span>
                      <span className={`tabular-nums text-[12px] ${rm.reachableFromEntry ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-danger)]'}`}>
                        {rm.areaM2}㎡ {rm.reachableFromEntry ? '· 可达' : '· 无门'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'furniture' && (
              <div className="mt-3 space-y-2.5 text-[13px]">
                <div className="flex flex-wrap gap-1">
                  {FURNITURE_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setFurnCat(c.id)}
                      className={`lc-btn rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                        furnCat === c.id ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {FURNITURE_LIST.filter((f) => f.category === furnCat).map((def) => (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => addFurniture(def.id)}
                      className="lc-btn flex flex-col items-start rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-2 text-left hover:border-[var(--lc-accent)]"
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="flex items-center gap-1 font-bold">
                          <span className="h-2.5 w-2.5 rounded-sm border border-black/15" style={{ backgroundColor: def.accentColor }} />
                          {def.name}
                        </span>
                      </div>
                      <div className="mt-0.5 tabular-nums text-[11px] text-[var(--lc-ink-muted)]">
                        ${def.cost}{def.beds > 0 ? ` · ${def.beds}床` : ''} · {def.widthM}×{def.depthM}m
                      </div>
                    </button>
                  ))}
                </div>

                {selectedFurn && (
                  <div className="space-y-2 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] p-2.5">
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1"><Armchair size={14} />{FURNITURE_DEFS[selectedFurn.defId].name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          applyChange({ ...design, furniture: design.furniture.filter((f) => f.id !== selectedFurn.id) });
                          setSelectedItemId(null);
                        }}
                        className="lc-btn rounded-lg p-1 text-[var(--lc-danger)] hover:bg-white/60"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {selectedFurn.addedByResidentName && (
                      <div className="rounded-lg bg-[#fdf6e7] px-2 py-1 text-[11px] font-semibold text-[#854f0f]">
                        ★ 由「{selectedFurn.addedByResidentName}」在 D{selectedFurn.addedDay ?? '?'} 用个人积蓄添置
                        {selectedFurn.memoryNote ? `（${selectedFurn.memoryNote}）` : ''}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyChange({
                          ...design,
                          furniture: design.furniture.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 315) % 360 } : f),
                        })}
                        className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/80 py-1 font-semibold"
                      >
                        <RotateCcw size={13} />-45°
                      </button>
                      <button
                        type="button"
                        onClick={() => applyChange({
                          ...design,
                          furniture: design.furniture.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 45) % 360 } : f),
                        })}
                        className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/80 py-1 font-semibold"
                      >
                        <RotateCw size={13} />+45°
                      </button>
                      <button
                        type="button"
                        onClick={() => applyChange({
                          ...design,
                          furniture: design.furniture.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 90) % 360 } : f),
                        })}
                        className="lc-btn flex-1 rounded-lg bg-white/80 py-1 font-semibold"
                      >
                        +90°
                      </button>
                    </div>
                    <div className="text-[11px] text-[var(--lc-ink-muted)]">在右侧平面图可直接拖拽移动位置</div>
                  </div>
                )}
              </div>
            )}

            {/* Live Evaluation & Valuation Summary */}
            <div className="mt-3 space-y-1.5 border-t border-[var(--lc-border)] pt-2.5 text-[12px]">
              <div className={`flex items-start gap-1.5 rounded-xl p-2 font-semibold ${
                evaluation.valid
                  ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                  : 'bg-[var(--lc-danger-soft)] text-[var(--lc-danger)]'
              }`}>
                {evaluation.valid ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
                <span>
                  {evaluation.valid
                    ? '入户通道畅通，所有房间与家具合法'
                    : evaluation.issues.find((i) => i.severity === 'error')?.message}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 tabular-nums text-[var(--lc-ink)]">
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1">面积 <span className="font-bold">{evaluation.floorAreaM2}㎡</span></div>
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1">户型 <span className="font-bold">{evaluation.bedroomCount}室/{evaluation.bedCapacity}床</span></div>
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1">舒适度 <span className="font-bold">{evaluation.comfortScore}</span></div>
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1">估值 <span className="font-bold">${evaluation.estimatedValue}</span></div>
              </div>
            </div>
          </div>
        ) : (
          <div className="lc-panel-sm pointer-events-auto rounded-2xl px-4 py-2.5 text-[13px] font-medium">
            人眼室内预览 · <span className="font-bold text-[var(--lc-accent)]">WASD</span> 行走（可穿房门），<span className="font-bold text-[var(--lc-accent)]">鼠标拖拽</span>环顾窗外城市
          </div>
        )}

        {/* Right Interactive 2D Floorplan SVG (matches 3D & eye-level identically!) */}
        {cameraMode !== 'eye' && (
          <div className="lc-panel pointer-events-auto flex flex-col rounded-2xl p-3">
            <div className="mb-1.5 flex items-center justify-between text-[13px]">
              <span className="font-bold">交互平面图（与实景同步）</span>
              <span className="tabular-nums text-[11px] text-[var(--lc-ink-muted)]">{design.widthM}×{design.depthM}m</span>
            </div>
            <svg
              ref={svgRef}
              width={svgSize}
              height={svgSize}
              viewBox={`0 0 ${svgSize} ${svgSize}`}
              onPointerDown={onSvgPointerDown}
              onPointerMove={onSvgPointerMove}
              onPointerUp={onSvgPointerUp}
              onPointerLeave={onSvgPointerUp}
              className="select-none rounded-xl border border-[var(--lc-border)] bg-[#f7f2e7]"
              style={{ touchAction: 'none', cursor: drawWallMode ? 'crosshair' : 'default' }}
            >
              {/* Meter grid lines */}
              {Array.from({ length: Math.ceil(design.widthM) + 1 }, (_, i) => {
                const gx = -Math.floor(halfW) + i;
                return <line key={`gx_${gx}`} x1={toSvgX(gx)} y1={toSvgY(-halfD)} x2={toSvgX(gx)} y2={toSvgY(halfD)} stroke="rgba(120,104,78,0.12)" strokeWidth={1} />;
              })}
              {Array.from({ length: Math.ceil(design.depthM) + 1 }, (_, i) => {
                const gz = -Math.floor(halfD) + i;
                return <line key={`gz_${gz}`} x1={toSvgX(-halfW)} y1={toSvgY(gz)} x2={toSvgX(halfW)} y2={toSvgY(gz)} stroke="rgba(120,104,78,0.12)" strokeWidth={1} />;
              })}

              {/* Exterior floor slab */}
              <rect
                x={toSvgX(-halfW)} y={toSvgY(-halfD)}
                width={design.widthM * scale} height={design.depthM * scale}
                fill="#efe6d3" stroke="#5b5040" strokeWidth={3.5} rx={2}
              />

              {/* Entrance clearance zone */}
              <rect
                x={toSvgX(entryZoneCx - 0.52)} y={toSvgY(entryZoneCz - 0.52)}
                width={1.04 * scale} height={1.04 * scale}
                fill={evaluation.entranceClear ? 'rgba(44,163,131,0.18)' : 'rgba(224,79,69,0.28)'}
                stroke={evaluation.entranceClear ? '#2c9e82' : '#d94b45'}
                strokeDasharray="3 2"
                strokeWidth={1.5}
              />

              {/* Room labels */}
              {evaluation.rooms.map((rm) => (
                <g key={rm.id} pointerEvents="none">
                  <text
                    x={toSvgX(rm.centerX)} y={toSvgY(rm.centerZ) - 3}
                    textAnchor="middle" fontSize={10} fontWeight={700}
                    fill={rm.reachableFromEntry ? '#4f4536' : '#c9433b'}
                    stroke="#f7f2e7" strokeWidth={3} style={{ paintOrder: 'stroke' }}
                  >
                    {rm.name}
                  </text>
                  <text
                    x={toSvgX(rm.centerX)} y={toSvgY(rm.centerZ) + 9}
                    textAnchor="middle" fontSize={9} fontWeight={600}
                    fill="#6e614e" stroke="#f7f2e7" strokeWidth={2.5} style={{ paintOrder: 'stroke' }}
                  >
                    {rm.areaM2}㎡
                  </text>
                </g>
              ))}

              {/* Interior partition walls */}
              {design.interiorWalls.map((w) => {
                const isSel = selectedItemId === w.id;
                const isConf = conflictSet.has(w.id);
                const door = getWallDoorSegment(w);
                return (
                  <g key={w.id} onClick={(e) => { e.stopPropagation(); setSelectedItemId(w.id); setTab('rooms'); }} style={{ cursor: 'pointer' }}>
                    <line
                      x1={toSvgX(w.x1)} y1={toSvgY(w.z1)} x2={toSvgX(w.x2)} y2={toSvgY(w.z2)}
                      stroke={isConf ? '#d94b45' : isSel ? '#2c9e82' : '#5e5343'}
                      strokeWidth={Math.max(4, HOUSE_LIMITS.interiorWallThicknessM * scale)}
                    />
                    {door && (
                      <circle cx={toSvgX(door.x)} cy={toSvgY(door.z)} r={Math.max(5, door.len * scale * 0.42)} fill="#f7f2e7" stroke="#2c9e82" strokeWidth={1.5} />
                    )}
                  </g>
                );
              })}

              {/* Front door marker on perimeter */}
              <circle cx={toSvgX(doorPos.x)} cy={toSvgY(doorPos.z)} r={6} fill="#2c9e82" stroke="#fff" strokeWidth={1.5} />

              {/* Windows on perimeter */}
              {design.windows.map((win) => {
                const wp = getOpeningWorldPos(design, win);
                const horiz = win.wall === 'north' || win.wall === 'south';
                const len = win.widthM * scale;
                return (
                  <rect
                    key={win.id}
                    x={toSvgX(wp.x) - (horiz ? len * 0.5 : 2.5)}
                    y={toSvgY(wp.z) - (horiz ? 2.5 : len * 0.5)}
                    width={horiz ? len : 5}
                    height={horiz ? 5 : len}
                    fill="#7cc2d8"
                    stroke="#fff"
                    strokeWidth={0.8}
                  />
                );
              })}

              {/* Furniture items (draggable!) */}
              {design.furniture.map((item) => {
                const def = FURNITURE_DEFS[item.defId];
                const isSel = selectedItemId === item.id;
                const isConf = conflictSet.has(item.id);
                const fw = def.widthM * scale;
                const fd = def.depthM * scale;
                return (
                  <g
                    key={item.id}
                    transform={`translate(${toSvgX(item.x)} ${toSvgY(item.z)}) rotate(${-item.rotDeg})`}
                    style={{ cursor: drawWallMode ? 'crosshair' : 'grab' }}
                    onPointerDown={(e) => {
                      if (drawWallMode) return;
                      e.stopPropagation();
                      svgRef.current?.setPointerCapture(e.pointerId);
                      const p = clientToLocal(e.clientX, e.clientY);
                      setSelectedItemId(item.id);
                      setTab('furniture');
                      dragStateRef.current = {
                        kind: 'furniture',
                        itemId: item.id,
                        offsetX: p.x - item.x,
                        offsetZ: p.z - item.z,
                        snapshot: structuredClone(design),
                      };
                    }}
                  >
                    <rect
                      x={-fw * 0.5} y={-fd * 0.5} width={fw} height={fd} rx={2}
                      fill={isConf ? 'rgba(217,75,69,0.75)' : def.accentColor}
                      fillOpacity={def.walkable ? 0.45 : 0.88}
                      stroke={isConf ? '#9e2621' : isSel ? '#1c6d59' : item.addedByResidentId ? '#c8922d' : '#3a332a'}
                      strokeWidth={isSel || isConf ? 2 : item.addedByResidentId ? 1.6 : 0.8}
                    />
                    {item.addedByResidentId !== undefined && (
                      <circle cx={fw * 0.5 - 3} cy={-fd * 0.5 + 3} r={3} fill="#d4a34a" stroke="#6d4710" strokeWidth={0.6} pointerEvents="none" />
                    )}
                    {!def.wallMounted && !def.walkable && fw >= 26 && fd >= 16 && (
                      <text textAnchor="middle" dominantBaseline="middle" fontSize={8} fontWeight={700} fill="#1f1b16" pointerEvents="none">
                        {def.name.slice(0, 2)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* 4 Exterior Wall Pull Handles */}
              {([
                { side: 'east' as WallSide, x: toSvgX(halfW), y: toSvgY(0), cursor: 'ew-resize' },
                { side: 'west' as WallSide, x: toSvgX(-halfW), y: toSvgY(0), cursor: 'ew-resize' },
                { side: 'south' as WallSide, x: toSvgX(0), y: toSvgY(halfD), cursor: 'ns-resize' },
                { side: 'north' as WallSide, x: toSvgX(0), y: toSvgY(-halfD), cursor: 'ns-resize' },
              ]).map((h) => (
                <circle
                  key={h.side}
                  cx={h.x} cy={h.y} r={6.5}
                  fill="#fffdf8" stroke="#2c9e82" strokeWidth={2.2}
                  style={{ cursor: h.cursor }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    svgRef.current?.setPointerCapture(e.pointerId);
                    dragStateRef.current = { kind: 'wall_stretch', side: h.side, snapshot: structuredClone(design) };
                  }}
                />
              ))}

              {/* In-progress drawn wall start dot */}
              {drawWallStart && (
                <circle cx={toSvgX(drawWallStart.x)} cy={toSvgY(drawWallStart.z)} r={5} fill="#e39b2e" stroke="#fff" strokeWidth={1.5} />
              )}
            </svg>
            <div className="mt-1.5 text-[11px] leading-snug text-[var(--lc-ink-muted)]">
              拖动四边圆点可直接拉墙改尺寸；拖拽家具调整布局；绿框为入户门净空保护区。
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
