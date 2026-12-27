import { useEffect } from 'react';
import { ArrowLeftRight, CheckCircle2, Home, Scale, Wallet, X, XCircle } from 'lucide-react';
import { useGameStore } from '../game/useGameStore';
import { PROPERTY_MODE_LABELS } from '../simulation/realEstate';
import type { PropertyCompareEntry } from '../simulation/types';

function MetricDiffRow({
  label,
  valA,
  valB,
  unit = '',
  prefix = '$',
  neutral = false,
}: {
  label: string;
  valA: number;
  valB: number;
  unit?: string;
  prefix?: string;
  neutral?: boolean;
}) {
  const diff = Math.round((valB - valA) * 10) / 10;
  const diffText =
    diff === 0
      ? '持平'
      : `${diff > 0 ? '+' : '-'}${prefix}${Math.abs(diff)}${unit}`;
  const diffCls =
    diff === 0 || neutral
      ? 'text-[var(--lc-ink-muted)]'
      : diff > 0
        ? 'text-[var(--lc-accent)]'
        : 'text-[var(--lc-danger)]';
  return (
    <div className="grid grid-cols-[1.3fr_1fr_1fr_0.9fr] items-center gap-2 border-b border-[var(--lc-border)] py-1.5 text-[13px]">
      <span className="text-[var(--lc-ink-muted)]">{label}</span>
      <span className="text-right font-semibold tabular-nums">
        {prefix}{valA}{unit}
      </span>
      <span className="text-right font-semibold tabular-nums">
        {prefix}{valB}{unit}
      </span>
      <span className={`text-right font-semibold tabular-nums ${diffCls}`}>
        {diffText}
      </span>
    </div>
  );
}

