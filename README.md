# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-06 已达成（第一轮 02-01～02-06 全部完成），准备推进 02-07

**2026-12-27　「自由创造与生活经营」已完成并通过验证。** 第一轮「从空地到回家」（02-01 至 02-06）已全部打通，可完整串联建房、装修、存蓝图、复制、出租/自住、回家与双模式切换。新阶段整体完成度待后续更多玩法落地后评估。

| 现在能玩 | 下一步 02-07 | 第一轮最终要能做到 |
| --- | --- | --- |
| 标题页与设置内自由切换「生活经营」/「自由创造」双模式、免预算全解锁建城（仍保持真实居民经济与四账户守恒误差 `$0.00`）、单栋自住不被扩城目标卡住、自动免费接路、任意朝向装修、跨档蓝图复用、私人产权与选房账本、从街边推门回家与圣光大教堂 | 街区、庭院和景观：从一条连续滨水商业街验证曲线、锁路、辅助与手绘，给房子留出可用的室外空间 | 装修湖边的家，存成蓝图，复制一栋租给真实家庭，再走回自己家看窗外（已达成） |

**最近变化**　新增 `GameMode`（`'life_economy' | 'creative'`）与免建成本独立记账 `creativeWaivedConstruction`；为建筑与道路增加 `builtFree` / `creativeFreeRoads` 防跨模式拆路拆楼刷钱保护（免费建项拆除与撤销均严格退款 `$0`）；标题页与设置弹窗新增双模式选择/切换，顶栏、建造栏、蓝图库与账本同步展示模式状态与免建金额；单栋 `self_use` 自住隐藏强制扩城引导并降低独立小屋断路告警级别。

**验证边界**　通过 50 项单测（含新增 `tests/gameMode.test.ts` 5 项）、生产构建与两套后台 Chrome WebGPU E2E（`e2e_game_modes` 双模式全程与存读档 + `e2e_full_plan` 第 42 天 142 人全六级回归，2K NVIDIA WebGPU 单次采样 111 FPS）及 4 张实机截图复审（`gm_title`、`gm_creative`、`gm_ledger`、`gm_life_economy`）。连续 20～30 分钟真人手玩节奏与持续帧率曲线仍需实测。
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
