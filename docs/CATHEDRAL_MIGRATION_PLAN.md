# 圣光大教堂（Cathedral of Sacred Light）依赖调查与迁移台账

> 状态更新（截至提交 `e7577a9`）：**Phase 1 归档与 Phase 5 完整内景迁入均已完成并经实机验证**。

## 1. 调查范围与原则
- 来源项目：同级只读仓库 `../embercity`（Git HEAD: `a3be271`，`three@0.188.0`）。
- 严格遵循：**零修改、零删除、零覆盖旧项目**。
- 验收标准：直接以 `embercity` 现有 `ch1_13_cathedral_climax.png`、`2k_c01_distant_exterior.png`、`2k_c02_plaza_facade.png`、`ember_city_cathedral_v2.blend` 与 `cathedral_full.glb` 为唯一美术标准，禁止重新设计。

## 2. 已独立归档文件（Phase 1 完成）
| 新项目路径 | 原文件 | 字节数 | SHA-256 前 16 位 | 状态 |
| --- | --- | ---: | --- | --- |
| `public/models/cathedral_exterior.glb` | 导出自 `archive/cathedral/blender/ember_city_cathedral_v2.blend`（`Cathedral_Exterior` + `Cathedral_Interior` 完整封闭外墙 30 网格） | 完整封闭外观 | — | **已用于城市俯视地标**（360° 封闭无悬空，含双钟楼/飞扶壁/交叉尖塔/后殿/玫瑰花窗） |
| `archive/cathedral/cathedral_meta.json` | `embercity/public/models/cathedral_meta.json` | 24,153 | `5536725F7C85706F` | 已归档 |
| `archive/cathedral/blender/ember_city_cathedral_v2.blend` | `embercity/blender/ember_city_cathedral_v2.blend` | 2,613,479 | `E64ADCAE38BC8D50` | 已归档 |
| `archive/cathedral/blender/build_cathedral_full.py` | `embercity/blender/scripts/build_cathedral_full.py` | 44,587 | `D6073D19CCCC738A` | 已归档 |
| `archive/cathedral/blender/cathedral_lib.py` | `embercity/blender/scripts/cathedral_lib.py` | 43,188 | `E08686DEFA64DAB6` | 已归档 |
| `archive/cathedral/src/*.ts` | `embercity/src/cathedral/*.ts` (7 文件) | ~88,900 | — | 已归档参考 |
| `archive/cathedral/docs/` | `CATHEDRAL_ART_DIRECTION.md`, `audio_manifest.json` | — | — | 已归档参考 |

## 3. 已迁入的大体积运行依赖（Phase 5 完成，仅只读复制自 `../embercity`）
| 依赖类别 | 新项目路径 | 大小 / 说明 | 校验 / 许可证 |
| --- | --- | --- | --- |
| 完整内景+外景 GLB | `public/models/cathedral_full.glb` & `public/models/cathedral_meta.json` | 10.72 MB | `B7F7F73EBBC30161` / 项目自有 |
| 教堂 PBR 贴图（9 组） | `public/textures/cathedral/`（`white_sandstone_blocks_02`, `sandstone_blocks_04`, `marble_01`, `slate_floor`, `roof_slates_02`, `cobblestone_pavement`, `granite_tile`, `dark_wood`, `black_oak_veneer`） | 14.38 MB | Poly Haven CC0 1.0 |
| 空间音频（5 首实录） | `public/audio/`: `organ_bach_bwv639.ogg`, `choir_ave_maria.ogg`, `bell_cathedral_chime.ogg`, `bell_downs.ogg`, `ambience_wind_night.ogg` | 14.10 MB | CC0 / PD / **CC BY-SA 3.0（`choir_ave_maria.ogg` 已于游戏内设置与文档署名）** |
| 道具 GLTF | `public/models/polyhaven/{street_lamp_01,painted_wooden_bench,gothic_statue,brass_candleholders}` | ~16.82 MB | Poly Haven CC0 1.0 |
| 广场白桦树 | `public/models/npc/birch_{1,2}.glb` | ~0.5 MB | Quaternius CC0 1.0 |
| 教堂 NPC（Rocketbox） | `public/models/npc_v3/{sister_serene,biz_m1,biz_f2,f_01,f_02,f_07,m_01,m_02,m_08,anims_male,anims_female}.glb` | MIT License | Microsoft Rocketbox |

## 4. 关键视觉与体验保留清单（全部 9 项已达成）
1. 双钟楼三层比例、中央玫瑰花窗（西立面内外双面、后殿 12m、南北耳堂）、飞扶壁与 79m 镂空交叉尖塔。
2. 圣家堂式 8 瓣微槽树状柱列、椭圆采光柱头与星状双曲穹顶（净高 32m–38m）。
3. 左侧暖琥珀/绯红 vs 右侧湖蓝/翡翠/紫罗兰彩窗、程序化铅条纹理、地面彩色投影贴花、菲涅尔柔边体积光柱与穹顶/祭坛金色圣光柱。
4. 16 排深胡桃木哥特长椅与静坐交互、56 支多相位摇曳祈愿烛台、祭坛羽翼天使雕像与管风琴。
5. Bach BWV 639 管风琴（西挑台 HRTF）+ Ave Maria 圣咏（后殿 HRTF）+ 5.2s 石砌混响脉冲响应 + 进门自动低通室外风声。
6. Rapier 3D 胶囊体控制器与台阶自动跨步。
7. 守灯人瑟琳对话（已改写为 `万象之城 / 晴岚湾` 语境）及 Rocketbox 访客与真实城市访客映射。
8. 退出/重入完整释放音频、动画 Mixer、Rapier World、几何体、材质与贴图。
9. 与 `ch1_13_cathedral_climax.png` 视觉基准对齐（`tests/screenshots/full_06_cathedral_nave.png`）。

## 5. 已完成的耦合剥离与生命周期改进（`src/features/cathedral/`）
- **已移除**：`EmberCityEngine.ts` 公寓返回门（`58F 公寓`）、旧剧情/配送 flag、旧雨夜霓虹周边摩天楼环。
- **已接入**：独立 `CathedralInteriorScene.ts`（含宁静暮色山丘环景）、`CityRenderer.ts` 共享主城视图切换、`CathedralNPCs.ts` 的 `syncCityVisitors()` 已改为克隆真实 Rocketbox 骨骼人物（替换了早期圆柱+球体简模）。
- **已补全**：`CathedralInteriorScene.dispose()` 完整释放 `audio`、`npcs`（含 `visitorNPCs`）、`physics.world.free()`、`BufferGeometry`、`Material` 与全部追踪贴图；已通过 `tests/e2e_full_plan.mjs` 进入→退出→重入生命周期验证（0 报错）。
- **技术兼容**：锁定 `three@0.188.0`，与 `three/webgpu` + `three/tsl` 语法 100% 兼容。
