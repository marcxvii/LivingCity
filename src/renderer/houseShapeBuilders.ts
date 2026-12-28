import * as THREE from 'three/webgpu';
import {
  HOUSE_LIMITS,
  type HouseDesign,
  type HouseBayWindow,
  type AsymmetricRoofConfig,
} from '../house/houseTypes';
import {
  type FootprintRect,
  computeRoofWingRects,
  getHouseFootprint,
  computeFootprintBounds,
} from '../house/houseFootprint';
import {
  type ResolvedBayWindowGeometry,
  type PorchGeometryPlan,
  computeAsymmetricRoofGeometry,
} from '../house/houseShapes';
import {
  EXTERIOR_WALL_MATERIALS,
  ROOF_MATERIALS,
} from '../content/furniture';
import { getRoofTexture } from './houseFacadeEnhancements';

type Tracked = {
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
};

interface PointLike {
  x: number;
  z?: number;
  y?: number;
}

interface SlopeLike {
  uStart: number;
  uEnd: number;
  yEave: number;
  yRidge: number;
}

interface ClerestoryLike {
  u?: number;
  positionU?: number;
  uStart?: number;
  uEnd?: number;
  startU?: number;
  endU?: number;
  yBottom?: number;
  yTop?: number;
  yStart?: number;
  yEnd?: number;
  bottomY?: number;
  topY?: number;
}

interface RoofGeometryLike {
  ridgeAlongX: boolean;
  shortSlope: SlopeLike;
  longSlope: SlopeLike;
  gableProfile: Array<PointLike | [number, number]> | { points: Array<PointLike | [number, number]> };
  clerestoryBand: ClerestoryLike | null;
  chimneyAnchor: { x: number; y: number; z: number } | [number, number, number];
}

function geo<T extends THREE.BufferGeometry>(g: T, t: Tracked): T {
  t.trackGeo.push(g);
  return g;
}

function mat<T extends THREE.Material>(m: T, t: Tracked): T {
  t.trackMat.push(m);
  return m;
}

function box(
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
  t: Tracked,
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(...size), t), material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  height: number,
  position: [number, number, number],
  material: THREE.Material,
  t: Tracked,
  segments = 20,
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    geo(new THREE.CylinderGeometry(rt, rb, height, segments), t),
    material,
  );
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function beamBetween(
  parent: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number,
  depth: number,
  material: THREE.Material,
  t: Tracked,
): THREE.Mesh {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(length, thickness, depth), t), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function polygonPrism(
  parent: THREE.Object3D,
  points: Array<{ x: number; z: number }>,
  bottomY: number,
  height: number,
  material: THREE.Material,
  t: Tracked,
): THREE.Mesh {
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    if (i === 0) shape.moveTo(p.x, -p.z);
    else shape.lineTo(p.x, -p.z);
  });
  shape.closePath();
  const geometry = geo(
    new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
      curveSegments: 1,
    }),
    t,
  );
  // (x, y, zExtrude) --rotateX(-pi/2)--> (x, zExtrude, -y)
  // Since yShape = -p.z, the final coordinates are (p.x, zExtrude, p.z).
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bottomY, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function expandedPolygon(
  poly: Array<{ x: number; z: number }>,
  amount: number,
): Array<{ x: number; z: number }> {
  const center = poly.reduce(
    (acc, p) => ({ x: acc.x + p.x / poly.length, z: acc.z + p.z / poly.length }),
    { x: 0, z: 0 },
  );
  return poly.map((p) => {
    const dx = p.x - center.x;
    const dz = p.z - center.z;
    const length = Math.hypot(dx, dz) || 1;
    return { x: p.x + (dx / length) * amount, z: p.z + (dz / length) * amount };
  });
}

function rectInfo(rect: FootprintRect): { x0: number; x1: number; z0: number; z1: number; cx: number; cz: number } {
  const x0 = rect.x0;
  const x1 = rect.x1;
  const z0 = rect.z0;
  const z1 = rect.z1;
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}

function absoluteAnchorY(value: number, baseY: number): number {
  return value < baseY - 0.2 ? baseY + value : value;
}

function colorValue(value: unknown, fallback: string): THREE.Color {
  if (value instanceof THREE.Color) return value.clone();
  if (typeof value === 'string' || typeof value === 'number') {
    try {
      return new THREE.Color(value);
    } catch {
      return new THREE.Color(fallback);
    }
  }
  return new THREE.Color(fallback);
}

function wallMaterialForDesign(design: HouseDesign, t: Tracked): THREE.MeshStandardNodeMaterial {
  const d = design as unknown as Record<string, unknown>;
  const wallId = String(d.wallMaterialId ?? d.exteriorWallMaterialId ?? d.wallMatId ?? d.exteriorWallMat ?? '');
  const entry = (EXTERIOR_WALL_MATERIALS as readonly unknown[]).find((item) => {
    const candidate = item as Record<string, unknown>;
    return String(candidate.id ?? candidate.materialId ?? '') === wallId;
  }) as Record<string, unknown> | undefined;
  const source = entry;
  const color =
    source?.color ??
    source?.hex ??
    source?.swatchColor ??
    source?.baseColor;
  return mat(
    new THREE.MeshStandardNodeMaterial({
      color: colorValue(color, '#e8d7bc'),
      roughness: 0.88,
      metalness: 0,
    }),
    t,
  );
}

function roofIdForDesign(design: HouseDesign): string {
  const d = design as unknown as Record<string, unknown>;
  return String(d.roofMaterialId ?? d.roofMatId ?? d.roofMaterial ?? '');
}

export interface BayWindowBuildParams {
  parent: THREE.Group;
  bay: HouseBayWindow;
  resolved: ResolvedBayWindowGeometry;
  ox: number;
  halfT: number;
  extMat: THREE.Material;
  intMat: THREE.Material;
  trimMat: THREE.Material;
  glassMat: THREE.Material;
  roofMat: THREE.Material;
  stoneMat: THREE.Material;
  doorWoodMat: THREE.Material;
  brassMat: THREE.Material;
  isSelected?: boolean;
  isConflict?: boolean;
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
}

