import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coffee,
  Copy,
  Eye,
  Magnet,
  Paintbrush,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  FLOOR_MATERIALS,
  FURNITURE_DEFS,
  INTERIOR_WALL_MATERIALS,
  type FurnitureDefId,
  type InteriorWallMaterialId,
} from '../content/furniture';
import type { FurnitureItem, HouseDesign } from '../house/houseTypes';
import {
  FURNITURE_SWATCH_PALETTES,
  ROOM_MOOD_PRESETS,
  TABLETOP_PROP_IDS,
  getPropsMountedOnHost,
  getTabletopSurfaceDef,
  isSurfaceHost,
  isSurfaceProp,
  listEditableWallFaces,
  type WallFaceKey,
} from '../house/roomStyling';

export interface RoomStyleQuickPanelProps {
  design: HouseDesign;
  floor: 1 | 2;
  selectedFurnId: string | null;
  selectedWallFaceKey: WallFaceKey | null;
  smartWallSnap: boolean;
  onToggleSmartWallSnap: () => void;
  onSelectWallFaceKey: (faceKey: WallFaceKey | null) => void;
  onApplyMoodPreset: (presetId: string) => void;
  onSetWallFaceMaterial: (faceKey: WallFaceKey, matId: InteriorWallMaterialId) => void;
  onResetWallFaceMaterial: (faceKey: WallFaceKey) => void;
  onSetFurnitureColor: (itemId: string, hex: string | undefined) => void;
  onSyncFurnitureColor: (defId: FurnitureDefId, hex: string | undefined) => void;
  onAddTabletopProp: (hostId: string, propDefId: FurnitureDefId) => void;
  onRemoveProp: (propId: string) => void;
  onEnterFirstPersonDecor: () => void;
}

interface MaterialLike {
  id: string;
  name?: string;
  color?: string;
  hex?: string;
  swatch?: string;
  primaryColor?: string;
}

const WALL_MATERIALS = Object.values(INTERIOR_WALL_MATERIALS) as unknown as MaterialLike[];
const FLOOR_MATERIAL_LIST = Object.values(FLOOR_MATERIALS) as unknown as MaterialLike[];

const WALL_MATERIAL_SHORT_NAMES: Record<string, string> = {
  plaster_warm: '奶油',
  wallpaper_sage: '薄荷',
  wallpaper_cream: '米黄',
  wainscot_blue: '海雾',
  plaster_blush: '柔粉',
};

const MOOD_PRESET_SUBTITLES: Record<string, string> = {
  warm_cream_oak: '奶油墙·暖橡木',
  moss_forest: '鼠尾草·墨绿',
  med_azure: '海雾蓝·陶土',
  wabi_linen: '亚麻灰·原木',
};

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lc-accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--lc-surface-strong)]';

function getMaterialColor(matId: string | undefined, materials: MaterialLike[], fallback: string): string {
  if (!matId) return fallback;
  const material = materials.find((entry) => entry.id === matId);
  if (!material) return fallback;
  return material.color ?? material.swatch ?? material.hex ?? material.primaryColor ?? fallback;
}

function getWallMaterialColor(matId: InteriorWallMaterialId): string {
  return getMaterialColor(matId, WALL_MATERIALS, '#e8dfcf');
}

function getWallMaterialName(matId: InteriorWallMaterialId): string {
  return WALL_MATERIALS.find((entry) => entry.id === matId)?.name ?? matId;
}

function getFloorMaterialColor(matId: string): string {
  return getMaterialColor(matId, FLOOR_MATERIAL_LIST, '#cbb497');
}

function getFurnitureName(defId: FurnitureDefId): string {
  return FURNITURE_DEFS[defId]?.name ?? defId;
}

function getFurniturePrimaryColor(defId: FurnitureDefId): string {
  return FURNITURE_DEFS[defId]?.primaryColor ?? '#cbbfa9';
}

