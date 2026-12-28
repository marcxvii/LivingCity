# Living City《万象之城》— 美术方向、资产规范与精修差距清单

## 第二阶段新增评审要求

同一处住宅连续检查三个角度。俯视看轮廓、庭院和顺着入口生长的道路。街面看门窗比例、店铺活动和脚下铺装。进入房间检查家具尺度、墙体接缝、室内采光，窗外应认得刚才经过的街角。修改墙长、层高或朝向后复查。相同蓝图可以有外观变化，也应保留作者选择的风格。

[图 1–6](references/README.md)继续对照街区和生活氛围。图 7 只参考清晰预览与反馈，图 8 参考进入城市的自由。新住宅室内以实际可用空间和沉浸体验为准。教堂沿用原标杆。以下是第一阶段资产基础与差距。

## 1. 视觉基调与动态昼夜色盘
**阳光梦幻微缩都市（Sunlit Dreamlike Modern-Classical Diorama）**
参考《Town to City》柔和陶土/蓝灰街区、《Tiny Glade》精致屋檐/石拱/圆润柔光与《Foundation》《Fabledom》的空间层次。严禁回到暗雨夜赛博朋克主基调，严禁基础方块城市与高饱和卡通。

- **昼（Day）**：清透上午黄金光线，天穹顶 `#478fdc` → `#9ccce8` → 地平线柔雾 `#f2e8d1`；主太阳光 `#ffdca0`，远山指数雾（`FogExp2`，密度 `0.00105`）。
- **暮（Dusk）**：暖橘琥珀斜阳（`#ff9b54`），地平线染柔粉橘（`#f5a375`），建筑橱窗与教堂彩窗柔和泛光。
- **夜（Night）**：宁静宝石蓝夜空（`#080f29` → `#122147`），月光冷蓝补光（`#6f91d8`），路灯泛暖（`#ffe092`）；**窗玻璃严格防过爆**（办公幕墙低反射灰蓝基底 `#526f86`，夜间 `emissiveIntensity` 限 `0.34`；普通住宅窗 `#6f7f8c`，夜间限 `0.54`；教堂彩窗 `0.66–0.82`）。
- **晴岚河**：TSL 动态波纹水面，深水青蓝与浅滩柔光，石拱桥连接两岸。
- **建筑主色盘**：暖象牙石灰石、暖杏灰泥、淡玫瑰粉灰、雾蓝灰、鼠尾草绿墙面；陶土红 `#c85f40`、赭石瓦 `#d69448`、石板蓝 `#526980`、铜绿 `#4d9988`、鼠尾草 `#6b916c` 屋顶。

## 2. 资产管线与尺度规范（Blender 5.3.1 → glTF Y-up）
- `1 cell = 8.0 × 8.0 m`；底面中心 `(0, 0, 0)` 为原点，正面朝向 `+Z`（Three.js）/ `-Y`（Blender）。
- **现有 28 个导出 GLB**：
  - `blender/living_city_assets.blend`（基础 12 建筑/植被 + 3 种多簇树木 `tree_olive` / `tree_blossom` / `tree_gold` + `decor_tree`）。
  - `blender/living_city_expansion.blend`（扩展 12 建筑：`house_luxury`、`apartment_highrise`、`shop_restaurant`、`shop_bookstore`、`shop_supermarket`、`work_tech`、`work_service`、`civic_school`、`civic_library`、`civic_hospital`、`civic_sports`、`transit_stop`）。
  - `public/models/cathedral_exterior.glb`（由 `ember_city_cathedral_v2.blend` 重新导出之 30 网格 360° 封闭外观，`DoubleSide` + 石质台基）。
  - `public/models/cathedral_full.glb`（完整可进入教堂内景）及配套 Poly Haven 道具、Quaternius 白桦树、Rocketbox NPC。
- **静态模型合批**：两套 Blender 脚本对 `BATCHED_MODELS` 中的建筑按材质合并导出。仅适用于单材质、无动画的静态网格，源文件保留独立部件与倒角修改器。
- **Three.js 端材质规范**：所有 GLB 遍历改色必须使用 `Set<THREE.Material>` 去重，避免共享材质被反复压暗；所有玻璃材质由 `windowMats` 表统一按昼/暮/夜权重插值。

