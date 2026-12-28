# Living City《万象之城》— 技术架构文档

## 第二阶段架构约束与实现边界

自动连接仍基于网格。[自建住宅](../src/house/houseTypes.ts)支持正交轮廓、局部二层、楼梯和阳台。具体交付边界见[计划](ROADMAP.md)。

- **室内互动。** [共享规则](../src/simulation/homeActions.ts)按局部位置、楼层、隔墙和占用筛选目标。Worker 中的 [HomeVisit](../src/simulation/homeVisit.ts)复核动作，给正在家休息的居民分配一楼路线和座位，返回 `HOME_VIEW`。灯窗选择保存在建筑实例的 `homeControls`，旧档缺省开灯关窗。座位和行走路线只在拜访期间保留。坐下时物理角色留在起身点，相机移到座位，改建时回到入口。
- **住宅窗灯。** 渲染缓冲第 13 项传住处编号，结合第 5 项的在家休息状态分配窗灯。[住宅玻璃](../src/renderer/homeWindows.ts)使用单栋独立的顶点发光属性，当前 GLB 每扇玻璃为 24 顶点盒体。替换模型后运行 tests/homeWindows.test.ts 核对。
- **到店消费。** [咖啡馆布局](../src/simulation/cafe.ts)共用门口、柜台和座位坐标。居民抵达后由模拟分配座号，渲染缓冲第 11、12 项给出实际目的地和到座状态（非负为座号，-1 未坐下，-2 为在岗咖啡馆员工）。玩家用 `CAFE` 提交，Worker 核对本次请求编号、柜台位置、营业条件、房内和露台空座及个人余额。付款和收据同步落账。读档丢弃待确认订单和玩家座位，居民延用自己的活动与路径。
- **地块与入口。** 分离建筑身份、世界坐标、旋转、占地轮廓、入口与连接。外形、预览、碰撞和寻路共用几何定义。步行网络优先，车行网络可选。检验实际可达性，不用单个“已连接”标志替代路径。
- **局部改路。** 区分手绘、自动、锁定、共用和外部入口。旧档未知来源按人工保护处理。预览基于当前版本计算差异，Worker 确认时重新校验。一次命令提交房屋、接路、地表、寻路和费用差异，失败整批放弃。撤销只逆转该次编辑，不能回滚其后发生的工资或人生事件。
- **蓝图与实例。** 本地图库保存带版本的结构、构件、材质、家具与入口。城市存档保留实例所需设计数据和独立变化，不能依赖图库始终存在。存档迁移用副本覆盖旧城、缺图库、重复放置、跨档和重载。
- **资金。** 玩家私人账户与公共财政分离，扩展现有守恒检查。房款和租金必须有交易对手，创造模式免收的建设成本单独表达。禁止复制蓝图时复制资产收益。
- **渲染。** 远处显示简化外壳，街面加载立面、阳台和可见橱窗，进入住宅才加载完整家具、碰撞和光照。构件共享材质与几何，离开释放独占资源。室内外保持同一时间、真实窗景和居民状态。反复切换检查资源回收。

以下为第一阶段已实现的基线。产品目标见[总纲](PROJECT_CHARTER.md)，落地状态见[计划](ROADMAP.md)。

## 1. 模块职责划分（实际目录）

