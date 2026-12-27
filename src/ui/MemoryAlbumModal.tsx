import { useMemo, useState } from 'react';
import { ECONOMY_CONFIG } from '../content/buildings';
import { SEASON_DAYS, SEASONS_ORDER } from '../content/seasonsAndCivic';
import {
  ArrowLeftRight,
  BookHeart,
  DoorOpen,
  History,
  Home,
  Landmark,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Users,
  X,
} from 'lucide-react';
import { LIFE_STAGE_LABELS, PERSONALITIES } from '../content/residents';
import { gameController } from '../game/GameController';
import { useGameStore } from '../game/useGameStore';
import type { BlueprintTwinComparisonSide, CityChronicleCategory, FamilySummary } from '../simulation/types';

const CHRONICLE_FILTERS: Array<{ id: CityChronicleCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'family', label: '家族婚育' },
  { id: 'home', label: '住宅与家具' },
  { id: 'shop', label: '商业创业' },
  { id: 'city', label: '城市与保护' },
];

const CHRONICLE_BADGE: Record<CityChronicleCategory, { label: string; cls: string }> = {
  family: { label: '家族', cls: 'bg-[#f8e6dc] text-[#9b4428]' },
  home: { label: '住宅', cls: 'bg-[var(--lc-accent-soft)] text-[var(--lc-accent)]' },
  shop: { label: '商业', cls: 'bg-[var(--lc-amber-soft)] text-[#854f0f]' },
  city: { label: '保护', cls: 'bg-[#e1e9ef] text-[#35536b]' },
};

