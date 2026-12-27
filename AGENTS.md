# Living City《万象之城》— Agent 项目指导规范

开始任何设计、代码、美术或文档工作前，请先遵循本文档及核心指导文档：

- **最高纲领**：[docs/PROJECT_CHARTER.md](docs/PROJECT_CHARTER.md)（产品定位、70/30 权重、参考作品、核心红线、Phases 1–6 验收标准）
- **路线图与当前状态**：[docs/ROADMAP.md](docs/ROADMAP.md)（明确区分 `已达成 / 简化 / 待精修 / 延后`）
- **产品设计**：[docs/PRODUCT_DESIGN.md](docs/PRODUCT_DESIGN.md)
- **技术架构**：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **美术规范与精修差距**：[docs/ART_DIRECTION.md](docs/ART_DIRECTION.md)
- **参考图库（美术/交互评审前查看）**：[docs/references/README.md](docs/references/README.md)（含图 1–8，严禁打入 `public/` 或发行包）
- **资产许可证**：[docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md)（含 `choir_ave_maria.ogg` 的 **CC BY-SA 3.0** 署名义务）
- **圣光大教堂迁移说明**：[docs/CATHEDRAL_MIGRATION_PLAN.md](docs/CATHEDRAL_MIGRATION_PLAN.md)

## 1. 绝对红线
1. **旧项目 `../embercity` 严格只读**：禁止修改、删除或覆盖其中任何文件；禁止重新设计圣光大教堂核心美术（以 `embercity` 原版 `ember_city_cathedral_v2.blend` 与 `ch1_13_cathedral_climax.png` 为验收标杆）。
2. **禁止虚假模拟**：不得出现无条件人口增长、凭空印钱、无客永盈、随机文字编造故事、装饰性假 NPC、或调用外部 LLM API 驱动居民日常行为。
3. **单一权威状态**：`src/simulation/`（运行于 Web Worker）拥有唯一权威 `CitySimState`；React 与 Three.js 只读快照/紧凑缓冲并派发命令。
4. **保持视觉基调**：阳光梦幻现代×古典微缩城市（`Town to City` / `Tiny Glade` / `Foundation` / `Fabledom`），拒绝回到暗雨夜赛博朋克、拒绝基础方块城市、拒绝 SaaS 卡片后台 UI。
5. **诚实汇报**：区分 `已达成 / 简化 / 待精修 / 延后`；区分真实硬件 GPU 与软件渲染；未跑真实浏览器/截图检查不得声称视觉验收通过；`npm run test:e2e` 与 `node tests/e2e_full_plan.mjs` 均以真实输出为准。

## 2. 技术栈与常用命令
- **栈**：TypeScript（strict）+ Vite `8.4.6` + React `19.3.1` + Tailwind `4.3.5` + Zustand `5.1.1` + Three.js `0.188.0`（`WebGPURenderer` + TSL / `NodeMaterial`）+ `@dimforge/rapier3d-compat` `0.21.0` + Web Worker + IndexedDB + Vitest `3.2.4` + Playwright `1.66.1`。
- **安装依赖**：`npm install --legacy-peer-deps`（当前 npm 10 环境规避 vitest peer 解析异常）。
- **常用命令**：
  - `npm run dev` — 启动本地开发服务器（`http://127.0.0.1:5178`）
  - `npm run build` — `tsc --noEmit && vite build`
  - `npm test` — 运行 `vitest run`（纯模拟规则测试）
  - `node tests/e2e_full_plan.mjs` — 全流程 E2E + 昼夜 + 居民人生 + 街景漫游 + 圣光大教堂 + 2K WebGPU 性能核验
- **Blender**：本机位于 `D:\blender\blender.exe`（5.3.1）；脚本位于 `blender/scripts/`，注意批处理内使用 `if bpy.app.background:` 保护 `read_factory_settings`。
- **Three.js 注意事项**：遍历 GLB 改色/改材质时必须用 `Set<THREE.Material>` 去重，避免共享材质被重复压暗；WebGPU 下线条必须使用 `LineBasicNodeMaterial`；退出圣光大教堂内景时务必调用 `dispose()` 释放纹理、几何、材质、Mixer、Audio 与 Rapier World。

## 3. 当前基线与下一步重点（截至提交 `e7577a9`）
- **已完成基线**：Phases 1–6 浏览器端核心功能闭环已全部落地并验证（24 种建筑资产、6 阶段里程碑、4 项政策、Phase 2 婚育/教育/晋升/健康/遗产守恒、动态昼夜、通勤车、左键拖拽平移、Rapier 街道漫游、圣光大教堂完整内景与空间音频、2K `WebGPU · nvidia` 65 FPS）。
- **下轮任务优先聚焦（参考图级美术精修与缺项补完）**：
  1. 建筑立面/屋瓦/街边小品与自然曲线街区质感精修（对标 *Tiny Glade* / *Town to City* / *Foundation* 参考图）。
  2. 俯视街道居民从轻量化 pawn 升级为更精致的角色表现/骨骼动画。
  3. 评估补齐提示词细项：商业中心、独立文化艺术建筑、独立人行道铺装工具、真实公交线路/巴士调度、自动水电可读状态提示、多代家谱树视图。
  4. 20–30 分钟及长周期真人手玩平衡调优。

## 4. Git 与自动推送规范
- **远端仓库**：`origin` → `https://github.com/marcxvii/LivingCity.git`（分支 `main`）。
- **每次主任务完成并验证通过后**：主动整理暂存区（排除 `node_modules/`、`dist/`、临时截图、缓存及敏感凭证），创建清晰的中文或英文提交，并**直接执行 `git push origin main`** 同步至远端（禁止 `--force` 强推，推送失败时如实汇报报错与原因）。
- 再次提醒：严禁向同级只读旧项目 `../embercity` 写入、提交或推送任何改动。
