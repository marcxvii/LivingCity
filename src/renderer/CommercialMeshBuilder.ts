/**
 * Procedural sunlit 3D mesh builder for mixed-use shophouses (`mixed_shophouse`),
 * commercial storefront customization (awnings, signs, lit/suspended window states),
 * and outdoor patio bistro seating (`02-08`).
 * Also provides exact chair world coordinates so real `shopping` residents sit visibly
 * at the tables and stand back up when leaving.
 */
import * as THREE from 'three/webgpu';
import { BUILDING_DEFS } from '../content/buildings';
import { getDefaultCommercialDesign, isCommercialCustomizable, type CommercialDesign } from '../content/commercial';
import { getFootprintSize, gridToWorldCenter, MAP_CONFIG } from '../world/mapConfig';
import type { BuildingInstance } from '../simulation/types';

export interface PatioSeatPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  seated: boolean;
}

function makeCanvasSignTexture(text: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#d4b882';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = fgHex;
    ctx.font = 'bold 28px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 10), 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildLodgingSign(b: BuildingInstance) {
  const group = new THREE.Group();
  const def = BUILDING_DEFS[b.defId];
  const hostel = b.defId === 'lodging_hostel';
  const color = hostel ? '#206055' : '#733d46';
  const z = def.depth * MAP_CONFIG.cellSize / 2 - 0.2;
  const brass = new THREE.MeshStandardNodeMaterial({color: '#b48d54', roughness: 0.4});
  for (const x of [-2.7, 2.7]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 3.5, 10), brass);
    post.position.set(x, 1.75, z);
    group.add(post);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(6, 1.46, 0.18), brass);
  panel.position.set(0, 3.1, z);
  group.add(panel);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.9, 1.39),
    new THREE.MeshBasicNodeMaterial({ map: makeCanvasSignTexture(def.name, color, '#fff0cf') }));
  sign.position.set(0, 3.1, z + 0.1);
  group.add(sign);
  return group;
}

/**
 * Computes local-space chair seat poses along the front (+Z) sidewalk terrace of a building.
 * Each table serves 2 facing chairs; 2/4/6/8 seats -> 1/2/3/4 bistro tables.
 */
import { computePatioSeatsLocal } from '../simulation/cafe';
export { computePatioSeatsLocal };

/** Transforms patio chair poses into world space honoring building rotation & arbitrary yawDeg. */
export function computePatioSeatsWorld(b: BuildingInstance): PatioSeatPose[] {
  if (!isCommercialCustomizable(b.defId)) return [];
  const design = b.commercialDesign ?? getDefaultCommercialDesign(b.defId);
  const def = BUILDING_DEFS[b.defId];
  const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
  const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
  const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
  const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
  const yawRad = b.yawDeg !== undefined
    ? (b.yawDeg * Math.PI) / 180
    : (b.rotation * Math.PI) / 2;
  const cos = Math.cos(yawRad);
  const sin = Math.sin(yawRad);

  const localSeats = computePatioSeatsLocal(b.defId, design.outdoorSeats);
  return localSeats.map((s) => ({
    x: cx + s.x * cos + s.z * sin,
    y: 0.14,
    z: cz - s.x * sin + s.z * cos,
    heading: s.heading + yawRad,
    seated: true,
  }));
}