function ArchetypeCompareColumn({ entry }: { entry: PropertyCompareEntry }) {
  return (
    <div className="space-y-2">
      {entry.viewings.map((v) => {
        const ok = entry.mode === 'sale' ? v.eligibleSale : v.eligibleRent;
        return (
          <div
            key={v.archetype}
            className={`rounded-xl border p-2.5 text-[12px] ${
              ok
                ? 'border-[rgba(44,122,107,0.35)] bg-[var(--lc-accent-soft)]'
                : 'border-[rgba(184,80,66,0.28)] bg-[var(--lc-surface-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--lc-ink)]">{v.label}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums ${
                  ok ? 'bg-white/80 text-[var(--lc-accent)]' : 'bg-[var(--lc-danger-soft)] text-[var(--lc-danger)]'
                }`}
              >
                {ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                {ok ? `符合 · ${v.score}分` : `拒绝 · ${v.score}分`}
              </span>
            </div>
            <div className="mt-1 tabular-nums text-[var(--lc-ink-muted)]">
              需 {v.requiredBeds} 床 · 租金上限 ${v.dailyRentBudget}/日 · 购房上限 ${v.purchaseBudget}
            </div>
            {v.reasons.length > 0 && (
              <div className="mt-1 text-[var(--lc-accent)]">
                + {v.reasons.join('；')}
              </div>
            )}
            {v.blockers.length > 0 && (
              <div className="mt-0.5 text-[var(--lc-danger)]">
                × {v.blockers.join('；')}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PropertyLedgerModal() {
  const show = useGameStore((s) => s.showPropertyModal);
  const tab = useGameStore((s) => s.propertyModalTab);
  const compareIds = useGameStore((s) => s.compareIds);
  const hud = useGameStore((s) => s.hud);
  const setShow = useGameStore((s) => s.setShowPropertyModal);
  const setTab = useGameStore((s) => s.setPropertyModalTab);
  const setCompareIds = useGameStore((s) => s.setCompareIds);

  useEffect(() => {
    if (!show || !hud) return;
    const list = hud.residentialSummaries;
    if (list.length === 0) return;
    const [a, b] = compareIds;
    const validA = a !== null && list.some((x) => x.id === a) ? a : list[0]!.id;
    const validB =
      b !== null && list.some((x) => x.id === b)
        ? b
        : list.length >= 2
          ? (list.find((x) => x.id !== validA)?.id ?? list[0]!.id)
          : validA;
    if (validA !== a || validB !== b) {
      setCompareIds([validA, validB]);
    }
  }, [show, hud, compareIds, setCompareIds]);

  if (!show || !hud) return null;

  const resList = hud.residentialSummaries;
  const entryA = hud.comparePair?.a ?? null;
  const entryB = hud.comparePair?.b ?? null;
  const p = hud.propertyPortfolio;
  const totalFunds = Math.round((hud.treasury + hud.playerCash + hud.totalResidentWealth + hud.totalBusinessFund) * 100) / 100;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-4">
      <div className="lc-panel flex max-h-[88vh] w-full max-w-[920px] flex-col rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--lc-border)] pb-3">
          <div className="flex items-center gap-3">
            <h2 className="text-[19px] font-bold">房产对比与资金账本</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                hud.gameMode === 'creative'
                  ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                  : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
              }`}
            >
              {hud.gameMode === 'creative' ? '自由创造' : '生活经营'}
            </span>
            <div className="flex items-center gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              <button
                type="button"
                onClick={() => setTab('compare')}
                className={`lc-btn flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-semibold ${
                  tab === 'compare' ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                <ArrowLeftRight size={14} />
                房产对比（同图两地 / 同地两户型）
              </button>
              <button
                type="button"
                onClick={() => setTab('ledger')}
                className={`lc-btn flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-semibold ${
                  tab === 'ledger' ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                <Wallet size={14} />
                个人与公共账本
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="lc-btn rounded-lg p-1.5 hover:bg-[var(--lc-surface-soft)]"
            aria-label="关闭弹窗"
          >
            <X size={18} />
          </button>
        </div>

        <div className="lc-scroll mt-3 flex-1 overflow-y-auto pr-1">
          {tab === 'compare' ? (
            resList.length === 0 ? (
              <div className="py-12 text-center text-[14px] text-[var(--lc-ink-muted)]">
                城市里还没有住宅。先建一两栋住宅（如独栋、自建或蓝图副本），即可在此对比估值差价与家庭选房原因。
              </div>
            ) : (
              <div className="space-y-4">
                {/* Pickers */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="block rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-2.5">
                    <div className="text-[12px] font-semibold text-[var(--lc-ink-muted)]">房产 A</div>
                    <select
                      value={compareIds[0] ?? ''}
                      onChange={(e) => setCompareIds([Number(e.target.value), compareIds[1]])}
                      className="mt-1 w-full rounded-lg border border-[var(--lc-border)] bg-white px-2.5 py-1.5 text-[13px] font-semibold outline-none"
                    >
                      {resList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} · 位置({r.gx},{r.gz}) · 估值${r.estimatedValue}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-2.5">
                    <div className="text-[12px] font-semibold text-[var(--lc-ink-muted)]">房产 B</div>
                    <select
                      value={compareIds[1] ?? ''}
                      onChange={(e) => setCompareIds([compareIds[0], Number(e.target.value)])}
                      className="mt-1 w-full rounded-lg border border-[var(--lc-border)] bg-white px-2.5 py-1.5 text-[13px] font-semibold outline-none"
                    >
                      {resList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} · 位置({r.gx},{r.gz}) · 估值${r.estimatedValue}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {entryA && entryB ? (
                  <>
                    {/* Summary price separation */}
                    <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3.5">
                      <div className="grid grid-cols-[1.3fr_1fr_1fr_0.9fr] gap-2 border-b border-[var(--lc-border)] pb-2 text-[12px] font-bold text-[var(--lc-ink-muted)]">
                        <span>对比项目</span>
                        <span className="text-right">A：{entryA.label}</span>
                        <span className="text-right">B：{entryB.label}</span>
                        <span className="text-right">差值 (B - A)</span>
                      </div>
                      <div className="grid grid-cols-[1.3fr_1fr_1fr_0.9fr] gap-2 border-b border-[var(--lc-border)] py-1.5 text-[13px]">
                        <span className="text-[var(--lc-ink-muted)]">状态 / 产权</span>
                        <span className="text-right font-semibold">{PROPERTY_MODE_LABELS[entryA.mode]} · {entryA.ownerName}</span>
                        <span className="text-right font-semibold">{PROPERTY_MODE_LABELS[entryB.mode]} · {entryB.ownerName}</span>
                        <span className="text-right text-[var(--lc-ink-muted)]">入住 {entryA.occupancy}/{entryA.capacity} vs {entryB.occupancy}/{entryB.capacity}</span>
                      </div>
                      <MetricDiffRow label="室内面积" valA={entryA.valuation.areaM2} valB={entryB.valuation.areaM2} prefix="" unit="㎡" neutral />
                      <MetricDiffRow label="卧室 / 床位" valA={entryA.valuation.bedroomCount} valB={entryB.valuation.bedroomCount} prefix="" unit="室" neutral />
                      <MetricDiffRow label="可住床位" valA={entryA.valuation.bedCapacity} valB={entryB.valuation.bedCapacity} prefix="" unit="床" neutral />
                      <MetricDiffRow label="建设造价（材料成本）" valA={entryA.valuation.buildCost} valB={entryB.valuation.buildCost} neutral />
                      <MetricDiffRow label="市场估值（含区位/供需）" valA={entryA.valuation.estimatedValue} valB={entryB.valuation.estimatedValue} />
                      <MetricDiffRow label="建议日租" valA={entryA.valuation.suggestedDailyRent} valB={entryB.valuation.suggestedDailyRent} unit="/日" />
                      <MetricDiffRow label="当前挂牌日租" valA={entryA.askingRentDaily} valB={entryB.askingRentDaily} unit="/日" neutral />
                      <MetricDiffRow label="挂牌售价" valA={entryA.askingSalePrice} valB={entryB.askingSalePrice} neutral />
                      <MetricDiffRow label="实际成交价" valA={entryA.lastSalePrice ?? 0} valB={entryB.lastSalePrice ?? 0} neutral />
                      <MetricDiffRow label="累计已收租金" valA={entryA.totalRentCollected} valB={entryB.totalRentCollected} />
                    </div>

                    {/* Factor breakdown diff */}
                    <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3.5">
                      <div className="mb-2 flex items-center gap-1.5 text-[14px] font-bold">
                        <Scale size={15} className="text-[var(--lc-accent)]" />
                        估值差价构成明细
                      </div>
                      {entryA.valuation.breakdown.map((row, i) => {
                        const rowB = entryB.valuation.breakdown[i];
                        const shortLabel: Record<string, string> = {
                          land: '地块基准地价',
                          river: '晴岚河景加成',
                          structure: '建筑与户型面积',
                          decor: '装修与采光',
                          school: '学校与书香区位',
                          health: '医疗可达性',
                          quiet: '安静与景观环境',
                          commerce: '商业便利度',
                          age: '房龄折旧维护',
                          demand: '供需修正',
                        };
                        return (
                          <MetricDiffRow
                            key={row.key}
                            label={shortLabel[row.key] ?? row.label.split(' ')[0]!}
                            valA={row.value}
                            valB={rowB?.value ?? 0}
                          />
                        );
                      })}
                    </div>

                    {/* Explainable household selection */}
                    <div>
                      <div className="mb-2 text-[14px] font-bold">四类家庭选房评估（预算、床位与偏好原因）</div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="mb-1.5 text-[13px] font-semibold text-[var(--lc-ink-muted)]">
                            A：{entryA.label}（{PROPERTY_MODE_LABELS[entryA.mode]}）
                          </div>
                          <ArchetypeCompareColumn entry={entryA} />
                        </div>
                        <div>
                          <div className="mb-1.5 text-[13px] font-semibold text-[var(--lc-ink-muted)]">
                            B：{entryB.label}（{PROPERTY_MODE_LABELS[entryB.mode]}）
                          </div>
                          <ArchetypeCompareColumn entry={entryB} />
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-6 text-center text-[13px] text-[var(--lc-ink-muted)]">正在同步房产估值数据…</div>
                )}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {/* 4-account balance cards */}
              <div className="grid grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                  <div className="text-[12px] text-[var(--lc-ink-muted)]">公共财政（市政府）</div>
                  <div className="mt-1 tabular-nums text-[20px] font-bold text-[var(--lc-ink)]">
                    ${Math.round(hud.treasury).toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">税费 / 市政维护 / 建城</div>
                </div>
                <div className="rounded-xl border border-[rgba(44,122,107,0.45)] bg-[var(--lc-accent-soft)] p-3">
                  <div className="flex items-center gap-1 text-[12px] font-semibold text-[var(--lc-accent)]">
                    <Home size={13} />
                    个人账户（玩家私人）
                  </div>
                  <div className="mt-1 tabular-nums text-[20px] font-bold text-[var(--lc-accent)]">
                    ${Math.round(hud.playerCash).toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">买房 / 租金 / 售房净得</div>
                </div>
                <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                  <div className="text-[12px] text-[var(--lc-ink-muted)]">居民总财富</div>
                  <div className="mt-1 tabular-nums text-[20px] font-bold text-[var(--lc-ink)]">
                    ${Math.round(hud.totalResidentWealth).toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">{hud.population} 位真实居民</div>
                </div>
                <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                  <div className="text-[12px] text-[var(--lc-ink-muted)]">商户经营资金</div>
                  <div className="mt-1 tabular-nums text-[20px] font-bold text-[var(--lc-ink)]">
                    ${Math.round(hud.totalBusinessFund).toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">四账户合计 ${totalFunds.toLocaleString()}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--lc-surface-soft)] px-3.5 py-2 text-[13px]">
                <div className="flex flex-wrap gap-3 tabular-nums">
                  <span>个人产权 <strong>{p.playerOwned}</strong></span>
                  <span>自住 <strong>{p.selfUse}</strong></span>
                  <span>在租 <strong>{p.rentedOccupied}</strong></span>
                  <span className={p.rentedVacant > 0 ? 'text-[#8a5210]' : ''}>空置待租(无收益) <strong>{p.rentedVacant}</strong></span>
                  <span>挂牌待售 <strong>{p.forSale}</strong></span>
                  <span>居民已购 <strong>{p.soldPrivate}</strong></span>
                  <span>累计收租 <strong>${Math.round(p.totalRentCollected)}</strong></span>
                  {hud.creativeWaivedConstruction > 0 && (
                    <span className="text-[#8a5210]" title="创造模式免收的建设成本独立核算，不会计入居民财富或公共财政现金">
                      创造已免建设费 <strong>${Math.round(hud.creativeWaivedConstruction).toLocaleString()}</strong>
                    </span>
                  )}
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums ${
                  hud.conservationDiff < 0.05
                    ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                    : 'bg-[var(--lc-danger-soft)] text-[var(--lc-danger)]'
                }`}>
                  账本守恒误差 ${hud.conservationDiff.toFixed(2)}
                </span>
              </div>

              {/* Property transaction history */}
              <div className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3.5">
                <div className="mb-2 text-[14px] font-bold">可追溯房产交易流水（最近 {hud.propertyTransactions.length} 笔）</div>
                {hud.propertyTransactions.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-[var(--lc-ink-muted)]">
                    暂无房产交易记录。在任意住宅详情面板中购入产权、挂牌出租（入住后每日收租）或挂牌出售，每笔资金流向与税费都会记录于此。
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead>
                        <tr className="border-b border-[var(--lc-border)] text-[var(--lc-ink-muted)]">
                          <th className="py-1.5 pr-2">时间</th>
                          <th className="py-1.5 pr-2">类型</th>
                          <th className="py-1.5 pr-2">房产</th>
                          <th className="py-1.5 pr-2">买方/租客</th>
                          <th className="py-1.5 pr-2">卖方/业主</th>
                          <th className="py-1.5 pr-2 text-right">总额</th>
                          <th className="py-1.5 pr-2 text-right">税费入库</th>
                          <th className="py-1.5 pr-2 text-right">净入账</th>
                          <th className="py-1.5">说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hud.propertyTransactions.map((tx) => (
                          <tr key={tx.id} className="border-b border-[var(--lc-border)] last:border-b-0">
                            <td className="py-1.5 pr-2 tabular-nums text-[var(--lc-ink-muted)]">D{tx.day}</td>
                            <td className="py-1.5 pr-2 font-semibold">
                              {tx.kind === 'sale' ? '成交过户' : tx.kind === 'rent' ? '租金结算' : tx.kind === 'acquire' ? '购入产权' : tx.kind}
                            </td>
                            <td className="py-1.5 pr-2">{tx.buildingName} #{tx.buildingId}</td>
                            <td className="py-1.5 pr-2">{tx.buyerLabel}</td>
                            <td className="py-1.5 pr-2">{tx.sellerLabel}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums font-semibold">${tx.grossAmount}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums text-[var(--lc-amber)]">${tx.taxAmount}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums font-semibold text-[var(--lc-accent)]">${tx.netAmount}</td>
                            <td className="py-1.5 text-[var(--lc-ink-muted)]">{tx.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
