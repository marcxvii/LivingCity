# 开发与验证记录

[返回看板](ROADMAP.md) · [维护说明](PROGRESS_GUIDE.md)

## 2026-12-28　02-21「一间房的搭配」与第一人称沉浸装修（House Flipper 式）

**流程透明备注**
- 因远端 OpenDesign 当日 `kimi-k3.2-flash` 返回 HTTP 404，经用户确认改用 `kimi-k3.2-flash-eco (effort=max)` 直出 4 份核心模块（[roomStyling.ts](../src/house/roomStyling.ts)、[firstPersonDecor.ts](../src/renderer/firstPersonDecor.ts)、[FirstPersonDecorHud.tsx](../src/ui/FirstPersonDecorHud.tsx)、[RoomStyleQuickPanel.tsx](../src/ui/RoomStyleQuickPanel.tsx)），再由 `deepseek-v4.1-flash-1214 (effort=low)` 装配全链路、打磨与验收。接口与价格 SSOT 不另设副本：HUD 小物名称、价格与图标色直接读取 `FURNITURE_DEFS[id]`。

**商业游戏调研与新手简化原则**
- 参考 Tiny Glade（无界面压力、随处可改的自由涂改）、Unpacking（把物件摆进容器的轻量满足感）、Design Home（色卡/风格成套方案降低搭配门槛）与 House Flipper 2（真正走进房间、准星即工具）。
- 落到本作：默认「精简」复杂度只露出 4 套整屋氛围与最常用工具，进阶按面换墙材/逐件改色/小物槽位收纳在「搭配」页签内；第一人称轮盘 6 槽一屏可见、数字键直达，`R`/`Q`/`Ctrl+Z`/`Esc` 全部有准星旁与底部提示，不要求记快捷键表；所有开销沿用现有建造/装修免费试改（`换色免费，放心尝试`），不新增资源系统。

**可见变化**
- **一间房的搭配**：按面换墙材（外墙内面 `ext:*` 与内隔墙 `int:/uint:*` 正反两面独立，可一键恢复默认、可标为背景墙并随镜像重映射）；4 套整屋氛围（暖阳奶木 / 苔绿森林 / 地中海蔚蓝 / 侘寂亚麻）一次同步内墙、背景墙、地板与家具呼应色；8 色家具配色卡（`FURNITURE_SWATCH_PALETTES`）与同款联动/恢复原色；8 种桌面小物（`TABLETOP_PROP_IDS`）按宿主台面槽位上限吸附，宿主移动、旋转、整组移动、镜像或删除时随动/级联回收；智能靠墙吸附（`computeSmartWallSnap`）让家具靠墙并面朝室内。
- **第一人称沉浸装修**：从搭配页签「走进沉浸装修（第一人称）」进入，HUD 提供退出/保存、估值/舒适度/合法状态、撤销/重做、`R` 6 槽径向轮盘（刷墙、配色、摆家具、摆小物、取样、挪动）、简洁提示开关；准星旁即时提示当前动作或不可放置原因，底部玻璃条随工具切换；行人/座位/通行校验继续沿用同源几何。

**实测修复的关键 Bug**
- 2D 平面图桌面小物圆点 `prop-dot-*` 的指针命中劫持宿主家具拖拽，导致点咖啡桌改拖小物而非移桌 → 小物圆点改为不拦截宿主拖拽。
- 前院雨棚斜撑穿出条纹棚布 → 收短/内收斜撑端点，贴合檐口。
- 搭配面板色卡与氛围卡在窄列内被截断换行 → 收紧卡片间距并加 `truncate`/`whitespace-nowrap`。
- `floorWorldY()` 漏加 `0.18m` 楼板高，导致第一人称命中平面整体偏低 → 补上楼板高，桌面/墙面准星命中与渲染一致。
- 三人沙发/扶手椅染成陶土赤褐等深色后两只抱枕与本体同色融成一片 → [HouseMeshBuilder.ts](../src/renderer/HouseMeshBuilder.ts) 中 `(sofa | chair) && colorOverride` 时抱枕改用温润奶白 `#f4efe6`，未改色保留原 `def.accentColor`。
- `place_prop` 底部 dock 在 `1440px` 宽下第 8 枚「陶瓷果盘 $11」孤儿换行 → [FirstPersonDecorHud.tsx](../src/ui/FirstPersonDecorHud.tsx) 在 `place_prop` 模式放宽至 `max-w-[920px]` 并收紧小物按钮（`gap-1` / `px-2 py-1 text-[12px] whitespace-nowrap`），1280px+ 单行齐排，窄屏仍 `flex-wrap`。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm run build`（`tsc --noEmit && vite build`）通过（`1.15s`，保留大包警告）。
- `npx vitest run` 通过：**28 个文件 / 207 项**全部通过（含新增 [roomStyling.test.ts](../tests/roomStyling.test.ts) 10 项）。
- 隔离后台 Chrome D3D11 WebGPU 运行 `node tests/e2e_room_styling.mjs`：`EXIT 0`，`WebGPU · nvidia`、`160 FPS`、堆 `125.5 MB`，`consoleErrors: 0 / pageErrors: 0 / failedRequests: 0`；验证搭配页签与精简默认、暖阳奶木氛围与背景墙、单面刷 `ext:0` 海雾蓝护墙、沙发改陶土赤褐、2 枚小物挂咖啡桌并随拖拽宿主移动、第一人称进入与 6 槽轮盘、`Esc` 仅关轮盘、准星刷西墙 `ext:3`、摆香氛玻璃烛、`Q` 取样、`Ctrl+Z/Y` 与保存持久化（2 面墙材 + 3 枚小物 + 沙发/咖啡桌色覆写）。
- 复拍并人工复核 `tests/screenshots/rs_02_mood_and_props.png`、`rs_03_fp_decor_idle.png`、`rs_05_fp_painted_and_prop.png`：沙发陶土色本体配奶白抱枕层次清晰，`rs_05` 8 枚小物单行齐排不再掉行。

**剩余限制与下一步**
- 仍待真人手玩 20～30 分钟记录第一人称是否晕、快捷键是否顺手、小物槽位与氛围套色是否够用；庭院与户外摆放仍沿用原景观规则。
- `02-22「可选的自动装修」` 尚未开工；本轮未补跑 2K 持续性能采样与其他综合长跑。

## 2026-12-28　02-20「有个性的外形」与「旅人优先 · 手动审批」唯一开局玩法收口

**可见变化**
- **02-20 有个性的外形（`/kimi-ds1214`）**：
  - Kimi K3.2 Flash `max` 直出单源纯函数模块 [houseShapes.ts](../src/house/houseShapes.ts)（1124 行）与 WebGPU 构件工厂 [houseShapeBuilders.ts](../src/renderer/houseShapeBuilders.ts)（1240+ 行），DS1214 (`low`) 装配至 `furniture.ts`、`houseTypes.ts`、`houseTransforms.ts`、`housePresets.ts`、`houseValidation.ts`、`realEstate.ts`、`houseWalkGeometry.ts`、`houseFacadeEnhancements.ts`、`HouseMeshBuilder.ts` 与 `HouseEditorModal.tsx`。
  - 同一住宅支持添加**梯形/方盒凸窗**（含室内软包坐垫、抱枕、窗外花槽与三面 `homePane` 玻璃）、**弧形门廊**（半圆石阶、fluted 壁柱/方柱、空心拱券、弧顶雨棚与高悬黄铜灯笼）以及**不对称斜顶**（偏心脊线、脊线方向、采光高窗带与双烟道砖石烟囱）；2D 平面图实时绘制凸窗轮廓、不对称屋脊虚线与弧形门廊弧标。
  - 修复多项实测 bug：`longSlope`（脊→檐）与 `shortSlope`（檐→脊）坡板/山墙 `yOnSlope` 对调、镜像时坡板与高窗法线方向、`mirrorBayWindow` 翻侧墙 `offsetM` 误取反、`isWatertight` 镜像判定、`chimneyAnchor.yBase` 缺失引发的 4 条 `BufferGeometry` `NaN` 告警、凸窗小坡顶向墙内回探露出小红三角、弧形门廊绿百叶与壁柱重叠、以及拖拽外墙时 `dragPreview` 在 `<svg>` 上方渲染引发画布瞬间下跳 `+28px` 误判越界。
  - 同步修复 `buildHouseYard` 改用 `resolveOpeningOnFootprint` 对齐镜像/L 形门前踏步，抬高遮阳雨棚檐口保证永不压门头。
- **微缩社区「旅人优先 · 手动审批」唯一初始玩法（Option A · 无开关 · 不考虑旧档）**：
  - 彻底删除 [cityEngine.ts](../src/simulation/cityEngine.ts) 中 `tickArrivals` 直接向普通住宅自动塞人的旧逻辑；全游戏新增常住居民仅剩 **① 旅人游玩达标并由玩家手动点「同意」审批入住** 与 **② 已有家庭自然出生** 两条真实途径。
  - [travelers.ts](../src/simulation/travelers.ts) 新增 `TRAVELER_DESTINATIONS`、`TravelerArrivalDiagnosis` 与 `diagnoseTravelerArrival(...)`，通过 `HudSnapshot.travelerDiagnosis` 向 [InspectorDrawer.tsx](../src/ui/InspectorDrawer.tsx) 与 [TopHud.tsx](../src/ui/TopHud.tsx) 输出实时阻塞清单（未建旅社 / 未接路 / 暂停接单 / 客满 / 缺街心公园或营业景点 / 店铺暂无员工未营业 / 非 `08:00–17:00` 发客时段 / 条件就绪倒计时）。
  - 更新 `createNew()` 欢迎文案、`getOnboardingSteps()` 四步引导（第 1 步「建造青年旅社与街心公园」）与 [buildings.ts](../src/content/buildings.ts) 旅社/住宅简介；精修 `TopHud.tsx` 引导条独立居中悬浮于顶栏下方并加 `whitespace-nowrap shrink-0`，消除 `1440×900` 顶栏按钮与金额换行。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm run build`（`tsc --noEmit && vite build`）通过（`1.44s`，保留大包警告）。
- `npx vitest run` 通过：**27 个文件 / 197 项**全部通过（新增 [houseShapes.test.ts](../tests/houseShapes.test.ts) 6 项、[helpers/admitResidents.ts](../tests/helpers/admitResidents.ts) 真实审批辅助，并在 [travelers.test.ts](../tests/travelers.test.ts) 追加 4 条硬断言覆盖无自动迁入、缺公园诊断、无员工店铺诊断与 08:00 首客审批闭环）。
- 隔离后台 D3D11 独显 Chrome WebGPU（零 consoleErrors / pageErrors / failedRequests）：
  - `node tests/e2e_house_shapes.mjs` 通过（`WebGPU · nvidia`、`174 FPS`、`190.6 MB`）：不对称斜顶/高窗/烟囱、弧形门廊、带坐垫梯形凸窗、L 形自动收边、左右镜像、步行穿过弧形门廊并于 `localX=4.83` 被凸窗玻璃轮廓精准阻挡。
  - `node tests/e2e_lshape_house.mjs` 回归通过（`EXIT 0`）。
  - `node tests/e2e_build_tools.mjs` 回归通过（`159 FPS` / median `5.6 ms` / P99 `5.7 ms`；同步收紧框选测试起点避开书桌与双人床边缘）。
  - `node tests/e2e_traveler_onboarding.mjs` 通过（守恒差额 `0`）：`07:30` 单建青年旅社准确报缺公园与非发客时段 → 补公园 `08:30+` 迎客 → `Arthur Miller` 申请长居时常住人口仍为 `0` → 手动同意后 `0 → 1` 且引导推进。
- 人工逐张复核高清原图：`hs_01`～`hs_05`、`tv_01`～`tv_03`（含 `TopHud` 单行布局复拍）。

**剩余限制与下一步**
- 本次 Option A 已移除自动迁入，旧版依赖自动塞人的综合长跑脚本（如 `e2e_full_plan.mjs`）后续如重跑需改为真实旅社审批流程；未在本次补跑 2K 长期性能采样与真人 20～30 分钟手玩。
- 下一步接回 `02-21`「一间房的搭配」。

## 2026-12-28　微缩社区四步质量评测与 `/kimi-ds1214` 精修补足

**评测与主要改动**
- **Kimi K3.2 Flash `max` 直出两份核心视觉模块**：
  - [LodgingMeshBuilder.ts](../src/renderer/LodgingMeshBuilder.ts)（1213 行）：替换旧版复用 `house_townhouse` / `house_luxury` 的占位外观，为 `青年旅社`（木构半木灰泥、陶土坡顶、条纹雨棚、露台自行车架、屋檐串灯与招牌，正面 4 扇独立 `homePane` 客房窗）和 `精品旅馆`（石灰岩基座、法式折坡顶、门廊与露台花架廊、正面 3 扇独立 `homePane` 套房阳台窗）定制微缩建筑并支持安全释放。
  - [windowGlassEnhancer.ts](../src/renderer/windowGlassEnhancer.ts)（539 行）：用程序化晴日天空反光 + 窗棂 + 亚麻窗帘贴图与暖金室内渐变发光替换旧版死黑洞/平涂橘块窗户，并补齐 GLB 窗格 UV 缺失/坍缩修复（`ensurePaneBoxUvs`）。
