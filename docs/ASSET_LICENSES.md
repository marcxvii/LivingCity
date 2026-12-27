# Living City《万象之城》— 第三方与原创资产许可证清单

## 1. Phase 1 原创 Blender 资产（项目自有）
通过本机 **Blender 5.3.1**（Blender Lab MCP）原创制作，源文件保存于 `blender/`，导出 GLB 保存于 `public/models/`：
- `blender/scripts/build_living_city_assets.py` → `public/models/city_assets.glb`（或分文件导出）：
  - `house_detached.glb`（独栋住宅，双坡陶土瓦顶、烟囱、前廊、百叶窗、庭院花箱）
  - `house_townhouse.glb`（联排住宅，三户拼贴高差、老虎窗、暖杏/粉灰/雾蓝立面、坡屋顶与阳台）
  - `apartment_small.glb`（小型公寓，现代古典融合弧角体量、多层阳台、屋顶花园、玻璃门厅）
  - `shop_convenience.glb`（便利店，转角条纹遮阳篷、大橱窗、招牌檐口、门口货架与绿化）
  - `shop_cafe.glb`（咖啡馆，法式遮阳棚、户外遮阳伞桌椅、拱窗、二层暖白露台）
  - `work_workshop.glb`（创意工坊，锯齿形采光天窗屋顶、暖砖立面、侧院木箱与玻璃工位）
  - `work_office.glb`（小型办公室，退台式石材+蓝灰幕墙、首层拱廊、屋顶绿植露台）
  - `park_small.glb`（街心公园，曲线砾石小径、木长椅、花坛、圆润树木与微缩池塘）
  - `plaza_fountain.glb`（喷泉广场，八角石雕喷泉、铺装同心纹、灯柱、花钵与长椅）
  - `tree_olive.glb` / `tree_blossom.glb` / `tree_gold.glb`（多簇圆润风格化树木，配 `InstancedMesh` 使用）
  - `resident_pawn.glb`（轻量化多色风格化居民人物，含头/躯干/摆动手臂与双腿，支持实例化或轻量 articulated 行走动画）

## 2. 继承自同级项目 EmberCity 的圣光大教堂资产
旧项目位于 `../embercity`（仅只读复制，未改动旧项目）。详细依赖与 SHA-256 校验见 `docs/CATHEDRAL_MIGRATION_PLAN.md`。
- `public/models/cathedral_exterior.glb`：复制自 `../embercity/public/models/gothic_cathedral.glb`（项目自有原创 Blender 资产，MIT / 自有）。
- `archive/cathedral/blender/ember_city_cathedral_v2.blend`：复制自 `../embercity/blender/ember_city_cathedral_v2.blend`（项目自有）。
- 后续 Phase 5 迁入的教堂外部 CC0/CC BY-SA 资产（待迁入时原样保留署名）：
  - Poly Haven PBR 贴图与道具：`CC0 1.0 Public Domain`
  - Quaternius 白桦树 / Microsoft Rocketbox NPC (`MIT License`)
  - Wikimedia Commons 古典音乐：
    - `organ_bach_bwv639.ogg`（CC0 1.0，Yeonju Sarah Kim）
    - `choir_ave_maria.ogg`（**CC BY-SA 3.0**，Schola Gregoriana，须随发行包保留署名与同许可共享声明）
    - `bell_cathedral_chime.ogg`（CC0 1.0，Zabuhailo）
    - `bell_downs.ogg` / `ambience_wind_night.ogg`（Public Domain）

## 3. 程序化材质与音效（项目自有，零外部授权风险）
- `src/renderer/textures.ts`：程序化草地/石板道路/瓦片微纹理与高光粗糙度图。
- `src/renderer/shaders.ts`：TSL 天空穹顶、晴岚河水面、云影/柔雾与草地自然噪声色差着色器。
- `src/audio/GameAudio.ts`：Web Audio API 实时合成的清脆建设音效、拆除木石声、弹窗轻击与里程碑和弦。

> 本阶段未购买任何付费资产，也未混入风格冲突的第三方模型包。