function getFurnitureCost(defId: FurnitureDefId): number {
  return FURNITURE_DEFS[defId]?.cost ?? 0;
}

function getItemTint(item: FurnitureItem): string | undefined {
  const record = item as unknown as Record<string, unknown>;
  for (const key of ['colorOverride', 'tintHex', 'tintColor']) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

function getFloorItems(design: HouseDesign, floor: 1 | 2): FurnitureItem[] {
  if (floor === 2) {
    return Array.isArray(design.upperFloor?.furniture) ? design.upperFloor.furniture : [];
  }
  return Array.isArray(design.furniture) ? design.furniture : [];
}

export function RoomStyleQuickPanel({
  design,
  floor,
  selectedFurnId,
  selectedWallFaceKey,
  smartWallSnap,
  onToggleSmartWallSnap,
  onSelectWallFaceKey,
  onApplyMoodPreset,
  onSetWallFaceMaterial,
  onResetWallFaceMaterial,
  onSetFurnitureColor,
  onSyncFurnitureColor,
  onAddTabletopProp,
  onRemoveProp,
  onEnterFirstPersonDecor,
}: RoomStyleQuickPanelProps) {
  const wallFaces = useMemo(() => listEditableWallFaces(design, floor), [design, floor]);
  const activeWallFace = wallFaces.find((face) => face.faceKey === selectedWallFaceKey) ?? wallFaces[0];

  const floorItems = useMemo(() => getFloorItems(design, floor), [design, floor]);
  const selectedItem = useMemo(
    () => floorItems.find((item) => item.id === selectedFurnId),
    [floorItems, selectedFurnId],
  );
  const selectedColorableItem =
    selectedItem && !isSurfaceProp(selectedItem.defId) ? selectedItem : null;
  const selectedItemTint = selectedColorableItem ? getItemTint(selectedColorableItem) : undefined;
  const [draftTintHex, setDraftTintHex] = useState<string | undefined>(selectedItemTint);

  useEffect(() => {
    setDraftTintHex(selectedItemTint);
  }, [selectedColorableItem?.id, selectedItemTint]);

  const hosts = useMemo(
    () => floorItems.filter((item) => isSurfaceHost(item.defId)),
    [floorItems],
  );
  const [preferredHostId, setPreferredHostId] = useState<string>('');
  const activeHost = hosts.find((host) => host.id === preferredHostId) ?? hosts[0];
  const mountedProps = useMemo(
    () => (activeHost ? getPropsMountedOnHost(floorItems, activeHost.id) : []),
    [activeHost, floorItems],
  );
  const surfaceDef = activeHost ? getTabletopSurfaceDef(activeHost.defId) : null;
  const maxSlots = surfaceDef?.maxSlots ?? 4;
  const isHostFull = mountedProps.length >= maxSlots;

  return (
    <div
      className="w-full min-w-0 max-w-full space-y-3 overflow-x-hidden pb-4 text-[var(--lc-ink)]"
      data-testid="room-style-panel"
    >
      <section
        className="overflow-hidden rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)', boxShadow: 'var(--lc-shadow-sm)' }}
        aria-label="沉浸装修入口"
      >
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--lc-ink-muted)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--lc-accent)]" aria-hidden="true" />
          <span>像 House Flipper 一样走进房间</span>
        </div>
        <button
          type="button"
          data-testid="enter-fp-decor-btn"
          onClick={onEnterFirstPersonDecor}
          aria-label="走进沉浸装修，进入第一人称装修模式"
          className={`lc-btn flex w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-[13px] font-semibold text-white shadow-sm hover:bg-[var(--lc-accent-hover)] ${focusRing}`}
          style={{ backgroundColor: 'var(--lc-accent)' }}
        >
          <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">走进沉浸装修（第一人称）</span>
          <Sparkles className="h-3.5 w-3.5 shrink-0 opacity-90" aria-hidden="true" />
        </button>
        <p className="mt-2 text-[11px] leading-4 text-[var(--lc-ink-muted)]">
          准星刷单面墙、吸放桌面小物，按 <kbd className="rounded border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] px-1 font-semibold">R</kbd> 打开工具轮盘。
        </p>
      </section>

      <section
        className="rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)' }}
        aria-labelledby="room-mood-heading"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 id="room-mood-heading" className="flex items-center gap-1.5 text-[13px] font-semibold">
            <Sparkles className="h-4 w-4 text-[var(--lc-accent)]" aria-hidden="true" />
            一键整屋氛围
          </h3>
          <span className="rounded-full bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--lc-accent)]">
            {floor === 1 ? '1F' : '2F'} 焕新
          </span>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2">
          {ROOM_MOOD_PRESETS.map((preset) => {
            const interiorColor = getWallMaterialColor(preset.interiorWallMat);
            const accentColor = getWallMaterialColor(preset.accentWallMat);
            const floorColor = getFloorMaterialColor(preset.floorMat);
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`mood-preset-${preset.id}`}
                onClick={() => onApplyMoodPreset(preset.id)}
                aria-label={`应用${preset.name}整屋氛围：${preset.desc}`}
                title={preset.desc}
                className={`lc-btn min-w-0 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface)] p-2 text-left hover:border-[var(--lc-border-strong)] hover:bg-[var(--lc-surface-strong)] ${focusRing}`}
              >
                <div className="flex h-6 w-full overflow-hidden rounded-md border border-[var(--lc-border)]">
                  <span className="flex-1" style={{ backgroundColor: interiorColor }} />
                  <span className="flex-1" style={{ backgroundColor: accentColor }} />
                  <span className="flex-1" style={{ backgroundColor: floorColor }} />
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full ring-1 ring-[var(--lc-border-strong)]"
                    style={{ backgroundColor: preset.swatchHex }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[12px] font-semibold">{preset.name}</span>
                </div>
                <p className="mt-0.5 whitespace-nowrap text-[10px] leading-3.5 text-[var(--lc-ink-muted)]">
                  {MOOD_PRESET_SUBTITLES[preset.id] ?? preset.desc}
                </p>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] leading-4 text-[var(--lc-ink-muted)]">
          一键统一内墙、主题背景墙、地板与家具呼应色。
        </p>
      </section>

      <section
        className="min-w-0 rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)' }}
        aria-labelledby="wall-face-heading"
      >
        <h3 id="wall-face-heading" className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Paintbrush className="h-4 w-4 text-[var(--lc-accent)]" aria-hidden="true" />
          按面换墙材
        </h3>

        <label htmlFor="room-wall-face-select" className="mt-2.5 block text-[11px] font-medium text-[var(--lc-ink-muted)]">
          选择要涂刷的墙面
        </label>
        <select
          id="room-wall-face-select"
          data-testid="wall-face-select"
          value={activeWallFace?.faceKey ?? ''}
          onChange={(event) => onSelectWallFaceKey(event.target.value || null)}
          disabled={wallFaces.length === 0}
          aria-label="选择要换墙材的墙面"
          className={`mt-1 w-full min-w-0 rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2 py-2 text-[12px] text-[var(--lc-ink)] outline-none hover:border-[var(--lc-border-strong)] disabled:opacity-50 ${focusRing}`}
        >
          {wallFaces.length === 0 ? <option value="">当前楼层暂无墙面</option> : null}
          {wallFaces.map((face) => (
            <option key={face.faceKey} value={face.faceKey}>
              {face.label}
              {face.isAccent ? ' · 背景墙' : ''}
            </option>
          ))}
        </select>

        {activeWallFace ? (
          <div className="mt-2 flex min-w-0 items-center justify-between gap-2 rounded-lg bg-[var(--lc-surface-soft)] px-2.5 py-1.5 text-[11px]">
            <span className="min-w-0 truncate text-[var(--lc-ink-muted)]">
              当前：<strong className="font-semibold text-[var(--lc-ink)]">{getWallMaterialName(activeWallFace.matId)}</strong>
            </span>
            <span className="shrink-0 rounded bg-[var(--lc-surface)] px-1.5 py-0.5 text-[10px] text-[var(--lc-ink-muted)]">
              {activeWallFace.scope === 'ext' ? '外墙内面' : '内隔墙'}
            </span>
          </div>
        ) : null}

        <div className="mt-2.5 grid min-w-0 grid-cols-5 gap-1.5">
          {WALL_MATERIALS.slice(0, 5).map((material) => {
            const materialId = material.id as InteriorWallMaterialId;
            const isSelected = activeWallFace?.matId === materialId;
            const color = getWallMaterialColor(materialId);
            return (
              <button
                key={material.id}
                type="button"
                onClick={() => activeWallFace && onSetWallFaceMaterial(activeWallFace.faceKey, materialId)}
                disabled={!activeWallFace}
                aria-label={`将当前墙面换成${material.name ?? material.id}`}
                title={material.name ?? material.id}
                aria-pressed={isSelected}
                className={`lc-btn group flex min-w-0 flex-col items-center rounded-lg border p-1 ${focusRing} ${
                  isSelected
                    ? 'border-[var(--lc-border-strong)] bg-[var(--lc-accent-soft)]'
                    : 'border-transparent bg-transparent hover:bg-[var(--lc-surface-soft)]'
                } disabled:opacity-40`}
              >
                <span
                  className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--lc-border-strong)] shadow-inner"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                >
                  {isSelected ? (
                    <Check className="h-4 w-4 text-[var(--lc-accent)] drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)]" />
                  ) : null}
                </span>
                <span className="mt-1 w-full text-center text-[10px] leading-3 text-[var(--lc-ink-muted)]">
                  {WALL_MATERIAL_SHORT_NAMES[material.id] ?? material.name ?? material.id}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[10px] text-[var(--lc-ink-muted)]">换色免费，放心尝试</span>
          <button
            type="button"
            onClick={() => activeWallFace && onResetWallFaceMaterial(activeWallFace.faceKey)}
            disabled={!activeWallFace}
            aria-label="恢复当前墙面的默认墙色"
            className={`lc-btn inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2 py-1 text-[11px] font-medium text-[var(--lc-ink-muted)] hover:text-[var(--lc-ink)] disabled:opacity-40 ${focusRing}`}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            恢复默认墙色
          </button>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-[var(--lc-ink-muted)]">
          也可切到「沉浸装修」用准星直接刷任意一面墙
        </p>
      </section>

      <section
        className="min-w-0 rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)' }}
        aria-labelledby="furniture-tint-heading"
      >
        <h3 id="furniture-tint-heading" className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Palette className="h-4 w-4 text-[var(--lc-accent)]" aria-hidden="true" />
          家具配色
        </h3>

        {selectedColorableItem ? (
          <>
            <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 rounded-xl bg-[var(--lc-surface-soft)] px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-6 w-6 shrink-0 rounded-lg border border-[var(--lc-border)]"
                  style={{ backgroundColor: draftTintHex ?? getFurniturePrimaryColor(selectedColorableItem.defId) }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold">
                    {getFurnitureName(selectedColorableItem.defId)}
                  </div>
                  <div className="text-[10px] text-[var(--lc-ink-muted)]">已选中的家具</div>
                </div>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-8 gap-1">
              {FURNITURE_SWATCH_PALETTES.map((swatch) => {
                const active = draftTintHex?.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => {
                      setDraftTintHex(swatch.hex);
                      onSetFurnitureColor(selectedColorableItem.id, swatch.hex);
                    }}
                    title={swatch.name}
                    aria-label={`将${getFurnitureName(selectedColorableItem.defId)}换成${swatch.name}`}
                    aria-pressed={active}
                    className={`lc-btn flex h-7 items-center justify-center rounded-md border ${focusRing} ${
                      active ? 'border-[var(--lc-accent)] ring-1 ring-[var(--lc-accent)]' : 'border-[var(--lc-border)]'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {active ? <Check className="h-3.5 w-3.5 text-[var(--lc-accent)]" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSyncFurnitureColor(selectedColorableItem.defId, draftTintHex)}
                aria-label={`同步同款的${getFurnitureName(selectedColorableItem.defId)}配色`}
                className={`lc-btn flex min-w-0 items-center justify-center gap-1 rounded-lg bg-[var(--lc-accent-soft)] px-2 py-1.5 text-[11px] font-medium text-[var(--lc-accent)] hover:bg-[var(--lc-surface-soft)] ${focusRing}`}
              >
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">同步同款</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftTintHex(undefined);
                  onSetFurnitureColor(selectedColorableItem.id, undefined);
                }}
                aria-label={`恢复${getFurnitureName(selectedColorableItem.defId)}的原色`}
                className={`lc-btn flex min-w-0 items-center justify-center gap-1 rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2 py-1.5 text-[11px] font-medium text-[var(--lc-ink-muted)] hover:text-[var(--lc-ink)] ${focusRing}`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">恢复原色</span>
              </button>
            </div>
          </>
        ) : (
          <div className="mt-2.5 rounded-xl border border-dashed border-[var(--lc-border-strong)] bg-[var(--lc-surface-soft)] p-3 text-center">
            <Palette className="mx-auto h-5 w-5 text-[var(--lc-accent)] opacity-80" aria-hidden="true" />
            <p className="mt-1.5 text-[11px] leading-4 text-[var(--lc-ink-muted)]">
              点击平面图上的家具即可换色，或切第一人称直接涂刷
            </p>
            {selectedItem && isSurfaceProp(selectedItem.defId) ? (
              <p className="mt-1 text-[10px] text-[var(--lc-amber)]">桌面小物可在下方列表中移除或重新摆放</p>
            ) : null}
          </div>
        )}
      </section>

      <section
        className="rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)' }}
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-[12px] font-semibold">
              <Magnet className="h-4 w-4 shrink-0 text-[var(--lc-accent)]" aria-hidden="true" />
              智能靠墙转身吸附
            </h3>
            <p className="mt-1 text-[10px] leading-4 text-[var(--lc-ink-muted)]">
              靠近墙面自动贴齐并朝向室内，橱柜/床头柜自动并排对齐
            </p>
          </div>
          <button
            type="button"
            data-testid="smart-wall-snap-toggle"
            role="switch"
            aria-checked={smartWallSnap}
            aria-label="切换智能靠墙转身吸附"
            onClick={onToggleSmartWallSnap}
            className={`lc-btn relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors ${focusRing} ${
              smartWallSnap
                ? 'border-[var(--lc-accent)] bg-[var(--lc-accent)]'
                : 'border-[var(--lc-border-strong)] bg-[var(--lc-surface-soft)]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all ${
                smartWallSnap ? 'left-5.5' : 'left-0.5'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      <section
        className="min-w-0 rounded-2xl border border-[var(--lc-border)] p-3"
        style={{ background: 'var(--lc-surface-strong)' }}
        aria-labelledby="tabletop-prop-heading"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="tabletop-prop-heading" className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
            <Coffee className="h-4 w-4 shrink-0 text-[var(--lc-accent)]" aria-hidden="true" />
            <span className="truncate">桌面小物快捷摆</span>
          </h3>
          {activeHost ? (
            <span
              className={`tabular-nums shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isHostFull
                  ? 'bg-[var(--lc-amber-soft)] text-[var(--lc-amber)]'
                  : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
              }`}
            >
              {mountedProps.length} / {maxSlots}
            </span>
          ) : null}
        </div>

        {hosts.length > 0 && activeHost ? (
          <>
            <label htmlFor="room-prop-host-select" className="mt-2.5 block text-[11px] font-medium text-[var(--lc-ink-muted)]">
              摆在哪张桌子 / 柜面上？
            </label>
            <select
              id="room-prop-host-select"
              data-testid="prop-host-select"
              value={activeHost.id}
              onChange={(event) => setPreferredHostId(event.target.value)}
              aria-label="选择摆放桌面小物的宿主家具"
              className={`mt-1 w-full min-w-0 rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2 py-2 text-[12px] text-[var(--lc-ink)] outline-none hover:border-[var(--lc-border-strong)] ${focusRing}`}
            >
              {hosts.map((host, index) => (
                <option key={host.id} value={host.id}>
                  {getFurnitureName(host.defId)} {hosts.filter((entry) => entry.defId === host.defId).length > 1 ? `${index + 1}` : ''}
                </option>
              ))}
            </select>

            <div className="mt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--lc-ink-muted)]">
                <span>已放小物</span>
                {isHostFull ? <span className="font-medium text-[var(--lc-amber)]">槽位已满，可先移除</span> : null}
              </div>
              {mountedProps.length > 0 ? (
                <ul className="max-h-32 space-y-1 overflow-y-auto pr-0.5 lc-scroll" aria-label="当前桌面已放小物">
                  {mountedProps.map((prop) => (
                    <li
                      key={prop.id}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1.5"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-[11px]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--lc-border)]"
                          style={{ backgroundColor: getFurniturePrimaryColor(prop.defId) }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{getFurnitureName(prop.defId)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveProp(prop.id)}
                        aria-label={`移除${getFurnitureName(prop.defId)}`}
                        className={`lc-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)] ${focusRing}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg bg-[var(--lc-surface-soft)] px-2.5 py-2 text-[11px] text-[var(--lc-ink-muted)]">
                  桌面还空着，从下面挑一件小物点缀吧。
                </div>
              )}
            </div>

            <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-1.5">
              {TABLETOP_PROP_IDS.map((defId) => {
                const cost = getFurnitureCost(defId);
                const disabled = !activeHost || isHostFull;
                return (
                  <button
                    key={defId}
                    type="button"
                    data-testid={`add-prop-${defId}`}
                    disabled={disabled}
                    onClick={() => onAddTabletopProp(activeHost.id, defId)}
                    title={disabled && isHostFull ? '桌面槽位已满，请先移除一件小物' : `添加${getFurnitureName(defId)}，$${cost}`}
                    aria-label={`添加${getFurnitureName(defId)}，价格${cost}美元${isHostFull ? '，桌面已满' : ''}`}
                    className={`lc-btn flex min-w-0 items-center gap-1.5 rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2 py-1.5 text-left hover:border-[var(--lc-border-strong)] hover:bg-[var(--lc-accent-soft)] disabled:cursor-not-allowed disabled:opacity-45 ${focusRing}`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-[var(--lc-border-strong)]"
                      style={{ backgroundColor: getFurniturePrimaryColor(defId) }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-[11px] font-medium">{getFurnitureName(defId)}</span>
                    <span className="tabular-nums shrink-0 text-[10px] font-semibold text-[var(--lc-amber)]">${cost}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="mt-2.5 rounded-xl border border-dashed border-[var(--lc-border-strong)] bg-[var(--lc-surface-soft)] p-3 text-center text-[11px] leading-4 text-[var(--lc-ink-muted)]">
            当前楼层还没有可承载小物的桌子。
            <br />
            先摆一张茶几、书桌、餐桌或床头柜吧！
          </div>
        )}

        <p className="mt-2.5 flex items-start gap-1 text-[10px] leading-4 text-[var(--lc-ink-muted)]">
          <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[var(--lc-accent)]" aria-hidden="true" />
          <span>挪动或旋转桌子时，桌面小物会自动跟着走</span>
        </p>
      </section>
    </div>
  );
}