- **DS1214 Low 装配与体验缺陷修复**：
  - [homeWindows.ts](../src/renderer/homeWindows.ts) 与 [CityRenderer.ts](../src/renderer/CityRenderer.ts)：统一接入新窗景材质，并为 `lodging_hostel` / `lodging_hotel` 绑定客房窗灯（`beds` 计容，夜晚旅人回店休息时逐扇亮灯）。
  - [travelers.ts](../src/simulation/travelers.ts)、[types.ts](../src/simulation/types.ts)、[cityEngine.ts](../src/simulation/cityEngine.ts)：移除写死的橘衣棕发克隆人，为旅人分配独立 `outfitColor` / `hairColor` 并在长居后延续；心愿池扩展 `shop_restaurant`、`plaza_fountain`、`civic_library`、`project_museum` 并覆盖全部 6 种性格与更丰富职业；校准满意度与 `persistent` 阈值（不再走完 2 站 100% 全部变成执着留客）。
  - [TopHud.tsx](../src/ui/TopHud.tsx)、[BuildToolbar.tsx](../src/ui/BuildToolbar.tsx)、[InspectorDrawer.tsx](../src/ui/InspectorDrawer.tsx)、[App.tsx](../src/App.tsx)：顶部新增全局「旅人与长居审批」按钮与待审/执着徽章弹窗（一键同意/婉拒/定位住处）；`BuildToolbar` 改为单行横向滚动防止 `住宅` 栏换行压屏；抬升左下 Toast 位置并限制里程碑弹窗高度消除与建造栏重叠。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm test` 通过（26 个文件 / **187 项**）；`npm run build`（`tsc --noEmit && vite build`）通过（1.45s，保留大包警告）。
- 隔离后台 Chrome NVIDIA WebGPU（零 console / pageerror / requestfailed）：
  - `node tests/e2e_windows.mjs` 通过（退出码 `0`，`157 FPS / median 5.6 ms / P99 27.7 ms`）：空置 0 亮、傍晚 8 在家亮 8 窗、上班 3 在家亮 3 窗，并新增 `windows-lodging.png` 核验 `青年旅社` 夜景亮窗。
  - `node tests/e2e_travelers.mjs` 通过（退出码 `0`，冷重载后首帧有 `1061.4 ms` 峰值，稳态 `29 FPS / 34.4 ms`）：通过顶部全局弹窗批准 `Thomas Cooper` 入住 `独栋住宅 #6`（人口 5→6），再婉拒下一位，守恒差额 `0`。
  - 人工逐张复核 7 张 1440×900 高清原图：`travelers.png`、`settlement.png`、`windows-empty.png`、`windows-evening.png`、`windows-work.png`、`windows-lodging.png`、`windows-reputation.png`。

**剩余微瑕与待办**
- `windows-reputation.png` 中若里程碑弹窗与瞬时 Toast 同秒出现，Toast 会轻触弹窗左下角；`青年旅社` 招牌在夜间檐影下亮度略低，可后续补微背光；`travelers.png` 单行建造栏右侧 `精品旅馆` 边缘需轻微横滑可见 `个人蓝图库`；冷重载长帧与 2K 全流程长帧（前轮 P99 227.9 ms）仍待专项剖析；地标每日抽象旅游收入沿用旧规则。
- 下一步按计划接回 `02-20`（有个性的外形）。

## 2026-12-28　微缩社区第 4 步　住宅窗灯和社区口碑

- 住户回家休息时亮灯，离开熄灯。第三至六级允许口碑替代人口，其他条件保留。第 38 天 41 人已解锁第六级，少于原来的 42 人要求。
- 26 个文件 187 项单测通过。覆盖五种住宅 GLB 独立窗格、街景拾取和步态、长居迁入搬离、庆典去重及存档副本重算。构建通过，保留大包警告。
- [后台 Chrome 窗灯专项](../tests/e2e_windows.mjs)使用 NVIDIA WebGPU 固定夜景，逐窗比对 1440×900 截图像素与住户作息。小公寓空置时 0 扇亮，傍晚 8 人在家亮 8 扇，次日 4 人工作、3 人在家亮 3 扇。人工复看 tests/screenshots/windows-*.png 的窗格与口碑明细。
- npm run test:e2e 第 63 天 33 人存读档一致。[全流程](../tests/e2e_full_plan.mjs)第 39 天 48 人，街景、教堂、存读档通过。两套均无页面或控制台错误。单独运行 2560×1440 NVIDIA WebGPU 采样 284 帧，中位 5.7 ms，P99 227.9 ms，6 帧超过 50 ms，长帧待排查。
- 窗格不足时多人共用，住户名单变化后会重新分配。自建和混合楼未逐窗实机复核。口碑权重为首版，未做真人平衡试玩。下一项 02-20 有个性的外形。

## 2026-12-28　微缩社区第 3 步　长居申请与住后去留

- 完成全部心愿并回到住处后可申请。玩家逐人决定，缺房保留申请。姓名、国籍、姓氏、性格及旅费余额随迁。预警后仍未好转才搬回家乡，原宅记录原因。庆典改由到场旅人付款，居民到场不再生成旅游收入。
- 25 个文件 181 项单测通过。[旅人专项](../tests/travelers.test.ts)覆盖旧档副本、缺房、长租预算、重复审批、续住与退房、争用床位、预警解除、搬离和庆典扣账。构建通过，保留大包警告。
- [后台 Chrome 旅人实测](../tests/e2e_travelers.mjs)在 NVIDIA WebGPU 隔离档重载后，给高橋 千尋批准独栋住宅，人口 5 到 6，再婉拒另一人，人口不变，守恒差额 0。复看 1440×900 截图 tests/screenshots/settlement.png，姓名、房源与两项操作清晰。
- npm run test:e2e 到第 63 天 33 人，存读档一致。[全流程](../tests/e2e_full_plan.mjs)改为逐日检查解锁，第 42 天 48 人、六级解锁，街景、教堂和存档通过。2560×1440 NVIDIA WebGPU 采样 299 帧，中位 11 ms，P99 111.2 ms，4 帧超过 50 ms。两套综合流程均无页面与控制台错误。
- 工作匹配沿用居民就业规则，未按旅行前职业限定岗位。庆典消费、续住及搬离由模拟测试覆盖。地标每日旅游收入沿用旧规则。未做真人试玩或持续性能验收。下一项为微缩社区第 4 步窗灯与口碑。

## 2026-12-28　微缩社区第 2 步　短住旅人

- 新增旅社、旅馆和住宅短租。旅人从城外进入，预付住宿，依个人期待出行，消费共用商店收银和座位。名额与常住人口独立。可暂停预订，移房改道，退房后拆除。
- `npm test` 25 个文件 177 项通过。新增 [5 项旅人测试](../tests/travelers.test.ts) 覆盖旧状态副本、预订、移房、退房、民宿占用、消费与存读档。构建通过，保留大包警告。
- [后台 Chrome 专项](../tests/e2e_travelers.mjs) 在 NVIDIA WebGPU、1440×900 自由创造新城，依次建旅社、联排、咖啡馆、独栋与旅馆。实际点击短租、暂停与恢复，推进 32 小时后 5 位旅人、4 位已消费。核对旅社客人预付两晚 $16 与咖啡 $28、具名小票、隔离档重载名单一致、两次守恒差额 0。复查本地截图 `tests/screenshots/travelers.png`，补招牌并让检查器避开两行住宅栏。
- 旅店复用住宅外观，民宿整栋限一位，房费归市政。断路提前离开暂不退款。精品旅馆入住由模拟测试覆盖。未跑全流程、持续性能或真人试玩。下一项为第 3 步手动签证与满意去留。

## 2026-12-28　微缩社区转型第 1 步（口径同步、窗数计容、多国籍真人名）

**可见变化与口径更新**
- 更新 [总纲](PROJECT_CHARTER.md)、[玩法设计](PRODUCT_DESIGN.md) 与 [计划](ROADMAP.md)：确立「微缩活态社区（默认试行软上限 `48` 人，不设人口模式开关）+ 短住旅人 + 玩家手动签证审批（含执着留客催审）+ 真实生老病死平衡 + 跨国籍真人名」方向。
- 按 Blender 与程序化模型实际前立面窗/户数下调住宅容量（[buildings.ts](../src/content/buildings.ts)）：`house_detached` `4→3`、`house_townhouse` `10→6`、`house_luxury` `8→5`、`apartment_small` `24→12`、`apartment_highrise` `48→16`（`house_custom` 默认 `2` 并按床位计容，`mixed_shophouse` 保留 `6`），`maxResidentsPhase1` `180→48`（旧存档超额居民不驱逐）。同步下调商铺/职场/公共设施岗位数与客流上限以匹配小社区运转。
- 重平衡 [milestones.ts](../src/content/milestones.ts) 人口门槛（`12→28→48→72→105→135` 调整为 `6→12→18→26→34→42`），将 M5/M6 调整为「理想栖居地 / 万象微城」。
- [residents.ts](../src/content/residents.ts) 新增贴近现实的中/英/日多国籍姓名池与姓氏解析/继承辅助函数（`pickMultinationalIdentity`、`extractFamilyName`、`formatFamilyLabel`），[types.ts](../src/simulation/types.ts)、[cityEngine.ts](../src/simulation/cityEngine.ts)、[familyMemory.ts](../src/simulation/familyMemory.ts) 与 [InspectorDrawer.tsx](../src/ui/InspectorDrawer.tsx) 同步接入；修复 3 处 `name.slice(0, 1)` 截断英文/日文姓氏的问题，并在检查器显示国籍。
- 顺手修复青壮年居民健康衰减过快导致 28 岁居民 20 天内意外离世的问题（[cityEngine.ts](../src/simulation/cityEngine.ts)：`ageWear` 分档调整为 `<55: 0.03 / 55–69: 0.22 / >=70: 0.55`，`hungerWear` `<18: 0.45`），使生老病死循环更符合长者安详离世的社区节奏。

**实际验证（纯模拟与构建）**
- `npm test` 通过（24 个文件 / **172 项**，含新增 [microCommunity.test.ts](../tests/microCommunity.test.ts) 4 项，覆盖窗数计容、小社区里程碑、中/英/日真人名与子女姓氏继承、超 48 人旧存档无驱逐读档与岗位重平衡）。
- 同步修正 2 处依赖旧数值假设的测试断言：[simulation.test.ts](../tests/simulation.test.ts) 扣除 `ownerInvestedCapital` 验证经营亏损与居民注资接手；[realEstate.test.ts](../tests/realEstate.test.ts) 允许已婚居民合法合并为配偶 `familyId`。
- `npm run build`（`tsc --noEmit && vite build`）通过（`2.34s`，保留既有大块分包提示）。

**剩余限制与下一步**
- 本轮为口径与模拟数值基础改造，未重新运行浏览器 E2E（尤其 `tests/e2e_full_plan.mjs` 仍按旧版大都会人数与里程碑节奏编写，需在第 2～3 步完成后一并更新核验）。
- 下一步：推进微缩社区第 2 步（青年旅社 / 精品旅馆 / 住宅短租房与具名旅人到访体验系统），随后接第 3 步（手动签证审批与执着留客催审、住后搬走原因反馈）与第 4 步（窗户亮灯绑定真实住户与非人口口碑里程碑）。

## 2026-12-28　第二阶段 02-10 地貌清理

- 开局移除群峰山潭，保留原有山潭存档的水岸与地形。棕榈树不再重复生成金字塔底座，沙漠只生成一个底座，与第一层台阶相接。秘林和浮岛的拱石改成楔形，消除重叠面。
- 构建通过，168 项单测通过，包含旧山潭状态副本和海岸、沙漠底座回归。隔离后台 Chrome NVIDIA WebGPU 运行 `node tests/e2e_landscape_walk.mjs`，通过八项选择、花湖开局、街景和读档。另对石拱、塔底、海面各采集七个角度，抽查正面及两侧，未见原条纹和多余方块。未覆盖其他显卡。本轮仍停在 02-19。

## 2026-12-28　第二阶段 02-01、02-10 沿街建房和地貌