function FamilyTreeCard({ fam }: { fam: FamilySummary }) {
  const groupedByGen = useMemo(() => {
    const map = new Map<number, FamilySummary['members']>();
    for (const m of fam.members) {
      const list = map.get(m.generation) ?? [];
      list.push(m);
      map.set(m.generation, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [fam.members]);

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-colors ${
        fam.pinned
          ? 'border-[var(--lc-amber)] bg-[#fdf8ed]'
          : 'border-[var(--lc-border)] bg-[var(--lc-surface-strong)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[16px] font-bold text-[var(--lc-ink)]">{fam.familyName}</span>
            <span className="rounded-full bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--lc-ink-muted)]">
              #{fam.familyId} · {fam.generations}代 · {fam.memberCount}人
            </span>
            {fam.isPreservedHome && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#8a5210]">
                <ShieldCheck size={11} />历史保留宅
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[var(--lc-ink-muted)]">
            {fam.homeBuildingId !== null ? (
              <button
                type="button"
                onClick={() => {
                  gameController.selectBuilding(fam.homeBuildingId);
                  useGameStore.getState().setShowMemoryAlbum(false);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[var(--lc-accent)] hover:underline"
              >
                <Home size={12} />
                {fam.homeLabel}
                {fam.sourceBlueprintName ? `（${fam.sourceBlueprintName}）` : ''}
              </button>
            ) : (
              <span>{fam.homeLabel}</span>
            )}
            <span className="tabular-nums">家庭积蓄 ${fam.totalWealth}</span>
            <span className="tabular-nums">幸福 {fam.avgHappiness}%</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => gameController.togglePinFamily(fam.familyId)}
          title={fam.pinned ? '取消收藏家族' : '收藏家族到顶部'}
          className={`lc-btn flex h-8 w-8 items-center justify-center rounded-xl border ${
            fam.pinned
              ? 'border-[var(--lc-amber)] bg-[var(--lc-amber-soft)] text-[#9c6211]'
              : 'border-[var(--lc-border)] bg-white text-[var(--lc-ink-muted)] hover:border-[var(--lc-amber)]'
          }`}
        >
          <Star size={14} fill={fam.pinned ? 'currentColor' : 'none'} />
        </button>
      </div>

      {/* Multi-generation family tree */}
      <div className="mt-3 space-y-2 rounded-xl bg-[rgba(108,94,72,0.06)] p-2.5">
        {groupedByGen.map(([gen, members]) => (
          <div key={gen} className="flex flex-wrap items-center gap-1.5">
            <span className="w-10 shrink-0 text-[11px] font-bold text-[var(--lc-ink-muted)]">第{gen}代</span>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    gameController.selectResident(m.id, false);
                    useGameStore.getState().setShowMemoryAlbum(false);
                  }}
                  className={`lc-btn flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[12px] hover:border-[var(--lc-accent)] ${
                    m.pinned
                      ? 'border-[var(--lc-amber)] bg-[#fff8e7]'
                      : 'border-[var(--lc-border)] bg-white'
                  }`}
                >
                  <span className="font-bold text-[var(--lc-ink)]">{m.name}</span>
                  <span className="text-[11px] text-[var(--lc-ink-muted)]">
                    {m.age}岁·{LIFE_STAGE_LABELS[m.lifeStage]}·{PERSONALITIES[m.personality].label}
                  </span>
                  {m.spouseId !== null && <span className="text-[10px] text-[#c0564b]">♥</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Wish, shops & furniture traces */}
      <div className="mt-2.5 space-y-1.5 text-[12px]">
        {fam.wish && (
          <div className="flex items-start gap-1.5 rounded-lg bg-[var(--lc-accent-soft)] px-2.5 py-1.5 text-[var(--lc-ink)]">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-[var(--lc-accent)]" />
            <div>
              <span className="font-bold">愿望：{fam.wish.title}</span>
              <span className="ml-1.5 text-[var(--lc-ink-muted)]">{fam.wish.detail}</span>
            </div>
          </div>
        )}
        {(fam.ownedShops.length > 0 || fam.foundedShops.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[var(--lc-ink-muted)]">
            <Store size={12} className="text-[#9c6211]" />
            <span>家族店铺：</span>
            {Array.from(new Map([...fam.ownedShops, ...fam.foundedShops].map((s) => [s.id, s])).values()).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  gameController.selectBuilding(s.id);
                  useGameStore.getState().setShowMemoryAlbum(false);
                }}
                className="rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[#854f0f] hover:underline"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        {fam.residentDecorItems.length > 0 && (
          <div className="text-[var(--lc-ink-muted)]">
            亲手添置家具：
            <span className="ml-1 font-semibold text-[var(--lc-ink)]">
              {fam.residentDecorItems.map((it) => `${it.name}(${it.addedBy}·D${it.day})`).join('、')}
            </span>
          </div>
        )}
      </div>

      {fam.recentMemories.length > 0 && (
        <div className="mt-2.5 border-t border-[var(--lc-border)] pt-2 text-[11px] text-[var(--lc-ink-muted)] space-y-1">
          {fam.recentMemories.slice(0, 3).map((ev) => (
            <div key={ev.id} className="flex gap-1.5">
              <span className="tabular-nums shrink-0 font-semibold">D{ev.day}</span>
              <span>{ev.summary}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TwinSideCard({ side, onClose }: { side: BlueprintTwinComparisonSide | null; onClose: () => void }) {
  if (!side) {
    return (
      <div className="flex h-full min-h-[260px] items-center justify-center rounded-2xl border border-dashed border-[var(--lc-border)] p-6 text-center text-[13px] text-[var(--lc-ink-muted)]">
        请在上方选择一栋住宅进行回访对比
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[15px] font-bold">{side.label}</h3>
            {side.isPreserved && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--lc-amber-soft)] px-2 py-0.5 text-[10px] font-bold text-[#8a5210]">
                <ShieldCheck size={10} />保留老宅
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">
            建于 D{side.builtDay} · 坐标 ({side.gx}, {side.gz}) · {side.bedCapacity} 床 / 舒适 {side.comfortScore}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              gameController.selectBuilding(side.buildingId);
              onClose();
            }}
            title="定位此宅"
            className="lc-btn rounded-lg border border-[var(--lc-border)] bg-white p-1.5 text-[var(--lc-accent)] hover:border-[var(--lc-accent)]"
          >
            <MapPin size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              gameController.enterFirstPersonAtHouse(side.buildingId, 'street');
            }}
            title="走进这户人家"
            className="lc-btn rounded-lg border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] p-1.5 text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
          >
            <DoorOpen size={13} />
          </button>
        </div>
      </div>

      {/* Occupants */}
      <div className="rounded-xl bg-[rgba(108,94,72,0.06)] p-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-bold">当前住户：{side.familyName}</span>
          <span className="text-[11px] text-[var(--lc-ink-muted)]">
            {side.allowResidentDecor ? '允许住户自添家具' : side.decorLocked ? '已锁定手工装修' : '私人保护中'}
          </span>
        </div>
        {side.occupants.length === 0 ? (
          <div className="mt-1 text-[12px] text-[var(--lc-ink-muted)]">目前空置，尚无住户入住</div>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {side.occupants.map((o) => (
              <span key={o.id} className="rounded-lg border border-[var(--lc-border)] bg-white px-2 py-0.5 text-[11px]">
                <b>{o.name}</b> · {o.age}岁 {PERSONALITIES[o.personality].label} · ${o.wealth}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Household Wish */}
      {side.wish && (
        <div className="rounded-xl bg-[var(--lc-accent-soft)] px-2.5 py-2 text-[12px]">
          <div className="font-bold text-[var(--lc-accent)]">当前愿望：{side.wish.title}</div>
          <div className="mt-0.5 text-[var(--lc-ink-muted)]">{side.wish.detail}</div>
        </div>
      )}

      {/* Furniture divergence */}
      <div className="rounded-xl border border-[var(--lc-border)] bg-white p-2.5 text-[12px]">
        <div className="flex justify-between font-bold">
          <span>家具与生活痕迹</span>
          <span className="tabular-nums text-[var(--lc-ink-muted)]">
            原装 {side.originalFurnitureCount} 件 / 住户添置 {side.residentAddedFurniture.length} 件
          </span>
        </div>
        {side.residentAddedFurniture.length === 0 ? (
          <div className="mt-1 text-[var(--lc-ink-muted)]">住户暂未自行添置家具，仍保持最初布置</div>
        ) : (
          <div className="mt-1.5 space-y-1">
            {side.residentAddedFurniture.map((f) => (
              <div key={f.id} className="flex items-center justify-between rounded-lg bg-[#fdf6e7] px-2 py-1 text-[11px]">
                <span className="font-semibold text-[#854f0f]">★ {f.name}</span>
                <span className="text-[var(--lc-ink-muted)]">{f.addedBy} · D{f.day} 购入</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Former Families */}
      {side.formerFamilies.length > 0 && (
        <div className="text-[11px] text-[var(--lc-ink-muted)]">
          曾居家族：{side.formerFamilies.map((f) => `${f.familyName}(D${f.fromDay}-D${f.toDay})`).join('、')}
        </div>
      )}

      {/* House History */}
      <div className="border-t border-[var(--lc-border)] pt-2">
        <div className="text-[12px] font-bold mb-1">老宅记忆时间轴</div>
        {side.history.length === 0 ? (
          <div className="text-[11px] text-[var(--lc-ink-muted)]">暂无记录</div>
        ) : (
          <div className="space-y-1 max-h-[150px] overflow-y-auto lc-scroll pr-1 text-[11px]">
            {side.history.map((ev) => (
              <div key={ev.id} className="border-l-2 border-[var(--lc-accent)] pl-2 leading-snug">
                <span className="tabular-nums font-semibold text-[var(--lc-ink-muted)]">D{ev.day} </span>
                <span>{ev.summary}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MemoryAlbumModal() {
  const show = useGameStore((s) => s.showMemoryAlbum);
  const tab = useGameStore((s) => s.memoryAlbumTab);
  const setTab = useGameStore((s) => s.setMemoryAlbumTab);
  const setShow = useGameStore((s) => s.setShowMemoryAlbum);
  const twinIds = useGameStore((s) => s.memoryTwinIds);
  const setTwinIds = useGameStore((s) => s.setMemoryTwinIds);
  const hud = useGameStore((s) => s.hud);

  const [onlyPinned, setOnlyPinned] = useState(false);
  const [chronicleFilter, setChronicleFilter] = useState<CityChronicleCategory | 'all'>('all');

  if (!show || !hud) return null;

  const families = onlyPinned ? hud.familySummaries.filter((f) => f.pinned) : hud.familySummaries;
  const houses = hud.twinHouseSummaries ?? [];
  const defaultA = twinIds[0] ?? hud.blueprintTwinPairs[0]?.buildingIds[0] ?? houses[0]?.buildingId ?? null;
  const defaultB = twinIds[1] ?? hud.blueprintTwinPairs[0]?.buildingIds[1] ?? houses[1]?.buildingId ?? null;
  const sideA = defaultA !== null ? houses.find((h) => h.buildingId === defaultA) ?? null : null;
  const sideB = defaultB !== null ? houses.find((h) => h.buildingId === defaultB) ?? null : null;

  const chronicle = chronicleFilter === 'all'
    ? hud.cityChronicle
    : hud.cityChronicle.filter((c) => c.category === chronicleFilter);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="lc-panel flex max-h-[86vh] w-full max-w-[980px] flex-col rounded-3xl p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--lc-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--lc-amber-soft)] text-[#8a5210]">
              <BookHeart size={20} />
            </div>
            <div>
              <h2 className="text-[20px] font-bold leading-tight text-[var(--lc-ink)]">家庭选择与城市记忆</h2>
              <p className="text-[13px] text-[var(--lc-ink-muted)]">
                回访几代人的家谱、同图双宅留下的不同家具痕迹与老城编年史（城市历 {SEASON_DAYS * SEASONS_ORDER.length} 天/年 · 居民 {ECONOMY_CONFIG.daysPerResidentYear} 天/岁）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="lc-btn rounded-xl p-1.5 hover:bg-[var(--lc-surface-soft)]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {([
              ['families', `家族与家谱 (${hud.familySummaries.length})`, Users],
              ['twins', `同图双宅回访 (${hud.blueprintTwinPairs.length})`, ArrowLeftRight],
              ['chronicle', `城市编年史 (${hud.cityChronicle.length})`, History],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`lc-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-bold ${
                  tab === id
                    ? 'bg-[var(--lc-accent)] text-white'
                    : 'border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] text-[var(--lc-ink-muted)] hover:border-[var(--lc-accent)]'
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>

          {tab === 'families' && (
            <button
              type="button"
              onClick={() => setOnlyPinned(!onlyPinned)}
              className={`lc-btn flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold ${
                onlyPinned
                  ? 'bg-[var(--lc-amber-soft)] text-[#8a5210]'
                  : 'border border-[var(--lc-border)] bg-white text-[var(--lc-ink-muted)]'
              }`}
            >
              <Star size={12} fill={onlyPinned ? 'currentColor' : 'none'} />
              {onlyPinned ? '仅看已收藏' : '全部家族'}
            </button>
          )}
          {tab === 'chronicle' && (
            <div className="flex flex-wrap gap-1">
              {CHRONICLE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setChronicleFilter(f.id)}
                  className={`lc-btn rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                    chronicleFilter === f.id
                      ? 'bg-[var(--lc-accent)] text-white'
                      : 'bg-[var(--lc-surface-soft)] text-[var(--lc-ink-muted)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="lc-scroll mt-3 flex-1 overflow-y-auto pr-1">
          {tab === 'families' && (
            families.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--lc-border)] p-10 text-center text-[14px] text-[var(--lc-ink-muted)]">
                {onlyPinned ? '还没有收藏任何家族，点击家族卡片右上角星标即可收藏。' : '城里还没有入住家庭，先盖一栋住宅吧！'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {families.map((fam) => (
                  <FamilyTreeCard key={fam.familyId} fam={fam} />
                ))}
              </div>
            )
          )}

          {tab === 'twins' && (
            <div className="space-y-3">
              {hud.blueprintTwinPairs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-semibold text-[var(--lc-ink-muted)]">发现同图双宅：</span>
                  {hud.blueprintTwinPairs.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setTwinIds([p.buildingIds[0] ?? null, p.buildingIds[1] ?? null])}
                      className="lc-btn rounded-full border border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] px-3 py-1 text-[12px] font-bold text-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white"
                    >
                      {p.blueprintName}（#{p.buildingIds.join(' vs #')}）
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <select
                    value={defaultA ?? ''}
                    onChange={(e) => setTwinIds([e.target.value ? Number(e.target.value) : null, defaultB])}
                    className="w-full rounded-xl border border-[var(--lc-border)] bg-white px-3 py-2 text-[13px] font-semibold outline-none"
                  >
                    <option value="">选择第一栋住宅</option>
                    {houses.map((h) => (
                      <option key={h.buildingId} value={h.buildingId}>
                        {h.label} · {h.familyName}
                      </option>
                    ))}
                  </select>
                  <TwinSideCard side={sideA} onClose={() => setShow(false)} />
                </div>

                <div className="space-y-2">
                  <select
                    value={defaultB ?? ''}
                    onChange={(e) => setTwinIds([defaultA, e.target.value ? Number(e.target.value) : null])}
                    className="w-full rounded-xl border border-[var(--lc-border)] bg-white px-3 py-2 text-[13px] font-semibold outline-none"
                  >
                    <option value="">选择第二栋住宅</option>
                    {houses.map((h) => (
                      <option key={h.buildingId} value={h.buildingId}>
                        {h.label} · {h.familyName}
                      </option>
                    ))}
                  </select>
                  <TwinSideCard side={sideB} onClose={() => setShow(false)} />
                </div>
              </div>
            </div>
          )}

          {tab === 'chronicle' && (
            chronicle.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--lc-border)] p-10 text-center text-[14px] text-[var(--lc-ink-muted)]">
                城市编年史尚在空白期。随着居民婚育、子女独立、添置家具、开店继承与老建筑保护，重要时刻会自动记录在这里。
              </div>
            ) : (
              <div className="space-y-2">
                {chronicle.map((c) => {
                  const badge = CHRONICLE_BADGE[c.category];
                  return (
                    <div
                      key={c.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--lc-border)] bg-[var(--lc-surface-strong)] px-3.5 py-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 tabular-nums rounded-lg bg-[var(--lc-surface-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--lc-ink-muted)]">
                          D{c.day}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                            <span className="text-[14px] font-bold text-[var(--lc-ink)]">{c.title}</span>
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--lc-ink-muted)]">{c.detail}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {c.buildingId !== undefined && (
                          <button
                            type="button"
                            onClick={() => {
                              gameController.selectBuilding(c.buildingId!);
                              setShow(false);
                            }}
                            className="lc-btn rounded-lg border border-[var(--lc-border)] bg-white p-1.5 text-[var(--lc-accent)] hover:border-[var(--lc-accent)]"
                            title="前往建筑"
                          >
                            <Landmark size={13} />
                          </button>
                        )}
                        {c.residentId !== undefined && (
                          <button
                            type="button"
                            onClick={() => {
                              gameController.selectResident(c.residentId!, false);
                              setShow(false);
                            }}
                            className="lc-btn rounded-lg border border-[var(--lc-border)] bg-white p-1.5 text-[var(--lc-accent)] hover:border-[var(--lc-accent)]"
                            title="查看居民"
                          >
                            <Users size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
