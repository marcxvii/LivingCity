import { Briefcase, Eye, Home, HeartHandshake, X } from 'lucide-react';
import { BUILDING_DEFS } from '../content/buildings';
import { PERSONALITIES } from '../content/residents';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { BusinessStatus, ResidentActivity } from '../simulation/types';

const ACTIVITY_LABELS: Record<ResidentActivity, string> = {
  home_rest: '在家休息',
  commuting_work: '通勤上班途中',
  working: '正在工作',
  commuting_shop: '前往商铺消费',
  shopping: '正在消费',
  commuting_leisure: '前往休闲场所',
  leisure: '散步社交中',
  commuting_home: '返回家中',
};

const BIZ_STATUS: Record<BusinessStatus, { label: string; cls: string }> = {
  active: { label: '运营良好', cls: 'text-[var(--lc-accent)] bg-[var(--lc-accent-soft)]' },
  no_road: { label: '未连通街道', cls: 'text-[var(--lc-danger)] bg-[var(--lc-danger-soft)]' },
  no_staff: { label: '等待招工', cls: 'text-[#8a5210] bg-[var(--lc-amber-soft)]' },
  struggling: { label: '经营吃紧', cls: 'text-[#8a5210] bg-[var(--lc-amber-soft)]' },
  suspended: { label: '停业中', cls: 'text-[var(--lc-danger)] bg-[var(--lc-danger-soft)]' },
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

  if (!hud) return null;
  const b = hud.selectedBuilding;
  const r = hud.selectedResident;
  if (!b && !r) return null;

  return (
    <aside className="lc-panel lc-scroll fixed right-3.5 top-[106px] bottom-[106px] z-20 w-[312px] overflow-y-auto rounded-2xl p-4">
      {b && (() => {
        const def = BUILDING_DEFS[b.defId];
        const status = BIZ_STATUS[b.businessStatus];
        return (
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold text-[var(--lc-ink)]">{def.name}</h2>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${status.cls}`}>
                    {status.label}
                  </span>
                  <span className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">
                    建于第 {b.builtDay} 天
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => gameController.selectBuilding(null)}
                className="lc-btn rounded-lg p-1 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
              >
                <X size={16} />
              </button>
            </div>

            <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">{def.shortDesc}</p>

            {/* Causal Warning Block */}
            {!b.roadConnected && (
              <div className="mt-3 rounded-xl bg-[var(--lc-danger-soft)] p-2.5 text-[13px] leading-snug text-[var(--lc-danger)]">
                原因：周围街道尚未连通西侧主干道。<br />
                建议：铺设街道连接即可恢复入住与营业。
              </div>
            )}
            {b.defId === 'landmark_cathedral' && (
              <div className="mt-3 rounded-xl bg-[var(--lc-amber-soft)] p-2.5 text-[13px] leading-snug text-[#7c4c10]">
                圣光大教堂第一阶段已作为俯视地标开放，每日带来观光收入 ${def.touristRevenuePerDay}。完整内部彩窗、管风琴、长椅静坐与第一人称步入将在 Phase 5 接入。
              </div>
            )}

            <div className="mt-3 space-y-2 border-t border-[var(--lc-border)] pt-3 text-[14px]">
              {def.housingCapacity > 0 && (
                <div className="flex justify-between">
                  <span className="text-[var(--lc-ink-muted)]">入住人口</span>
                  <span className="tabular-nums font-bold">{b.residentIds.length} / {def.housingCapacity}</span>
                </div>
              )}
              {def.jobCapacity > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[var(--lc-ink-muted)]">在岗人数</span>
                    <span className="tabular-nums font-bold">{b.workerIds.length} / {def.jobCapacity}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--lc-ink-muted)]">经营资金</span>
                    <span className="tabular-nums font-bold">${Math.round(b.businessFund)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--lc-ink-muted)]">今日 / 昨日营收</span>
                    <span className="tabular-nums font-semibold">
                      ${Math.round(b.todayRevenue)} / ${Math.round(b.lastDayRevenue)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--lc-ink-muted)]">日薪支出</span>
                    <span className="tabular-nums">${def.wagePerDay} × {b.workerIds.length}</span>
                  </div>
                </>
              )}
              {def.itemPrice > 0 && (
                <div className="flex justify-between">
                  <span className="text-[var(--lc-ink-muted)]">今日 / 昨日客流</span>
                  <span className="tabular-nums font-semibold">{b.todayCustomers} / {b.lastDayCustomers}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[var(--lc-ink-muted)]">每日维护费</span>
                <span className="tabular-nums">${def.dailyUpkeep}</span>
              </div>
            </div>

            {hud.selectedBuildingPeople.length > 0 && (
              <div className="mt-4 border-t border-[var(--lc-border)] pt-3">
                <div className="text-[14px] font-bold text-[var(--lc-ink)]">
                  关联居民（点击查看与跟随）
                </div>
                <div className="mt-2 space-y-1.5">
                  {hud.selectedBuildingPeople.map((p) => (
                    <button
                      key={`${p.role}_${p.id}`}
                      type="button"
                      onClick={() => gameController.selectResident(p.id, false)}
                      className="lc-btn flex w-full items-center justify-between rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1.5 text-left hover:border-[var(--lc-accent)]"
                    >
                      <div>
                        <div className="text-[14px] font-semibold text-[var(--lc-ink)]">{p.name}</div>
                        <div className="text-[13px] text-[var(--lc-ink-muted)]">
                          {p.role} · {ACTIVITY_LABELS[p.activity]}
                        </div>
                      </div>
                      <span className="tabular-nums text-[13px] font-semibold text-[var(--lc-accent)]">
                        {p.happiness}%
                      </span>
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
                <h2 className="text-[18px] font-bold text-[var(--lc-ink)]">{r.name}</h2>
                <div className="mt-0.5 text-[13px] text-[var(--lc-ink-muted)]">
                  {r.age} 岁 · {pers.label} · 幸福度 {Math.round(r.happiness)}%
                </div>
              </div>
              <button
                type="button"
                onClick={() => gameController.selectResident(null)}
                className="lc-btn rounded-lg p-1 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => gameController.toggleFollowResident(r.id)}
              className={`lc-btn mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-[14px] font-semibold ${
                following
                  ? 'bg-[var(--lc-accent)] text-white'
                  : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
              }`}
            >
              <Eye size={15} />
              {following ? '取消镜头跟随' : '镜头跟随居民'}
            </button>

            <div className="mt-3 space-y-2 border-t border-[var(--lc-border)] pt-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[var(--lc-ink-muted)]"><Home size={14} />住所</span>
                <button
                  type="button"
                  onClick={() => gameController.selectBuilding(r.homeBuildingId)}
                  className="font-semibold text-[var(--lc-accent)] hover:underline"
                >
                  {hud.selectedResidentHomeName}
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[var(--lc-ink-muted)]"><Briefcase size={14} />职业</span>
                {r.workplaceId !== null && hud.selectedResidentJobName ? (
                  <button
                    type="button"
                    onClick={() => gameController.selectBuilding(r.workplaceId)}
                    className="font-semibold text-[var(--lc-accent)] hover:underline"
                  >
                    {hud.selectedResidentJobName}
                  </button>
                ) : (
                  <span className="font-semibold text-[var(--lc-danger)]">待业中</span>
                )}
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--lc-ink-muted)]">个人积蓄</span>
                <span className="tabular-nums font-bold">${Math.round(r.wealth)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--lc-ink-muted)]">当前行为</span>
                <span className="font-semibold text-[var(--lc-ink)]">{ACTIVITY_LABELS[r.activity]}</span>
              </div>
              <div className="text-[var(--lc-ink-muted)] leading-snug">性格：{pers.desc}</div>
            </div>

            <div className="mt-3 space-y-2 border-t border-[var(--lc-border)] pt-3">
              <NeedBar label="精力" value={r.needs.energy} />
              <NeedBar label="温饱" value={r.needs.hunger} />
              <NeedBar label="社交" value={r.needs.social} />
              <NeedBar label="娱乐" value={r.needs.fun} />
            </div>

            {hud.selectedResidentRelations.length > 0 && (
              <div className="mt-3 border-t border-[var(--lc-border)] pt-3">
                <div className="flex items-center gap-1.5 text-[14px] font-bold text-[var(--lc-ink)]">
                  <HeartHandshake size={15} className="text-[var(--lc-accent)]" />
                  社交关系
                </div>
                <div className="mt-1.5 space-y-1">
                  {hud.selectedResidentRelations.slice(0, 5).map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => gameController.selectResident(rel.id, false)}
                      className="lc-btn flex w-full justify-between rounded-lg px-2 py-1 text-[13px] hover:bg-[var(--lc-surface-soft)]"
                    >
                      <span className="font-medium">{rel.name}</span>
                      <span className="tabular-nums text-[var(--lc-accent)]">好感 {rel.score}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 border-t border-[var(--lc-border)] pt-3">
              <div className="text-[14px] font-bold text-[var(--lc-ink)]">人生事件记录</div>
              <div className="mt-2 space-y-2 text-[13px] leading-snug">
                {r.events.map((ev) => (
                  <div key={ev.id} className="border-l-2 border-[var(--lc-accent)] pl-2.5">
                    <span className="tabular-nums text-[var(--lc-ink-muted)]">第 {ev.day} 天 </span>
                    <span className="text-[var(--lc-ink)]">{ev.text}</span>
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