- 修复倒序建房占掉相邻地块、对角接路提前转弯、连续住宅路尾突变和丁字路口方向错误。平行路段两端相通，横街照常接入，中段不逐格开路口。已有路格与手工锁路保留。
- 新增远古秘林、黄金沙漠与遗迹、极地冰川雪峰、熔岩火山荒、云海浮空岛屿和黄金海岸。可建范围随溪谷、绿洲、冰河、熔岩、断崖和海岸变化。切图同步阴影。水底焦散、浅滩、泡沫和水面法线随时间变化。
- 构建通过，主包仍有体积警告。`npm test` 通过 23 个文件共 166 项。`tests/frontageBiomes.test.ts` 覆盖 16 种瓦片方向、32 组正反连建与移房撤销、96 组插空补建、入口 4×3 格全部 4096 种布局和六图禁建检查。旧城用状态副本验证。
- 隔离外部 Chrome，NVIDIA WebGPU。`node tests/e2e_biomes.mjs` 逐图预览、开局、倒序建四栋、写入隔离存档并刷新读回，六图道路和住宅数量一致。另查四栋和八栋沿街截图、极夜与浮岛、同一湖面两帧。`node tests/e2e_auto_road.mjs` 和 `node tests/e2e_landscape_walk.mjs` 通过，覆盖锁路、移房、撤销、后排接路、街景出入和旧地貌读档。
- 简化与待精修：程序化微缩模型，遗迹属于自然景观，外围浮岛不可建设。水流是着色器动画，无流体模拟或实时场景倒影。未做长时间性能验收。本轮停在 02-19，02-11 和 02-18 的真人回访仍待补，未推进 02-20。

## 2026-12-28　第二阶段 02-01、02-10、02-11 体验修复

- 街景和教堂移动鼠标转向，单击画面锁定，Alt 释放。进入街景时立即切换输入，返回清键并立即还原俯视相机。原始卡死未在新会话稳定复现。新增 `node tests/e2e_landscape_walk.mjs` 在暂停状态下交替从自建住宅、咖啡馆进入三次，实测自由转向、跳跃、速度不变、锁定和释放、按钮及 Esc 返回。
- 按截图重建后排横街，入口主路与横街之间的 5 格缺口随新住宅免费补齐。补路上限 10 格，遇楼、水岸和紧邻的平行路会停。单测验证预览、落地、撤销和避让；浏览器验证新档重载后连通道路一致。旧城不会自动拆改，缺地貌的状态副本按河谷读取。
- 复查三种地貌、晴天、薄雾、阵雨、街景、居民近照和 2K 全城截图。晴岚河谷保留原建设区，另两种有真实湖床和岸线。晴雨按日期和小时变化，手动指定仅作视觉覆盖。居民沿用程序化人物，增加五官和服饰细节。尝试改变人行线路导致长期模拟回归，已恢复原路线，改为仅在渲染时错开行人，拥挤时仍可能重叠。
- `npm test` 22 文件 124 项通过，`npm run build` 通过（仍有大包警告）。隔离外部 Chrome NVIDIA WebGPU 上新增专项、`npm run test:e2e`、`node tests/e2e_full_plan.mjs` 均通过。全流程 143 人、30 栋，教堂退出重入和读档通过，无页面、控制台或请求错误。2560×1440 读数 46 FPS，178 帧中位 16.7 ms、P99 166.8 ms、最长 467.1 ms，仍有长帧，未做持续性能验收。
- 本轮未推进编号。仍按 02-19 接手，02-11、02-18 真人回访未替代，后续按反馈决定 02-20 或继续修复。

## 2026-12-28　第二阶段 02-19 / 02-18　顺手的建造工具与四季社区自动化长跑

**可见变化与修复**
- `02-19` 精修 `src/ui/HouseEditorModal.tsx`：右侧平面图面板改为固定 `340px` 宽、纵向可滚动且横向不溢出（`312px` SVG 居中，工具条/选择条/全部提示 `min-w-0 break-words`），不再遮挡一半 3D 房屋；撤销/重做同步清空 `groupConflictMsg` 并刷新为「已撤销/已重做上一步操作」，不再残留「已删除 N 件家具」；选中态下冲突消息仅由底部红框提示，顶部琥珀提示不再重复显示。
- 新增 [02-18 四季社区回访长跑](../tests/e2e_community_return.mjs)：场景 A 创造模式只建 1 栋带窗边扶手椅的 `house_custom`，进室内看窗外、切黄昏+秋锁季、存 `slot_ret_a` 重载验证家具与设计无损；场景 B 经营模式建 1 条大道街、2 栋住宅、1 间工坊、1 间混合楼咖啡、1 处广场石板与 1 处花坛后不再扩城，从 D1 推进到 D26 跨完整四季与新年，记录 D6/D12/D18/D24/D26 人口、财政、守恒、建筑数、堆内存与家庭/编年史记录，并切回白天+冬季存 `slot_ret_b` 重载核对。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm test` 通过（21 文件 / **119 项**）；`npm run build` 通过（保留 Vite 大分块提示）；`npx tsc --noEmit` 通过。
- 后台外部 Chrome（NVIDIA WebGPU，D3D11）零控制台/页面/请求错误：
  - `node tests/e2e_build_tools.mjs`：面板宽 `340px`（内宽 `338px`）、SVG `312px` 完全在面板内，冲突提示 `duplicateNoticeVisible=false`，撤销后显示「已撤销上一步操作」且无旧删除提示；估价 `$1852→$1945→$1852→$1945`；40 帧 RAF 中位 `16.7 ms` / P99 `16.8 ms` / max `16.8 ms`，刷新 `bt_01`～`bt_04`。
  - `node tests/e2e_community_return.mjs`：场景 A 单宅 `1` 栋/`3` 件家具（含 `1` 把窗边扶手椅）/宽 `8.5m`/人字顶/秋锁季重载一致；场景 B 全程 `6` 栋不扩城、`conservationDiff = 0`，D6 春 10 人 `$2699.57`、D12 夏 10 人 `$3365.09`、D18 秋 10 人 `$4117.28`、D24 冬 10 人 `$4831.79`、D26 春（新年）10 人 `$5044.21`，JS 堆 `71.5/80.6/86/99.1/88.6 MB`，编年史 20 条；重载后 6 栋/10 人/`$5044.21`/守恒 0 完全一致；40 帧 RAF 中位 `16.7 ms` / P99 `16.8 ms` / max `16.8 ms`，产出 `ret_01_single_home_autumn.png`、`ret_02_neighborhood_winter.png`、`ret_03_memory_album.png`。
  - 回归 `e2e_house_editor`、`e2e_lshape_house`、`e2e_two_story_house` 全通过；`e2e_house_editor` 中存在长帧（P99 `100.1 ms`、max `116.8 ms`），仍待持续性能优化。

**剩余限制与待办**
- `02-18` 行为体验仍需 20～30 分钟真人分别手玩创造单宅与经营街区，记录主动回访、等待与退出原因，不以自动化快进替代；`02-11` 同样待真人体验。
- 下一步按路线图推进 `02-20`（有个性的外形）或根据真人反馈优先修体验；本次新增自动化未改动任何存档结构。

## 2026-12-28　第二阶段 02-17　一段能认出家的滨水街

**可见变化与修复**
- 新增 `src/renderer/houseFacadeEnhancements.ts`（Kimi K3.2 Flash Max 直出 + 精修）：提供带模块级缓存的程序化 `CanvasTexture`（5 款外墙：暖白/鼠尾草灰泥、错缝赤陶红砖、砂岩条石、横向护墙板；4 款屋顶：柔和陶土筒瓦、青灰石板瓦、雪松木瓦、立边彩钢），以及 4 套前门门廊（`awning` 法式条纹雨棚 / `gabled` 双坡山花木廊 / `pergola` 花藤木廊架 / `stoop` 古典双级石阶与铸铁扶手）和 4 套庭院主题（`meadow` 花境草坪 / `courtyard_stone` 石砖前庭 / `hedge_garden` 黄杨花篱 / `timber_terrace` 防腐木露台）；同步在 `src/content/furniture.ts`、`src/house/houseTypes.ts`（可选字段零迁移兼容旧档）、`src/house/houseValidation.ts`（轻度可解释成本差额）和 `src/ui/HouseEditorModal.tsx` 接入编辑器选择。
- 新增 `src/renderer/waterfrontEnhancements.ts` 并在 `src/renderer/LandscapeMeshBuilder.ts`、`src/renderer/CityRenderer.ts`、`src/features/firstPerson/CityWalkPhysics.ts` 统一消费：升级暖米工字石砖 `plaza_paver`（去除重复刺眼大红菱形，按确定性种子稀疏点缀遮阳伞双人茶桌与双层陶土花钵）、带深扎河岸防腐木支撑桩与铜帽柱灯的 `waterfront_deck`、层次化多色花坛与铸铁长椅 `garden_bed`、保持 `2.16m` 净宽 `2.55m` 净高的可穿行拱门 `courtyard_hedge`；新增无 DOM 副作用的 `getLandscapeWalkSurface(defId, seed?)` 使 Rapier 物理精确贴合 `0.14m` 广场与 `0.22m` 木栈道顶面及障碍盒。
- 修复基线原图抓到的 `src/world/roadStyles.ts` 硬伤：跨类型步行/滨水家族（如 `pedestrian` ↔ 2 格空白 ↔ `boardwalk`）不再退化为双黄线 `modern` 黑柏油夹心斑块，并优化 `CityRenderer.ts` 商业街花箱靠铺面侧克制摆放。
- 高清原图终审精修：`HouseMeshBuilder.ts` 为 `mansard` 法式折坡顶增加匹配瓦色立体顶盖并压实门窗楣消除顶部微缝；柔和化 `drawTerracottaRoof` 瓦槽对比度使其更贴近参考图 1/2 的温润色调。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm test` 通过（20 文件 / **110 项**，新增 `tests/houseFacade.test.ts` 4 项覆盖旧档兼容、4×4 外观校验估值、物理走面单源与步行街↔栈道桥接）。`npm run build`（`tsc --noEmit && vite build`）通过（1.20s，保留 Vite 大分块提示）。
- 后台外部 Chrome（NVIDIA WebGPU）三套实机回归全通过，零控制台/页面/请求错误：
  - `node tests/e2e_waterfront_street.mjs`：同蓝图建三栋不同屋顶/门廊/材质/庭院住宅 + 三家商铺 + 滨水栈道 + 锁路；桥接 `c42/c43 = 'pedestrian'` 无柏油斑块；第一人称步行踏上 `plaza_paver`（`1.636 → 1.79m`）和 `waterfront_deck`（`1.65 → 1.87m`）；移动中间一栋免费自动接路 `3` 段，锁路/共用段/手工花坛绿篱/邻居连通全部保留，`conservationDiff = 0`；40 帧真实 RAF 采样 **`median 16.7 ms / P99 16.8 ms / max 16.8 ms`**（`WebGPU · nvidia`）；存读档完整保留全部外观字段。
  - `node tests/e2e_street_landscape.mjs`：24 栋 / 16 人 / 33 段材质 / `conservationDiff = 0`；实机帧率与改动前基线持平（`sl_02/03/04` 画面 `42/45/48 FPS` vs 基线 `44/46/48 FPS`；脚本重载瞬间读数 `7 FPS`，基线为 `9 FPS`）。
  - `node tests/e2e_house_editor.mjs`：编辑器门廊/庭院按钮选中、保存、重载完整保留（`56 FPS / median 16.7 ms / JS heap 84.5 MB`）。
- 逐张复核 5 张精修高清原图：`wf_01_aerial.png`（俯视无网格）、`wf_02_street.png`（三栋可辨认住宅与法式折坡顶盖）、`wf_03_waterfront.png`（木栈道/灯柱/花箱/石拱桥）、`wf_04_window_view.png`（室内客厅南窗望见庭院橄榄树/茶桌/街道/远山阳光）、`wf_05_moved_middle.png`（移房自动改路保留锁路，52 FPS / 19.1 ms）。

**剩余限制与待办**
- 岸线木栈道的 8 根支撑桩基扎根在陆地边缘下，当前 `wf_03_waterfront.png` 从岸上角度拍摄仅见栈板与护栏，后续若允许木栈道进一步探入水线以上可从低角度水景展示完整桩基倒影。
- `02-11` 仍待连续 20～30 分钟真人手玩记录。下一项推进 `02-18`（不再扩城，也有下一次回来的理由）。

## 2026-12-27　第二阶段 02-16　从家门走到咖啡馆

