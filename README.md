# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-11 技术修复已落地（待真人手玩）

**2026-12-27　02-11 已完成帧耗时真实统计、家庭迁居与旧租约清理、日历与成长换算说明。** 仍保留待验证标记，等待连续 20～30 分钟真人手玩记录。

| 已经能玩 | 当前 02-11 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、装修、蓝图、家庭租售、推门回家、商铺创业、家谱与四季活动 | 真实未截断帧耗时已上线；独立成年子女不再随父母迁居误动；城市历 24 天/年与居民 10 天/岁已明示 | 跟进读档进屋 `611.2 ms` 停顿排查，或推进 02-12 拖拽 L 形住宅轮廓 |

**后续路线**　先住进自己的街区（11–18），再打磨建筑与装修（19–24）、家庭与邻里（25–30）、街坊经营（31–36），最后验证跨代回访与作品保存（37–42）。后四批按试玩调整。

**复核**　75 项单测、后台 Chrome `e2e_walk_home` / `e2e_game_modes` / `e2e_family_memory` 通过，守恒误差 `$0.00`。真实 WebGPU（nvidia）中位帧间隔 `5.6 ms`（180 FPS），同时首次抓出进屋首段停顿尖峰（`611.2 ms`）。仍缺真人连续试玩。
<!-- progress:end -->

## 运行当前浏览器版

本地 PC 单机。安装依赖并启动后打开 <http://127.0.0.1:5178>。

```bash
npm install --legacy-peer-deps
npm run dev
```

第一次游玩可以选自由创造，打开住宅分类，放置「自建住宅」。默认自动接路。选中房屋后编辑户型与装修，保存蓝图，再从街边走进家。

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
