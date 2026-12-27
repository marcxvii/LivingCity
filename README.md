# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-08 已达成（商业蓝图、街角混合楼与自主创业上线），准备推进 02-09

**2026-12-27　「商业蓝图、混合用途与自主创业」已完成并通过验证。** 在街区与景观（02-07）基础上，补齐了 `mixed_shophouse`「街角混合楼」（一楼商铺+楼上 6 人公寓）、门面与露天座位定制及跨档商业蓝图库、居民用真实积蓄自主创业/盈利分红/家族接手，以及真实 `shopping` 顾客露台入座与繁荣/冷清状态对比。

| 现在能玩 | 下一步 02-09 | 本阶段近期里程碑 |
| --- | --- | --- |
| 街角混合楼、5 套门面主题与 2～8 座露天露台、商业蓝图跨档复用、居民积蓄自主创业/分红/家族接手、个人扶持注资与近 7 日营收对比、真实顾客露台入座、直线/曲线/自由手绘/8 类路面材质、庭院景观、双模式、自动免费接路、室内装修、个人住宅蓝图、房产选房账本、推门回家与圣光大教堂 | 家庭选择与城市记忆：回访同一蓝图下的两个家庭，看到愿望、家具与几代人留下的不同痕迹 | 商业蓝图、混合用途与自主创业闭环（02-08 已达成） |

**最近变化**　新增 `src/content/commercial.ts`（5 套主题、招牌/遮阳棚/外墙色板、`outdoorSeats` 2～8 座驱动客流上限与 SVG 门面预览）、`src/persistence/commercialBlueprintStore.ts`（独立本地商业蓝图库）与 `src/simulation/commerce.ts`（真实积蓄创业门槛、家族/挚友继承接手、盈余分红与中文经营原因）；在 `src/content/buildings.ts` 新增开局即解锁的 `mixed_shophouse`；`CitySimulation` 支持 `updateCommercialDesign`、`recruitEntrepreneurForShop`、`playerInjectShopCapital`、自动/单店招商开关，并将 `daysUnprofitable` 判定移至日终 24 小时结算以修正漏计晚间营收的问题；新增 `src/renderer/CommercialMeshBuilder.ts`（条纹雨棚、木质招牌、老虎窗、双门厅与露天遮阳伞桌椅）、`StreetResidents` 真实 `shopping` 顾客坐姿、`CommercialEditorModal.tsx`、`BlueprintLibraryModal`「商业蓝图」页签及 `InspectorDrawer` 7 日营收柱状图与创业操作面板。

**验证边界**　通过 60 项单测（含新增 `tests/commerce.test.ts` 5 项）、生产构建与两套后台 Chrome WebGPU E2E（`e2e_commerce` 第 9 天 39 人、店主真实实投/分红、繁荣与吃紧店铺并存、守恒误差 `$0.00`、商业蓝图保存与存读档一致 + `e2e_full_plan` 第 42 天 145 人全六级回归，`2560×1440` NVIDIA WebGPU 单次采样 140 FPS）及实机截图复审打磨。完整第一人称推门走进商铺室内按约定留待后续精修；连续 20～30 分钟真人手玩节奏仍需实测。
<!-- progress:end -->

## 运行当前浏览器版

本地 PC 单机。安装依赖并启动后打开 <http://127.0.0.1:5178>。

```bash
npm install --legacy-peer-deps
npm run dev
```

当前版本仍需手动铺路。先沿道路放住宅和工坊，观察入住与通勤，再开店、建公园或切换漫游。

## 操作方式
- **平移视野**：鼠标移到画面边缘、`中键按住拖拽`，或 `WASD` / 方向键。
- **旋转 / 缩放**：左键拖动旋转，铺路时改用右键拖动，鼠标滚轮缩放。
- **建设与时间**：`1–6` 切换分类，`R` 旋转建筑，`B` 拆除，`Space` 暂停/继续，`Ctrl+Z` 撤销，`Esc` 退出当前工具或第一人称模式；`E` 在圣光大教堂内交互（静坐/点烛/拜访瑟琳）。

<details>
<summary>开发、测试与历史资料</summary>

- [Agent 接手规范](AGENTS.md) · [架构与迁移](docs/ARCHITECTURE.md) · [看板维护](docs/PROGRESS_GUIDE.md)
- [美术规范](docs/ART_DIRECTION.md) · [参考图](docs/references/README.md) · [资产许可](docs/ASSET_LICENSES.md) · [教堂迁移](docs/CATHEDRAL_MIGRATION_PLAN.md)
- [第一阶段原始总纲](docs/archive/PROJECT_CHARTER.md) · [已有玩法](docs/archive/PRODUCT_DESIGN.md) · [原进度与遗留项](docs/archive/ROADMAP.md)

```bash
npm test
npm run build
npm run test:e2e
node tests/e2e_full_plan.mjs
```

</details>