/** Builds a compact outdoor bistro seating terrace (tables, chairs, parasols, cups & sign) */
export function buildCommercialPatioAddon(
  b: BuildingInstance,
  isNight: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `commercial_patio_${b.id}`;
  const design: CommercialDesign = b.commercialDesign ?? getDefaultCommercialDesign(b.defId);
  const suspended = b.businessStatus === 'suspended';
  const struggling = b.businessStatus === 'struggling';

  if (b.defId === 'shop_cafe') group.add(buildCoffeeHouse(design, isNight));
  const awningColor = suspended ? '#7a756d' : design.awningColor;
  const tableMat = new THREE.MeshStandardNodeMaterial({ color: '#8f6542', emissive:'#50311c', roughness: 0.65 });
  const chairMat = new THREE.MeshStandardNodeMaterial({ color: '#5c4635', roughness: 0.72 });
  const clothMat = new THREE.MeshStandardNodeMaterial({ color: awningColor, roughness: 0.78 });
  const metalMat = new THREE.MeshStandardNodeMaterial({ color: '#3b4248', roughness: 0.45, metalness: 0.4 });
  const cupMat = new THREE.MeshStandardNodeMaterial({ color: '#f7f2e8', roughness: 0.35 });

  const localSeats = computePatioSeatsLocal(b.defId, design.outdoorSeats);
  const seenTables = new Set<string>();
  const topGeo = new THREE.CylinderGeometry(0.46, 0.44, 0.06, 12);
  const legGeo = new THREE.CylinderGeometry(0.05, 0.09, 0.7, 8);
  const seatGeo = new THREE.BoxGeometry(0.38, 0.06, 0.38);
  const backGeo = new THREE.BoxGeometry(0.38, 0.38, 0.06);
  const chairLegGeo = new THREE.BoxGeometry(0.05, 0.42, 0.05);
  const cupGeo = new THREE.CylinderGeometry(0.05, 0.04, 0.09, 8);
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.032, 2.25, 8);
  const parasolGeo = new THREE.ConeGeometry(1.05, 0.42, 8);

  for (const s of localSeats) {
    const tk = `${s.tableX.toFixed(2)}:${s.tableZ.toFixed(2)}`;
    if (!seenTables.has(tk)) {
      seenTables.add(tk);
      const tbl = new THREE.Mesh(topGeo, tableMat);
      tbl.position.set(s.tableX, 0.74, s.tableZ);
      tbl.castShadow = true;
      tbl.receiveShadow = true;
      group.add(tbl);

      const leg = new THREE.Mesh(legGeo, metalMat);
      leg.position.set(s.tableX, 0.37, s.tableZ);
      group.add(leg);

      // Tiny coffee cups on active tables
      if (!suspended) {
        const cup = new THREE.Mesh(cupGeo, cupMat);
        cup.position.set(s.tableX + 0.14, 0.81, s.tableZ - 0.08);
        group.add(cup);
        if (b.defId === 'shop_cafe') {
          const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.044,0.044,0.006,16),tableMat);
          coffee.position.copy(cup.position).y += 0.047;
          group.add(coffee);
          const handle = new THREE.Mesh(new THREE.TorusGeometry(0.026,0.007,6,12),cupMat);
          handle.rotation.y = Math.PI / 2;
          handle.position.copy(cup.position).z += 0.05;
          group.add(handle);
        }
      }

      if (b.defId !== 'shop_cafe' || s.z > 0) {
        // Open parasol when active/no_staff; closed/folded when suspended
        const pole = new THREE.Mesh(poleGeo, metalMat);
        pole.position.set(s.tableX, 1.15, s.tableZ);
        group.add(pole);

        const parasol = new THREE.Mesh(parasolGeo, clothMat);
        if (suspended) {
          parasol.scale.set(0.28, 1.5, 0.28);
          parasol.position.set(s.tableX, 1.7, s.tableZ);
        } else {
          parasol.scale.set(struggling ? 0.85 : 1.0, 1.0, struggling ? 0.85 : 1.0);
          parasol.position.set(s.tableX, 2.28, s.tableZ);
          parasol.castShadow = true;
        }
        group.add(parasol);
      }
    }

    // Bistro chair facing the table
    const ch = new THREE.Group();
    ch.position.set(s.x, 0, s.z);
    ch.rotation.y = s.heading;
    const seat = new THREE.Mesh(seatGeo, chairMat);
    seat.position.set(0, 0.44, 0);
    seat.castShadow = true;
    ch.add(seat);
    const back = new THREE.Mesh(backGeo, chairMat);
    back.position.set(0, 0.64, -0.17);
    back.castShadow = true;
    ch.add(back);
    for (const lx of [-0.14, 0.14]) {
      for (const lz of [-0.14, 0.14]) {
        const cl = new THREE.Mesh(chairLegGeo, metalMat);
        cl.position.set(lx, 0.21, lz);
        ch.add(cl);
      }
    }
    group.add(ch);
  }

  // Subtle status sign board when suspended (wooden A-frame on patio)
  if (suspended) {
    const tex = makeCanvasSignTexture('暂停营业', '#4d3a30', '#f0dec2');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.62, 0.08),
      new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.7 }),
    );
    const def = BUILDING_DEFS[b.defId];
    signBoard.position.set(1.6, 0.62, def.depth * MAP_CONFIG.cellSize * 0.5 - 0.3);
    signBoard.rotation.x = -0.18;
    group.add(signBoard);
  } else if (isNight) {
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicNodeMaterial({ color: '#ffdfa0' }),
    );
    const def = BUILDING_DEFS[b.defId];
    glow.position.set(0, 2.7, def.depth * MAP_CONFIG.cellSize * 0.5 - 1.2);
    group.add(glow);
  }

  return group;
}

