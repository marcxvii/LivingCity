import { useEffect, useState } from 'react';
import { BookMarked, Check, Store, Users, X } from 'lucide-react';
import { BUILDING_DEFS } from '../content/buildings';
import {
  AWNING_SWATCHES,
  COMMERCIAL_HOURS_LABELS,
  COMMERCIAL_THEMES,
  computeCommercialDecorCost,
  FACADE_SWATCHES,
  generateCommercialBlueprintSvg,
  getCommercialExtraCustomerCap,
  SEAT_OPTIONS,
  type CommercialDesign,
  type CommercialHoursMode,
} from '../content/commercial';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';

export function CommercialEditorModal() {
  const editing = useGameStore((s) => s.editingCommercial);
  const setEditing = useGameStore((s) => s.setEditingCommercial);
  const isCreative = useGameStore((s) => s.hud?.gameMode === 'creative');
  const [draft, setDraft] = useState<CommercialDesign | null>(null);
  const [bpName, setBpName] = useState('');

  useEffect(() => {
    if (editing) {
      setDraft(structuredClone(editing.design));
      setBpName(editing.design.signText);
    } else {
      setDraft(null);
    }
  }, [editing]);

  if (!editing || !draft) return null;

  const def = BUILDING_DEFS[editing.defId];
  const isMixed = editing.defId === 'mixed_shophouse';
  const prevCost = computeCommercialDecorCost(editing.design);
  const nextCost = computeCommercialDecorCost(draft);
  const costDelta = nextCost - prevCost;
  const extraCap = getCommercialExtraCustomerCap(draft);
  const svgPreview = generateCommercialBlueprintSvg(draft, isMixed);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-4">
      <div className="lc-panel flex max-h-[88vh] w-full max-w-[740px] flex-col rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Store size={20} className="text-[var(--lc-accent)]" />
              <h2 className="text-[19px] font-bold">
                {def.name} · 门面与露台布置
              </h2>
              {isMixed && (
                <span className="rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a5210]">
                  一楼商铺 + 楼上 {def.housingCapacity} 人公寓
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">
              露台座位数直接决定日客流承载上限与顾客室外入座景观 · 可存为跨存档复用的商业蓝图
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]"
            aria-label="关闭商铺编辑"
          >
            <X size={18} />
          </button>
        </div>

        <div className="lc-scroll mt-4 grid flex-1 grid-cols-1 gap-4 overflow-y-auto pr-1 md:grid-cols-[1.05fr_1fr]">
          {/* Preview column */}
          <div className="flex flex-col gap-3">
            <div className="overflow-hidden rounded-2xl border border-[var(--lc-border)] bg-[#f3eee3] p-2">
              <img src={svgPreview} alt={draft.signText} className="h-[190px] w-full object-contain" />
            </div>

            <div className="rounded-xl bg-[var(--lc-surface-soft)] p-3 text-[13px] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[var(--lc-ink-muted)]">
                  <Users size={14} /> 预计日客流容量
                </span>
                <span className="tabular-nums font-bold text-[var(--lc-accent)]">
                  {def.dailyCustomerCap + extraCap} 人/日（基础 {def.dailyCustomerCap} + 露台 +{extraCap}）
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--lc-ink-muted)]">改造材料差价</span>
                <span className="tabular-nums font-bold">
                  {isCreative && costDelta > 0
                    ? `创造免收 ($${costDelta})`
                    : costDelta > 0
                      ? `-$${costDelta}`
                      : costDelta < 0
                        ? `回收 +$${Math.round(Math.abs(costDelta) * 0.5)}`
                        : '$0'}
                </span>
              </div>
            </div>

            {/* Save as blueprint */}
            <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
              <div className="text-[12px] font-bold text-[var(--lc-ink-muted)]">存为商业蓝图（跨存档复用）</div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  placeholder="蓝图名称"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--lc-border)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--lc-accent)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    gameController.saveCommercialBlueprint({
                      name: bpName || draft.signText,
                      baseDefId: editing.defId,
                      design: draft,
                    });
                  }}
                  className="lc-btn flex shrink-0 items-center gap-1 rounded-lg border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] px-3 py-1.5 text-[13px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                >
                  <BookMarked size={14} />
                  保存蓝图
                </button>
              </div>
            </div>
          </div>

          {/* Controls column */}
          <div className="space-y-3.5 text-[13px]">
            <div>
              <label className="font-bold text-[var(--lc-ink)]">招牌名称</label>
              <input
                type="text"
                maxLength={12}
                value={draft.signText}
                onChange={(e) => setDraft({ ...draft, signText: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--lc-border)] bg-white px-3 py-1.5 text-[14px] outline-none focus:border-[var(--lc-accent)]"
              />
            </div>

            <div>
              <div className="font-bold text-[var(--lc-ink)]">主题风格预设</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {COMMERCIAL_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        theme: t.id,
                        signText: t.defaultSign,
                        awningColor: t.awningColor,
                        facadeColor: t.facadeColor,
                        accentColor: t.accentColor,
                        openHoursMode: t.openHoursMode,
                        outdoorSeats: t.recommendedSeats,
                      })
                    }
                    className={`lc-btn flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left ${
                      draft.theme === t.id
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] font-bold text-[var(--lc-accent)]'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                    }`}
                  >
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: t.awningColor }} />
                    <span className="truncate text-[13px]">{t.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="font-bold text-[var(--lc-ink)]">露天座位（影响真实客流上限与室外入座）</div>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {SEAT_OPTIONS.map((seats) => (
                  <button
                    key={seats}
                    type="button"
                    onClick={() => setDraft({ ...draft, outdoorSeats: seats })}
                    className={`lc-btn rounded-xl border py-1.5 text-center font-bold tabular-nums ${
                      draft.outdoorSeats === seats
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-accent)] text-white'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)]'
                    }`}
                  >
                    {seats} 座
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="font-bold text-[var(--lc-ink)]">遮阳棚配色</div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {AWNING_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    onClick={() => setDraft({ ...draft, awningColor: sw.hex })}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                      draft.awningColor === sw.hex ? 'border-[var(--lc-ink)] scale-110' : 'border-white shadow'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="font-bold text-[var(--lc-ink)]">外墙灰泥</div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {FACADE_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    onClick={() => setDraft({ ...draft, facadeColor: sw.hex })}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                      draft.facadeColor === sw.hex ? 'border-[var(--lc-ink)] scale-110' : 'border-black/15 shadow'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="font-bold text-[var(--lc-ink)]">主要客流时段</div>
              <div className="mt-1.5 flex flex-col gap-1">
                {(['all_day', 'morning_cafe', 'evening_bistro'] as CommercialHoursMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft({ ...draft, openHoursMode: m })}
                    className={`lc-btn rounded-lg border px-2.5 py-1 text-left text-[12px] ${
                      draft.openHoursMode === m
                        ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] font-bold text-[var(--lc-accent)]'
                        : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                    }`}
                  >
                    {COMMERCIAL_HOURS_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--lc-border)] pt-3">
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="lc-btn rounded-xl bg-[var(--lc-surface-soft)] px-4 py-2 text-[14px] font-semibold"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => gameController.saveCommercialDesign(editing.buildingId, draft)}
            className="lc-btn flex items-center gap-1.5 rounded-xl bg-[var(--lc-accent)] px-5 py-2 text-[14px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
          >
            <Check size={16} />
            应用到店铺
          </button>
        </div>
      </div>
    </div>
  );
}
