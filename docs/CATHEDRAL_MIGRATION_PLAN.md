# 圣光大教堂（Cathedral of Sacred Light）依赖调查与 Phase 5 迁移规划

## 1. 调查范围与原则
- 来源项目：同级只读仓库 `../embercity`（Git HEAD: `a3be271`，`three@0.188.0`）。
- 严格遵循：**零修改、零删除、零覆盖旧项目**；仅复制俯视外观模型与核心源码/脚本归档。
- 验收标准：直接以 `embercity` 现有 `ch1_13_cathedral_climax.png`、`2k_c01_distant_exterior.png`、`2k_c02_plaza_facade.png`、`ember_city_cathedral_v2.blend` 与 `cathedral_full.glb` 为唯一美术标准，禁止重新设计。

## 2. 已独立归档文件（Phase 1 完成）
| 新项目路径 | 原文件 | 字节数 | SHA-256 前 16 位 | 状态 |
| --- | --- | ---: | --- | --- |
| `public/models/cathedral_exterior.glb` | 导出自 `archive/cathedral/blender/ember_city_cathedral_v2.blend` (`Cathedral_Exterior` + `Cathedral_Interior` 完整封闭外墙 30 网格) | 完整封闭外观 | — | 已用于 Phase 1 城市俯视地标（360° 封闭无悬空，含双钟楼/飞扶壁/交叉尖塔/后殿/玫瑰花窗） |
| `archive/cathedral/cathedral_meta.json` | `embercity/public/models/cathedral_meta.json` | 24,153 | `5536725F7C85706F` | 空间元数据（长椅/烛台/光束/NPC点位） |
| `archive/cathedral/blender/ember_city_cathedral_v2.blend` | `embercity/blender/ember_city_cathedral_v2.blend` | 2,613,479 | `E64ADCAE38BC8D50` | Blender 5.3.1 完整源文件 |
| `archive/cathedral/blender/build_cathedral_full.py` | `embercity/blender/scripts/build_cathedral_full.py` | 44,587 | `D6073D19CCCC738A` | 完整构建脚本 |
| `archive/cathedral/blender/cathedral_lib.py` | `embercity/blender/scripts/cathedral_lib.py` | 43,188 | `E08686DEFA64DAB6` | 哥特构件生成库 |
| `archive/cathedral/src/*.ts` | `embercity/src/cathedral/*.ts` (7 文件) | ~88,900 | — | 渲染、着色器、纹理、音频、NPC、物理参考归档 |
| `archive/cathedral/docs/` | `CATHEDRAL_ART_DIRECTION.md`, `audio_manifest.json` | — | — | 美术规范与音频版权表 |

## 3. Phase 5 完整迁入时须一并复制的大体积依赖（当前保留在 `embercity` 原处）
| 依赖类别 | 原路径 | 大小 / 说明 | 校验 / 许可证 |
| --- | --- | --- | --- |
| 完整内景+外景 GLB | `embercity/public/models/cathedral_full.glb` | 11,237,832 B | `B7F7F73EBBC30161` / 项目自有 |
| 教堂 PBR 贴图（9 组） | `embercity/public/textures/cathedral/` (`white_sandstone_blocks_02`, `sandstone_blocks_04`, `marble_01`, `slate_floor`, `roof_slates_02`, `cobblestone_pavement`, `granite_tile`, `dark_wood`, `black_oak_veneer`) | 14.38 MB | Poly Haven CC0 1.0 |
| 空间音频（5 首实录） | `embercity/public/audio/`: `organ_bach_bwv639.ogg` (`0B18B51FC647065A`), `choir_ave_maria.ogg` (`8E83F3E05130013B`), `bell_cathedral_chime.ogg` (`55F4DB59A064DEC4`), `bell_downs.ogg` (`02ACD6593C192422`), `ambience_wind_night.ogg` (`43848C3EDA5F4282`) | 14.10 MB | CC0 / PD / **CC BY-SA 3.0 (`choir_ave_maria.ogg` 须随包署名)** |
| 道具 GLTF | `embercity/public/models/polyhaven/{street_lamp_01,painted_wooden_bench,gothic_statue,brass_candleholders}` | ~16.82 MB | Poly Haven CC0 1.0 |
| 广场白桦树 | `embercity/public/models/npc/birch_{1,2}.glb` | ~0.5 MB | Quaternius CC0 1.0 |
| 教堂 NPC（Rocketbox） | `embercity/public/models/npc_v3/{sister_serene,biz_m1,biz_f2,f_01,f_02,f_07,m_01,m_02,m_08,anims_male,anims_female}.glb` | MIT License | Microsoft Rocketbox |
| 外部 helper | `embercity/src/materials/tslShaders.ts`（仅 `createCityFacadeMaterial` 需替换为 Living City 远景建筑材质）、`embercity/src/scene/geometryUtils.ts`（`groundObjectToY`、`setShadows`） | — | 迁移时须彻底移除对旧城市材质的依赖 |

## 4. 关键视觉与体验保留清单
1. 双钟楼三层比例、中央玫瑰花窗（西立面内外双面、后殿 12m、南北耳堂）、飞扶壁与 79m 镂空交叉尖塔。
2. 圣家堂式 8 瓣微槽树状柱列、椭圆采光柱头与星状双曲穹顶（净高 32m–38m）。
3. 左侧暖琥珀/绯红 vs 右侧湖蓝/翡翠/紫罗兰彩窗、程序化铅条纹理、地面彩色投影贴花与菲涅尔柔边体积光柱。
4. 16 排深胡桃木哥特长椅与静坐交互、56 支多相位摇曳祈愿烛台、祭坛羽翼天使雕像与管风琴。
5. Bach BWV 639 管风琴（西挑台 HRTF）+ Ave Maria 圣咏（后殿 HRTF）+ 5.2s 石砌混响脉冲响应 + 进门自动低通室外风声。
6. Rapier 3D 胶囊体控制器与台阶自动跨步。

## 5. 与旧项目耦合的剥离与生命周期改进（Phase 5 执行）
- **移除**：`EmberCityEngine.ts` 的公寓返回门 (`58F 公寓`)、`store.state.flags.cathedralClimaxDone`、`chapter1Done`、`delivery` 任务逻辑、雨夜霓虹周边摩天楼环。
- **接入**：将外部环境从暮光雨夜改造为可随《万象之城》时段同步的晴朗/黄昏氛围（或保留入内时的静谧光影对比），由 `src/features/cathedral/types.ts` 定义的 `LandmarkInteriorAdapter` 接口接入主城存档。
- **新增模拟联动**：《万象之城》中已造访 `landmark_cathedral` 的真实居民将映射进入教堂长椅静坐、点烛或漫步，替代旧版硬编码固定访客。
- **资源释放**：旧版 `CathedralScene.dispose()` 仅关闭 Audio；Phase 5 必须补全 GPU `BufferGeometry` / `Material` / `Texture` / `AnimationMixer` / Rapier `World` 的完整释放逻辑，防止多次进出泄漏显存。
- **技术兼容验证**：新项目锁定 `three@0.188.0`，与 `archive/cathedral/src/cathedralShaders.ts` 的 `three/webgpu` + `three/tsl` 语法 100% 兼容。
