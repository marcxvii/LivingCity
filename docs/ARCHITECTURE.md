# Living City《万象之城》— 技术架构文档

## 1. 模块职责划分
| 目录 | 职责 | 依赖约束 |
| --- | --- | --- |
| `src/content/` | 数据驱动的建筑、居民姓名、性格、经济参数与里程碑配置 | 纯 TypeScript，零渲染/DOM 依赖 |
| `src/world/` | 地图尺寸、地形高程、河流边界、道路连通 BFS、带缓存的 A* 寻路 | 纯 TypeScript |
| `src/simulation/` | 唯一权威状态 `CitySimState`、确定性 PRNG、四账本经济、居民 Utility AI、事件日志、里程碑、问题诊断 | 纯 TypeScript，可在 Node/Vitest 中脱离 Three.js/React 独立运行 |
| `src/workers/` | Web Worker 模拟入口与消息协议（命令下发、低频 HUD 快照、紧凑 `Float32Array` 渲染同步） | 仅桥接 `simulation` |
| `src/renderer/` | Three.js `WebGPURenderer` + TSL `NodeMaterial` 场景、阳光阴影、河水、程序化/Blender 建筑渲染、InstancedMesh 植被与居民插值表现、阻尼俯视摄像机、射线拾取与建设预览 | 不维护独立城市状态 |
| `src/persistence/` | IndexedDB 版本化存档（`schemaVersion: 1`，自动回退 localStorage）、快照校验与迁移 | 仅存取 `CitySimState` + 相机位姿 |
| `src/audio/` | 轻量 Web Audio 建设/点击/达成音效（Phase 1 合成，Phase 5 与教堂空间音频隔离） | 纯浏览器 API |
| `src/game/` | 游戏控制器、Zustand UI 镜像 store、命令撤销栈、Worker 调度与渲染同步协调 | 协调层 |
| `src/ui/` | React 游戏界面（标题覆层、顶部状态栏、底部工具栏、引导条、右侧建筑/居民面板、存档/设置） | 仅读快照并派发命令 |
| `src/features/cathedral/` | Phase 5 教堂第一人称模块接入契约与预留目录 | Phase 1 仅提供接口边界 |

## 2. 状态权威性与同步原则
1. `src/simulation/` 拥有唯一权威状态，运行于独立 Web Worker 中，固定模拟步长 `0.25` 游戏小时（`1×` 速度下 `1` 游戏日 = `48` 秒）。
2. UI 与渲染通过明确命令（`placeRoadLine`、`placeBuilding`、`demolish`、`undo`、`setSpeed`、`newCity`、`loadState`）修改状态。
3. 同步频率解耦：
   - `HUD_SNAPSHOT`：低频（~4 Hz 或命令变更时即时推送），仅包含汇总指标、诊断、里程碑、当前选中实体详情。
   - `RENDER_SYNC`：紧凑定长 `Float32Array` 居民位姿/状态与增量建筑清单（~8 Hz）。
   - Three.js 主循环以显示器刷新率（60+ FPS）执行本地位置插值、河水波动、喷泉/树叶微摆与摄像机阻尼。
4. 建筑与道路变更时按需刷新静态 `DirectionalLight` 阴影贴图（`shadow.autoUpdate = false`），避免每帧重建 2048 阴影造成视角旋转卡顿。

## 3. 未来第一人称与教堂接入设计（Phase 5）
- `src/renderer/` 与 `src/world/` 使用统一的世界坐标（米制 Y-up，道路表面 `Y = 0.08m`，建筑基座接地 `Y = 0.0m`）。
- 切换第一人称模式时，只需共享同一 `CitySimState` 与建筑布局，隐藏俯视摄像机控制并挂载 Rapier 碰撞体与玩家控制器；当玩家步入 `landmark_cathedral` 门厅范围时，可平滑切入或流式加载教堂内部模块（`src/features/cathedral/`），彻底避免与剧情或旧公寓耦合。
