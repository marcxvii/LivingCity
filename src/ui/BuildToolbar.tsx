import { useEffect, useState } from 'react';
import {
  BookMarked,
  Briefcase,
  FlipHorizontal2,
  Home,
  Landmark,
  Lock,
  Move,
  RotateCw,
  Route,
  Store,
  Trash2,
  Trees,
} from 'lucide-react';
import {
  BUILDING_LIST,
  CATEGORY_META,
  type BuildingCategory,
} from '../content/buildings';
import { DECOR_STYLE_PRESETS } from '../house/housePresets';
import { gameController, type HoverHint } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import { ROAD_STYLE_LIST, type RoadDrawMode } from '../world/roadStyles';

const CAT_ICONS: Record<BuildingCategory | 'demolish', React.ReactNode> = {
  road: <Route size={18} />,
  residential: <Home size={18} />,
  commercial: <Store size={18} />,
  employment: <Briefcase size={18} />,
  civic: <Landmark size={18} />,
  landscape: <Trees size={18} />,
  demolish: <Trash2 size={18} />,
};

export function BuildToolbar() {
  const activeCategory = useGameStore((s) => s.activeCategory);
  const tool = useGameStore((s) => s.tool);
  const autoRoadEnabled = useGameStore((s) => s.autoRoadEnabled);
  const roadDrawMode = useGameStore((s) => s.roadDrawMode);
  const roadStyleSelection = useGameStore((s) => s.roadStyleSelection);
  const blueprintCount = useGameStore((s) => s.blueprints.length);
  const hud = useGameStore((s) => s.hud);
  const setActiveCategory = useGameStore((s) => s.setActiveCategory);
  const setTool = useGameStore((s) => s.setTool);
  const setAutoRoadEnabled = useGameStore((s) => s.setAutoRoadEnabled);
  const setRoadDrawMode = useGameStore((s) => s.setRoadDrawMode);
  const setRoadStyleSelection = useGameStore((s) => s.setRoadStyleSelection);
  const setShowBlueprints = useGameStore((s) => s.setShowBlueprints);
  const rotateBuildTool = useGameStore((s) => s.rotateBuildTool);
  const mirrorBuildToolX = useGameStore((s) => s.mirrorBuildToolX);
  const setBuildStyleVariant = useGameStore((s) => s.setBuildStyleVariant);
  const [hover, setHover] = useState<HoverHint>({ gx: null, gz: null });

  useEffect(() => gameController.onHoverChange(setHover), []);

  const unlocked = new Set(hud?.milestone.unlockedIds ?? []);
  const treasury = hud?.treasury ?? 0;
  const isCreative = hud?.gameMode === 'creative';

  const itemsInCategory =
    activeCategory && activeCategory !== 'demolish'
      ? BUILDING_LIST.filter((b) => b.category === activeCategory)
      : [];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-20 flex flex-col items-center gap-2 px-4">
      {/* Live placement tooltip / price feedback */}
      {tool.kind !== 'select' && (
        <div className="lc-panel-sm pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-full px-4 py-1 text-[13px]">
          {tool.kind === 'demolish' ? (
            <span className="font-semibold text-[var(--lc-danger)]">拆除模式 · 点击建筑或街道拆除（手工路返还 50%，自动路无退款）</span>
          ) : tool.kind === 'lock_road' ? (
            <span className="font-semibold text-[#8a5210]">
              锁路模式 · 点击道路格锁定或解锁（自动改路会保留锁定路）
            </span>
          ) : tool.kind === 'move' ? (
            <>
              <span className="flex items-center gap-1 font-semibold text-[var(--lc-ink)]">
                <Move size={13} />
                移动建筑（免费改路）· {tool.rotation * 90}° (R)
              </span>
              {hover.autoAdded !== undefined && hover.autoAdded > 0 && (
                <span className="tabular-nums font-semibold text-[var(--lc-accent)]">新增 +{hover.autoAdded}</span>
              )}
              {hover.autoRemoved !== undefined && hover.autoRemoved > 0 && (
                <span className="tabular-nums font-semibold text-[var(--lc-danger)]">清理 -{hover.autoRemoved}</span>
              )}
              {hover.autoKept !== undefined && hover.autoKept > 0 && (
                <span className="tabular-nums font-medium text-[#2c6e8c]">保留 {hover.autoKept}</span>
              )}
              {hover.warning ? (
                <span className="font-semibold text-[var(--lc-amber)]">{hover.warning}</span>
              ) : (
                <span className="text-[var(--lc-ink-muted)]">左键确认，右键或 Esc 取消</span>
              )}
              <button
                type="button"
                onClick={() => rotateBuildTool()}
                className="lc-btn flex items-center gap-1 rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[13px] font-semibold"
              >
                <RotateCw size={13} />
                旋转
              </button>
              <button
                type="button"
                onClick={() => setTool({ kind: 'select' })}
                className="lc-btn rounded-full bg-[var(--lc-surface-soft)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--lc-danger)]"
              >
                取消
              </button>
            </>
          ) : tool.defId === 'road' ? (
            <>
              <div className="flex items-center gap-1">
                {([
                  { id: 'line', label: '直线' },
                  { id: 'curve', label: '辅助曲线' },
                  { id: 'freehand', label: '自由手绘' },
                  { id: 'style', label: '材质刷' },
                ] as Array<{ id: RoadDrawMode; label: string }>).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRoadDrawMode(m.id)}
                    className={`lc-btn rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                      roadDrawMode === m.id
                        ? 'bg-[var(--lc-accent)] text-white'
                        : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {hover.warning ? (
                <span className="font-semibold text-[var(--lc-amber)]">{hover.warning}</span>
              ) : (
                <span className="font-medium text-[var(--lc-ink)]">
                  {roadDrawMode === 'style'
                    ? '点击或拖拽已有街道切换材质'
                    : roadDrawMode === 'freehand'
                      ? '按住左键自由手绘连续街道'
                      : roadDrawMode === 'curve'
                        ? '依次点击起点 / 控制点 / 终点'
                        : '拖拽铺设街道'}
                  {hover.cost !== undefined && hover.cost > 0 ? (
                    <span className="ml-2 tabular-nums font-bold text-[var(--lc-accent)]">
                      {isCreative ? `免费（参考 $${hover.cost}）` : `预计 $${hover.cost}`}
                    </span>
                  ) : null}
                </span>
              )}
              <button
                type="button"
                onClick={() => setTool({ kind: 'lock_road' })}
                className="lc-btn flex items-center gap-1 rounded-full bg-[var(--lc-amber-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[#8a5210]"
              >
                <Lock size={12} />
                锁路 (L)
              </button>
            </>
          ) : (
            <>
              {tool.blueprintName && (
                <span className="flex items-center gap-1 rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--lc-accent)]">
                  <BookMarked size={12} />
                  蓝图：{tool.blueprintName}
                  {tool.blueprintCost !== undefined && (
                    <span className="ml-1 tabular-nums">{isCreative ? '免费' : `$${tool.blueprintCost}`}</span>
                  )}
                </span>
              )}
              <span className="font-semibold text-[var(--lc-ink)]">
                朝向 {Math.round(tool.yawDeg ?? tool.rotation * 90)}° (R/Q/E)
              </span>
              <button
                type="button"
                onClick={() => rotateBuildTool(-15)}
                className="lc-btn rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[12px] font-semibold"
              >
                -15°
              </button>
              <button
                type="button"
                onClick={() => rotateBuildTool(15)}
                className="lc-btn rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[12px] font-semibold"
              >
                +15°
              </button>
              {tool.blueprintBaseDesign && (
                <>
                  <button
                    type="button"
                    onClick={() => mirrorBuildToolX()}
                    className={`lc-btn flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                      tool.mirroredX
                        ? 'bg-[#8a5210] text-white'
                        : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)]'
                    }`}
                  >
                    <FlipHorizontal2 size={12} />
                    镜像{tool.mirroredX ? '开' : ''} (F)
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBuildStyleVariant(undefined)}
                      className={`lc-btn rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        !tool.styleVariantId
                          ? 'bg-[var(--lc-accent)] text-white'
                          : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                      }`}
                    >
                      原色
                    </button>
                    {DECOR_STYLE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setBuildStyleVariant(p.id)}
                        className={`lc-btn rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          tool.styleVariantId === p.id
                            ? 'bg-[var(--lc-accent)] text-white'
                            : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                        }`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {autoRoadEnabled && hover.autoAdded !== undefined && hover.autoAdded > 0 && (
                <span className="tabular-nums font-semibold text-[var(--lc-accent)]">免费接路 +{hover.autoAdded} 段</span>
              )}
              {hover.warning ? (
                <span className="font-semibold text-[var(--lc-amber)]">{hover.warning}</span>
              ) : (
                <span className="text-[var(--lc-ink-muted)]">
                  {tool.blueprintName ? '连续点击批量摆放，右键/Esc 结束' : '单击放置，拖左键转镜头，右键/Esc 取消'}
                </span>
              )}
              <button
                type="button"
                onClick={() => setAutoRoadEnabled(!autoRoadEnabled)}
                className={`lc-btn rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${
                  autoRoadEnabled
                    ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                    : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                }`}
              >
                自动接路：{autoRoadEnabled ? '开' : '关'}
              </button>
              <button
                type="button"
                onClick={() => rotateBuildTool()}
                className="lc-btn flex items-center gap-1 rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[13px] font-semibold"
              >
                <RotateCw size={13} />
                旋转
              </button>
            </>
          )}
        </div>
      )}

      {/* Expandable Building Palette above Category Dock */}
      {itemsInCategory.length > 0 && (
        <div className="lc-panel lc-scroll pointer-events-auto flex flex-nowrap items-stretch justify-start gap-2 rounded-2xl p-2.5 max-w-[min(1360px,calc(100vw-32px))] overflow-x-auto overflow-y-hidden">
          {itemsInCategory.map((def) => {
            const isLocked = !isCreative && def.unlockMilestone > 0 && !unlocked.has(def.unlockMilestone);
            const canAfford = isCreative || treasury >= def.cost;
            const selected = tool.kind === 'build' && !tool.blueprintId && tool.defId === def.id;
            return (
              <button
                key={def.id}
                type="button"
                disabled={isLocked}
                onClick={() => setTool({ kind: 'build', defId: def.id, rotation: 0 })}
                className={`lc-btn flex w-[166px] shrink-0 flex-col items-start rounded-xl border p-2.5 text-left ${
                  selected
                    ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)]'
                    : isLocked
                      ? 'border-[var(--lc-border)] bg-[rgba(220,214,200,0.45)] opacity-70 cursor-not-allowed'
                      : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] hover:border-[var(--lc-border-strong)]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-4 w-4 rounded-md border border-black/15 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${def.swatchColor} 50%, ${def.accentColor} 50%)`,
                      }}
                    />
                    <span className="text-[14px] font-bold text-[var(--lc-ink)]">{def.name}</span>
                  </div>
                  {isLocked ? (
                    <Lock size={14} className="text-[var(--lc-ink-muted)]" />
                  ) : (
                    <span
                      className={`tabular-nums text-[13px] font-bold ${
                        isCreative ? 'text-[#8a5210]' : canAfford ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-danger)]'
                      }`}
                      title={isCreative ? `参考造价 $${def.cost}（自由创造免建设预算）` : undefined}
                    >
                      {isCreative ? '免费' : `$${def.cost}`}
                    </span>
                  )}
                </div>
                <div className="mt-1 line-clamp-2 text-[13px] leading-snug text-[var(--lc-ink-muted)]">
                  {isLocked ? `需达成里程碑 #${def.unlockMilestone} 解锁` : def.shortDesc}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-2.5 text-[13px] font-medium text-[var(--lc-ink)] tabular-nums">
                  {def.housingCapacity > 0 && <span>住 {def.housingCapacity} 人</span>}
                  {def.jobCapacity > 0 && <span>岗 {def.jobCapacity} · 薪 ${def.wagePerDay}</span>}
                  {def.happinessBonus > 0 && <span>幸福 +{def.happinessBonus}</span>}
                  {def.dailyUpkeep > 0 && <span className="text-[var(--lc-ink-muted)]">维护 ${def.dailyUpkeep}/日</span>}
                </div>
              </button>
            );
          })}
          {activeCategory === 'residential' && (
            <button
              type="button"
              onClick={() => setShowBlueprints(true)}
              className="lc-btn flex w-[166px] shrink-0 flex-col items-start rounded-xl border border-dashed border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] p-2.5 text-left hover:bg-[#dceee5]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookMarked size={15} className="text-[var(--lc-accent)]" />
                  <span className="text-[14px] font-bold text-[var(--lc-accent)]">个人蓝图库</span>
                </div>
                <span className="text-[12px] font-bold text-[var(--lc-accent)] tabular-nums">
                  {blueprintCount} 份 · K
                </span>
              </div>
              <div className="mt-1 text-[13px] leading-snug text-[var(--lc-ink-muted)]">
                跨存档复用住宅设计，支持镜像、配色变体与批量摆放
              </div>
            </button>
          )}
          {activeCategory === 'road' && (
            <>
              <button
                type="button"
                onClick={() => setTool(tool.kind === 'lock_road' ? { kind: 'build', defId: 'road', rotation: 0 } : { kind: 'lock_road' })}
                className={`lc-btn flex w-[176px] shrink-0 flex-col items-start rounded-xl border p-2.5 text-left ${
                  tool.kind === 'lock_road'
                    ? 'border-[#c98b24] bg-[var(--lc-amber-soft)]'
                    : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] hover:border-[var(--lc-border-strong)]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock size={15} className="text-[#8a5210]" />
                    <span className="text-[14px] font-bold text-[var(--lc-ink)]">锁定道路</span>
                  </div>
                  <span className="text-[13px] font-semibold text-[#8a5210]">L</span>
                </div>
                <div className="mt-1 text-[13px] leading-snug text-[var(--lc-ink-muted)]">
                  点击道路格保护或解锁，自动改路不会删除已锁定道路
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-1.5 border-l border-[var(--lc-border)] pl-2">
                <span className="mr-1 shrink-0 text-[12px] font-semibold text-[var(--lc-ink-muted)]">路面材质：</span>
                {ROAD_STYLE_LIST.map((st) => {
                  const active = roadStyleSelection === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      title={st.shortDesc}
                      onClick={() => setRoadStyleSelection(st.id)}
                      className={`lc-btn flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${
                        active
                          ? 'border-[var(--lc-accent)] bg-[var(--lc-accent)] text-white'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)] hover:border-[var(--lc-border-strong)]'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/15 shrink-0"
                        style={{ background: `linear-gradient(135deg, ${st.swatch} 50%, ${st.accent} 50%)` }}
                      />
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Main 7-category Construction Dock */}
      <div className="lc-panel pointer-events-auto flex items-center gap-1 rounded-2xl p-1.5">
        {CATEGORY_META.map((cat) => {
          const isDemolish = cat.id === 'demolish';
          const isActive = isDemolish ? tool.kind === 'demolish' : activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                if (isDemolish) {
                  const next = tool.kind === 'demolish';
                  setActiveCategory(next ? null : 'demolish');
                  setTool(next ? { kind: 'select' } : { kind: 'demolish' });
                } else if (activeCategory === cat.id) {
                  setActiveCategory(null);
                  setTool({ kind: 'select' });
                } else {
                  setActiveCategory(cat.id);
                  if (cat.id === 'road') setTool({ kind: 'build', defId: 'road', rotation: 0 });
                  else if (cat.id === 'landscape') setTool({ kind: 'build', defId: 'decor_tree', rotation: 0 });
                  else {
                    const first = BUILDING_LIST.find((b) => b.category === cat.id);
                    if (first && (isCreative || first.unlockMilestone === 0 || unlocked.has(first.unlockMilestone))) {
                      setTool({ kind: 'build', defId: first.id, rotation: 0 });
                    }
                  }
                }
              }}
              className={`lc-btn flex flex-col items-center justify-center rounded-xl px-4 py-1.5 min-w-[66px] ${
                isActive
                  ? isDemolish
                    ? 'bg-[var(--lc-danger)] text-white'
                    : 'bg-[var(--lc-accent)] text-white'
                  : 'text-[var(--lc-ink)] hover:bg-[var(--lc-surface-soft)]'
              }`}
              title={`${cat.label} (${cat.hotkey})`}
            >
              {CAT_ICONS[cat.id]}
              <span className="mt-0.5 text-[13px] font-semibold">{cat.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
