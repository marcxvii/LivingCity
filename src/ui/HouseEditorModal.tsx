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
  FlipHorizontal2,
  Home,
  LayoutGrid,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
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
  PORCH_STYLES,
  ROOF_MATERIALS,
  ROOF_STYLES,
  YARD_STYLES,
  type FurnitureCategory,
  type FurnitureDefId,
  type InteriorWallMaterialId,
} from '../content/furniture';
import {
  classifyFootprintShape,
  computeFootprintBounds,
  computeRoofWingRects,
  extrudeFootprintEdgeSegment,
  getFootprintEdges,
  getHouseFootprint,
  moveFootprintEdge,
  moveOpeningWithDraggedWall,
  resolveOpeningOnFootprint,
  type FootprintEdge,
} from '../house/houseFootprint';
import {
  createDefaultUpperFloorBundle,
  getBalconyGeometry,
  getStairGeometry,
} from '../house/houseLevels';
import {
  addQuickBedroomPartition,
  applyStylePreset,
  clampDesignToBounds,
  DECOR_STYLE_PRESETS,
  makeHouseItemId,
  resetDesignToRectangle,
} from '../house/housePresets';
import { mirrorHouseDesign } from '../house/houseTransforms';
import {
  BAY_WINDOW_LIMITS,
  computeAsymmetricRoofGeometry,
  createDefaultBayWindowForEdge,
  moveBayWindowsWithDraggedWall,
  normalizeAsymmetricRoofConfig,
  resolveBayWindowGeometry,
} from '../house/houseShapes';
import { HouseToolsBar, HouseToolsSelectionBar } from './HouseToolsBar';
import { RoomStyleQuickPanel } from './RoomStyleQuickPanel';
import { FirstPersonDecorHud } from './FirstPersonDecorHud';
import {
  ROOM_MOOD_PRESETS,
  applyRoomMoodPreset,
  clearWallFaceOverride,
  computeSmartWallSnap,
  getWallFaceMaterial,
  isSurfaceHost,
  isSurfaceProp,
  makeExteriorWallFaceKey,
  makeInteriorWallFaceKey,
  placePropOnHost,
  setFurnitureColor,
  setWallFaceMaterial,
  syncFurnitureTintAcrossRoom,
  FURNITURE_SWATCH_PALETTES,
} from '../house/roomStyling';
import {
  DEFAULT_DECOR_BRUSH,
  type DecorBrushState,
  type DecorHitTarget,
  type DecorToolMode,
} from '../renderer/firstPersonDecor';
import {
  DEFAULT_SNAP_CONFIG,
  applyGroupMove,
  applyGroupRotate,
  buildWallFromSample,
  cloneHouseDesignSnapshot,
  deleteSelectedFurniture,
  getFloorFurniture,
  getItemsInMarquee,
  previewContinuousFurniture,
  previewContinuousWindow,
  sampleFromFurniture,
  sampleFromWall,
  sampleFromWindow,
  snapWallEndpoint,
  summarizeSelectionCost,
  toggleSelectionId,
  type BuildToolMode,
  type ContinuousFurniturePreview,
  type ContinuousWindowPreview,
  type EyedropperSample,
  type GroupMoveResult,
  type SelectionBox,
  type SnapConfig,
  type SnapGuide,
  type SnapStepM,
} from '../house/houseTools';
import {
  HOUSE_LIMITS,
  type FootprintPoint,
  type HouseBalcony,
  type HouseBayWindow,
  type HouseDesign,
  type HouseStaircase,
  type InteriorWall,
  type StairDirDeg,
  type WallOpening,
  type WallSide,
} from '../house/houseTypes';
import { getOpeningWorldPos, getWallDoorSegment, validateHouseDesign } from '../house/houseValidation';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { HouseEditorCameraMode } from '../renderer/CityRenderer';
import type { RoofDisplayMode } from '../renderer/HouseMeshBuilder';

type EditorTab = 'shell' | 'rooms' | 'furniture' | 'style';

const WALL_LABELS: ReadonlyArray<{ id: WallSide; label: string }> = [
  { id: 'south', label: '南墙' },
  { id: 'north', label: '北墙' },
  { id: 'east', label: '东墙' },
  { id: 'west', label: '西墙' },
];

type DragPreviewState = {
  footprint: FootprintPoint[];
  ok: boolean;
  areaDeltaM2: number;
  costDelta: number;
  entranceClear: boolean;
  error?: string;
  errorX?: number;
  errorZ?: number;
  conflictItemIds: string[];
  nextDesign: HouseDesign;
};

