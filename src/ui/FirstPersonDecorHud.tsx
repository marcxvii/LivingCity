import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import {
  Paintbrush,
  Palette,
  Armchair,
  Coffee,
  Pipette,
  Move,
  Undo2,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
  Check,
  ArrowLeft,
  Magnet,
  Sparkles,
  LayoutGrid,
  HelpCircle,
} from 'lucide-react';
import {
  FURNITURE_CATEGORIES,
  FURNITURE_DEFS,
  FURNITURE_LIST,
  INTERIOR_WALL_MATERIALS,
} from '../content/furniture';
import type {
  FurnitureCategory,
  FurnitureDefId,
  InteriorWallMaterialId,
} from '../content/furniture';
import {
  FURNITURE_SWATCH_PALETTES,
  ROOM_MOOD_PRESETS,
  TABLETOP_PROP_IDS,
} from '../house/roomStyling';
import type { HouseDesign } from '../house/houseTypes';
import type {
  DecorToolMode,
  DecorBrushState,
  DecorHitTarget,
} from '../renderer/firstPersonDecor';

export interface FirstPersonDecorHudProps {
  design: HouseDesign;
  brush: DecorBrushState;
  aimTarget: DecorHitTarget | null;
  placementValid: boolean;
  placementReason?: string;
  wheelOpen: boolean;
  canUndo: boolean;
  canRedo: boolean;
  estimatedValue: number;
  comfortScore: number;
  designValid: boolean;
  toast: { id: number; text: string; canUndo?: boolean } | null;
  simpleHints: boolean;
  onChangeBrush: (patch: Partial<DecorBrushState>) => void;
  onToggleWheel: (open?: boolean) => void;
  onSelectMode: (mode: DecorToolMode) => void;
  onApplyMoodPreset: (presetId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteTargeted: () => void;
  onToggleSimpleHints: () => void;
  onExitToEditor: () => void;
  onSaveAndClose: () => void;
  onClearToast: () => void;
  onPrimaryAction?: () => void;
}

type IconComponent = ComponentType<{ className?: string; size?: number | string }>;

interface WheelEntry {
  mode: DecorToolMode;
  label: string;
  shortLabel: string;
  keyIndex: number;
  Icon: IconComponent;
}

const WHEEL_ENTRIES: ReadonlyArray<WheelEntry> = [
  { mode: 'paint_wall', label: '刷墙', shortLabel: '刷墙', keyIndex: 1, Icon: Paintbrush },
  { mode: 'tint_furn', label: '配色', shortLabel: '配色', keyIndex: 2, Icon: Palette },
  { mode: 'place_furn', label: '摆家具', shortLabel: '摆家具', keyIndex: 3, Icon: Armchair },
  { mode: 'place_prop', label: '摆小物', shortLabel: '摆小物', keyIndex: 4, Icon: Coffee },
  { mode: 'eyedropper', label: '取样', shortLabel: '取样', keyIndex: 5, Icon: Pipette },
  { mode: 'move', label: '挪动', shortLabel: '挪动', keyIndex: 6, Icon: Move },
];

const MODE_NAMES: Record<DecorToolMode, string> = {
  paint_wall: '刷墙',
  tint_furn: '配色',
  place_furn: '摆家具',
  place_prop: '摆小物',
  eyedropper: '取样复制',
  move: '挪动',
};

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lc-accent)] focus-visible:ring-offset-1';

function getMaterialHex(mat: { color?: string; hex?: string }): string {
  return mat.color ?? mat.hex ?? '#e8e0d0';
}

function getPropDef(propId: FurnitureDefId) {
  return FURNITURE_DEFS[propId];
}

