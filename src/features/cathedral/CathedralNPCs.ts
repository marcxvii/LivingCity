import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type NPCAnimState = 'Idle' | 'Breathe' | 'Walk' | 'SitChair' | 'Talk' | 'Work';

export interface NPCMeta {
  id: string;
  name: string;
  model: string;
  gender: 'male' | 'female';
  role: 'sister' | 'caretaker' | 'seated' | 'walker' | 'candle' | 'plaza_talk' | 'plaza_walker';
  pos: [number, number, number];
  rotY: number;
  waypoints?: Array<[number, number, number]>;
  seatIndex?: number;
  speed?: number;
}

interface ActiveNPC {
  meta: NPCMeta;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<NPCAnimState, THREE.AnimationAction>>;
  currentState: NPCAnimState;
  wpIndex: number;
  pauseTimer: number;
  behaviorTimer: number;
  targetYaw: number;
  baseY: number;
}

const BUTT_Y_MALE = 0.458;
const BUTT_Y_FEMALE = 0.443;

/**
 * Commercial-grade Cathedral NPC Manager using MIT Microsoft Rocketbox avatars (`npc_v3`).
 * Sister Serene, caretaker, seated worshippers grounded flush on pew cushions, candle lighter & plaza visitors!
 */
export class CathedralNPCManager {
  public readonly group = new THREE.Group();
  private npcs: ActiveNPC[] = [];
  private visitorNPCs: ActiveNPC[] = [];
  private avatarCache = new Map<string, THREE.Object3D>();
  private clipBanks: Record<'male' | 'female', Partial<Record<NPCAnimState, THREE.AnimationClip>>> = {
    male: {},
    female: {},
  };
  private occupiedSeats = new Set<number>();

