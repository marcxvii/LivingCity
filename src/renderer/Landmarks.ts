import * as THREE from 'three/webgpu';
import { mix, mx_noise_float, positionWorld, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { getTerrainHeight, lakeDistance, worldToGrid, isInsideGrid, type Landscape } from '../world/mapConfig';
import { cellKey } from '../world/roadNetwork';

// Batch by primitive, but clear a whole tree or ruin together when its site is built on.
export function landmarks(l: Landscape, rand: () => number) {
  // Wedge edges meet on radial lines without overlapping coplanar faces.
  const count = 13;
  const halfAngle = Math.PI / (2 * count);
  const wedge = new THREE.BoxGeometry();
  const vertices = wedge.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const radius = vertices.getX(i) > 0 ? 4 : 3;
    vertices.setXY(i, radius * Math.cos(halfAngle), Math.sign(vertices.getY(i)) * radius * Math.sin(halfAngle));
  }
  wedge.computeVertexNormals();
  const shapes = {
    wedge,
    rock: new THREE.DodecahedronGeometry(1),
    crown: new THREE.IcosahedronGeometry(1, 1),
    pillar: new THREE.CylinderGeometry(0.77, 1, 1, 8),
    block: new THREE.BoxGeometry(),
    spire: new THREE.ConeGeometry(1, 1, 7),
    leaf: new THREE.OctahedronGeometry(1),
    falls: new THREE.CylinderGeometry(0.76, 1, 1, 10),
  };
  type Shape = keyof typeof shapes;
  type Sample = { matrix: THREE.Matrix4; color: THREE.Color; cells: number[] };
  const batches = new Map<Shape, Sample[]>();
  const dummy = new THREE.Object3D();
  const height = (x: number, z: number) => getTerrainHeight(x, z, l);
  let cells: number[] = [];
  function site(x: number, z: number, r: number) {
    cells = [];
    const a = worldToGrid(x - r, z - r),
      b = worldToGrid(x + r, z + r);
    for (let i = a.x; i <= b.x; i++)
      for (let j = a.z; j <= b.z; j++) if (isInsideGrid(i, j)) cells.push(cellKey(i, j));
  }
  function add(
    shape: Shape,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    tilt = 0,
  ) {
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, yaw, tilt, 'YXZ');
    dummy.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(color), cells });
  }
  function arcade(x: number, y: number, z: number, n: number, stone: number) {
    site(x + 4 * n, z, 4 * n + 2);
    for (let i = 0; i <= n; i++) {
      const u = x + i * 8;
      add('block', stone, u, y + 2.5, z, 2, 5.8, 2);
      for (const v of [0.45, 5.8]) add('block', 0xcfc3a2, u, y + v, z, 2.6, 0.8, 2.6);
      if (i === n) break;
      for (let j = 0; j < count; j++) {
        const angle = (2 * j + 1) * halfAngle;
        add('wedge', j % 3 ? stone : 0xb8ac92, u + 4, y + 6.2, z, 1, 1, 2, 0, angle);
      }
      add('block', stone, u + 4, y + 10.3, z, 8, 0.78, 2.6);
      add('block', 0x839843, u + 4, y + 10.865, z, 8, 0.35, 2.55);
    }
  }
  function palm(x: number, z: number) {
    const h = 6 + rand() * 6,
      y = height(x, z);
    site(x, z, 3);
    add('pillar', 0x89532b, x, y + h / 2, z, 0.28, h, 0.28, 0, 0.12);
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4,
        r = 1.45 + rand();
      add(
        'leaf',
        [0x448447, 0x89b83f, 0x2d7743][k % 3]!,
        x - h * 0.06 + r * Math.cos(a),
        y + h + ((k % 3) - 1) * 0.58,
        z - r * Math.sin(a),
        r * 1.26,
        0.31,
        0.78,
        a,
        ((k % 3) - 1) * 0.33,
      );
    }
  }
  if (l === 'forest') {
    arcade(-60, 0, -111, 4, 0x928b6a);
    arcade(-119, -2, -51, 2, 0x827c62);
    for (let i = 0; i < 710; i++) {
      const x = rand() * 480 - 280,
        z = rand() * 410 - 260;
      if (
        lakeDistance(x, z, l) < 5 ||
        Math.abs(z + 4) < 21 ||
        height(x, z) < 0 ||
        (z > -53 && Math.abs(x + 112) < 47) ||
        (z > -120 && z < -100 && x > -67 && x < -20)
      )
        continue;
      const h = 13 + rand() * 21,
        y = height(x, z),
        r = h / 13;
      site(x, z, 5);
      add('pillar', 0x624331, x, y + h * 0.36, z, r, h * 0.78, r);
      for (let j = 0; j < 8; j++) {
        const a = j * 2.4;
        const dx = Math.cos(a),
          dz = -Math.sin(a);
        add('rock', 0x555331, x + dx * r, y + 1, z + dz * r, r * 2.1, r * 0.71, r * 0.53, a, -0.48);
        add('pillar', 0x63452e, x + dx * 1.8, y + h * 0.67, z + dz * 1.8, r * 0.48, h * 0.41, r * 0.48, a, -0.58);
        const s = 3 + rand() * 4;
        add(
          'crown',
          [0x245944, 0x417938, 0x709b3c, 0x94b93d][j % 4]!,
          x + dx * 5,
          y + h * 0.82 + rand() * 5,
          z + dz * 5,
          s,
          s * 0.76,
          s,
        );
        add('pillar', 0x486233, x + dx * 6, y + h * 0.72, z + dz * 6, 0.09, rand() * 11 + 3, 0.09);
      }
    }
  }
  if (l === 'desert') {
    // Meet the underside of the first step without overlapping its sides.
    add('block', 0xb9783e, -113, 0.7, -160, 39, 8.4, 39);
    for (let k = 0; k < 14; k++) {
      const w = 39 - k * 2.6;
      add('block', k % 2 ? 0xd79a53 : 0xe0a356, -113, 6 + k * 2, -160, w, 2.2, w);
    }
    for (const [x, z] of [
      [-67, -104],
      [-147, -76],
      [8, -45],
    ] as const) {
      site(x, z, 19);
      for (let j = 0; j < 5; j++) add('block', 0xc58442, x, 0.32 * j, z, 31 - j, 0.5, 15 - j);
      for (let j = -2; j <= 2; j++)
        for (const side of [-1, 1]) {
          const u = x + j * 6,
            v = z + side * 4,
            h = rand() < 0.2 ? 4 : 12;
          add('pillar', 0xd39b54, u, 1 + h / 2, v, 1.15, h, 1.15);
          for (const dy of [1.7, h + 1]) add('pillar', 0xffca74, u, dy, v, 1.55, 1, 1.55);
          if (h === 12 && j < 2) add('block', 0xe2a855, u + 3, 14, v, 6, 1.45, 2.9);
        }
      for (const side of [-1, 1]) {
        add('block', 0xd98a39, x + side * 17, 8, z + 9, 2.2, 16, 2.2);
        add('spire', 0xffcb55, x + side * 17, 17.4, z + 9, 1.6, 3, 1.6);
      }
    }
  }
  if (l === 'coast' || l === 'desert') {
    for (let i = 0; i < 1600; i++) {
      const x = rand() * 310 - 260,
        z = rand() * 120 - 137,
        d = lakeDistance(x, z, l);
      if (d > 5 && d < 17 && Math.sin(x / 10) > -0.25 && (l === 'coast' || z > -89)) palm(x, z);
    }
  }
  if (l === 'glacier' || l === 'volcano' || l === 'coast' || l === 'desert') {
    for (let i = 0; i < 1600; i++) {
      const x = rand() * 340 - 265,
        z = rand() * 180 - 183,
        d = lakeDistance(x, z, l);
      if (l === 'glacier' && z < -90 && height(x, z) > 2) continue;
      if (d > 15 || (d < 0 && l !== 'glacier') || Math.sin(x / 8 + z / 15) < 0.1) continue;
      site(x, z, 3);
      const y = height(x, z);
      if (l === 'glacier' && d < 0) {
        add('rock', 0xbfeeff, x, -0.68, z, rand() * 3 + 0.6, 0.55, rand() * 4, rand() * 3);
      } else if (l === 'glacier' || l === 'volcano') {
        const h = (rand() ** 3 * 19 + 2) * (z > -60 ? 0.35 : 1);
        add(
          l === 'glacier' ? 'leaf' : 'pillar',
          l === 'glacier' ? (i % 2 ? 0x7ed3f1 : 0xb5eaff) : i % 2 ? 0x332838 : 0x55414a,
          x,
          y + h * 0.28,
          z,
          2.6,
          l === 'glacier' ? h * 0.69 : h,
          2.6,
          rand() * 3,
          rand() * 0.65 - 0.33,
        );
      } else
        add(
          'rock',
          l === 'coast' ? 0x947b61 : 0xc38246,
          x,
          y,
          z,
          rand() * 2,
          rand() * 1.5,
          rand() * 2,
          rand() * 3,
        );
    }
  }
  if (l === 'volcano') {
    cells = [];
    // Broken basalt ridges behind the vent.
    for (let i = 0; i < 130; i++) {
      const x = rand() * 490 - 255,
        z = -255 - rand() * 135,
        r = 18 + rand() * 48;
      add('rock', i % 2 ? 0x44333c : 0x573f3b, x, -5, z, r, 12 + rand() * 58, r, rand() * 3, rand() * 0.8);
    }
  }
  if (l === 'sky') {
    cells = [];
    for (let i = 0; i < 42; i++) {
      const x = i === 0 ? -48 : rand() * 760 - 380,
        z = i === 0 ? -161 : -190 - rand() * 460,
        r = i === 0 ? 23 : 7 + rand() * 22,
        y = i === 0 ? 9 : rand() * 70 - 30;
      add('spire', 0x827871, x, y - r, z, r, 2 * r, r, 0, Math.PI);
      add('pillar', 0x857e70, x, y - 2, z, r, 5, r);
      add('rock', 0x89b64e, x, y, z, r, 2.6, r);
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4;
        add(
          'rock',
          0x998d7b,
          x + r * 0.68 * Math.cos(a),
          y - 6,
          z + r * 0.68 * Math.sin(a),
          r * 0.31,
          r * 0.32,
          r * 0.31,
        );
      }
      for (let j = 0; j < 8; j++) {
        const a = j * 2.4;
        add(
          'crown',
          j % 2 ? 0x537b48 : 0x739c45,
          x + r * 0.58 * Math.sin(a),
          y + 3,
          z + r * 0.58 * Math.cos(a),
          3,
          4,
          3,
        );
      }
      if (i % 5 === 0 && r > 13) {
        const length = y + 69;
        add('falls', 0xffffff, x, y + 1 - length / 2, z + r * 0.92, 3, length, 1.5);
        add('rock', 0x70cad8, x, y + 1.3, z + r * 0.79, 3.2, 0.6, r * 0.28);
      }
      if (i % 3) continue;
      add('pillar', 0xe3d4af, x, y + 7, z, 3, 13, 3);
      add('spire', 0x508c82, x, y + 17, z, 3.7, 8, 3.7);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * 1080 - 540,
        z = rand() * 980 - 540;
      add('crown', i % 2 ? 0xfffcf4 : 0xe7f4ff, x, -67 + rand() * 29, z, 26 + rand() * 50, 14 + rand() * 12, 38);
    }
    arcade(-96, 0, -65, 5, 0xe5d5b3);
  }
  const meshes: THREE.InstancedMesh[] = [];
  const writers: ((occupied: Set<number>) => void)[] = [];
  for (const shape of Object.keys(shapes) as Shape[]) {
    const list = batches.get(shape);
    if (!list) {
      shapes[shape].dispose();
      continue;
    }
    const mat = new THREE.MeshStandardNodeMaterial({ flatShading: true });
    if (shape === 'falls') {
      const streak = mx_noise_float(vec2(positionWorld.x.mul(2.4), positionWorld.y.mul(0.23).add(time.mul(3))));
      mat.transparent = true;
      mat.depthWrite = false;
      mat.colorNode = mix(vec3(0.16, 0.66, 0.8), vec3(1, 1, 1), streak.add(0.55));
      mat.opacityNode = smoothstep(-58, -14, positionWorld.y).mul(streak.mul(0.25).add(0.72));
    }
    const mesh = new THREE.InstancedMesh(shapes[shape], mat, list.length);
    mesh.castShadow = mesh.receiveShadow = shape !== 'falls';
    meshes.push(mesh);
    writers.push((occupied) => {
      mesh.count = 0;
      for (const item of list) {
        if (item.cells.some((k) => occupied.has(k))) continue;
        mesh.setMatrixAt(mesh.count, item.matrix);
        mesh.setColorAt(mesh.count++, item.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }
  return {
    meshes,
    update(occupied: Set<number>) {
      for (const write of writers) write(occupied);
    },
  };
}