- 点住宅从街边出发，或点咖啡馆去店门口。玩家在柜台按 E 点单，X 取消，Enter 支付，按 E 起身。居民到店走到柜台再结算，按实际目的地分座，坐满可在柜台消费。店铺可查最近 100 笔收据、最近投资人、资金和附近可达且有消费能力的人数。取消停业六天后自动注入加盟资金的规则。
- [咖啡馆回归](../tests/e2e_cafe.mjs)用隔离的外部 Chrome、创造模式、种子 20261227。依次铺步行街、建自宅和联排住宅、两家同款店及一间工坊。推进 33 小时后等真实顾客落座，从自宅门前用 D、Q、W 对准入口、转身过街和进门。取消无扣款，连续确认只扣 $28，税 $3.36、进货 $10.08、实收 $14.56。再次点单待确认时存档重载，仍只有一笔玩家收据。切断近店门口两格路，保留另一家通路。三个完整日两店客流分别为 0、0、0 和 15、17、12。复接后近店最近两天 21、16 人。断路店有余款，恢复通路和破产后重新注资分开验证。
- 构建通过，保留大包提示。104 项单测通过。[专项测试](../tests/cafe.test.ts)含余额不足、停业、满座、居民进出与玩家座位互斥、旋转后绕行、旧字段缺失副本、停业八天无外资与个人注资。商业蓝图回归通过。后台 Chrome 实查门面、柜台、落座窗景，NVIDIA WebGPU 专项采样 112 FPS。综合回归跑到第 63 天，全流程回归 144 人、30 栋、教堂进出和读档通过，2560×1440 采样 54 FPS，P99 为 188.9 ms，存在长帧。追加背街绕行后复跑构建、单测、到店和商业回归。
- 简化为一种饮品。自动分配空椅，起身回到柜台，玩家不保留跨档座位。客流预估用 12 格内沿道路可达且预算足够的住户，实际收入只来自成交。下一项 02-17 复用 [滨水街回归](../tests/e2e_street_landscape.mjs)。02-11 待真人连续手玩。

## 2026-12-27　第二阶段 02-15　两户人家为什么有不同选择

- 房屋记忆和同图对比能回看留下、搬出和搬入的依据。按现租和挂牌价比较，夫妻取平均上班距离，只有同住小孩才要求分房。每轮按改善程度分配空房。修复新来者覆盖旧租约、欠租搬迁拆散家庭的问题。添置需留下备用金和两天房租，长辈会考虑扶手椅。
- [固定对照](../tests/realEstate.test.ts)用经营模式、种子 20261227，先建两栋同图开放式住宅，一栋锁定，一栋允许添置。建两处工坊，推进 20 小时后增加两居室。用模拟副本控制为一名通勤者和一名带孩子的家长，成人各有 180 积蓄、40 收入、12 日租，暂停新迁入，上午十点看房。挂牌 99 两户都留下，降到 12 通勤者搬走。只调近工作地点后，家长带孩子迁入。去掉隔墙后，家长放弃换租。
- 另在午夜实际扣租 12、税 4、单人床 70，余 94。购置后复制存档，双方推进十小时，核对迁居、家谱、原房家具、旧居记录与资金守恒。旧格式副本沿用既有迁移测试，未读取玩家存档。全部 18 文件 98 项单测通过，构建和类型检查通过，仍有 Vite 大分块提示。
- 后台独立 Chrome NVIDIA WebGPU。[房产](../tests/e2e_real_estate.mjs)实点购入、出租、改价，复看原住处留下理由截图。日租 99 空置，降到 8 后 1 人签约，三天共收 24，账本差额 0。[家庭记忆](../tests/e2e_family_memory.mjs)同图、装修锁、收藏和重载通过。两户精确对照在模拟层完成。
- 综合回归 `npm run test:e2e` 与 `node tests/e2e_full_plan.mjs` 均无页面和控制台错误。全城重载 143 人，2560×1440 抽样 116 FPS，中位帧间隔 5.6 ms，P99 22.2 ms，最大 222.2 ms，仍有长帧。通勤按直线估算，房屋记忆最多 40 条。下一项 02-16。02-11 仍待真人手玩。

## 2026-12-27　第二阶段 02-14　在家坐一会儿

- 新增客厅扶手椅。靠近空座、窗或落地灯按 E，也可点击提示。坐下后可以环顾，起身回原位。灯窗选择随房保存，换视角、读档会清除临时坐姿。阳台单独显示位置。
- 在家休息的住户按精力从低到高选座，沿 0.25 米网格绕过隔墙、楼梯和家具。临近上班释放座位，户型变化后重新规划。复查截图后把坐姿向前调整，避免沙发遮住小腿。修正入住后界面仍显示空置的问题。
- `npm test` 18 文件 93 项通过。新增 [6 项测试](../tests/homeVisit.test.ts)覆盖隔墙与门洞、双人分座、上班离座、途中移椅、站位被改装及无新字段的旧格式副本。未访问玩家存档。`npm run build` 通过，Vite 仍提示大分块。
- 后台独立 Chrome 实机 NVIDIA WebGPU。[互动流程](../tests/e2e_home_actions.mjs)用创造模式、种子 20261227，暂停后先建一栋，实按 E 和点击提示，切昼夜，坐着保存、回城、刷新重载，再推进 1.2 小时观察真实住户走近落座和 20 倍速，最后建第二栋验证楼上开窗与起身。[回家](../tests/e2e_walk_home.mjs)复核移动旋转与反复进出，[双层](../tests/e2e_two_story_house.mjs)复核上楼、下楼和阳台防坠。复看俯视、街面、两层窗景、住户落座截图。
- 综合回归 `npm run test:e2e` 与 `node tests/e2e_full_plan.mjs` 均无页面或控制台错误。全城 2560×1440 抽样 88 FPS，中位帧间隔 5.7 ms，P99 74.3 ms，最大 416.6 ms。仍有长帧，未做持续性能验收。
- 简化范围为一楼住户寻座、每张沙发一个座、落地灯控制全屋、开窗播放合成风声。已验证开关信号，未做听感评审。下一项 02-15，02-11 继续等待真人手玩。

## 2026-12-27　第二阶段 02-13：局部二层、真实上下楼楼梯与可走出去的阳台

**可见变化与修复**
- 新增纯几何单源模块 `src/house/houseLevels.ts` 并扩展 `src/house/houseTypes.ts`（全部字段可选：`upperFloor` / `stairs` / `balconies`、`upperFloorSlabThicknessM: 0.22`、`floor?: 1 | 2`），老单层矩形与 L/U 形存档零改造无损读取：提供 `decomposePolygonMinusHoles()` 无重叠开洞矩形分解、楼梯坡度/步数/开洞/净空/着陆区与 `sampleStairSurfaceY()`、阳台外挑平台/二层门洞/连续三边护栏/屋面与落地支撑柱计算，以及智能避让一层隔墙的 `createDefaultUpperFloorBundle()`。
- 升级校验、镜像与缩略图：`src/house/houseValidation.ts` 覆盖二层轮廓越界警告、楼梯开洞/入户门阻挡/隔墙冲突/顶部净空/断路误差、阳台门贴墙与重叠、二层家具避让楼梯洞、双层房间检测与二层面积/楼梯/阳台真实造价及估值明细；`src/house/houseTransforms.ts` 支持双层镜像（同步翻转二层多边形、楼梯方向、阳台墙面与家具）及带二层虚线/楼梯/阳台叠层的 SVG 蓝图缩略图。
- 升级 3D 渲染与 Rapier 物理：`src/renderer/HouseMeshBuilder.ts` 新增露出一层平屋面露台盖板与吊顶、带楼梯开洞的二层楼板、逐级木踏步与双侧栏杆扶手楼梯、二层墙体与法式玻璃阳台门（无一层厚重绿雨棚）、连续护栏/支撑柱与花箱；`src/features/firstPerson/houseWalkGeometry.ts` 与 `CityWalkPhysics.ts` 同步配置 `maxSlopeClimbAngle = 52°` / `minSlopeSlideAngle = 54°`、开洞二层楼板碰撞、光滑倾斜楼梯坡道与侧护栏、含阳台门洞口的二层外墙及三边阳台防坠护栏。
- 升级编辑器 `src/ui/HouseEditorModal.tsx` 与 `CityRenderer.ts`/`GameController.ts`：新增「二层、楼梯与阳台」面板与 `1F/2F` 分层切换（编二层时半透明显示一层定位参考、SVG 仅标当前层房间名）、二层家具独立添加与拖拽、楼梯增删转向与「仅剩一座楼梯」移除确认框、删二层影响摘要确认框（显示受影响家具、床位、楼梯、阳台与差价，删除后可点撤销完整恢复）。实机截图复审发现阳台门误套一层厚重雨棚与 SVG 二层叠字，当轮完成法式玻璃门与楼层标签过滤精修。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm run build`（`tsc --noEmit && vite build`）通过（`1.84s`）；`npm test` 通过（17 文件 / **87 项**，新增 `tests/houseLevels.test.ts` 6 项）。
- 后台外部 Chrome（NVIDIA WebGPU）3 套 E2E 全通过，零控制台/页面/请求错误：
  - `node tests/e2e_two_story_house.mjs`：添加局部二层与楼梯阳台、验证 `1F/2F` 切换、最后一座楼梯移除警告取消保留、删二层摘要确认与撤销完整恢复、双层左右镜像与撤销；进入第一人称真实按 `W` 爬楼梯 `Y 1.83m → 5.15m`（`lights: 4`），按 `S` 真实走回一楼 `Y 5.15m → 1.83m`，走上二层阳台顶住护栏 `z = -28.600` 零漂移防坠，存读档完整保留二层/楼梯/阳台。
  - `node tests/e2e_lshape_house.mjs` 与 `node tests/e2e_walk_home.mjs` 全部回归通过。
- 高清截图复审：`two_story_01_editor_2f.png`（法式玻璃门+花箱阳台+透明一层参考）、`two_story_02_exterior.png`、`two_story_03_balcony_view.png`（站在二层阳台俯瞰街景与花箱）、`two_story_04_stairs_view.png`（室内实景直视木楼梯与开洞）、`two_story_05_aerial.png`（实机 `152 FPS / 6.6 ms`）。

**剩余限制与待办**
- 站在二层阳台时左下/底部交互提示仍沿用 `室内（空置）`，将在 `02-14` 统一精修近距互动提示（坐下/起身、开窗、开灯、露台观景）。
- `02-11` 仍缺真人连续 20～30 分钟手玩记录；重载进屋首段停顿尖峰（本轮 `e2e_walk_home` 测得 `639.1 ms`）仍待专门优化排查。

## 2026-12-27　第二阶段 02-12：拖拽 L 形侧翼与 U 形凹院住宅

**可见变化与修复**
- 新增正交多边形外轮廓单源几何模块 `src/house/houseFootprint.ts` 并扩展 `src/house/houseTypes.ts`（可选 `footprint?: FootprintPoint[]` 与门窗 `localX/localZ` 锚点，旧矩形存档零改造无损读取）：支持顺时针直角多边形法线/边界/面积计算、自交/越界/窄缝（`<1.0m`）/过短边（`<1.25m`）定位报错、整墙推拉（`moveFootprintEdge`）、侧翼/凹院分段拉伸（`extrudeFootprintEdgeSegment`）、门窗随拖墙同步移动（`moveOpeningWithDraggedWall` 支持 `splitRange`）、无重叠矩形分块（`decomposeOrthogonalPolygonToRects`）与交叉坡顶翼体裁剪（`computeRoofWingRects`）。
- 升级校验、预设与蓝图：`src/house/houseValidation.ts` 改为基于真实多边形校验家具越界、凹院排空、门窗贴墙与防重叠，禁止静默删除家具或手调窗户；`src/house/housePresets.ts` 新增 `resetDesignToRectangle` 并保护多边形不被 `clampDesignToBounds` 压扁；`src/house/houseTransforms.ts` 支持反转保持顺时针绕序的 `mirrorHouseDesign` 与 `<polygon>` SVG 蓝图缩略图。
- 升级 3D 渲染、屋顶与物理碰撞：`src/renderer/HouseMeshBuilder.ts` 逐边构建外墙（凹角平齐不凸出院内、凸角包边无缝），门前台阶落地齐平地面 `y=0`；屋顶改为多边形平顶/交叉人字坡/四坡/法式折坡，次翼止步主脊中线且略低于主脊并抬高坡板 `0.085m` + 加厚多边形吊顶 `0.10m`，消除内凹角漏天与坡板穿顶；`src/features/firstPerson/houseWalkGeometry.ts` 与 `CityWalkPhysics.ts` 同步采用精确多边形分块地板与逐边外墙碰撞（修复边方向规范化与 `-0` 法线）。
- 升级住宅编辑器 `src/ui/HouseEditorModal.tsx`：交互式 2D SVG 支持 `●` 整墙推拉、`◆` 拉出 L 形侧翼/内推 U 形凹院、点击外墙选中并加窗/移门、直接拖拽蓝窗沿墙移动；拖拽期间渲染实时虚线预览（面积/差价/入口状态与冲突红圈），捕获阶段 `Esc` 与右键仅取消当前拖拽而不关闭编辑器；新增 `左右镜像`、`重置为矩形`（可撤销）。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm run build`（`tsc --noEmit && vite build`）通过（`1.10s`）；`npm test` 通过（16 文件 / **81 项**，新增 `tests/houseFootprint.test.ts` 6 项）。
- 后台外部 Chrome（NVIDIA WebGPU）4 套 E2E 全通过，零控制台/页面/请求错误：
  - `node tests/e2e_lshape_house.mjs`：验证 `Esc` 取消拖拽保留原矩形、超界提示拦截、真实鼠标拖拽拉出 `L 形翼楼 · 6 段外墙`、左右镜像与撤销往返、保存 `湖畔L形翼楼宅` 蓝图并旋转 `20°`、街边按 `W` 穿门进入（`y = 1.83`, `activeDoorOpen = 1`, `totalInteriorLights = 3`, `staticColliderCount = 21`）。
  - `node tests/e2e_blueprints.mjs`、`node tests/e2e_auto_road.mjs`、`node tests/e2e_walk_home.mjs` 全部回归通过（`e2e_walk_home` 中位帧耗时 `5.6 ms`，重载进屋首段停顿尖峰 `822.5 ms` 仍为 02-11 待排查项）。