export function buildBayWindowMesh(p: BayWindowBuildParams): void {
  const t: Tracked = { trackGeo: p.trackGeo, trackMat: p.trackMat };
  const root = new THREE.Group();
  root.position.set(p.ox, 0, p.halfT);
  p.parent.add(root);

  const r = p.resolved as unknown as Record<string, unknown>;
  const sillY = Number(r.sillY ?? 0.78);
  const headY = Number(r.headY ?? 2.42);
  const rawPoly = p.resolved.localFloorPoly2D as unknown as PointLike[];
  const poly = rawPoly.map((point) => ({ x: point.x, z: point.z ?? point.y ?? 0 }));
  const wallL = poly[0]!;
  const outL = poly[1]!;
  const outR = poly[2]!;
  const wallR = poly[3]!;
  const height = Math.max(0.25, headY - sillY);
  const glassHeight = Math.max(0.2, height - 0.24);
  const glassCenterY = sillY + 0.12 + glassHeight / 2;

  // Masonry apron is a real closed prism, not a façade card.
  polygonPrism(root, poly, 0.02, Math.max(0.12, sillY - 0.08), p.extMat, t);

  // Interior reveal lining gives thickness when the camera looks through the glazing.
  const innerPoly = expandedPolygon(poly, -0.045);
  polygonPrism(root, innerPoly, sillY - 0.11, 0.045, p.intMat, t);

  // Projecting sill slab and a slightly smaller polished top nosing.
  polygonPrism(root, expandedPolygon(poly, 0.075), sillY - 0.09, 0.085, p.stoneMat, t);
  polygonPrism(root, expandedPolygon(poly, 0.045), sillY - 0.015, 0.04, p.trimMat, t);

  // Stone bottom cornice, visually separating corbelled masonry from the wall.
  polygonPrism(root, expandedPolygon(poly, 0.065), 0.01, 0.075, p.stoneMat, t);

  if (sillY >= 0.45) {
    const frontLength = Math.hypot(outR.x - outL.x, outR.z - outL.z);
    const count = frontLength > 2.15 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 1);
      const x = THREE.MathUtils.lerp(outL.x, outR.x, f);
      const z = THREE.MathUtils.lerp(outL.z, outR.z, f);
      const corbel = new THREE.Group();
      corbel.position.set(x, 0, z - 0.06);
      root.add(corbel);
      box(corbel, [0.13, 0.38, 0.24], [0, Math.max(0.2, sillY * 0.52), -0.06], p.stoneMat, t);
      box(corbel, [0.18, 0.085, 0.31], [0, Math.max(0.36, sillY - 0.16), -0.08], p.stoneMat, t);
      cylinder(
        corbel,
        0.085,
        0.06,
        0.13,
        [0, Math.max(0.24, sillY * 0.55), -0.17],
        p.stoneMat,
        t,
        12,
        [Math.PI / 2, 0, 0],
      );
    }
  }

  const edges: Array<[ { x: number; z: number }, { x: number; z: number } ]> = [
    [wallL, outL],
    [outL, outR],
    [outR, wallR],
  ];

  edges.forEach(([a, b], edgeIndex) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const angle = -Math.atan2(dz, dx);
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const group = new THREE.Group();
    group.position.set(mx, 0, mz);
    group.rotation.y = angle;
    root.add(group);

    // Thick perimeter joinery, transom and sill rails.
    box(group, [0.095, height, 0.095], [-length / 2, sillY + height / 2, 0], p.trimMat, t);
    box(group, [0.095, height, 0.095], [length / 2, sillY + height / 2, 0], p.trimMat, t);
    box(group, [length + 0.07, 0.105, 0.105], [0, sillY + 0.08, 0], p.doorWoodMat, t);
    box(group, [length + 0.07, 0.11, 0.11], [0, headY - 0.045, 0], p.trimMat, t);

    const pane = new THREE.Mesh(
      geo(new THREE.BoxGeometry(Math.max(0.08, length - 0.16), glassHeight, 0.022), t),
      p.glassMat,
    );
    pane.userData.homePane = true;
    pane.position.set(0, glassCenterY, 0);
    pane.renderOrder = 2;
    group.add(pane);

    const mullionCount = length > 1.75 ? 2 : 1;
    for (let m = 1; m <= mullionCount; m++) {
      const x = -length / 2 + (length * m) / (mullionCount + 1);
      box(group, [0.042, glassHeight + 0.04, 0.05], [x, glassCenterY, 0.012], p.trimMat, t);
    }
    box(group, [length - 0.12, 0.034, 0.048], [0, glassCenterY + glassHeight * 0.12, 0.012], p.trimMat, t);
    box(group, [length - 0.12, 0.032, 0.045], [0, glassCenterY - glassHeight * 0.26, 0.012], p.trimMat, t);

    // Decorative wooden corbel brackets beneath the side corners.
    if (edgeIndex !== 1) {
      box(group, [0.12, 0.2, 0.16], [-length / 2 + 0.07, sillY - 0.2, -0.035], p.doorWoodMat, t);
    }
  });

  // Shared corner posts conceal joins between the three glazed faces.
  [outL, outR].forEach((corner) => {
    box(root, [0.12, height + 0.05, 0.12], [corner.x, sillY + height / 2, corner.z], p.trimMat, t);
  });

  // Small hipped hood with an overhanging polygonal eave (back edge clamped strictly >= 0 so NOTHING pokes into the room!).
  const hoodPoly = expandedPolygon(poly, 0.22).map((point) => ({
    x: point.x,
    z: Math.max(0.0, point.z + (point.z > 0.05 ? 0.04 : 0)),
  }));
  polygonPrism(root, hoodPoly, headY - 0.02, 0.11, p.trimMat, t);

  const frontDx = outR.x - outL.x;
  const frontDz = outR.z - outL.z;
  const frontLength = Math.hypot(frontDx, frontDz);
  const frontAngle = -Math.atan2(frontDz, frontDx);
  const frontMidX = (outL.x + outR.x) * 0.5;
  const frontMidZ = (outL.z + outR.z) * 0.5;
  const rawHoodD = Math.max(0.32, frontMidZ);
  const capRadiusZ = rawHoodD * 0.48;

  const cap = new THREE.Mesh(
    geo(new THREE.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4), t),
    p.roofMat,
  );
  // Keep rotated 4-sided pyramid strictly in local z >= 0.02 (never piercing back through exterior wall).
  cap.scale.set(frontLength * 0.72, 0.44, capRadiusZ);
  cap.position.set(frontMidX, headY + 0.28, capRadiusZ + 0.04);
  cap.rotation.y = frontAngle;
  cap.castShadow = true;
  cap.receiveShadow = true;
  root.add(cap);

  // Front copper/tile drip edge and side flashing (strictly outside z >= 0.02).
  box(
    root,
    [frontLength + 0.44, 0.085, 0.1],
    [frontMidX, headY + 0.055, frontMidZ + 0.18],
    p.trimMat,
    t,
    [0, frontAngle, 0],
  );
  box(
    root,
    [frontLength + 0.2, 0.06, 0.08],
    [frontMidX, headY + 0.49, 0.06],
    p.roofMat,
    t,
    [0, frontAngle, 0],
  );

  // Upholstered window seat lives on the inner side of the bay sill.
  if (p.bay.seatBench) {
    const cushionMat = mat(
      new THREE.MeshStandardNodeMaterial({
        color: (p.bay as unknown as Record<string, unknown>).seatColor === 'sage' ? '#9fb09a' : '#e8d8bc',
        roughness: 0.94,
      }),
      t,
    );
    const pillowA = mat(new THREE.MeshStandardNodeMaterial({ color: '#c98268', roughness: 0.9 }), t);
    const pillowB = mat(new THREE.MeshStandardNodeMaterial({ color: '#7f9987', roughness: 0.92 }), t);
    const seatDepth = Math.max(0.32, Math.abs(outL.z - wallL.z) * 0.62);
    const seatWidth = Math.max(0.55, frontLength - 0.24);
    box(
      root,
      [seatWidth, 0.11, seatDepth],
      [(outL.x + outR.x) * 0.5, sillY + 0.085, (outL.z + outR.z) * 0.5 - seatDepth * 0.58],
      cushionMat,
      t,
    );
    const seatZ = (outL.z + outR.z) * 0.5 - seatDepth * 0.72;
    box(root, [0.34, 0.31, 0.13], [-seatWidth * 0.29, sillY + 0.27, seatZ], pillowA, t, [-0.22, 0.12, -0.13]);
    box(root, [0.32, 0.29, 0.13], [seatWidth * 0.28, sillY + 0.26, seatZ], pillowB, t, [-0.18, -0.1, 0.16]);
  }

  // Terracotta flower box fixed outside the front sill, with soil, foliage and blossoms.
  const terracotta = mat(new THREE.MeshStandardNodeMaterial({ color: '#b96543', roughness: 0.86 }), t);
  const soil = mat(new THREE.MeshStandardNodeMaterial({ color: '#4d3627', roughness: 1 }), t);
  const leafA = mat(new THREE.MeshStandardNodeMaterial({ color: '#527d46', roughness: 0.88 }), t);
  const leafB = mat(new THREE.MeshStandardNodeMaterial({ color: '#6d985b', roughness: 0.88 }), t);
  const flowerPink = mat(new THREE.MeshStandardNodeMaterial({ color: '#efb7b2', roughness: 0.78 }), t);
  const flowerCream = mat(new THREE.MeshStandardNodeMaterial({ color: '#fff0cf', roughness: 0.78 }), t);

  const flowerGroup = new THREE.Group();
  flowerGroup.position.set(frontMidX, sillY - 0.12, frontMidZ + 0.25);
  flowerGroup.rotation.y = frontAngle;
  root.add(flowerGroup);
  const planterLength = Math.min(frontLength * 0.68, 1.45);
  box(flowerGroup, [planterLength, 0.19, 0.24], [0, 0, 0], terracotta, t);
  box(flowerGroup, [planterLength + 0.06, 0.045, 0.28], [0, 0.095, 0], terracotta, t);
  box(flowerGroup, [planterLength - 0.06, 0.025, 0.21], [0, 0.122, 0], soil, t);
  for (let i = 0; i < 7; i++) {
    const x = -planterLength * 0.42 + (planterLength * 0.84 * i) / 6;
    const leaf = new THREE.Mesh(
      geo(new THREE.SphereGeometry(0.105 + (i % 2) * 0.018, 12, 8), t),
      i % 2 === 0 ? leafA : leafB,
    );
    leaf.scale.y = 0.78;
    leaf.position.set(x, 0.2 + (i % 3) * 0.025, (i % 2) * 0.035 - 0.015);
    leaf.castShadow = true;
    flowerGroup.add(leaf);
    if (i % 2 === 0 || i === 5) {
      const flower = new THREE.Mesh(
        geo(new THREE.SphereGeometry(0.042, 10, 7), t),
        i % 4 === 0 ? flowerPink : flowerCream,
      );
      flower.position.set(x + 0.025, 0.3 + (i % 3) * 0.02, 0.045);
      flowerGroup.add(flower);
    }
  }

  // Tiny brass finish at the latch is intentionally outside the glass pane itself.
  const latchX = (outL.x + outR.x) * 0.5 + frontLength * 0.27;
  box(root, [0.035, 0.11, 0.04], [latchX, sillY + height * 0.48, outL.z + 0.07], p.brassMat, t);

  if (p.isSelected || p.isConflict) {
    const haloShape = new THREE.Shape();
    const haloPoly = expandedPolygon(poly, 0.19);
    haloPoly.forEach((point, i) => {
      if (i === 0) haloShape.moveTo(point.x, -point.z);
      else haloShape.lineTo(point.x, -point.z);
    });
    haloShape.closePath();
    const haloMat = mat(
      new THREE.MeshBasicNodeMaterial({
        color: p.isConflict ? '#e04f45' : '#2c9e82',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
      t,
    );
    const haloGeo = geo(new THREE.ShapeGeometry(haloShape), t);
    haloGeo.rotateX(-Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.y = 0.018;
    root.add(halo);
  }

  // halfT belongs to the wall-local contract; keeping its value consumed documents
  // that all bay coordinates above already use the wall outer face at local z = 0.
  root.userData.wallHalfThickness = p.halfT;
}

export interface ArchedPorchBuildParams {
  parent: THREE.Group;
  plan: PorchGeometryPlan;
  halfT: number;
  trimMat: THREE.Material;
  stoneMat: THREE.Material;
  doorWoodMat: THREE.Material;
  shutterMat: THREE.Material;
  brassMat: THREE.Material;
  roofMat: THREE.Material;
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
}

export function buildArchedPorchMesh(p: ArchedPorchBuildParams): void {
  const t: Tracked = { trackGeo: p.trackGeo, trackMat: p.trackMat };
  const { plan } = p;
  const root = new THREE.Group();
  p.parent.add(root);

  const cx = plan.centerX;
  const width = plan.widthM;
  const depth = plan.depthM;
  const zBack = p.halfT;
  const zFront = p.halfT + depth;
  const zMid = (zBack + zFront) * 0.5;
  const platformHeight = Math.max(0.05, HOUSE_LIMITS.floorSlabHeightM);
  const stepRadius = width * 0.5 + 0.24;

  // Rectangular landing joining the wall to a semicircular rounded front.
  box(
    root,
    [width + 0.32, platformHeight, depth * 0.72],
    [cx, -platformHeight / 2, zBack + depth * 0.36],
    p.stoneMat,
    t,
  );
  const mainHalf = cylinder(
    root,
    stepRadius,
    stepRadius,
    platformHeight,
    [cx, -platformHeight / 2, zFront - depth * 0.22],
    p.stoneMat,
    t,
    40,
  );
  // theta=0 points along +Z, so [-pi/2, pi/2] is the +Z half-disc.
  mainHalf.geometry.dispose();
  t.trackGeo.splice(t.trackGeo.indexOf(mainHalf.geometry), 1);
  mainHalf.geometry = geo(
    new THREE.CylinderGeometry(stepRadius, stepRadius, platformHeight, 40, 1, false, -Math.PI / 2, Math.PI),
    t,
  );

  for (let step = 0; step < 2; step++) {
    const radius = stepRadius + 0.34 - step * 0.23;
    const stepHeight = platformHeight * 0.46;
    const y = -platformHeight + stepHeight * (step + 0.5);
    const z = zFront - depth * 0.22 + 0.2 + step * 0.17;
    const tread = new THREE.Mesh(
      geo(new THREE.CylinderGeometry(radius, radius, stepHeight, 40, 1, false, -Math.PI / 2, Math.PI), t),
      p.stoneMat,
    );
    tread.position.set(cx, y, z);
    tread.castShadow = true;
    tread.receiveShadow = true;
    root.add(tread);

    const treadBoxDepth = depth * 0.68;
    box(
      root,
      [radius * 2, stepHeight, treadBoxDepth],
      [cx, y, zBack + treadBoxDepth * 0.5 + 0.03],
      p.stoneMat,
      t,
    );
  }

  const postZ = zFront - 0.2;
  const buildColumn = (x: number, z: number, scale = 1): void => {
    box(root, [0.43 * scale, 0.22, 0.43 * scale], [x, 0.11, z], p.stoneMat, t);
    box(root, [0.35 * scale, 0.075, 0.35 * scale], [x, 0.26, z], p.trimMat, t);
    const top = Math.max(0.8, plan.archSpringY - 0.03);
    const shaftHeight = top - 0.32;
    box(root, [0.235 * scale, shaftHeight, 0.235 * scale], [x, 0.32 + shaftHeight / 2, z], p.trimMat, t);
    // Recessed fluted shadow lines and dark wooden collar.
    for (const offset of [-0.07, 0.07]) {
      box(root, [0.018, shaftHeight * 0.88, 0.016], [x + offset * scale, 0.32 + shaftHeight / 2, z + 0.12 * scale], p.stoneMat, t);
    }
    box(root, [0.255 * scale, 0.055, 0.255 * scale], [x, top - 0.16, z], p.doorWoodMat, t);
    box(root, [0.36 * scale, 0.1, 0.36 * scale], [x, top - 0.05, z], p.trimMat, t);
    box(root, [0.45 * scale, 0.085, 0.45 * scale], [x, top + 0.035, z], p.trimMat, t);
  };

  plan.postsX.forEach((x) => buildColumn(x, postZ, 1));

  // Wall pilasters mirror the freestanding columns without approaching the doorway.
  const sideOffset = width * 0.5 - 0.12;
  buildColumn(cx - sideOffset, zBack + 0.04, 0.72);
  buildColumn(cx + sideOffset, zBack + 0.04, 0.72);

  const innerRadius = Math.max(0.2, plan.archInnerRadiusM);
  // Never allow the ring springing line to intrude into the protected door volume.
  const springY = Math.max(plan.archSpringY, plan.doorTopY + 0.07);
  const outerRadius = Math.max(innerRadius + 0.18, width * 0.5 - 0.12);
  const archShape = new THREE.Shape();
  archShape.moveTo(outerRadius, 0);
  archShape.absarc(0, 0, outerRadius, 0, Math.PI, false);
  archShape.lineTo(-innerRadius, 0);
  archShape.absarc(0, 0, innerRadius, Math.PI, 0, true);
  archShape.closePath();
  const archGeo = geo(
    new THREE.ExtrudeGeometry(archShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 2,
      curveSegments: 32,
    }),
    t,
  );
  const archMesh = new THREE.Mesh(archGeo, p.trimMat);
  archMesh.position.set(cx, springY, postZ - 0.13);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  root.add(archMesh);

  // Projecting keystone tucked cleanly flush under the barrel-vault lip.
  box(
    root,
    [0.21, 0.28, 0.3],
    [cx, springY + outerRadius - 0.06, postZ + 0.01],
    p.stoneMat,
    t,
    [0, 0, 0],
  );

  // Side spandrel masonry remains strictly outside doorMinX/doorMaxX.
  const leftOuter = Math.min(cx - width * 0.5 + 0.16, plan.doorMinX - 0.17);
  const rightOuter = Math.max(cx + width * 0.5 - 0.16, plan.doorMaxX + 0.17);
  if (plan.doorMinX - 0.1 - leftOuter > 0.08) {
    box(root, [0.22, 0.52, 0.24], [leftOuter, springY + 0.12, postZ - 0.03], p.stoneMat, t);
  }
  if (rightOuter - (plan.doorMaxX + 0.1) > 0.08) {
    box(root, [0.22, 0.52, 0.24], [rightOuter, springY + 0.12, postZ - 0.03], p.stoneMat, t);
  }

  // Full barrel-vault cross-section with real thickness: zero back-face holes.
  const canopyBaseY = Math.max(springY + 0.05, plan.canopyClearHeightY);
  const canopyR = Math.min(Math.max(width * 0.5 - 0.03, innerRadius + 0.2), width * 0.5 + 0.12);
  const canopyThickness = 0.13;
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(canopyR, 0);
  canopyShape.absarc(0, 0, canopyR, 0, Math.PI, false);
  canopyShape.lineTo(-(canopyR - canopyThickness), 0);
  canopyShape.absarc(0, 0, canopyR - canopyThickness, Math.PI, 0, true);
  canopyShape.closePath();

  const canopyGeo = geo(
    new THREE.ExtrudeGeometry(canopyShape, {
      depth: depth + 0.18,
      bevelEnabled: false,
      curveSegments: 36,
    }),
    t,
  );
  // Shape XY, extrusion +Z: world X=x, Y=baseY+y, Z=zBack-0.04+zExtrude.
  const canopy = new THREE.Mesh(canopyGeo, p.roofMat);
  canopy.position.set(cx, canopyBaseY, zBack - 0.04);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  root.add(canopy);

  // Warm wood soffit lining sits inside the vault and is itself a thick solid shell.
  const soffitR = canopyR - canopyThickness - 0.012;
  const soffitShape = new THREE.Shape();
  soffitShape.moveTo(soffitR, 0);
  soffitShape.absarc(0, 0, soffitR, 0, Math.PI, false);
  soffitShape.lineTo(-(soffitR - 0.028), 0);
  soffitShape.absarc(0, 0, soffitR - 0.028, Math.PI, 0, true);
  soffitShape.closePath();
  const soffitGeo = geo(new THREE.ExtrudeGeometry(soffitShape, { depth: depth - 0.04, bevelEnabled: false, curveSegments: 32 }), t);
  const soffit = new THREE.Mesh(soffitGeo, p.doorWoodMat);
  soffit.position.set(cx, canopyBaseY - 0.012, zBack + 0.02);
  soffit.receiveShadow = true;
  root.add(soffit);

  // Rolled mouldings follow the curved profile at front and back.
  for (const z of [zBack - 0.025, zFront + 0.14]) {
    const mouldPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI;
      mouldPoints.push(new THREE.Vector3(cx + Math.cos(a) * (canopyR + 0.018), canopyBaseY + Math.sin(a) * (canopyR + 0.018), z));
    }
    const curve = new THREE.CatmullRomCurve3(mouldPoints);
    const mouldGeo = geo(new THREE.TubeGeometry(curve, 40, 0.042, 8, false), t);
    const mould = new THREE.Mesh(mouldGeo, p.trimMat);
    mould.castShadow = true;
    root.add(mould);
    for (const side of [-1, 1]) {
      const ball = new THREE.Mesh(geo(new THREE.SphereGeometry(0.068, 12, 8), t), p.trimMat);
      ball.position.set(cx + side * (canopyR + 0.018), canopyBaseY, z);
      root.add(ball);
    }
  }

  // Classic louvered side shutters positioned cleanly between the door jamb and wall pilaster (zero overlap!).
  const doorHalfSpan = (plan.doorMaxX - plan.doorMinX) * 0.5;
  const pilasterInner = sideOffset - 0.16;
  const shutterSpace = pilasterInner - (doorHalfSpan + 0.08);
  if (shutterSpace >= 0.2) {
    const sw = Math.min(0.24, shutterSpace - 0.04);
    const sxOffset = doorHalfSpan + 0.09 + sw * 0.5;
    for (const side of [-1, 1]) {
      const sx = cx + side * sxOffset;
      const z = zBack + 0.02;
      box(root, [sw, 0.72, 0.04], [sx, canopyBaseY - 0.58, z], p.shutterMat, t);
      for (let l = 0; l < 5; l++) {
        box(root, [sw - 0.04, 0.02, 0.018], [sx, canopyBaseY - 0.37 - l * 0.1, z + 0.026], p.doorWoodMat, t);
      }
    }
  }

  // Brass lantern hangs below the crown and well above the door head.
  const lanternY = Math.max(plan.archCrownY - 0.18, plan.doorTopY + 0.31);
  const lanternZ = Math.min(postZ - 0.1, zFront - 0.36);
  cylinder(root, 0.014, 0.014, 0.22, [cx, lanternY + 0.2, lanternZ], p.brassMat, t, 8);
  const glowMat = mat(
    new THREE.MeshStandardNodeMaterial({
      color: '#ffe3a8',
      emissive: '#ffd58a',
      emissiveIntensity: 0.85,
      roughness: 0.35,
    }),
    t,
  );
  cylinder(root, 0.12, 0.09, 0.25, [cx, lanternY, lanternZ], glowMat, t, 8);
  cylinder(root, 0.04, 0.15, 0.1, [cx, lanternY + 0.165, lanternZ], p.brassMat, t, 8);
  cylinder(root, 0.13, 0.08, 0.075, [cx, lanternY - 0.16, lanternZ], p.brassMat, t, 8);
  for (const sx of [-1, 1]) {
    box(root, [0.018, 0.25, 0.018], [cx + sx * 0.095, lanternY, lanternZ], p.brassMat, t);
  }

  // Terracotta planters live outside the post line, leaving the central path clear.
  const potMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#b65f3e', roughness: 0.88 }), t);
  const leafMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#4f7949', roughness: 0.9 }), t);
  const flowerMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#f1d2a7', roughness: 0.8 }), t);
  for (const side of [-1, 1]) {
    const px = cx + side * (width * 0.5 + 0.36);
    const pz = zBack + Math.min(depth * 0.48, 0.95);
    cylinder(root, 0.24, 0.17, 0.38, [px, 0.19, pz], potMat, t, 20);
    cylinder(root, 0.265, 0.255, 0.065, [px, 0.38, pz], potMat, t, 20);
    cylinder(root, 0.045, 0.06, 0.35, [px, 0.53, pz], p.doorWoodMat, t, 8);
    const crown = new THREE.Mesh(geo(new THREE.SphereGeometry(0.29, 18, 12), t), leafMat);
    crown.position.set(px, 0.84, pz);
    crown.scale.y = 1.12;
    crown.castShadow = true;
    root.add(crown);
    const smallCrown = new THREE.Mesh(geo(new THREE.SphereGeometry(0.17, 14, 10), t), leafMat);
    smallCrown.position.set(px + side * 0.13, 0.61, pz + 0.08);
    smallCrown.castShadow = true;
    root.add(smallCrown);
    for (let f = 0; f < 4; f++) {
      const angle = f * 1.7 + side;
      const bloom = new THREE.Mesh(geo(new THREE.SphereGeometry(0.035, 8, 6), t), flowerMat);
      bloom.position.set(px + Math.cos(angle) * 0.25, 0.84 + (f % 2) * 0.12, pz + Math.sin(angle) * 0.25);
      root.add(bloom);
    }
  }

  // Wrought-iron handrails and curved scrolls outside the stairs' side circulation.
  const ironMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#2d3230', roughness: 0.48, metalness: 0.72 }), t);
  for (const side of [-1, 1]) {
    const railX = cx + side * (stepRadius - 0.06);
    const frontPostBaseY = -platformHeight;
    const frontPostTopY = frontPostBaseY + 0.72;
    const points = [
      new THREE.Vector3(railX, frontPostTopY, zFront + 0.43),
      new THREE.Vector3(railX, 0.7, zFront + 0.18),
      new THREE.Vector3(railX, 0.88, zFront - 0.1),
      new THREE.Vector3(railX, 0.92, postZ + 0.06),
    ];
    const railCurve = new THREE.CatmullRomCurve3(points);
    const rail = new THREE.Mesh(geo(new THREE.TubeGeometry(railCurve, 28, 0.024, 8, false), t), ironMat);
    rail.castShadow = true;
    root.add(rail);
    const posts: Array<[number, number, number]> = [
      [zFront + 0.43, frontPostBaseY, frontPostTopY],
      [postZ + 0.06, 0, 0.92],
    ];
    for (const [z, baseY, topY] of posts) {
      const h = Math.max(0.2, topY - baseY);
      cylinder(root, 0.022, 0.026, h, [railX, baseY + h * 0.5, z], ironMat, t, 8);
      const finial = new THREE.Mesh(geo(new THREE.SphereGeometry(0.038, 10, 8), t), p.brassMat);
      finial.position.set(railX, topY + 0.025, z);
      root.add(finial);
    }
    const scrollPoints: THREE.Vector3[] = [];
    for (let s = 0; s <= 24; s++) {
      const a = (s / 24) * Math.PI * 2.15;
      const rr = 0.1 * (1 - s / 34);
      scrollPoints.push(new THREE.Vector3(railX, 0.58 + Math.sin(a) * rr, zFront + 0.04 + Math.cos(a) * rr));
    }
    const scroll = new THREE.Mesh(geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(scrollPoints), 30, 0.014, 6, false), t), ironMat);
    root.add(scroll);
  }

  root.userData.canopyClearHeightY = plan.canopyClearHeightY;
  root.userData.midZ = zMid;
}