  /** Map real Living City residents visiting the Cathedral onto real Rocketbox avatars in quiet side aisles! */
  public syncCityVisitors(visitors: Array<{ id: number; name: string; outfitColor: number }>): void {
    for (const v of this.visitorNPCs) {
      v.mixer.stopAllAction();
      v.mixer.uncacheRoot(v.root);
    }
    this.visitorNPCs = [];
    const existing = this.group.getObjectByName('CityVisitorSlots');
    if (existing) this.group.remove(existing);
    if (visitors.length === 0 || this.avatarCache.size === 0) return;

    const grp = new THREE.Group();
    grp.name = 'CityVisitorSlots';
    const slots: Array<{ pos: [number, number, number]; rotY: number; model: string; gender: 'male' | 'female' }> = [
      { pos: [-9.2, 1.40, -10.5], rotY: 2.55, model: 'f_01.glb', gender: 'female' },
      { pos: [9.4, 1.40, -14.2], rotY: -2.45, model: 'm_01.glb', gender: 'male' },
      { pos: [-9.8, 1.40, -24.0], rotY: 2.75, model: 'm_02.glb', gender: 'male' },
      { pos: [9.6, 1.40, -27.5], rotY: -2.65, model: 'f_02.glb', gender: 'female' },
      { pos: [-9.0, 1.40, 2.0], rotY: 2.40, model: 'f_07.glb', gender: 'female' },
      { pos: [9.0, 1.40, 4.5], rotY: -2.35, model: 'm_08.glb', gender: 'male' },
    ];
    visitors.slice(0, slots.length).forEach((v, idx) => {
      const slot = slots[idx]!;
      const src = this.avatarCache.get(slot.model);
      if (!src) return;
      const cloned = SkeletonUtils.clone(src);
      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = idx < 2;
        mesh.receiveShadow = true;
      });
      const wrapper = new THREE.Group();
      wrapper.add(cloned);
      wrapper.position.set(...slot.pos);
      wrapper.rotation.y = slot.rotY;

      const mixer = new THREE.AnimationMixer(cloned);
      const bank = this.clipBanks[slot.gender];
      const actions: Partial<Record<NPCAnimState, THREE.AnimationAction>> = {};
      for (const [k, clip] of Object.entries(bank) as Array<[NPCAnimState, THREE.AnimationClip]>) {
        actions[k] = mixer.clipAction(clip);
      }
      const startAction = actions.Breathe || actions.Idle;
      if (startAction) {
        startAction.play();
        startAction.time = ((v.id + idx) * 0.91) % Math.max(0.5, startAction.getClip().duration);
      }
      grp.add(wrapper);
      this.visitorNPCs.push({
        meta: {
          id: `city_visitor_${v.id}`,
          name: v.name,
          model: slot.model,
          gender: slot.gender,
          role: 'plaza_talk',
          pos: slot.pos,
          rotY: slot.rotY,
        },
        root: wrapper,
        mixer,
        actions,
        currentState: 'Breathe',
        wpIndex: 0,
        pauseTimer: 0,
        behaviorTimer: 5 + idx * 1.3,
        targetYaw: slot.rotY,
        baseY: slot.pos[1],
      });
    });
    this.group.add(grp);
  }

  async load(
    loader: GLTFLoader,
    pewSeats: Array<{ pos: number[]; eyePos: number[]; side: string }>,
    _sisterPos: [number, number, number],
    caretakerWps: Array<[number, number, number]>,
    visitorWps: Array<[number, number, number]>,
    plazaWalkers: Array<[number, number, number]>,
    plazaTalkPair: Array<{ pos: [number, number, number]; rotY: number }>,
    candleSpot: { pos: [number, number, number]; rotY: number },
  ): Promise<void> {
    this.group.name = 'Cathedral_NPCs_v3';

    const avatarFiles = [
      'sister_serene.glb',
      'biz_m1.glb',
      'biz_f2.glb',
      'f_01.glb',
      'f_02.glb',
      'f_07.glb',
      'm_01.glb',
      'm_02.glb',
      'm_08.glb',
    ];

    const cache = this.avatarCache;
    cache.clear();
    let maleAnimsGltf!: { animations: THREE.AnimationClip[] };
    let femaleAnimsGltf!: { animations: THREE.AnimationClip[] };
    await Promise.all([
      loader.loadAsync('/models/npc_v3/anims_male.glb'),
      loader.loadAsync('/models/npc_v3/anims_female.glb'),
      ...avatarFiles.map(async (f) => {
        try {
          const g = await loader.loadAsync(`/models/npc_v3/${f}`);
          // Normalize materials ONCE per cached avatar model (eliminates GPU texture/material bloat!)
          g.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              const sm = m as THREE.MeshStandardMaterial;
              if (sm) {
                sm.roughness = Math.max(0.76, sm.roughness ?? 0.8);
                sm.metalness = 0.02;
                if (sm.name?.toLowerCase().includes('hair') || sm.transparent) {
                  sm.alphaTest = 0.42;
                  sm.transparent = false;
                  sm.depthWrite = true;
                  sm.side = THREE.DoubleSide;
                }
                // Restyle Sister Serene from corporate brown office suit into soft slate-indigo caretaker attire (readable folds, zero pitch black!)
                if (f === 'sister_serene.glb' && !sm.name?.toLowerCase().includes('skin') && !sm.name?.toLowerCase().includes('face') && !sm.name?.toLowerCase().includes('hair') && !sm.name?.toLowerCase().includes('eye') && !sm.name?.toLowerCase().includes('head')) {
                  sm.color.setHex(0x889ec4);
                  sm.roughness = 0.88;
                  sm.emissive = new THREE.Color(0x141e32);
                  sm.emissiveIntensity = 0.22;
                }
              }
            });
          });
          cache.set(f, g.scene);
        } catch (err) {
          console.warn(`Cathedral NPC v3 failed: ${f}`, err);
        }
      }),
    ]).then(([m, f]) => {
      maleAnimsGltf = m;
      femaleAnimsGltf = f;
    });

    const clipBanks = this.clipBanks;
    clipBanks.male = {};
    clipBanks.female = {};
    for (const [gender, gltf] of [['male', maleAnimsGltf], ['female', femaleAnimsGltf]] as const) {
      for (const clip of gltf.animations) {
        const key = clip.name as NPCAnimState;
        if (['Idle', 'Breathe', 'Walk', 'SitChair', 'Talk', 'Work'].includes(key)) {
          clipBanks[gender][key] = clip;
        }
      }
    }

    const seatIndices = [4, 19, 34].filter((idx) => idx < pewSeats.length);
    seatIndices.forEach((i) => this.occupiedSeats.add(i));

    const defs: NPCMeta[] = [
      {
        id: 'sister_serene',
        name: '守灯人 · 瑟琳',
        model: 'sister_serene.glb',
        gender: 'female',
        role: 'sister',
        // Stand cleanly on flat tiled crossing floor (Y=1.40) right beside sanctuary stairs — zero ankle clipping!
        pos: [2.85, 1.40, -39.6],
        rotY: -0.35,
      },
      {
        id: 'caretaker',
        name: '司事',
        model: 'biz_m1.glb',
        gender: 'male',
        role: 'caretaker',
        pos: caretakerWps[0] ?? [0, 1.4, 0],
        rotY: Math.PI,
        waypoints: caretakerWps,
        speed: 0.72,
      },
      {
        id: 'visitor_a',
        name: '访客',
        model: 'f_07.glb',
        gender: 'female',
        role: 'walker',
        pos: visitorWps[0] ?? [-2, 1.4, 0],
        rotY: Math.PI,
        waypoints: visitorWps,
        speed: 0.62,
      },
      {
        id: 'visitor_b',
        name: '访客',
        model: 'm_02.glb',
        gender: 'male',
        role: 'walker',
        pos: visitorWps[2] ?? visitorWps[0] ?? [2, 1.4, 0],
        rotY: 0.0,
        waypoints: [...visitorWps.slice(2), ...visitorWps.slice(0, 2)],
        speed: 0.58,
      },
      {
        id: 'candle_visitor',
        name: '点烛者',
        model: 'biz_f2.glb',
        gender: 'female',
        role: 'candle',
        pos: candleSpot.pos,
        rotY: candleSpot.rotY,
      },
      ...seatIndices.map((sIdx, k) => {
        const isFemale = k === 1;
        const buttY = isFemale ? BUTT_Y_FEMALE : BUTT_Y_MALE;
        const seat = pewSeats[sIdx]!;
        return {
          id: `seated_${k}`,
          name: '静坐市民',
          model: k === 0 ? 'm_01.glb' : k === 1 ? 'f_02.glb' : 'm_08.glb',
          gender: (isFemale ? 'female' : 'male') as 'male' | 'female',
          role: 'seated' as const,
          pos: [seat.pos[0] ?? 0, (seat.pos[1] ?? 1.9) - buttY, (seat.pos[2] ?? 0) + 0.04] as [number, number, number],
          rotY: Math.PI,
          seatIndex: sIdx,
        };
      }),
      {
        id: 'plaza_talk_0',
        name: '交谈市民',
        model: 'f_01.glb',
        gender: 'female',
        role: 'plaza_talk',
        pos: plazaTalkPair[0]?.pos ?? [-6, 0, 56],
        rotY: plazaTalkPair[0]?.rotY ?? 0,
      },
      {
        id: 'plaza_talk_1',
        name: '交谈市民',
        model: 'm_08.glb',
        gender: 'male',
        role: 'plaza_talk',
        pos: plazaTalkPair[1]?.pos ?? [-5, 0, 56],
        rotY: plazaTalkPair[1]?.rotY ?? Math.PI,
      },
      {
        id: 'plaza_walker',
        name: '广场旅人',
        model: 'f_07.glb',
        gender: 'female',
        role: 'plaza_walker',
        pos: plazaWalkers[0] ?? [4, 0, 58],
        rotY: 0,
        waypoints: plazaWalkers,
        speed: 0.78,
      },
    ];

    defs.forEach((def, idx) => {
      const src = cache.get(def.model);
      if (!src) return;
      const cloned = SkeletonUtils.clone(src);

      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = def.role === 'sister' || idx < 5;
        mesh.receiveShadow = true;
      });

      const wrapper = new THREE.Group();
      wrapper.add(cloned);
      wrapper.position.set(...def.pos);
      wrapper.rotation.y = def.rotY;

      const mixer = new THREE.AnimationMixer(cloned);
      const bank = clipBanks[def.gender];
      const actions: Partial<Record<NPCAnimState, THREE.AnimationAction>> = {};
      for (const [k, clip] of Object.entries(bank) as Array<[NPCAnimState, THREE.AnimationClip]>) {
        actions[k] = mixer.clipAction(clip);
      }

      let initState: NPCAnimState = 'Breathe';
      if (def.role === 'seated') initState = 'SitChair';
      else if (def.role === 'caretaker' || def.role === 'walker' || def.role === 'plaza_walker') initState = 'Walk';
      else if (def.role === 'plaza_talk') initState = idx % 2 === 0 ? 'Talk' : 'Breathe';
      else if (def.role === 'candle') initState = 'Work';
      else if (def.role === 'sister') initState = 'Breathe';

      const startAction = actions[initState] || actions.Idle;
      if (startAction) {
        startAction.play();
        startAction.time = (idx * 0.73) % Math.max(0.5, startAction.getClip().duration);
      }

      this.group.add(wrapper);
      this.npcs.push({
        meta: def,
        root: wrapper,
        mixer,
        actions,
        currentState: initState,
        wpIndex: 1,
        pauseTimer: 1.5 + (idx % 4) * 1.4,
        behaviorTimer: 3.0 + (idx % 3) * 2.5,
        targetYaw: def.rotY,
        baseY: def.pos[1],
      });
    });
  }

  dispose(): void {
    for (const n of this.npcs) {
      n.mixer.stopAllAction();
      n.mixer.uncacheRoot(n.root);
    }
    for (const v of this.visitorNPCs) {
      v.mixer.stopAllAction();
      v.mixer.uncacheRoot(v.root);
    }
    this.npcs = [];
    this.visitorNPCs = [];
    this.avatarCache.clear();
    this.group.clear();
  }

  private switchState(npc: ActiveNPC, next: NPCAnimState, fade = 0.45): void {
    if (npc.currentState === next) return;
    const prevAct = npc.actions[npc.currentState];
    const nextAct = npc.actions[next] || npc.actions.Idle;
    if (!nextAct) return;
    nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    if (prevAct && prevAct !== nextAct) prevAct.fadeOut(fade);
    npc.currentState = next;
  }

  isSeatOccupied(seatIndex: number): boolean {
    return this.occupiedSeats.has(seatIndex);
  }

  getSisterPosition(): THREE.Vector3 {
    const s = this.npcs.find((n) => n.meta.role === 'sister');
    return s ? s.root.position.clone() : new THREE.Vector3(2.85, 1.4, -39.6);
  }

  getRadarNPCs(): Array<{ id: string; label: string; x: number; z: number; named: boolean }> {
    return this.npcs.map((n) => ({
      id: n.meta.id,
      label: n.meta.name,
      x: n.root.position.x,
      z: n.root.position.z,
      named: n.meta.role === 'sister',
    }));
  }

  update(dt: number, playerPos: THREE.Vector3, talkingToSister: boolean): void {
    for (const v of this.visitorNPCs) {
      if (v.root.position.distanceTo(playerPos) < 62) v.mixer.update(dt);
    }
    for (const npc of this.npcs) {
      const dist = npc.root.position.distanceTo(playerPos);
      if (dist < 68) npc.mixer.update(dt);

      let diff = npc.targetYaw - npc.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      npc.root.rotation.y += diff * Math.min(1, dt * 3.8);

      if (npc.meta.role === 'sister') {
        if (talkingToSister || dist < 4.5) {
          npc.targetYaw = Math.atan2(playerPos.x - npc.root.position.x, playerPos.z - npc.root.position.z);
          this.switchState(npc, talkingToSister ? 'Talk' : 'Breathe', 0.35);
        } else {
          npc.targetYaw = -0.35;
          this.switchState(npc, 'Breathe', 0.45);
        }
      } else if (npc.meta.role === 'candle') {
        npc.behaviorTimer -= dt;
        if (npc.behaviorTimer <= 0) {
          const next: NPCAnimState = npc.currentState === 'Work' ? 'Breathe' : 'Work';
          this.switchState(npc, next, 0.55);
          npc.behaviorTimer = next === 'Breathe' ? 6.5 : 4.2;
        }
      } else if (npc.meta.role === 'plaza_talk') {
        npc.behaviorTimer -= dt;
        if (npc.behaviorTimer <= 0) {
          this.switchState(npc, npc.currentState === 'Talk' ? 'Breathe' : 'Talk', 0.45);
          npc.behaviorTimer = 4.5 + Math.random() * 3.5;
        }
      } else if (npc.meta.role === 'seated') {
        npc.root.position.y = npc.baseY;
      } else if (npc.meta.waypoints && npc.meta.waypoints.length > 1) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer -= dt;
          this.switchState(npc, 'Breathe', 0.4);
          continue;
        }
        if (dist < 1.55) {
          npc.targetYaw = Math.atan2(playerPos.x - npc.root.position.x, playerPos.z - npc.root.position.z);
          this.switchState(npc, 'Breathe', 0.35);
          continue;
        }
        const wp = npc.meta.waypoints[npc.wpIndex]!;
        const dx = wp[0] - npc.root.position.x;
        const dz = wp[2] - npc.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.38) {
          npc.wpIndex = (npc.wpIndex + 1) % npc.meta.waypoints.length;
          npc.pauseTimer = 3.2 + Math.random() * 3.8;
          this.switchState(npc, 'Breathe', 0.45);
        } else {
          const spd = npc.meta.speed ?? 0.68;
          let avX = 0, avZ = 0;
          for (const other of this.npcs) {
            if (other === npc) continue;
            const odx = npc.root.position.x - other.root.position.x;
            const odz = npc.root.position.z - other.root.position.z;
            const od = Math.hypot(odx, odz);
            if (od > 0.01 && od < 1.15) {
              avX += (odx / od) * (1.15 - od) * 0.4;
              avZ += (odz / od) * (1.15 - od) * 0.4;
            }
          }
          const dirX = dx / d + avX;
          const dirZ = dz / d + avZ;
          const len = Math.hypot(dirX, dirZ) || 1;
          npc.root.position.x += (dirX / len) * spd * dt;
          npc.root.position.z += (dirZ / len) * spd * dt;
          npc.root.position.y = wp[1];
          npc.targetYaw = Math.atan2(dirX, dirZ);
          this.switchState(npc, 'Walk', 0.4);
        }
      }
    }
  }
}
