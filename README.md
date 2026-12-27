# Living City《万象之城》 — Phase 1: First Living Neighborhood

一款面向 PC 平台的阳光微缩风格 **3D 城市建设 + 轻量经营 + 自主居民人生模拟** 单机独立游戏（基于 Three.js WebGPU + TSL + React + TypeScript + Web Worker）。

## 快速启动

```bash
# 安装依赖（当前 npm 10 环境推荐加 --legacy-peer-deps 避免 vitest 可选 peer 解析异常）
npm install --legacy-peer-deps

# 启动本地开发服务器（默认 http://127.0.0.1:5178）
npm run dev

# 生产构建
npm run build

# 运行纯模拟核心自动化单元测试（Vitest）
npm test

# 运行外部 Chrome Playwright 全流程 E2E + WebGPU 截图验收
npm run test:e2e
```

## 核心特性（Phase 1 已交付）
- **512×512m 晴岚河谷**：蜿蜒晴岚河（TSL 动态波纹）、石拱桥、柔和起伏丘陵、1250 次采样生成的圆润多簇树林与河岸岩石（`InstancedMesh`）。
- **12 种统一美术资产**：街道（支持 L 型拖拽连线与路口自动成形）、独栋住宅、联排住宅、小型公寓、便利店、街角咖啡馆、创意工坊、小型办公室、街心公园、喷泉广场、景观树丛，以及里程碑 3 解锁的地标「圣光大教堂」封闭外观（由归档的 `ember_city_cathedral_v2.blend` 导出）。
- **独立于渲染的权威模拟核心**（运行于 Web Worker）：
  - 四账本守恒经济（政府财政 / 居民财富 / 企业经营资金 / 外部流入与流出）。
  - 每位居民拥有独立身份、年龄、性格、住宅、职业、财富、四项需求、幸福度、双向社交关系与真实事件日志。
  - Utility AI + 状态机驱动通勤、上班产出、发薪扣税、消费、公园交友、住房升级与贫困迁出。
  - 实时城市问题诊断（缺路、停业、经营吃紧、失业率、低幸福、财政紧张）与定位。
- **3 个发展里程碑**：初建社区 → 活力街区 → 繁荣小镇（解锁圣光大教堂地标）。
- **本地存档**：基于 IndexedDB 的版本化多槽位存档/读档（含自动回退 `localStorage` 与每 60 秒自动保存）。
- **操作方式**：`WASD`/方向键平移，右键拖动旋转视角，中键拖动平移，滚轮缩放；`1–6` 切分类、`R` 旋转、`B` 拆除、`Space` 暂停、`Ctrl+Z` 撤销、`Esc` 退出工具。

## 文档索引
- [PRODUCT_DESIGN.md](docs/PRODUCT_DESIGN.md) — 产品定位与第一阶段边界
- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — 技术架构与 Worker 同步协议
- [ART_DIRECTION.md](docs/ART_DIRECTION.md) — 阳光微缩都市美术规范
- [ASSET_LICENSES.md](docs/ASSET_LICENSES.md) — 原创与继承资产许可证
- [CATHEDRAL_MIGRATION_PLAN.md](docs/CATHEDRAL_MIGRATION_PLAN.md) — 圣光大教堂依赖调查与 Phase 5 迁入规划

## 已知局限（留待后续阶段）
- 圣光大教堂当前仅为 **360° 封闭俯视外观地标**，完整内部空间、彩窗投影、管风琴/圣咏空间音频、长椅静坐、Rapier 物理与第一人称模式计划在 Phase 5 接入。
- 恋爱/结婚/生育/继承与家庭树（Phase 2）、住宅自动升级/政策（Phase 3）、完整昼夜循环（Phase 4）、桌面打包（Phase 6）尚未实现。
- 商业设施因缺客停业后暂需玩家拆除重建或改善街区后规划，尚未加入自动低价转手重开机制。