type DragState =
  | null
  | {
      kind: 'furniture';
      anchorId: string;
      dragIds: string[];
      offsetX: number;
      offsetZ: number;
      snapshot: HouseDesign;
      floor: 1 | 2;
    }
  | {
      kind: 'wall_move';
      edge: FootprintEdge;
      basePoly: FootprintPoint[];
      snapshot: HouseDesign;
      baseCost: number;
    }
  | {
      kind: 'wall_wing';
      edge: FootprintEdge;
      startDistM: number;
      endDistM: number;
      basePoly: FootprintPoint[];
      snapshot: HouseDesign;
      baseCost: number;
    }
  | {
      kind: 'window_slide';
      windowId: string;
      edge: FootprintEdge;
      snapshot: HouseDesign;
    };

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
  const [selectedEdgeIndex, setSelectedEdgeIndex] = useState<number | null>(null);
  const [drawWallMode, setDrawWallMode] = useState(false);
  const [drawWallStart, setDrawWallStart] = useState<{ x: number; z: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [dragNotice, setDragNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<HouseDesign[]>([]);
  const [future, setFuture] = useState<HouseDesign[]>([]);
  const [saveBpOpen, setSaveBpOpen] = useState(false);
  const [bpNameInput, setBpNameInput] = useState('');
  const [activeFloor, setActiveFloor] = useState<1 | 2>(1);
  const [pendingConfirm, setPendingConfirm] = useState<
    null | { kind: 'delete_upper' } | { kind: 'remove_last_stair'; stairId: string }
  >(null);
  // `02-19` build tools state
  const [toolMode, setToolMode] = useState<BuildToolMode>('select');
  const [snapConfig, setSnapConfig] = useState<SnapConfig>(DEFAULT_SNAP_CONFIG);
  const [sample, setSample] = useState<EyedropperSample | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [marqueeBox, setMarqueeBox] = useState<SelectionBox | null>(null);
  const [hoverLocal, setHoverLocal] = useState<{ x: number; z: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [groupConflictMsg, setGroupConflictMsg] = useState<string | null>(null);
  const [furnPreview, setFurnPreview] = useState<ContinuousFurniturePreview | null>(null);
  const [winPreview, setWinPreview] = useState<ContinuousWindowPreview | null>(null);
  const [groupPreview, setGroupPreview] = useState<GroupMoveResult | null>(null);
  const [wallCursor, setWallCursor] = useState<{ x: number; z: number } | null>(null);
  // `02-21` room styling & first-person immersive decor state
  const [selectedWallFaceKey, setSelectedWallFaceKey] = useState<string | null>(null);
  const [smartWallSnap, setSmartWallSnap] = useState(true);
  const [uiComplexity, setUiComplexity] = useState<'simple' | 'professional'>('simple');
  const [advParamsOpen, setAdvParamsOpen] = useState(false);
  const [decorBrush, setDecorBrushState] = useState<DecorBrushState>({ ...DEFAULT_DECOR_BRUSH });
  const [fpAim, setFpAim] = useState<{ hit: DecorHitTarget; preview: { valid: boolean; reason?: string } | null }>({
    hit: { kind: 'none' },
    preview: null,
  });
  const [fpWheelOpen, setFpWheelOpen] = useState(false);
  const [fpSimpleHints, setFpSimpleHints] = useState(true);
  const [fpToast, setFpToast] = useState<{ id: number; text: string; canUndo?: boolean } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<DragState>(null);
  const dragPreviewRef = useRef<DragPreviewState | null>(null);
  dragPreviewRef.current = dragPreview;
  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const sampleRef = useRef<EyedropperSample | null>(sample);
  sampleRef.current = sample;
  const snapConfigRef = useRef<SnapConfig>(snapConfig);
  snapConfigRef.current = snapConfig;
  const selectedItemIdsRef = useRef<string[]>(selectedItemIds);
  selectedItemIdsRef.current = selectedItemIds;
  const designRef = useRef(design);
  designRef.current = design;
  const selectedItemIdRef = useRef<string | null>(selectedItemId);
  selectedItemIdRef.current = selectedItemId;
  const cameraModeRef = useRef<HouseEditorCameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const decorBrushRef = useRef<DecorBrushState>(decorBrush);
  decorBrushRef.current = decorBrush;
  const fpWheelOpenRef = useRef(false);
  fpWheelOpenRef.current = fpWheelOpen;
  const smartWallSnapRef = useRef(smartWallSnap);
  smartWallSnapRef.current = smartWallSnap;
  const historyRef = useRef<HouseDesign[]>([]);
  historyRef.current = history;
  const futureRef = useRef<HouseDesign[]>([]);
  futureRef.current = future;
  const drawWallStartRef = useRef<{ x: number; z: number } | null>(drawWallStart);
  drawWallStartRef.current = drawWallStart;
  const groupPreviewRef = useRef<GroupMoveResult | null>(null);
  groupPreviewRef.current = groupPreview;
  const marqueeActiveRef = useRef<{ pointerId: number; startX: number; startZ: number } | null>(null);
  const marqueeBoxRef = useRef<SelectionBox | null>(null);
  marqueeBoxRef.current = marqueeBox;
  const hasUpperFloorRef = useRef(false);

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
  const footprint = useMemo(() => getHouseFootprint(design), [design]);
  const footprintEdges = useMemo(() => getFootprintEdges(footprint), [footprint]);
  const footprintBounds = useMemo(() => computeFootprintBounds(footprint), [footprint]);
  const shapeLabel = useMemo(() => classifyFootprintShape(footprint), [footprint]);
  const isCustomShape = footprint.length > 4;
  const maxHalfW = maxBounds.maxW * 0.5;
  const maxHalfD = maxBounds.maxD * 0.5;

  const hasUpperFloor = Boolean(design.upperFloor);
  const effectiveFloor: 1 | 2 = hasUpperFloor ? activeFloor : 1;
  hasUpperFloorRef.current = hasUpperFloor;
  const effectiveFloorRef = useRef<1 | 2>(1);
  effectiveFloorRef.current = effectiveFloor;
  const upperRoomsSummary = useMemo(() => {
    const u = design.upperFloor;
    if (!u) return { furnCount: 0, beds: 0, stairCount: 0, balconyCount: 0, costDelta: 0 };
    const withoutUpper: HouseDesign = { ...design, upperFloor: undefined, stairs: undefined, balconies: undefined };
    const evWithout = validateHouseDesign(withoutUpper);
    const beds = u.furniture.reduce((s, f) => s + FURNITURE_DEFS[f.defId].beds, 0);
    return {
      furnCount: u.furniture.length,
      beds,
      stairCount: (design.stairs ?? []).length,
      balconyCount: (design.balconies ?? []).length,
      costDelta: Math.round(evWithout.totalDesignCost - evaluation.totalDesignCost),
    };
  }, [design, evaluation.totalDesignCost]);

  // Sync live 3D house preview whenever design, angle, roof mode, floor, selection, or conflicts change
  useEffect(() => {
    if (!editingHouse) return;
    gameController.updateHouseEditorPreview(design, yawDeg, roofMode, {
      selectedItemId,
      conflictItemIds: evaluation.conflictItemIds,
      entranceClear: evaluation.entranceClear,
      activeFloor: hasUpperFloor ? (cameraMode === 'eye' ? 'all' : effectiveFloor) : 'all',
    });
  }, [editingHouse, design, yawDeg, roofMode, selectedItemId, evaluation.conflictItemIds, evaluation.entranceClear, hasUpperFloor, cameraMode, effectiveFloor]);

  // Commit a design change onto workbench undo stack
  const applyChange = (next: HouseDesign, pushUndo = true) => {
    const clamped = clampDesignToBounds(next, maxBounds);
    if (pushUndo) {
      setHistory((h) => [...h.slice(-24), designRef.current]);
      setFuture([]);
    }
    setDesign(clamped);
  };
  const applyChangeRef = useRef(applyChange);
  applyChangeRef.current = applyChange;

  const handleUndo = () => {
    if (historyRef.current.length === 0) return;
    const prev = historyRef.current[historyRef.current.length - 1]!;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [designRef.current, ...f]);
    setDesign(prev);
    setGroupConflictMsg(null);
    setDragNotice('已撤销上一步操作');
  };
  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;

  const handleRedo = () => {
    if (futureRef.current.length === 0) return;
    const next = futureRef.current[0]!;
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, designRef.current]);
    setDesign(next);
    setGroupConflictMsg(null);
    setDragNotice('已重做上一步操作');
  };
  const handleRedoRef = useRef(handleRedo);
  handleRedoRef.current = handleRedo;

  const updateDecorBrush = (patch: Partial<DecorBrushState>) => {
    setDecorBrushState((prev) => {
      const next = { ...prev, ...patch };
      decorBrushRef.current = next;
      return next;
    });
  };

  const switchCamera = (mode: HouseEditorCameraMode) => {
    if (mode === 'eye') {
      setFpToast(null);
      setFpWheelOpen(false);
      setFpAim({ hit: { kind: 'none' }, preview: null });
    } else {
      setFpWheelOpen(false);
      setFpToast(null);
      updateDecorBrush({ pickedItemId: null });
    }
    setCameraMode(mode);
    gameController.setHouseEditorCamera(mode);
  };

  // Keep renderer brush & callbacks in sync with React state (`02-21`)
  useEffect(() => {
    gameController.setDecorBrush(decorBrush);
  }, [decorBrush]);

  useEffect(() => {
    gameController.setDecorCallbacks({
      onAimUpdate: (hit, preview) => {
        setFpAim({ hit, preview });
      },
      onDesignMutated: (nextDesign, toast, nextBrush) => {
        applyChangeRef.current(nextDesign, true);
        if (nextBrush) {
          setDecorBrushState((prev) => ({ ...prev, ...nextBrush }));
        }
        if (toast) {
          setFpToast({ id: Date.now() + Math.random(), text: toast, canUndo: true });
        }
      },
      onPickOrBrushUpdate: (nextBrush, toast) => {
        if (Object.keys(nextBrush).length > 0) {
          setDecorBrushState((prev) => ({ ...prev, ...nextBrush }));
        }
        if (toast) {
          setFpToast({ id: Date.now() + Math.random(), text: toast, canUndo: false });
        }
      },
    });
    return () => gameController.setDecorCallbacks({});
  }, []);

  // First-person decor keyboard shortcuts (active only in eye mode)
  useEffect(() => {
    if (cameraMode !== 'eye') return;
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const wheelModes: DecorToolMode[] = ['paint_wall', 'tint_furn', 'place_furn', 'place_prop', 'eyedropper', 'move'];
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (fpWheelOpenRef.current) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setFpWheelOpen(false);
          return;
        }
        if (decorBrushRef.current.pickedItemId) {
          e.preventDefault();
          e.stopImmediatePropagation();
          updateDecorBrush({ pickedItemId: null });
          setFpToast({ id: Date.now(), text: '已取消拾起，物件留在原位' });
          return;
        }
        return;
      }
      if (e.key === 'Tab' || e.code === 'KeyR') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        setFpWheelOpen((v) => !v);
        return;
      }
      if (!ctrl && /^[1-6]$/.test(e.key)) {
        const idx = Number.parseInt(e.key, 10) - 1;
        const mode = wheelModes[idx];
        if (mode) {
          e.preventDefault();
          e.stopImmediatePropagation();
          updateDecorBrush({ mode, pickedItemId: null });
          setFpWheelOpen(false);
        }
        return;
      }
      if (!ctrl && e.code === 'KeyQ') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        updateDecorBrush({ mode: 'eyedropper', pickedItemId: null });
        setFpWheelOpen(false);
        return;
      }
      if (!ctrl && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const delta = e.code === 'BracketRight' ? 45 : -45;
        updateDecorBrush({ furnRotDeg: ((decorBrushRef.current.furnRotDeg + delta) % 360 + 360) % 360 });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopImmediatePropagation();
        gameController.triggerFirstPersonDecorDelete();
        return;
      }
      if (ctrl && e.code === 'KeyZ') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey) {
          handleRedoRef.current();
          setFpToast({ id: Date.now(), text: '已重做上一步操作' });
        } else {
          handleUndoRef.current();
          setFpToast({ id: Date.now(), text: '已撤销上一步操作' });
        }
        return;
      }
      if (ctrl && e.code === 'KeyY') {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleRedoRef.current();
        setFpToast({ id: Date.now(), text: '已重做上一步操作' });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [cameraMode]);

  const addFurniture = (defId: FurnitureDefId) => {
    const def = FURNITURE_DEFS[defId];
    if (def.category === 'tabletop' || isSurfaceProp(defId)) {
      const list = getFloorFurniture(designRef.current, effectiveFloorRef.current);
      const sel = list.find((f) => f.id === selectedItemIdRef.current);
      const host = sel && isSurfaceHost(sel.defId) ? sel : list.find((f) => isSurfaceHost(f.defId));
      if (!host) {
        setDragNotice('桌面小物需要放在桌面上：先摆一张茶几、书桌、餐桌、橱柜或床头柜吧');
        return;
      }
      const res = placePropOnHost(
        designRef.current,
        effectiveFloorRef.current,
        defId,
        host.id,
        makeHouseItemId('prop'),
      );
      if (!res.ok || !res.nextDesign) {
        setDragNotice(res.reason ?? '这张桌面已经摆满啦');
        return;
      }
      applyChange(res.nextDesign);
      if (res.prop) {
        setSelectedItemId(res.prop.id);
        setSelectedItemIds([res.prop.id]);
        setSample(sampleFromFurniture(res.prop, effectiveFloorRef.current));
      }
      setGroupConflictMsg(null);
      setDragNotice(`已把「${def.name}」摆到「${FURNITURE_DEFS[host.defId].name}」桌面（挪动桌子时会自动跟随）`);
      return;
    }
    if (toolModeRef.current === 'continuous_furniture') {
      // In continuous placement mode, catalog click only updates the brush sample (do not pile at center!)
      setSample({
        kind: 'furniture',
        defId,
        rotDeg: 0,
        floor: effectiveFloorRef.current,
        label: `${def.name} · 0°`,
      });
      setGroupConflictMsg(null);
      setDragNotice(`已切换连放样本为「${def.name}」，点击平面图连续放置（右键或 Esc 退出）`);
      return;
    }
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
    if (effectiveFloor === 2 && design.upperFloor) {
      const ub = computeFootprintBounds(design.upperFloor.footprint);
      const ucx = Math.round(((ub.minX + ub.maxX) * 0.5) * 10) / 10;
      const ucz = Math.round(((ub.minZ + ub.maxZ) * 0.5) * 10) / 10;
      const item = { id, defId, x: ucx, z: ucz, rotDeg: 0 };
      applyChange({
        ...design,
        upperFloor: {
          ...design.upperFloor,
          furniture: [...design.upperFloor.furniture, item],
        },
      });
      setSample(sampleFromFurniture(item, effectiveFloor));
    } else {
      const item = { id, defId, x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10, rotDeg: 0 };
      applyChange({
        ...design,
        furniture: [...design.furniture, item],
      });
      setSample(sampleFromFurniture(item, effectiveFloor));
    }
    setSelectedItemId(id);
    setSelectedItemIds([id]);
    setGroupConflictMsg(null);
  };

  const activeFurnitureList = useMemo(
    () => (effectiveFloor === 2 && design.upperFloor ? design.upperFloor.furniture : design.furniture),
    [design.furniture, design.upperFloor, effectiveFloor],
  );
  const selectedIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectionSummary = useMemo(
    () => summarizeSelectionCost(design, effectiveFloor, selectedIdSet),
    [design, effectiveFloor, selectedIdSet],
  );

  // Keep single selection and multi-selection in sync (wall IDs clear furniture group selection)
  useEffect(() => {
    if (!selectedItemId) {
      setSelectedItemIds((prev) => (prev.length > 0 ? [] : prev));
      return;
    }
    setSelectedItemIds((prev) => {
      if (prev.includes(selectedItemId) && prev.length > 0) return prev;
      return activeFurnitureList.some((f) => f.id === selectedItemId) ? [selectedItemId] : [];
    });
  }, [selectedItemId, activeFurnitureList]);

  const switchFloor = (floor: 1 | 2) => {
    setActiveFloor(floor);
    setSelectedItemId(null);
    setSelectedItemIds([]);
    setGroupConflictMsg(null);
    setFurnPreview(null);
    setWinPreview(null);
    setSnapGuides([]);
    setMarqueeBox(null);
    setWallCursor(null);
    setDrawWallStart(null);
  };

  const clearBuildPreview = () => {
    setFurnPreview(null);
    setWinPreview(null);
    setSnapGuides([]);
    setWallCursor(null);
    setMarqueeBox(null);
    marqueeActiveRef.current = null;
  };

  const handleChangeToolMode = (mode: BuildToolMode) => {
    setToolMode(mode);
    setDrawWallStart(null);
    setWallCursor(null);
    setFurnPreview(null);
    setWinPreview(null);
    setSnapGuides([]);
    setMarqueeBox(null);
    setGroupConflictMsg(null);
    marqueeActiveRef.current = null;
    if (mode !== 'select') {
      setDrawWallMode(false);
      setSelectedEdgeIndex(null);
    }
  };

  const handleRotateSample = () => {
    const s = sampleRef.current;
    if (!s || s.kind !== 'furniture') return;
    const nextRot = (s.rotDeg + 45) % 360;
    const next: EyedropperSample = {
      ...s,
      rotDeg: nextRot,
      label: `${FURNITURE_DEFS[s.defId].name} · ${nextRot}°`,
    };
    setSample(next);
  };

  const handleRotateGroup = (deltaDeg: number) => {
    const ids = selectedItemIdsRef.current;
    if (ids.length === 0) return;
    const res = applyGroupRotate(designRef.current, effectiveFloorRef.current, new Set(ids), deltaDeg);
    if (res.ok) {
      applyChange(res.nextDesign);
      setGroupConflictMsg(null);
    } else {
      const msg = res.reason ?? '旋转后与墙体或其他家具冲突，已整组取消';
      setGroupConflictMsg(msg);
      setDragNotice(msg);
    }
  };

  const handleDeleteGroup = () => {
    const ids = selectedItemIdsRef.current;
    if (ids.length === 0) return;
    const res = deleteSelectedFurniture(designRef.current, effectiveFloorRef.current, new Set(ids));
    if (res.deletedCount > 0) {
      applyChange(res.nextDesign);
      setSelectedItemId(null);
      setSelectedItemIds([]);
      setGroupConflictMsg(null);
      setDragNotice(`已删除 ${res.deletedCount} 件家具（可点撤销恢复数量与费用）`);
    }
  };

  const handleClearSelection = () => {
    setSelectedItemId(null);
    setSelectedItemIds([]);
    setGroupConflictMsg(null);
    setMarqueeBox(null);
  };

  const handleSampleSelected = () => {
    const ids = selectedItemIdsRef.current;
    if (ids.length !== 1) return;
    const item = getFloorFurniture(designRef.current, effectiveFloorRef.current).find((f) => f.id === ids[0]);
    if (!item) return;
    setSample(sampleFromFurniture(item, effectiveFloorRef.current));
    setFurnCat(FURNITURE_DEFS[item.defId].category);
    setToolMode('continuous_furniture');
    setGroupConflictMsg(null);
    setDragNotice(`已取样「${FURNITURE_DEFS[item.defId].name}」，点击平面图连续放置（右键或 Esc 退出）`);
  };

  const findNearestFootprintEdge = (x: number, z: number, maxDistM = 0.55): FootprintEdge | null => {
    let best: FootprintEdge | null = null;
    let bestD = maxDistM;
    for (const edge of footprintEdges) {
      const dx = edge.x2 - edge.x1;
      const dz = edge.z2 - edge.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((x - edge.x1) * dx + (z - edge.z1) * dz) / len2));
      const px = edge.x1 + t * dx;
      const pz = edge.z1 + t * dz;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) {
        bestD = d;
        best = edge;
      }
    }
    return best;
  };
  const selectedFurn = useMemo(
    () => activeFurnitureList.find((f) => f.id === selectedItemId) ?? null,
    [activeFurnitureList, selectedItemId],
  );
  const updateActiveFurniture = (fn: (list: HouseDesign['furniture']) => HouseDesign['furniture']) => {
    if (effectiveFloor === 2 && design.upperFloor) {
      applyChange({ ...design, upperFloor: { ...design.upperFloor, furniture: fn(design.upperFloor.furniture) } });
    } else {
      applyChange({ ...design, furniture: fn(design.furniture) });
    }
  };
  const selectedWall = useMemo(
    () => design.interiorWalls.find((w) => w.id === selectedItemId) ?? null,
    [design.interiorWalls, selectedItemId],
  );

  // `02-21` room styling handlers
  const handleApplyMoodPreset = (presetId: string) => {
    const next = applyRoomMoodPreset(designRef.current, presetId, effectiveFloorRef.current);
    applyChange(next);
    const preset = ROOM_MOOD_PRESETS.find((p) => p.id === presetId);
    setDragNotice(`已应用「${preset?.name ?? presetId}」整屋氛围（可随时撤销）`);
  };
  const handleSetWallFaceMaterial = (faceKey: string, matId: InteriorWallMaterialId) => {
    applyChange(setWallFaceMaterial(designRef.current, faceKey, matId, effectiveFloorRef.current));
  };
  const handleResetWallFaceMaterial = (faceKey: string) => {
    applyChange(clearWallFaceOverride(designRef.current, faceKey, effectiveFloorRef.current));
  };
  const handleSetFurnitureColor = (itemId: string, hex: string | undefined) => {
    applyChange(setFurnitureColor(designRef.current, effectiveFloorRef.current, itemId, hex));
  };
  const handleSyncFurnitureColor = (defId: FurnitureDefId, hex: string | undefined) => {
    applyChange(syncFurnitureTintAcrossRoom(designRef.current, effectiveFloorRef.current, defId, hex));
  };
  const handleAddTabletopProp = (hostId: string, propDefId: FurnitureDefId) => {
    const res = placePropOnHost(
      designRef.current,
      effectiveFloorRef.current,
      propDefId,
      hostId,
      makeHouseItemId('prop'),
    );
    if (!res.ok || !res.nextDesign) {
      setDragNotice(res.reason ?? '桌面暂时放不下更多小物');
      return;
    }
    applyChange(res.nextDesign);
    if (res.prop) setSelectedItemId(res.prop.id);
    setDragNotice(`已添加「${FURNITURE_DEFS[propDefId].name}」，挪动桌子时会自动跟随`);
  };
  const handleRemoveProp = (propId: string) => {
    const list = getFloorFurniture(designRef.current, effectiveFloorRef.current).filter((f) => f.id !== propId);
    applyChange(
      effectiveFloorRef.current === 2 && designRef.current.upperFloor
        ? { ...designRef.current, upperFloor: { ...designRef.current.upperFloor, furniture: list } }
        : { ...designRef.current, furniture: list },
    );
    if (selectedItemIdRef.current === propId) setSelectedItemId(null);
  };

  const handleAddUpperFloor = () => {
    const bundle = createDefaultUpperFloorBundle(design, makeHouseItemId);
    applyChange({
      ...design,
      upperFloor: bundle.upperFloor,
      stairs: bundle.stairs,
      balconies: bundle.balconies,
    });
    switchFloor(2);
    setDragNotice('已添加局部二层、室内楼梯与观景阳台（可随时撤销或切换楼层）');
  };

  const handleConfirmDeleteUpperFloor = () => {
    applyChange({
      ...design,
      upperFloor: undefined,
      stairs: undefined,
      balconies: undefined,
    });
    switchFloor(1);
    setPendingConfirm(null);
    setDragNotice('已删除二层，点击「撤销」可完整恢复二层、楼梯、阳台与家具');
  };

  const handleUpdateStair = (id: string, patch: Partial<HouseStaircase>) => {
    const next = (design.stairs ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s));
    applyChange({ ...design, stairs: next });
  };

  const handleRequestRemoveStair = (stairId: string) => {
    const list = design.stairs ?? [];
    if (design.upperFloor && list.length <= 1) {
      setPendingConfirm({ kind: 'remove_last_stair', stairId });
      return;
    }
    applyChange({ ...design, stairs: list.filter((s) => s.id !== stairId) });
  };

  const handleAddBalcony = () => {
    if (!design.upperFloor) return;
    const ub = computeFootprintBounds(design.upperFloor.footprint);
    const id = makeHouseItemId('balc');
    const wall: WallSide = (design.balconies ?? []).some((b) => b.wall === 'south') ? 'east' : 'south';
    const newB: HouseBalcony = wall === 'south'
      ? { id, wall, localX: Math.round(((ub.minX + ub.maxX) * 0.5) * 4) / 4, localZ: ub.maxZ, widthM: Math.min(3.0, Math.max(2.0, ub.widthM * 0.5)), depthM: 1.5, doorWidthM: 1.15, hasPlanters: true }
      : { id, wall, localX: ub.maxX, localZ: Math.round(((ub.minZ + ub.maxZ) * 0.5) * 4) / 4, widthM: Math.min(2.8, Math.max(2.0, ub.depthM * 0.5)), depthM: 1.4, doorWidthM: 1.1, hasPlanters: true };
    applyChange({ ...design, balconies: [...(design.balconies ?? []), newB] });
  };

  const handleUpdateBalcony = (id: string, patch: Partial<HouseBalcony>) => {
    applyChange({
      ...design,
      balconies: (design.balconies ?? []).map((b) => {
        if (b.id !== id) return b;
        const merged = { ...b, ...patch };
        if (patch.wall && design.upperFloor) {
          const ub = computeFootprintBounds(design.upperFloor.footprint);
          merged.localX = patch.wall === 'east' ? ub.maxX : patch.wall === 'west' ? ub.minX : Math.round(((ub.minX + ub.maxX) * 0.5) * 4) / 4;
          merged.localZ = patch.wall === 'south' ? ub.maxZ : patch.wall === 'north' ? ub.minZ : Math.round(((ub.minZ + ub.maxZ) * 0.5) * 4) / 4;
        }
        return merged;
      }),
    });
  };

  // Convert SVG client coordinates to local house meters with generous drag headroom around lot bounds
  const svgSize = 312;
  const padPx = 28;
  const spanM = useMemo(
    () => Math.max(maxBounds.maxW, maxBounds.maxD, footprintBounds.widthM + 1.5, footprintBounds.depthM + 1.5, 9.5),
    [maxBounds.maxW, maxBounds.maxD, footprintBounds.widthM, footprintBounds.depthM],
  );
  const scale = useMemo(() => (svgSize - padPx * 2) / spanM, [spanM]);

  const toSvgX = (lx: number) => svgSize * 0.5 + lx * scale;
  const toSvgY = (lz: number) => svgSize * 0.5 + lz * scale;
  const clientToLocal = (clientX: number, clientY: number): { x: number; z: number } => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, z: 0 };
    const sx = ((clientX - rect.left) / rect.width) * svgSize;
    const sy = ((clientY - rect.top) / rect.height) * svgSize;
    return { x: (sx - svgSize * 0.5) / scale, z: (sy - svgSize * 0.5) / scale };
  };

  const evaluateFootprintDrag = (
    snapshot: HouseDesign,
    basePoly: FootprintPoint[],
    movedEdge: FootprintEdge | null,
    deltaM: number,
    baseCost: number,
    dragResult: ReturnType<typeof moveFootprintEdge>,
    splitRange?: { startDistM: number; endDistM: number },
  ): DragPreviewState => {
    const b = dragResult.bounds;
    const nextPoly = dragResult.footprint;
    const applyOpeningMove = (o: WallOpening): WallOpening =>
      movedEdge && Math.abs(deltaM) > 1e-4
        ? moveOpeningWithDraggedWall(basePoly, nextPoly, o, movedEdge, deltaM, splitRange)
        : o;
    const nextBayWindows =
      movedEdge && Math.abs(deltaM) > 1e-4
        ? moveBayWindowsWithDraggedWall(basePoly, nextPoly, snapshot.bayWindows, movedEdge, deltaM, splitRange)
        : snapshot.bayWindows;
    const nextDesign: HouseDesign = {
      ...snapshot,
      footprint: nextPoly.length > 4 ? nextPoly : undefined,
      widthM: b.widthM,
      depthM: b.depthM,
      frontDoor: applyOpeningMove(snapshot.frontDoor),
      windows: snapshot.windows.map(applyOpeningMove),
      ...(nextBayWindows !== undefined ? { bayWindows: nextBayWindows } : {}),
    };
    const nextEv = validateHouseDesign(nextDesign);
    const firstErr = nextEv.issues.find((i) => i.severity === 'error');
    const ok = dragResult.ok && nextEv.valid;
    return {
      footprint: nextPoly,
      ok,
      areaDeltaM2: dragResult.areaDeltaM2,
      costDelta: Math.round(nextEv.totalDesignCost - baseCost),
      entranceClear: nextEv.entranceClear,
      error: !dragResult.ok ? dragResult.error : firstErr?.message,
      errorX: !dragResult.ok ? dragResult.errorX : firstErr?.x,
      errorZ: !dragResult.ok ? dragResult.errorZ : firstErr?.z,
      conflictItemIds: nextEv.conflictItemIds,
      nextDesign,
    };
  };

  const cancelActiveDrag = () => {
    const ds = dragStateRef.current;
    if (!ds) return;
    if (ds.kind === 'furniture' || ds.kind === 'window_slide') {
      setDesign(ds.snapshot);
    }
    dragStateRef.current = null;
    groupPreviewRef.current = null;
    setDragPreview(null);
    setGroupPreview(null);
    setSnapGuides([]);
    setDragNotice('已取消本次拖拽，原有布局与家具均未改变');
  };

  const onSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 2) {
      e.preventDefault();
      if (toolModeRef.current !== 'select') {
        setToolMode('select');
        setDrawWallStart(null);
        clearBuildPreview();
        return;
      }
      if (drawWallMode) {
        setDrawWallMode(false);
        setDrawWallStart(null);
        setSnapGuides([]);
        return;
      }
      cancelActiveDrag();
      return;
    }
    if (e.button !== 0) return;
    const p = clientToLocal(e.clientX, e.clientY);
    const mode = toolModeRef.current;

    if (mode === 'eyedropper') return;

    if (mode === 'continuous_furniture') {
      const s = sampleRef.current;
      if (!s || s.kind !== 'furniture') {
        setDragNotice('请先用取样工具点击一件家具，或在家具目录选择样本');
        return;
      }
      const preview = previewContinuousFurniture(
        design,
        effectiveFloor,
        s,
        p.x,
        p.z,
        makeHouseItemId('furn'),
        snapConfigRef.current,
      );
      if (preview.ok) {
        applyChange(preview.nextDesign);
        setGroupConflictMsg(null);
        setDragNotice(null);
          const nextPreview = previewContinuousFurniture(
          preview.nextDesign,
          effectiveFloor,
          s,
          p.x,
          p.z,
          '__continuous_preview__',
          snapConfigRef.current,
        );
        setFurnPreview(nextPreview);
        setSnapGuides(nextPreview.snapGuides);
      } else {
        setFurnPreview(preview);
        setSnapGuides(preview.snapGuides);
        setDragNotice(preview.reason ?? '此处无法放置该家具（与墙体或其他家具冲突）');
      }
      return;
    }

    if (mode === 'continuous_wall') {
      const start = drawWallStartRef.current;
      const snapped = snapWallEndpoint(design, p.x, p.z, snapConfigRef.current, maxHalfW, maxHalfD);
      if (!start) {
        setDrawWallStart({ x: snapped.x, z: snapped.z });
        setSnapGuides(snapped.guides);
        setWallCursor(null);
        setDragNotice('已定起点，再点终点完成这段隔墙（右键或 Esc 退出）');
      } else {
        const ws = sampleRef.current?.kind === 'wall' ? sampleRef.current : null;
        const wall = buildWallFromSample(start, { x: snapped.x, z: snapped.z }, ws, makeHouseItemId('wall'));
        if (!wall) {
          setDragNotice('内隔墙至少需要 1.2 米，请点更远的位置（右键或 Esc 退出）');
          setSnapGuides(snapped.guides);
          return;
        }
        applyChange({ ...design, interiorWalls: [...design.interiorWalls, wall] });
        setDrawWallStart(null);
        setWallCursor(null);
        setSnapGuides(snapped.guides);
        setDragNotice('已建好隔墙，可继续点两处画下一段（右键或 Esc 退出）');
      }
      return;
    }

    if (mode === 'continuous_window') {
      const ws = sampleRef.current?.kind === 'window' ? sampleRef.current : null;
      if (!ws) {
        setDragNotice('请先用取样工具点击一扇窗户');
        return;
      }
      const edge = findNearestFootprintEdge(p.x, p.z, 0.6);
      if (!edge) {
        setDragNotice('请点击外墙线段来连续加窗');
        return;
      }
      const preview = previewContinuousWindow(
        design,
        edge,
        ws,
        p.x,
        p.z,
        makeHouseItemId('win'),
        snapConfigRef.current,
      );
      if (preview.ok) {
        applyChange(preview.nextDesign);
        setDragNotice(null);
        setWinPreview(null);
      } else {
        setWinPreview(preview);
        setDragNotice(preview.reason ?? '此处无法加窗（与现有门窗重叠或墙段过短）');
      }
      return;
    }

    if (drawWallMode) {
      const snapX = Math.max(-maxHalfW, Math.min(maxHalfW, Math.round(p.x * 2) / 2));
      const snapZ = Math.max(-maxHalfD, Math.min(maxHalfD, Math.round(p.z * 2) / 2));
      if (!drawWallStart) {
        setDrawWallStart({ x: snapX, z: snapZ });
      } else {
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
      return;
    }

    // Select mode: blank-area drag starts marquee multi-selection
    setSelectedEdgeIndex(null);
    setGroupConflictMsg(null);
    svgRef.current?.setPointerCapture(e.pointerId);
    marqueeActiveRef.current = { pointerId: e.pointerId, startX: p.x, startZ: p.z };
    setMarqueeBox({ x0: p.x, z0: p.z, x1: p.x, z1: p.z });
  };

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (!drag) {
      const p = clientToLocal(e.clientX, e.clientY);
      setHoverLocal({ x: p.x, z: p.z });
      const mq = marqueeActiveRef.current;
      if (mq) {
        setMarqueeBox({ x0: mq.startX, z0: mq.startZ, x1: p.x, z1: p.z });
        return;
      }
      const mode = toolModeRef.current;
      if (mode === 'continuous_furniture') {
        const s = sampleRef.current;
        if (s && s.kind === 'furniture') {
          const preview = previewContinuousFurniture(
            design,
            effectiveFloor,
            s,
            p.x,
            p.z,
            '__continuous_preview__',
            snapConfigRef.current,
          );
          setFurnPreview(preview);
          setSnapGuides(preview.snapGuides);
        }
        return;
      }
      if (mode === 'continuous_window') {
        const ws = sampleRef.current;
        if (ws && ws.kind === 'window') {
          const edge = findNearestFootprintEdge(p.x, p.z, 0.6);
          if (edge) {
            setWinPreview(
              previewContinuousWindow(
                design,
                edge,
                ws,
                p.x,
                p.z,
                '__window_preview__',
                snapConfigRef.current,
              ),
            );
          } else {
            setWinPreview(null);
          }
        }
        return;
      }
      if (mode === 'continuous_wall') {
        const snapped = snapWallEndpoint(design, p.x, p.z, snapConfigRef.current, maxHalfW, maxHalfD);
        setSnapGuides(snapped.guides);
        if (drawWallStartRef.current) {
          setWallCursor({ x: snapped.x, z: snapped.z });
        }
        return;
      }
      if (mode === 'eyedropper') {
        setSnapGuides([]);
      }
      return;
    }
    const p = clientToLocal(e.clientX, e.clientY);
    setHoverLocal({ x: p.x, z: p.z });
    if (drag.kind === 'furniture') {
      const anchor = getFloorFurniture(drag.snapshot, drag.floor).find((it) => it.id === drag.anchorId);
      if (!anchor) return;
      const rawX = p.x - drag.offsetX;
      const rawZ = p.z - drag.offsetZ;
      let res = applyGroupMove(
        drag.snapshot,
        drag.floor,
        new Set(drag.dragIds),
        rawX - anchor.x,
        rawZ - anchor.z,
        snapConfigRef.current,
        drag.anchorId,
      );
      if (
        drag.dragIds.length === 1 &&
        smartWallSnapRef.current &&
        !snapConfigRef.current.freeMoveBypass &&
        !isSurfaceProp(anchor.defId) &&
        FURNITURE_DEFS[anchor.defId]?.wallAlign
      ) {
        const snap = computeSmartWallSnap(drag.snapshot, drag.floor, anchor.defId, rawX, rawZ, anchor.rotDeg, 0.78);
        if (snap.snappedToWall) {
          const snappedMove = applyGroupMove(
            drag.snapshot,
            drag.floor,
            new Set(drag.dragIds),
            snap.x - anchor.x,
            snap.z - anchor.z,
            snapConfigRef.current,
            drag.anchorId,
          );
          if (snappedMove.ok) {
            let nextDesign = snappedMove.nextDesign;
            let deltaRot = snap.rotDeg - anchor.rotDeg;
            deltaRot = ((deltaRot + 540) % 360) - 180;
            if (Math.abs(deltaRot) > 0.05) {
              const rotRes = applyGroupRotate(nextDesign, drag.floor, new Set(drag.dragIds), deltaRot);
              if (rotRes.ok) nextDesign = rotRes.nextDesign;
            }
            res = {
              ...snappedMove,
              nextDesign,
              previewDesign: nextDesign,
              snapGuides: [
                { axis: 'x', pos: snap.x, from: snap.z - 0.4, to: snap.z + 0.4, kind: 'wall' },
                { axis: 'z', pos: snap.z, from: snap.x - 0.4, to: snap.x + 0.4, kind: 'wall' },
              ],
              snappedTo: 'wall',
            };
          }
        }
      }
      groupPreviewRef.current = res;
      setGroupPreview(res);
      setSnapGuides(res.snapGuides);
      setGroupConflictMsg(res.ok ? null : res.reason ?? '组内有家具与内隔墙或其他家具冲突');
    } else if (drag.kind === 'wall_move') {
      const rawDelta = (p.x - drag.edge.midX) * drag.edge.outNx + (p.z - drag.edge.midZ) * drag.edge.outNz;
      const deltaM = Math.round(rawDelta * 4) / 4;
      const res = moveFootprintEdge(drag.basePoly, drag.edge.index, deltaM, { maxHalfW, maxHalfD });
      setDragPreview(evaluateFootprintDrag(drag.snapshot, drag.basePoly, drag.edge, deltaM, drag.baseCost, res));
    } else if (drag.kind === 'wall_wing') {
      const rawDelta = (p.x - drag.edge.midX) * drag.edge.outNx + (p.z - drag.edge.midZ) * drag.edge.outNz;
      const deltaM = Math.round(rawDelta * 4) / 4;
      const res = extrudeFootprintEdgeSegment(
        drag.basePoly,
        drag.edge.index,
        drag.startDistM,
        drag.endDistM,
        deltaM,
        { maxHalfW, maxHalfD },
      );
      setDragPreview(
        evaluateFootprintDrag(drag.snapshot, drag.basePoly, drag.edge, deltaM, drag.baseCost, res, {
          startDistM: drag.startDistM,
          endDistM: drag.endDistM,
        }),
      );
    } else if (drag.kind === 'window_slide') {
      const edge = drag.edge;
      const ux = (edge.x2 - edge.x1) / edge.length;
      const uz = (edge.z2 - edge.z1) / edge.length;
      const win = drag.snapshot.windows.find((w) => w.id === drag.windowId);
      if (!win) return;
      const along = (p.x - edge.midX) * ux + (p.z - edge.midZ) * uz;
      const maxOff = Math.max(0, edge.length * 0.5 - win.widthM * 0.5 - 0.18);
      const clampedAlong = Math.max(-maxOff, Math.min(maxOff, Math.round(along * 10) / 10));
      const nx = Math.round((edge.midX + ux * clampedAlong) * 100) / 100;
      const nz = Math.round((edge.midZ + uz * clampedAlong) * 100) / 100;
      setDesign((prev) => ({
        ...prev,
        windows: prev.windows.map((w) =>
          w.id === drag.windowId ? { ...w, wall: edge.side, localX: nx, localZ: nz } : w,
        ),
      }));
    }
  };

  const onSvgPointerUp = () => {
    if (marqueeActiveRef.current && !dragStateRef.current) {
      marqueeActiveRef.current = null;
      const box = marqueeBoxRef.current;
      if (
        box &&
        Math.abs(box.x1 - box.x0) > 0.2 &&
        Math.abs(box.z1 - box.z0) > 0.2
      ) {
        const ids = getItemsInMarquee(design, effectiveFloor, box);
        setSelectedItemIds(ids);
        setSelectedItemId(ids[0] ?? null);
        setGroupConflictMsg(null);
        if (ids.length > 0) setDragNotice(`框选 ${ids.length} 件家具，可整组拖动、旋转或删除`);
      } else {
        setSelectedItemId(null);
        setSelectedItemIds([]);
      }
      setMarqueeBox(null);
      return;
    }
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (drag.kind === 'wall_move' || drag.kind === 'wall_wing') {
      const pv = dragPreviewRef.current;
      setDragPreview(null);
      setSnapGuides([]);
      if (pv) {
        if (pv.ok) {
          setHistory((h) => [...h.slice(-24), drag.snapshot]);
          setFuture([]);
          setDesign(pv.nextDesign);
          setDragNotice(null);
        } else {
          setDragNotice(pv.error ?? '当前位置无法完成外墙塑形，已保留原状');
        }
      }
      return;
    }
    if (drag.kind === 'furniture') {
      const res = groupPreviewRef.current;
      groupPreviewRef.current = null;
      setGroupPreview(null);
      setSnapGuides([]);
      if (!res) {
        setDesign(drag.snapshot);
        return;
      }
      if (!res.ok) {
        setDesign(drag.snapshot);
        const baseMsg = res.reason ?? `组内有 ${res.conflictCount} 件家具与内隔墙冲突`;
        const msg = baseMsg.includes('取消') ? baseMsg : `${baseMsg}，已整组取消`;
        setGroupConflictMsg(msg);
        setDragNotice(msg);
        return;
      }
      if (res.appliedDeltaX !== 0 || res.appliedDeltaZ !== 0) {
        setHistory((h) => [...h.slice(-24), drag.snapshot]);
        setFuture([]);
        setDesign(clampDesignToBounds(res.nextDesign, maxBounds));
        setGroupConflictMsg(null);
        setDragNotice(null);
      } else {
        setDesign(drag.snapshot);
        setGroupConflictMsg(null);
      }
      return;
    }
    setHistory((h) => [...h.slice(-24), drag.snapshot]);
    setFuture([]);
    setGroupConflictMsg(null);
  };

  const handleRotateGroupRef = useRef(handleRotateGroup);
  handleRotateGroupRef.current = handleRotateGroup;

  useEffect(() => {
    const setAlt = (active: boolean) => {
      setSnapConfig((c) => (c.freeMoveBypass === active ? c : { ...c, freeMoveBypass: active }));
    };
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setAlt(true);
        return;
      }
      if (cameraModeRef.current === 'eye') return;
      if (isTypingTarget(e.target)) return;
      if (e.key === 'Escape') {
        const ds = dragStateRef.current;
        if (ds) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          if (ds.kind === 'furniture' || ds.kind === 'window_slide') {
            setDesign(ds.snapshot);
          }
          dragStateRef.current = null;
          groupPreviewRef.current = null;
          setDragPreview(null);
          setGroupPreview(null);
          setSnapGuides([]);
          setGroupConflictMsg(null);
          setDragNotice('已取消本次拖拽，原有布局与家具均未改变');
          return;
        }
        if (marqueeActiveRef.current) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          marqueeActiveRef.current = null;
          setMarqueeBox(null);
          return;
        }
        const mode = toolModeRef.current;
        if (mode === 'eyedropper' || mode.startsWith('continuous_') || drawWallStartRef.current || drawWallMode) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setToolMode('select');
          setDrawWallMode(false);
          setDrawWallStart(null);
          clearBuildPreview();
          setGroupConflictMsg(null);
          setDragNotice(null);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'i') {
        e.preventDefault();
        setToolMode((prev) => (prev === 'eyedropper' ? 'select' : 'eyedropper'));
        setDrawWallStart(null);
        clearBuildPreview();
        return;
      }
      if (key === 'r') {
        e.preventDefault();
        const s = sampleRef.current;
        if (s && s.kind === 'furniture') {
          const nextRot = (s.rotDeg + 45) % 360;
          setSample({ ...s, rotDeg: nextRot, label: `${FURNITURE_DEFS[s.defId].name} · ${nextRot}°` });
        } else {
          handleRotateGroupRef.current(45);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(false);
    };
    const onBlur = () => setAlt(false);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [drawWallMode]);

  const doorPos = getOpeningWorldPos(design, design.frontDoor);
  const entryZoneCx = doorPos.x + doorPos.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);
  const entryZoneCz = doorPos.z + doorPos.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);
  const selectedEdge = selectedEdgeIndex !== null ? footprintEdges[selectedEdgeIndex] ?? null : null;
  const asymCfg = normalizeAsymmetricRoofConfig(design.roofConfig);
  const updateBayWindow = (bayId: string, patch: Partial<HouseBayWindow>, pushUndo = true) => {
    applyChange(
      {
        ...design,
        bayWindows: (design.bayWindows ?? []).map((bay) => (bay.id === bayId ? { ...bay, ...patch } : bay)),
      },
      pushUndo,
    );
  };
  const updateRoofConfig = (
    patch: Partial<NonNullable<HouseDesign['roofConfig']>>,
    pushUndo = false,
  ) => {
    applyChange(
      { ...design, roofConfig: { ...normalizeAsymmetricRoofConfig(design.roofConfig), ...patch } },
      pushUndo,
    );
  };
  const wallFaceEdges = useMemo(
    () => getFootprintEdges(effectiveFloor === 2 && design.upperFloor ? design.upperFloor.footprint : footprint),
    [design, effectiveFloor, footprint],
  );
  const activeInteriorWalls = effectiveFloor === 2 && design.upperFloor ? design.upperFloor.interiorWalls : design.interiorWalls;
  const displayFurnitureList = groupPreview
    ? getFloorFurniture(groupPreview.previewDesign, effectiveFloor)
    : activeFurnitureList;
  const furnPreviewItem = furnPreview
    ? getFloorFurniture(furnPreview.previewDesign, effectiveFloor).slice(-1)[0] ?? null
    : null;
  const winPreviewResolved = winPreview
    ? resolveOpeningOnFootprint(winPreview.previewDesign, winPreview.window)
    : null;

  if (!editingHouse) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3">
      {/* Top Floating Header Bar */}
      <div className={`pointer-events-auto flex flex-wrap items-center justify-between gap-2 ${cameraMode === 'eye' ? 'hidden' : ''}`}>
        <div className="lc-panel flex items-center gap-2 rounded-2xl px-3.5 py-2">
          <Home size={18} className="text-[var(--lc-accent)]" />
          <span className="text-[15px] font-bold">住宅设计与装修</span>
          <span className="h-4 w-px bg-[var(--lc-border)]" />
          <div className="flex items-center gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-0.5">
            {([
              { id: 'iso', label: '3/4 立体', icon: <Box size={14} /> },
              { id: 'plan', label: '平面俯视', icon: <LayoutGrid size={14} /> },
              { id: 'eye', label: '沉浸装修', icon: <Eye size={14} /> },
            ] as Array<{ id: HouseEditorCameraMode; label: string; icon: React.ReactNode }>).map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`camera-mode-${m.id}-btn`}
                onClick={() => switchCamera(m.id)}
                className={`lc-btn flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-semibold ${
                  cameraMode === m.id ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink)] hover:bg-black/5'
                }`}
              >
                {m.icon}
                {m.label}
                {m.id === 'eye' && <span className="sr-only">人眼预览</span>}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="ui-complexity-toggle"
            onClick={() => setUiComplexity((v) => (v === 'simple' ? 'professional' : 'simple'))}
            title="切换精简 / 专业界面：精简隐藏次要进阶参数"
            className="lc-btn flex items-center gap-1 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1 text-[12px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-accent)]"
          >
            <SlidersHorizontal size={13} />
            {uiComplexity === 'simple' ? '精简' : '专业'}
          </button>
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
            data-testid="undo-btn"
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
      {saveBpOpen && cameraMode !== 'eye' && (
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
            {/* 4 Tabs */}
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              {([
                { id: 'shell', label: '轮廓', fullLabel: '轮廓屋顶' },
                { id: 'rooms', label: '门窗', fullLabel: '房间门窗' },
                { id: 'furniture', label: '家具', fullLabel: '家具软装' },
                { id: 'style', label: '搭配', fullLabel: '搭配' },
              ] as Array<{ id: EditorTab; label: string; fullLabel: string }>).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`lc-btn whitespace-nowrap rounded-lg py-1.5 text-[12px] font-bold ${
                    tab === t.id ? 'bg-[var(--lc-surface-strong)] text-[var(--lc-accent)] shadow-sm' : 'text-[var(--lc-ink-muted)]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="sr-only">{t.fullLabel}</span>
                </button>
              ))}
            </div>

            {tab === 'shell' && (
              <div className="mt-3 space-y-3 text-[13px]">
                <div className="space-y-2 rounded-xl bg-[var(--lc-surface-soft)] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--lc-ink)]">建筑轮廓与朝向</span>
                    <span className="rounded-full bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--lc-accent)]">
                      {shapeLabel} · {footprintEdges.length} 段外墙
                    </span>
                  </div>
                  {!isCustomShape ? (
                    <>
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
                    </>
                  ) : (
                    <div className="rounded-lg bg-white/75 p-2 text-[11px] leading-snug text-[var(--lc-ink-muted)]">
                      已塑形为多段直角外墙：直接在右侧平面图拖动 <span className="font-bold text-[var(--lc-accent)]">●</span> 推整墙、拖动 <span className="font-bold text-[#8a5210]">◆</span> 拉出侧翼或凹院。
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDragNotice(null);
                        applyChange(mirrorHouseDesign(design, 'x'));
                      }}
                      className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--lc-border)] bg-white px-2 py-1 text-[12px] font-semibold hover:border-[var(--lc-accent)]"
                    >
                      <FlipHorizontal2 size={13} />
                      左右镜像
                    </button>
                    {isCustomShape && (
                      <button
                        type="button"
                        onClick={() => {
                          setDragNotice(null);
                          applyChange(resetDesignToRectangle(design));
                        }}
                        className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--lc-border)] bg-white px-2 py-1 text-[12px] font-semibold hover:border-[#8a5210]"
                      >
                        重置为矩形
                      </button>
                    )}
                  </div>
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

                {/* Second Story, Staircases & Balconies (`02-13`) */}
                <div className="space-y-2 rounded-xl border border-[var(--lc-border)] bg-white/80 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--lc-ink)]">二层、楼梯与阳台</span>
                    {hasUpperFloor && (
                      <span className="rounded-full bg-[#e3f2f7] px-2 py-0.5 text-[11px] font-bold text-[#256b86]">
                        双层住宅
                      </span>
                    )}
                  </div>
                  {!hasUpperFloor ? (
                    <button
                      type="button"
                      data-testid="add-upper-floor-btn"
                      onClick={handleAddUpperFloor}
                      className="lc-btn flex w-full items-center justify-center gap-1 rounded-lg bg-[var(--lc-accent)] py-1.5 text-[12px] font-bold text-white"
                    >
                      <Plus size={14} />
                      添加局部二层（含楼梯阳台）
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          data-testid="floor-btn-1"
                          onClick={() => switchFloor(1)}
                          className={`lc-btn rounded-lg py-1 text-[12px] font-bold ${effectiveFloor === 1 ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)]'}`}
                        >
                          1 层
                        </button>
                        <button
                          type="button"
                          data-testid="floor-btn-2"
                          onClick={() => switchFloor(2)}
                          className={`lc-btn rounded-lg py-1 text-[12px] font-bold ${effectiveFloor === 2 ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)]'}`}
                        >
                          2 层
                        </button>
                        <button
                          type="button"
                          data-testid="delete-upper-floor-btn"
                          onClick={() => setPendingConfirm({ kind: 'delete_upper' })}
                          className="lc-btn rounded-lg border border-[var(--lc-danger)]/40 bg-[var(--lc-danger-soft)] py-1 text-[11px] font-bold text-[var(--lc-danger)]"
                        >
                          删二层
                        </button>
                      </div>

                      {/* Staircases */}
                      <div className="space-y-1 rounded-lg bg-[var(--lc-surface-soft)] p-2">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span>室内楼梯（{(design.stairs ?? []).length}）</span>
                          <button
                            type="button"
                            onClick={() => {
                              const bundle = createDefaultUpperFloorBundle(design, makeHouseItemId);
                              if (bundle.stairs[0]) applyChange({ ...design, stairs: [...(design.stairs ?? []), bundle.stairs[0]] });
                            }}
                            className="lc-btn rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-[var(--lc-accent)]"
                          >
                            + 楼梯
                          </button>
                        </div>
                        {(design.stairs ?? []).map((st, idx) => (
                          <div key={st.id} className="flex items-center justify-between gap-1 rounded bg-white/80 px-1.5 py-1 text-[11px]">
                            <span className="truncate font-semibold">梯#{idx + 1} · {st.dirDeg}°</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title="旋转楼梯 90°"
                                onClick={() => handleUpdateStair(st.id, { dirDeg: (((st.dirDeg + 90) % 360) as StairDirDeg) })}
                                className="lc-btn rounded border border-[var(--lc-border)] px-1 py-0.5 text-[10px]"
                              >
                                转90°
                              </button>
                              <button
                                type="button"
                                title="移除楼梯"
                                data-testid={`remove-stair-${idx}`}
                                onClick={() => handleRequestRemoveStair(st.id)}
                                className="lc-btn rounded px-1 py-0.5 text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)]"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Balconies */}
                      <div className="space-y-1 rounded-lg bg-[var(--lc-surface-soft)] p-2">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span>观景阳台（{(design.balconies ?? []).length}）</span>
                          <button
                            type="button"
                            onClick={handleAddBalcony}
                            className="lc-btn rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-[var(--lc-accent)]"
                          >
                            + 阳台
                          </button>
                        </div>
                        {(design.balconies ?? []).map((b, idx) => (
                          <div key={b.id} className="flex items-center justify-between gap-1 rounded bg-white/80 px-1.5 py-1 text-[11px]">
                            <span className="truncate font-semibold">台#{idx + 1} · {WALL_LABELS.find((l) => l.id === b.wall)?.label ?? b.wall}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleUpdateBalcony(b.id, { hasPlanters: !b.hasPlanters })}
                                className={`lc-btn rounded border px-1 py-0.5 text-[10px] ${b.hasPlanters ? 'border-[var(--lc-accent)] text-[var(--lc-accent)]' : 'border-[var(--lc-border)]'}`}
                              >
                                花箱
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const order: WallSide[] = ['south', 'east', 'north', 'west'];
                                  const nextW = order[(order.indexOf(b.wall) + 1) % 4]!;
                                  handleUpdateBalcony(b.id, { wall: nextW });
                                }}
                                className="lc-btn rounded border border-[var(--lc-border)] px-1 py-0.5 text-[10px]"
                              >
                                换边
                              </button>
                              <button
                                type="button"
                                onClick={() => applyChange({ ...design, balconies: (design.balconies ?? []).filter((x) => x.id !== b.id) })}
                                className="lc-btn rounded px-1 py-0.5 text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)]"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {pendingConfirm && (
                    <div
                      data-testid="level-confirm-box"
                      className="space-y-1.5 rounded-xl border border-[var(--lc-danger)] bg-[var(--lc-danger-soft)] p-2 text-[11px] leading-snug text-[#7a231c]"
                    >
                      {pendingConfirm.kind === 'delete_upper' ? (
                        <>
                          <div className="font-bold">确认删除二层？</div>
                          <div>
                            将同时移除 <b>{upperRoomsSummary.furnCount}</b> 件二层家具、<b>{upperRoomsSummary.beds}</b> 个床位、<b>{upperRoomsSummary.stairCount}</b> 座楼梯与 <b>{upperRoomsSummary.balconyCount}</b> 个阳台，差价约 <b>{upperRoomsSummary.costDelta >= 0 ? '+' : ''}${upperRoomsSummary.costDelta}</b>（删除后可随时点撤销恢复）。
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="font-bold">这是唯一一座通往二层的楼梯</div>
                          <div>
                            移除后二层（{upperRoomsSummary.furnCount} 件家具 / {upperRoomsSummary.beds} 个床位）将无法步行到达。是否仍要移除？
                          </div>
                        </>
                      )}
                      <div className="flex gap-1.5 pt-0.5">
                        <button
                          type="button"
                          data-testid="level-confirm-cancel"
                          onClick={() => setPendingConfirm(null)}
                          className="lc-btn flex-1 rounded-lg border border-[var(--lc-border)] bg-white py-1 font-bold text-[var(--lc-ink)]"
                        >
                          取消（保留原状）
                        </button>
                        <button
                          type="button"
                          data-testid="level-confirm-ok"
                          onClick={() => {
                            if (pendingConfirm.kind === 'delete_upper') {
                              handleConfirmDeleteUpperFloor();
                            } else {
                              applyChange({ ...design, stairs: (design.stairs ?? []).filter((s) => s.id !== pendingConfirm.stairId) });
                              setPendingConfirm(null);
                            }
                          }}
                          className="lc-btn flex-1 rounded-lg bg-[var(--lc-danger)] py-1 font-bold text-white"
                        >
                          确认移除
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 font-bold">屋顶造型</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOF_STYLES.map((rs) => (
                      <button
                        key={rs.id}
                        type="button"
                        data-testid={`roof-style-${rs.id}`}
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
                  {design.roofStyle === 'asymmetric' && (
                    <div className="mt-2 space-y-1.5 rounded-lg bg-[var(--lc-surface-soft)] p-2">
                      <label className="block">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>脊线偏移</span>
                          <span className="tabular-nums font-bold">{asymCfg.ridgeBias.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          data-testid="asymmetric-bias-slider"
                          min={0.22}
                          max={0.78}
                          step={0.02}
                          value={asymCfg.ridgeBias}
                          onChange={(e) => updateRoofConfig({ ridgeBias: Number(e.target.value) })}
                          className="w-full accent-[var(--lc-accent)]"
                        />
                      </label>
                      <div>
                        <div className="mb-1 text-[11px] font-semibold">脊线方向</div>
                        <div className="grid grid-cols-3 gap-1">
                          {([
                            { id: 'auto', label: '自动' },
                            { id: 'x', label: '东西' },
                            { id: 'z', label: '南北' },
                          ] as const).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`asymmetric-axis-${opt.id}`}
                              onClick={() => updateRoofConfig({ ridgeAxis: opt.id }, true)}
                              className={`lc-btn rounded-md py-0.5 text-[11px] font-semibold ${
                                asymCfg.ridgeAxis === opt.id
                                  ? 'bg-[var(--lc-accent)] text-white'
                                  : 'bg-white text-[var(--lc-ink)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="block">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>采光高窗落差</span>
                          <span className="tabular-nums font-bold">{asymCfg.clerestoryDropM.toFixed(2)} m</span>
                        </div>
                        <input
                          type="range"
                          data-testid="asymmetric-clerestory-slider"
                          min={0}
                          max={0.85}
                          step={0.05}
                          value={asymCfg.clerestoryDropM}
                          onChange={(e) => updateRoofConfig({ clerestoryDropM: Number(e.target.value) })}
                          className="w-full accent-[var(--lc-accent)]"
                        />
                      </label>
                      {uiComplexity === 'simple' && (
                        <button
                          type="button"
                          data-testid="advanced-params-toggle"
                          onClick={() => setAdvParamsOpen((v) => !v)}
                          className="lc-btn w-full rounded-md border border-[var(--lc-border)] bg-white/80 py-1 text-[11px] font-semibold text-[var(--lc-ink-muted)]"
                        >
                          {advParamsOpen ? '收起进阶参数' : '展开进阶参数（屋脊倍率等）'}
                        </button>
                      )}
                      {(uiComplexity === 'professional' || advParamsOpen) && (
                        <label className="block">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span>屋脊高度倍率</span>
                            <span className="tabular-nums font-bold">{asymCfg.ridgeHeightScale.toFixed(2)}×</span>
                          </div>
                          <input
                            type="range"
                            data-testid="asymmetric-height-slider"
                            min={0.8}
                            max={1.3}
                            step={0.05}
                            value={asymCfg.ridgeHeightScale}
                            onChange={(e) => updateRoofConfig({ ridgeHeightScale: Number(e.target.value) })}
                            className="w-full accent-[var(--lc-accent)]"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 font-bold">门廊造型</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PORCH_STYLES.map((ps) => (
                      <button
                        key={ps.id}
                        type="button"
                        data-testid={`porch-style-${ps.id}`}
                        onClick={() => applyChange({ ...design, porchStyle: ps.id })}
                        className={`lc-btn rounded-xl border px-2.5 py-2 text-left ${
                          (design.porchStyle ?? 'awning') === ps.id
                            ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                            : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        <div className="font-bold">{ps.name}</div>
                        <div className="text-[11px] opacity-80">{ps.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--lc-border)] bg-white/80 p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[var(--lc-ink)]">特色凸窗（飘窗）</span>
                    <button
                      type="button"
                      data-testid="add-bay-window-btn"
                      onClick={() => {
                        const bay = createDefaultBayWindowForEdge(
                          design,
                          selectedEdgeIndex ?? undefined,
                          makeHouseItemId('bay'),
                        );
                        if (bay) applyChange({ ...design, bayWindows: [...(design.bayWindows ?? []), bay] });
                      }}
                      className="lc-btn shrink-0 rounded-lg bg-[var(--lc-accent)] px-2 py-0.5 text-[11px] font-bold text-white"
                    >
                      + 添加凸窗
                    </button>
                  </div>
                  {(design.bayWindows ?? []).length === 0 ? (
                    <div className="text-[11px] leading-snug text-[var(--lc-ink-muted)]">
                      在墙段上加一扇带坐垫的梯形或方盒凸窗，增加室内采光与立面个性。
                    </div>
                  ) : (
                    (design.bayWindows ?? []).map((bay, idx) => {
                      const geom = resolveBayWindowGeometry(design, bay);
                      const edge = geom.edge;
                      const maxOff = Math.max(0, edge.length * 0.5 - bay.widthM * 0.5 - 0.12);
                      const clampedDist = Math.max(-maxOff, Math.min(maxOff, geom.distFromMid));
                      const isConf = conflictSet.has(bay.id);
                      const rightX = edge.outNz;
                      const rightZ = -edge.outNx;
                      return (
                        <div
                          key={bay.id}
                          className={`space-y-1.5 rounded-lg p-2 ${isConf ? 'bg-[var(--lc-danger-soft)]' : 'bg-[var(--lc-surface-soft)]'}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[11px] font-bold">
                              凸窗#{idx + 1} · {WALL_LABELS.find((l) => l.id === bay.wall)?.label ?? bay.wall}
                              {isConf ? ' · 冲突' : ''}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                data-testid={`bay-style-trapezoid-${idx}`}
                                onClick={() => updateBayWindow(bay.id, { style: 'trapezoid' })}
                                className={`lc-btn rounded border px-1 py-0.5 text-[10px] font-semibold ${
                                  (bay.style ?? 'trapezoid') === 'trapezoid'
                                    ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                                    : 'border-[var(--lc-border)] bg-white'
                                }`}
                              >
                                梯形
                              </button>
                              <button
                                type="button"
                                data-testid={`bay-style-box-${idx}`}
                                onClick={() => updateBayWindow(bay.id, { style: 'box' })}
                                className={`lc-btn rounded border px-1 py-0.5 text-[10px] font-semibold ${
                                  bay.style === 'box'
                                    ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                                    : 'border-[var(--lc-border)] bg-white'
                                }`}
                              >
                                方盒
                              </button>
                              <button
                                type="button"
                                data-testid={`bay-seat-${idx}`}
                                onClick={() => updateBayWindow(bay.id, { seatBench: !bay.seatBench })}
                                className={`lc-btn rounded border px-1 py-0.5 text-[10px] font-semibold ${
                                  bay.seatBench
                                    ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                                    : 'border-[var(--lc-border)] bg-white'
                                }`}
                              >
                                坐垫
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              data-testid={`bay-move-wall-${idx}`}
                              onClick={() => {
                                const order: WallSide[] = ['south', 'east', 'north', 'west'];
                                const nextSide = order[(order.indexOf(bay.wall) + 1) % order.length]!;
                                const nextEdge =
                                  footprintEdges.find((e) => e.side === nextSide) ?? footprintEdges[0]!;
                                updateBayWindow(bay.id, {
                                  wall: nextSide,
                                  offsetM: 0,
                                  localX: nextEdge.midX,
                                  localZ: nextEdge.midZ,
                                });
                              }}
                              className="lc-btn flex-1 rounded border border-[var(--lc-border)] bg-white px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              换边
                            </button>
                            <button
                              type="button"
                              data-testid={`bay-delete-${idx}`}
                              onClick={() =>
                                applyChange({
                                  ...design,
                                  bayWindows: (design.bayWindows ?? []).filter((b) => b.id !== bay.id),
                                })
                              }
                              className="lc-btn rounded px-1.5 py-0.5 text-[var(--lc-danger)] hover:bg-white/70"
                              title="删除凸窗"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          {(uiComplexity === 'professional' || advParamsOpen) ? (
                            <>
                          <label className="block text-[11px]">
                            <div className="flex justify-between">
                              <span>面宽</span>
                              <span className="tabular-nums font-bold">{bay.widthM.toFixed(2)} m</span>
                            </div>
                            <input
                              type="range"
                              min={BAY_WINDOW_LIMITS.minWidthM}
                              max={BAY_WINDOW_LIMITS.maxWidthM}
                              step={0.05}
                              value={Math.max(BAY_WINDOW_LIMITS.minWidthM, Math.min(BAY_WINDOW_LIMITS.maxWidthM, bay.widthM))}
                              onChange={(e) => updateBayWindow(bay.id, { widthM: Number(e.target.value) }, false)}
                              className="w-full accent-[var(--lc-accent)]"
                            />
                          </label>
                          <label className="block text-[11px]">
                            <div className="flex justify-between">
                              <span>出挑深度</span>
                              <span className="tabular-nums font-bold">{bay.depthM.toFixed(2)} m</span>
                            </div>
                            <input
                              type="range"
                              min={BAY_WINDOW_LIMITS.minDepthM}
                              max={BAY_WINDOW_LIMITS.maxDepthM}
                              step={0.02}
                              value={Math.max(BAY_WINDOW_LIMITS.minDepthM, Math.min(BAY_WINDOW_LIMITS.maxDepthM, bay.depthM))}
                              onChange={(e) => updateBayWindow(bay.id, { depthM: Number(e.target.value) }, false)}
                              className="w-full accent-[var(--lc-accent)]"
                            />
                          </label>
                          <label className="block text-[11px]">
                            <div className="flex justify-between">
                              <span>沿墙位置</span>
                              <span className="tabular-nums font-bold">{clampedDist.toFixed(1)} m</span>
                            </div>
                            <input
                              type="range"
                              min={-maxOff}
                              max={maxOff}
                              step={0.05}
                              value={clampedDist}
                              onChange={(e) => {
                                const dist = Number(e.target.value);
                                updateBayWindow(
                                  bay.id,
                                  {
                                    offsetM: Math.round(dist * 1000) / 1000,
                                    localX: Math.round((edge.midX + rightX * dist) * 1000) / 1000,
                                    localZ: Math.round((edge.midZ + rightZ * dist) * 1000) / 1000,
                                  },
                                  false,
                                );
                              }}
                              className="w-full accent-[var(--lc-accent)]"
                            />
                          </label>

                            </>
                          ) : (
                            <div className="text-[10px] text-[var(--lc-ink-muted)]">精简模式已收起尺寸滑块，切到「专业」可微调面宽与出挑</div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div>
                  <div className="mb-1.5 font-bold">前庭风格</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {YARD_STYLES.map((ys) => (
                      <button
                        key={ys.id}
                        type="button"
                        data-testid={`yard-style-${ys.id}`}
                        onClick={() => applyChange({ ...design, yardStyle: ys.id })}
                        className={`lc-btn rounded-xl border px-2.5 py-2 text-left ${
                          (design.yardStyle ?? 'meadow') === ys.id
                            ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                            : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        <div className="font-bold">{ys.name}</div>
                        <div className="text-[11px] opacity-80">{ys.desc}</div>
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
                    onClick={() => { setDrawWallMode((v) => !v); setDrawWallStart(null); setToolMode('select'); setFurnPreview(null); setWinPreview(null); setSnapGuides([]); }}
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
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 font-bold"><DoorOpen size={14} />入户门与外墙开窗</div>
                    {selectedEdge && (
                      <span className="rounded bg-[var(--lc-accent-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--lc-accent)]">
                        已选 #{selectedEdge.index + 1} 墙 ({selectedEdge.length.toFixed(1)}m)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {WALL_LABELS.map((wl) => (
                      <button
                        key={wl.id}
                        type="button"
                        onClick={() => {
                          const targetEdge =
                            footprintEdges.find((fe) => fe.side === wl.id && fe.length >= design.frontDoor.widthM + 0.4) ??
                            footprintEdges.find((fe) => fe.side === wl.id);
                          applyChange({
                            ...design,
                            frontDoor: {
                              ...design.frontDoor,
                              wall: wl.id,
                              offsetM: 0,
                              localX: targetEdge?.midX,
                              localZ: targetEdge?.midZ,
                            },
                          });
                        }}
                        className={`lc-btn rounded-lg py-1 text-[12px] font-semibold ${
                          design.frontDoor.wall === wl.id ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-strong)]'
                        }`}
                      >
                        {wl.label}
                      </button>
                    ))}
                  </div>
                  {selectedEdge && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          applyChange({
                            ...design,
                            frontDoor: {
                              ...design.frontDoor,
                              wall: selectedEdge.side,
                              offsetM: 0,
                              localX: selectedEdge.midX,
                              localZ: selectedEdge.midZ,
                            },
                          })
                        }
                        className="lc-btn flex-1 rounded-lg bg-[var(--lc-surface-strong)] px-2 py-1 text-[11px] font-bold text-[var(--lc-accent)]"
                      >
                        移门到此墙
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const winW = Math.min(1.4, Math.max(0.8, selectedEdge.length - 0.5));
                          applyChange({
                            ...design,
                            windows: [
                              ...design.windows,
                              {
                                id: makeHouseItemId('win'),
                                wall: selectedEdge.side,
                                offsetM: 0,
                                widthM: Math.round(winW * 10) / 10,
                                heightM: 1.25,
                                sillM: 0.9,
                                kind: 'window',
                                localX: selectedEdge.midX,
                                localZ: selectedEdge.midZ,
                              },
                            ],
                          });
                        }}
                        className="lc-btn flex-1 rounded-lg bg-[var(--lc-surface-strong)] px-2 py-1 text-[11px] font-bold text-[var(--lc-accent)]"
                      >
                        + 在此墙加窗
                      </button>
                    </div>
                  )}
                  <label className="block">
                    {(() => {
                      const dRes = resolveOpeningOnFootprint(design, design.frontDoor);
                      const maxOff = Math.max(0, dRes.edge.length * 0.5 - design.frontDoor.widthM * 0.5 - 0.25);
                      return (
                        <>
                          <div className="flex justify-between">
                            <span>门洞沿墙偏移</span>
                            <span className="tabular-nums">{dRes.distFromMid.toFixed(1)} m</span>
                          </div>
                          <input
                            type="range"
                            min={-maxOff}
                            max={maxOff}
                            step={0.1}
                            value={Math.max(-maxOff, Math.min(maxOff, dRes.distFromMid))}
                            onChange={(e) => {
                              const nextDist = Number(e.target.value);
                              const ux = (dRes.edge.x2 - dRes.edge.x1) / dRes.edge.length;
                              const uz = (dRes.edge.z2 - dRes.edge.z1) / dRes.edge.length;
                              applyChange(
                                {
                                  ...design,
                                  frontDoor: {
                                    ...design.frontDoor,
                                    wall: dRes.edge.side,
                                    offsetM: dRes.edge.side === 'north' || dRes.edge.side === 'south'
                                      ? dRes.edge.midX + ux * nextDist
                                      : dRes.edge.midZ + uz * nextDist,
                                    localX: Math.round((dRes.edge.midX + ux * nextDist) * 100) / 100,
                                    localZ: Math.round((dRes.edge.midZ + uz * nextDist) * 100) / 100,
                                  },
                                },
                                false,
                              );
                            }}
                            className="w-full accent-[var(--lc-accent)]"
                          />
                        </>
                      );
                    })()}
                  </label>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[12px] text-[var(--lc-ink-muted)]">采光窗数量：{design.windows.length}（可拖拽蓝窗）</span>
                    <button
                      type="button"
                      onClick={() => {
                        const edge = selectedEdge ?? footprintEdges[design.windows.length % footprintEdges.length]!;
                        applyChange({
                          ...design,
                          windows: [
                            ...design.windows,
                            {
                              id: makeHouseItemId('win'),
                              wall: edge.side,
                              offsetM: 0,
                              widthM: Math.min(1.4, Math.max(0.8, Math.round((edge.length - 0.5) * 10) / 10)),
                              heightM: 1.25,
                              sillM: 0.9,
                              kind: 'window',
                              localX: edge.midX,
                              localZ: edge.midZ,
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
                          updateActiveFurniture((list) => list.filter((f) => f.id !== selectedFurn.id));
                          setSelectedItemId(null);
                        }}
                        className="lc-btn rounded-lg p-1 text-[var(--lc-danger)] hover:bg-white/60"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {!isSurfaceProp(selectedFurn.defId) && (
                      <div className="flex flex-wrap items-center gap-1">
                        {FURNITURE_SWATCH_PALETTES.map((sw) => {
                          const active = selectedFurn.colorOverride?.toLowerCase() === sw.hex.toLowerCase();
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              data-testid={`furn-swatch-${sw.id}`}
                              title={sw.name}
                              aria-label={`将${FURNITURE_DEFS[selectedFurn.defId].name}换成${sw.name}`}
                              aria-pressed={active}
                              onClick={() =>
                                updateActiveFurniture((list) =>
                                  list.map((f) => (f.id === selectedFurn.id ? { ...f, colorOverride: sw.hex } : f)),
                                )
                              }
                              className={`h-5 w-5 rounded-md border ${active ? 'border-[var(--lc-accent)] ring-2 ring-[var(--lc-accent)]' : 'border-black/15'}`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          );
                        })}
                        <button
                          type="button"
                          data-testid="furn-swatch-reset"
                          onClick={() =>
                            updateActiveFurniture((list) =>
                              list.map((f) => {
                                if (f.id !== selectedFurn.id) return f;
                                const next = { ...f };
                                delete next.colorOverride;
                                return next;
                              }),
                            )
                          }
                          className="lc-btn rounded-md border border-[var(--lc-border)] bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--lc-ink-muted)]"
                        >
                          原色
                        </button>
                      </div>
                    )}
                    {selectedFurn.addedByResidentName && (
                      <div className="rounded-lg bg-[#fdf6e7] px-2 py-1 text-[11px] font-semibold text-[#854f0f]">
                        ★ 由「{selectedFurn.addedByResidentName}」在 D{selectedFurn.addedDay ?? '?'} 用个人积蓄添置
                        {selectedFurn.memoryNote ? `（${selectedFurn.memoryNote}）` : ''}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateActiveFurniture((list) => list.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 315) % 360 } : f))}
                        className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/80 py-1 font-semibold"
                      >
                        <RotateCcw size={13} />-45°
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActiveFurniture((list) => list.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 45) % 360 } : f))}
                        className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/80 py-1 font-semibold"
                      >
                        <RotateCw size={13} />+45°
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActiveFurniture((list) => list.map((f) => f.id === selectedFurn.id ? { ...f, rotDeg: (f.rotDeg + 90) % 360 } : f))}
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

            {tab === 'style' && (
              <div className="mt-3">
                <RoomStyleQuickPanel
                  design={design}
                  floor={effectiveFloor}
                  selectedFurnId={selectedItemId}
                  selectedWallFaceKey={selectedWallFaceKey}
                  smartWallSnap={smartWallSnap}
                  onToggleSmartWallSnap={() => setSmartWallSnap((v) => !v)}
                  onSelectWallFaceKey={(faceKey) => setSelectedWallFaceKey(faceKey)}
                  onApplyMoodPreset={handleApplyMoodPreset}
                  onSetWallFaceMaterial={handleSetWallFaceMaterial}
                  onResetWallFaceMaterial={handleResetWallFaceMaterial}
                  onSetFurnitureColor={handleSetFurnitureColor}
                  onSyncFurnitureColor={handleSyncFurnitureColor}
                  onAddTabletopProp={handleAddTabletopProp}
                  onRemoveProp={handleRemoveProp}
                  onEnterFirstPersonDecor={() => switchCamera('eye')}
                />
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
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1">估值 <span data-testid="evaluation-estimated-value" className="font-bold">${evaluation.estimatedValue}</span></div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Right Interactive 2D Floorplan SVG (matches 3D & eye-level identically!) */}
        {cameraMode !== 'eye' && (
          <div className="lc-panel lc-scroll pointer-events-auto flex max-h-full w-[340px] max-w-[340px] shrink-0 flex-col overflow-y-auto overflow-x-hidden rounded-2xl p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold">平面图 · {effectiveFloor === 2 ? '2 层' : shapeLabel}</span>
                {hasUpperFloor && (
                  <div className="flex rounded-lg bg-[var(--lc-surface-soft)] p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => switchFloor(1)}
                      className={`rounded-md px-1.5 py-0.5 ${effectiveFloor === 1 ? 'bg-white text-[var(--lc-accent)] shadow-sm' : 'text-[var(--lc-ink-muted)]'}`}
                    >
                      1F
                    </button>
                    <button
                      type="button"
                      onClick={() => switchFloor(2)}
                      className={`rounded-md px-1.5 py-0.5 ${effectiveFloor === 2 ? 'bg-white text-[var(--lc-accent)] shadow-sm' : 'text-[var(--lc-ink-muted)]'}`}
                    >
                      2F
                    </button>
                  </div>
                )}
              </div>
              <span className="tabular-nums text-[11px] text-[var(--lc-ink-muted)]">
                {footprintBounds.widthM.toFixed(1)}×{footprintBounds.depthM.toFixed(1)}m · {evaluation.floorAreaM2}㎡
              </span>
            </div>

            <div className="mb-1.5 w-full min-w-0">
              <HouseToolsBar
                toolMode={toolMode}
                onChangeToolMode={handleChangeToolMode}
                snapConfig={snapConfig}
                onToggleSnap={() => setSnapConfig((c) => ({ ...c, enabled: !c.enabled }))}
                onChangeSnapStep={(stepM: SnapStepM) => setSnapConfig((c) => ({ ...c, stepM }))}
                sample={sample}
                onRotateSample={sample?.kind === 'furniture' ? handleRotateSample : undefined}
                onClearSample={() => setSample(null)}
                hasFurnitureSample={sample?.kind === 'furniture'}
                altBypassActive={snapConfig.freeMoveBypass}
              />
            </div>

            {toolMode !== 'select' && (
              <div className="mb-1.5 min-w-0 break-words rounded-lg bg-[var(--lc-accent-soft)] px-2 py-1 text-[11px] leading-snug text-[var(--lc-accent)]">
                {toolMode === 'eyedropper' && '取样：点击家具、内隔墙或窗户提取参数；右键/Esc 返回选择'}
                {toolMode === 'continuous_furniture' && '连放家具：点击平面图放置，保持笔刷；右键/Esc 退出'}
                {toolMode === 'continuous_wall' && '连墙：依次点击起点与终点；右键/Esc 退出'}
                {toolMode === 'continuous_window' && '连窗：点击外墙线段加窗；右键/Esc 退出'}
              </div>
            )}

            <svg
              ref={svgRef}
              data-testid="house-plan-svg"
              width={svgSize}
              height={svgSize}
              viewBox={`0 0 ${svgSize} ${svgSize}`}
              onPointerDown={onSvgPointerDown}
              onPointerMove={onSvgPointerMove}
              onPointerUp={onSvgPointerUp}
              onPointerLeave={() => {
                if (marqueeActiveRef.current) return;
                if (
                  dragStateRef.current &&
                  dragStateRef.current.kind !== 'wall_move' &&
                  dragStateRef.current.kind !== 'wall_wing'
                ) {
                  onSvgPointerUp();
                }
                if (!dragStateRef.current) {
                  setFurnPreview(null);
                  setWinPreview(null);
                  setSnapGuides([]);
                  setWallCursor(null);
                  setHoverLocal(null);
                }
              }}
              onContextMenu={(e) => {
                if (dragStateRef.current) {
                  e.preventDefault();
                  cancelActiveDrag();
                } else if (toolMode !== 'select') {
                  e.preventDefault();
                  handleChangeToolMode('select');
                }
              }}
              className="mx-auto block shrink-0 select-none rounded-xl border border-[var(--lc-border)] bg-[#f7f2e7]"
              style={{
                touchAction: 'none',
                cursor:
                  drawWallMode || toolMode === 'continuous_wall' || toolMode === 'continuous_window'
                    ? 'crosshair'
                    : toolMode === 'continuous_furniture'
                      ? 'copy'
                      : toolMode === 'eyedropper'
                        ? 'cell'
                        : 'default',
              }}
            >
              {/* Lot boundary guide so players clearly see max pull range */}
              <rect
                x={toSvgX(-maxHalfW)}
                y={toSvgY(-maxHalfD)}
                width={maxBounds.maxW * scale}
                height={maxBounds.maxD * scale}
                fill="none"
                stroke="rgba(120,104,78,0.22)"
                strokeDasharray="4 4"
                strokeWidth={1}
              />

              {/* Meter grid lines inside lot */}
              {Array.from({ length: Math.ceil(maxBounds.maxW) + 1 }, (_, i) => {
                const gx = -Math.floor(maxHalfW) + i;
                return <line key={`gx_${gx}`} x1={toSvgX(gx)} y1={toSvgY(-maxHalfD)} x2={toSvgX(gx)} y2={toSvgY(maxHalfD)} stroke="rgba(120,104,78,0.09)" strokeWidth={1} />;
              })}
              {Array.from({ length: Math.ceil(maxBounds.maxD) + 1 }, (_, i) => {
                const gz = -Math.floor(maxHalfD) + i;
                return <line key={`gz_${gz}`} x1={toSvgX(-maxHalfW)} y1={toSvgY(gz)} x2={toSvgX(maxHalfW)} y2={toSvgY(gz)} stroke="rgba(120,104,78,0.09)" strokeWidth={1} />;
              })}

              {/* Exact orthogonal house polygon floor slab */}
              <polygon
                points={footprint.map((p) => `${toSvgX(p.x)},${toSvgY(p.z)}`).join(' ')}
                fill={effectiveFloor === 2 ? 'rgba(239,230,211,0.38)' : '#efe6d3'}
                stroke={effectiveFloor === 2 ? 'rgba(91,80,64,0.35)' : '#5b5040'}
                strokeWidth={effectiveFloor === 2 ? 1.8 : 3.5}
                strokeDasharray={effectiveFloor === 2 ? '4 3' : undefined}
                strokeLinejoin="miter"
              />
              {/* Per-wall-face material indicators (`02-21`) */}
              {wallFaceEdges.map((edge) => {
                const faceKey = makeExteriorWallFaceKey(edge.index, effectiveFloor);
                const matId = getWallFaceMaterial(design, faceKey, effectiveFloor);
                if (matId === design.interiorWallMat) return null;
                const color = INTERIOR_WALL_MATERIALS.find((m) => m.id === matId)?.color ?? '#d8cbb4';
                const inset = 0.09;
                return (
                  <line
                    key={`wf_ind_${faceKey}`}
                    data-testid={`wall-face-indicator-${edge.index}`}
                    x1={toSvgX(edge.x1 - edge.outNx * inset)}
                    y1={toSvgY(edge.z1 - edge.outNz * inset)}
                    x2={toSvgX(edge.x2 - edge.outNx * inset)}
                    y2={toSvgY(edge.z2 - edge.outNz * inset)}
                    stroke={color}
                    strokeWidth={4}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                );
              })}
              {activeInteriorWalls.map((w) => {
                const dx = w.x2 - w.x1;
                const dz = w.z2 - w.z1;
                const len = Math.hypot(dx, dz);
                if (len < 1e-6) return null;
                const posNx = -dz / len;
                const posNz = dx / len;
                const lines: React.ReactNode[] = [];
                for (const side of ['pos', 'neg'] as const) {
                  const faceKey = makeInteriorWallFaceKey(w.id, side, effectiveFloor);
                  const matId = getWallFaceMaterial(design, faceKey, effectiveFloor);
                  if (matId === design.interiorWallMat) continue;
                  const color = INTERIOR_WALL_MATERIALS.find((m) => m.id === matId)?.color ?? '#d8cbb4';
                  const sign = side === 'pos' ? 1 : -1;
                  const off = (HOUSE_LIMITS.interiorWallThicknessM * 0.5 + 0.04) * sign;
                  lines.push(
                    <line
                      key={`wf_int_${faceKey}`}
                      data-testid={`wall-face-indicator-${w.id}-${side}`}
                      x1={toSvgX(w.x1 + posNx * off)}
                      y1={toSvgY(w.z1 + posNz * off)}
                      x2={toSvgX(w.x2 + posNx * off)}
                      y2={toSvgY(w.z2 + posNz * off)}
                      stroke={color}
                      strokeWidth={3}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />,
                  );
                }
                return lines;
              })}
              {design.roofStyle === 'asymmetric' && (() => {
                const wingRects = computeRoofWingRects(footprint);
                const mainRect = wingRects[0];
                if (!mainRect) return null;
                const roofGeom = computeAsymmetricRoofGeometry(mainRect, 0, design.roofConfig);
                const r = roofGeom.ridgeAxisWorld;
                return (
                  <line
                    data-testid="plan-asym-ridge"
                    x1={toSvgX(r.x1)}
                    y1={toSvgY(r.z1)}
                    x2={toSvgX(r.x2)}
                    y2={toSvgY(r.z2)}
                    stroke="#8a5210"
                    strokeWidth={1.8}
                    strokeDasharray="5 3"
                    pointerEvents="none"
                  />
                );
              })()}
              {(design.bayWindows ?? []).map((bay, idx) => {
                const geom = resolveBayWindowGeometry(design, bay);
                const pts = geom.floorPolygon.map((p) => `${toSvgX(p.x)},${toSvgY(p.z)}`).join(' ');
                const isConf = conflictSet.has(bay.id);
                const isSel = selectedItemId === bay.id;
                return (
                  <polygon
                    key={`bay_svg_${bay.id}`}
                    data-testid={`bay-plan-${idx}`}
                    points={pts}
                    fill={
                      isConf
                        ? 'rgba(217,75,69,0.4)'
                        : isSel
                          ? 'rgba(44,158,130,0.35)'
                          : 'rgba(143,199,224,0.42)'
                    }
                    stroke={isConf ? '#d94b45' : isSel ? '#1c6d59' : '#4b5a63'}
                    strokeWidth={isSel || isConf ? 2 : 1.2}
                    strokeLinejoin="round"
                    style={{ cursor: toolMode === 'select' ? 'pointer' : 'default' }}
                    onPointerDown={(e) => {
                      if (toolMode !== 'select') return;
                      e.stopPropagation();
                      setSelectedItemId(bay.id);
                      setTab('shell');
                    }}
                  />
                );
              })}

              {/* Upper floor reference / active slab overlay + stairwell hole + balconies (`02-13`) */}
              {design.upperFloor && (
                <g pointerEvents={effectiveFloor === 2 ? 'auto' : 'none'}>
                  <polygon
                    points={design.upperFloor.footprint.map((p) => `${toSvgX(p.x)},${toSvgY(p.z)}`).join(' ')}
                    fill={effectiveFloor === 2 ? '#e9f2f6' : 'rgba(62,135,168,0.08)'}
                    stroke="#2b7594"
                    strokeWidth={effectiveFloor === 2 ? 3 : 1.5}
                    strokeDasharray={effectiveFloor === 2 ? undefined : '5 3'}
                  />
                  {/* Balconies */}
                  {(design.balconies ?? []).map((b) => {
                    const bg = getBalconyGeometry(design, b);
                    if (!bg) return null;
                    return (
                      <rect
                        key={`svg_balc_${b.id}`}
                        x={toSvgX(bg.deckRect.x0)}
                        y={toSvgY(bg.deckRect.z0)}
                        width={(bg.deckRect.x1 - bg.deckRect.x0) * scale}
                        height={(bg.deckRect.z1 - bg.deckRect.z0) * scale}
                        fill={effectiveFloor === 2 ? '#d7ecf2' : 'rgba(215,236,242,0.4)'}
                        stroke="#2b7594"
                        strokeWidth={1.8}
                      />
                    );
                  })}
                  {/* Stairwell footprints & climb arrows */}
                  {(design.stairs ?? []).map((st) => {
                    const sg = getStairGeometry(design, st);
                    const x0 = toSvgX(sg.holeRect.x0);
                    const z0 = toSvgY(sg.holeRect.z0);
                    const sw = (sg.holeRect.x1 - sg.holeRect.x0) * scale;
                    const sh = (sg.holeRect.z1 - sg.holeRect.z0) * scale;
                    return (
                      <g key={`svg_stair_${st.id}`}>
                        <rect
                          x={x0}
                          y={z0}
                          width={sw}
                          height={sh}
                          fill={effectiveFloor === 2 ? '#fff8ec' : 'rgba(204,158,104,0.35)'}
                          stroke="#7d5324"
                          strokeWidth={1.6}
                          strokeDasharray={effectiveFloor === 2 ? '3 2' : undefined}
                        />
                        <line
                          x1={toSvgX(st.startX)}
                          y1={toSvgY(st.startZ)}
                          x2={toSvgX(sg.endX)}
                          y2={toSvgY(sg.endZ)}
                          stroke="#7d5324"
                          strokeWidth={2}
                        />
                        <circle cx={toSvgX(sg.endX)} cy={toSvgY(sg.endZ)} r={3.2} fill="#7d5324" />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Clickable exterior wall segments for placing doors/windows */}
              {footprintEdges.map((edge) => {
                const isSelEdge = selectedEdgeIndex === edge.index;
                return (
                  <line
                    key={`edge_hit_${edge.index}`}
                    data-testid={`wall-edge-${edge.index}`}
                    x1={toSvgX(edge.x1)} y1={toSvgY(edge.z1)}
                    x2={toSvgX(edge.x2)} y2={toSvgY(edge.z2)}
                    stroke={isSelEdge ? '#2c9e82' : 'transparent'}
                    strokeOpacity={isSelEdge ? 0.55 : 0}
                    strokeWidth={10}
                    style={{ cursor: drawWallMode || toolMode === 'continuous_window' ? 'crosshair' : 'pointer' }}
                    onPointerDown={(e) => {
                      if (toolMode === 'select') e.stopPropagation();
                    }}
                    onClick={(e) => {
                      if (drawWallMode || toolMode !== 'select') return;
                      e.stopPropagation();
                      setSelectedEdgeIndex(edge.index);
                      setSelectedWallFaceKey(makeExteriorWallFaceKey(edge.index, effectiveFloor));
                      setTab('rooms');
                    }}
                  />
                );
              })}

              {/* Entrance clearance zone */}
              <rect
                x={toSvgX(entryZoneCx - 0.52)} y={toSvgY(entryZoneCz - 0.52)}
                width={1.04 * scale} height={1.04 * scale}
                fill={evaluation.entranceClear ? 'rgba(44,163,131,0.18)' : 'rgba(224,79,69,0.28)'}
                stroke={evaluation.entranceClear ? '#2c9e82' : '#d94b45'}
                strokeDasharray="3 2"
                strokeWidth={1.5}
              />
              {design.porchStyle === 'arched' && (() => {
                const dr = resolveOpeningOnFootprint(design, design.frontDoor);
                const halfW = design.frontDoor.widthM * 0.5 + 0.22;
                const txA = dr.outNz;
                const tzA = -dr.outNx;
                const p1x = dr.x - txA * halfW;
                const p1z = dr.z - tzA * halfW;
                const p2x = dr.x + txA * halfW;
                const p2z = dr.z + tzA * halfW;
                const cxp = dr.x + dr.outNx * 0.6;
                const czp = dr.z + dr.outNz * 0.6;
                return (
                  <path
                    data-testid="plan-arched-porch"
                    d={`M ${toSvgX(p1x)} ${toSvgY(p1z)} Q ${toSvgX(cxp)} ${toSvgY(czp)} ${toSvgX(p2x)} ${toSvgY(p2z)}`}
                    fill="none"
                    stroke="#2c9e82"
                    strokeWidth={2}
                    strokeDasharray="4 2"
                    pointerEvents="none"
                  />
                );
              })()}

              {/* Room labels (filtered cleanly to active floor!) */}
              {evaluation.rooms
                .filter((rm) => (rm.floor ?? 1) === effectiveFloor)
                .map((rm) => (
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
                  <g
                    key={w.id}
                    onPointerDown={(e) => {
                      if (toolMode === 'eyedropper') {
                        e.stopPropagation();
                        if (e.button !== 0) return;
                        setSample(sampleFromWall(w));
                        setToolMode('continuous_wall');
                        setDrawWallStart(null);
                        setWallCursor(null);
                        setFurnPreview(null);
                        setWinPreview(null);
                        setSnapGuides([]);
                        setGroupConflictMsg(null);
                        setDragNotice('已取样内隔墙，依次点击两点连续画墙（右键或 Esc 退出）');
                        return;
                      }
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (toolMode !== 'select') return;
                      setSelectedItemId(w.id);
                      setSelectedWallFaceKey(makeInteriorWallFaceKey(w.id, 'pos', effectiveFloor));
                      setTab('rooms');
                    }}
                    style={{ cursor: toolMode === 'eyedropper' ? 'copy' : 'pointer' }}
                  >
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

              {/* Windows on perimeter (draggable along their exterior edge!) */}
              {design.windows.map((win) => {
                const wRes = resolveOpeningOnFootprint(design, win);
                const horiz = wRes.edge.axis === 'x';
                const len = win.widthM * scale;
                const isWinConf = conflictSet.has(win.id) || (dragPreview?.conflictItemIds.includes(win.id) ?? false);
                return (
                  <rect
                    key={win.id}
                    x={toSvgX(wRes.x) - (horiz ? len * 0.5 : 3.2)}
                    y={toSvgY(wRes.z) - (horiz ? 3.2 : len * 0.5)}
                    width={horiz ? len : 6.4}
                    height={horiz ? 6.4 : len}
                    fill={isWinConf ? '#d94b45' : '#7cc2d8'}
                    stroke="#fff"
                    strokeWidth={0.9}
                    style={{
                      cursor:
                        toolMode === 'eyedropper'
                          ? 'copy'
                          : toolMode !== 'select'
                            ? 'crosshair'
                            : horiz
                              ? 'ew-resize'
                              : 'ns-resize',
                    }}
                    onPointerDown={(e) => {
                      if (toolMode === 'eyedropper') {
                        e.stopPropagation();
                        if (e.button !== 0) return;
                        setSample(sampleFromWindow(win));
                        setToolMode('continuous_window');
                        setFurnPreview(null);
                        setWinPreview(null);
                        setSnapGuides([]);
                        setGroupConflictMsg(null);
                        setDragNotice('已取样窗户，点击任意外墙线段连续加窗（右键或 Esc 退出）');
                        return;
                      }
                      if (toolMode !== 'select') return;
                      if (drawWallMode) return;
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      svgRef.current?.setPointerCapture(e.pointerId);
                      setSelectedEdgeIndex(wRes.edge.index);
                      setTab('rooms');
                      dragStateRef.current = {
                        kind: 'window_slide',
                        windowId: win.id,
                        edge: wRes.edge,
                        snapshot: structuredClone(design),
                      };
                    }}
                  />
                );
              })}

              {/* Furniture items (draggable / group-draggable / eyedropper / continuous!) */}
              {displayFurnitureList.map((item) => {
                const def = FURNITURE_DEFS[item.defId];
                const isSel = selectedItemId === item.id || selectedIdSet.has(item.id);
                const isPreviewConflict = Boolean(
                  groupPreview && !groupPreview.ok && groupPreview.conflictItemIds.includes(item.id),
                );
                const isConf =
                  conflictSet.has(item.id) ||
                  (dragPreview?.conflictItemIds.includes(item.id) ?? false) ||
                  isPreviewConflict;
                if (isSurfaceProp(item.defId) || item.parentId) {
                  return (
                    <g
                      key={item.id}
                      data-testid={`furniture-item-${item.id}`}
                      data-item-id={item.id}
                      data-def-id={item.defId}
                      transform={`translate(${toSvgX(item.x)} ${toSvgY(item.z)})`}
                      style={{ cursor: toolMode === 'eyedropper' ? 'copy' : 'pointer' }}
                      pointerEvents={toolMode === 'select' && item.parentId ? 'none' : undefined}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        if (toolMode === 'eyedropper') {
                          setSample(sampleFromFurniture(item, effectiveFloor));
                          setToolMode('select');
                          return;
                        }
                        if (toolMode === 'select') {
                          setSelectedItemId(item.id);
                          setSelectedItemIds([item.id]);
                        }
                      }}
                    >
                      <title>{def.name}</title>
                      <circle
                        data-testid={`prop-dot-${item.id}`}
                        r={3.5}
                        fill={isSel ? '#2c9e82' : def.primaryColor}
                        stroke={isConf ? '#9e2621' : '#3a332a'}
                        strokeWidth={isSel || isConf ? 1.8 : 1}
                      />
                      <circle r={1.4} fill="#fffaf0" pointerEvents="none" />
                    </g>
                  );
                }
                const fw = def.widthM * scale;
                const fd = def.depthM * scale;
                return (
                  <g
                    key={item.id}
                    data-testid={`furniture-item-${item.id}`}
                    data-item-id={item.id}
                    data-def-id={item.defId}
                    data-local-x={item.x}
                    data-local-z={item.z}
                    transform={`translate(${toSvgX(item.x)} ${toSvgY(item.z)}) rotate(${-item.rotDeg})`}
                    style={{
                      cursor:
                        drawWallMode || toolMode === 'continuous_furniture' || toolMode === 'continuous_wall' || toolMode === 'continuous_window'
                          ? 'crosshair'
                          : toolMode === 'eyedropper'
                            ? 'copy'
                            : 'grab',
                    }}
                    onPointerDown={(e) => {
                      if (toolMode === 'eyedropper') {
                        e.stopPropagation();
                        if (e.button !== 0) return;
                        const s = sampleFromFurniture(item, effectiveFloor);
                        setSample(s);
                        setFurnCat(def.category);
                        setToolMode('continuous_furniture');
                        setGroupConflictMsg(null);
                        setDragNotice(`已取样「${def.name}」，点击平面图连续放置（右键或 Esc 退出）`);
                        return;
                      }
                      if (toolMode !== 'select') return;
                      if (drawWallMode) return;
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      const p = clientToLocal(e.clientX, e.clientY);
                      if (e.shiftKey) {
                        const nextSel = toggleSelectionId(selectedItemIdsRef.current, item.id, true);
                        setSelectedItemIds(nextSel);
                        setSelectedItemId(nextSel.includes(item.id) ? item.id : (nextSel[0] ?? null));
                        setGroupConflictMsg(null);
                        return;
                      }
                      svgRef.current?.setPointerCapture(e.pointerId);
                      const currentSel = selectedItemIdsRef.current;
                      const dragIds =
                        currentSel.includes(item.id) && currentSel.length > 0 ? [...currentSel] : [item.id];
                      setSelectedItemIds(dragIds);
                      setSelectedItemId(item.id);
                      setTab('furniture');
                      setGroupConflictMsg(null);
                      setDragNotice(null);
                      groupPreviewRef.current = null;
                      dragStateRef.current = {
                        kind: 'furniture',
                        anchorId: item.id,
                        dragIds,
                        offsetX: p.x - item.x,
                        offsetZ: p.z - item.z,
                        snapshot: cloneHouseDesignSnapshot(design),
                        floor: effectiveFloor,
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

              {/* Live dashed footprint preview while dragging a wall or wing! */}
              {dragPreview && (
                <g pointerEvents="none">
                  <polygon
                    points={dragPreview.footprint.map((p) => `${toSvgX(p.x)},${toSvgY(p.z)}`).join(' ')}
                    fill={dragPreview.ok ? 'rgba(44,158,130,0.14)' : 'rgba(217,75,69,0.14)'}
                    stroke={dragPreview.ok ? '#2c9e82' : '#d94b45'}
                    strokeWidth={2.5}
                    strokeDasharray="6 3"
                  />
                  {dragPreview.errorX !== undefined && dragPreview.errorZ !== undefined && (
                    <g>
                      <circle
                        cx={toSvgX(dragPreview.errorX)}
                        cy={toSvgY(dragPreview.errorZ)}
                        r={10}
                        fill="rgba(217,75,69,0.22)"
                        stroke="#d94b45"
                        strokeWidth={2}
                      />
                      <circle cx={toSvgX(dragPreview.errorX)} cy={toSvgY(dragPreview.errorZ)} r={3.5} fill="#d94b45" />
                    </g>
                  )}
                </g>
              )}

              {/* Snap alignment guides (`02-19`): wall=teal, furniture=amber */}
              {snapGuides.map((g, idx) => {
                const stroke = g.kind === 'item' ? '#c98b24' : '#2c9e82';
                const x1 = g.axis === 'x' ? toSvgX(g.pos) : toSvgX(g.from);
                const y1 = g.axis === 'x' ? toSvgY(g.from) : toSvgY(g.pos);
                const x2 = g.axis === 'x' ? toSvgX(g.pos) : toSvgX(g.to);
                const y2 = g.axis === 'x' ? toSvgY(g.to) : toSvgY(g.pos);
                return (
                  <line
                    key={`snap_${idx}`}
                    data-testid="snap-guide"
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={1.4}
                    strokeDasharray="4 3"
                    pointerEvents="none"
                  />
                );
              })}

              {/* Group move conflict ghosts: red rings around conflicting items + error marker */}
              {groupPreview && !groupPreview.ok && (
                <g pointerEvents="none" data-testid="group-conflict-ghost">
                  {groupPreview.conflictItemIds.map((cid) => {
                    const it = getFloorFurniture(groupPreview.previewDesign, effectiveFloor).find((f) => f.id === cid);
                    if (!it) return null;
                    const def = FURNITURE_DEFS[it.defId];
                    const r = Math.max(def.widthM, def.depthM) * scale * 0.5 + 4;
                    return (
                      <circle
                        key={`gconf_${cid}`}
                        cx={toSvgX(it.x)}
                        cy={toSvgY(it.z)}
                        r={r}
                        fill="rgba(217,75,69,0.12)"
                        stroke="#d94b45"
                        strokeWidth={2.4}
                        strokeDasharray="4 2"
                      />
                    );
                  })}
                  {groupPreview.errorX !== undefined && groupPreview.errorZ !== undefined && (
                    <g>
                      <circle
                        cx={toSvgX(groupPreview.errorX)}
                        cy={toSvgY(groupPreview.errorZ)}
                        r={11}
                        fill="rgba(217,75,69,0.22)"
                        stroke="#d94b45"
                        strokeWidth={2}
                      />
                      <circle cx={toSvgX(groupPreview.errorX)} cy={toSvgY(groupPreview.errorZ)} r={3.5} fill="#d94b45" />
                    </g>
                  )}
                </g>
              )}

              {/* Continuous furniture ghost preview */}
              {toolMode === 'continuous_furniture' && furnPreview && furnPreviewItem && (
                <g
                  data-testid="furniture-ghost-preview"
                  pointerEvents="none"
                  transform={`translate(${toSvgX(furnPreviewItem.x)} ${toSvgY(furnPreviewItem.z)}) rotate(${-furnPreviewItem.rotDeg})`}
                >
                  <rect
                    x={-(FURNITURE_DEFS[furnPreviewItem.defId].widthM * scale) * 0.5}
                    y={-(FURNITURE_DEFS[furnPreviewItem.defId].depthM * scale) * 0.5}
                    width={FURNITURE_DEFS[furnPreviewItem.defId].widthM * scale}
                    height={FURNITURE_DEFS[furnPreviewItem.defId].depthM * scale}
                    rx={2}
                    fill={furnPreview.ok ? 'rgba(44,158,130,0.22)' : 'rgba(217,75,69,0.24)'}
                    stroke={furnPreview.ok ? '#2c9e82' : '#d94b45'}
                    strokeWidth={1.8}
                    strokeDasharray="4 2"
                  />
                </g>
              )}

              {/* Continuous window ghost preview */}
              {toolMode === 'continuous_window' && winPreview && winPreviewResolved && (
                <g data-testid="window-ghost-preview" pointerEvents="none">
                  {(() => {
                    const horiz = winPreviewResolved.edge.axis === 'x';
                    const len = winPreview.window.widthM * scale;
                    return (
                      <rect
                        x={toSvgX(winPreviewResolved.x) - (horiz ? len * 0.5 : 4)}
                        y={toSvgY(winPreviewResolved.z) - (horiz ? 4 : len * 0.5)}
                        width={horiz ? len : 8}
                        height={horiz ? 8 : len}
                        rx={2}
                        fill={winPreview.ok ? 'rgba(44,158,130,0.4)' : 'rgba(217,75,69,0.45)'}
                        stroke={winPreview.ok ? '#2c9e82' : '#d94b45'}
                        strokeWidth={1.8}
                        strokeDasharray="3 2"
                      />
                    );
                  })()}
                </g>
              )}

              {/* Continuous wall in-progress line preview */}
              {toolMode === 'continuous_wall' && drawWallStart && wallCursor && (
                <g pointerEvents="none">
                  <line
                    x1={toSvgX(drawWallStart.x)}
                    y1={toSvgY(drawWallStart.z)}
                    x2={toSvgX(wallCursor.x)}
                    y2={toSvgY(wallCursor.z)}
                    stroke="#c98b24"
                    strokeWidth={Math.max(4, HOUSE_LIMITS.interiorWallThicknessM * scale)}
                    strokeOpacity={0.6}
                    strokeDasharray="5 3"
                  />
                  <circle cx={toSvgX(wallCursor.x)} cy={toSvgY(wallCursor.z)} r={4} fill="#f7e3b6" stroke="#9b6216" strokeWidth={1.5} />
                </g>
              )}

              {/* Marquee selection rectangle */}
              {marqueeBox && (
                <rect
                  data-testid="marquee-rect"
                  x={toSvgX(Math.min(marqueeBox.x0, marqueeBox.x1))}
                  y={toSvgY(Math.min(marqueeBox.z0, marqueeBox.z1))}
                  width={Math.abs(marqueeBox.x1 - marqueeBox.x0) * scale}
                  height={Math.abs(marqueeBox.z1 - marqueeBox.z0) * scale}
                  fill="rgba(44,158,130,0.14)"
                  stroke="#2c9e82"
                  strokeWidth={1.6}
                  strokeDasharray="5 3"
                  pointerEvents="none"
                />
              )}

              {/* Per-edge Move (●) and Wing/Courtyard Split-Pull (◆) Handles */}
              {!drawWallMode && toolMode === 'select' && footprintEdges.map((edge) => {
                const cursor = edge.axis === 'x' ? 'ns-resize' : 'ew-resize';
                const ux = (edge.x2 - edge.x1) / edge.length;
                const uz = (edge.z2 - edge.z1) / edge.length;
                const wingSpans: Array<{ key: string; s: number; e: number; posDist: number; title: string }> = [];
                if (edge.length >= 3.8) {
                  const halfSpan = Math.max(2.0, Math.round((edge.length * 0.45) * 4) / 4);
                  // Corner wing handles (easily drag out an L-shape side wing!)
                  wingSpans.push({
                    key: 'w_l',
                    s: 0,
                    e: Math.min(edge.length - 1.5, halfSpan),
                    posDist: Math.min(edge.length - 1.5, halfSpan) * 0.5,
                    title: '拖动此菱形：拉出侧翼（L形）或推入凹角',
                  });
                  wingSpans.push({
                    key: 'w_r',
                    s: Math.max(1.5, edge.length - halfSpan),
                    e: edge.length,
                    posDist: (Math.max(1.5, edge.length - halfSpan) + edge.length) * 0.5,
                    title: '拖动此菱形：拉出侧翼（L形）或推入凹角',
                  });
                }
                if (edge.length >= 5.25) {
                  // Center alcove handle (easily carve a U-shaped concave courtyard!)
                  const mStart = Math.round((edge.length * 0.28) * 4) / 4;
                  const mEnd = Math.round((edge.length * 0.72) * 4) / 4;
                  wingSpans.push({
                    key: 'w_m',
                    s: mStart,
                    e: mEnd,
                    posDist: edge.length * 0.5,
                    title: '拖动此菱形：向内推形成 U 形凹院',
                  });
                }
                const outPx = 11;
                return (
                  <g key={`eh_${edge.index}`}>
                    {wingSpans.map((ws) => {
                      const wx = edge.x1 + ux * ws.posDist;
                      const wz = edge.z1 + uz * ws.posDist;
                      const hx = toSvgX(wx) + edge.outNx * (ws.key === 'w_m' ? outPx + 7 : 0);
                      const hy = toSvgY(wz) + edge.outNz * (ws.key === 'w_m' ? outPx + 7 : 0);
                      return (
                        <g
                          key={ws.key}
                          transform={`translate(${hx} ${hy}) rotate(45)`}
                          style={{ cursor }}
                          data-testid={`edge-${edge.index}-${ws.key}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            svgRef.current?.setPointerCapture(e.pointerId);
                            setDragNotice(null);
                            setSelectedEdgeIndex(edge.index);
                            dragStateRef.current = {
                              kind: 'wall_wing',
                              edge,
                              startDistM: ws.s,
                              endDistM: ws.e,
                              basePoly: structuredClone(footprint),
                              snapshot: structuredClone(design),
                              baseCost: evaluation.totalDesignCost,
                            };
                          }}
                        >
                          <title>{ws.title}</title>
                          <rect x={-4.6} y={-4.6} width={9.2} height={9.2} rx={1.2} fill="#f7e3b6" stroke="#9b6216" strokeWidth={1.6} />
                        </g>
                      );
                    })}
                    {/* Whole-edge move handle (●) */}
                    <circle
                      cx={toSvgX(edge.midX)}
                      cy={toSvgY(edge.midZ)}
                      r={5.8}
                      fill="#fffdf8"
                      stroke="#2c9e82"
                      strokeWidth={2.2}
                      style={{ cursor }}
                      data-testid={`edge-${edge.index}-move`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        svgRef.current?.setPointerCapture(e.pointerId);
                        setDragNotice(null);
                        setSelectedEdgeIndex(edge.index);
                        dragStateRef.current = {
                          kind: 'wall_move',
                          edge,
                          basePoly: structuredClone(footprint),
                          snapshot: structuredClone(design),
                          baseCost: evaluation.totalDesignCost,
                        };
                      }}
                    >
                      <title>拖动整段外墙（松手前 Esc 或右键可取消）</title>
                    </circle>
                  </g>
                );
              })}

              {/* In-progress drawn wall start dot */}
              {drawWallStart && (
                <circle cx={toSvgX(drawWallStart.x)} cy={toSvgY(drawWallStart.z)} r={5} fill="#e39b2e" stroke="#fff" strokeWidth={1.5} />
              )}
            </svg>
            {/* Status & drag banners live below the SVG so the interactive floorplan never jumps mid-drag! */}
            {groupPreview && !groupPreview.ok && (
              <div
                data-testid="group-conflict-banner"
                role="alert"
                className="mt-1.5 min-w-0 break-words rounded-lg bg-[var(--lc-danger-soft)] px-2 py-1 text-[11px] font-bold text-[var(--lc-danger)]"
              >
                {groupConflictMsg ?? groupPreview.reason ?? '组内家具有冲突，松手将整组取消'} · 红色幽灵仅预览，松手整组取消
              </div>
            )}
            {furnPreview && !furnPreview.ok && toolMode === 'continuous_furniture' && (
              <div
                data-testid="furn-preview-warn"
                className="mt-1.5 min-w-0 break-words rounded-lg bg-[var(--lc-danger-soft)] px-2 py-1 text-[11px] font-bold text-[var(--lc-danger)]"
              >
                {furnPreview.reason ?? '此处无法放置该家具'}
              </div>
            )}
            {dragPreview && (
              <div
                className={`mt-1.5 flex min-w-0 items-start justify-between gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                  dragPreview.ok
                    ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                    : 'bg-[var(--lc-danger-soft)] text-[var(--lc-danger)]'
                }`}
              >
                <span>
                  {dragPreview.ok
                    ? `预览：面积 ${dragPreview.areaDeltaM2 >= 0 ? '+' : ''}${dragPreview.areaDeltaM2}㎡ · 差价 ${dragPreview.costDelta >= 0 ? '+' : ''}$${dragPreview.costDelta} · 入口${dragPreview.entranceClear ? '✓' : '阻'}`
                    : dragPreview.error ?? '位置冲突'}
                </span>
                <span className="opacity-80">Esc取消</span>
              </div>
            )}
            {!dragPreview && dragNotice && !(groupConflictMsg && selectionSummary.count > 0 && dragNotice === groupConflictMsg) && (
              <div className="mt-1.5 flex min-w-0 items-start justify-between gap-1 rounded-lg bg-[#fdf3de] px-2 py-1 text-[11px] font-semibold text-[#8a5210]">
                <span className="min-w-0 flex-1 break-words">{dragNotice}</span>
                <button type="button" onClick={() => setDragNotice(null)} className="ml-1 opacity-70 hover:opacity-100">×</button>
              </div>
            )}
            {selectionSummary.count > 0 && (
              <div className="mt-1.5 w-full min-w-0">
                <HouseToolsSelectionBar
                  selectedCount={selectionSummary.count}
                  selectedCost={selectionSummary.totalCost}
                  selectedBeds={selectionSummary.totalBeds}
                  conflictMessage={groupConflictMsg}
                  onRotateGroup={handleRotateGroup}
                  onDeleteGroup={handleDeleteGroup}
                  onClearSelection={handleClearSelection}
                  onSampleSelected={selectionSummary.count === 1 ? handleSampleSelected : undefined}
                />
              </div>
            )}
            <div className="mt-1.5 min-w-0 break-words text-[11px] leading-snug text-[var(--lc-ink-muted)]">
              <span className="font-bold text-[var(--lc-accent)]">●</span> 推整墙 · <span className="font-bold text-[#8a5210]">◆</span> 拉出侧翼或内推凹院（松手前 Esc 取消）· 拖拽蓝窗与家具微调 · <span className="font-bold">I</span> 取样 / <span className="font-bold">R</span> 旋转 / 按住 <span className="font-bold">Alt</span> 临时脱离吸附 · 空白拖拽框选，Shift 加选。
              {hoverLocal && (
                <span className="tabular-nums"> · 光标 ({hoverLocal.x.toFixed(2)}, {hoverLocal.z.toFixed(2)})</span>
              )}
            </div>
          </div>
        )}
      </div>

      {cameraMode === 'eye' && (
        <FirstPersonDecorHud
          design={design}
          brush={decorBrush}
          aimTarget={fpAim.hit.kind === 'none' ? null : fpAim.hit}
          placementValid={fpAim.preview?.valid ?? true}
          placementReason={fpAim.preview?.reason}
          wheelOpen={fpWheelOpen}
          canUndo={history.length > 0}
          canRedo={future.length > 0}
          estimatedValue={evaluation.estimatedValue}
          comfortScore={evaluation.comfortScore}
          designValid={evaluation.valid}
          toast={fpToast}
          simpleHints={fpSimpleHints}
          onChangeBrush={updateDecorBrush}
          onToggleWheel={(open) => setFpWheelOpen((v) => (open === undefined ? !v : open))}
          onSelectMode={(mode) => {
            updateDecorBrush({ mode, pickedItemId: null });
            setFpWheelOpen(false);
          }}
          onApplyMoodPreset={handleApplyMoodPreset}
          onUndo={() => {
            handleUndo();
            setFpToast({ id: Date.now(), text: '已撤销上一步操作' });
          }}
          onRedo={() => {
            handleRedo();
            setFpToast({ id: Date.now(), text: '已重做上一步操作' });
          }}
          onDeleteTargeted={() => gameController.triggerFirstPersonDecorDelete()}
          onToggleSimpleHints={() => setFpSimpleHints((v) => !v)}
          onExitToEditor={() => switchCamera('iso')}
          onSaveAndClose={() => gameController.saveHouseDesign(editingHouse.buildingId, designRef.current, yawDeg)}
          onClearToast={() => setFpToast(null)}
          onPrimaryAction={() => gameController.triggerFirstPersonDecorAction()}
        />
      )}
    </div>
  );
}
