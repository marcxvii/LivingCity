# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-19 已达成

**2026-12-28　02-19「顺手的建造工具」已达成。** 编辑器平面图支持取样、连放家具/连墙/连窗、框选多选、整组移动旋转删除、吸附与按住 Alt 自由脱离；遇墙整组原子取消，撤销恢复数量与费用。右侧面板固定 340px 不遮挡 3D 房屋，撤销后无残留旧提示。

| 已经能玩 | 当前 02-19 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、L/U 形住宅、局部二层、楼梯与阳台、蓝图、家庭租售、商铺创业、到店点单、家谱、四季活动与 02-19 建造工具 | 取样连放、框选整组移动、吸附/Alt 自由微调、冲突整组取消与撤销恢复 | 02-18 自动化长跑入口已建，待 20～30 分钟真人回访记录后决定 02-20 或体验修复 |

**后续路线**　先住进自己的街区（11–18），再打磨建筑与装修（19–24）、家庭与邻里（25–30）、街坊经营（31–36），最后验证跨代回访与作品保存（37–42）。后四批按试玩调整。

**复核**　119 项单测通过，构建零错误。后台 Chrome NVIDIA WebGPU 验证 `e2e_build_tools`、`e2e_community_return`（02-18 24 天长跑，守恒差额 0、6 建筑、10 人、读档一致，40 帧 RAF 中位 16.7 ms / P99 16.8 ms）与三套住宅回归。02-11 与 02-18 仍待真人连续手玩。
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
