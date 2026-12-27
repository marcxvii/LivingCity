export interface CathedralPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
  fov?: number;
  seated?: boolean;
}

/**
 * Mandatory Phase 2 Visual Acceptance Views covering exterior, plaza, entrance reveal,
 * nave panorama, vault upward look, floor caustics, seated pew, close-ups, organ & NPCs!
 */
export const CATHEDRAL_PRESETS: CathedralPreset[] = [
  {
    id: 'c01_distant_exterior',
    label: '远景圣堂',
    pos: [38.0, 18.0, 134.0],
    target: [0.0, 32.0, 12.0],
    fov: 50,
  },
  {
    id: 'c02_plaza_facade',
    label: '广场正立面',
    pos: [-6.0, 4.4, 92.0],
    target: [0.0, 30.0, 22.0],
    fov: 58,
  },
  {
    id: 'c03_entrance_reveal',
    label: '正门初入',
    pos: [0.0, 3.02, 23.2],
    target: [0.0, 11.2, -32.0],
    fov: 58,
  },
  {
    id: 'c04_nave_altar',
    label: '中殿望祭坛',
    pos: [0.0, 3.12, 12.5],
    target: [0.0, 10.6, -54.0],
    fov: 58,
  },
  {
    id: 'c05_vault_up',
    label: '仰望穹顶',
    pos: [0.0, 3.02, 6.0],
    target: [0.0, 31.5, -16.0],
    fov: 66,
  },
  {
    id: 'c06_floor_projection',
    label: '彩窗地面投影',
    pos: [3.2, 4.2, 10.5],
    target: [-2.4, 1.4, -10.0],
    fov: 56,
  },
  {
    id: 'c07_pew_seated',
    label: '长椅静坐',
    pos: [-4.55, 3.04, -2.0],
    target: [0.0, 9.2, -55.0],
    fov: 58,
    seated: true,
  },
  {
    id: 'c08_altar_sculpture',
    label: '祭坛天使近景',
    pos: [-4.2, 4.4, -36.5],
    target: [0.0, 8.0, -55.0],
    fov: 48,
  },
  {
    id: 'c09_organ_loft',
    label: '管风琴与西窗',
    pos: [0.0, 6.5, -6.0],
    target: [0.0, 19.5, 24.0],
    fov: 56,
  },
  {
    id: 'c10_npcs_praying',
    label: '祈祷与访客',
    pos: [1.6, 2.95, -35.8],
    target: [3.6, 2.45, -42.2],
    fov: 50,
  },
  {
    id: 'c11_candle_alcove',
    label: '祈愿烛台',
    pos: [-10.0, 2.85, 11.0],
    target: [-11.4, 2.38, 8.5],
    fov: 50,
  },
];

export interface DialogueNode {
  speaker: string;
  text: string;
  replies: Array<{ label: string; next?: number }>;
}

/**
 * Quiet, poetic multi-turn conversation with Sister Serene (守灯人·瑟琳).
 */
export const SISTER_SERENE_DIALOGUE: DialogueNode[] = [
  {
    speaker: '守灯人 · 瑟琳',
    text: '外面的雨还没停吧。每一次穿过那扇石门，城市的霓虹声都会慢下来，像沉到水面以下。欢迎你，旅人。',
    replies: [
      { label: '这座教堂为什么还保留在钢铁城市里？', next: 1 },
      { label: '这些彩色光线很温柔，让人想坐下来。', next: 2 },
      { label: '我想再安静地走一走。', next: undefined },
    ],
  },
  {
    speaker: '守灯人 · 瑟琳',
    text: '越是往高处生长的城市，越需要一处让人愿意仰望却不赶路的地方。这里没有钟表提醒你迟到，只有风琴、彩窗和还没燃尽的烛火。',
    replies: [
      { label: '你一直在这里守着这些蜡烛吗？', next: 3 },
      { label: '谢谢你。', next: undefined },
    ],
  },
  {
    speaker: '守灯人 · 瑟琳',
    text: '西侧借的是黄昏最后的琥珀色，东侧留的是雨夜的靛蓝。如果你累了，挑一张空着的长椅坐下吧——抬头看看柱顶的星光，很多念头会自己安静下来。',
    replies: [
      { label: '这些声音……是合唱吗？', next: 3 },
      { label: '好，我去坐一会儿。', next: undefined },
    ],
  },
  {
    speaker: '守灯人 · 瑟琳',
    text: '是管风琴和很老的圣咏。侧廊还有几支没点亮的祈愿蜡烛，如果你想替自己或某段回忆留一点光，随时可以走过去点亮它。',
    replies: [
      { label: '我会去点一支蜡烛。', next: undefined },
    ],
  },
];

export const CATHEDRAL_META_FALLBACK = {
  naveFloorY: 1.4,
  sanctuaryFloorY: 2.8,
  portalThresholdZ: 24.0,
  narthexEndZ: 16.0,
};
