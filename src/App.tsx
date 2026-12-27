import { useEffect, useRef } from 'react';
import { gameController } from './game/GameController';
import { useGameStore } from './game/useGameStore';
import { BuildToolbar } from './ui/BuildToolbar';
import { InspectorDrawer } from './ui/InspectorDrawer';
import { SavesModal, SettingsModal } from './ui/Modals';
import { TopHud } from './ui/TopHud';

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const started = useGameStore((s) => s.started);
  const loading = useGameStore((s) => s.loading);
  const loadLabel = useGameStore((s) => s.loadLabel);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const hasAutoSave = useGameStore((s) => s.hasAutoSave);
  const toasts = useGameStore((s) => s.toasts);

  useEffect(() => {
    if (!containerRef.current) return;
    gameController.mount(containerRef.current);
    return () => gameController.dispose();
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Live 3D WebGPU Canvas Host */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* Minimal translucent loading bar */}
      {loading && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#cbe4f5]/90 backdrop-blur-sm">
          <h1 className="text-[44px] font-bold tracking-tight text-[var(--lc-ink)]">万象之城</h1>
          <div className="mt-1 text-[16px] font-medium tracking-wide text-[var(--lc-ink-muted)]">
            Living City
          </div>
          <div className="mt-6 h-2 w-64 overflow-hidden rounded-full bg-black/10">
            <div
              className="h-full rounded-full bg-[var(--lc-accent)]"
              style={{ width: `${loadProgress}%`, transition: 'width 200ms ease-out' }}
            />
          </div>
          <div className="mt-2.5 text-[14px] text-[var(--lc-ink-muted)]">{loadLabel}</div>
        </div>
      )}

      {/* Title Overlay floating cleanly over sunlit rotating river valley */}
      {!loading && !started && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between py-16">
          <div className="flex flex-col items-center text-center drop-shadow-[0_2px_18px_rgba(255,252,245,0.85)]">
            <h1 className="text-[clamp(3.2rem,6.5vw,5.2rem)] font-bold leading-none tracking-[-0.02em] text-[#26231e]">
              万象之城
            </h1>
            <div className="mt-2 text-[18px] font-semibold tracking-[0.14em] text-[#454138]">
              LIVING CITY
            </div>
            <p className="mt-4 max-w-[600px] rounded-full bg-[rgba(251,247,238,0.86)] px-6 py-2 text-[15px] leading-relaxed text-[#332f28] shadow-sm backdrop-blur-sm">
              在晴岚河谷铺开第一座社区，见证每位拥有独立人生的居民安家、工作与相逢
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => gameController.startNewGame('晴岚湾')}
              className="lc-btn rounded-2xl bg-[var(--lc-accent)] px-8 py-3.5 text-[16px] font-bold text-white shadow-lg hover:bg-[var(--lc-accent-hover)]"
            >
              开始建城
            </button>
            {hasAutoSave && (
              <button
                type="button"
                onClick={() => gameController.continueAutoSave()}
                className="lc-btn lc-panel rounded-2xl px-6 py-3.5 text-[16px] font-bold text-[var(--lc-ink)]"
              >
                继续存档
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {!loading && started && (
        <>
          <TopHud />
          <InspectorDrawer />
          <BuildToolbar />
          <SettingsModal />
          <SavesModal />
        </>
      )}

      {/* Toast Feed */}
      <div className="pointer-events-none fixed bottom-[104px] left-3.5 z-30 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`lc-panel-sm rounded-xl px-3.5 py-2 text-[13px] font-semibold ${
              t.tone === 'good'
                ? 'border-[var(--lc-accent)] text-[var(--lc-accent)]'
                : t.tone === 'warn'
                  ? 'border-[var(--lc-amber)] text-[#854f0f]'
                  : t.tone === 'error'
                    ? 'border-[var(--lc-danger)] text-[var(--lc-danger)]'
                    : 'text-[var(--lc-ink)]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
