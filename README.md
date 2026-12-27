# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-02 已达成，准备推进 02-03

**2026-12-27　「可编辑住宅与室内装修」已完成并通过验证。** 新阶段整体完成度待后续更多玩法落地后评估。第一阶段原始构想的 60%～65% 仅作历史参考。

| 现在能玩 | 下一步 02-03 | 第一轮最终要能做到 |
| --- | --- | --- |
| 直接摆房自动免费接路、任意朝向摆放自建住宅、拉墙改四类屋顶、分隔卧室并摆 16 种家具、阻挡入口校验、平面与人眼室内窗景预览、观察居民、街道漫游、进入圣光大教堂 | 个人蓝图库：跨存档复用住宅设计、改单栋不影响原图与邻居、删图库不损旧城 | 装修湖边的家，存成蓝图，复制一栋租给真实家庭，再走回自己家看窗外 |

**最近变化**　新增 `house_custom`「自建住宅」（同时支持编辑既有 `house_detached`）、任意角度朝向 `yawDeg`、`HouseDesign` 纯数据户型与 16 种家具目录、0.25m 网格入户通行与重叠校验、参数化 3D 外墙门窗洞口/四类屋顶/室内暖光渲染、以及实时双向同步的 2D SVG 平面图与人眼预览工作台。蓝图库与房东租赁经营仍待开发。

**验证边界**　通过 30 项单测、生产构建与四套后台 Chrome WebGPU E2E（含 `e2e_house_editor` 实机截图复审）。全城 140 人、30 栋建筑下 2K NVIDIA WebGPU 单次采样 78 FPS。真人连续试玩节奏与持续运行帧率仍需实测。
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
