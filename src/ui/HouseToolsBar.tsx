import type { ReactElement, ReactNode } from 'react';
import { Magnet, MousePointer2, Pipette, RotateCcw, RotateCw, Trash2, X, Layers, BrickWall, AppWindow } from 'lucide-react';
import { SNAP_STEP_OPTIONS, type BuildToolMode, type EyedropperSample, type SnapConfig, type SnapStepM } from '../house/houseTools';

export interface HouseToolsBarProps {
  toolMode: BuildToolMode;
  onChangeToolMode: (mode: BuildToolMode) => void;
  snapConfig: SnapConfig;
  onToggleSnap: () => void;
  onChangeSnapStep: (step: SnapStepM) => void;
  sample: EyedropperSample | null;
  onRotateSample?: () => void;
  onClearSample: () => void;
  hasFurnitureSample: boolean;
  /** True when user is holding Alt to temporarily bypass snap. */
  altBypassActive: boolean;
}

interface ToolItem {
  mode: BuildToolMode;
  label: string;
  title: string;
  testId: string;
  icon: ReactNode;
}

const TOOLS: ToolItem[] = [
  { mode: 'select', label: '选择', title: '选择：点击选择，空白处拖动可框选多选', testId: 'tool-select', icon: <MousePointer2 size={13} /> },
  { mode: 'eyedropper', label: '取样', title: '取样（快捷键 I）：提取家具或建材样本', testId: 'tool-eyedropper', icon: <Pipette size={13} /> },
  { mode: 'continuous_furniture', label: '连放', title: '连续放置家具样本；未取样时可先切换，再取家具样本', testId: 'tool-continuous-furniture', icon: <Layers size={13} /> },
  { mode: 'continuous_wall', label: '连墙', title: '连续绘制墙体', testId: 'tool-continuous-wall', icon: <BrickWall size={13} /> },
  { mode: 'continuous_window', label: '连窗', title: '连续布置窗户', testId: 'tool-continuous-window', icon: <AppWindow size={13} /> },
];

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-[var(--lc-accent)] focus-visible:outline-offset-1';
const ICON_BUTTON = `lc-btn inline-flex shrink-0 items-center justify-center rounded border transition-colors ${FOCUS} disabled:cursor-not-allowed disabled:opacity-45`;

