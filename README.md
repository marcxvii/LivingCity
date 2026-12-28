# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-21「一间房的搭配」与第一人称沉浸装修已达成

**2026-12-28　走进自己的房间，按面刷墙、给家具换色、在桌面摆小物**　住宅编辑器新增「搭配」页签（整屋一键氛围、按面换墙材、家具配色、桌面小物宿主槽位）与「走进沉浸装修（第一人称）」模式：准星刷单面墙、按 `R` 轮盘切换刷墙/配色/摆家具/摆小物/取样/挪动，实时提示合法与阻塞原因，支持撤销重做并存档持久化；旧档零迁移兼容。

| 已经能玩 | 当前焦点 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、L/U 形与二层住宅、建造工具、凸窗/弧形门廊/不对称屋面、按面墙材/家具配色/桌面小物与第一人称沉浸装修、旅人优先手动审批、窗灯与口碑 | 02-21 一间房的搭配与第一人称沉浸装修 | 02-22 可选的自动装修（选房间、用途、风格与预算，预览两套可通行摆法） |

**后续路线**　继续打磨建筑与装修（22–24）、家庭与邻里（25–30）、街坊经营（31–36）与跨代回访（37–42）。

**本轮复核**　`02-21` 交付 `src/house/roomStyling.ts`、`src/renderer/firstPersonDecor.ts`、`src/ui/FirstPersonDecorHud.tsx` 与 `src/ui/RoomStyleQuickPanel.tsx` 并全链路接线；精修 2D `prop-dot` 劫持宿主拖拽、雨棚斜撑穿布、色卡/氛围卡截断、`floorWorldY()` 漏加 `0.18m` 楼板高、沙发/扶手椅改色后抱枕同色融合（改奶白 `#f4efe6`）与小物 dock 孤儿换行。本轮复跑构建、`28 个文件 207 项`单测与 `e2e_room_styling`（后台 D3D11 WebGPU，`160 FPS`，零报错）通过，4 套后台 D3D11 WebGPU E2E 全过，`rs_01`～`rs_05` 高清原图已复测复核。下一步接 `02-22`。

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