/**
 * Full procedural sunlit European/modern corner mixed-use building (`mixed_shophouse`):
 * - 1F: glazed storefront with custom awning, signage board, planter boxes & outdoor patio seats
 * - 2F–3F: warm stucco apartments with recessed windows, Juliet balconies & terracotta gable roof
 */
export function buildMixedShophouseMesh(
  b: BuildingInstance,
  isNight: boolean,
): THREE.Group {
  const root = new THREE.Group();
  root.name = `mixed_shophouse_${b.id}`;
  const design: CommercialDesign = b.commercialDesign ?? getDefaultCommercialDesign(b.defId);
  const suspended = b.businessStatus === 'suspended';

  const lotW = 2 * MAP_CONFIG.cellSize;
  const lotD = 1 * MAP_CONFIG.cellSize;
  const bodyW = lotW - 1.4; // 14.6m
  const bodyD = 4.55; // Leaves lush 2.9m front patio terrace for tables & strolling!
  const bodyZ = -1.25;

  // Paved stone apron / terrace
  const apronMat = new THREE.MeshStandardNodeMaterial({ color: '#e2d7c3', roughness: 0.88 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(lotW - 0.25, 0.14, lotD - 0.25), apronMat);
  apron.position.set(0, 0.07, 0);
  apron.receiveShadow = true;
  root.add(apron);

  // Materials
  const facadeMat = new THREE.MeshStandardNodeMaterial({ color: design.facadeColor, roughness: 0.84 });
  const trimMat = new THREE.MeshStandardNodeMaterial({ color: '#f7f2e8', roughness: 0.72 });
  const roofMat = new THREE.MeshStandardNodeMaterial({ color: '#bc6447', roughness: 0.74 });
  const plinthMat = new THREE.MeshStandardNodeMaterial({ color: '#b9ac99', roughness: 0.9 });
  const awningMat = new THREE.MeshStandardNodeMaterial({
    color: suspended ? '#7a756d' : design.awningColor,
    roughness: 0.76,
  });
  const woodMat = new THREE.MeshStandardNodeMaterial({ color: design.accentColor, roughness: 0.65 });
  const winGlassMat = new THREE.MeshStandardNodeMaterial({
    color: suspended ? '#3b434b' : isNight ? '#ffd98c' : '#8db0c4',
    emissive: suspended ? '#000000' : isNight ? '#ffb957' : '#3a4a55',
    emissiveIntensity: suspended ? 0 : isNight ? 1.1 : 0.15,
    roughness: 0.22,
    metalness: 0.15,
  });
  const shopGlassMat = new THREE.MeshStandardNodeMaterial({
    color: suspended ? '#41464b' : '#fae2a6',
    emissive: suspended ? '#000000' : '#ffcf7a',
    emissiveIntensity: suspended ? 0 : isNight ? 1.45 : 0.45,
    roughness: 0.18,
  });
  const greenMat = new THREE.MeshStandardNodeMaterial({ color: '#5f8f53', roughness: 0.85 });
  const flowerMat = new THREE.MeshStandardNodeMaterial({ color: '#e27f70', roughness: 0.8 });

  // Stone base plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.18, 0.36, bodyD + 0.18), plinthMat);
  plinth.position.set(0, 0.32, bodyZ);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  // 1F Commercial ground floor (y = 0.5 .. 3.8)
  const gfBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, 3.3, bodyD), facadeMat);
  gfBody.position.set(0, 2.15, bodyZ);
  gfBody.castShadow = true;
  gfBody.receiveShadow = true;
  root.add(gfBody);

  // Cornice divider between shopfront & apartments
  const belt = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.34, 0.24, bodyD + 0.3), trimMat);
  belt.position.set(0, 3.88, bodyZ);
  belt.castShadow = true;
  root.add(belt);

  // Upper 2F + 3F residential apartments (y = 4.0 .. 9.6)
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.12, 5.6, bodyD - 0.08), facadeMat);
  upperBody.position.set(0, 6.8, bodyZ);
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  root.add(upperBody);

  // Side accent wing slightly stepped to break silhouette monotony (keep front behind porch canopy)
  const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, bodyD + 0.16), new THREE.MeshStandardNodeMaterial({
    color: design.accentColor === '#c98a55' ? '#e7d7c3' : '#dfe3da',
    roughness: 0.84,
  }));
  wing.position.set(bodyW * 0.5 - 2.35, 7.1, bodyZ);
  wing.castShadow = true;
  wing.receiveShadow = true;
  root.add(wing);

  // Corner stone pilasters for handcrafted European charm
  const pilasterGeo = new THREE.BoxGeometry(0.42, 9.5, 0.42);
  for (const px of [-bodyW * 0.5 + 0.08, bodyW * 0.5 - 0.08]) {
    const pil = new THREE.Mesh(pilasterGeo, trimMat);
    pil.position.set(px, 4.95, bodyZ + bodyD * 0.5 - 0.04);
    pil.castShadow = true;
    root.add(pil);
  }

  // Pitched terracotta gable roof
  const eave = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.78, 0.34, bodyD + 0.82), trimMat);
  eave.position.set(0, 9.75, bodyZ);
  eave.castShadow = true;
  root.add(eave);

  const roofSlopeGeo = new THREE.BoxGeometry(bodyW + 0.96, 0.24, bodyD * 0.76);
  const frontRoof = new THREE.Mesh(roofSlopeGeo, roofMat);
  frontRoof.position.set(0, 10.68, bodyZ + bodyD * 0.3);
  frontRoof.rotation.x = 0.48;
  frontRoof.castShadow = true;
  root.add(frontRoof);

  const backRoof = new THREE.Mesh(roofSlopeGeo, roofMat);
  backRoof.position.set(0, 10.68, bodyZ - bodyD * 0.3);
  backRoof.rotation.x = -0.48;
  backRoof.castShadow = true;
  root.add(backRoof);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 1.02, 0.32, 0.38), trimMat);
  ridge.position.set(0, 11.48, bodyZ);
  root.add(ridge);

  // Attic dormer windows breaking up the terracotta roofline
  for (const dx of [-3.6, 1.4]) {
    const dormer = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.1, 1.2), facadeMat);
    dormer.position.set(dx, 10.75, bodyZ + bodyD * 0.32);
    dormer.castShadow = true;
    root.add(dormer);
    const dCap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 1.45), roofMat);
    dCap.position.set(dx, 11.36, bodyZ + bodyD * 0.32);
    root.add(dCap);
    const dWin = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.72, 0.08), winGlassMat);
    dWin.position.set(dx, 10.75, bodyZ + bodyD * 0.32 + 0.61);
    root.add(dWin);
  }

  // Chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.9, 0.76), plinthMat);
  chimney.position.set(-5.2, 11.4, bodyZ - 0.55);
  chimney.castShadow = true;
  root.add(chimney);

  // Front face Z coordinate
  const frontZ = bodyZ + bodyD * 0.5;

  // 1F Shopfront big warm display windows & main shop door (left-center)
  for (const wx of [-4.2, 0.3]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.35, 0.18), woodMat);
    frame.position.set(wx, 1.85, frontZ + 0.05);
    root.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.92, 0.2), shopGlassMat);
    pane.position.set(wx, 1.85, frontZ + 0.06);
    root.add(pane);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.22), woodMat);
    mullion.position.set(wx, 1.85, frontZ + 0.07);
    root.add(mullion);
  }
  // Shop entry door
  const shopDoor = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.4, 0.2), woodMat);
  shopDoor.position.set(-1.95, 1.65, frontZ + 0.08);
  root.add(shopDoor);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.1, 0.22), shopGlassMat);
  doorGlass.position.set(-1.95, 2.1, frontZ + 0.09);
  root.add(doorGlass);

  // Separate residential apartment entrance door on right side with arched porch canopy & brass lantern
  const resFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.65, 0.28), trimMat);
  resFrame.position.set(4.85, 1.75, frontZ + 0.1);
  root.add(resFrame);
  const resDoor = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.32, 0.32), new THREE.MeshStandardNodeMaterial({
    color: '#3f5968',
    roughness: 0.56,
  }));
  resDoor.position.set(4.85, 1.62, frontZ + 0.12);
  root.add(resDoor);
  const porchCanopy = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.18, 0.85), trimMat);
  porchCanopy.position.set(4.85, 3.16, frontZ + 0.42);
  porchCanopy.castShadow = true;
  root.add(porchCanopy);
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 6),
    new THREE.MeshBasicNodeMaterial({ color: suspended ? '#6b6f75' : '#ffdfa0' }),
  );
  lantern.position.set(3.85, 2.4, frontZ + 0.28);
  root.add(lantern);

  // Striped café awning across ground floor storefront
  const stripeWhiteMat = new THREE.MeshStandardNodeMaterial({ color: '#f8f2e6', roughness: 0.78 });
  const stripeCount = 9;
  const stripeW = 8.9 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -1.9 - 4.45 + stripeW * (i + 0.5);
    const sMat = i % 2 === 0 ? awningMat : stripeWhiteMat;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(stripeW + 0.01, 0.16, 1.6), sMat);
    panel.position.set(sx, 3.22, frontZ + 0.72);
    panel.rotation.x = 0.28;
    panel.castShadow = true;
    root.add(panel);
    const valance = new THREE.Mesh(new THREE.BoxGeometry(stripeW + 0.01, 0.24, 0.06), sMat);
    valance.position.set(sx, 2.9, frontZ + 1.46);
    root.add(valance);
  }

  // Storefront wooden sign plaque
  const signTex = makeCanvasSignTexture(design.signText, '#352b23', '#f8ecd4');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.76, 0.14),
    new THREE.MeshStandardNodeMaterial({ map: signTex, roughness: 0.58 }),
  );
  sign.position.set(-1.9, 3.82, frontZ + 0.2);
  root.add(sign);

  // Upper 2F & 3F residential windows + sills/lintels + Juliet balconies + flower boxes
  for (const wy of [5.38, 7.98]) {
    for (const wx of [-4.8, -1.7, 1.4, 4.9]) {
      const zOff = wx > 3 ? 0.1 : 0.02;
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.76, 0.16), trimMat);
      wf.position.set(wx, wy, frontZ + zOff);
      root.add(wf);
      const wg = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.42, 0.18), winGlassMat);
      wg.position.set(wx, wy, frontZ + zOff + 0.01);
      wg.userData.homePane = true;
      root.add(wg);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 0.28), trimMat);
      sill.position.set(wx, wy - 0.9, frontZ + zOff + 0.08);
      root.add(sill);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.22), trimMat);
      lintel.position.set(wx, wy + 0.92, frontZ + zOff + 0.05);
      root.add(lintel);

      // Balconies with flowers on 2F center & left windows
      if (wy < 6.0 && (wx === -4.8 || wx === -1.7 || wx === 1.4)) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.42, 0.52), trimMat);
        rail.position.set(wx, wy - 0.72, frontZ + zOff + 0.28);
        root.add(rail);
        const foliage = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 0.28), greenMat);
        foliage.position.set(wx, wy - 0.42, frontZ + zOff + 0.44);
        root.add(foliage);
        const blooms = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), flowerMat);
        blooms.position.set(wx - 0.36, wy - 0.28, frontZ + zOff + 0.48);
        root.add(blooms);
        const blooms2 = blooms.clone();
        blooms2.position.x = wx + 0.36;
        root.add(blooms2);
      }
    }
  }

  // Attach outdoor bistro patio seating terrace
  root.add(buildCommercialPatioAddon(b, isNight));

  return root;
}