- 高清截图复审：`lshape_01_editor_wing.png`、`lshape_02_roof_exterior.png`、`lshape_03_door_stoop.png`、`lshape_04_interior_walk.png`、`lshape_05_aerial_rear.png`（`177 FPS / 5.6 ms`）；复审期间发现并修复了次翼坡顶穿出南侧正面与室内右上角露红色坡板边缘两处问题，重拍复核无残留。

**剩余限制与待办**
- 次翼屋顶出檐在东侧山墙外略微悬挑约 `0.38m`（无漏天，视觉类似雨檐），后续 `02-20` 做不对称屋面细节时可再精细收边。
- `02-11` 仍缺真人连续 20～30 分钟手玩记录；下一步可继续推进 `02-13`（局部二层、楼梯与可走出去的阳台）或排查进屋首段停顿尖峰。

## 2026-12-27　第二阶段 02-11：真实帧耗时、家庭迁居隔离与日历换算（待真人验证）

**可见变化与修复**
- 新增 `src/renderer/frameTiming.ts` 并接入 `src/renderer/CityRenderer.ts` 与 `PerfStats`：保持动画步长 `dt` 的 50 ms 上限保护，同时改用**未截断的真实相邻帧间隔**统计 `medianFrameMs`、`p99FrameMs`、`maxFrameMs`、`slowFrames50ms`、`lastFrameMs` 及 `usedJsHeapMb`，并暴露 `resetPerfWindow()` 供分段采样。
- 修复家庭迁居与租约清理隐患（`src/simulation/types.ts`、`src/simulation/realEstate.ts`、`src/simulation/cityEngine.ts`）：`classifyResidentHousehold()` 与新增 `getCoResidentHousehold()` 严格区分亲缘（`childrenIds`）与实际同住（`homeBuildingId`），不再将已独立另住的成年子女计入父母换房需求或随父母拽回；新增原子容量校验 `relocateHousehold()`（床位不足整家原地不动）与 `releaseVacatedLeaseIfNeeded()`（统一清理旧租约字段）；新增 `homeMovedInDay` / `tenantSinceDay` 追踪真实入住日，`recordFormerFamily()` 不再误用 `builtDay`。旧档缺失字段仅按回退读取，不重置已存年龄、累计成长进度或家庭关系。
- 明确城市四季历与居民年龄换算：在 `src/ui/SeasonFestivalModal.tsx` 与 `src/ui/MemoryAlbumModal.tsx` 标注「城市历 `24 天/年` · 居民 `10 天/岁`（加速成长）」，在 `src/ui/InspectorDrawer.tsx` 居民卡片展示 `ageDaysAccum/10` 真实成长进度。

**实际验证（自动化 + 真实硬件 WebGPU）**
- `npm run build`（`tsc --noEmit && vite build`）通过；`npm test` 通过（15 文件 / 75 项，新增 `tests/frameTiming.test.ts` 3 项验证 120 ms 长帧不被压成 50 ms，以及 `tests/realEstate.test.ts` 2 项验证父母与独立成年子女迁居隔离、旧租约结清、真实入住日与第 10/24/25 天跨年存读档）。
- 后台 Chrome（NVIDIA WebGPU）实测：
  - `tests/e2e_first_home_bench.mjs`（中途因 `loadSlot` 等待断言未收尾，前段基准完整采集）：冷启动 `2327 ms`；`street_idle_1440` 中位 `5.6 ms` / P99 `5.7 ms` / `>50ms: 0`；`interior_idle_1440` 中位 `5.6 ms` / P99 `5.7 ms` / `>50ms: 2`；连续 3 次进出室内 JS 堆 `118.3 → 93.4 MB`（无泄漏趋势）；2K 分辨率下 `1× 无庆典`、`镜头平移`、`20×`、`1× 有庆典` 均稳定中位 `5.6 ms` / P99 `5.7 ms` / `>50ms: 0`。
  - `tests/e2e_walk_home.mjs` 通过：真实穿门、墙体阻挡、进出、移房旋转 25°、重载后室内 1 位真实住户与退出灯光归零。首次用未截断统计抓出重载进屋首段停顿：`median 5.6 ms`，但 `p99/max = 611.2 ms`、`slowFrames50ms = 6`（平均 `29.1 ms` / `34 FPS`）。
  - `tests/e2e_game_modes.mjs` 通过：创造模式与生活经营双模式守恒误差 `$0.00`，零报错。
  - `tests/e2e_family_memory.mjs` 通过：第 17 天 10 人，守恒误差 `$0.00`；`formerFamilies.fromDay` 已精确显示真实入住日 `2 / 6 / 2`（修复前为 `builtDay: 1`）。
- 截图复核：`tests/screenshots/02_11_calendar_modal.png` 清晰呈现城市历与居民成长换算说明。

**剩余限制与待办**
- **待排查**：WebGPU 下 `renderer.info.render.calls` 疑似累加（`1575 → 8376`）且 `triangles` 为 `0`，需后续校准；重载进屋首段存在 `611.2 ms` 停顿尖峰，需针对室内网格/碰撞/光影预构建做优化评估。
- **待优化脚本**：`tests/e2e_first_home_bench.mjs` 末尾 `loadSlot` 等待逻辑待收尾复跑。
- **待真人验证**：尚缺连续 20～30 分钟真人手玩记录（从新游戏正常界面选自建住宅、不手铺路、布置窗边座位、保存蓝图、复建出租、回家并读档），因此 `02-11` 保留「待验证」标记；下一项可继续推进 `02-12`（拖拽 L 形住宅轮廓）。

## 2026-12-27　扩展第二阶段接手计划

[路线图](ROADMAP.md)保留 02-01 至 02-10 交付记录，细化 02-11 至 02-18，增加 02-19 至 02-42 四批建议。未启动第三阶段，未改动游戏。下一项为 02-11，按[交付说明](DELIVERY.md)先留原版对照。可复用[回家流程](../tests/e2e_walk_home.mjs)，真人节奏与持续性能依旧待验证。

## 2026-12-27　02-10 后复核与下一轮规划

基线 `2beaf3f`，本次只更新文档。已对照[参考图](references/README.md)、现有街区和编辑器截图以及本轮进屋截图。住宅在街面和室内都能辨认，但轮廓、近景表面和可操作家具仍有限。下一轮从 02-11 开始。

- 本轮重跑 `npm test`，14 个套件、70 项通过。在独立临时截图目录运行 [e2e_walk_home](../tests/e2e_walk_home.mjs)，后台 Chrome、NVIDIA WebGPU、1440×900。验证穿门、墙体阻挡、进出、移房旋转 25°、重载后住宅内一位住户和退出后室内灯归零。
- 两次重载进屋时 HUD 均读到 20 FPS。第二次在同一脚本临时追加 1 倍速固定室内视角 15 秒采样，每秒读一次，前 3 次为 154、25、138 FPS，后 12 次在 172～180 之间。渲染统计复用了最大 50 毫秒的动画步长，不能用这些值推断最长卡顿或持续满城性能。下方 2K 全城数据为上轮记录。
- 代码复核发现[四季](../src/content/seasonsAndCivic.ts)每年 24 天，[年龄](../src/content/buildings.ts)每 10 天增长一岁。选房与换租会遍历子女，需验证已独立子女的边界。此处记录风险，未确认实际发生误搬。
- 未重跑全部浏览器套件，未完成 20～30 分钟真人手玩。下一轮任务是计划，尚无新增玩法交付。

## 2026-12-27　第二阶段 02-10：四季、城市特色与公共活动

**可见变化**
- 新增纯内容与规则模块 `src/content/seasonsAndCivic.ts`、`src/simulation/seasonsAndCivic.ts`：定义 6 游戏日/季（24 日/年）的四季轮回（春·樱风 / 夏·晴浪 / 秋·金枫 / 冬·霜灯），支持拍照模式手动锁定季节外观而不改动城市日历与居民作息；定义 4 场季节公共庆典（春季集市 / 夏日音乐会 / 秋季艺术展 / 冬季灯节），每季第 5～6 天自动在广场/公园/地标启幕（也可主动筹办），居民基于真实休闲与寻路到场，门票/摊位消费严格守恒（`resident.wealth → treasury`）并带动外部游客收入；定义 4 项可投资城市特色（花园城市 / 大学城 / 历史与艺术 / 慢生活文旅，同时上限 2 项），每日支付养护费并真实作用于健康恢复、学历进修、游客收益、商铺客流上限与住宅/历史保留估值。
- 新增 3 座大型地标项目：`project_university`（晴岚大学堂）、`project_museum`（湖畔美术馆）、`project_concert_hall`（星河音乐厅），并由 `src/renderer/LandmarkMeshBuilder.ts` 以古典现代风格程序化构建（山墙屋顶钟楼学苑与庭院喷泉、6 列柱采光穹顶美术馆、统一缩放组铜绿肋拱音乐厅）；同步接入 `realEstate.ts` 估值与周边加成、Worker 协议与 `GameController`。
- 新增 `src/renderer/SeasonVisuals.ts` 与 `shaders.ts` 季节 uniform：实现春落樱、夏萤火（夜色自动渐亮）、秋金枫、冬微雪的柔和立体粒子场，以及地形草地/轻霜薄雪和远近林木的动态季节色盘切换；为活动举办场地按季挂载集市摊位、音乐舞台、画架长廊或灯节祈愿树（结束自动 `dispose()`）。
- 新增 `src/ui/SeasonFestivalModal.tsx`（TopHud 季节徽章与太阳图标 / 快捷键 `V`，含「四季与公共活动 / 城市特色 / 大型项目」三页签），在 `Modals.tsx` 设置页新增快捷拍照锁季，在 `InspectorDrawer.tsx` 为活动场地显示实时到场统计与「亲身走近参加活动」第一人称直达按钮。
- 实机复审与修复：修复了「晴岚大学堂」锥体屋顶非等比缩放斜切、`星河音乐厅` 铜穹顶肋拱外翘、季节平面粒子呈方块钻石感以及 `enterCathedralInterior` / `returnToCityMode` 误调 `seasonalAtmosphere.dispose()` 的生命周期问题，并调整 `pickFestivalVenue` 与休闲分流权重确保便利店不被误选为庆典场地、急需购物的居民仍优先光顾商铺。

