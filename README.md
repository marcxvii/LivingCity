# Living City《万象之城》

**从一栋房子开始，创造一座城市，生活在自己的世界里。**

我们的目标是让玩家设计、装修、保存自己的住宅，交给居民生活，或亲自住进去。可以只盖一座湖畔庄园，也可以让几代人把小镇经营成繁荣都市。道路随建筑自动调整，玩家不必管理交通。

[为什么这样做](docs/PROJECT_CHARTER.md) · [下一步做什么](docs/ROADMAP.md) · [具体怎么玩](docs/PRODUCT_DESIGN.md) · [历次实测](docs/HISTORY.md)

<!-- progress:start -->
## 开发进度　第二阶段 02-13 已达成

**2026-12-27　02-13「多一层楼，真的能走上去」已达成。** 新增局部二层、室内楼梯（同步开楼板洞与倾斜光滑坡道碰撞）、可走出去的法式玻璃门阳台（连续三边护栏与落地/屋面支撑柱）、分层编辑器（`1F/2F` 切换、半透明下层参考、最后一座楼梯移除警告、删层影响摘要确认与撤销恢复）、双层镜像与蓝图缩略图。`02-11` 仍保留待验证标记，等待连续 20～30 分钟真人手玩记录。

| 已经能玩 | 当前 02-13 | 接下来最值得做 |
| --- | --- | --- |
| 自动接路、L/U 形住宅、局部二层/楼梯/阳台、蓝图、家庭租售、推门上楼看景、商铺创业、家谱与四季活动 | 真实按 `W`/`S` 从一楼爬楼梯上二楼（`Y 1.83→5.15→1.83m`）并推门走上阳台防坠；实机 152 FPS | 推进 02-14 在家坐下起身、开窗、开灯与住户家具互斥互动 |

**后续路线**　先住进自己的街区（11–18），再打磨建筑与装修（19–24）、家庭与邻里（25–30）、街坊经营（31–36），最后验证跨代回访与作品保存（37–42）。后四批按试玩调整。

**复核**　87 项单测（新增 `houseLevels.test.ts` 6 项），后台 Chrome WebGPU `e2e_two_story_house`、`e2e_lshape_house`、`e2e_walk_home` 全部零错误通过，并完成 5 张实机截图复审与法式玻璃阳台门精修。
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
