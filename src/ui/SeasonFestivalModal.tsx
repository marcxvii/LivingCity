import {
  Camera,
  Check,
  Compass,
  Footprints,
  Landmark,
  PartyPopper,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../content/buildings';
import {
  CITY_SPECIALTIES,
  FESTIVAL_DEFS,
  MAJOR_PROJECT_DEFS,
  MAX_ACTIVE_SPECIALTIES,
  SEASON_DAYS,
  SEASON_DEFS,
  SEASONS_ORDER,
  type FestivalKind,
  type SeasonId,
} from '../content/seasonsAndCivic';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';

export function SeasonFestivalModal() {
  const show = useGameStore((s) => s.showSeasonModal);
  const tab = useGameStore((s) => s.seasonModalTab);
  const hud = useGameStore((s) => s.hud);
  const setShow = useGameStore((s) => s.setShowSeasonModal);
  const setTab = useGameStore((s) => s.setSeasonModalTab);
  const setActiveCategory = useGameStore((s) => s.setActiveCategory);
  const setTool = useGameStore((s) => s.setTool);

  if (!show || !hud) return null;

  const { seasonInfo, activeFestival, festivalHistory, activeSpecialties } = hud;
  const currentSeasonDef = SEASON_DEFS[seasonInfo.season];
  const visualSeasonDef = SEASON_DEFS[seasonInfo.visualSeason];
  const isCreative = hud.gameMode === 'creative';
  const unlocked = new Set(hud.milestone.unlockedIds);

  const tabs: Array<{ id: 'seasons' | 'specialties' | 'projects'; label: string; icon: React.ReactNode }> = [
    { id: 'seasons', label: '四季与公共活动', icon: <Sun size={15} /> },
    { id: 'specialties', label: `城市特色 (${activeSpecialties.length}/${MAX_ACTIVE_SPECIALTIES})`, icon: <Compass size={15} /> },
    { id: 'projects', label: '大型项目', icon: <Landmark size={15} /> },
  ];

  const handleLock = (s: SeasonId | null) => {
    gameController.setSeasonLock(s);
  };

  const handleLaunchFestival = (kind: FestivalKind) => {
    gameController.launchFestival(kind);
  };

  const handleSelectProjectBuild = (defId: (typeof MAJOR_PROJECT_DEFS)[number]) => {
    setShow(false);
    setActiveCategory('civic');
    setTool({ kind: 'build', defId, rotation: 0 });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-4">
      <div className="lc-panel flex max-h-[88vh] w-[760px] max-w-full flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--lc-border)] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white font-bold shadow-sm"
              style={{ backgroundColor: visualSeasonDef.accentColor }}
            >
              {visualSeasonDef.shortName}
            </div>
            <div>
              <h2 className="text-[18px] font-bold leading-tight">
                第 {seasonInfo.year} 年 · {currentSeasonDef.name}
                {seasonInfo.seasonLock && (
                  <span className="ml-2 rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[#8a5210]">
                    拍照锁定：{visualSeasonDef.shortName}
                  </span>
                )}
              </h2>
              <div className="text-[13px] text-[var(--lc-ink-muted)] tabular-nums">
                本季第 {seasonInfo.dayOfSeason}/{seasonInfo.daysPerSeason} 天 · 城市历 {SEASON_DAYS * SEASONS_ORDER.length} 天/年 · 居民 {ECONOMY_CONFIG.daysPerResidentYear} 天/岁（加速成长）
              </div>
              <div className="text-[12px] text-[var(--lc-ink-muted)] tabular-nums">
                游客系数 ×{seasonInfo.tourismMultiplier.toFixed(2)} · {currentSeasonDef.tagline}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="lc-btn rounded-lg p-1.5 hover:bg-[var(--lc-surface-soft)]"
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-[var(--lc-border)] bg-[var(--lc-surface-soft)] px-5 py-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`lc-btn flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-semibold ${
                tab === t.id
                  ? 'bg-[var(--lc-accent)] text-white shadow-sm'
                  : 'text-[var(--lc-ink-muted)] hover:bg-white/60'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="lc-scroll flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'seasons' && (
            <>
              {/* Active festival banner */}
              {activeFestival ? (
                <div className="rounded-2xl border border-[rgba(204,132,48,0.45)] bg-[rgba(255,244,222,0.88)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-[16px] font-bold text-[#7d4e12]">
                        <PartyPopper size={18} />
                        正在举办：{activeFestival.name}
                      </div>
                      <div className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">
                        举办场地：<strong>{activeFestival.venueLabel}</strong> · 持续至第 {activeFestival.endsAfterDay} 天
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => gameController.enterFestivalFirstPerson()}
                      className="lc-btn flex items-center gap-1.5 rounded-xl bg-[var(--lc-accent)] px-3.5 py-2 text-[13px] font-bold text-white shadow-sm hover:bg-[var(--lc-accent-hover)]"
                    >
                      <Footprints size={15} />
                      亲身前往现场
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-xl bg-white/80 p-2.5">
                      <div className="text-[12px] text-[var(--lc-ink-muted)]">真实到场居民</div>
                      <div className="text-[18px] font-bold text-[var(--lc-accent)] tabular-nums">
                        {activeFestival.attendeeIds.length} 人
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/80 p-2.5">
                      <div className="text-[12px] text-[var(--lc-ink-muted)]">现场消费收入</div>
                      <div className="text-[18px] font-bold text-[var(--lc-ink)] tabular-nums">
                        ${Math.round(activeFestival.residentSpendCollected)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/80 p-2.5">
                      <div className="text-[12px] text-[var(--lc-ink-muted)]">带动外部游客</div>
                      <div className="text-[18px] font-bold text-[#8a5210] tabular-nums">
                        ${Math.round(activeFestival.tourismCollected)}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[15px] font-bold">
                        本季庆典：{seasonInfo.upcomingFestivalName}
                      </div>
                      <div className="mt-0.5 text-[13px] text-[var(--lc-ink-muted)]">
                        每季第 5～6 天自动在广场/地标举办，也可以立即投入场地经费提前筹办
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLaunchFestival(seasonInfo.upcomingFestivalKind)}
                      className="lc-btn flex items-center gap-1.5 rounded-xl bg-[var(--lc-accent)] px-3.5 py-2 text-[13px] font-bold text-white hover:bg-[var(--lc-accent-hover)]"
                    >
                      <PartyPopper size={14} />
                      立即筹办（{isCreative ? '免费' : '$80'}）
                    </button>
                  </div>
                </div>
              )}

              {/* Photo-mode season lock */}
              <div className="rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-4">
                <div className="flex items-center gap-2 text-[14px] font-bold">
                  <Camera size={15} className="text-[var(--lc-accent)]" />
                  季节外观（支持拍照锁定，不改变城市日历与居民作息）
                </div>
                <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleLock(null)}
                    className={`lc-btn rounded-xl py-1.5 text-[13px] font-semibold ${
                      seasonInfo.seasonLock === null
                        ? 'bg-[var(--lc-accent)] text-white'
                        : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                    }`}
                  >
                    跟随时间
                  </button>
                  {SEASONS_ORDER.map((sid) => {
                    const sd = SEASON_DEFS[sid];
                    const active = seasonInfo.seasonLock === sid;
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => handleLock(sid)}
                        className={`lc-btn rounded-xl py-1.5 text-[13px] font-semibold ${
                          active ? 'text-white shadow-sm' : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)]'
                        }`}
                        style={active ? { backgroundColor: sd.accentColor } : undefined}
                      >
                        {sd.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Seasonal Festivals overview */}
              <div className="grid grid-cols-2 gap-3">
                {SEASONS_ORDER.map((sid) => {
                  const sd = SEASON_DEFS[sid];
                  const fd = FESTIVAL_DEFS[sd.festivalKind];
                  const isCurrent = activeFestival?.kind === fd.id;
                  return (
                    <div
                      key={fd.id}
                      className={`rounded-xl border p-3 ${
                        isCurrent ? 'border-[var(--lc-amber)] bg-[var(--lc-amber-soft)]/50' : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[14px] font-bold" style={{ color: fd.accentColor }}>
                          {fd.name}
                        </span>
                        <span className="text-[12px] text-[var(--lc-ink-muted)]">{sd.name}</span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-[var(--lc-ink-muted)]">
                        {fd.shortDesc}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[12px]">
                        <span className="tabular-nums text-[var(--lc-ink-muted)]">
                          幸福 +{fd.happinessBonus} · 人均消费 ${fd.attendeeSpend}
                        </span>
                        {!activeFestival && (
                          <button
                            type="button"
                            onClick={() => handleLaunchFestival(fd.id)}
                            className="lc-btn rounded-lg bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--lc-accent)]"
                          >
                            举办
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Past festival history */}
              {festivalHistory.length > 0 && (
                <div className="rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-4">
                  <div className="text-[14px] font-bold">历届活动档案</div>
                  <div className="mt-2 space-y-1.5 text-[13px]">
                    {festivalHistory.slice(0, 6).map((h) => (
                      <div key={h.id} className="flex items-center justify-between border-b border-[var(--lc-border)] pb-1">
                        <span>
                          <strong>{h.name}</strong> · D{h.day} · {h.venueLabel}
                        </span>
                        <span className="tabular-nums text-[var(--lc-ink-muted)]">
                          {h.attendeeCount} 人 · 消费 ${Math.round(h.residentSpendCollected)} · 游客 ${Math.round(h.tourismCollected)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'specialties' && (
            <>
              <div className="rounded-xl bg-[var(--lc-surface-soft)] px-3.5 py-2 text-[13px] text-[var(--lc-ink-muted)]">
                同时最多推行 <strong>{MAX_ACTIVE_SPECIALTIES} 项</strong>城市特色。每项均从公共财政支付每日养护费，并真实影响居民成长、商铺客流、游客收入与住宅估值。
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CITY_SPECIALTIES.map((sp) => {
                  const active = activeSpecialties.includes(sp.id);
                  return (
                    <div
                      key={sp.id}
                      className={`flex flex-col justify-between rounded-2xl border p-4 ${
                        active
                          ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)]/55'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[16px] font-bold" style={{ color: sp.accentColor }}>
                            {sp.name}
                          </div>
                          <span className="tabular-nums text-[12px] font-semibold text-[var(--lc-ink-muted)]">
                            ${sp.dailyUpkeep}/日
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] text-[var(--lc-ink-muted)]">{sp.tagline}</p>
                        <ul className="mt-2.5 space-y-1 text-[13px]">
                          {sp.effects.map((ef) => (
                            <li key={ef} className="flex items-center gap-1.5 font-medium text-[var(--lc-ink)]">
                              <Sparkles size={12} className="text-[var(--lc-accent)] shrink-0" />
                              {ef}
                            </li>
                          ))}
                        </ul>
                        <div className="mt-2 text-[12px] text-[#8a5210]">取舍：{sp.tradeoff}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => gameController.toggleSpecialty(sp.id, !active)}
                        className={`lc-btn mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-bold ${
                          active
                            ? 'bg-[var(--lc-accent)] text-white'
                            : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink)] hover:bg-[var(--lc-accent-soft)]'
                        }`}
                      >
                        {active && <Check size={14} />}
                        {active ? '推行中（点击取消）' : '确立此特色'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'projects' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MAJOR_PROJECT_DEFS.map((defId) => {
                const def = BUILDING_DEFS[defId];
                const isLocked = !isCreative && def.unlockMilestone > 0 && !unlocked.has(def.unlockMilestone);
                return (
                  <div key={defId} className="flex flex-col justify-between rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-4 w-4 rounded-md border border-black/15"
                            style={{ background: `linear-gradient(135deg, ${def.swatchColor} 50%, ${def.accentColor} 50%)` }}
                          />
                          <h3 className="text-[16px] font-bold">{def.name}</h3>
                        </div>
                        <span className="tabular-nums text-[13px] font-bold text-[var(--lc-accent)]">
                          {isCreative ? '免费' : `$${def.cost}`}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">
                        {def.shortDesc}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[12px] tabular-nums">
                        <span className="rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5">
                          占地 {def.width}×{def.depth}
                        </span>
                        <span className="rounded-full bg-[var(--lc-accent-soft)] px-2 py-0.5 text-[var(--lc-accent)]">
                          游客 ${def.touristRevenuePerDay}/日
                        </span>
                        {def.educationBonus > 0 && (
                          <span className="rounded-full bg-[#e6eef8] px-2 py-0.5 text-[#305e8a]">
                            教育 +{def.educationBonus}
                          </span>
                        )}
                        {def.jobCapacity > 0 && (
                          <span className="rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[#8a5210]">
                            {def.jobCapacity} 岗位
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleSelectProjectBuild(defId)}
                      className={`lc-btn mt-3 w-full rounded-xl py-2 text-[13px] font-bold ${
                        isLocked
                          ? 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)] cursor-not-allowed'
                          : 'bg-[var(--lc-accent)] text-white hover:bg-[var(--lc-accent-hover)]'
                      }`}
                    >
                      {isLocked ? `里程碑 #${def.unlockMilestone} 解锁` : '前往选址建造'}
                    </button>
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
