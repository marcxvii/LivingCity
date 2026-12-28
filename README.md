# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-19 与微缩社区第 2 步已达成

**2026-12-28　短住旅人**　住宅栏可建青年旅社和精品旅馆。空置独栋、自建住宅可改成民宿。点住处查看旅人的行程、愿望、预算和满意度，也可暂停接单。旅人到店消费有具名小票，退房后离城。

| 已经能玩 | 当前焦点 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、住宅装修与蓝图、家庭租售、商铺创业、到店点单、家谱、四季活动、02-19 建造工具、微缩社区容量与多国籍姓名 | 旅人短住和真实消费 | 第 3 步手动审批长居申请与去留反馈，再做第 4 步窗灯和口碑 |

**后续路线**　完成微缩社区后接回 02-20，继续打磨建筑与装修（20–24）、家庭与邻里（25–30）、街坊经营（31–36）与跨代回访（37–42）。

**本轮复核**　177 项单测、构建及后台 Chrome NVIDIA WebGPU 旅人专项通过。5 位旅人中 4 位已在咖啡馆消费，读档前后守恒差额为 0。旅店复用住宅模型加招牌，房费预付给市政。签证审批和庆典旅游收入替换留待第 3 步。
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
