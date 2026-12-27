# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　02-09 已达成（家庭选择与城市记忆上线），准备推进 02-10

**2026-12-27　「家庭选择与城市记忆」已完成并通过验证。** 在商业蓝图与自主创业（02-08）基础上，补齐了多代家谱与收藏、基于真实家庭构成与家具缺口的愿望系统、居民用真实积蓄自主添置家具（与「保护手工装修」开关并存）、子女长大搬离独立生活、历史保留老建筑防误拆保护与 3D 铜牌标示、同图双宅回访对比及城市编年史。

| 现在能玩 | 下一步 02-10 | 本阶段近期里程碑 |
| --- | --- | --- |
| 记忆相册（多代家谱/同图双宅回访/城市编年史）、居民实资自添家具与装修保护、历史保留老建筑防误拆与 3D 铜牌、子女独立迁出、街角混合楼、商业蓝图与自主创业、直线/曲线/自由手绘/8 类路面材质、庭院景观、双模式、自动免费接路、室内装修、个人住宅蓝图、房产选房账本、推门回家与圣光大教堂 | 四季、城市特色与公共活动：即使不再扩城，也能亲身参加居民真实到场的活动，看到大型项目带来的生活变化 | 家庭选择与城市记忆闭环（02-09 已达成） |

**最近变化**　新增 `src/simulation/familyMemory.ts`（真实家庭愿望推导、非重叠/不堵门 `0.25m` 网格家具选购规划、多代家谱聚合、同图双宅对比、老宅与编年史记录）与 `src/ui/MemoryAlbumModal.tsx`（快捷键 `J`，含「家族与家谱 / 同图双宅回访 / 城市编年史」三页签与收藏筛选）；扩展 `src/house/houseTypes.ts`（记录 `addedByResidentId / Name / addedDay / memoryNote`）与 `src/simulation/cityEngine.ts`（`togglePinFamily`、`togglePinResident`、`setBuildingDecorLock`、`setBuildingPreserved`、保留老建筑防误拆与 `+45` 估值加成、子女 `age >= 20` 独立迁出与住户真实积蓄购置家具计入 `totals.imports`）；`HouseMeshBuilder.ts` 为住户添置家具添加黄铜纪念标，`CityRenderer.ts` 为历史保留建筑挂载门前石座铜牌，`InspectorDrawer` 新增愿望、装修保护、历史保留与同图对比入口。

**验证边界**　通过 65 项单测（含新增 `tests/familyMemory.test.ts` 5 项）、生产构建与两套后台 Chrome WebGPU E2E（`e2e_family_memory` 第 17 天 10 人，同图双宅 `#1` 住户真实购入 4 件家具舒适度 `68 → 77`、锁定 `#2` 零改动、历史保留防误拆、守恒误差 `$0.00`、存读档完整保留 + `e2e_full_plan` 第 42 天 145 人全六级回归，`2560×1440` NVIDIA WebGPU 单次采样 152 FPS）及 4 张实机截图复审打磨。连续 20～30 分钟真人手玩节奏仍需实测。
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