export function FirstPersonDecorHud({
  brush,
  aimTarget,
  placementValid,
  placementReason,
  wheelOpen,
  canUndo,
  canRedo,
  estimatedValue,
  comfortScore,
  designValid,
  toast,
  simpleHints,
  onChangeBrush,
  onToggleWheel,
  onSelectMode,
  onApplyMoodPreset,
  onUndo,
  onRedo,
  onDeleteTargeted,
  onToggleSimpleHints,
  onExitToEditor,
  onSaveAndClose,
  onClearToast,
  onPrimaryAction,
}: FirstPersonDecorHudProps) {
  const [activeCat, setActiveCat] = useState<FurnitureCategory>('living');

  // 3.5s auto-dismiss for undo toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      onClearToast();
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [toast, onClearToast]);

  // Sync furniture category chip with current furniture definition
  useEffect(() => {
    if (brush.mode !== 'place_furn') return;
    const def = FURNITURE_DEFS[brush.furnDefId];
    if (def && def.category !== 'tabletop') {
      setActiveCat(def.category);
    }
  }, [brush.mode, brush.furnDefId]);

  // Wheel keyboard conveniences (Esc closes wheel without exiting eye mode)
  useEffect(() => {
    if (!wheelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onToggleWheel(false);
        return;
      }
      const idx = Number.parseInt(event.key, 10);
      if (idx >= 1 && idx <= WHEEL_ENTRIES.length) {
        event.preventDefault();
        event.stopPropagation();
        onSelectMode(WHEEL_ENTRIES[idx - 1]!.mode);
        onToggleWheel(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [wheelOpen, onSelectMode, onToggleWheel]);

  const nonTabletopCategories = FURNITURE_CATEGORIES.filter((c) => c.id !== 'tabletop');
  const categoryFurniture = FURNITURE_LIST.filter((def) => def.category === activeCat);
  const wallMats = INTERIOR_WALL_MATERIALS.slice(0, 5);
  const propDefs = TABLETOP_PROP_IDS.map((id) => getPropDef(id)).filter(
    (def): def is NonNullable<typeof def> => Boolean(def),
  );

  const targetKind = aimTarget?.kind ?? 'none';
  const isPlacementMode = brush.mode === 'place_furn' || brush.mode === 'place_prop';
  const hasActionableTarget =
    targetKind === 'wall_face' ||
    targetKind === 'surface' ||
    targetKind === 'furniture' ||
    (targetKind === 'floor' && isPlacementMode);

  const placementInvalid =
    isPlacementMode && !placementValid && targetKind !== 'none';

  let crosshairColor = 'rgba(255, 251, 242, 0.96)';
  if (placementInvalid) {
    crosshairColor = 'var(--lc-danger)';
  } else if (brush.mode === 'eyedropper' && targetKind !== 'none') {
    crosshairColor = 'var(--lc-amber)';
  } else if (hasActionableTarget) {
    crosshairColor = 'var(--lc-accent)';
  }

  const buildHint = (): { text: string; danger: boolean } | null => {
    if (placementInvalid && placementReason) {
      return { text: placementReason, danger: true };
    }
    if (!simpleHints || !aimTarget) return null;

    if (aimTarget.kind === 'wall_face') {
      const matName =
        INTERIOR_WALL_MATERIALS.find((m) => m.id === aimTarget.currentMatId)?.name ??
        '当前墙材';
      if (brush.mode === 'eyedropper') {
        return {
          text: `${aimTarget.label} · ${matName} — 左键取样 · 再按 Q 切回刷墙`,
          danger: false,
        };
      }
      return {
        text: `${aimTarget.label} · ${matName} — 左键粉刷 · Q 取样`,
        danger: false,
      };
    }

    if (aimTarget.kind === 'surface') {
      const propName = getPropDef(brush.propDefId)?.name ?? '桌面小物';
      if (brush.mode === 'place_prop') {
        return {
          text: `${aimTarget.label} — 左键放「${propName}」`,
          danger: false,
        };
      }
      return {
        text: `${aimTarget.label} — 切到「摆小物」装饰桌面 · Q 取样`,
        danger: false,
      };
    }

    if (aimTarget.kind === 'furniture') {
      if (brush.mode === 'move') {
        return {
          text: `${aimTarget.label} — 左键拾起 · Del 收起`,
          danger: false,
        };
      }
      if (brush.mode === 'eyedropper') {
        return {
          text: `${aimTarget.label} — 左键取样颜色与款式`,
          danger: false,
        };
      }
      return {
        text: `${aimTarget.label} — 左键改色 · Q 取样 · Del 收起`,
        danger: false,
      };
    }

    if (aimTarget.kind === 'floor') {
      if (isPlacementMode) {
        return placementValid
          ? { text: '左键靠墙放置 · [ / ] 旋转', danger: false }
          : { text: placementReason || '此处无法放置', danger: true };
      }
      if (brush.mode === 'paint_wall') {
        return { text: '对准墙面内面即可单面换材 · 可切「整层」统一焕新', danger: false };
      }
      return null;
    }

    return null;
  };

  const hint = buildHint();

  const canDeleteNow =
    Boolean(brush.pickedItemId) ||
    (aimTarget !== null && aimTarget.kind === 'furniture');

  const handleSelectWheelMode = (mode: DecorToolMode) => {
    onSelectMode(mode);
    onToggleWheel(false);
  };

  const rotateFurniture = (delta: number) => {
    const next = (brush.furnRotDeg + delta + 360) % 360;
    onChangeBrush({ furnRotDeg: next });
  };

  return (
    <div
      data-testid="fp-decor-hud"
      className="pointer-events-none fixed inset-0 z-40 select-none"
      style={{ fontFamily: 'var(--lc-font)', color: 'var(--lc-ink)' }}
    >
      {/* ── Top lightweight floating pills ─────────────────────────── */}
      <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start justify-between gap-2 sm:left-4 sm:right-4 sm:top-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="lc-panel flex items-center gap-1 rounded-full p-1">
            <button
              type="button"
              data-testid="fp-exit-eye-btn"
              onClick={onExitToEditor}
              title="退出第一人称，返回立体编辑"
              className={`lc-btn ${FOCUS_RING} flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]`}
            >
              <ArrowLeft size={14} />
              <span>返回立体</span>
            </button>
            <button
              type="button"
              data-testid="fp-save-btn"
              onClick={onSaveAndClose}
              disabled={!designValid}
              title={
                designValid
                  ? '保存当前装修搭配并返回'
                  : '当前布局存在冲突，请先消除冲突后再保存'
              }
              className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                designValid
                  ? 'bg-[var(--lc-accent)] text-white hover:bg-[var(--lc-accent-hover)]'
                  : 'cursor-not-allowed bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)] opacity-60'
              }`}
            >
              <Check size={14} />
              <span>保存</span>
            </button>
          </div>

          <div className="lc-panel-sm tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--lc-ink)]">
            <span>估值 ${estimatedValue.toLocaleString()}</span>
            <span className="text-[var(--lc-border-strong)]">·</span>
            <span>舒适度 {comfortScore}</span>
            <span className="text-[var(--lc-border-strong)]">·</span>
            <span className="flex items-center gap-1.5" title={designValid ? '布局合法' : '存在摆放冲突'}>
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  backgroundColor: designValid ? 'var(--lc-accent)' : 'var(--lc-danger)',
                }}
              />
              <span className={designValid ? '' : 'font-semibold text-[var(--lc-danger)]'}>
                {designValid ? '合法' : '冲突'}
              </span>
            </span>
          </div>
        </div>

        <div className="pointer-events-auto lc-panel flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            data-testid="fp-undo-btn"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="撤销上一步"
            title="撤销 (Ctrl+Z)"
            className={`lc-btn ${FOCUS_RING} rounded-full p-2 text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)] disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            data-testid="fp-redo-btn"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="重做"
            title="重做 (Ctrl+Y)"
            className={`lc-btn ${FOCUS_RING} rounded-full p-2 text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)] disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <Redo2 size={15} />
          </button>
          <div className="mx-0.5 h-4 w-px bg-[var(--lc-border)]" />
          <button
            type="button"
            data-testid="fp-wheel-btn"
            onClick={() => onToggleWheel()}
            aria-pressed={wheelOpen}
            aria-label="打开径向工具轮盘"
            title="径向工具轮盘 (R / Tab)"
            className={`lc-btn ${FOCUS_RING} flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold ${
              wheelOpen
                ? 'bg-[var(--lc-accent)] text-white'
                : 'text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]'
            }`}
          >
            <LayoutGrid size={14} />
            <span className="hidden sm:inline">轮盘 (R)</span>
          </button>
          <button
            type="button"
            data-testid="fp-simple-hints-toggle"
            onClick={onToggleSimpleHints}
            aria-pressed={simpleHints}
            aria-label="切换简洁提示"
            title="简洁提示开关：控制准星旁的操作提示"
            className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold ${
              simpleHints
                ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
            }`}
          >
            <HelpCircle size={14} />
            <span className="hidden md:inline">简洁提示</span>
          </button>
        </div>
      </div>

      {/* ── Center crosshair + 1-line context hint pill ────────────── */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="relative flex items-center justify-center">
          <div
            data-testid="fp-crosshair"
            role="img"
            aria-label="装修准星"
            className="pointer-events-none relative flex items-center justify-center transition-all duration-150"
            style={{
              width: hasActionableTarget ? 30 : 22,
              height: hasActionableTarget ? 30 : 22,
              borderRadius: 999,
              border: `${hasActionableTarget ? 1.8 : 1.2}px solid ${hasActionableTarget ? crosshairColor : 'rgba(255,251,242,0.85)'}`,
              boxShadow: '0 0 0 1px rgba(43,39,34,0.28), 0 2px 6px rgba(43,39,34,0.2)',
              backgroundColor: 'rgba(255, 251, 242, 0.06)',
            }}
          >
            <span
              className="block rounded-full transition-all duration-150"
              style={{
                width: 6,
                height: 6,
                backgroundColor: crosshairColor,
                boxShadow: '0 0 2px rgba(43,39,34,0.45)',
              }}
            />
          </div>

          {hint && !wheelOpen && (
            <div
              data-testid="fp-crosshair-hint"
              className={`pointer-events-none absolute left-1/2 top-[26px] -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium shadow-sm ${
                hint.danger ? 'text-[var(--lc-danger)]' : 'text-[var(--lc-ink)]'
              }`}
              style={{
                backgroundColor: 'var(--lc-surface-strong)',
                borderColor: hint.danger ? 'var(--lc-danger)' : 'var(--lc-border)',
                boxShadow: 'var(--lc-shadow-sm)',
              }}
            >
              {hint.text}
            </div>
          )}
        </div>
      </div>

      {/* ── 6-slot Radial Tool Wheel ───────────────────────────────── */}
      {wheelOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/25 backdrop-blur-[1px]"
            onClick={() => onToggleWheel(false)}
            aria-hidden="true"
          />
          <div
            data-testid="fp-radial-wheel"
            role="menu"
            aria-label="径向装修工具轮盘"
            className="relative flex h-[340px] w-[340px] items-center justify-center"
          >
            {WHEEL_ENTRIES.map((entry, index) => {
              const angleDeg = -90 + index * 60;
              const rad = (angleDeg * Math.PI) / 180;
              const x = Math.cos(rad) * 108;
              const y = Math.sin(rad) * 108;
              const active = brush.mode === entry.mode;
              const Icon = entry.Icon;
              return (
                <button
                  key={entry.mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  aria-pressed={active}
                  data-testid={`fp-wheel-${entry.mode}`}
                  onClick={() => handleSelectWheelMode(entry.mode)}
                  style={{
                    left: '50%',
                    top: '50%',
                    transform: `translate(calc(-50% + ${x.toFixed(2)}px), calc(-50% + ${y.toFixed(2)}px))`,
                    boxShadow: active ? 'var(--lc-shadow)' : 'var(--lc-shadow-sm)',
                    backgroundColor: active ? 'var(--lc-accent)' : 'var(--lc-surface-strong)',
                    color: active ? '#ffffff' : 'var(--lc-ink)',
                    borderColor: active ? 'var(--lc-accent)' : 'var(--lc-border-strong)',
                  }}
                  className={`lc-btn ${FOCUS_RING} absolute flex h-[76px] w-[76px] flex-col items-center justify-center gap-1 rounded-2xl border-2 transition-transform hover:scale-105`}
                >
                  <span
                    className={`tabular-nums absolute left-1.5 top-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                    }`}
                  >
                    {entry.keyIndex}
                  </span>
                  <Icon size={26} />
                  <span className="text-xs font-bold tracking-wide">{entry.label}</span>
                </button>
              );
            })}

            {/* Center hub */}
            <div
              className="pointer-events-auto relative flex h-[96px] w-[96px] flex-col items-center justify-center rounded-full border text-center"
              style={{
                backgroundColor: 'var(--lc-surface-strong)',
                borderColor: 'var(--lc-border-strong)',
                boxShadow: 'var(--lc-shadow-sm)',
              }}
            >
              <span className="text-sm font-bold text-[var(--lc-ink)]">
                {MODE_NAMES[brush.mode]}
              </span>
              <span className="mt-0.5 px-1 text-[10px] leading-tight text-[var(--lc-ink-muted)]">
                Esc / 空白关闭
              </span>
              <button
                type="button"
                onClick={() => onToggleWheel(false)}
                aria-label="关闭轮盘"
                className={`${FOCUS_RING} absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)] hover:text-[var(--lc-ink)]`}
              >
                <X size={12} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bottom stack: Undo Toast + Compact Glass Dock + Key hints ── */}
      <div className="absolute bottom-2.5 left-0 right-0 flex flex-col items-center gap-1.5 px-3 sm:bottom-3">
        {toast && (
          <div
            data-testid="fp-undo-toast"
            role="status"
            aria-live="polite"
            className="pointer-events-auto lc-panel-sm flex max-w-[92vw] items-center gap-3 rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--lc-ink)]"
          >
            <span className="truncate">{toast.text}</span>
            {toast.canUndo && (
              <button
                type="button"
                onClick={() => {
                  onUndo();
                  onClearToast();
                }}
                className={`lc-btn ${FOCUS_RING} flex shrink-0 items-center gap-1 rounded-full bg-[var(--lc-accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--lc-accent-hover)]`}
              >
                <Undo2 size={12} />
                <span>撤销 (Ctrl+Z)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearToast}
              aria-label="关闭提示"
              className={`${FOCUS_RING} shrink-0 rounded-full p-0.5 text-[var(--lc-ink-muted)] hover:text-[var(--lc-ink)]`}
            >
              <X size={12} />
            </button>
          </div>
        )}

        <div
          data-testid="fp-dock"
          className={`pointer-events-auto lc-panel w-[92vw] rounded-2xl px-3 py-2.5 ${
            brush.mode === 'place_prop' ? 'max-w-[920px]' : 'max-w-[780px]'
          }`}
        >
          {brush.mode === 'paint_wall' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {wallMats.map((mat) => {
                    const matId = mat.id as InteriorWallMaterialId;
                    const selected = brush.wallMatId === matId;
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        data-testid={`fp-wall-mat-${mat.id}`}
                        onClick={() => onChangeBrush({ wallMatId: matId })}
                        aria-pressed={selected}
                        title={`内墙材质：${mat.name}`}
                        className={`lc-btn ${FOCUS_RING} flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium ${
                          selected
                            ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                            : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]'
                        }`}
                      >
                        <span
                          className="block h-4 w-4 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: getMaterialHex(mat) }}
                        />
                        <span>{mat.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="刷墙范围"
                  className="flex rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-0.5 text-[11px] font-semibold"
                >
                  {(['face', 'floor'] as const).map((scope) => {
                    const selected = brush.wallScope === scope;
                    return (
                      <button
                        key={scope}
                        type="button"
                        data-testid={`fp-wall-scope-${scope}`}
                        onClick={() => onChangeBrush({ wallScope: scope })}
                        aria-pressed={selected}
                        className={`${FOCUS_RING} rounded-full px-2.5 py-1 transition-colors ${
                          selected
                            ? 'bg-[var(--lc-accent)] text-white'
                            : 'text-[var(--lc-ink)] hover:bg-[var(--lc-surface)]'
                        }`}
                      >
                        {scope === 'face' ? '仅此面' : '整层'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--lc-border)] pt-1.5">
                <span className="flex items-center gap-1 pr-1 text-[11px] font-semibold text-[var(--lc-ink-muted)]">
                  <Sparkles size={12} />
                  <span>一键氛围</span>
                </span>
                {ROOM_MOOD_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`fp-mood-${preset.id}`}
                    onClick={() => onApplyMoodPreset(preset.id)}
                    title={`应用整套氛围：${preset.desc}`}
                    className={`lc-btn ${FOCUS_RING} flex items-center gap-1.5 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-accent)] hover:bg-[var(--lc-accent-soft)]`}
                  >
                    <span
                      className="block h-3 w-3 rounded-full border border-black/15"
                      style={{ backgroundColor: preset.swatchHex }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {brush.mode === 'tint_furn' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {FURNITURE_SWATCH_PALETTES.map((swatch) => {
                  const selected = brush.tintHex === swatch.hex;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      data-testid={`fp-tint-${swatch.id}`}
                      onClick={() => onChangeBrush({ tintHex: swatch.hex })}
                      aria-pressed={selected}
                      aria-label={`配色 ${swatch.name}`}
                      title={swatch.name}
                      className={`lc-btn ${FOCUS_RING} relative flex h-8 w-8 items-center justify-center rounded-full border transition-transform ${
                        selected
                          ? 'scale-110 border-[var(--lc-accent)] ring-2 ring-[var(--lc-accent)] ring-offset-2'
                          : 'border-black/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected && (
                        <Check
                          size={14}
                          className="text-[var(--lc-ink)] drop-shadow-[0_0_2px_rgba(255,255,255,0.95)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                data-testid="fp-tint-reset"
                onClick={() => onChangeBrush({ tintHex: undefined })}
                className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1.5 text-xs font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]`}
              >
                <RotateCcw size={13} />
                <span>恢复原色</span>
              </button>
            </div>
          )}

          {brush.mode === 'place_furn' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {nonTabletopCategories.map((cat) => {
                    const selected = activeCat === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-testid={`fp-furn-cat-${cat.id}`}
                        onClick={() => setActiveCat(cat.id)}
                        aria-pressed={selected}
                        className={`lc-btn ${FOCUS_RING} rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          selected
                            ? 'bg-[var(--lc-accent)] text-white'
                            : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)] hover:bg-[var(--lc-accent-soft)]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    data-testid="fp-rotate-left"
                    onClick={() => rotateFurniture(-45)}
                    aria-label="逆时针旋转 45 度"
                    title="旋转 -45°"
                    className={`lc-btn ${FOCUS_RING} flex items-center gap-0.5 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2 py-1 text-[11px] font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]`}
                  >
                    <RotateCcw size={12} />
                    <span className="tabular-nums">45°</span>
                  </button>
                  <button
                    type="button"
                    data-testid="fp-rotate-right"
                    onClick={() => rotateFurniture(45)}
                    aria-label="顺时针旋转 45 度"
                    title="旋转 +45°"
                    className={`lc-btn ${FOCUS_RING} flex items-center gap-0.5 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2 py-1 text-[11px] font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]`}
                  >
                    <RotateCw size={12} />
                    <span className="tabular-nums">45°</span>
                  </button>
                  <button
                    type="button"
                    data-testid="fp-smart-snap-toggle"
                    onClick={() => onChangeBrush({ smartSnap: !brush.smartSnap })}
                    aria-pressed={brush.smartSnap}
                    title="智能靠墙吸附开关"
                    className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${
                      brush.smartSnap
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)]'
                    }`}
                  >
                    <Magnet size={12} />
                    <span>靠墙吸附</span>
                  </button>
                </div>
              </div>

              <div className="lc-scroll flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5">
                {categoryFurniture.map((def) => {
                  const selected = brush.furnDefId === def.id;
                  return (
                    <button
                      key={def.id}
                      type="button"
                      data-testid={`fp-furn-item-${def.id}`}
                      onClick={() => onChangeBrush({ furnDefId: def.id })}
                      aria-pressed={selected}
                      className={`lc-btn ${FOCUS_RING} tabular-nums flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
                        selected
                          ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]'
                      }`}
                    >
                      <span
                        className="block h-2.5 w-2.5 rounded-full border border-black/10"
                        style={{ backgroundColor: def.primaryColor }}
                      />
                      <span>{def.name}</span>
                      <span className="text-[11px] font-semibold text-[var(--lc-ink-muted)]">
                        ${def.cost}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {brush.mode === 'place_prop' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
              {propDefs.map((def) => {
                const selected = brush.propDefId === def.id;
                return (
                  <button
                    key={def.id}
                    type="button"
                    data-testid={`fp-prop-item-${def.id}`}
                    onClick={() => onChangeBrush({ propDefId: def.id })}
                    aria-pressed={selected}
                    title={`在桌面放置「${def.name}」`}
                    className={`lc-btn ${FOCUS_RING} tabular-nums flex items-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1 text-[12px] font-medium ${
                      selected
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]'
                    }`}
                  >
                    <span
                      className="block h-3 w-3 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: def.primaryColor }}
                    />
                    <span className="whitespace-nowrap">{def.name}</span>
                    <span className="text-[11px] font-semibold text-[var(--lc-ink-muted)]">
                      ${def.cost}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {brush.mode === 'eyedropper' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-0.5">
              <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--lc-ink)]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--lc-amber-soft)] text-[var(--lc-amber)]">
                  <Pipette size={15} />
                </span>
                <span className="truncate" data-testid="fp-eyedropper-label">
                  {brush.eyedropperLabel || '对准墙面、家具或桌面小物点击即可复制'}
                </span>
              </div>
              <span className="text-[11px] text-[var(--lc-ink-muted)]">
                取样后自动切到对应粉刷 / 配色工具
              </span>
            </div>
          )}

          {brush.mode === 'move' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--lc-ink)]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--lc-accent-soft)] text-[var(--lc-accent-hover)]">
                  <Move size={15} />
                </span>
                <span className="truncate">
                  {brush.pickedItemId
                    ? `已拾起物件 · 对准落点左键放下（角度 ${brush.furnRotDeg}°）`
                    : '对准家具或桌面小物，左键拾起挪动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="fp-move-rotate"
                  onClick={() => rotateFurniture(45)}
                  className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]`}
                >
                  <RotateCw size={12} />
                  <span>旋转 45°</span>
                </button>
                <button
                  type="button"
                  data-testid="fp-move-delete"
                  onClick={onDeleteTargeted}
                  disabled={!canDeleteNow}
                  className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    canDeleteNow
                      ? 'bg-[var(--lc-danger-soft)] text-[var(--lc-danger)] hover:bg-[var(--lc-danger)] hover:text-white'
                      : 'cursor-not-allowed bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)] opacity-50'
                  }`}
                >
                  <Trash2 size={12} />
                  <span>收起 (Del)</span>
                </button>
                <button
                  type="button"
                  data-testid="fp-move-cancel"
                  onClick={() => onChangeBrush({ pickedItemId: null })}
                  disabled={!brush.pickedItemId}
                  className={`lc-btn ${FOCUS_RING} flex items-center gap-1 rounded-full border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)] disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  <X size={12} />
                  <span>取消拾起</span>
                </button>
                {onPrimaryAction && (
                  <button
                    type="button"
                    data-testid="fp-primary-apply"
                    onClick={onPrimaryAction}
                    className={`lc-btn ${FOCUS_RING} rounded-full bg-[var(--lc-accent)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--lc-accent-hover)]`}
                  >
                    {brush.pickedItemId ? '放下' : '应用'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pointer-events-none hidden rounded-full bg-[var(--lc-surface-soft)] px-3 py-0.5 text-center text-[11px] font-medium text-[var(--lc-ink-muted)] backdrop-blur-sm sm:block">
          WASD 行走 · 拖拽/单击环顾 · 左键应用 · R/Tab 轮盘 · Q 取样 · Ctrl+Z 撤销 · Esc 退出
        </div>
      </div>
    </div>
  );
}

export default FirstPersonDecorHud;
