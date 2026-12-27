# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-10 已达成（四季、城市特色与公共活动上线），第二阶段 10 项核心闭环全部落地

**2026-12-27　「四季、城市特色与公共活动」已完成并通过验证。** 在家庭选择与城市记忆（02-09）基础上，补齐了 6 日/季（24 日/年）动态四季轮回与拍照锁定、春樱/夏萤/秋枫/冬雪氛围粒子与地形/林木色盘切换、四季公共活动（春集市/夏音乐会/秋艺术展/冬灯节）真实居民到场与第一人称现场参与、4 项可投资城市特色（上限 2 项，含每日维护与真实估值/游客/进修加成）以及 3 座大型地标项目（「晴岚大学堂」「湖畔美术馆」「星河音乐厅」）。

| 现在能玩 | 下一步 | 本阶段里程碑 |
| --- | --- | --- |
| 四季轮回与拍照锁季、四季公共庆典与第一人称现场参与、4 项城市特色投资、3 座大型地标项目、记忆相册（多代家谱/同图双宅回访/编年史）、住户实资自添家具与历史保留保护、街角混合楼与商业蓝图、曲线/手绘/8 类路面材质与庭院景观、双模式、自动免费接路、室内装修、个人住宅蓝图、房产选房账本、推门回家与圣光大教堂 | 连续 20～30 分钟真人手玩测试与持续帧率/包体/2K 全城 DrawCall 性能精修 | 第二阶段 02-01 至 02-10 已全部达成 |

**最近变化**　新增 `src/content/seasonsAndCivic.ts` 与 `src/simulation/seasonsAndCivic.ts`（6 日/季日历与拍照锁季、4 季庆典自动/手动举办、真实到场计费与四账户守恒、4 项城市特色修正与场地匹配）；`src/content/buildings.ts` 新增 `project_university` / `project_museum` / `project_concert_hall` 三座大型项目并接入 `realEstate.ts` 周边估值与历史保留特色加成；新增 `src/renderer/LandmarkMeshBuilder.ts`（flush 山墙屋顶钟楼学苑、列柱采光穹顶美术馆、统一缩放组铜绿肋拱音乐厅）与 `src/renderer/SeasonVisuals.ts`（柔和立体花瓣/萤火/落叶/雪花粒子场及按活动类型动态挂载/释放的集市摊位、音乐舞台、画架长廊与灯节祈愿树）；新增 `src/ui/SeasonFestivalModal.tsx`（快捷键 `V`，含「四季与公共活动 / 城市特色 / 大型项目」三页签），并在 `TopHud`、`Modals`、`InspectorDrawer` 补齐入口与第一人称直达按钮；修复了 `enterCathedralInterior` / `returnToCityMode` 误触发氛围对象 `dispose()` 的生命周期问题。

**验证边界**　通过 14 个套件共 70 项单测（含新增 `tests/seasonsAndCivic.test.ts` 5 项）、生产构建与两套后台 Chrome WebGPU E2E（`e2e_seasons_civic` 自由创造下 3 座大型项目、2 项特色、春集市真实到场 20 人/消费 `$160`/游客 `$167`、冬灯节第一人称现场、守恒误差 `$0.00`、存读档完全一致，实机 `126～128 FPS` + `e2e_full_plan` 第 36 天 143 人全六级回归，`2560×1440` NVIDIA WebGPU 实测 `55 FPS / 18.3 ms / drawCalls 533`）及 5 张实机截图复审打磨。连续 20～30 分钟真人手玩节奏与 2K 满城 DrawCall 优化仍待后续实测精修。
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
