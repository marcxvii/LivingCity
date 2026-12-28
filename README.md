# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-20 与「旅人优先」唯一开局玩法已达成

**2026-12-28　有个性的外形，以及从旅社开始的社区**　同一座住宅现在支持梯形/方盒凸窗、弧形门廊和不对称斜顶（含采光高窗与双烟道烟囱）；拉出 L 形侧翼或左右镜像后自动收边，手工细节不丢，雨棚不封门，步行碰撞贴合凸窗外轮廓。微缩社区正式收口为**唯一初始玩法**（无开关）：彻底移除普通住宅直接自动迁入，开局引导先建「青年旅社 + 街心公园」，实时显示到客阻塞原因，旅人逛满意后须手动逐人审批才入住。

| 已经能玩 | 当前焦点 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、L/U 形与二层住宅、建造工具、凸窗/弧形门廊/不对称屋面、旅人优先手动审批、窗灯与口碑 | 02-20 外形塑形与旅人优先唯一开局 | 02-21 一间房的搭配（按面换墙材、家具配色、桌面物件） |

**后续路线**　继续打磨建筑与装修（21–24）、家庭与邻里（25–30）、街坊经营（31–36）与跨代回访（37–42）。

**本轮复核**　`02-20` 经 `/kimi-ds1214` 交付（`src/house/houseShapes.ts` + `src/renderer/houseShapeBuilders.ts` + 全链路接线），修复坡面起终点对调、`yOnSlope`、`chimneyAnchor.yBase` `NaN`、凸窗罩顶回探、绿百叶重叠与拖墙时 `<svg>` 下跳抖动；「旅人优先」Option A 移除 `tickArrivals`、接入实时诊断清单、更新引导与简介，并精修 `TopHud` 单行布局。27 个文件 **197 项**单测、构建与 `e2e_house_shapes`（`174 FPS`）、`e2e_lshape_house`、`e2e_build_tools`（`159 FPS`）、`e2e_traveler_onboarding`（零报错、守恒 0）均通过，10 张高清原图（`hs_01`～`05`、`bt`、`tv_01`～`03`）已复核。下一步接回 `02-21`。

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
