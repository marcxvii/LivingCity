# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-07 已达成（滨水商业街曲线、8 类路面材质与庭院景观上线），准备推进 02-08

**2026-12-27　「街区、庭院和景观」已完成并通过验证。** 在第一轮「从空地到回家」（02-01～02-06）基础上，补齐了辅助曲线与自由手绘铺路、8 类环境自适应路面材质（含圆弧拐角、滨水木栈道与护栏、商业街花箱）、材质刷与 4 种可步行庭院/滨水景观构件，让房子拥有可用的室外生活空间。

| 现在能玩 | 下一步 02-08 | 本阶段近期里程碑 |
| --- | --- | --- |
| 直线/辅助曲线/自由手绘/材质刷铺路、锁路保护、9 档路面材质（自动+8 种手选）、滨水木栈道与观景平台、连续商业步行街与砖石广场铺装、花坛长椅与庭院花篱拱门、双模式、自动免费接路、室内装修、个人蓝图、房产选房账本、推门回家与圣光大教堂 | 商业蓝图、混合用途与自主创业：跟随顾客入座、消费、离开，对比真实客流恢复与持续缺客的店铺 | 街区、庭院与滨水商业街自然衔接（02-07 已达成） |

**最近变化**　新增 `src/world/roadStyles.ts`（`RoadStyleId` 8 类材质与 `auto` 环境自适应、`planCurveRoadCells` 严格 4 邻接二次贝塞尔曲线与 `planFreehandRoadCells` 连续手绘）；扩展 `CitySimState.roadStyles` 与 `placeRoadCells` / `setRoadStyleCells`（支持撤销恢复材质与旧档无损迁移）；`textures.ts` 升级 8 类程序化路面贴图与四分之一圆弧倒角拐角，新增 `LandscapeMeshBuilder.ts` 与 `plaza_paver` / `garden_bed` / `waterfront_deck` / `courtyard_hedge` 4 种开局即解锁、可步行、无需接路的室外构件；`CityRenderer` 自动为临河木栈道生成护栏与灯柱（遇观景平台或广场自动留口互通）并在商业步行街补齐街角花箱；`BuildToolbar` 新增绘制模式与路面材质切换栏。

**验证边界**　通过 55 项单测（含新增 `tests/streetLandscape.test.ts` 5 项）、生产构建与两套后台 Chrome WebGPU E2E（`e2e_street_landscape` 24 栋建筑/16 居民/33 段自定义材质/守恒误差 `$0.00`/存读档一致 + `e2e_full_plan` 第 42 天 141 人全六级回归，`2560×1440` NVIDIA WebGPU 单次采样 144 FPS）及 4 张实机截图复审打磨。连续 20～30 分钟真人手玩节奏与持续帧率曲线仍需实测。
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