**实际验证**
- `npm test`：14 个套件共 70 项单测通过（含新增 `tests/seasonsAndCivic.test.ts` 5 项：6 日/季与拍照锁季、自动庆典真实到场与 `$0.00` 守恒、手动筹办与历届归档、2 项城市特色上限与估值/历史保留叠加、3 座大型项目解锁/撤销/存读档及旧档无损迁移）。
- `npm run build`：`tsc --noEmit && vite build` 通过（`2.82s`）。
- 后台外部 Chrome WebGPU 两套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_seasons_civic.mjs`：自由创造模式首日建造「晴岚大学堂 / 湖畔美术馆 / 星河音乐厅 / 喷泉广场 / 街角混合楼」，启用「花园城市 + 历史与艺术」，筹办「春季集市」（历届归档记录 20 位真实居民到场、消费 `$160`、游客 `$167`）及「冬季灯节」并第一人称直达灯节现场；守恒误差 `$0.00`；存档重载后 2 项特色、冬日锁季与活动记录完整保留。已复审 `sc_01_spring_aerial.png`、`sc_02_modal.png`、`sc_03_autumn_art.png`、`sc_04_winter_lantern.png`、`sc_05_fp_festival.png`（实机 `126～128 FPS / 7.8～7.9 ms`）。
  - `node tests/e2e_full_plan.mjs`：第 36 天解锁全部六级，143 人、127 人就业、30 栋建筑、幸福度 90%、健康度 98%、3 对伴侣、38 人受教育；夏夜萤火虫氛围、街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样实测 `55 FPS / 18.3 ms`（`drawCalls: 533`，`triangles: 2,250,122`）。

**剩余限制**
- 本次 `2560×1440` 全城回归（含夏季萤火、庆典装饰与 143 名居民）单次采样为 `55 FPS`（`drawCalls: 533`），较 `02-09`（`152 FPS`）明显偏低，后续可专门排查庆典/植被/居民在 2K 下的合批与 DrawCall 瓶颈。
- 第二阶段 `02-01` 至 `02-10` 全部闭环已上线，连续 20～30 分钟真人手玩测试与持续帧率曲线采样仍待推进。

## 2026-12-27　第二阶段 02-09：家庭选择与城市记忆

**可见变化**
- 新增纯领域模块 `src/simulation/familyMemory.ts` 与 `src/house/houseTypes.ts` 可选溯源字段（`addedByResidentId / Name / addedDay / memoryNote`）：依据真实家庭成员、性格与现有家具缺口生成愿望（如儿童床、书架、餐桌、绿植、编织地毯、落地灯）；规划居民用真实个人积蓄添置家具（留 `$45` 生活缓冲，通过 `validateHouseDesign` 校验不重叠、不堵门，`buyer.wealth → totals.imports` 严格守恒），并尊重 `decorLocked` / `allowResidentDecor === false` / `self_use` 私人保护。
- 升级 `src/simulation/cityEngine.ts`、`src/simulation/realEstate.ts`、Worker 协议与 `GameController`：支持 `togglePinFamily`、`togglePinResident`、`setBuildingDecorLock`、`setBuildingPreserved`（防误拆保护 + `+45` 历史保留估值加成）；接入成年子女（`age >= 20`）搬离独立生活、前居家族记录（`formerFamilies`）、每栋住宅 `houseHistory` 与全城 `cityChronicle`（出生、婚育、搬家、住户添置家具、开店与继承、住宅升级、保留老建筑）。
- 新增 3D 记忆表达：`HouseMeshBuilder.ts` 为住户添置家具挂载黄铜纪念标，`CityRenderer.ts` 为历史保留建筑挂载门前石座铜牌；`HouseEditorModal.tsx` 在 2D 平面图与选中属性栏展示家具购入者与天数。
- 新增 `src/ui/MemoryAlbumModal.tsx`（TopHud 书心图标 / 快捷键 `J`），提供「家族与家谱」（多代分层节点、收藏置顶、家族店铺与愿望）、「同图双宅回访」（自动发现同蓝图住宅、并排对比住户/愿望/原装与住户添置家具/曾居家族与老宅时间轴，直达定位或进屋）与「城市编年史」（4 类筛选与定位跳转）。复审截图后补充了多家族合住名称拼接（如 `许家 · 苏家`）及详情抽屉顶部保留老建筑徽章。

**实际验证**
- `npm test`：13 个套件共 65 项单测通过（含新增 `tests/familyMemory.test.ts` 5 项：真实家庭愿望推导、实资购置守恒与 `decorLocked` 保护、历史保留防误拆与估值加成、同图双宅与多代家谱/收藏存读档往返、旧档无损迁移）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 两套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_family_memory.mjs`：建造两栋同蓝图「晴岚阳光双卧」住宅（`#1` 设为历史保留且开放自添家具，`#2` 锁定手工装修），推进至第 17 天（10 人，守恒误差 `$0.00`，1 对同图双宅，9 条编年史）：`#1` 陆续由陈闻笛（D3 餐桌）、苏思齐（D7 盆栽）、许明澈（D11 地毯 / D13 落地灯）真实自资添置 4 件家具，舒适度 `68 → 77` 并记录 3 个曾居家族；`#2` 保持零改动（舒适度 `68`）；重载读档后收藏、保留、锁定与 4 件家具完全一致。已复审 `mem_01_inspector.png`、`mem_02_families.png`、`mem_03_twins.png`、`mem_04_chronicle.png` 四张实机截图（实机 `144～150 FPS`）。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，145 人、127 人就业、30 栋建筑、幸福度 88%、健康度 94%、5 对伴侣、38 人受教育；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 152 FPS（`6.6 ms`）。

**剩余限制**
- 居民自主改造目前仅添置单件家具（上限 4 件以防拥挤），暂不自动拆除玩家原有家具或重画隔墙；`formerFamilies` 中的入住起始日目前暂以建筑落成日计（后续可细化为独立 `joinedHomeDay`）。
- 下一步将进入 `02-10 四季、城市特色与公共活动`。

## 2026-12-27　第二阶段 02-08：商业蓝图、混合用途与自主创业

**可见变化**
- 新增 `src/content/commercial.ts` 与 `src/persistence/commercialBlueprintStore.ts`：提供 5 套商业门面主题（晨光咖啡 / 河畔书屋 / 暖炉烘焙 / 花艺小馆 / 晚风小馆）、自定义招牌/遮阳棚/外墙色板、`outdoorSeats` 2～8 座露台（每多 2 座提升真实日客流上限 `+4` 并按材料差价计费，支持撤销与创造模式免收）及独立本地 IndexedDB 商业蓝图库（`living_city_commercial_blueprints`）。
- 新增 `mixed_shophouse`「街角混合楼」（开局即解锁，2×1 地块，一楼商铺 `3` 岗位/`$26` 客单/露台座位 + 楼上公寓容 `6` 人，独立门厅与早晚错峰客流）。
- 新增 `src/simulation/commerce.ts` 并接入 `CitySimulation`、Worker 协议与 `GameController`：支持符合积蓄与性格条件的居民用真实个人积蓄自主创业（`resident.wealth → businessFund`，零凭空印钱）、盈利盈余向店主真实分红、店主离开/停业时优先由配偶/子女/挚友继承接手、支持一键全局/单店招商开关、手工招募店主与玩家个人账户扶持注资；同时将 `daysUnprofitable` 判定移至日终 24 小时结算，修正了 18:00 发薪时漏计晚间营收导致高营收商铺误标「经营吃紧」的问题。
- 新增 `src/renderer/CommercialMeshBuilder.ts`：为 `mixed_shophouse` 构建条纹雨棚与波浪垂边、木质招牌、老虎窗、双门厅（含黄铜门灯）、花箱阳台、墙角壁柱及窗台/窗楣；为全部商业建筑挂载与 `outdoorSeats` 对应的遮阳伞与咖啡桌椅（停业收伞并立起木质「暂停营业」牌）；`StreetResidents.ts` 新增 `setPatioOverrides()`，将真实处于 `shopping` 的顾客以坐姿呈现在对应露天椅上。
- 新增 `src/ui/CommercialEditorModal.tsx`，扩展 `BlueprintLibraryModal`（新增「住宅蓝图 / 商业蓝图」切换页签）与 `InspectorDrawer`（新增「商铺经营与创业」区块、近 7 日营收柱状图、店主/创始人/接手次数/个人实投与累计分红明细、中文经营原因说明与操作按钮）。

**实际验证**
- `npm test`：12 个套件共 60 项单测通过（含新增 `tests/commerce.test.ts` 5 项：`mixed_shophouse` 双用途与守恒、自主创业/个人注资守恒转账、露台扩座容量/费用/撤销、冷清商铺停业与旧档无损迁移、店主盈余分红）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 两套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_commerce.mjs`：验证「商业」栏显示 `街角混合楼`，第 9 天 39 人，四账户守恒误差 `$0.00`；`晴岚混合书咖`（`active`，店主 `阮闻笛`，实投 `$108` / 分红 `$420` / 7 日营收历史完整）与 `河畔书屋`（`struggling`）同街真实并存；保存商业蓝图 `晴岚混合书咖(8seats)` 并在重载读档后完整保留；复审 `com_01_street.png`～`com_04_blueprints.png` 并完成条纹雨棚、老虎窗、斜顶 SVG 预览、壁柱窗楣及 `daysUnprofitable` 日终结算修复（街面实机 `180 FPS / 5.6 ms`）。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，145 人、127 人就业、30 栋建筑、幸福度 88%、健康度 94%、5 对伴侣、38 人受教育；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 140 FPS（`7.1 ms`）。

**剩余限制**
- 按确认路线，本次重点实现街面露台入座与门面定制，完整第一人称推门走进商铺室内留待后续精修。
- 尚未进行连续 20～30 分钟真人手玩测试与持续帧率曲线采样；下一步将进入 `02-09 家庭选择与城市记忆`。

## 2026-12-27　第二阶段 02-07：街区、庭院和景观

**可见变化**
- 新增 `src/world/roadStyles.ts` 纯规则与几何模块：定义 8 类路面材质（`boardwalk` 滨水栈道、`pedestrian` 商业步行街、`cobble` 古街石板、`avenue` 别墅林荫、`park_path` 公园小径、`gravel` 乡间碎石、`driveway` 庄园车道、`modern` 现代街道）与 `auto` 环境自适应推断；新增 `planCurveRoadCells`（严格 4 邻接二次贝塞尔弧线，零斜向断层）、`sampleCurveWorldPoints`、`suggestCurveControlPoint` 与 `planFreehandRoadCells` 连续手绘。
- 升级 `CitySimulation` 与 Worker 协议：新增 `CitySimState.roadStyles`（旧档缺省无损迁移为 `{}`，不改动既有手工路）、`placeRoadCells` 与 `setRoadStyleCells`；`demolishAtCell` 与 `undo` 完整保留并恢复被拆街道的材质；`CityWalkPhysics` 放行 4 种新增景观构件的可步行穿行。
- 升级 `src/renderer/textures.ts` 与 `src/renderer/CityRenderer.ts`：为全部 8 类路面生成程序化材质与**四分之一圆弧倒角拐角**（消除生硬 90° 方块弯角）；临河 `boardwalk` 自动生成暖木护栏与灯柱并在紧邻 `waterfront_deck` 或 `plaza_paver` 时自动留口互通；商业步行街沿人行道自动补齐街角花箱；支持直线拖拽、3 击辅助曲线（含样条弧线预览与 `F` 翻转弯向）、按住自由手绘与路面材质刷。
- 新增 `src/renderer/LandscapeMeshBuilder.ts` 与 4 种开局即解锁、零维护费、无需接路的室外构件：`plaza_paver`（广场石板，砖石纹与商业步行街无缝衔接）、`garden_bed`（花坛长椅）、`waterfront_deck`（滨水木栈观景平台）、`courtyard_hedge`（庭院花篱拱门）。
- 升级 `src/ui/BuildToolbar.tsx`：道路面板新增绘制模式（直线 / 辅助曲线 / 自由手绘 / 材质刷）、`锁路 (L)` 与 9 档路面材质色卡栏；景观分类扩充至 5 项。

**实际验证**
- `npm test`：11 个套件共 55 项单测通过（含新增 `tests/streetLandscape.test.ts` 5 项：曲线与自由手绘严格 4 邻接、材质自动推断与显式覆写、曲线撤销/锁路/拆后撤销恢复材质及旧档迁移、4 种庭院构件免接路计费守恒、水域与建筑阻挡校验）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 两套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_street_landscape.mjs`：验证道路工具栏模式与材质色卡、5 项景观按钮、连续滨水商业街曲线与木栈道、观景平台、砖石广场衔接、住宅花篱庭院、推进至第 6 天（24 栋建筑、16 名真实居民、33 段自定义材质、四账户守恒误差 `$0.00`）、存读档材质完全一致。复审 `sl_01_toolbar.png`、`sl_02_aerial.png`、`sl_03_street.png`、`sl_04_courtyard.png` 后修复了 `plaza_paver` 顶层盖板遮挡砖纹、调整 `garden_bed` 基座齐平并去掉了临河木栈道与 `waterfront_deck` 之间的隔断护栏，重新实机复审通过（画面右上角实时显示 `180 FPS / 5.6 ms`）。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，141 人（存读档时刻 142 人）、127 人就业、30 栋建筑、幸福度 89%、健康度 96%、6 对伴侣；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 144 FPS（`6.9 ms`）。

**剩余限制**
- 底层路网拓扑仍基于 8m 网格（通过圆弧贴图与 4 邻接贝塞尔采样实现平滑视觉与连续寻路），暂未引入自由矢量样条路网拓扑。
- 尚未进行连续 20～30 分钟真人手玩测试与持续帧率曲线采样；下一步将进入 `02-08 商业蓝图、混合用途与自主创业`。

## 2026-12-27　第二阶段 02-06：自由创造与生活经营

