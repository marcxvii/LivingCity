import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookHeart,
  BookMarked,
  Briefcase,
  FastForward,
  FolderOpen,
  Footprints,
  Home,
  Landmark,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Settings,
  Smile,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BUILDING_DEFS } from '../content/buildings';
import { POLICIES } from '../content/policies';
import { EDUCATION_LABELS, LIFE_STAGE_LABELS, NATIONALITY_LABELS, PERSONALITIES } from '../content/residents';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import { stages } from '../simulation/travelers';
import type { SimSpeed } from '../simulation/types';

function formatClock(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function TopHud() {
  const hud = useGameStore((s) => s.hud);
  const perf = useGameStore((s) => s.perf);
  const showPerfHud = useGameStore((s) => s.showPerfHud);
  const showGuide = useGameStore((s) => s.showGuide);
  const showMilestones = useGameStore((s) => s.showMilestones);
  const showDiagnostics = useGameStore((s) => s.showDiagnostics);
  const showPolicies = useGameStore((s) => s.showPolicies);
  const showDirectory = useGameStore((s) => s.showDirectory);
  const showBlueprints = useGameStore((s) => s.showBlueprints);
  const showMemoryAlbum = useGameStore((s) => s.showMemoryAlbum);
  const showSeasonModal = useGameStore((s) => s.showSeasonModal);
  const blueprintCount = useGameStore((s) => s.blueprints.length);
  const setShowGuide = useGameStore((s) => s.setShowGuide);
  const setShowMilestones = useGameStore((s) => s.setShowMilestones);
  const setShowDiagnostics = useGameStore((s) => s.setShowDiagnostics);
  const setShowPolicies = useGameStore((s) => s.setShowPolicies);
  const setShowDirectory = useGameStore((s) => s.setShowDirectory);
  const setShowBlueprints = useGameStore((s) => s.setShowBlueprints);
  const setShowMemoryAlbum = useGameStore((s) => s.setShowMemoryAlbum);
  const setShowSeasonModal = useGameStore((s) => s.setShowSeasonModal);
  const setShowSettings = useGameStore((s) => s.setShowSettings);
  const setShowSaves = useGameStore((s) => s.setShowSaves);
  const setShowPropertyModal = useGameStore((s) => s.setShowPropertyModal);
  const [showTravelers, setShowTravelers] = useState(false);

  if (!hud) return null;

  const isCreative = hud.gameMode === 'creative';
  const netPos = hud.estimatedDailyNet >= 0;
  const showOnboarding =
    (!isCreative && hud.playerHomeBuildingId === null) ||
    (hud.population === 0 && hud.travelers.length === 0);
  const nextStep = showOnboarding ? hud.onboarding.find((st) => !st.done) : undefined;
  const speeds: Array<{ s: SimSpeed; label: string; icon: React.ReactNode }> = [
    { s: 0, label: '暂停', icon: <Pause size={14} /> },
    { s: 1, label: '1×', icon: <Play size={14} /> },
    { s: 2, label: '2×', icon: <FastForward size={14} /> },
    { s: 4, label: '4×', icon: <span className="text-[13px] font-semibold">4×</span> },
    { s: 20, label: '20× 快进', icon: <span className="text-[13px] font-semibold">20×</span> },
  ];

  const travelers = hud.travelers;
  const applications = travelers.filter((t) => t.application);
  const pendingApplications = applications.length;
  const persistentPending = applications.some((t) => t.application?.persistent);
  const otherTravelers = travelers.filter((t) => !t.application);

  const rep = hud.milestone.reputation;
  const metCount = hud.milestone.requirements.filter((r) => r.met).length;
  const totalReq = Math.max(1, hud.milestone.requirements.length);
  const pct = hud.milestone.allCompleted ? 100 : Math.round((metCount / totalReq) * 100);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2.5 p-3">
        {/* Left: City Crest + Date/Time + Milestones + Population + Happiness */}
        <div className="pointer-events-auto lc-panel flex items-center gap-3.5 rounded-2xl px-3.5 py-2">
          <div className="min-w-[104px]">
            <div className="flex items-center gap-1.5">
              <div className="text-[16px] font-bold tracking-tight text-[var(--lc-ink)] leading-tight">
                {hud.cityName}
              </div>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  isCreative
                    ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                    : 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                }`}
                title={isCreative ? '自由创造：免建设预算、全部解锁，居民经济仍真实运行' : '生活经营：有限资金、成长解锁与真实房产收支'}
              >
                {isCreative ? '自由创造' : '生活经营'}
              </span>
            </div>
            <div className="tabular-nums text-[13px] text-[var(--lc-ink-muted)] flex items-center gap-1.5">
              <span>第 {hud.day} 天 · {formatClock(hud.hour)}</span>
              <button
                type="button"
                onClick={() => setShowSeasonModal(!showSeasonModal)}
                className={`lc-btn inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                  hud.activeFestival
                    ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                    : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)] hover:bg-[var(--lc-accent-soft)]'
                }`}
                title="四季、公共活动与城市特色 (V)"
              >
                <Sun size={11} />
                {hud.seasonInfo.shortName}
                {hud.activeFestival ? ' · 庆典' : ` ${hud.seasonInfo.dayOfSeason}/${hud.seasonInfo.daysPerSeason}`}
              </button>
            </div>
          </div>

          <div className="h-7 w-px bg-[var(--lc-border)]" />

          <button
            type="button"
            onClick={() => setShowMilestones(!showMilestones)}
            className="lc-btn flex items-center gap-2 rounded-xl px-2 py-1 text-left hover:bg-[var(--lc-surface-soft)]"
            title={isCreative ? '自由创造已开放全部建筑，里程碑仅作可选城市成长参考' : '查看全部 6 阶段可选发展里程碑与解锁建筑'}
          >
            <Award size={17} className="text-[var(--lc-amber)] shrink-0" />
            <div>
              <div className="text-[13px] font-semibold text-[var(--lc-ink)] leading-tight">
                {isCreative ? '全部建筑解锁' : hud.milestone.name}
              </div>
              <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-[rgba(108,94,72,0.18)]">
                <div className="h-full rounded-full bg-[var(--lc-accent)]" style={{ width: `${isCreative ? 100 : pct}%`, transition: 'width 240ms ease-out' }} />
              </div>
            </div>
          </button>

          <div className="h-7 w-px bg-[var(--lc-border)]" />

          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => { setShowDirectory(!showDirectory); setShowPolicies(false); }}
              className="lc-btn flex items-center gap-1.5 rounded-xl px-1.5 py-1 hover:bg-[var(--lc-surface-soft)]"
              title="打开居民名录"
            >
              <Users size={15} className="text-[var(--lc-accent)]" />
              <span className="tabular-nums text-[15px] font-bold">{hud.population}</span>
              <span className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">/{hud.housingCapacity}</span>
            </button>
            <div className="flex items-center gap-1" title={`平均幸福度 / 健康 ${hud.avgHealth}%`}>
              <Smile size={15} className={hud.avgHappiness >= 60 ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-amber)]'} />
              <span className="tabular-nums text-[15px] font-bold">
                {hud.population > 0 ? `${hud.avgHappiness}%` : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* Center spacer keeps left & right HUD clusters single-line with generous breathing room */}
        <div className="flex-1" />

        {/* Right: Mode buttons + Treasury + Time Control + Utility */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Street Walk & Cathedral First-Person Mode triggers */}
          <div className="lc-panel flex items-center gap-0.5 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => gameController.enterFirstPersonCity()}
              title="以第一人称步入你建设的城市街道"
              className="lc-btn flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-[13px] font-semibold text-[var(--lc-ink)] hover:bg-[var(--lc-accent-soft)] hover:text-[var(--lc-accent)]"
            >
              <Footprints size={14} className="shrink-0" />
              <span className="hidden lg:inline">漫游</span>
            </button>
            {hud.hasCathedral && (
              <button
                type="button"
                onClick={() => gameController.enterCathedralInterior()}
                title="步入圣光大教堂（完整内景、彩窗、管风琴、长椅静坐）"
                className="lc-btn flex h-8 items-center gap-1 rounded-xl bg-[var(--lc-amber-soft)] px-2.5 text-[13px] font-semibold text-[#7d4e12] hover:bg-[#efd9b2]"
              >
                <Landmark size={14} />
                <span className="hidden xl:inline">圣光大教堂</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowPropertyModal(true, 'ledger')}
            title="打开个人账户、公共财政与房产对比账本"
            className="lc-btn lc-panel flex shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl px-2.5 py-1.5 hover:border-[var(--lc-accent)]"
          >
            <Home size={15} className="shrink-0 text-[var(--lc-accent)]" />
            <div className="text-right leading-tight">
              <div className="tabular-nums text-[14px] font-bold text-[var(--lc-accent)]">
                ${Math.floor(hud.playerCash).toLocaleString()}
              </div>
              <div className="text-[11px] font-medium text-[var(--lc-ink-muted)]">
                个人账户
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowPropertyModal(true, 'ledger')}
            title="公共财政与四账户守恒账本"
            className="lc-btn lc-panel flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-2xl px-3 py-1.5 hover:border-[var(--lc-accent)]"
          >
            <Wallet size={16} className="shrink-0 text-[var(--lc-amber)]" />
            <div className="text-right leading-tight">
              <div className="tabular-nums text-[15px] font-bold text-[var(--lc-ink)]">
                ${Math.floor(hud.treasury).toLocaleString()}
              </div>
              <div className={`tabular-nums text-[13px] font-medium ${isCreative ? 'text-[#8a5210]' : netPos ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-danger)]'}`}>
                {isCreative ? '免建设预算' : `${netPos ? '+' : ''}$${Math.round(hud.estimatedDailyNet)} / 日`}
              </div>
            </div>
          </button>

          <div className="lc-panel flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="模拟速度">
            {speeds.map((sp) => (
              <button
                key={sp.s}
                type="button"
                onClick={() => gameController.setSpeed(sp.s)}
                title={sp.label}
                className={`lc-btn flex h-8 min-w-[32px] items-center justify-center rounded-xl px-1.5 text-[13px] font-semibold ${
                  hud.speed === sp.s
                    ? 'bg-[var(--lc-accent)] text-white'
                    : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
                }`}
              >
                {sp.icon}
              </button>
            ))}
          </div>

          <div className="lc-panel flex items-center gap-0.5 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => { setShowPolicies(!showPolicies); setShowDirectory(false); }}
              title="城市政策"
              className={`lc-btn flex h-8 w-8 items-center justify-center rounded-xl ${
                showPolicies || hud.activePolicies.length > 0
                  ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                  : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
              }`}
            >
              <ScrollText size={15} />
            </button>
            <button type="button" onClick={() => gameController.undo()} title="撤销 (Ctrl+Z)" className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]">
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowBlueprints(!showBlueprints)}
              title="个人蓝图库 (K)"
              className={`lc-btn relative flex h-8 w-8 items-center justify-center rounded-xl ${
                showBlueprints
                  ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                  : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
              }`}
            >
              <BookMarked size={15} />
              {blueprintCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--lc-accent)] px-1 text-[10px] font-bold text-white tabular-nums">
                  {blueprintCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowMemoryAlbum(!showMemoryAlbum)}
              title="家庭选择与城市记忆 (J)"
              className={`lc-btn flex h-8 w-8 items-center justify-center rounded-xl ${
                showMemoryAlbum
                  ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                  : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
              }`}
            >
              <BookHeart size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowTravelers((v) => {
                const next = !v;
                if (next) gameController.selectBuilding(null);
                return next;
              })}
              title="外来旅人与长居审批"
              className={`lc-btn relative flex h-8 min-w-8 items-center justify-center gap-1 rounded-xl px-1.5 ${
                pendingApplications > 0
                  ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                  : showTravelers || travelers.length > 0
                    ? 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]'
                    : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
              }`}
            >
              <Briefcase size={15} />
              {travelers.length > 0 && (
                <span
                  className={`flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                    pendingApplications > 0
                      ? 'bg-[#d98b22] text-white'
                      : 'bg-[var(--lc-accent)] text-white'
                  }`}
                >
                  {pendingApplications > 0 ? pendingApplications : travelers.length}
                </span>
              )}
              {pendingApplications > 0 && persistentPending && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#e07a32]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowSeasonModal(!showSeasonModal)}
              title="四季、公共活动与城市特色 (V)"
              className={`lc-btn relative flex h-8 w-8 items-center justify-center rounded-xl ${
                showSeasonModal || hud.activeFestival
                  ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                  : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]'
              }`}
            >
              <Sun size={15} />
              {hud.activeFestival && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#e07a32]" />
              )}
            </button>
            <button type="button" onClick={() => setShowSaves(true)} title="存档与读档" className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]">
              <FolderOpen size={15} />
            </button>
            <button type="button" onClick={() => setShowSettings(true)} title="设置与鸣谢" className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]">
              <Settings size={15} />
            </button>
          </div>
        </div>
      </div>

      {showPerfHud && (
        <div className="pointer-events-none fixed right-3 top-[68px] z-10 rounded-xl bg-[rgba(251,247,238,0.82)] px-2.5 py-0.5 text-[13px] text-[var(--lc-ink-muted)] shadow-sm tabular-nums">
          {perf.backend} · {perf.fps} FPS · {perf.frameMs} ms
        </div>
      )}

      {/* Milestone Popover */}
      {showMilestones && (
        <div className="fixed left-3 top-[74px] z-30 w-[356px] max-h-[calc(100vh-260px)] overflow-y-auto lc-scroll lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold">发展里程碑（已达成 {hud.milestone.unlockedIds.length}/6）</h2>
            <button type="button" onClick={() => setShowMilestones(false)} aria-label="关闭发展里程碑" className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
              <X size={16} />
            </button>
          </div>
          <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">{hud.milestone.subtitle}</p>
          <div className="mt-2 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">
            <strong className="text-[var(--lc-ink)]">社区口碑 {rep.score} 分</strong>
            <p>从第三级起，口碑达标也能满足人口要求。</p>
            <p>幸福度达到 80 的居民 {rep.happy} 人，每人 1 分</p>
            <p>已选社区特色 {rep.specialties} 项，每项 2 分</p>
            <p>获批后留下的旅人 {rep.settled} 人，每人 3 分</p>
            <p>近 24 场庆典中，居民在 {rep.seasons} 个季节到场，每季 3 分</p>
          </div>
          {!hud.milestone.allCompleted ? (
            <div className="mt-3 space-y-2">
              {hud.milestone.requirements.map((req) => (
                <div key={req.label} className="flex items-center justify-between border-b border-[var(--lc-border)] pb-1.5 text-[14px]">
                  <span className={req.met ? 'font-semibold text-[var(--lc-accent)]' : ''}>{req.met ? '✓ ' : ''}{req.label}</span>
                  <span className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">{req.currentText}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl bg-[var(--lc-accent-soft)] p-2.5 text-[13px] font-semibold text-[var(--lc-accent)]">
              全部 6 阶段里程碑已圆满达成！
            </div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-[var(--lc-border)] pt-2.5 text-[13px] tabular-nums text-[var(--lc-ink-muted)]">
            <div>健康 <strong className="text-[var(--lc-ink)]">{hud.avgHealth}%</strong></div>
            <div>家庭 <strong className="text-[var(--lc-ink)]">{hud.marriedPairs} 对</strong></div>
            <div>高学历 <strong className="text-[var(--lc-ink)]">{hud.educatedCount} 人</strong></div>
          </div>
          <div className="mt-2.5 border-t border-[var(--lc-border)] pt-2 text-[13px]">
            <div className="font-semibold">城市近期动态</div>
            <div className="lc-scroll mt-1 max-h-[140px] space-y-1 overflow-y-auto pr-1 text-[var(--lc-ink-muted)]">
              {hud.recentEvents.slice(0, 8).map((ev) => (
                <div key={ev.id} className="leading-snug">
                  <span className="tabular-nums">D{ev.day} </span>
                  <span className={ev.severity === 'warn' ? 'text-[#8c5412]' : ev.severity === 'good' ? 'text-[var(--lc-accent)]' : ''}>{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Resident Directory Popover */}
      {showDirectory && (
        <div className="fixed left-3 top-[74px] z-30 w-[348px] lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold">居民名录（{hud.population} 人）</h2>
            <button type="button" onClick={() => setShowDirectory(false)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
              <X size={16} />
            </button>
          </div>
          <div className="lc-scroll mt-2.5 max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
            {hud.residentList.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-[var(--lc-ink-muted)]">暂无居民，先铺路建房迎接首位市民吧</div>
            ) : (
              hud.residentList.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => {
                    gameController.selectResident(res.id, true);
                    setShowDirectory(false);
                  }}
                  className="lc-btn flex w-full items-center justify-between rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-2 text-left hover:border-[var(--lc-accent)]"
                >
                  <div>
                    <div className="text-[14px] font-semibold">
                      {res.name}
                      <span className="ml-1.5 text-[13px] font-normal text-[var(--lc-ink-muted)]">
                        {res.age}岁 · {LIFE_STAGE_LABELS[res.lifeStage]} · {PERSONALITIES[res.personality].label}
                      </span>
                    </div>
                    <div className="text-[13px] text-[var(--lc-ink-muted)] tabular-nums">
                      {EDUCATION_LABELS[res.education]} · ${res.wealth} · 健康 {res.health}%{res.spouseId ? ' · 已婚' : ''}
                    </div>
                  </div>
                  <span className="tabular-nums text-[13px] font-semibold text-[var(--lc-accent)]">{res.happiness}%</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* City Policies Popover */}
      {showPolicies && (
        <div className="fixed right-3 top-[98px] z-30 w-[348px] lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold">城市政策</h2>
            <button type="button" onClick={() => setShowPolicies(false)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
              <X size={16} />
            </button>
          </div>
          <div className="mt-3 space-y-2.5">
            {POLICIES.map((p) => {
              const on = hud.activePolicies.includes(p.id);
              return (
                <div key={p.id} className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-bold">{p.name}</div>
                      <div className="text-[13px] font-medium text-[var(--lc-accent)]">{p.effectLabel}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => gameController.setPolicy(p.id, !on)}
                      className={`lc-btn rounded-full px-3 py-1 text-[13px] font-semibold ${
                        on ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                      }`}
                    >
                      {on ? '已启用' : '启用'}
                    </button>
                  </div>
                  <p className="mt-1 text-[13px] leading-snug text-[var(--lc-ink-muted)]">
                    {p.desc}{p.dailyCost > 0 ? `（$${p.dailyCost}/日）` : '（零维护费）'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Diagnostics Popover */}
      {showDiagnostics && (
        <div className="fixed left-1/2 top-[96px] z-30 w-[380px] -translate-x-1/2 lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold">城市问题诊断</h2>
            <button type="button" onClick={() => setShowDiagnostics(false)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
              <X size={16} />
            </button>
          </div>
          <div className="lc-scroll mt-3 max-h-[300px] space-y-2 overflow-y-auto pr-1">
            {hud.diagnostics.map((d) => (
              <div key={d.id} className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[14px] font-semibold ${d.severity === 'critical' ? 'text-[var(--lc-danger)]' : 'text-[#8a5210]'}`}>{d.title}</span>
                  {d.focusBuildingId !== undefined && d.focusWorldPos && (
                    <button
                      type="button"
                      onClick={() => {
                        gameController.selectBuilding(d.focusBuildingId!);
                        gameController.focusOnWorld(d.focusWorldPos![0], d.focusWorldPos![1], 56);
                        setShowDiagnostics(false);
                      }}
                      className="lc-btn rounded-lg bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[13px] font-semibold text-[var(--lc-accent)]"
                    >
                      定位
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">{d.reason}</p>
                <p className="mt-0.5 text-[13px]">建议：{d.suggestion}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Floating single-line Onboarding Pill & Diagnostics just below the top bar */}
      {((showGuide && nextStep) || hud.diagnostics.length > 0) && (
        <div className="pointer-events-none fixed left-1/2 top-[70px] z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {showGuide && nextStep && (
            <div className="lc-panel-sm pointer-events-auto flex items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 py-1">
              <span className="h-2 w-2 rounded-full bg-[var(--lc-accent)] shrink-0" />
              <span className="text-[13px] font-semibold text-[var(--lc-ink)]">下一步：{nextStep.title}</span>
              {(nextStep.id === 'lodging' || nextStep.id === 'home') && (
                <button
                  type="button"
                  onClick={() => gameController.focusStarterRoad()}
                  className="lc-btn shrink-0 whitespace-nowrap rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--lc-accent)]"
                >
                  定位起点
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="lc-btn shrink-0 rounded-full p-0.5 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
                aria-label="隐藏引导"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {hud.diagnostics.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDiagnostics(!showDiagnostics)}
              className="lc-btn pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[rgba(184,115,32,0.4)] bg-[rgba(255,244,224,0.95)] px-3 py-0.5 text-[13px] font-semibold text-[#854f0f] shadow-sm"
            >
              <AlertTriangle size={13} className="shrink-0" />
              <span className="tabular-nums">发现 {hud.diagnostics.length} 项城市问题</span>
            </button>
          )}
        </div>
      )}

      {/* Travelers & Long-stay Applications Popover */}
      {showTravelers && (
        <div
          role="dialog"
          aria-label="旅人与长居审批"
          className="lc-scroll fixed right-3 top-[74px] z-30 w-[348px] max-h-[calc(100vh-220px)] overflow-y-auto lc-panel rounded-2xl p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-[16px] font-bold">
              <Briefcase size={16} className="text-[var(--lc-accent)]" />
              旅人与长居审批
              {travelers.length > 0 && (
                <span className="text-[13px] font-semibold text-[var(--lc-ink-muted)]">（{travelers.length} 位在城）</span>
              )}
            </h2>
            <button
              type="button"
              onClick={() => setShowTravelers(false)}
              className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]"
              aria-label="关闭旅人审批"
            >
              <X size={16} />
            </button>
          </div>

          {travelers.length === 0 ? (() => {
            const diag = hud.travelerDiagnosis;
            const waitToWindow = !diag.isDaytimeWindow
              ? (hud.hour >= 17 ? 24 - hud.hour + 8 : 8 - hud.hour)
              : 0;
            const hours = Math.max(1, Math.ceil(diag.nextArrivalInHours + waitToWindow));
            return (
              <div className="mt-3 space-y-2 rounded-xl bg-[var(--lc-surface-soft)] px-3 py-3 text-[13px] leading-relaxed">
                <p className="text-[var(--lc-ink-muted)]">
                  旅人只会入住联网开放的青年旅社、精品旅馆或短租民宿，并因开放景点而到访。
                </p>
                {diag.ready ? (
                  <div className="rounded-lg border border-[var(--lc-accent)]/40 bg-[var(--lc-accent-soft)] px-2.5 py-2 text-[var(--lc-accent)]">
                    条件已就绪，{!diag.isDaytimeWindow
                      ? `每日 08:00–17:00 从城外出发，当前为夜间暂不发客，预计约 ${hours} 小时内迎来新旅人`
                      : diag.nextArrivalInHours > 0
                        ? `预计约 ${hours} 小时内迎来新旅人`
                        : '正在等待新旅人从城外出发'}
                  </div>
                ) : (
                  <ul className="space-y-1 rounded-lg border border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/70 px-2.5 py-2 text-[#7d4e12]">
                    {diag.blockers.map((reason) => (
                      <li key={reason}>· {reason}</li>
                    ))}
                  </ul>
                )}
                <div className="text-[12px] text-[var(--lc-ink-muted)]">
                  联网开放床位 {diag.openBeds} · 可到访景点 {diag.visitableAttractions.length > 0 ? diag.visitableAttractions.join('、') : '暂无'}
                </div>
              </div>
            );
          })() : (
            <div className="mt-3 space-y-3">
              <section aria-label="待审批长居申请" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[14px] font-bold">待审批长居申请</h3>
                  {pendingApplications > 0 && (
                    <span className="rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a5210] tabular-nums">
                      {pendingApplications} 份待答复
                    </span>
                  )}
                </div>
                {applications.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--lc-border)] px-3 py-2.5 text-[13px] text-[var(--lc-ink-muted)]">
                    当前没有待审批的长居申请。旅人完成全部心愿并满意后，会在这里提出长居申请。
                  </div>
                ) : (
                  applications.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/70 p-2.5 text-[13px] leading-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[14px] font-bold text-[var(--lc-ink)]">{t.name}</span>
                          <span className="ml-1.5 text-[12px] text-[var(--lc-ink-muted)]">
                            {NATIONALITY_LABELS[t.nationality]} · {t.vocation}
                          </span>
                          <div className="text-[12px] text-[var(--lc-ink-muted)]">
                            {PERSONALITIES[t.personality].label}，喜欢{t.hobbies.join('、')}
                          </div>
                        </div>
                        {t.application?.persistent && (
                          <span className="shrink-0 rounded-full bg-[#e07a32] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            特别想留下来
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[12px] text-[var(--lc-ink)]">
                        满意度 <strong className="tabular-nums">{t.satisfaction}</strong>
                        {' · '}
                        {t.application?.persistent
                          ? '已续住 ' + (t.application?.renewals ?? 0) + ' 晚催答复'
                          : (t.application?.renewals ?? 0) > 0
                            ? '已续住 ' + (t.application?.renewals ?? 0) + ' 晚'
                            : '等待答复'}
                      </div>
                      <div className={`mt-0.5 text-[12px] ${t.housing ? 'text-[var(--lc-ink)]' : 'text-[#8a5210]'}`}>
                        {t.housing ? `可入住：${t.housing}` : '暂无合适空房，可稍后再答复'}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!t.housing}
                          onClick={() => gameController.decideStay(t.id, true)}
                          className="lc-btn rounded-lg bg-[var(--lc-accent)] px-3 py-1 text-[12px] font-bold text-white disabled:opacity-45"
                        >
                          同意
                        </button>
                        <button
                          type="button"
                          onClick={() => gameController.decideStay(t.id, false)}
                          className="lc-btn rounded-lg border border-[var(--lc-border-strong)] bg-[var(--lc-surface-strong)] px-3 py-1 text-[12px] font-semibold text-[var(--lc-ink)]"
                        >
                          婉拒
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            gameController.focusOnBuilding(t.lodgingId, 52);
                            setShowTravelers(false);
                          }}
                          className="lc-btn rounded-lg border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-2.5 py-1 text-[12px] font-semibold text-[var(--lc-accent)]"
                        >
                          定位住处
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>

              <section aria-label="其他在城旅人" className="space-y-1.5 border-t border-[var(--lc-border)] pt-2.5">
                <h3 className="text-[14px] font-bold">其他在城短住旅人（{otherTravelers.length}）</h3>
                {otherTravelers.length === 0 ? (
                  <div className="text-[12px] text-[var(--lc-ink-muted)]">在城旅人都已提交长居申请。</div>
                ) : (
                  otherTravelers.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-2 text-[12px] leading-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[13px] font-semibold text-[var(--lc-ink)]">{t.name}</span>
                          <span className="ml-1 text-[var(--lc-ink-muted)]">
                            {NATIONALITY_LABELS[t.nationality]} · {t.vocation}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            gameController.focusOnBuilding(t.lodgingId, 52);
                            setShowTravelers(false);
                          }}
                          className="lc-btn shrink-0 rounded-lg bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--lc-accent)]"
                        >
                          定位住处
                        </button>
                      </div>
                      <div className="text-[var(--lc-ink-muted)]">
                        {stages[t.stage]} · {t.stage === 'arriving' ? '预订' : '还剩'} {t.stayDaysLeft} 晚 · 满意度 {t.satisfaction} · 预算 ${Math.round(t.budget)}
                      </div>
                      <div className="text-[var(--lc-accent)]">
                        {t.expectations.map((id) =>
                          (t.visited.includes(id) ? '✓' : '·') + BUILDING_DEFS[id].name).join('  ')}
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </>
  );
}
