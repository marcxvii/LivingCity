import type { Landscape } from '../world/mapConfig';
import * as THREE from 'three/webgpu';
import { lakeDistance, getRiverCenterX, getRiverHalfWidth, getTerrainHeight, isWaterCell, MAP_CONFIG, worldToGrid } from '../world/mapConfig';

export const BRIDGE_Z = -36;

// Follow both banks with metre-wide strips. Keep the flat plateau and valley rim coarse.
export function valleyGeometry(size: number, landscape?: Landscape) {
  const half = size / 2;
  const rows = 430;
  const columns: number[] = [];
  const vertices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row - rows / 2;
    const z = Math.sign(t) * (Math.abs(t) <= 60 ? Math.abs(t) * 2 : 120 + (Math.abs(t) - 60) * (half - 120) / (rows / 2 - 60));
    const center = getRiverCenterX(z);
    const width = getRiverHalfWidth(z);
    columns.length = 0;
    function strip(start: number, end: number, count: number) {
      for (let i = 0; i < count; i++) columns.push(start + (end - start) * i / count);
    }
    strip(-half, -180, 70);
    strip(-180, 20, 100);
    strip(20, center - width - 12, 28);
    strip(center - width - 12, center - width + 6, 18);
    strip(center - width + 6, center + width - 6, 8);
    strip(center + width - 6, center + width + 12, 18);
    strip(center + width + 12, half, 56);
    columns.push(half);
    for (const x of columns) vertices.push(x, getTerrainHeight(x, z, landscape), z);
  }
  const geometry = new THREE.PlaneGeometry(size, size, columns.length - 1, rows);
  geometry.attributes.position!.array.set(vertices);
  if (landscape === 'coast') {
    const shore = columnsFor(vertices, (x, z) => lakeDistance(x, z, landscape));
    geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  }
  geometry.computeVertexNormals();
  return geometry;
}

function columnsFor(vertices: number[], sample: (x: number, z: number) => number) {
  const values = [];
  for (let i = 0; i < vertices.length; i += 3) values.push(sample(vertices[i]!, vertices[i + 2]!));
  return values;
}

export function waterSurface(terrain: THREE.BufferGeometry, landscape: Landscape) {
  const geo = new THREE.BufferGeometry();
  const pos = terrain.getAttribute('position').clone();
  const depth = [], flow = [], magma = [], indices = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    depth.push(MAP_CONFIG.waterLevelY - pos.getY(i));
    pos.setY(i, MAP_CONFIG.waterLevelY);
    const river = Math.abs(x - getRiverCenterX(z)) < getRiverHalfWidth(z) + 7;
    magma.push(!river && landscape === 'volcano' ? 1 : 0);
    if (river) flow.push((getRiverCenterX(z + 1) - getRiverCenterX(z - 1)) * 0.45, 0.9);
    else if (landscape === 'coast') flow.push(0.18, 0.66);
    else flow.push(landscape === 'forest' ? 0.78 : 0.28, 0.11);
  }
  const src = terrain.index!.array;
  for (let i = 0; i < src.length; i += 3) {
    const a = src[i]!, b = src[i + 1]!, c = src[i + 2]!;
    if (Math.max(depth[a]!, depth[b]!, depth[c]!) > 0) indices.push(a, b, c);
  }
  geo.setIndex(indices);
  geo.setAttribute('position', pos);
  geo.setAttribute('waterDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setAttribute('magma', new THREE.Float32BufferAttribute(magma, 1));
  geo.computeVertexNormals();
  return geo;
}

type Sample = { matrix: THREE.Matrix4; color: number };

export function riverbankScenery(random: () => number) {
  const group = new THREE.Group();
  const stones: Sample[] = [];
  const leaves: Sample[] = [];
  const blooms: Sample[] = [];
  const pose = new THREE.Object3D();
  function place(batch: Sample[], x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, color: number) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, random() * Math.PI * 2, tilt, 'YXZ');
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    batch.push({ matrix: pose.matrix.clone(), color });
  }

  const rockColors = [0xa69b85, 0xc9bda6, 0x928b82, 0xd5c8ae];
  const flowerColors = [0xffda72, 0xfff4cd, 0xc3a2df, 0xf49186];
  for (const side of [-1, 1]) {
    for (let start = -320; start < 320; start += 3 + random() * 7) {
      const gravel = random() < 0.45;
      const flower = flowerColors[Math.floor(random() * flowerColors.length)]!;
      const length = 3 + random() * 9;
      const offset = gravel ? random() * 2 : 2.6 + random() * 1.6;
      const count = Math.floor(length * (gravel ? 5 : 4));
      for (let i = 0; i < count; i++) {
        const z = start + random() * length;
        if (Math.abs(z - BRIDGE_Z) < 6) continue;
        const x = getRiverCenterX(z) + side * (getRiverHalfWidth(z) + offset + (random() - 0.5) * 3.5);
        const y = getTerrainHeight(x, z);
        const radius = gravel ? 0.16 + random() ** 3 * 1.12 : 0.48 + random() * 0.55;
        // Reserve the whole clump for non-buildable cells, even along diagonal shores.
        const min = worldToGrid(x - radius, z - radius);
        const max = worldToGrid(x + radius, z + radius);
        if (![min.x, max.x].every(gx => isWaterCell(gx, min.z) && isWaterCell(gx, max.z))) continue;
        if (gravel) {
          if (y + radius * 0.52 <= MAP_CONFIG.waterLevelY) continue;
          place(stones, x, y, z, radius, radius * 0.52, radius * 0.76, random() * 0.3, rockColors[Math.floor(random() * rockColors.length)]!);
        } else if (y > MAP_CONFIG.waterLevelY + 0.04) {
          place(leaves, x, y + radius * 0.19, z, radius, radius * 0.68, radius * 0.79, 0, random() < 0.5 ? 0x89af55 : 0xb7c65f);
          for (let j = 0; j < 5; j++) {
            const angle = random() * Math.PI * 2;
            const dx = Math.cos(angle) * radius * 0.5;
            const dz = Math.sin(angle) * radius * 0.5;
            const top = y + radius * (0.70 + random() * 0.09);
            place(blooms, x + dx, top, z + dz, 0.155, 0.14, 0.155, 0, flower);
          }
        }
      }
    }
  }

  function batch(samples: Sample[], geometry: THREE.BufferGeometry) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardNodeMaterial({ roughness: 0.92 }), samples.length);
    samples.forEach(({ matrix, color }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, new THREE.Color(color));
    });
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  batch(stones, new THREE.DodecahedronGeometry(1));
  batch(leaves, new THREE.IcosahedronGeometry(1, 1));
  batch(blooms, new THREE.IcosahedronGeometry(1));
  return group;
}
