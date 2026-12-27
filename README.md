# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-01 已达成，准备推进 02-02

**2026-12-27　首批玩法「先摆房、免费接路和移房」已完成并通过验证。** 新阶段整体完成度待后续更多玩法落地后评估。第一阶段原始构想的 60%～65% 仅作历史参考。

| 现在能玩 | 下一步 02-02 | 第一轮最终要能做到 |
| --- | --- | --- |
| 直接摆房自动免费接路、移房保留住户与三色差异预览、锁路保护、观察居民、街道漫游、进入圣光大教堂 | 任意朝向放置可编辑住宅，拉墙改屋顶、分卧室、摆家具 | 装修湖边的家，存成蓝图，复制一栋租给真实家庭，再走回自己家看窗外 |

**最近变化**　新增纯函数自动接路规划、免费移房与原子撤销、道路来源追踪与锁路保护（旧档默认按手工路保护）。新游戏默认直接落在住宅工具并开启自动接路。蓝图与普通住宅室内仍待开发。

**验证边界**　通过 24 项单测、生产构建与三套后台 Chrome WebGPU E2E（含 02-01 专属截图核验）。全城 140 人、30 栋建筑下 2K NVIDIA WebGPU 单次采样 87 FPS。真人连续试玩节奏与持续运行帧率仍需实测。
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
