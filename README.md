# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-05 已达成，准备推进 02-06

**2026-12-27　「从街道走进自己的家」已完成并通过验证。** 新阶段整体完成度待后续更多玩法落地后评估。第一阶段原始构想的 60%～65% 仅作历史参考。

| 现在能玩 | 下一步 02-06 | 第一轮最终要能做到 |
| --- | --- | --- |
| 直接摆房自动免费接路、任意朝向编辑自建住宅、个人蓝图库跨档批量复用、购入个人产权并设定自住/出租/出售、核对四账户守恒账本、从街边推门走进装修好的家并看见真实住户与窗外城市、圣光大教堂 | 自由创造与生活经营：创造模式免建设预算但保留居民经济，经营模式无资金复制，单栋自住不被扩城目标卡住 | 装修湖边的家，存成蓝图，复制一栋租给真实家庭，再走回自己家看窗外 |

**最近变化**　新增纯几何共享模块 `src/features/firstPerson/houseWalkGeometry.ts` 并升级 `CityWalkPhysics`（Rapier 3D 空心外墙门洞、内隔墙门洞、抬升 0.18m 地板台阶与旋转家具碰撞体）；为 `HouseMeshBuilder` 增加可平滑推开的前门动画与按需挂载/销毁的柔和室内暖光（远离与退出立即 `dispose()`）；扩展 `StreetResidents` 显示真实 `home_rest` 住户；住宅详情面板新增「从街边走进这个家」直达按钮，第一人称 HUD 支持 `E` 推门进出与在住人数提示，并支持移房/旋转/读档后无缝同步碰撞与玩家位置。

**验证边界**　通过 45 项单测（含新增 `tests/houseWalk.test.ts` 5 项，含 Rapier 3D 真实穿门与移房同步）、生产构建与三套后台 Chrome WebGPU E2E（`e2e_walk_home`、`e2e_house_editor`、`e2e_full_plan`）及 3 张实机截图复审（含修复天花板局部过曝圆斑、增强暖白砖缝与拉远街边视角）。全城 143 人、30 栋建筑下 2K NVIDIA WebGPU 单次采样 154 FPS。真人连续试玩节奏与持续运行帧率仍需实测。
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
