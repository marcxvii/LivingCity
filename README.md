# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-19 与微缩社区第 4 步已达成

**2026-12-28　从街上看谁回家了**　住户出门，窗灯熄灭。回到家休息，窗边透出暖光。点开里程碑能看到社区口碑，从第三级起，人口少的小镇也能靠口碑满足人口要求。

| 已经能玩 | 当前焦点 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、住宅装修与蓝图、家庭租售、商铺创业、到店点单、家谱、四季活动、建造工具、短住旅人和长居审批 | 住户窗灯与社区口碑 | 02-20 给同一住宅做凸窗、弧形门廊和不对称屋面 |

**后续路线**　继续打磨建筑与装修（20–24）、家庭与邻里（25–30）、街坊经营（31–36）与跨代回访（37–42）。

**本轮复核**　已完成微缩社区四步质量评测并通过 `/kimi-ds1214` 补足（专用 `青年旅社` / `精品旅馆` 建筑、窗棂与窗帘暖金窗灯、旅店窗灯联动、全局「旅人/审批」入口、旅人多样外观/心愿/执着阈值校准、单行建造栏与 Toast/里程碑防重叠）。26 个文件 187 项单测、构建、`e2e_windows.mjs`（157 FPS / median 5.6 ms / P99 27.7 ms）与 `e2e_travelers.mjs`（零报错、守恒 0）均通过，7 张 1440×900 高清原图已复核。下一步接回 02-20 有个性的外形。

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