**可见变化**
- 新增 `GameMode`（`'life_economy' | 'creative'`）及 `CitySimState.gameMode`、`creativeFreeRoads`、`BuildingInstance.builtFree` 与 `FinancialTotals.creativeWaivedConstruction`。旧存档缺省自动迁移为 `'life_economy'`。
- **自由创造模式**：首日解锁全部建筑（含圣光大教堂、高层住宅、科技企业等），放置建筑、铺路、蓝图摆放与室内改造均免除建设预算并记入独立的 `creativeWaivedConstruction`（不扣减公共财政、不向居民或个人账户发钱）。居民仍真实入住、就业、领薪、消费、交税与婚育，四账户守恒误差保持 `$0.00`。
- **防跨模式刷钱保护**：`builtFree` 建筑与 `creativeFreeRoads` 道路在拆除或撤销时严格退款 `$0`（即便切换回「生活经营」模式亦然），撤销会精确冲回 `creativeWaivedConstruction`。
- **单栋自住与经营规则分离**：生活经营模式严格拦截未解锁建筑与超预算蓝图复制；自由创造下空置住宅可直接设为 `self_use`（无需强迫花个人现金购入，但个人产权购入/出租/出售交易仍可选且严格守恒）。单栋自住后顶栏隐藏扩城引导条，独立离路小屋的诊断告警由严重降级为温和提示；自由创造模式不报 `low_treasury` 告警。
- **UI 与交互**：标题页（保留主按钮 `开始建城`）新增「生活经营 / 自由创造」分段切换与规则说明；设置弹窗支持局内切换规则；顶栏展示当前模式徽章与 `全部建筑解锁 / 免建设预算` 状态；建造栏与蓝图库在创造模式下显示 `免费` 且渲染幽灵预览不再误标红；账本弹窗展示 `创造已免建设费` 独立统计。

**实际验证**
- `npm test`：10 个套件共 50 项单测通过（含新增 `tests/gameMode.test.ts` 5 项：创造模式首日全解锁免预算、拆除/撤销/缩减装修/切模式防刷钱、创造模式 6 天真实居民经济与守恒、经营模式拦截锁建筑与超预算蓝图、双模式单栋自住与存读档往返）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 两套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_game_modes.mjs`：验证标题页双模式切换、自由创造首日建造圣光大教堂/自建住宅/联排/工坊/咖啡馆（免建设费 `$5,080`，`treasury` 保持 `$3,800`）、推进至第 7 天真实入住 12 人/就业 10 人/`playerCash` 保持 `$1,200`/守恒误差 `$0.00`、存读档保留创造模式与免建金额、账本展示 `创造已免建设费`；验证生活经营拦截锁定的圣光大教堂、单栋自住运行至第 6 天无强催扩城提示且个人账户 `$840`/公共财政 `$3,745`/守恒误差 `$0.00`。已复审 `gm_title.png`、`gm_creative.png`、`gm_ledger.png`、`gm_life_economy.png` 四张实机截图。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，142 人、127 人就业、30 栋建筑、幸福度 89%、健康度 95%、6 对伴侣；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 111 FPS。

**剩余限制**
- 第一轮 `02-01` 至 `02-06` 已全部达成，尚未进行连续 20～30 分钟真人手玩测试与长时间持续帧率曲线采样。
- 下一步将进入 `02-07 街区、庭院和景观`（连续滨水商业街曲线、锁路与室外生活空间）。

## 2026-12-27　第二阶段 02-05：从街道走进自己的家

**可见变化**
- 新增纯几何共享模块 `src/features/firstPerson/houseWalkGeometry.ts`：统一房屋世界↔局部坐标变换、门厅定位、街边出发点/门内玄关点、外墙与内隔墙门洞分段及真实住户室内站位，供渲染、物理与门厅交互共享。
- 升级 `src/features/firstPerson/CityWalkPhysics.ts`：对可进入住宅（`house_custom` 或带 `customDesign` 的住宅）不再生成实心方块，而是按精确几何生成抬升 `0.18m` 地板台阶（`enableAutostep` 丝滑上阶）、留出前门洞的外墙实心段、留出卧室门洞的内隔墙实心段及非可行走家具的旋转 OBB 碰撞体；支持 `syncGeometry()` 与 `teleport()` 在移房、装修保存与读档后原地重建碰撞。
- 升级 `src/renderer/HouseMeshBuilder.ts`：玻璃材质补上 `depthWrite: false` 确保窗外城市通透无遮挡；前门暴露 `setDoorOpen(0..1)` 向内平滑推开约 80°；柔和室内暖光改为按需创建、离开立即 `dispose()`（`setInteriorLightsActive` / `getInteriorLightsCount`），并下调灯高及微弱天花板漫反射消除过曝圆斑、增强暖白砖缝纹理。
- 升级 `src/renderer/StreetResidents.ts`：新增 `setIndoorOverrides()`，进入/靠近住宅时展示此刻真正处于 `home_rest` 的本户居民（保留真实外观与站位，出门上班即回街道 Buffers，零虚假 NPC）。
- 升级 `src/renderer/CityRenderer.ts`、`src/game/GameController.ts`、`src/game/useGameStore.ts`、`src/ui/InspectorDrawer.tsx` 与 `src/ui/FirstPersonHud.tsx`：住宅详情面板新增「从街边走进这个家」直达按钮；漫游靠近门口自动开门亮灯并提示 `E` 进出家门与当前在家住户人数；移房或读档替换后自动同步玩家与碰撞体，退出俯视或进教堂时统一回收灯光与门状态。

**实际验证**
- `npm test`：9 个套件共 45 项单测通过（含新增 `tests/houseWalk.test.ts` 5 项：任意旋转坐标互逆、外墙/内墙门洞分段、安全落点与邻近检测、住户室内防重叠站位、以及 Rapier 3D 胶囊体真实穿门/撞墙/移房旋转 25° 同步测试）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 三套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_walk_home.mjs`：验证街边出生（`totalInteriorLights: 0`）、真实按 `W` 迈上门廊穿过敞开前门（`insideHouseId: 1`, `activeDoorOpen: 1`, `totalInteriorLights: 3`, `pos.y: 1.83`）、硬顶西墙不穿模、连续往返 3 次与退回俯视后 `totalInteriorLights: 0`（零泄漏）、移房旋转 25° + 保存 + 重载页面 + 读档 + 重新入室（`indoorResidentCount: 1` 真实在家住户出现）。复审 `walk_home_street.png`、`walk_home_interior_window.png`（透过北窗清晰看见对门独栋住宅、花箱、树木与街道）、`walk_home_reloaded.png` 并据此完成天花板柔光、砖缝清晰度、街边视角与住户站位打磨。
  - `node tests/e2e_house_editor.mjs`：住宅编辑工作台与保存回归通过（178 FPS，`WebGPU · nvidia`）。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，143 人、127 人就业、30 栋建筑、幸福度 88%、健康度 94%、5 对伴侣；街道漫游、教堂重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 154 FPS。

**剩余限制**
- 室内坐下休息、推窗开关与阳台自由走动属于后续室内生活细节精修；普通预制 `house_detached` 需经过一次「编辑户型与装修」生成 `customDesign` 后才会变成可进入室内。
- 本次未做连续 20～30 分钟真人手玩测试与持续帧率曲线采样。

## 2026-12-27　第二阶段 02-04：自住、出租、出售与家庭选房

**可见变化**
- 新增纯数据与规则模块 `src/simulation/realEstate.ts`：建立多因子市场估值（地块基准地价、晴岚河景、面积/卧室/床位/屋顶、装修与采光、学校书香/医疗/安静/商业区位、房龄折旧、全城供需修正），明确区分建设造价、市场估值、挂牌价、建议日租与实际成交价；校准建议日租至真实居民净收入水平（`estimatedValue × 0.022`）。
- 严格分离玩家个人账户（`playerCash`，起始 `$1,200`）与公共财政（`treasury`），并扩展 `checkMoneyConservation()` 为四账户守恒（公共财政 + 个人账户 + 居民总财富 + 商户经营资金）；旧存档缺省字段自动无损迁移（零守恒误差）。
- 新增产权与交易命令（`acquirePropertyForPlayer` / `setPropertyMode` / `updatePropertyPrice`）与可追溯交易流水 `propertyTransactions`：支持购入产权（`playerCash -> treasury`）、设为自住（排除外人且无租金）、挂牌出租（空置严格 `$0` 收益、超预算看房拒租并记录 `lastDecisionNote`、入住按日扣租并缴纳 10% 租赁税）、挂牌出售（成交过户收 5% 过户税并保护居民私人产权）。蓝图放置绝不复制产权、租客或收益历史；移房保留产权与租约。
- 新增 `src/ui/PropertyLedgerModal.tsx`（含顶栏「个人账户」独立入口与住宅详情面板「房产与经营 / 加入对比」）：提供「同图两地 / 同地两户型」并排估值差价明细、四类家庭原型（应届青年/有孩家庭/退休长者/文艺学者）预算与入选/拒绝原因、四账户余额卡片与交易流水表。复审实机截图后修复了展开底部建筑栏时详情抽屉重叠、对比表负号格式（`-$150`）与河景加成标签文案。

**实际验证**
- `npm test`：8 个套件共 40 项单测通过（含新增 `tests/realEstate.test.ts` 5 项：同图两地河景与区位差价、同地 1 室 vs 2 室家庭选房理由、高租空置零收益与拒租原因及降租收租含税、自住排除与成交过户及私人产权保护、移房与存读档及旧档无损迁移）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 三套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_real_estate.mjs`：验证购入产权分账（`$980` 个人 / `$1,320` 财政，误差 `$0.00`）、`$99/日` 空置零收益且记录 `新住户看房后放弃：租金 $99/日 高于预算 $16/日`、降价 `$8/日` 后入住收租（累计 `$24`，个人净增 `$21.6`，误差 `$0.00`）、`$150` 挂牌成交过户与 5% 过户税、对比与账本弹窗、存读档一致；复审 `re_01_inspector.png`、`re_02_compare.png`、`re_03_ledger.png`。
  - `node tests/e2e_blueprints.mjs`：蓝图跨档复用、镜像与删图无损重载回归通过。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，142 人、127 人就业、30 栋建筑、幸福度 89%、健康度 96%、6 对伴侣；街道漫游、教堂重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 158 FPS。

**剩余限制**
- 居民暂未实现自主用个人预算添置室内家具（计划随 `02-09` 家庭与城市记忆深化）；普通住宅从街道实时推门步入室内属于下一步 `02-05`。
- 本次未做连续 20～30 分钟真人手玩测试与持续帧率曲线采样。

## 2026-12-27　第二阶段 02-03：个人蓝图库

**可见变化**
- 新增 `src/house/blueprintTypes.ts`、`src/house/houseTransforms.ts` 与 `src/persistence/blueprintStore.ts`：独立于城市存档的本地 IndexedDB 蓝图库（`living_city_blueprints`，含 `localStorage` 回退），只保存版本化户型与装修设计数据，不复制住户、现金、产权或历史。自动生成确定性 SVG 平面缩略图、装修档次、卧室床位与诚实材料造价（精简蓝图以基础造价 50% 托底，杜绝负数/免费刷钱）。
- 新增 `mirrorHouseDesign`（支持 X 左右 / Z 前后镜像并保持入户门洞与校验通过）、`computeBlueprintPlacementCost` 与配色变体预览。城市 `BuildingInstance` 记录 `sourceBlueprintId` / `sourceBlueprintName` 来源标记，独立克隆 `customDesign`；单栋改造不影响原图与邻居；修复了撤销蓝图摆放时原先按基础造价而非 `action.refund` 退款的问题。
- 新增 `src/ui/BlueprintLibraryModal.tsx`（快捷键 `K`、顶栏角标入口、住宅面板卡片入口），并在 `HouseEditorModal` 与 `InspectorDrawer` 新增「存为蓝图」入口；支持重命名、另存副本、带确认删除、镜像与批量连续摆放（选择蓝图后自动收起建筑卡片面板以便开阔布景，并提供原色/暖阳北欧/法式乡村/现代暖木一键配色切换与实时 3D 幽灵预览）。

**实际验证**
- `npm test`：7 个套件共 35 项单测通过（含新增 `tests/blueprint.test.ts` 5 项：元数据与缩略图无实例字段泄漏、X/Z 双向镜像与双镜像还原、精简蓝图成本托底、跨新存档复用两栋 + 撤销精准退款 + 单栋编辑隔离 + 删图重载无损、非法堵门蓝图拒绝放置）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 三套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_blueprints.mjs`：在旧城装修保存「晴岚法式双卧宅」（`v1`，`mansard`，`$395`），开新存档验证蓝图跨存档可见、通过弹窗进入批量摆放、并排建造原版与镜像两栋（按 `$395×2` 精确扣费）、单独改造 #1 为红砖平顶 `11.25m` 不影响 #2 与蓝图原件、通过弹窗移除蓝图后重载旧城存档两栋建筑与来源标记均完整无损；复审并修复了工具栏与 Toast 重叠问题，重新核对 `bp_01`～`bp_05` 截图。
  - `node tests/e2e_house_editor.mjs`：自建住宅编辑、任意朝向与存读档回归通过（161 FPS）。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，142 人、127 人就业、30 栋建筑、幸福度 89%、健康度 95%、6 对伴侣；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 106 FPS。

**剩余限制**
- 本次未做连续 20～30 分钟真人手玩测试与持续帧率曲线采样。
- 自住/出租/出售与家庭选房属于下一步 `02-04`；跨平台导入导出与创意工坊按计划留待后续。