| 目录 / 文件 | 职责 | 依赖约束 |
| --- | --- | --- |
| `src/content/` | 数据驱动配置：`buildings.ts`（24 种建筑与 `ECONOMY_CONFIG`）、`residents.ts`（姓名/6 性格/生命阶段/教育/关系标签）、`milestones.ts`（6 里程碑）、`policies.ts`（4 政策） | 纯 TypeScript，零渲染/DOM 依赖 |
| `src/world/` | `mapConfig.ts`（512×512m 网格、地形高程、晴岚河及可选湖岸边界、自然林带允许区）、`roadNetwork.ts`（道路掩码、外部连通 BFS、带缓存的 A* 寻路） | 纯 TypeScript |
| `src/simulation/` | `cityEngine.ts`（唯一权威 `CitySimulation`、`RESIDENT_SYNC_STRIDE = 13`）、`types.ts`（`CitySimState`、`schemaVersion: 2`）、`rng.ts`（确定性 PRNG） | 纯 TypeScript，可在 Node/Vitest 脱离 Three.js/React 独立运行 |
| `src/workers/` | `simWorker.ts` 与 `protocol.ts`（命令桥接、`SET_POLICY`、`ADVANCE_HOURS_DEBUG`、低频 `HUD_SNAPSHOT`、定长 `Float32Array` `RENDER_SYNC` 附带 `hour`） | 仅桥接 `simulation` |
| `src/renderer/` | `CityRenderer.ts`（Three.js `0.188.0` `WebGPURenderer`、阻尼俯视摄像机含鼠标贴边平移、左键拖动旋转（铺路时用右键）、道路与路灯 `InstancedMesh` 合批、24 建筑 GLB 渲染、通勤车辆、视图切换）、`StreetResidents.ts`（读取 Worker 居民缓冲，按位移驱动分件动画，55 米内及跟随目标使用近景细节，按实例索引映射居民 ID）、`shaders.ts`（TSL 动态昼夜天空穹顶、晴岚河、草地）、`textures.ts`（程序化道路/草地/接触阴影） | 不维护独立城市权威状态 |
| `src/features/firstPerson/` | `CityWalkPhysics.ts`（基于 `@dimforge/rapier3d-compat` 由 `WorldGeometrySnapshot` 动态生成街道建筑碰撞体） | 共享主渲染与世界坐标 |
| `src/features/cathedral/` | 解耦的圣光大教堂完整内景模块：`CathedralInteriorScene.ts`、`CathedralNPCs.ts`（Rocketbox 动画 + `syncCityVisitors` 映射真实居民）、`CathedralAudio.ts`（HRTF 空间音频与 5.2s 混响）、`CathedralPhysics.ts`（Rapier 3D）、`cathedralShaders.ts`、`cathedralTextures.ts`、`cathedralConstants.ts`、`types.ts` | 与旧 `embercity` 剧情/公寓彻底解耦，退出必须完整 `dispose()` |
| `src/persistence/` | `saveStore.ts`（IndexedDB 多槽位存取与 `localStorage` 回退；注：外层封套 `SaveSlotEnvelope.schemaVersion` 当前仍写 `1`，内层权威 `CitySimState.schemaVersion` 为 `2` 且在 `CitySimulation.fromState` 内完成 `v1 → v2` 自动迁移） | 仅存取 `CitySimState` + 相机位姿 |
| `src/audio/` | `GameAudio.ts`（Web Audio 合成的建设/拆除/点击/里程碑音效，与教堂空间音频独立） | 浏览器 API |
| `src/game/` | `GameController.ts`（协调 Worker、渲染、存档、视图切换与 `window.__livingCity` 调试接口，含 StrictMode 异步双挂载 `mountToken` 防护）、`useGameStore.ts`（Zustand UI 镜像） | 协调层 |
| `src/ui/` | `TopHud.tsx`、`BuildToolbar.tsx`、`InspectorDrawer.tsx`、`Modals.tsx`、`FirstPersonHud.tsx` | 只读快照并派发命令 |