export function HouseToolsBar(props: HouseToolsBarProps): ReactElement {
  const {
    toolMode,
    onChangeToolMode,
    snapConfig,
    onToggleSnap,
    onChangeSnapStep,
    sample,
    onRotateSample,
    onClearSample,
    hasFurnitureSample,
    altBypassActive,
  } = props;
  const snapActive = snapConfig.enabled || altBypassActive;

  return (
    <section
      className="w-full max-w-full rounded-lg border p-1.5"
      style={{
        background: 'var(--lc-surface)',
        borderColor: 'var(--lc-border)',
        color: 'var(--lc-ink)',
      }}
      aria-label="建造工具面板"
    >
      <div className="flex w-full min-w-0 items-center gap-1" role="toolbar" aria-label="平面图建造工具">
        {TOOLS.map((item) => {
          const active = toolMode === item.mode;
          const needsSample = item.mode === 'continuous_furniture' && !hasFurnitureSample;
          return (
            <button
              key={item.mode}
              type="button"
              data-testid={item.testId}
              title={needsSample ? `${item.title}（当前尚无家具样本，可先取样）` : item.title}
              aria-label={item.label}
              aria-pressed={active}
              onClick={() => onChangeToolMode(item.mode)}
              className={`lc-btn flex h-7 min-w-0 flex-1 items-center justify-center gap-1 rounded border px-1 text-[11px] font-medium transition-colors ${FOCUS}`}
              style={{
                background: active ? 'var(--lc-accent-soft)' : 'var(--lc-surface-soft)',
                borderColor: active ? 'var(--lc-accent)' : 'var(--lc-border)',
                color: active ? 'var(--lc-accent)' : 'var(--lc-ink)',
              }}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
              {needsSample && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: 'var(--lc-amber)' }}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-1 flex w-full min-w-0 items-center justify-between gap-1.5">
        <button
          type="button"
          data-testid="snap-toggle"
          title={altBypassActive ? 'Alt 自由微调中：临时绕过吸附' : snapConfig.enabled ? '关闭网格吸附' : '开启网格吸附'}
          aria-label={altBypassActive ? '自由微调，Alt 绕过吸附' : snapConfig.enabled ? '关闭吸附' : '开启吸附'}
          aria-pressed={snapActive}
          onClick={onToggleSnap}
          className={`${ICON_BUTTON} h-7 gap-1 px-2 text-[11px] font-medium`}
          style={{
            background: altBypassActive
              ? 'var(--lc-amber-soft)'
              : snapConfig.enabled
                ? 'var(--lc-accent-soft)'
                : 'var(--lc-surface-soft)',
            borderColor: altBypassActive
              ? 'var(--lc-amber)'
              : snapConfig.enabled
                ? 'var(--lc-accent)'
                : 'var(--lc-border)',
            color: altBypassActive
              ? 'var(--lc-amber)'
              : snapConfig.enabled
                ? 'var(--lc-accent)'
                : 'var(--lc-ink-muted)',
          }}
        >
          <Magnet size={12} className="shrink-0" />
          {altBypassActive ? (
            <span data-testid="snap-alt-badge" className="whitespace-nowrap">自由(Alt)</span>
          ) : (
            <span className="whitespace-nowrap">{snapConfig.enabled ? '吸附' : '无吸附'}</span>
          )}
        </button>

        <div
          className="flex min-w-0 items-center gap-0.5 rounded border p-0.5"
          style={{ background: 'var(--lc-surface-soft)', borderColor: 'var(--lc-border)' }}
          role="group"
          aria-label="吸附网格步长"
        >
          {SNAP_STEP_OPTIONS.map((step) => {
            const active = snapConfig.stepM === step;
            return (
              <button
                key={step}
                type="button"
                data-testid={`snap-step-${step}`}
                title={`设置吸附步长为 ${step} 米`}
                aria-label={`吸附步长 ${step} 米`}
                aria-pressed={active}
                onClick={() => onChangeSnapStep(step)}
                className={`lc-btn tabular-nums h-6 rounded px-1.5 text-[11px] transition-colors ${FOCUS}`}
                style={{
                  background: active ? 'var(--lc-accent-soft)' : 'transparent',
                  color: active ? 'var(--lc-accent)' : 'var(--lc-ink-muted)',
                  boxShadow: active ? 'inset 0 0 0 1px var(--lc-accent)' : undefined,
                }}
              >
                {step}
              </button>
            );
          })}
        </div>
      </div>

      {sample !== null && (
        <div
          data-testid="active-sample-pill"
          className="mt-1 flex w-full min-w-0 items-center gap-1.5 rounded border px-2 py-1 text-[11px]"
          style={{
            background: 'var(--lc-surface-strong)',
            borderColor: 'var(--lc-accent)',
          }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: 'var(--lc-accent)' }}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate font-medium" title={sample.label}>
            {sample.label}
          </span>
          {hasFurnitureSample && (
            <button
              type="button"
              data-testid="sample-rotate-btn"
              title={onRotateSample ? '旋转家具样本 45°' : '当前不可旋转样本'}
              aria-label="旋转样本 45 度"
              disabled={!onRotateSample}
              onClick={onRotateSample}
              className={`${ICON_BUTTON} h-6 gap-1 px-1.5 whitespace-nowrap`}
              style={{
                background: 'var(--lc-accent-soft)',
                borderColor: 'var(--lc-border)',
                color: 'var(--lc-accent)',
              }}
            >
              <RotateCw size={11} />
              旋转45°
            </button>
          )}
          <button
            type="button"
            data-testid="sample-clear-btn"
            title="清除当前样本"
            aria-label="清除样本"
            onClick={onClearSample}
            className={`${ICON_BUTTON} h-6 w-6 hover:bg-[var(--lc-danger-soft)]`}
            style={{ borderColor: 'transparent', color: 'var(--lc-ink-muted)' }}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </section>
  );
}

export interface HouseToolsSelectionBarProps {
  selectedCount: number;
  selectedCost: number;
  selectedBeds: number;
  /** Optional conflict message from last cancelled group move/rotate. */
  conflictMessage?: string | null;
  onRotateGroup: (deltaDeg: number) => void;
  onDeleteGroup: () => void;
  onClearSelection: () => void;
  /** Optional quick button to sample the single selected furniture item. */
  onSampleSelected?: () => void;
}

export function HouseToolsSelectionBar(props: HouseToolsSelectionBarProps): ReactElement | null {
  const {
    selectedCount,
    selectedCost,
    selectedBeds,
    conflictMessage,
    onRotateGroup,
    onDeleteGroup,
    onClearSelection,
    onSampleSelected,
  } = props;

  if (selectedCount === 0) return null;

  const single = selectedCount === 1;
  const summary = `已选 ${selectedCount} 件 · $${selectedCost}${selectedBeds > 0 ? ` · ${selectedBeds}床` : ''}`;
  const neutralStyle = {
    background: 'var(--lc-surface-soft)',
    borderColor: 'var(--lc-border)',
    color: 'var(--lc-ink)',
  };

  return (
    <section
      className="w-full max-w-full rounded-lg border p-1.5"
      style={{
        background: 'var(--lc-surface)',
        borderColor: 'var(--lc-border-strong)',
        color: 'var(--lc-ink)',
      }}
      aria-label="已选对象操作"
    >
      <div className="flex w-full min-w-0 items-center gap-1">
        <span
          data-testid="selection-summary"
          title={summary}
          className="tabular-nums min-w-0 flex-1 truncate px-1 text-[11px] font-semibold"
        >
          {summary}
        </span>

        <button
          type="button"
          data-testid="group-rot-ccw"
          title="整组逆时针旋转 45°"
          aria-label="逆时针旋转 45 度"
          onClick={() => onRotateGroup(-45)}
          className={`${ICON_BUTTON} h-6 w-6 hover:bg-[var(--lc-accent-soft)]`}
          style={neutralStyle}
        >
          <RotateCcw size={12} />
        </button>
        <button
          type="button"
          data-testid="group-rot-cw"
          title="整组顺时针旋转 45°"
          aria-label="顺时针旋转 45 度"
          onClick={() => onRotateGroup(45)}
          className={`${ICON_BUTTON} h-6 gap-0.5 px-1 text-[10px] hover:bg-[var(--lc-accent-soft)]`}
          style={neutralStyle}
        >
          <RotateCw size={11} />
          <span className="tabular-nums">45°</span>
        </button>
        <button
          type="button"
          data-testid="group-rot-90"
          title="整组顺时针旋转 90°"
          aria-label="顺时针旋转 90 度"
          onClick={() => onRotateGroup(90)}
          className={`${ICON_BUTTON} tabular-nums h-6 px-1 text-[10px] hover:bg-[var(--lc-accent-soft)]`}
          style={neutralStyle}
        >
          +90°
        </button>
        {single && onSampleSelected && (
          <button
            type="button"
            data-testid="selection-sample-btn"
            title="取样当前选中的家具"
            aria-label="取样当前选中家具"
            onClick={onSampleSelected}
            className={`${ICON_BUTTON} h-6 px-1.5 text-[10px] hover:bg-[var(--lc-accent-soft)]`}
            style={{ ...neutralStyle, color: 'var(--lc-accent)' }}
          >
            取样
          </button>
        )}
        <button
          type="button"
          data-testid="group-delete"
          title="删除所选对象"
          aria-label="删除所选对象"
          onClick={onDeleteGroup}
          className={`${ICON_BUTTON} h-6 gap-0.5 px-1.5 text-[10px] hover:bg-[var(--lc-danger-soft)]`}
          style={{ ...neutralStyle, color: 'var(--lc-danger)' }}
        >
          <Trash2 size={11} />
          <span>删除</span>
        </button>
        <button
          type="button"
          data-testid="selection-clear"
          title="取消选择"
          aria-label="清除选择"
          onClick={onClearSelection}
          className={`${ICON_BUTTON} h-6 w-6 hover:bg-[var(--lc-surface-strong)]`}
          style={{ ...neutralStyle, color: 'var(--lc-ink-muted)' }}
        >
          <X size={13} />
        </button>
      </div>

      {conflictMessage && (
        <p
          role="alert"
          className="mt-1 break-words rounded px-2 py-1 text-[11px] leading-snug"
          style={{
            background: 'var(--lc-danger-soft)',
            color: 'var(--lc-danger)',
          }}
        >
          {conflictMessage}
        </p>
      )}
    </section>
  );
}
