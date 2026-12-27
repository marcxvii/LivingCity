import { useEffect, useState } from 'react';
import {
  BookMarked,
  Check,
  Copy,
  Edit3,
  FlipHorizontal2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ROOF_STYLES } from '../content/furniture';
import { COMMERCIAL_HOURS_LABELS } from '../content/commercial';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { HouseBlueprint } from '../house/blueprintTypes';

export function BlueprintLibraryModal() {
  const show = useGameStore((s) => s.showBlueprints);
  const setShow = useGameStore((s) => s.setShowBlueprints);
  const tab = useGameStore((s) => s.blueprintLibraryTab);
  const setTab = useGameStore((s) => s.setBlueprintLibraryTab);
  const blueprints = useGameStore((s) => s.blueprints);
  const commercialBlueprints = useGameStore((s) => s.commercialBlueprints);
  const treasury = useGameStore((s) => s.hud?.treasury ?? 0);
  const isCreative = useGameStore((s) => s.hud?.gameMode === 'creative');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (show) {
      gameController.refreshBlueprints();
      setRenamingId(null);
      setConfirmDeleteId(null);
    }
  }, [show]);

  if (!show) return null;

  const roofName = (style: HouseBlueprint['roofStyle']) =>
    ROOF_STYLES.find((r) => r.id === style)?.name ?? style;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/25 backdrop-blur-[2px] p-4">
      <div className="lc-panel flex max-h-[86vh] w-full max-w-[820px] flex-col rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BookMarked size={20} className="text-[var(--lc-accent)]" />
              <h2 className="text-[19px] font-bold">个人蓝图库</h2>
              <span className="rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--lc-accent)] tabular-nums">
                {tab === 'house' ? blueprints.length : commercialBlueprints.length} 份
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">
              跨城市与存档通用 · 只保存设计方案，不复制住户、店主、现金或历史 · 移除蓝图不会影响已建建筑
            </p>
            <div className="mt-2.5 inline-flex rounded-xl bg-[var(--lc-surface-soft)] p-1">
              <button
                type="button"
                onClick={() => setTab('house')}
                className={`lc-btn rounded-lg px-3 py-1 text-[13px] font-bold ${
                  tab === 'house' ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                住宅蓝图 ({blueprints.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('commercial')}
                className={`lc-btn rounded-lg px-3 py-1 text-[13px] font-bold ${
                  tab === 'commercial' ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                商业蓝图 ({commercialBlueprints.length})
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]"
            aria-label="关闭蓝图库"
          >
            <X size={18} />
          </button>
        </div>

        <div className="lc-scroll mt-4 flex-1 overflow-y-auto pr-1">
          {tab === 'commercial' ? (
            commercialBlueprints.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--lc-border-strong)] bg-[var(--lc-surface-soft)] px-6 py-12 text-center">
                <BookMarked size={32} className="text-[var(--lc-ink-muted)] opacity-60" />
                <div className="mt-3 text-[15px] font-bold text-[var(--lc-ink)]">还没有保存过商业蓝图</div>
                <p className="mt-1 max-w-[390px] text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">
                  选中任意商铺或「街角混合楼」，点击「门面与露台布置」保存招牌、遮阳棚风格与露台座位数，即可在新街区或新存档批量复用。
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {commercialBlueprints.map((cbp) => (
                  <div
                    key={cbp.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] shadow-sm"
                  >
                    <div className="relative h-[132px] w-full overflow-hidden border-b border-[var(--lc-border)] bg-[#f3eee3]">
                      <img src={cbp.thumbnailDataUrl} alt={cbp.name} className="h-full w-full object-contain p-1.5" />
                      <span className="absolute left-2.5 top-2 rounded-full bg-[rgba(251,247,238,0.92)] px-2 py-0.5 text-[11px] font-bold text-[var(--lc-ink)] shadow-sm">
                        {cbp.themeLabel}
                      </span>
                      {cbp.baseDefId === 'mixed_shophouse' && (
                        <span className="absolute right-2.5 top-2 rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a5210] shadow-sm">
                          混合用途
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-[15px] font-bold text-[var(--lc-ink)]">{cbp.name}</div>
                          <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">
                            {COMMERCIAL_HOURS_LABELS[cbp.design.openHoursMode]}
                          </div>
                        </div>
                        <span className="shrink-0 tabular-nums text-[14px] font-bold text-[var(--lc-accent)]">
                          {isCreative ? '免费' : `$${cbp.materialCost}`}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 text-[12px] font-medium text-[var(--lc-ink)] tabular-nums">
                        <span>{cbp.outdoorSeats} 露台座位</span>
                        <span>客流上限 +{cbp.extraCapacity}</span>
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--lc-border)] pt-2">
                        <button
                          type="button"
                          onClick={() => gameController.startPlaceCommercialBlueprint(cbp.id)}
                          className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--lc-accent)] py-1.5 text-[13px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
                        >
                          <Plus size={14} />
                          摆放蓝图
                        </button>
                        <button
                          type="button"
                          title="从蓝图库移除"
                          onClick={() => gameController.deleteCommercialBlueprintById(cbp.id)}
                          className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-1.5 text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)]"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : blueprints.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--lc-border-strong)] bg-[var(--lc-surface-soft)] px-6 py-12 text-center">
              <BookMarked size={32} className="text-[var(--lc-ink-muted)] opacity-60" />
              <div className="mt-3 text-[15px] font-bold text-[var(--lc-ink)]">还没有保存过个人蓝图</div>
              <p className="mt-1 max-w-[380px] text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">
                选中任意一栋「自建住宅」或「独栋住宅」，点击右侧面板或装修工作台里的「存为蓝图」，即可在其他街区或新存档里批量复用、镜像摆放和换色。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {blueprints.map((bp) => {
                const canAfford = isCreative || treasury >= bp.materialCost;
                const isRenaming = renamingId === bp.id;
                const isConfirmDelete = confirmDeleteId === bp.id;
                return (
                  <div
                    key={bp.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] shadow-sm"
                  >
                    {/* Thumbnail header */}
                    <div className="relative h-[132px] w-full overflow-hidden border-b border-[var(--lc-border)] bg-[#f6f1e4]">
                      <img
                        src={bp.thumbnailDataUrl}
                        alt={bp.name}
                        className="h-full w-full object-contain p-1.5"
                      />
                      <div className="absolute left-2.5 top-2 flex items-center gap-1">
                        <span className="rounded-full bg-[rgba(251,247,238,0.92)] px-2 py-0.5 text-[11px] font-bold text-[var(--lc-ink)] shadow-sm">
                          v{bp.version}
                        </span>
                        <span className="rounded-full bg-[rgba(251,247,238,0.92)] px-2 py-0.5 text-[11px] font-semibold text-[#8a5210] shadow-sm">
                          {bp.decorTier}
                        </span>
                      </div>
                      <div className="absolute right-2.5 top-2 rounded-full bg-[rgba(251,247,238,0.92)] px-2 py-0.5 text-[11px] font-semibold text-[var(--lc-ink-muted)] shadow-sm tabular-nums">
                        {bp.footprintW}×{bp.footprintD} 格
                      </div>
                    </div>

                    {/* Metadata */}
                    <div className="flex flex-1 flex-col p-3">
                      <div className="flex items-start justify-between gap-2">
                        {isRenaming ? (
                          <div className="flex flex-1 items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              maxLength={28}
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && renameText.trim()) {
                                  gameController.renameBlueprint(bp.id, renameText);
                                  setRenamingId(null);
                                } else if (e.key === 'Escape') {
                                  setRenamingId(null);
                                }
                              }}
                              className="flex-1 rounded-lg border border-[var(--lc-accent)] bg-white px-2 py-0.5 text-[14px] font-semibold outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (renameText.trim()) gameController.renameBlueprint(bp.id, renameText);
                                setRenamingId(null);
                              }}
                              className="lc-btn rounded-lg bg-[var(--lc-accent)] p-1 text-white"
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-bold text-[var(--lc-ink)]">{bp.name}</div>
                            <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">
                              {bp.styleName} · {roofName(bp.roofStyle)} · {bp.floorAreaM2}㎡
                            </div>
                          </div>
                        )}
                        <span
                          className={`shrink-0 tabular-nums text-[14px] font-bold ${
                            isCreative ? 'text-[#8a5210]' : canAfford ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-danger)]'
                          }`}
                          title={isCreative ? `参考材料造价 $${bp.materialCost}（自由创造免建设预算）` : undefined}
                        >
                          {isCreative ? `免费` : `$${bp.materialCost}`}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-medium text-[var(--lc-ink)] tabular-nums">
                        <span>{bp.bedroomCount} 室 / 可住 {bp.bedCapacity} 人</span>
                        <span>舒适度 {bp.comfortScore}</span>
                        <span>{bp.design.furniture.length} 件家具</span>
                      </div>

                      {/* Actions */}
                      <div className="mt-3 flex items-center gap-1.5 pt-2 border-t border-[var(--lc-border)]">
                        {isConfirmDelete ? (
                          <div className="flex w-full items-center justify-between gap-2 text-[12px]">
                            <span className="text-[var(--lc-danger)] font-semibold">移除后旧城房屋仍保留</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="lc-btn rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1 font-semibold"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  gameController.deleteBlueprintById(bp.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="lc-btn rounded-lg bg-[var(--lc-danger)] px-2.5 py-1 font-bold text-white"
                              >
                                确认移除
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => gameController.startPlaceBlueprint(bp.id)}
                              className="lc-btn flex flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--lc-accent)] py-1.5 text-[13px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
                            >
                              <Plus size={14} />
                              批量摆放
                            </button>
                            <button
                              type="button"
                              title="以左右镜像朝向开始摆放"
                              onClick={() => gameController.startPlaceBlueprint(bp.id, { mirrorX: true })}
                              className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-1.5 text-[var(--lc-ink)] hover:border-[var(--lc-accent)]"
                            >
                              <FlipHorizontal2 size={15} />
                            </button>
                            <button
                              type="button"
                              title="另存为新蓝图副本"
                              onClick={() => gameController.duplicateBlueprint(bp.id)}
                              className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-1.5 text-[var(--lc-ink)] hover:border-[var(--lc-accent)]"
                            >
                              <Copy size={15} />
                            </button>
                            <button
                              type="button"
                              title="重命名蓝图"
                              onClick={() => {
                                setRenameText(bp.name);
                                setRenamingId(bp.id);
                              }}
                              className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-1.5 text-[var(--lc-ink)] hover:border-[var(--lc-accent)]"
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              type="button"
                              title="从蓝图库移除"
                              onClick={() => setConfirmDeleteId(bp.id)}
                              className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-soft)] p-1.5 text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)]"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