## 2. 状态权威性与同步协议
1. **唯一权威状态**：`src/simulation/` 在 Web Worker 中每 0.25 游戏小时处理作息与经济。居民按约 50 ms 间隔推进，存档字段 pendingHours 记录上次结算后已走过的游戏时间。1× 下每游戏小时 36 秒，一天 14 分 24 秒。支持暂停、1×、2×、4× 和 20×。
2. **明确命令**：`INIT`、`PLACE_ROAD_LINE`、`PLACE_BUILDING`、`DEMOLISH`、`UNDO`、`SET_SPEED`、`SET_POLICY`、`LOAD_STATE`、`SELECT_*` 等；所有可变更冷却（如 `arrivalCooldownHours`）同步镜像到 `CitySimState`，保证存档/读档确定性零漂移。
3. **高低频分离**：
   - `HUD_SNAPSHOT`：低频汇总指标、诊断、6 里程碑、政策、居民列表与选中实体详情。
   - `RENDER_SYNC`：紧凑定长 `Float32Array`（`RESIDENT_SYNC_STRIDE = 13`：`id, x, z, outfitColor, activityCode, heading, happiness, hairColor, heightScale, inCathedralFlag, targetId, seatIndex, homeOrLodgingId`）+ `sim.currentHour`（驱动昼夜光影）。
   - 主渲染线程以原生帧率执行位置插值、河水波动、昼夜过渡、车辆巡航与镜头阻尼。
4. **性能与阴影控制**：
   - 城市主太阳光采用 `2048×2048` 阴影贴图（`shadow.autoUpdate = false`，`bias = -0.0004`，`normalBias = 0.04`），仅在道路/建筑变动时触发更新。
   - 道路瓦片、断路提示条、路灯杆与灯泡全部通过 `InstancedMesh` 合批渲染。
   - `vite.config.ts` 排除 `@dimforge/rapier3d-compat` 预打包，确保 WASM 正确加载（主包体积提示后续可按需 code-split 优化）。

## 3. 三重视角共享状态与教堂生命周期
- **统一坐标**：米制 Y-up（道路表面 `Y = 0.08m`，建筑基座接地 `Y = 0.0m`）。
- **并排道路**：相邻平行路段保留两端和横街出入口。路面方向、入口连通和寻路共用 `roadNetwork.ts` 的 `canTravel`，不改存档路格和道路来源。
- **开局地貌**：游戏开始后，Worker 将 `CitySimState.landscape` 随几何快照下发。旧城缺省为 `valley`。建造与移动、自动接路、估价、预览和地形共用地图函数。标题预览不写入模拟。`mapConfig.ts` 的 `isTerrainBlocked` 供建造、预览、移动和接路使用。估价使用 `isWaterCell`，排除陡坡、熔岩与云海。地表和水面共享三角网格，水深取水位和地表高度差。自然地标按种子生成，建筑或道路占用时整组隐藏。天气是由日期、小时与季节计算的视觉效果，手动覆盖仅在本次会话有效。
- **视图模式**：`city`（俯视建设）↔ `first_person_city`（街道 Rapier 漫游）↔ `cathedral_interior`（独立 `THREE.Scene` 加载 `cathedral_full.glb` 与真实城市访客）。
- **严格资源释放**：离开 `cathedral_interior` 时调用 `CathedralInteriorScene.dispose()`，按顺序释放 `audio`（AudioContext/节点）、`npcs`（`mixer.stopAllAction()` / `uncacheRoot()`，含 `visitorNPCs`）、`physics`（`world.free()`）、场景几何与材质及追踪的贴图列表。

## 4. 自动化测试入口
- `npm test` → 运行 Vitest，覆盖模拟规则、河岸布置、街道居民和步行。
- `node tests/e2e_full_plan.mjs` → 真实硬件 WebGPU 外部 Chrome 全流程 E2E + 昼夜 + 婚育/唯一伴侣 + 街道漫游 + 教堂进出生命周期 + v2 存档/读档 + `2560×1440` 帧率核验。
- `tests/e2e_verify.mjs` / `tests/verify_dev_ui.mjs` → 首个社区基础核验与 `npm run dev` StrictMode 交互冒烟。

## 5. 已知技术债（供后续迭代）
- 统一 `saveStore.ts` 外层封套 `schemaVersion` 与内层 `CitySimState.schemaVersion`（当前分别为 `1` / `2`）。
- 评估将 Rapier 与教堂模块改为动态 `import()` 按需拆分主包体积（当前 `index-*.js` 约 5.66 MB）。
- 持续模拟、移动镜头和加速时分别采样。历史性能数据见[验证记录](HISTORY.md)，暂停截图不能证明持续帧率。
