import {
  AlertTriangle,
  Award,
  FastForward,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Smile,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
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
  const setShowGuide = useGameStore((s) => s.setShowGuide);
  const setShowMilestones = useGameStore((s) => s.setShowMilestones);
  const setShowDiagnostics = useGameStore((s) => s.setShowDiagnostics);
  const setShowSettings = useGameStore((s) => s.setShowSettings);
  const setShowSaves = useGameStore((s) => s.setShowSaves);

  if (!hud) return null;

  const netPos = hud.estimatedDailyNet >= 0;
  const nextStep = hud.onboarding.find((st) => !st.done);
  const speeds: Array<{ s: SimSpeed; label: string; icon: React.ReactNode }> = [
    { s: 0, label: '暂停', icon: <Pause size={14} /> },
    { s: 1, label: '1×', icon: <Play size={14} /> },
    { s: 2, label: '2×', icon: <FastForward size={14} /> },
    { s: 4, label: '4×', icon: <span className="text-[13px] font-semibold">4×</span> },
  ];

  const metCount = hud.milestone.requirements.filter((r) => r.met).length;
  const totalReq = Math.max(1, hud.milestone.requirements.length);
  const pct = hud.milestone.allCompleted ? 100 : Math.round((metCount / totalReq) * 100);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3.5">
        {/* Left: City Crest + Date/Time + Population + Happiness + Milestone trigger */}
        <div className="pointer-events-auto lc-panel flex items-center gap-4 rounded-2xl px-4 py-2.5">
          <div className="min-w-[116px]">
            <div className="flex items-center gap-2">
              <span className="text-[17px] font-bold tracking-tight text-[var(--lc-ink)]">
                {hud.cityName}
              </span>
            </div>
            <div className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">
              第 {hud.day} 天 · {formatClock(hud.hour)}
            </div>
          </div>

          <div className="h-8 w-px bg-[var(--lc-border)]" />

          <button
            type="button"
            onClick={() => setShowMilestones(!showMilestones)}
            className="lc-btn flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left hover:bg-[var(--lc-surface-soft)]"
            title="查看发展里程碑与解锁建筑"
          >
            <Award size={18} className="text-[var(--lc-amber)] shrink-0" />
            <div>
              <div className="text-[13px] font-semibold text-[var(--lc-ink)] leading-tight">
                {hud.milestone.name}
              </div>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[rgba(108,94,72,0.18)]">
                <div
                  className="h-full rounded-full bg-[var(--lc-accent)]"
                  style={{ width: `${pct}%`, transition: 'width 240ms ease-out' }}
                />
              </div>
            </div>
          </button>

          <div className="h-8 w-px bg-[var(--lc-border)]" />

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5" title={`居住人口 / 容量 ${hud.housingCapacity}`}>
              <Users size={16} className="text-[var(--lc-accent)]" />
              <span className="tabular-nums text-[15px] font-bold">{hud.population}</span>
              <span className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">/{hud.housingCapacity}</span>
            </div>
            <div className="flex items-center gap-1.5" title="居民平均幸福度">
              <Smile size={16} className={hud.avgHappiness >= 60 ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-amber)]'} />
              <span className="tabular-nums text-[15px] font-bold">
                {hud.population > 0 ? `${hud.avgHappiness}%` : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Compact Onboarding Hint & Diagnostics Pill */}
        <div className="pointer-events-auto flex flex-col items-center gap-2">
          {showGuide && nextStep && (
            <div className="lc-panel-sm flex items-center gap-3 rounded-full px-4 py-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--lc-accent)] shrink-0" />
              <div className="flex items-baseline gap-2">
                <span className="text-[13px] font-semibold text-[var(--lc-ink)]">下一步：{nextStep.title}</span>
                <span className="hidden xl:inline text-[13px] text-[var(--lc-ink-muted)]">{nextStep.why}</span>
              </div>
              {nextStep.id === 'road' && (
                <button
                  type="button"
                  onClick={() => gameController.focusStarterRoad()}
                  className="lc-btn rounded-full bg-[var(--lc-accent-soft)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--lc-accent)]"
                >
                  定位道路
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="lc-btn rounded-full p-0.5 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
                aria-label="隐藏引导"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {hud.diagnostics.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDiagnostics(!showDiagnostics)}
              className="lc-btn flex items-center gap-2 rounded-full border border-[rgba(184,115,32,0.4)] bg-[rgba(255,244,224,0.95)] px-3.5 py-1 text-[13px] font-semibold text-[#854f0f] shadow-sm"
            >
              <AlertTriangle size={14} />
              <span className="tabular-nums">发现 {hud.diagnostics.length} 项城市问题</span>
            </button>
          )}
        </div>

        {/* Right: Treasury + Time Control + Undo/Save/Settings */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <div className="lc-panel flex items-center gap-3 rounded-2xl px-3.5 py-2">
            <Wallet size={17} className="text-[var(--lc-amber)]" />
            <div className="text-right leading-tight">
              <div className="tabular-nums text-[16px] font-bold text-[var(--lc-ink)]">
                ${Math.floor(hud.treasury).toLocaleString()}
              </div>
              <div
                className={`tabular-nums text-[13px] font-medium ${
                  netPos ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-danger)]'
                }`}
              >
                {netPos ? '+' : ''}${Math.round(hud.estimatedDailyNet)} / 日
              </div>
            </div>
          </div>

          {/* Segmented speed control */}
          <div className="lc-panel flex items-center gap-0.5 rounded-2xl p-1" role="group" aria-label="模拟速度">
            {speeds.map((sp) => {
              const active = hud.speed === sp.s;
              return (
                <button
                  key={sp.s}
                  type="button"
                  onClick={() => gameController.setSpeed(sp.s)}
                  title={sp.label}
                  className={`lc-btn flex h-8 min-w-[34px] items-center justify-center rounded-xl px-2 text-[13px] font-semibold ${
                    active
                      ? 'bg-[var(--lc-accent)] text-white'
                      : 'text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)] hover:text-[var(--lc-ink)]'
                  }`}
                >
                  {sp.icon}
                </button>
              );
            })}
          </div>

          {/* Utility icon buttons */}
          <div className="lc-panel flex items-center gap-0.5 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => gameController.undo()}
              title="撤销上次建造 (Ctrl+Z)"
              className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)] hover:text-[var(--lc-ink)]"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowSaves(true)}
              title="存档与读档"
              className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)] hover:text-[var(--lc-ink)]"
            >
              <FolderOpen size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              title="设置"
              className="lc-btn flex h-8 w-8 items-center justify-center rounded-xl text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)] hover:text-[var(--lc-ink)]"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Subtle top-right performance telemetry beneath utility bar */}
      {showPerfHud && (
        <div className="pointer-events-none fixed right-3.5 top-[72px] z-10 rounded-xl bg-[rgba(251,247,238,0.82)] px-2.5 py-1 text-[13px] text-[var(--lc-ink-muted)] shadow-sm tabular-nums">
          {perf.backend} · {perf.fps} FPS · {perf.frameMs} ms
        </div>
      )}

      {/* Milestone Popover */}
      {showMilestones && (
        <div className="fixed left-3.5 top-[78px] z-30 w-[320px] lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[var(--lc-ink)]">发展里程碑</h2>
            <button
              type="button"
              onClick={() => setShowMilestones(false)}
              className="lc-btn rounded-lg p-1 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
            >
              <X size={16} />
            </button>
          </div>
          <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">{hud.milestone.subtitle}</p>

          {!hud.milestone.allCompleted ? (
            <div className="mt-3 space-y-2.5">
              {hud.milestone.requirements.map((req) => (
                <div key={req.label} className="flex items-center justify-between border-b border-[var(--lc-border)] pb-2 text-[14px]">
                  <span className={req.met ? 'font-semibold text-[var(--lc-accent)]' : 'text-[var(--lc-ink)]'}>
                    {req.met ? '✓ ' : ''}{req.label}
                  </span>
                  <span className="tabular-nums text-[13px] font-semibold text-[var(--lc-ink-muted)]">
                    {req.currentText}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl bg-[var(--lc-accent-soft)] p-3 text-[13px] font-medium text-[var(--lc-accent)]">
              全部第一阶段里程碑已达成！圣光大教堂现已在「公共」菜单开放建造。
            </div>
          )}

          <div className="mt-3 border-t border-[var(--lc-border)] pt-2.5 text-[13px] text-[var(--lc-ink-muted)]">
            <div className="font-semibold text-[var(--lc-ink)]">城市近期动态</div>
            <div className="lc-scroll mt-1.5 max-h-[140px] space-y-1.5 overflow-y-auto pr-1">
              {hud.recentEvents.slice(0, 6).map((ev) => (
                <div key={ev.id} className="leading-snug">
                  <span className="tabular-nums text-[var(--lc-ink-muted)]">D{ev.day} </span>
                  <span className={ev.severity === 'warn' ? 'text-[#8c5412]' : ev.severity === 'good' ? 'text-[var(--lc-accent)]' : ''}>
                    {ev.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Diagnostics Popover */}
      {showDiagnostics && (
        <div className="fixed left-1/2 top-[102px] z-30 w-[380px] -translate-x-1/2 lc-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[var(--lc-ink)]">城市问题诊断</h2>
            <button
              type="button"
              onClick={() => setShowDiagnostics(false)}
              className="lc-btn rounded-lg p-1 text-[var(--lc-ink-muted)] hover:bg-[var(--lc-surface-soft)]"
            >
              <X size={16} />
            </button>
          </div>
          <div className="lc-scroll mt-3 max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
            {hud.diagnostics.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[14px] font-semibold ${d.severity === 'critical' ? 'text-[var(--lc-danger)]' : 'text-[#8a5210]'}`}>
                    {d.title}
                  </span>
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
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">{d.reason}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--lc-ink)]">建议：{d.suggestion}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