## 2026-12-27　第二阶段 02-02：可编辑住宅与室内装修

**可见变化**
- 新增 `house_custom`「自建住宅」（开局即解锁，2×2 地块含庭院铺装与绿篱），并支持对既有 `house_detached` 进入户型与装修编辑。放置与移动支持任意角度朝向 `yawDeg`（工具栏 `-15° / +15°`、`Q / E / Shift+R` 调节，街道 Rapier 碰撞体同步按 `yawDeg` 旋转）。
- 新增 `src/content/furniture.ts`、`src/house/houseTypes.ts`、`src/house/housePresets.ts`、`src/house/houseValidation.ts` 纯数据内核：支持 4 类屋顶（人字坡顶/四坡屋顶/现代平顶/法式折坡）、外墙/屋顶/内墙/地板材质切换、3 套一键配色风格、16 种家具与床位驱动真实住宅容量（`getEffectiveHousingCap`）、装修差价诚实入账（新增按材料价扣费，拆除按 50% 回收防刷钱）与原子撤销。
- 新增 `src/renderer/HouseMeshBuilder.ts` 参数化 3D 构建器（真实挖空门窗洞口、透景窗玻璃、内隔墙门洞与过梁、切顶/透视/屋顶模式、室内暖光灯具与 `dispose()` 回收）及 `CityRenderer` 的 `house_editor` 实时模式（在城市真实位置编辑，人眼预览可直接透过窗户看到真实城市、树木与远山）。
- 新增 `src/ui/HouseEditorModal.tsx` 建筑与装修工作台：支持 3/4 立体 / 平面俯视 / 人眼预览切换、右侧交互式 2D SVG 平面图（拖拽四边圆点拉墙改尺寸、拖拽家具、手画内隔墙、实时绿色/红色入户门净空保护区），以及 `0.25m` 网格可达性校验——家具重叠、越界、堵死入户门或卧室无门时标红提示原因并阻止保存。

**实际验证**
- `npm test`：6 个套件共 30 项单测通过（含新增 `tests/houseDesign.test.ts` 6 项：默认布局与床位容量、家具堵门拦截、重叠与越界拦截、封死卧室无门检测、任意朝向与编辑设计存读档及原子撤销、门洞通行与实墙碰撞）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 四套 E2E 全通过，零控制台错误、零页面异常、零失败请求：
  - `node tests/e2e_house_editor.mjs`：验证 `32°` 任意朝向摆放与免费自动接路、UI 打开工作台、切换法式折坡与法式乡村配色、快速隔出卧室、拦截堵死入户门布局、人眼室内窗景预览、IndexedDB 存读档后保留 `48°` / `10.5m` / `3 床` / `mansard` 且仍可重新编辑；核对了 5 张实机截图（`house_01`～`house_05`）。
  - `node tests/e2e_auto_road.mjs`：自动接路与移房回归通过。
  - `node tests/e2e_verify.mjs`：63 天、70 人、20 栋建筑、`2560×1440` NVIDIA WebGPU 单次采样 99 FPS。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，140 人、127 人就业、30 栋建筑、幸福度 89%、健康度 94%、6 对伴侣；街道漫游、教堂重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 78 FPS。

**剩余限制**
- 个人蓝图库与跨存档复用属于下一步 `02-03`；普通住宅居民尚未实现从街道实时推门步入自己装修的室内（计划于 `02-05` 完成）；尚未进行连续 20～30 分钟真人手玩测试与持续帧率曲线采样。
- 本次复审中将默认挂画移离北窗正中，并回调了室内点光源强度以保留柔和墙面明暗过渡。

## 2026-12-27　第二阶段 02-01：先摆房、免费接路和移房

**可见变化**
- 新建城市默认直接进入住宅工具并开启「自动接路」，开局顶部引导调整为先摆住宅（自动免费接路），无需先选道路工具。
- 新增 `src/world/autoRoad.ts` 纯规划模块，在摆房与移房时实时预览将免费新增（青绿）、保留（浅蓝）和清理（珊瑚红）的路段与入口信标；河岸、建筑与边界阻挡时报告原因且不跨水或穿楼假连通。
- 选中建筑新增「移动位置（免费改路 · M）」按钮。移动保留建筑身份、等级、资金、住户、员工与历史，只清理不再被任何其他建筑共用的旧自动支路，并同步平移静止居民与重规划通勤居民路径。
- 新增道路来源标记 `roadSources`（`external` / `manual` / `auto`，旧档缺省一律按 `manual` 保护）与玩家锁路 `lockedRoads`（工具栏「锁路 · L」及金色菱框可视化）。自动支路免费生成且手拆返还 `$0`，杜绝刷钱。
- 撤销栈支持 `remove_building` 与 `move_building` 的原子复合逆转：只恢复房屋位置/朝向和受影响的自动路，不回滚其后发生的工资、税务与人生事件。右键单击或 Esc 可取消当前工具。

**实际验证**
- `npm test`：5 个套件共 24 项单测通过（含新增 `tests/autoRoad.test.ts` 7 项：免费自动接路与入住、移房清理旧支路并保留住户、共用支路保留、手工/锁路/旧档未知来源保护、河岸阻挡提示、撤销不回滚后续工资/人口、防刷钱与存读档来源保留）。
- `npm run build`：`tsc --noEmit && vite build` 通过。
- 后台外部 Chrome WebGPU 三套 E2E 全通过，零控制台错误与页面异常：
  - `node tests/e2e_auto_road.mjs`：验证自动接路预览与入住、共用支路保留、点击 UI「移动位置」三色差异预览、Esc 取消、免费移房、锁路金框、存读档保留来源与锁路、撤销清理，并核对了 4 张实机截图（`auto_01`～`auto_04`）。
  - `node tests/e2e_verify.mjs`：63 天、70 人、20 栋建筑、教堂地标放置、存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 111 FPS。
  - `node tests/e2e_full_plan.mjs`：第 42 天解锁全部六级，140 人、127 人就业、30 栋建筑、幸福度 89%、健康度 94%、6 对伴侣；街道漫游、教堂退出重入与 v2 存读档一致；`2560×1440` NVIDIA WebGPU 单次采样 87 FPS。

**剩余限制**
- 本次未做连续 20～30 分钟真人手玩测试与长时间持续帧率曲线采样。
- 移动建筑暂不允许直接覆盖旧自动支路自身；任意朝向与可编辑室内装修属于下一步 `02-02`。

## 2026-12-27　第二阶段启动

开发重心转向住宅设计、居民生活与亲自入住。首批 02-01 至 02-06 从自动接路开始。此次只调整规划和文档，游戏仍是第一阶段版本。新目标尚无完成度估计。

第一阶段以文档提交 `8b09fcb` 和游戏提交 `dce4491` 为交接点。保留[原始要求](archive/PROJECT_CHARTER.md)、[实现矩阵](archive/PRODUCT_DESIGN.md)、[六个方向的估计与 01-01 至 01-08](archive/ROADMAP.md)。原估计 60%～65%，没有宣称全部验收。未完工作在[新计划](ROADMAP.md)中逐项说明去向。

## 2026-12-27　第一阶段综合复核

游戏版本 [dce4491](https://github.com/marcxvii/LivingCity/commit/dce4491)。原构想中的六项工作统一归入第一阶段。首个社区切片估计完成 90%～95%，第一阶段整体估计 60%～65%。这是一次体验评估，两个数字范围不同，不相加。未估算整个项目。

- 构建及 17 项单测通过。[策略测试](../tests/simulation.test.ts)在同一种子下比较八天后的均衡建设与只建住宅。前者人口、幸福度、净收入更高，失业率更低。
- 后台外部 Chrome 运行[全流程脚本](../tests/e2e_full_plan.mjs)，第 42 天解锁游戏内全部六级。142 人，127 人就业，30 栋建筑，幸福度 89%。核对了存读档前后的人口、建筑数、财政和政策数量，街道漫游及教堂退出重入通过。脚本直接推进模拟时间，未验证真人节奏。
- NVIDIA WebGPU 在 2560×1440 暂停全景下单次采样 73 FPS，487 次绘制。未证明持续运行稳定 60 FPS。对照了参考图与游戏截图，商业街活力、成片街区和地表层次仍有差距，未单独听验教堂音频。

## 第一阶段早期记录

以下沿用原始记录的顺序及当时数据。各轮城市状态、测试数量和采样条件不同，不据此推断性能趋势。

### 街道居民更新验证

构建和 13 项单测通过。后台外部 Chrome 的两套 E2E 均通过，另用实际通勤居民核对了点击选中与近景外观。全流程脚本等待 Worker 确认暂停后再比对存读档。

NVIDIA WebGPU 在 2560×1440 下，小城采样 76 FPS，更新后完整城市两次采样为 45、47 FPS。同机旧版完整城市采样 40 FPS。各次城市状态有差异，单次采样不能证明性能提升，完整城市稳定 60 FPS 仍待优化。

### 四栋建筑首轮精修验证

四个 GLB 合计从 442 个网格降至 63 个，三角面从 38,456 增至 46,212，文件合计增加约 223 KB。均在原有 16×16 米地块内。网格数是资产统计，不等同于整城绘制次数。

构建、13 项单测和后台外部 Chrome 的两套 E2E 通过。全流程临时增加了近景截图，最终存读档一致（148 人、30 栋建筑），街道漫游、教堂重入正常。NVIDIA WebGPU 在 2560×1440 下两轮满城采样为 97、113 FPS，不能据此推断长期稳定帧率。

### 低层住宅和商铺首轮精修验证

核对了独栋、联排、别墅、便利店、咖啡馆、书店、餐馆和超市的游戏内近景。修正两处越界树冠后，八个 GLB 均在地块范围内。按材质合并后，网格合计从 637 个降至 132 个，三角面从 52,272 增至 56,932，文件合计增加约 226 KB。

构建、13 项单测和后台外部 Chrome 两套 E2E 通过。全流程脚本的临时副本在性能采样后追加近景检查。存读档核对通过（146 人、30 栋建筑），街道漫游和教堂重入正常。NVIDIA WebGPU 在 2560×1440 下暂停时全城采样为 121 FPS，不能代表持续运行帧率。

### 晴岚河首轮精修验证

后台外部 Chrome 核对了桥身、浅滩花丛和远端河谷。桥仍是景观，未接入通勤寻路或第一人称桥面碰撞。建造规则不变，新增测试检查两端河床收口，以及岸边石块、灌木和花朵避开可建格与桥身。

构建、15 项单测和两套 E2E 通过。存读档一致（146 人、30 栋建筑），街道漫游和教堂重入正常。NVIDIA WebGPU 在 2560×1440 下暂停时全城采样为 82 FPS，未验证长时间持续帧率。

### 俯视操作与远山林带验证

鼠标移到画面四边或角落可平移，越靠边越快。左键单击保留选取、放置和拆除，拖动旋转。铺路时左键仍画道路，右键可旋转。中键平移和键盘操作保留。

构建、15 项单测、两套后台外部 Chrome E2E 和开发页交互检查通过。核对了旋转后的四边与右下角方向、移回中央停止、滚轮缩放、拖回原点不误建、铺路和单击放房。已查看全城日景的远山层次。全流程存读档一致（146 人、30 栋建筑），街道漫游和教堂重入通过。NVIDIA WebGPU 在 2560×1440 暂停全城采样 117 FPS，未测长时间持续帧率。

### 三家商铺临街细节验证

后台外部 Chrome 核对了咖啡馆的分色遮阳伞和入口台阶、餐馆的花藤廊架与桌椅、书店的书本招牌和门前陈列。三处均为静态布景，居民尚无入座动作。三个 GLB 仍在原地块内，合计增加约 301 KB，三角面从 19,752 增至 27,222。

构建、15 项单测、基础 E2E 和全流程 E2E 通过。全流程脚本在性能采样后临时追加三张近景截图。存读档一致（146 人、30 栋建筑），街道漫游和教堂重入正常。NVIDIA WebGPU 在 2560×1440 暂停全城采样为 102 FPS，未测持续运行帧率。

### 街道步行与时间速度

**已达成** 普通步速为每秒 1.22 至 1.50 米，公交加成仍单独计算。居民从实际所在建筑出发，沿街道两侧步行。目的地拆除或商店无法交易时，居民步行返家。1 倍速下一天为 14 分 24 秒，新增 20 倍快进可按原先每 43.2 秒一天的节奏发展。

构建与 17 项单测通过。后台外部 Chrome 通过两套 E2E，完整城市在 NVIDIA WebGPU 下以 2560×1440 运行，本次采样 77 FPS。另跑 `node tests/e2e_walking.mjs`，跟踪一名通勤居民 4 秒，实测约 1.26 米/秒，暂停后无漂移。核对了近景人行道位置。

**待精修** 交叉口避让、快进时脚步贴地和新时间比例下的长周期手玩平衡。
