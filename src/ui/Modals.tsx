import { useEffect, useState } from 'react';
import { Save, Trash2, X } from 'lucide-react';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { SaveSlotRecord } from '../persistence/saveStore';
import type { LightingMode } from '../renderer/CityRenderer';
import { SEASON_DEFS, SEASONS_ORDER } from '../content/seasonsAndCivic';

export function SettingsModal() {
  const show = useGameStore((s) => s.showSettings);
  const setShow = useGameStore((s) => s.setShowSettings);
  const audioEnabled = useGameStore((s) => s.audioEnabled);
  const audioVolume = useGameStore((s) => s.audioVolume);
  const weather = useGameStore(s => s.weather);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const showPerfHud = useGameStore((s) => s.showPerfHud);
  const showGuide = useGameStore((s) => s.showGuide);
  const perf = useGameStore((s) => s.perf);
  const hud = useGameStore((s) => s.hud);
  const setAudioEnabled = useGameStore((s) => s.setAudioEnabled);
  const setAudioVolume = useGameStore((s) => s.setAudioVolume);
  const setLightingMode = useGameStore((s) => s.setLightingMode);
  const setShowPerfHud = useGameStore((s) => s.setShowPerfHud);
  const setShowGuide = useGameStore((s) => s.setShowGuide);
  const [cityInput, setCityInput] = useState(hud?.cityName ?? '晴岚湾');

  useEffect(() => {
    if (show && hud) setCityInput(hud.cityName);
  }, [show, hud]);

  if (!show) return null;
  const lightModes: Array<{ id: LightingMode; label: string }> = [
    { id: 'auto', label: '自然昼夜' },
    { id: 'day', label: '正午晴空' },
    { id: 'dusk', label: '暖金黄昏' },
    { id: 'night', label: '静谧夜景' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/25 backdrop-blur-[2px]">
      <div className="lc-panel lc-scroll max-h-[88vh] w-[460px] overflow-y-auto rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold">游戏设置与鸣谢</h2>
          <button type="button" onClick={() => setShow(false)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-[14px]">
          <label className="block">
            <span className="text-[var(--lc-ink-muted)]">城市名称</span>
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                maxLength={20}
                className="flex-1 rounded-xl border border-[var(--lc-border)] bg-white/80 px-3 py-1.5 text-[14px] outline-none focus:border-[var(--lc-accent)]"
              />
              <button type="button" onClick={() => gameController.setCityName(cityInput)} className="lc-btn rounded-xl bg-[var(--lc-accent)] px-3 py-1.5 font-semibold text-white">
                改名
              </button>
            </div>
          </label>

          <div>
            <div className="mb-1 text-[var(--lc-ink-muted)]">当前游玩规则</div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              <button
                type="button"
                onClick={() => gameController.setGameMode('life_economy')}
                className={`lc-btn rounded-lg py-1.5 text-[13px] font-semibold ${
                  (hud?.gameMode ?? 'life_economy') === 'life_economy'
                    ? 'bg-[var(--lc-accent)] text-white'
                    : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                生活经营（预算与解锁）
              </button>
              <button
                type="button"
                onClick={() => gameController.setGameMode('creative')}
                className={`lc-btn rounded-lg py-1.5 text-[13px] font-semibold ${
                  hud?.gameMode === 'creative'
                    ? 'bg-[#b57a1c] text-white'
                    : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                自由创造（免预算全解锁）
              </button>
            </div>
            <div className="mt-1 text-[12px] text-[var(--lc-ink-muted)]">
              两种规则下居民工作、消费与房产交易均真实运行；自由创造免建的建筑拆除无退款。
            </div>
          </div>

          <div>
            <div className="mb-1 text-[var(--lc-ink-muted)]">天气</div>
            <div className="mb-3 grid grid-cols-4 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              {([['auto','随时间变化'], ['clear','晴天'], ['mist','薄雾'], ['rain','阵雨']] as const).map(([id, label]) =>
                <button key={id} aria-pressed={weather === id} onClick={() => useGameStore.setState({ weather: id })}
                  className="lc-btn rounded-lg py-1 text-[13px] font-semibold aria-pressed:bg-[var(--lc-accent)] aria-pressed:text-white">
                  {label}
                </button>)}
            </div>
            <div className="mb-1 text-[var(--lc-ink-muted)]">光照氛围</div>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              {lightModes.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => setLightingMode(lm.id)}
                  className={`lc-btn rounded-lg py-1 text-[13px] font-semibold ${
                    lightingMode === lm.id ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                  }`}
                >
                  {lm.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[var(--lc-ink-muted)]">季节外观（拍照锁定）</div>
            <div className="grid grid-cols-5 gap-1 rounded-xl bg-[var(--lc-surface-soft)] p-1">
              <button
                type="button"
                onClick={() => gameController.setSeasonLock(null)}
                className={`lc-btn rounded-lg py-1 text-[12px] font-semibold ${
                  (hud?.seasonInfo.seasonLock ?? null) === null ? 'bg-[var(--lc-accent)] text-white' : 'text-[var(--lc-ink-muted)]'
                }`}
              >
                跟随时间
              </button>
              {SEASONS_ORDER.map((sid) => {
                const sd = SEASON_DEFS[sid];
                const active = hud?.seasonInfo.seasonLock === sid;
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => gameController.setSeasonLock(sid)}
                    className={`lc-btn rounded-lg py-1 text-[12px] font-semibold ${
                      active ? 'text-white' : 'text-[var(--lc-ink-muted)]'
                    }`}
                    style={active ? { backgroundColor: sd.accentColor } : undefined}
                  >
                    {sd.shortName}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span>音效开关</span>
            <button
              type="button"
              onClick={() => setAudioEnabled(!audioEnabled)}
              className={`lc-btn rounded-full px-3.5 py-1 text-[13px] font-semibold ${
                audioEnabled ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
              }`}
            >
              {audioEnabled ? '已开启' : '已静音'}
            </button>
          </div>

          <label className="block">
            <div className="flex justify-between">
              <span>音效音量</span>
              <span className="tabular-nums text-[var(--lc-ink-muted)]">{Math.round(audioVolume * 100)}%</span>
            </div>
            <input type="range" min={0} max={1} step={0.05} value={audioVolume} onChange={(e) => setAudioVolume(Number(e.target.value))} className="mt-1 w-full accent-[var(--lc-accent)]" />
          </label>

          <div className="flex items-center justify-between">
            <span>显示新手引导条</span>
            <button type="button" onClick={() => setShowGuide(!showGuide)} className={`lc-btn rounded-full px-3.5 py-1 text-[13px] font-semibold ${showGuide ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'}`}>
              {showGuide ? '显示' : '隐藏'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span>显示性能与后端信息</span>
            <button type="button" onClick={() => setShowPerfHud(!showPerfHud)} className={`lc-btn rounded-full px-3.5 py-1 text-[13px] font-semibold ${showPerfHud ? 'bg-[var(--lc-accent)] text-white' : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'}`}>
              {showPerfHud ? '显示' : '隐藏'}
            </button>
          </div>

          <div className="rounded-xl bg-[var(--lc-surface-soft)] p-3 text-[13px] text-[var(--lc-ink-muted)] space-y-1">
            <div className="font-semibold text-[var(--lc-ink)]">操作快捷键</div>
            <div><strong>鼠标移到画面边缘</strong> / 中键拖动 / <strong>WASD</strong> 平移（Shift 加速）</div>
            <div>左键拖动（铺路时用右键） / Q E 旋转视角 · 滚轮缩放 · 1–6 切分类 · R 旋转 · B 拆除 · Ctrl+Z 撤销</div>
            <div>第一人称漫游与圣光大教堂：WASD 行走 · 移动鼠标转向，单击锁定，Alt 释放 · Space 跳跃 · E 静坐/点烛/对话</div>
            <div className="pt-1 tabular-nums">渲染器：{perf.rendererLabel}</div>
          </div>

          <div className="rounded-xl border border-[var(--lc-border)] p-3 text-[13px] leading-relaxed text-[var(--lc-ink-muted)]">
            <div className="font-semibold text-[var(--lc-ink)]">资产许可与鸣谢</div>
            <div>城市建筑/景观：Blender 5.3.1 原创制作</div>
            <div>圣光大教堂贴图与道具：Poly Haven（CC0 1.0）</div>
            <div>教堂树木与人物：Quaternius（CC0 1.0）· Microsoft Rocketbox（MIT）</div>
            <div>古典音频：J.S. Bach BWV 639（Yeonju Sarah Kim, CC0）；圣咏 <em>Ave Maria</em>（Schola Gregoriana, <strong>CC BY-SA 3.0</strong>）；教堂钟声与夜风（CC0 / Public Domain）</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SavesModal() {
  const show = useGameStore((s) => s.showSaves);
  const setShow = useGameStore((s) => s.setShowSaves);
  const [slots, setSlots] = useState<Array<Omit<SaveSlotRecord, 'simState'>>>([]);

  const refresh = async () => { setSlots(await gameController.listSaves()); };
  useEffect(() => { if (show) refresh(); }, [show]);
  if (!show) return null;

  const fixedSlots = [
    { id: 'slot_auto', label: '自动存档' },
    { id: 'slot_1', label: '存档位 1' },
    { id: 'slot_2', label: '存档位 2' },
    { id: 'slot_3', label: '存档位 3' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/25 backdrop-blur-[2px]">
      <div className="lc-panel w-[460px] rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold">存档与读档（IndexedDB 本地保存）</h2>
          <button type="button" onClick={() => setShow(false)} className="lc-btn rounded-lg p-1 hover:bg-[var(--lc-surface-soft)]">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {fixedSlots.map((fs) => {
            const meta = slots.find((x) => x.slotId === fs.id);
            return (
              <div key={fs.id} className="flex items-center justify-between rounded-xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3">
                <div>
                  <div className="text-[14px] font-bold">{fs.label}</div>
                  <div className="tabular-nums text-[13px] text-[var(--lc-ink-muted)]">
                    {meta ? `${meta.cityName} · 第 ${meta.day} 天 · ${meta.population} 人 · $${meta.treasury}` : '空存档位'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => { gameController.saveSlot(fs.id); window.setTimeout(refresh, 250); }}
                    className="lc-btn flex items-center gap-1 rounded-lg bg-[var(--lc-accent)] px-2.5 py-1 text-[13px] font-semibold text-white"
                  >
                    <Save size={13} />保存
                  </button>
                  {meta && (
                    <>
                      <button type="button" onClick={() => gameController.loadSlot(fs.id)} className="lc-btn rounded-lg bg-[var(--lc-accent-soft)] px-2.5 py-1 text-[13px] font-semibold text-[var(--lc-accent)]">读取</button>
                      <button type="button" onClick={async () => { await gameController.deleteSave(fs.id); refresh(); }} className="lc-btn rounded-lg p-1.5 text-[var(--lc-danger)] hover:bg-[var(--lc-danger-soft)]" title="删除存档">
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
