import { BUILDING_DEFS } from '../content/buildings';
import { ArrowLeft, DoorOpen, Flame, Home, Landmark, Map } from 'lucide-react';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';

export function FirstPersonHud() {
  const viewMode = useGameStore((s) => s.viewMode);
  const hud = useGameStore((s) => s.hud);
  const cath = useGameStore((s) => s.cathedralState);
  const dialogue = useGameStore((s) => s.dialogue);
  const nearCath = useGameStore((s) => s.nearCityCathedral);
  const walkPrompt = useGameStore((s) => s.walkHousePrompt);

  if (viewMode === 'city') return null;

  return (
    <>
      {/* Top-left exit bar */}
      <div className="fixed left-3.5 top-3.5 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={() => gameController.returnToCityMode()}
          className="lc-btn lc-panel flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-[14px] font-semibold"
        >
          <Map size={15} />
          回到俯视建设
        </button>
        {viewMode === 'cathedral_interior' && (
          <button
            type="button"
            onClick={() => gameController.enterFirstPersonCity()}
            className="lc-btn lc-panel flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-[14px] font-semibold"
          >
            <ArrowLeft size={15} />
            返回城市街道
          </button>
        )}
      </div>

      {/* Cathedral top-right candle counter & scenic viewpoints */}
      {viewMode === 'cathedral_interior' && cath && (
        <div className="fixed right-3.5 top-3.5 z-30 flex flex-col items-end gap-2">
          <div className="lc-panel flex items-center gap-2 rounded-2xl px-3.5 py-1.5 text-[14px] font-semibold">
            <Flame size={15} className="text-[var(--lc-amber)]" />
            <span className="tabular-nums">祈愿烛火 {cath.candlesLit} / {cath.candlesTotal}</span>
          </div>
          <div className="lc-panel flex flex-wrap justify-end gap-1 rounded-2xl p-1">
            {[
              { id: 'c04_nave_altar', label: '中殿望祭坛' },
              { id: 'c05_vault_up', label: '仰望穹顶' },
              { id: 'c06_floor_projection', label: '彩窗投影' },
              { id: 'c07_pew_seated', label: '长椅静坐' },
              { id: 'c09_organ_loft', label: '管风琴' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => gameController.jumpCathedralPreset(p.id)}
                className="lc-btn rounded-xl px-2.5 py-1 text-[13px] font-medium hover:bg-[var(--lc-surface-soft)]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sister Serene Dialogue Card */}
      {dialogue && (
        <div className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4">
          <div className="lc-panel w-[540px] max-w-full rounded-2xl p-5">
            <div className="text-[14px] font-bold text-[var(--lc-accent)]">{dialogue.speaker}</div>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--lc-ink)]">{dialogue.text}</p>
            <div className="mt-3 flex flex-col gap-1.5">
              {dialogue.replies.map((rep) => (
                <button
                  key={rep.label}
                  type="button"
                  onClick={() => gameController.advanceDialogue(rep.next)}
                  className="lc-btn rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-3.5 py-2 text-left text-[14px] font-medium hover:border-[var(--lc-accent)] hover:bg-[var(--lc-accent-soft)]"
                >
                  {rep.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-center contextual prompt bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2">
        {viewMode === 'first_person_city' && walkPrompt && (
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            {walkPrompt.inside && (
              <div className="lc-panel-sm flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-medium text-[var(--lc-ink)]">
                <Home size={13} className="text-[var(--lc-accent)]" />
                {walkPrompt.balcony ? '阳台' : walkPrompt.occupantCount === 0
                  ? `${walkPrompt.label}`
                  : walkPrompt.homeCount > 0
                    ? `${walkPrompt.label}，${walkPrompt.homeCount} 人在家`
                    : `${walkPrompt.label}，住户都出门了`}
              </div>
            )}
            {walkPrompt.confirmCoffee ? <div className="lc-panel-sm flex items-center gap-3 rounded-full px-4 py-2">
              <button className="lc-btn font-bold" onClick={() => gameController.confirmCafe(true)}>
                从个人账户付 ${BUILDING_DEFS.shop_cafe.itemPrice} 并入座 (Enter)
              </button>
              <button className="lc-btn" onClick={() => gameController.confirmCafe(false)}>取消 (X)</button>
            </div> : <button
              type="button"
              onClick={() => gameController.toggleWalkHouse()}
              className="lc-btn flex items-center gap-1.5 rounded-full bg-[var(--lc-accent)] px-5 py-2 text-[14px] font-bold text-white shadow-lg"
            >
              <DoorOpen size={16} />
              {walkPrompt.action ? walkPrompt.action + ' (E)' : walkPrompt.inside ? `走出「${walkPrompt.label}」到街道 (E)` : `推门走进「${walkPrompt.label}」(E)`}
            </button>}
          </div>
        )}

        {viewMode === 'first_person_city' && hud?.hasCathedral && (
          <button
            type="button"
            onClick={() => gameController.enterCathedralInterior()}
            className="pointer-events-auto lc-btn flex items-center gap-1.5 rounded-full bg-[var(--lc-accent)] px-5 py-2 text-[14px] font-bold text-white shadow-lg"
          >
            <Landmark size={16} />
            {nearCath ? '步入圣光大教堂（门厅在前方）' : '前往并步入圣光大教堂'}
          </button>
        )}

        {viewMode === 'cathedral_interior' && cath && !dialogue && (cath.seated || cath.nearSister || cath.nearCandle || cath.nearPew) && (
          <button
            type="button"
            onClick={() => gameController.handleCathedralInteract()}
            className="pointer-events-auto lc-btn lc-panel rounded-full px-5 py-1.5 text-[14px] font-bold text-[var(--lc-accent)]"
          >
            {cath.seated
              ? '起身 (E)'
              : cath.nearSister
                ? '拜访守灯人 · 瑟琳 (E)'
                : cath.nearCandle
                  ? '点亮祈愿蜡烛 (E)'
                  : '在长椅静坐片刻 (E)'}
          </button>
        )}

        <div className="lc-panel-sm rounded-full px-4 py-1 text-[13px] text-[var(--lc-ink-muted)]">
          {viewMode === 'cathedral_interior'
            ? '圣光大教堂 · WASD 行走 · 移动鼠标环顾，单击锁定，Alt 释放 · E 交互 · Space 跳跃 · Esc 退出'
            : walkPrompt?.action === '起身'
              ? '移动鼠标环顾，单击锁定，Alt 释放，按 E 起身，Esc 返回建设'
            : walkPrompt
              ? '第一人称漫游 · WASD 行走 · 移动鼠标环顾，单击锁定，Alt 释放 · E 互动 · Space 跳跃 · Esc 返回建设'
              : '第一人称街道漫游 · WASD 行走 · 移动鼠标环顾，单击锁定，Alt 释放 · Space 跳跃 · Esc 返回建设'}
        </div>
      </div>
    </>
  );
}
