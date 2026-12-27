# Living City《万象之城》— 第三方与原创资产许可证清单

## 1. 原创 Blender 资产（项目自有）
通过本机 **Blender 5.3.1** 原创制作，源文件保存于 `blender/`，导出 GLB 保存于 `public/models/`：

### Phase 1 基础建筑与自然资产（`blender/scripts/build_living_city_assets.py` → `blender/living_city_assets.blend`）
- `house_detached.glb`（独栋住宅，双坡陶土瓦顶、烟囱、前廊、百叶窗、庭院花箱）
- `house_townhouse.glb`（联排住宅，三户拼贴高差、老虎窗、暖杏/粉灰/雾蓝立面）
- `apartment_small.glb`（小型公寓，弧角体量、多层阳台、屋顶花园、玻璃门厅）
- `shop_convenience.glb`（便利店，转角条纹遮阳篷、大橱窗与檐口）
- `shop_cafe.glb`（街角咖啡馆，遮阳棚、户外桌椅与露台）
- `work_workshop.glb`（创意工坊，锯齿形天窗屋顶与暖砖立面）
- `work_office.glb`（小型办公室，退台石材与蓝灰幕墙）
- `park_small.glb`（街心公园，砾石小径、长椅、圆润树丛与池塘）
- `plaza_fountain.glb`（喷泉广场，八角石雕喷泉与铺装同心纹）
- `decor_tree.glb` / `tree_olive.glb` / `tree_blossom.glb` / `tree_gold.glb`（多簇风格化树木）

### Phase 3–4 扩展建筑资产（`blender/scripts/build_expansion_assets.py` → `blender/living_city_expansion.blend`）
- `house_luxury.glb`（高级住宅，地中海泳池庭院别墅）
- `apartment_highrise.glb`（高层住宅，退台式现代古典塔楼）
- `shop_restaurant.glb`（精致餐厅）
- `shop_bookstore.glb`（书店）
- `shop_supermarket.glb`（城市超市）
- `work_tech.glb`（科技企业）
- `work_service.glb`（服务中心）
- `civic_school.glb`（学校）
- `civic_library.glb`（图书馆，古典圆顶阅览室）
- `civic_hospital.glb`（医院）
- `civic_sports.glb`（体育场，陶土跑道与草坪看台）
- `transit_stop.glb`（公交站）

## 2. 继承自同级项目 EmberCity 的圣光大教堂资产（已迁入 Phase 5）
旧项目位于 `../embercity`（**仅只读复制，未改动旧项目**）。详细依赖与 SHA-256 校验见 `docs/CATHEDRAL_MIGRATION_PLAN.md`。

- **自有原创资产（MIT / 项目自有）**：
  - `archive/cathedral/blender/ember_city_cathedral_v2.blend` & `src/features/cathedral/*`（由旧项目教堂模块解耦迁入）
  - `public/models/cathedral_exterior.glb`（从 `ember_city_cathedral_v2.blend` 重新导出之 30 网格 360° 封闭外观）
  - `public/models/cathedral_full.glb` & `public/models/cathedral_meta.json`（完整内景与交互元数据）
- **Poly Haven PBR 贴图与道具（CC0 1.0 Public Domain）**：
  - `public/textures/cathedral/{white_sandstone_blocks_02,sandstone_blocks_04,marble_01,slate_floor,roof_slates_02,granite_tile,dark_wood,black_oak_veneer,cobblestone_pavement}`
  - `public/models/polyhaven/{street_lamp_01,painted_wooden_bench,gothic_statue,brass_candleholders}`
- **Quaternius 植被模型（CC0 1.0 Public Domain）**：
  - `public/models/npc/birch_1.glb`、`public/models/npc/birch_2.glb`
- **Microsoft Rocketbox 角色与骨骼动画（MIT License）**：
  - `public/models/npc_v3/{sister_serene,biz_m1,biz_f2,f_01,f_02,f_07,m_01,m_02,m_08,anims_male,anims_female}.glb`
- **Wikimedia Commons 古典音乐与环境音频**：
  - `public/audio/organ_bach_bwv639.ogg` — **CC0 1.0**（Yeonju Sarah Kim）
  - `public/audio/choir_ave_maria.ogg` — **CC BY-SA 3.0**（Schola Gregoriana，已于游戏内「设置 → 制作与鸣谢」保留署名与同许可共享声明）
  - `public/audio/bell_cathedral_chime.ogg` — **CC0 1.0**（Zabuhailo）
  - `public/audio/bell_downs.ogg` / `public/audio/ambience_wind_night.ogg` — **Public Domain**

## 3. 程序化材质与音效（项目自有，零外部授权风险）
- `src/renderer/textures.ts`：程序化草地/石板道路/接触阴影纹理。
- `src/renderer/shaders.ts`：TSL 动态昼夜天空穹顶、晴岚河水面、云影/柔雾与草地噪声着色器。
- `src/audio/GameAudio.ts`：Web Audio API 实时合成的建设、拆除、轻击与里程碑音效。

> 未购买任何付费资产，也未混入风格冲突的第三方建筑模型包。