export interface AsymmetricRoofBuildParams {
  group: THREE.Group;
  design: HouseDesign;
  roofMat: THREE.Material;
  trimMat: THREE.Material;
  isCutaway: boolean;
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
  /** Wall-top height in the target group's local Y space (defaults to design.wallHeightM). */
  baseY?: number;
}

export function buildAsymmetricRoofMesh(p: AsymmetricRoofBuildParams): void {
  const t: Tracked = { trackGeo: p.trackGeo, trackMat: p.trackMat };
  const { design, group, baseY } = p;
  const wallHeight = Number((design as unknown as Record<string, unknown>).wallHeightM ?? baseY ?? 3);
  const actualBaseY = baseY !== undefined && Number.isFinite(baseY) ? Number(baseY) : wallHeight;

  let activeRoofMat = p.roofMat;
  if (p.isCutaway) {
    activeRoofMat = mat(
      new THREE.MeshStandardNodeMaterial({
        color: '#a9533d',
        roughness: 0.82,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
      t,
    );
  }

  // Texture-aware accent flashing reuses the shared procedural roof texture.
  const roofId = roofIdForDesign(design);
  const validRoofIds = (ROOF_MATERIALS as readonly unknown[])
    .map((entry) => String((entry as Record<string, unknown>).id ?? ''))
    .filter(Boolean);
  const resolvedRoofId = (validRoofIds.includes(roofId) ? roofId : validRoofIds[0] ?? 'terracotta') as Parameters<typeof getRoofTexture>[0];
  const flashingMat = mat(
    new THREE.MeshStandardNodeMaterial({
      color: p.isCutaway ? '#c88d75' : '#ffffff',
      map: getRoofTexture(resolvedRoofId),
      roughness: 0.78,
      transparent: p.isCutaway,
      opacity: p.isCutaway ? 0.24 : 1,
      depthWrite: !p.isCutaway,
    }),
    t,
  );

  const wingRects = computeRoofWingRects(getHouseFootprint(design));
  const roofWallMat = wallMaterialForDesign(design, t);

  const makeSlopedBoard = (
    target: THREE.Object3D,
    u0: number,
    y0: number,
    u1: number,
    y1: number,
    ridgeStart: number,
    ridgeEnd: number,
    thickness: number,
    material: THREE.Material,
    ridgeAlongX: boolean,
    offsetNormal = 0,
    baseCross = 0,
  ): THREE.Mesh => {
    // Canonicalize left->right along cross axis so du > 0 ALWAYS (prevents upside-down normals when mirrored!).
    const su0 = u0 <= u1 ? u0 : u1;
    const sy0 = u0 <= u1 ? y0 : y1;
    const su1 = u0 <= u1 ? u1 : u0;
    const sy1 = u0 <= u1 ? y1 : y0;
    const du = su1 - su0;
    const dy = sy1 - sy0;
    const length = Math.hypot(du, dy);
    const angle = Math.atan2(dy, du);
    const span = ridgeEnd - ridgeStart;
    const size: [number, number, number] = ridgeAlongX
      ? [span, thickness, length]
      : [length, thickness, span];
    const normalY = Math.cos(angle) * offsetNormal;
    const normalU = -Math.sin(angle) * offsetNormal;
    const position: [number, number, number] = ridgeAlongX
      ? [(ridgeStart + ridgeEnd) * 0.5, (sy0 + sy1) * 0.5 + normalY, baseCross + (su0 + su1) * 0.5 + normalU]
      : [baseCross + (su0 + su1) * 0.5 + normalU, (sy0 + sy1) * 0.5 + normalY, (ridgeStart + ridgeEnd) * 0.5];
    const rotation: [number, number, number] = ridgeAlongX
      ? [-angle, 0, 0]
      : [0, 0, angle];
    return box(target, size, position, material, t, rotation);
  };

  wingRects.forEach((rect, wingIndex) => {
    const cfg: AsymmetricRoofConfig | undefined = design.roofConfig;
    const geoData = computeAsymmetricRoofGeometry(rect, actualBaseY, cfg) as unknown as RoofGeometryLike;
    const r = rectInfo(rect);
    const ridgeAlongX = Boolean(geoData.ridgeAlongX);
    const baseCross = ridgeAlongX ? r.cz : r.cx;
    const wingGroup = new THREE.Group();
    group.add(wingGroup);

    const ridgeStart = ridgeAlongX ? r.x0 - 0.17 : r.z0 - 0.17;
    const ridgeEnd = ridgeAlongX ? r.x1 + 0.17 : r.z1 + 0.17;
    // IMPORTANT: shortSlope goes eave -> ridge (uStart=eave, uEnd=ridge),
    // whereas longSlope goes ridge -> eave (uStart=ridge, uEnd=eave)!
    const rawShort = geoData.shortSlope;
    const rawLong = geoData.longSlope;
    const slopes = [
      {
        eaveU: rawShort.uStart,
        eaveY: actualBaseY + rawShort.yEave,
        ridgeU: rawShort.uEnd,
        ridgeY: actualBaseY + rawShort.yRidge,
        uStart: rawShort.uStart,
        uEnd: rawShort.uEnd,
        yStart: actualBaseY + rawShort.yEave,
        yEnd: actualBaseY + rawShort.yRidge,
      },
      {
        eaveU: rawLong.uEnd,
        eaveY: actualBaseY + rawLong.yEave,
        ridgeU: rawLong.uStart,
        ridgeY: actualBaseY + rawLong.yRidge,
        uStart: rawLong.uStart,
        uEnd: rawLong.uEnd,
        yStart: actualBaseY + rawLong.yRidge,
        yEnd: actualBaseY + rawLong.yEave,
      },
    ];

    slopes.forEach((slope, slopeIndex) => {
      // Top surface lies at the mathematical slope line; thickness extends cleanly downward below it.
      makeSlopedBoard(
        wingGroup,
        slope.uStart,
        slope.yStart,
        slope.uEnd,
        slope.yEnd,
        ridgeStart,
        ridgeEnd,
        0.16,
        activeRoofMat,
        ridgeAlongX,
        -0.08,
        baseCross,
      );

      // Thin textured tile sheen layer flush above the slab.
      makeSlopedBoard(
        wingGroup,
        slope.uStart,
        slope.yStart + 0.008,
        slope.uEnd,
        slope.yEnd + 0.008,
        ridgeStart,
        ridgeEnd,
        0.022,
        flashingMat,
        ridgeAlongX,
        0.011,
        baseCross,
      );

      // Eave fascia follows the exact horizontal eave line.
      const fasciaPos: [number, number, number] = ridgeAlongX
        ? [(r.x0 + r.x1) * 0.5, slope.eaveY - 0.075, baseCross + slope.eaveU]
        : [baseCross + slope.eaveU, slope.eaveY - 0.075, (r.z0 + r.z1) * 0.5];
      const fasciaSize: [number, number, number] = ridgeAlongX
        ? [r.x1 - r.x0 + 0.34, 0.17, 0.085]
        : [0.085, 0.17, r.z1 - r.z0 + 0.34];
      box(wingGroup, fasciaSize, fasciaPos, p.trimMat, t);

      // Exposed rafter tails, spaced at roughly 0.85m, projecting beyond each eave.
      const tailLength = 0.42;
      const inwardSign = slope.ridgeU > slope.eaveU ? 1 : -1;
      const uOuter = slope.eaveU - inwardSign * 0.08;
      const uInner = slope.eaveU + inwardSign * tailLength;
      const uSpan = Math.abs(slope.ridgeU - slope.eaveU) || 1;
      const innerY = slope.eaveY + (slope.ridgeY - slope.eaveY) * (Math.abs(uInner - slope.eaveU) / uSpan);
      const outerY = slope.eaveY - (slope.ridgeY - slope.eaveY) * (Math.abs(uOuter - slope.eaveU) / uSpan);
      const eaveSpanStart = ridgeAlongX ? r.x0 : r.z0;
      const eaveSpanEnd = ridgeAlongX ? r.x1 : r.z1;
      const count = Math.max(2, Math.floor((eaveSpanEnd - eaveSpanStart) / 0.85) + 1);
      for (let i = 0; i < count; i++) {
        const along = THREE.MathUtils.lerp(eaveSpanStart + 0.12, eaveSpanEnd - 0.12, count === 1 ? 0.5 : i / (count - 1));
        const a = ridgeAlongX
          ? new THREE.Vector3(along, outerY - 0.11, baseCross + uOuter)
          : new THREE.Vector3(baseCross + uOuter, outerY - 0.11, along);
        const b = ridgeAlongX
          ? new THREE.Vector3(along, innerY - 0.11, baseCross + uInner)
          : new THREE.Vector3(baseCross + uInner, innerY - 0.11, along);
        beamBetween(wingGroup, a, b, 0.075, 0.065, p.trimMat, t);
        void slopeIndex;
      }
    });

    // Two exact profile gables, one at each end of the wing.
    const rawProfile = (Array.isArray(geoData.gableProfile)
      ? geoData.gableProfile
      : geoData.gableProfile.points) as unknown[];
    const profile = rawProfile.map((entry) => {
      if (Array.isArray(entry)) {
        return { u: Number(entry[0] ?? 0), y: Number(entry[1] ?? 0), absolute: false };
      }
      const pt = entry as PointLike;
      return {
        u: Number(pt.x ?? 0),
        y: Number(pt.y ?? 0),
        absolute: pt.y !== undefined && pt.y >= actualBaseY - 0.2,
      };
    });

    // Make shape coordinates relative to baseY. For ridgeAlongX, local shape +X
    // becomes world +Z after rotateY(-pi/2), local extrusion +Z becomes world -X.
    const profileForShape = profile.map((point) => ({
      u: point.u,
      y: point.absolute ? point.y - actualBaseY : point.y,
    }));

    const makeGable = (start: number, depthAlongRidge: number): THREE.Mesh => {
      const shape = new THREE.Shape();
      profileForShape.forEach((point, index) => {
        if (index === 0) shape.moveTo(point.u, point.y);
        else shape.lineTo(point.u, point.y);
      });
      shape.closePath();
      const g = geo(new THREE.ExtrudeGeometry(shape, { depth: depthAlongRidge, bevelEnabled: false }), t);
      if (ridgeAlongX) {
        // After rotateY(-pi/2): (u, y, z) -> (-z, y, u).
        // translation x = start + depth maps extrusion z=[0,depth] to [start,start+depth].
        g.rotateY(-Math.PI / 2);
        g.translate(start + depthAlongRidge, actualBaseY, r.cz);
      } else {
        // Here u is already world X and extrusion +Z is world Z.
        g.translate(r.cx, actualBaseY, start);
      }
      const mesh = new THREE.Mesh(g, p.isCutaway ? roofWallMat : roofWallMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      wingGroup.add(mesh);
      return mesh;
    };

    const gableThickness = 0.18;
    makeGable(ridgeAlongX ? r.x0 : r.z0, gableThickness);
    makeGable(ridgeAlongX ? r.x1 - gableThickness : r.z1 - gableThickness, gableThickness);

    // Bargeboards sit just proud of each gable face and match both slopes exactly.
    const endPositions = ridgeAlongX ? [r.x0 - 0.025, r.x1 + 0.025] : [r.z0 - 0.025, r.z1 + 0.025];
    for (const end of endPositions) {
      slopes.forEach((slope) => {
        const a = ridgeAlongX
          ? new THREE.Vector3(end, slope.yStart + 0.035, baseCross + slope.uStart)
          : new THREE.Vector3(baseCross + slope.uStart, slope.yStart + 0.035, end);
        const b = ridgeAlongX
          ? new THREE.Vector3(end, slope.yEnd + 0.035, baseCross + slope.uEnd)
          : new THREE.Vector3(baseCross + slope.uEnd, slope.yEnd + 0.035, end);
        beamBetween(wingGroup, a, b, 0.14, 0.09, p.trimMat, t);
      });
    }

    // Continuous raised ridge cap sits cleanly on the primary high ridge.
    const shortHigh = new THREE.Vector3();
    const longHigh = new THREE.Vector3();
    const s0 = slopes[0]!;
    const ridgeU = s0.ridgeU;
    const ridgeY = s0.ridgeY;
    if (ridgeAlongX) {
      shortHigh.set(r.x0 - 0.2, ridgeY, baseCross + ridgeU);
      longHigh.set(r.x1 + 0.2, ridgeY, baseCross + ridgeU);
    } else {
      shortHigh.set(baseCross + ridgeU, ridgeY, r.z0 - 0.2);
      longHigh.set(baseCross + ridgeU, ridgeY, r.z1 + 0.2);
    }
    beamBetween(wingGroup, shortHigh, longHigh, 0.15, 0.23, p.trimMat, t);

    // Clerestory glazing is freestanding joinery on the exposed step, never covered by gables.
    const band = geoData.clerestoryBand;
    if (band) {
      const nSign = (band as { normalSign?: number }).normalSign ?? 1;
      const uA = band.u ?? band.positionU ?? ((band.uStart ?? 0) + (band.uEnd ?? band.uStart ?? 0)) * 0.5;
      const yA = band.yBottom ?? band.bottomY ?? band.yStart ?? 0;
      const yB = band.yTop ?? band.topY ?? band.yEnd ?? yA + 0.65;
      const bottom = actualBaseY + yA;
      const top = actualBaseY + yB;
      const clearHeight = Math.max(0.18, Math.abs(top - bottom));
      const centerY = (bottom + top) * 0.5;
      const spanStart = ridgeAlongX ? r.x0 + 0.2 : r.z0 + 0.2;
      const spanEnd = ridgeAlongX ? r.x1 - 0.2 : r.z1 - 0.2;
      const length = Math.max(0.4, spanEnd - spanStart);
      const midSpan = (spanStart + spanEnd) * 0.5;
      const uWorld = baseCross + uA;

      const framePos: [number, number, number] = ridgeAlongX
        ? [midSpan, centerY, uWorld]
        : [uWorld, centerY, midSpan];
      const frameSize: [number, number, number] = ridgeAlongX
        ? [length + 0.12, clearHeight + 0.14, 0.12]
        : [0.12, clearHeight + 0.14, length + 0.12];
      // Dark recessed backing behind the very thin transparent glazing makes mullions read crisply.
      const backing = mat(new THREE.MeshStandardNodeMaterial({ color: '#4d4338', roughness: 0.85 }), t);
      box(wingGroup, frameSize, framePos, backing, t);

      const glass = new THREE.Mesh(
        geo(
          new THREE.BoxGeometry(
            ridgeAlongX ? length : 0.026,
            Math.max(0.08, clearHeight - 0.08),
            ridgeAlongX ? 0.026 : length,
          ),
          t,
        ),
        (() => {
          const m = mat(
            new THREE.MeshStandardNodeMaterial({
              color: '#b9dce2',
              roughness: 0.16,
              metalness: 0.04,
              transparent: true,
              opacity: 0.24,
              depthWrite: false,
            }),
            t,
          );
          return m;
        })(),
      );
      glass.userData.homePane = true;
      glass.position.set(...framePos);
      if (ridgeAlongX) glass.position.z += 0.075 * nSign;
      else glass.position.x += 0.075 * nSign;
      glass.renderOrder = 3;
      wingGroup.add(glass);

      // Top and bottom timber rails.
      for (const y of [Math.min(bottom, top) - 0.035, Math.max(bottom, top) + 0.035]) {
        const pos: [number, number, number] = ridgeAlongX ? [midSpan, y, uWorld + 0.075 * nSign] : [uWorld + 0.075 * nSign, y, midSpan];
        const size: [number, number, number] = ridgeAlongX ? [length + 0.18, 0.09, 0.11] : [0.11, 0.09, length + 0.18];
        box(wingGroup, size, pos, p.trimMat, t);
      }

      const mullionCount = Math.max(1, Math.round(length / 0.7));
      for (let i = 0; i <= mullionCount; i++) {
        const along = THREE.MathUtils.lerp(spanStart, spanEnd, i / mullionCount);
        const pos: [number, number, number] = ridgeAlongX
          ? [along, centerY, uWorld + 0.09 * nSign]
          : [uWorld + 0.09 * nSign, centerY, along];
        const size: [number, number, number] = ridgeAlongX
          ? [0.048, clearHeight + 0.06, 0.065]
          : [0.065, clearHeight + 0.06, 0.048];
        box(wingGroup, size, pos, p.trimMat, t);
      }

      // Small weather-shedding eyebrow above the clerestory.
      const dripPos: [number, number, number] = ridgeAlongX
        ? [midSpan, Math.max(bottom, top) + 0.13, uWorld + 0.13 * nSign]
        : [uWorld + 0.13 * nSign, Math.max(bottom, top) + 0.13, midSpan];
      const dripSize: [number, number, number] = ridgeAlongX
        ? [length + 0.34, 0.065, 0.32]
        : [0.32, 0.065, length + 0.34];
      box(wingGroup, dripSize, dripPos, p.roofMat, t, ridgeAlongX ? [0.16 * nSign, 0, 0] : [0, 0, -0.16 * nSign]);
    }

    // Only the primary wing receives the masonry chimney.
    if (!p.isCutaway && wingIndex === 0) {
      const anchor = geoData.chimneyAnchor as { x: number; y?: number; yBase?: number; z: number } | [number, number, number];
      const ax = Array.isArray(anchor) ? anchor[0] : anchor.x;
      const az = Array.isArray(anchor) ? anchor[2] : anchor.z;
      const rawAY = Array.isArray(anchor) ? anchor[1] : (anchor.yBase ?? anchor.y ?? actualBaseY + 1.0);
      const anchorY = Number.isFinite(rawAY) ? absoluteAnchorY(rawAY, actualBaseY) : actualBaseY + 1.0;
      const chimneyMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#a96349', roughness: 0.93 }), t);
      const mortarMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#d7c6ad', roughness: 0.96 }), t);
      const potMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#b96848', roughness: 0.86 }), t);
      // Deep embedded stem intersects the long slope and cannot float above it.
      const chimneyHeight = 1.55;
      const stemBottom = Math.min(anchorY - 0.48, actualBaseY + 0.45);
      const bodyHeight = chimneyHeight + (anchorY - stemBottom);
      box(wingGroup, [0.72, bodyHeight, 0.62], [ax, stemBottom + bodyHeight / 2, az], chimneyMat, t);
      for (let course = 0; course < 5; course++) {
        box(wingGroup, [0.73, 0.022, 0.63], [ax, stemBottom + 0.4 + course * 0.22, az], mortarMat, t);
      }
      box(wingGroup, [0.88, 0.13, 0.78], [ax, stemBottom + bodyHeight + 0.04, az], p.trimMat, t);
      for (const offset of [-0.19, 0.19]) {
        cylinder(wingGroup, 0.115, 0.095, 0.32, [ax + offset, stemBottom + bodyHeight + 0.24, az], potMat, t, 16);
        cylinder(wingGroup, 0.135, 0.125, 0.06, [ax + offset, stemBottom + bodyHeight + 0.41, az], potMat, t, 16);
      }
    }
  });

  // A single continuous soffit prevents sky leaks at L/U re-entrant corners.
  if (!p.isCutaway) {
    const footprint = getHouseFootprint(design) as unknown as Array<{ x: number; z: number }> | { points: Array<{ x: number; z: number }> };
    const points = Array.isArray(footprint) ? footprint : footprint.points;
    if (points && points.length >= 3) {
      // Consume bounds as an additional sanity check for translated footprints.
      const bounds = computeFootprintBounds(getHouseFootprint(design)) as unknown as Record<string, number>;
      const shape = new THREE.Shape();
      points.forEach((point, index) => {
        const px = Number.isFinite(point.x) ? point.x : 0;
        const pz = Number.isFinite(point.z) ? point.z : 0;
        if (index === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      });
      shape.closePath();
      const ceilingGeo = geo(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }), t);
      ceilingGeo.rotateX(-Math.PI / 2);
      ceilingGeo.translate(0, actualBaseY - 0.1, 0);
      const ceilingMat = mat(new THREE.MeshStandardNodeMaterial({ color: '#f3ead9', roughness: 0.95 }), t);
      const ceiling = new THREE.Mesh(ceilingGeo, ceilingMat);
      ceiling.receiveShadow = true;
      group.add(ceiling);
      group.userData.atticBounds = bounds;
    }
  }
}
