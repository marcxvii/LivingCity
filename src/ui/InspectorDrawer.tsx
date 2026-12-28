import { useEffect, useState } from 'react';
import { ArrowLeftRight, BookHeart, BookMarked, Briefcase, Check, DoorOpen, Eye, Heart, HeartHandshake, Home, KeyRound, Landmark, Lock, Move, PencilRuler, ShieldCheck, Sparkles, Star, Store, Tag, Unlock, UserPlus, X } from 'lucide-react';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../content/buildings';
import { isCommercialCustomizable } from '../content/commercial';
import { EDUCATION_LABELS, inferNationalityFromName, LIFE_STAGE_LABELS, NATIONALITY_LABELS, PERSONALITIES, RELATION_LABELS } from '../content/residents';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import { getEffectiveHousingCap, isEditableResidentialDef } from '../simulation/cityEngine';
import { getEffectiveCustomerCap, isCommercialLot, isMixedUseBuilding } from '../simulation/commerce';
import { lodging, stages } from '../simulation/travelers';
import { PROPERTY_MODE_LABELS } from '../simulation/realEstate';
import type { BusinessStatus, ResidentActivity } from '../simulation/types';

const ACTIVITY_LABELS: Record<ResidentActivity, string> = {
  home_rest: '在家休息',
  commuting_work: '通勤上班途中',
  working: '正在工作',
  commuting_shop: '前往商铺消费',
  shopping: '正在消费',
  commuting_leisure: '前往公共场所',
  leisure: '休闲/进修/社交',
  commuting_home: '返回家中',
};

const BIZ_STATUS: Record<BusinessStatus, { label: string; cls: string }> = {
  active: { label: '运营良好', cls: 'text-[var(--lc-accent)] bg-[var(--lc-accent-soft)]' },
  no_road: { label: '未连通街道', cls: 'text-[var(--lc-danger)] bg-[var(--lc-danger-soft)]' },
  no_staff: { label: '等待招工', cls: 'text-[#8a5210] bg-[var(--lc-amber-soft)]' },
  struggling: { label: '经营吃紧', cls: 'text-[#8a5210] bg-[var(--lc-amber-soft)]' },
  suspended: { label: '停业待接手', cls: 'text-[var(--lc-danger)] bg-[var(--lc-danger-soft)]' },
  n_a: { label: '正常开放', cls: 'text-[var(--lc-accent)] bg-[var(--lc-accent-soft)]' },
};