// Batch repeated trim, flooring and shelves by finish.
function buildCoffeeHouse(d: CommercialDesign, night: boolean) {
  const group = new THREE.Group();
  const batches = new Map<string, THREE.Matrix4[]>();
  function box(color: string,x:number,y:number,z:number,w:number,h:number,depth:number,tilt=0) {
    const matrix = new THREE.Matrix4().makeRotationX(tilt)
      .scale(new THREE.Vector3(w,h,depth)).setPosition(x,y,z);
    if (!batches.has(color)) batches.set(color,[]);
    batches.get(color)!.push(matrix);
  }
  const oak='#95603e', dark='#50372d', ivory='#fff0cb', trim=d.accentColor, green=d.awningColor;
  box(d.facadeColor,0,1.8,-3.6,14.6,3.6,0.2);
  box(ivory,0,3.54,-1,14.7,0.16,5.4);
  for (let i=0;i<36;i++) box(i%3===0?'#bc9066':'#cb9b71',-7+i*0.4,0.015,-1,0.395,0.04,5.2);
  for (const side of [-1,1]) {
    box(d.facadeColor,side*7.2,1.8,-1,0.2,3.6,5.2);
    box(green,side*4.1,0.31,1.5,6.4,0.62,0.2);
    box(oak,side*4.1,0.65,1.5,6.5,0.085,0.35);
    for (let i=0;i<=4;i++) box(trim,side*(0.94+i*1.56),1.8,1.5,0.11,3.6,0.16);
    box(trim,side*4.1,2.5,1.5,6.4,0.09,0.16);
    box(oak,side*4.6,1.6,-3.43,3,1.65,0.12);
    box('#44645b',side*4.6,1.6,-3.35,2.83,1.48,0.06);
    for(let j=0;j<6;j++) box(ivory,side*4.6,2-j*0.16,-3.3,2.1-(j%3)*0.23,0.03,0.04);
    box('#ac5639',0,4.13,-1+side*1.48,15,0.18,3.25,side*0.34);
    for(let i=-18;i<=18;i++) box('#c97850',i*0.4,4.23,-1+side*1.48,0.08,0.09,3.25,side*0.34);
  }
  box(green,0,3,1.5,14.6,0.96,0.24);
  for(let i=-17;i<=17;i++){
    const c=i%2?ivory:green;
    box(c,i*0.41,2.78,2,0.412,0.08,1,0.36);
    box(c,i*0.41,2.51,2.45,0.412,0.2,0.06);
  }
  box(green,0,0.52,-1.9,4.4,1.04,0.9);
  box(oak,0,1.06,-1.9,4.55,0.11,1);
  for(let i=-12;i<=12;i++) box(trim,i*0.17,0.52,-1.43,0.05,0.94,0.035);
  for(const y of [1.45,2.17]){
    box(oak,0,y,-3.3,4.9,0.08,0.4);
    for(let i=-7;i<=7;i++) {
      box([green,ivory,oak][(i+7)%3]!,i*0.32,y+0.22,-3.27,0.22,0.36,0.23);
      box('#ecce96',i*0.32,y+0.23,-3.15,0.16,0.12,0.015);
      box(dark,i*0.32,y+0.23,-3.14,0.06,0.04,0.01);
      box(dark,i*0.32,y+0.42,-3.27,0.24,0.06,0.24);
    }
  }
  for (const side of [-1,1]) {
    // A little lending library on each end wall.
    box(green,side*7.04,0.47,-1,0.14,0.94,5);
    box(oak,side*6.99,0.96,-1,0.22,0.08,5);
    for (const y of [1.03,1.56,2.09]) {
      box(oak,side*6.98,y,-0.85,0.31,0.055,2.6);
      for (let i=0;i<21;i++) {
        const height = 0.24+0.045*((i*7+Math.round(y*10))%5);
        const z = -2+i*0.113;
        box([green,'#b55133',ivory,oak,'#59788a'][i%5]!,side*6.96,y+height/2+0.03,z,0.23,height,0.1);
        box(trim,side*6.84,y+0.11,z,0.014,0.018,0.09);
      }
    }
    for (const x of [side*1.35,side*6.45]) {
      box('#c67552',x,0.78,1.51,0.44,0.24,0.26);
      for (let i=-2;i<=2;i++){
        box('#549457',x+i*0.085,0.98,1.5,0.095,0.21,0.14,i*0.35);
        box(i%2?'#ffaf84':ivory,x+i*0.084,1.09,1.49+i*0.04,0.083,0.09,0.08);
      }
    }
  }
  const menu = new THREE.Mesh(new THREE.BoxGeometry(1.24,0.36,0.04),
    new THREE.MeshBasicNodeMaterial({map:makeCanvasSignTexture(
      `今日咖啡  $${BUILDING_DEFS.shop_cafe.itemPrice}`,green,ivory)}));
  menu.position.set(0,1.33,-1.95);
  group.add(menu);
  box(oak,0,1.14,-1.95,1.29,0.06,0.17);
  box(dark,-1.36,1.42,-1.99,0.85,0.62,0.56);
  box('#bc8552',-1.36,1.62,-1.69,0.88,0.17,0.1);
  for(const x of [-4.6,-1.5,1.5,4.6]){
    box(dark,x,3,-1,0.03,1,0.03);
    box('#dda454',x,2.53,-1,0.51,0.22,0.51);
    box('light',x,2.39,-1,0.39,0.08,0.39);
  }
  const cube = new THREE.BoxGeometry();
  for(const [color,matrices] of batches) {
    const mat = color==='light' ? new THREE.MeshBasicNodeMaterial({color:night?'#ffcb7e':ivory})
      : new THREE.MeshStandardNodeMaterial({color, emissive:color, emissiveIntensity:0.28});
    const mesh = new THREE.InstancedMesh(cube,mat,matrices.length);
    matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.1,0.73,0.12),
    new THREE.MeshBasicNodeMaterial({map:makeCanvasSignTexture(d.signText,green,ivory)}));
  sign.position.set(0,3.24,1.89);
  group.add(sign);
  return group;
}