## 3. 圣光大教堂验收标准
- 直接以旧项目 `embercity` 的 `ember_city_cathedral_v2.blend` 与实机截图 `ch1_13_cathedral_climax.png` 为验收基准，不重新设计建筑比例。
- **当前已还原项**：双钟楼/飞扶壁/尖顶封闭外观；完整中殿与胡桃木长椅；5 座玫瑰彩窗与地面彩色投影；穹顶与祭坛上空柔和金色圣光柱；56 支祈愿烛台；守灯人瑟琳与 Rocketbox 访客（含真实城市居民入内映射，已移除早期圆柱+球体简模）；巴赫 BWV 639 管风琴、圣母颂与 5.2s 混响。

## 4. 参考图库（Agent 自主查看入口）
美术精修与街景评审前，请先直接查看 [docs/references/README.md](references/README.md) 索引下的 8 张参考图（严禁打包进 `public/`）：
- 整体微缩城市与建筑精修：[ref_01_town_to_city_aerial.jpg](references/ref_01_town_to_city_aerial.jpg) · [ref_02_tiny_glade_architecture.jpg](references/ref_02_tiny_glade_architecture.jpg) · [ref_03_foundation_layers_landmark.jpg](references/ref_03_foundation_layers_landmark.jpg) · [ref_04_fabledom_plaza_atmosphere.jpg](references/ref_04_fabledom_plaza_atmosphere.jpg)
- 街道生活与滨水氛围：[ref_05_street_life_commerce.jpg](references/ref_05_street_life_commerce.jpg) · [ref_06_waterfront_promenade_residents.jpg](references/ref_06_waterfront_promenade_residents.jpg)
- 建设交互与第一人称探索：[ref_07_road_placement_ux.jpg](references/ref_07_road_placement_ux.jpg) · [ref_08_city_exploration_mode.jpg](references/ref_08_city_exploration_mode.jpg)
- 圣光大教堂验收标杆：`../embercity/tests/screenshots/ch1/ch1_13_cathedral_climax.png`

## 5. 与参考图（图 1–6）的诚实差距清单（供下轮美术精修聚焦）
| 维度 | 当前现状 | 距离商业级参考图的差距（待精修） |
| --- | --- | --- |
| **建筑立面与屋瓦细节** | 独栋、联排、书店和餐馆的双坡屋顶铺设错缝瓦片，咖啡馆和别墅增加顺坡接缝。临街细节包括窗楣、百叶、齿形檐饰、橱窗分格和波浪雨棚 | 瓦片色差、近景布料褶皱、阳台植栽变化与滨水街景的衔接仍待精修 |
| **街区与道路自然感** | 直线网格与自动路口贴图。咖啡馆有分色遮阳伞，餐馆有花藤廊架，两处露台设双人桌和花箱。书店门前增设板条长椅与陈列架 | 曲线林荫道、街角铺装衔接、公共路缘花坛和路牌仍待补齐 |
| **高层与公共设施造型** | 办公楼增加石材竖框与玻璃门厅，科技楼增加木色遮阳板与架空光伏板，医院补齐侧后窗和屋顶通风设备，高层住宅增加通透栏杆与阳台花池 | 玻璃反射、退台植栽变化与近景材质仍待精修 |
| **俯视街道居民表现** | 五种造型，含草帽、发髻、背包、翻领和袖口。近景显示眉眼高光、鼻口与鬓发，步行时按位移摆臂、屈膝和抬脚，远景保留轮廓（教堂内为 Rocketbox 骨骼人物） | 街道使用程序化分件动画，转弯和快进时仍可能滑步，近景骨骼动画待精修 |
| **自然地形与远景** | 晴岚河沿岸加密地形，浅水渐变、成簇石滩和开花灌木沿水线分布，三孔石桥两端设台阶，远端河床逐渐抬升。河谷、花湖和群峰之外，新增巨树溪谷、沙丘绿洲与遗迹、冰川雪峰、火山熔岩带、浮岛云海和棕榈沙滩。河床深浅控制透明度，流动法线、浅水焦散、碎光和浪线叠加。湖岸点缀岩石、芦苇和睡莲。草甸叠加三种尺度的纹理，日间加强暖阳和阴影补光，支持晴天、薄雾和阵雨 | 地标为程序化微缩模型，远山和外围浮岛不开放建设。水面未模拟流体和场景倒影 |
| **街景第一人称路面细节** | 出生正对教堂双塔正立面与主干道，无穿模 | 街道贴图与近景阴影偏像素锯齿，路灯杆与街面道具在 1.8m 视角下可进一步精细化 |