function NeedBar({ label, value }: { label: string; value: number }) {
  const v = Math.round(Math.max(0, Math.min(100, value)));
  const color = v >= 60 ? 'var(--lc-accent)' : v >= 35 ? 'var(--lc-amber)' : 'var(--lc-danger)';
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <span className="text-[var(--lc-ink-muted)]">{label}</span>
        <span className="tabular-nums font-semibold">{v}%</span>
      </div>
      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(108,94,72,0.16)]">
        <div className="h-full rounded-full" style={{ width: `${v}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

export function InspectorDrawer() {
  const hud = useGameStore((s) => s.hud);
  const followId = useGameStore((s) => s.followResidentId);
  const activeCategory = useGameStore((s) => s.activeCategory);
  const addCompareBuilding = useGameStore((s) => s.addCompareBuilding);
  const openTwinComparisonFor = useGameStore((s) => s.openTwinComparisonFor);
  const setShowMemoryAlbum = useGameStore((s) => s.setShowMemoryAlbum);
  const [bpOpen, setBpOpen] = useState(false);
  const [bpName, setBpName] = useState('');
  const [rentInput, setRentInput] = useState('');
  const [saleInput, setSaleInput] = useState('');

  const selB = hud?.selectedBuilding;
  const selVal = hud?.selectedBuildingValuation;
  useEffect(() => {
    if (!selB || !selVal) return;
    setRentInput(String(selB.property?.askingRentDaily ?? selVal.suggestedDailyRent));
    setSaleInput(String(selB.property?.askingSalePrice ?? selVal.estimatedValue));
  }, [selB?.id, selB?.property?.askingRentDaily, selB?.property?.askingSalePrice, selVal?.suggestedDailyRent, selVal?.estimatedValue]);

  if (!hud) return null;
  const b = hud.selectedBuilding;
  const r = hud.selectedResident;
  if (!b && !r) return null;

  return (
    <aside
      className={`lc-panel lc-scroll fixed right-3 top-[102px] z-20 w-[316px] overflow-y-auto rounded-2xl p-4 transition-[bottom] duration-150 ${
        activeCategory ? 'bottom-[356px]' : 'bottom-[104px]'
      }`}
    >
      {b && (() => {
        const def = BUILDING_DEFS[b.defId];
        const status = BIZ_STATUS[b.businessStatus];
        const effCap = getEffectiveHousingCap(b);
        const room = lodging(b);
        const guests = hud.travelers.filter(t => t.lodgingId === b.id && t.stage !== 'leaving');
        return (
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold">
                  {def.name}
                  {def.housingCapacity > 0 && <span className="ml-1.5 text-[13px] font-semibold text-[var(--lc-amber)]">Lv.{b.level}</span>}
                </h2>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${status.cls}`}>{status.label}</span>
                  <span className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">建于第 {b.builtDay} 天</span>
                </div>
              </div>
              <button type="button" onClick={() => gameController.selectBuilding(null)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
                <X size={16} />
              </button>
            </div>

            {b.isPreserved && (
              <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--lc-amber-soft)] px-2.5 py-0.5 text-[12px] font-bold text-[#8a5210]">
                <ShieldCheck size={12} />
                历史保留老建筑（防误拆保护中）
              </div>
            )}
            {hud.activeFestival && hud.activeFestival.venueBuildingId === b.id && (
              <div className="mt-2 rounded-xl border border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/75 p-2.5 text-[12px]">
                <div className="font-bold text-[#7d4e12]">
                  正在承办：{hud.activeFestival.name}
                </div>
                <div className="mt-0.5 tabular-nums text-[var(--lc-ink-muted)]">
                  居民 {hud.activeFestival.attendeeIds.length} 人消费 ${Math.round(hud.activeFestival.residentSpendCollected)}，旅人消费 ${Math.round(hud.activeFestival.tourismCollected)}
                </div>
                <button
                  type="button"
                  onClick={() => gameController.enterFestivalFirstPerson()}
                  className="lc-btn mt-1.5 rounded-lg bg-[var(--lc-accent)] px-2.5 py-1 text-[12px] font-bold text-white"
                >
                  亲身走近参加活动
                </button>
              </div>
            )}
            {b.sourceBlueprintName && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--lc-accent)]">
                <BookMarked size={12} />
                来自蓝图「{b.sourceBlueprintName}」（独立实例）
              </div>
            )}
            {b.sourceCommercialBlueprintName && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--lc-amber-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[#8a5210]">
                <Store size={12} />
                商业蓝图「{b.sourceCommercialBlueprintName}」（独立经营）
              </div>
            )}
            {isMixedUseBuilding(b) && (
              <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--lc-accent)]">
                混合用途 · 一楼商铺 + 楼上 {effCap} 人公寓
              </div>
            )}

            <p className="mt-2 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">{def.shortDesc}</p>

            <button
              type="button"
              onClick={() => gameController.startMoveBuilding(b.id)}
              className="lc-btn mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] py-1.5 text-[14px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)]"
            >
              <Move size={15} />
              移动位置（免费改路 · M）
            </button>

            {isEditableResidentialDef(b.defId) && (
              <>
                <button
                  type="button"
                  onClick={() => gameController.openHouseEditor(b.id)}
                  className="lc-btn mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--lc-accent)] py-2 text-[14px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
                >
                  <PencilRuler size={15} />
                  编辑户型与装修 · E
                </button>
                {(b.defId === 'house_custom' || Boolean(b.customDesign)) && (
                  <button
                    type="button"
                    onClick={() => gameController.enterFirstPersonAtHouse(b.id, 'street')}
                    className="lc-btn mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] py-1.5 text-[13px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                  >
                    <DoorOpen size={15} />
                    从街边走进这个家
                  </button>
                )}
                {!bpOpen ? (
                  <button
                    type="button"
                    onClick={() => {
                      setBpName(b.sourceBlueprintName ? `${b.sourceBlueprintName} 变体` : `${def.name} ${effCap}床方案`);
                      setBpOpen(true);
                    }}
                    className="lc-btn mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] py-1.5 text-[13px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)]"
                  >
                    <BookMarked size={14} />
                    存为个人蓝图
                  </button>
                ) : (
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-surface-strong)] p-1.5">
                    <input
                      type="text"
                      autoFocus
                      maxLength={28}
                      placeholder="输入蓝图名称"
                      value={bpName}
                      onChange={(e) => setBpName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && bpName.trim()) {
                          gameController.saveBlueprintFromBuilding(b.id, bpName);
                          setBpOpen(false);
                        } else if (e.key === 'Escape') {
                          setBpOpen(false);
                        }
                      }}
                      className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1 text-[13px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (bpName.trim()) gameController.saveBlueprintFromBuilding(b.id, bpName);
                        setBpOpen(false);
                      }}
                      className="lc-btn rounded-lg bg-[var(--lc-accent)] p-1.5 text-white"
                      title="确认保存蓝图"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBpOpen(false)}
                      className="lc-btn rounded-lg p-1.5 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </>
            )}

            {b.defId === 'landmark_cathedral' && (
              <button
                type="button"
                onClick={() => gameController.enterCathedralInterior()}
                className="lc-btn mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--lc-accent)] py-2 text-[14px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
              >
                <Landmark size={16} />
                步入圣光大教堂（第一人称）
              </button>
            )}

            {!b.roadConnected && (
              <div className="mt-3 rounded-xl bg-[var(--lc-danger-soft)] p-2.5 text-[13px] text-[var(--lc-danger)]">
                未连通西侧主干道，铺设街道相连即可恢复运行。
              </div>
            )}

            {def.housingCapacity > 0 && b.level < 3 && (
              <div className="mt-3 rounded-xl bg-[var(--lc-surface-soft)] p-2.5 text-[13px]">
                <div className="flex justify-between">
                  <span>自主升级进度（富裕与环境）</span>
                  <span className="tabular-nums font-semibold">{Math.round(b.upgradeProgress)}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10">
                  <div className="h-full bg-[var(--lc-amber)]" style={{ width: `${Math.min(100, b.upgradeProgress)}%` }} />
                </div>
              </div>
            )}

            <div className="mt-3 space-y-1.5 border-t border-[var(--lc-border)] pt-3 text-[14px]">
              {room && (
                <section className="space-y-2" aria-label="短住旅人">
                  <div className="flex justify-between font-bold">
                    <span>短住旅人 {guests.length} / {room.beds}</span>
                    <span>每晚 ${room.rate}</span>
                  </div>
                  <p className="text-[13px]">市政今日收到房费 ${b.todayRevenue}，昨日 ${b.lastDayRevenue}</p>
                  {guests.length > 2 && (
                    <p className="rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1 text-[12px] text-[var(--lc-ink-muted)]">
                      可下滑查看全部客人，或从顶部「旅人」入口集中审批。
                    </p>
                  )}
                  <button type="button" className="lc-btn rounded-lg border px-2 py-1 text-[13px]"
                    onClick={() => gameController.setBookingsPaused(b.id, !b.bookingsPaused)}>
                    {b.bookingsPaused ? '恢复接单' : '暂停接单'}
                  </button>
                  {b.bookingsPaused ? <p>已暂停接受新预订</p> : !guests.length && (() => {
                    const diag = hud.travelerDiagnosis;
                    if (diag.ready) {
                      const waitToWindow = !diag.isDaytimeWindow
                        ? (hud.hour >= 17 ? 24 - hud.hour + 8 : 8 - hud.hour)
                        : 0;
                      const hours = Math.max(1, Math.ceil(diag.nextArrivalInHours + waitToWindow));
                      return (
                        <p className="rounded-lg border border-[var(--lc-accent)]/40 bg-[var(--lc-accent-soft)] px-2 py-1.5 text-[13px] text-[var(--lc-accent)]">
                          条件已就绪，预计约 {hours} 小时内迎来首位旅人
                        </p>
                      );
                    }
                    return (
                      <ul className="space-y-1 rounded-lg border border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/70 px-2 py-1.5 text-[13px] leading-5 text-[#7d4e12]">
                        {diag.blockers.map((reason) => (
                          <li key={reason}>· {reason}</li>
                        ))}
                      </ul>
                    );
                  })()}
                  {guests.map(t => (
                    <div key={t.id} className="border-t border-[var(--lc-border)] pt-2 text-[13px] leading-5">
                      <strong className="text-[15px]">{t.name}</strong>　{NATIONALITY_LABELS[t.nationality]} · {t.vocation}
                      <p>{PERSONALITIES[t.personality].label}，喜欢{t.hobbies.join('、')}</p>
                      <p>{stages[t.stage]}，{t.stage === 'arriving' ? '预订' : '还住'} {t.stayDaysLeft} 晚</p>
                      <p className="text-[var(--lc-accent)]">{t.expectations.map(id =>
                        (t.visited.includes(id) ? '已去过' : '想去') + BUILDING_DEFS[id].name).join('，')}</p>
                      <p>剩余预算 ${t.budget}　满意度 {t.satisfaction}</p>
                      {t.application && (
                        <div className="mt-1.5 space-y-1 rounded-xl border border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/70 p-2">
                          <p className="font-bold text-[#7d4e12]">{t.application.persistent ? '特别想留下来' : '申请长居'}
                            {t.application.renewals > 0 && '，已续住' + t.application.renewals + '晚，仍在等答复'}</p>
                          <p>{t.housing ? '可入住' + t.housing : '暂无合适的空房，可以稍后再答复。'}</p>
                          <div className="flex gap-2">
                            <button className="lc-btn rounded-lg border border-[var(--lc-accent)] bg-[var(--lc-accent)] px-3 py-1 font-semibold text-white disabled:opacity-50" disabled={!t.housing}
                              onClick={() => gameController.decideStay(t.id, true)}>同意</button>
                            <button className="lc-btn rounded-lg border border-[var(--lc-border-strong)] bg-[var(--lc-surface-strong)] px-3 py-1 font-semibold"
                              onClick={() => gameController.decideStay(t.id, false)}>婉拒</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}
              {!room && def.housingCapacity > 0 && (
                <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">入住人口</span><span className="tabular-nums font-bold">{b.residentIds.length} / {effCap}</span></div>
              )}
              {def.jobCapacity > 0 && (
                <>
                  <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">在岗人数</span><span className="tabular-nums font-bold">{b.workerIds.length} / {def.jobCapacity}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">经营资金</span><span className="tabular-nums font-bold">${Math.round(b.businessFund)}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">今日 / 昨日营收</span><span className="tabular-nums font-semibold">${Math.round(b.todayRevenue)} / ${Math.round(b.lastDayRevenue)}</span></div>
                </>
              )}
              {def.itemPrice > 0 && (
                <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">今日 / 昨日客流</span><span className="tabular-nums font-semibold">{b.todayCustomers} / {b.lastDayCustomers}（满载 {getEffectiveCustomerCap(b)}）</span></div>
              )}
              {def.healthBonus > 0 && (
                <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">健康加成</span><span className="tabular-nums font-semibold text-[var(--lc-accent)]">+{def.healthBonus}</span></div>
              )}
              {def.educationBonus > 0 && (
                <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">教育进修</span><span className="tabular-nums font-semibold text-[var(--lc-accent)]">+{def.educationBonus}</span></div>
              )}
              {def.touristRevenuePerDay > 0 && (
                <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">观光收入</span><span className="tabular-nums font-semibold text-[var(--lc-amber)]">+${def.touristRevenuePerDay}/日</span></div>
              )}
              <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">每日维护费</span><span className="tabular-nums">${def.dailyUpkeep}</span></div>
            </div>

            {isCommercialLot(b) && (() => {
              const hist = b.revenueHistory ?? [];
              const custHist = b.customerHistory ?? [];
              const maxRev = Math.max(20, ...hist, b.todayRevenue);
              const allowAuto = b.allowEntrepreneurTakeover !== false;
              const ownerLabel = hud.selectedBusinessOwnerName ?? (b.ownerResidentId ? '前店主' : '开放招商');
              return (
                <div className="mt-3.5 space-y-2 border-t border-[var(--lc-border)] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[14px] font-bold">
                      <Store size={14} className="text-[var(--lc-accent)]" />
                      商铺经营与创业
                    </div>
                    {isCommercialCustomizable(b.defId) && (
                      <button
                        type="button"
                        onClick={() => gameController.openCommercialEditor(b.id)}
                        className="lc-btn rounded-lg bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[12px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                      >
                        门面与蓝图
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl bg-[var(--lc-surface-soft)] p-2.5 text-[12px] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--lc-ink-muted)]">当前店主</span>
                      <span className="font-bold text-[var(--lc-ink)]">
                        {ownerLabel}
                        {(b.successionCount ?? 0) > 0 && (
                          <span className="ml-1 text-[11px] font-semibold text-[#8a5210]">（第 {b.successionCount} 次接手）</span>
                        )}
                      </span>
                    </div>
                    {b.founderName && (
                      <div className="flex justify-between">
                        <span className="text-[var(--lc-ink-muted)]">创始人</span>
                        <span className="font-medium">{b.founderName}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-[var(--lc-ink-muted)]">个人实投 / 累计分红</span>
                      <span className="tabular-nums font-semibold">
                        ${Math.round(b.ownerInvestedCapital ?? 0)} / ${Math.round(b.ownerDividendsPaid ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--lc-ink-muted)]">露台座位</span>
                      <span className="tabular-nums font-semibold">{b.commercialDesign?.outdoorSeats ?? 2} 座</span>
                    </div>
                    {b.statusReason && (
                      <div className="mt-1 border-t border-black/5 pt-1 text-[11.5px] leading-snug text-[var(--lc-ink)]">
                        {b.statusReason}
                      </div>
                    )}
                  </div>

                  {/* Mini 7-day revenue bar chart */}
                  {b.defId === 'shop_cafe' && <button
                    className="lc-btn rounded-lg bg-[var(--lc-accent-soft)] px-3 py-2 font-bold"
                    onClick={() => gameController.enterFirstPersonCity({focusBuildingId:b.id})}>
                    去咖啡馆门口，走到柜台点单
                  </button>}
                  {b.reopening && <p>{b.reopening}</p>}
                  {!!b.receipts?.length && <details>
                    <summary className="cursor-pointer">查收据（最近 {b.receipts.length} 笔）</summary>
                    <div className="max-h-44 overflow-y-auto text-xs tabular-nums">
                      {[...b.receipts].reverse().map((r,i) => <div key={i} className="py-1">
                        第{r.day}天 {Math.floor(r.hour)}点，{r.buyer}付了 ${r.price}<br/>
                        税 ${r.tax}，进货 ${r.cost}，实收 ${r.net}
                      </div>)}
                    </div>
                  </details>}
                  {(hist.length > 0 || b.todayRevenue > 0) && (
                    <div className="rounded-xl bg-[var(--lc-surface-soft)] px-2.5 py-2">
                      <div className="flex justify-between text-[11px] text-[var(--lc-ink-muted)]">
                        <span>近 7 日营收趋势</span>
                        <span className="tabular-nums">今日客流 {b.todayCustomers}</span>
                      </div>
                      <div className="mt-1.5 flex h-9 items-end gap-1">
                        {[...hist.slice(-6), b.todayRevenue].map((v, i, arr) => {
                          const isToday = i === arr.length - 1;
                          const cVal = isToday ? b.todayCustomers : (custHist[custHist.length - (arr.length - 1 - i)] ?? 0);
                          return (
                            <div
                              key={i}
                              title={`${isToday ? '今日' : `前 ${arr.length - 1 - i} 天`}：营收 $${Math.round(v)} / ${cVal} 客`}
                              className="flex-1 rounded-t"
                              style={{
                                height: `${Math.max(10, Math.round((v / maxRev) * 100))}%`,
                                backgroundColor: isToday ? 'var(--lc-accent)' : v <= 0 ? 'var(--lc-danger)' : 'rgba(44,122,107,0.52)',
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    {!b.ownerResidentId && (
                      <button
                        type="button"
                        onClick={() => gameController.recruitEntrepreneurForShop(b.id)}
                        className="lc-btn flex items-center justify-center gap-1 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] py-1.5 text-[12px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                      >
                        <UserPlus size={13} />
                        招募店主创业
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => gameController.playerInjectShopCapital(b.id, 160)}
                      className="lc-btn flex items-center justify-center gap-1 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] py-1.5 text-[12px] font-semibold text-[var(--lc-ink)] hover:border-[var(--lc-amber)]"
                    >
                      个人注资 $160
                    </button>
                    <button
                      type="button"
                      onClick={() => gameController.setBuildingEntrepreneurToggle(b.id, !allowAuto)}
                      className={`lc-btn col-span-2 rounded-xl border py-1 text-[12px] font-semibold ${
                        allowAuto
                          ? 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)]'
                          : 'border-[var(--lc-amber)] bg-[var(--lc-amber-soft)] text-[#8a5210]'
                      }`}
                    >
                      {allowAuto ? '已允许符合积蓄条件的居民自主创业/接手' : '已暂停自动招商（点击重新开放）'}
                    </button>
                  </div>
                </div>
              );
            })()}

            {def.housingCapacity > 0 && hud.selectedBuildingValuation && (() => {
              const val = hud.selectedBuildingValuation;
              const prop = b.property;
              const mode = prop?.mode ?? 'public';
              const isPrivateResident = prop?.ownerKind === 'resident';
              const isPlayerOwner = prop?.ownerKind === 'player';
              return (
                <div className="mt-3.5 space-y-2 border-t border-[var(--lc-border)] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[14px] font-bold">
                      <KeyRound size={14} className="text-[var(--lc-accent)]" />
                      房产与经营
                    </div>
                    <button
                      type="button"
                      onClick={() => addCompareBuilding(b.id)}
                      className="lc-btn flex items-center gap-1 rounded-lg bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-accent-soft)] hover:text-[var(--lc-accent)]"
                    >
                      <ArrowLeftRight size={12} />
                      加入对比
                    </button>
                  </div>

                  <div className="rounded-xl bg-[var(--lc-surface-soft)] p-2.5 text-[12px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--lc-ink-muted)]">产权归属</span>
                      <span className="font-semibold">
                        {hud.selectedBuildingOwnerName ?? '市政府'} · {PROPERTY_MODE_LABELS[mode]}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--lc-ink-muted)]">造价 / 市场估值</span>
                      <span className="tabular-nums font-semibold">${val.buildCost} / ${val.estimatedValue}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--lc-ink-muted)]">建议日租 / 累计已收</span>
                      <span className="tabular-nums font-semibold">${val.suggestedDailyRent}/日 · ${Math.round(prop?.totalRentCollected ?? 0)}</span>
                    </div>
                    {prop?.lastSalePrice !== undefined && (
                      <div className="flex justify-between">
                        <span className="text-[var(--lc-ink-muted)]">实际成交价</span>
                        <span className="tabular-nums font-bold text-[var(--lc-accent)]">${prop.lastSalePrice}</span>
                      </div>
                    )}
                    {mode === 'rent' && b.residentIds.length === 0 && (
                      <div className="font-semibold text-[#8a5210]">当前空置待租（无租金收益）</div>
                    )}
                    {mode === 'sale' && (
                      <div className="font-semibold text-[#8a5210]">挂牌待售中（成交前无收益）</div>
                    )}
                  </div>

                  {!isPrivateResident && (
                    <div className="space-y-1.5">
                      {!isPlayerOwner && (
                        <button
                          type="button"
                          onClick={() => gameController.acquireProperty(b.id)}
                          className="lc-btn flex w-full items-center justify-center gap-1 rounded-xl border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] py-1.5 text-[12px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                        >
                          <Tag size={13} />
                          {hud.gameMode === 'creative'
                            ? `可选：个人购入产权（-$${val.buildCost}）`
                            : `私人购入产权（个人 -${val.buildCost} → 市政）`}
                        </button>
                      )}
                      <div className="grid grid-cols-4 gap-1">
                        {([
                          ['public', '开放'],
                          ['self_use', '自住'],
                          ['rent', '出租'],
                          ['sale', '出售'],
                          ['short_stay', '短租民宿'],
                        ] as const).filter(([m]) => m !== 'short_stay' || isEditableResidentialDef(b.defId)).map(([m, label]) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              gameController.setPropertyMode(b.id, m, {
                                askingRentDaily: Number(rentInput) || val.suggestedDailyRent,
                                askingSalePrice: Number(saleInput) || val.estimatedValue,
                              })
                            }
                            className={`lc-btn rounded-lg py-1 text-[12px] font-semibold ${
                              mode === m
                                ? 'bg-[var(--lc-accent)] text-white'
                                : 'border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink)] hover:border-[var(--lc-accent)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {mode === 'rent' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] text-[var(--lc-ink-muted)] shrink-0">日租</span>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={rentInput}
                            onChange={(e) => setRentInput(e.target.value)}
                            className="w-20 rounded-lg border border-[var(--lc-border)] bg-white px-2 py-1 text-[12px] tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => gameController.updatePropertyPrice(b.id, { askingRentDaily: Number(rentInput) || val.suggestedDailyRent })}
                            className="lc-btn rounded-lg bg-[var(--lc-accent)] px-2.5 py-1 text-[12px] font-semibold text-white"
                          >
                            改价
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRentInput(String(val.suggestedDailyRent));
                              gameController.updatePropertyPrice(b.id, { askingRentDaily: val.suggestedDailyRent });
                            }}
                            className="lc-btn rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1 text-[12px] text-[var(--lc-ink-muted)]"
                          >
                            建议价
                          </button>
                        </div>
                      )}

                      {mode === 'sale' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] text-[var(--lc-ink-muted)] shrink-0">售价</span>
                          <input
                            type="number"
                            min={50}
                            max={50000}
                            value={saleInput}
                            onChange={(e) => setSaleInput(e.target.value)}
                            className="w-24 rounded-lg border border-[var(--lc-border)] bg-white px-2 py-1 text-[12px] tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => gameController.updatePropertyPrice(b.id, { askingSalePrice: Number(saleInput) || val.estimatedValue })}
                            className="lc-btn rounded-lg bg-[var(--lc-accent)] px-2.5 py-1 text-[12px] font-semibold text-white"
                          >
                            改价
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSaleInput(String(val.estimatedValue));
                              gameController.updatePropertyPrice(b.id, { askingSalePrice: val.estimatedValue });
                            }}
                            className="lc-btn rounded-lg bg-[var(--lc-surface-soft)] px-2 py-1 text-[12px] text-[var(--lc-ink-muted)]"
                          >
                            估值价
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {prop?.lastDecisionNote && (
                    <div className="rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1.5 text-[12px] leading-snug text-[var(--lc-ink-muted)]">
                      最新看房：{prop.lastDecisionNote}
                    </div>
                  )}

                  {hud.selectedBuildingViewings.length > 0 && (
                    <div className="grid grid-cols-2 gap-1">
                      {hud.selectedBuildingViewings.map((v) => {
                        const ok = mode === 'sale' ? v.eligibleSale : v.eligibleRent;
                        return (
                          <div
                            key={v.archetype}
                            title={ok ? v.reasons.join('；') : v.blockers.join('；')}
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                              ok
                                ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                                : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                            }`}
                          >
                            {v.label.split('（')[0]} · {ok ? `${v.score}分` : '不符合'}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Family wishes, resident furniture provenance & heritage preservation (`02-09`) */}
            {BUILDING_DEFS[b.defId].housingCapacity > 0 && (() => {
              const wish = hud.selectedBuildingWish;
              const addedItems = b.customDesign?.furniture.filter((f) => f.addedByResidentId !== undefined) ?? [];
              const decorLocked = Boolean(b.decorLocked || b.allowResidentDecor === false);
              const isPreserved = Boolean(b.isPreserved);
              return (
                <div className="mt-3 space-y-2 border-t border-[var(--lc-border)] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[13px] font-bold">
                      <BookHeart size={14} className="text-[var(--lc-amber)]" />
                      家庭愿望与老宅记忆
                    </span>
                    <button
                      type="button"
                      onClick={() => openTwinComparisonFor(b.id)}
                      className="lc-btn text-[12px] font-semibold text-[var(--lc-accent)] hover:underline"
                    >
                      同图对比
                    </button>
                  </div>

                  {wish && (
                    <div className="rounded-xl bg-[var(--lc-accent-soft)] px-2.5 py-1.5 text-[12px]">
                      <div className="font-bold text-[var(--lc-accent)]">{wish.title}</div>
                      <div className="mt-0.5 text-[var(--lc-ink-muted)] leading-snug">{wish.detail}</div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => gameController.setBuildingDecorLock(b.id, !decorLocked)}
                      className={`lc-btn flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[12px] font-semibold ${
                        decorLocked
                          ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)]'
                      }`}
                    >
                      {decorLocked ? <Lock size={12} /> : <Unlock size={12} />}
                      {decorLocked ? '已护手工装修' : '住户可添家具'}
                    </button>
                    <button
                      type="button"
                      onClick={() => gameController.setBuildingPreserved(b.id, !isPreserved)}
                      className={`lc-btn flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[12px] font-semibold ${
                        isPreserved
                          ? 'border-[var(--lc-amber)] bg-[var(--lc-amber-soft)] text-[#8a5210]'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)]'
                      }`}
                    >
                      <ShieldCheck size={12} />
                      {isPreserved ? '历史保留中' : '保留老建筑'}
                    </button>
                  </div>

                  {addedItems.length > 0 && (
                    <div className="rounded-lg bg-[#fdf6e7] px-2.5 py-1.5 text-[11px] text-[#7c4d14]">
                      住户亲手添置 {addedItems.length} 件家具：{addedItems.map((it) => `${it.addedByResidentName ?? '住户'}·D${it.addedDay ?? b.builtDay}`).join('、')}
                    </div>
                  )}

                  {(b.formerFamilies?.length ?? 0) > 0 && (
                    <div className="text-[11px] text-[var(--lc-ink-muted)]">
                      曾居家族：{b.formerFamilies!.slice(0, 3).map((f) => `${f.familyName}(D${f.fromDay}-D${f.toDay})`).join('、')}
                    </div>
                  )}

                  {(b.houseHistory?.length ?? 0) > 0 && (
                    <div className="lc-scroll max-h-48 space-y-2 overflow-y-auto pr-1 text-[12px] text-[var(--lc-ink-muted)]">
                      {b.houseHistory!.map((ev) => (
                        <div key={ev.id} className="border-l-2 border-[var(--lc-amber)] pl-2 leading-snug">
                          <span className="tabular-nums font-semibold">第 {ev.day} 天 </span>
                          <span>{ev.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {hud.selectedBuildingPeople.length > 0 && (
              <div className="mt-3.5 border-t border-[var(--lc-border)] pt-3">
                <div className="text-[14px] font-bold">关联居民（点击查看与跟随）</div>
                <div className="mt-2 space-y-1.5">
                  {hud.selectedBuildingPeople.map((p) => (
                    <button
                      key={`${p.role}_${p.id}`}
                      type="button"
                      onClick={() => gameController.selectResident(p.id, false)}
                      className="lc-btn flex w-full items-center justify-between rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1.5 text-left hover:border-[var(--lc-accent)]"
                    >
                      <div>
                        <div className="text-[14px] font-semibold">{p.name}</div>
                        <div className="text-[13px] text-[var(--lc-ink-muted)]">{p.role} · {ACTIVITY_LABELS[p.activity]}</div>
                      </div>
                      <span className="tabular-nums text-[13px] font-semibold text-[var(--lc-accent)]">{p.happiness}%</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {r && (() => {
        const pers = PERSONALITIES[r.personality];
        const following = followId === r.id;
        return (
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold">{r.name}</h2>
                {r.settlement && <p className="text-[13px]">旅行时是{r.settlement.vocation}。
                  {r.settlement.hours >= 24 && r.settlement.concern + '，正考虑搬回家乡。'}</p>}
                <div className="mt-0.5 text-[13px] text-[var(--lc-ink-muted)]">
                  {r.gender === 'female' ? '女' : '男'} · {r.age}岁（{LIFE_STAGE_LABELS[r.lifeStage]}）· {NATIONALITY_LABELS[r.nationality ?? inferNationalityFromName(r.name)]} · {pers.label}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--lc-ink-muted)] tabular-nums">
                  成长进度 {r.ageDaysAccum}/{ECONOMY_CONFIG.daysPerResidentYear} 天（加速成长：每 {ECONOMY_CONFIG.daysPerResidentYear} 天长 1 岁）
                </div>
              </div>
              <button type="button" onClick={() => gameController.selectResident(null)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => gameController.toggleFollowResident(r.id)}
              className={`lc-btn mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-[14px] font-semibold ${
                following ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
              }`}
            >
              <Eye size={15} />
              {following ? '取消镜头跟随' : '镜头跟随居民'}
            </button>

            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => gameController.togglePinResident(r.id)}
                className={`lc-btn flex items-center justify-center gap-1 rounded-xl border py-1 text-[12px] font-semibold ${
                  hud.pinnedResidentIds.includes(r.id)
                    ? 'border-[var(--lc-amber)] bg-[var(--lc-amber-soft)] text-[#8a5210]'
                    : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)]'
                }`}
              >
                <Star size={12} fill={hud.pinnedResidentIds.includes(r.id) ? 'currentColor' : 'none'} />
                {hud.pinnedResidentIds.includes(r.id) ? '已收藏居民' : '收藏居民'}
              </button>
              <button
                type="button"
                onClick={() => setShowMemoryAlbum(true, 'families', r.familyId)}
                className="lc-btn flex items-center justify-center gap-1 rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] py-1 text-[12px] font-semibold text-[var(--lc-accent)] hover:border-[var(--lc-accent)]"
              >
                <BookHeart size={12} />
                所属家谱
              </button>
            </div>

            <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-[var(--lc-surface-soft)] px-2.5 py-1.5 text-[13px]">
              <Sparkles size={14} className="text-[var(--lc-amber)] shrink-0" />
              <span>愿望：{r.aspiration}</span>
            </div>

            <div className="mt-3 space-y-1.5 border-t border-[var(--lc-border)] pt-2.5 text-[13px]">
              <div className="flex justify-between"><span className="flex items-center gap-1 text-[var(--lc-ink-muted)]"><Home size={13} />住所</span><button type="button" onClick={() => gameController.selectBuilding(r.homeBuildingId)} className="font-semibold text-[var(--lc-accent)] hover:underline">{hud.selectedResidentHomeName}</button></div>
              <div className="flex justify-between"><span className="flex items-center gap-1 text-[var(--lc-ink-muted)]"><Briefcase size={13} />职业</span>{r.workplaceId !== null && hud.selectedResidentJobName ? <button type="button" onClick={() => gameController.selectBuilding(r.workplaceId)} className="font-semibold text-[var(--lc-accent)] hover:underline">{hud.selectedResidentJobName} · Lv.{r.jobLevel}</button> : <span className="text-[var(--lc-ink-muted)]">{r.lifeStage === 'child' ? '在读少年' : '待业中'}</span>}</div>
              <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">学历</span><span className="font-semibold">{EDUCATION_LABELS[r.education]}{r.education !== 'graduate' ? ` (${Math.round(r.educationProgress)}%)` : ''}</span></div>
              <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">家庭</span><span>家庭 #{r.familyId}{hud.selectedResidentSpouseName ? ` · 配偶：${hud.selectedResidentSpouseName}` : ''}{r.childrenIds.length > 0 ? ` · ${r.childrenIds.length} 子女` : ''}</span></div>
              <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">财富 / 日薪</span><span className="tabular-nums font-bold">${Math.round(r.wealth)} / ${Math.round(r.income)}</span></div>
              <div className="flex justify-between"><span className="flex items-center gap-1 text-[var(--lc-ink-muted)]"><Heart size={13} />健康 / 幸福</span><span className="tabular-nums font-semibold">{Math.round(r.health)}% / {Math.round(r.happiness)}%</span></div>
              <div className="flex justify-between"><span className="text-[var(--lc-ink-muted)]">当前行为</span><span className="font-semibold">{ACTIVITY_LABELS[r.activity]}</span></div>
            </div>

            <div className="mt-3 space-y-1.5 border-t border-[var(--lc-border)] pt-2.5">
              <NeedBar label="精力" value={r.needs.energy} />
              <NeedBar label="温饱" value={r.needs.hunger} />
              <NeedBar label="社交" value={r.needs.social} />
              <NeedBar label="娱乐" value={r.needs.fun} />
            </div>

            {hud.selectedResidentRelations.length > 0 && (
              <div className="mt-3 border-t border-[var(--lc-border)] pt-2.5">
                <div className="flex items-center gap-1.5 text-[14px] font-bold"><HeartHandshake size={14} className="text-[var(--lc-accent)]" />社交关系</div>
                <div className="mt-1 space-y-1">
                  {hud.selectedResidentRelations.slice(0, 6).map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => gameController.selectResident(rel.id, false)}
                      className="lc-btn flex w-full justify-between rounded-lg px-2 py-1 text-[13px] hover:bg-[var(--lc-surface-soft)]"
                    >
                      <span>{rel.name} <span className="text-[var(--lc-ink-muted)]">({RELATION_LABELS[rel.type]})</span></span>
                      <span className="tabular-nums text-[var(--lc-accent)]">{rel.score}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 border-t border-[var(--lc-border)] pt-2.5">
              <div className="text-[14px] font-bold">人生事件记录</div>
              <div className="mt-1.5 space-y-1.5 text-[13px] leading-snug">
                {r.events.slice(0, 12).map((ev) => (
                  <div key={ev.id} className="border-l-2 border-[var(--lc-accent)] pl-2">
                    <span className="tabular-nums text-[var(--lc-ink-muted)]">D{ev.day} </span>
                    <span>{ev.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </aside>
  );
}
