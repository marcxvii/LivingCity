import * as THREE from 'three/webgpu';
import type { BuildingDefId } from '../content/buildings';

export type MajorProjectDefId =
  | 'project_university'
  | 'project_museum'
  | 'project_concert_hall';

export function isMajorProjectDef(defId: BuildingDefId): defId is MajorProjectDefId {
  return (
    defId === 'project_university' ||
    defId === 'project_museum' ||
    defId === 'project_concert_hall'
  );
}

interface ProjectMats {
  limestone: THREE.MeshStandardNodeMaterial;
  limestoneLight: THREE.MeshStandardNodeMaterial;
  limestoneDark: THREE.MeshStandardNodeMaterial;
  terracotta: THREE.MeshStandardNodeMaterial;
  copperTeal: THREE.MeshStandardNodeMaterial;
  copperDark: THREE.MeshStandardNodeMaterial;
  brass: THREE.MeshStandardNodeMaterial;
  plaza: THREE.MeshStandardNodeMaterial;
  windowDay: THREE.MeshStandardNodeMaterial;
  windowNight: THREE.MeshStandardNodeMaterial;
  water: THREE.MeshStandardNodeMaterial;
  hedge: THREE.MeshStandardNodeMaterial;
  bloom: THREE.MeshStandardNodeMaterial;
  timber: THREE.MeshStandardNodeMaterial;
  skylight: THREE.MeshStandardNodeMaterial;
}

let cached: ProjectMats | null = null;

function getMats(): ProjectMats {
  if (cached) return cached;
  cached = {
    limestone: new THREE.MeshStandardNodeMaterial({ color: '#ece2cf', roughness: 0.84 }),
    limestoneLight: new THREE.MeshStandardNodeMaterial({ color: '#f6f0e3', roughness: 0.80 }),
    limestoneDark: new THREE.MeshStandardNodeMaterial({ color: '#cabda6', roughness: 0.88 }),
    terracotta: new THREE.MeshStandardNodeMaterial({ color: '#bc5e40', roughness: 0.72 }),
    copperTeal: new THREE.MeshStandardNodeMaterial({ color: '#4d988c', roughness: 0.44, metalness: 0.25 }),
    copperDark: new THREE.MeshStandardNodeMaterial({ color: '#346e66', roughness: 0.48, metalness: 0.30 }),
    brass: new THREE.MeshStandardNodeMaterial({ color: '#d4a34a', roughness: 0.34, metalness: 0.74, emissive: '#7d5616', emissiveIntensity: 0.14 }),
    plaza: new THREE.MeshStandardNodeMaterial({ color: '#ddd1bd', roughness: 0.90 }),
    windowDay: new THREE.MeshStandardNodeMaterial({ color: '#587990', roughness: 0.18, metalness: 0.24 }),
    windowNight: new THREE.MeshStandardNodeMaterial({ color: '#f7d996', roughness: 0.24, emissive: '#f5b858', emissiveIntensity: 0.62 }),
    water: new THREE.MeshStandardNodeMaterial({ color: '#5fa8be', roughness: 0.16, metalness: 0.12 }),
    hedge: new THREE.MeshStandardNodeMaterial({ color: '#618f52', roughness: 0.92 }),
    bloom: new THREE.MeshStandardNodeMaterial({ color: '#eaa2b0', roughness: 0.86 }),
    timber: new THREE.MeshStandardNodeMaterial({ color: '#8f653e', roughness: 0.82 }),
    skylight: new THREE.MeshStandardNodeMaterial({ color: '#9cd2dc', roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.82 }),
  };
  return cached;
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  shadow = true,
) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addHedgePlanter(parent: THREE.Group, x: number, z: number, mats: ProjectMats) {
  addBox(parent, 1.8, 0.42, 0.9, x, 0.21, z, mats.limestoneDark, true);
  addBox(parent, 1.5, 0.36, 0.65, x, 0.56, z, mats.hedge, true);
  for (const dx of [-0.45, 0, 0.45]) {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mats.bloom);
    f.position.set(x + dx, 0.78, z);
    parent.add(f);
  }
}

function buildUniversity(isNight: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = getMats();
  const winMat = isNight ? m.windowNight : m.windowDay;

  // Paved quad terrace (24 × 16m footprint)
  addBox(g, 23.2, 0.24, 15.2, 0, 0.12, 0, m.plaza, false);
  addBox(g, 23.6, 0.14, 15.6, 0, 0.07, 0, m.limestoneDark, false);

  // Main rear academic hall
  addBox(g, 20.4, 7.6, 5.4, 0, 4.04, -3.6, m.limestone);
  addBox(g, 21.0, 0.48, 5.9, 0, 7.86, -3.6, m.limestoneLight);
  // Crisp flush terracotta gable roof (zero non-uniform cone shear!)
  const mainRoofShape = new THREE.Shape();
  mainRoofShape.moveTo(-3.15, 0);
  mainRoofShape.lineTo(3.15, 0);
  mainRoofShape.lineTo(0, 2.5);
  mainRoofShape.closePath();
  const mainRoofGeo = new THREE.ExtrudeGeometry(mainRoofShape, { depth: 20.8, bevelEnabled: false });
  mainRoofGeo.rotateY(Math.PI * 0.5);
  const mainRoof = new THREE.Mesh(mainRoofGeo, m.terracotta);
  mainRoof.position.set(-10.4, 8.08, -3.6);
  mainRoof.castShadow = true;
  mainRoof.receiveShadow = true;
  g.add(mainRoof);

  // Flanking wing pavilions framing courtyard
  const wingRoofShape = new THREE.Shape();
  wingRoofShape.moveTo(-2.95, 0);
  wingRoofShape.lineTo(2.95, 0);
  wingRoofShape.lineTo(0, 2.1);
  wingRoofShape.closePath();
  const wingRoofGeo = new THREE.ExtrudeGeometry(wingRoofShape, { depth: 8.2, bevelEnabled: false });
  for (const side of [-1, 1]) {
    const wx = side * 7.6;
    addBox(g, 5.2, 5.8, 7.8, wx, 3.14, 1.8, m.limestone);
    addBox(g, 5.6, 0.36, 8.2, wx, 6.08, 1.8, m.limestoneLight);
    const wingRoof = new THREE.Mesh(wingRoofGeo, m.terracotta);
    wingRoof.position.set(wx, 6.24, -2.3);
    wingRoof.castShadow = true;
    wingRoof.receiveShadow = true;
    g.add(wingRoof);

    // Tall mullioned arched windows along wing facades
    for (const wz of [-0.6, 1.8, 4.2]) {
      addBox(g, 0.16, 2.3, 1.15, wx - side * 2.6, 3.3, wz, winMat, false);
      addBox(g, 0.16, 2.3, 1.15, wx + side * 2.6, 3.3, wz, winMat, false);
    }
    addHedgePlanter(g, wx, 6.4, m);
  }

  // Central clock tower & copper bell spire
  addBox(g, 4.8, 12.6, 4.8, 0, 6.54, -3.4, m.limestoneLight);
  addBox(g, 5.3, 0.44, 5.3, 0, 12.9, -3.4, m.limestoneDark);
  // Golden clock dials (front & back)
  for (const cz of [-0.94, -5.86]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.14, 20), m.brass);
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(0, 10.6, cz);
    g.add(dial);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.18, 20), m.limestoneLight);
    face.rotation.x = Math.PI * 0.5;
    face.position.set(0, 10.6, cz);
    g.add(face);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.8, 5.4, 8), m.copperTeal);
  spire.position.set(0, 15.8, -3.4);
  spire.castShadow = true;
  g.add(spire);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), m.brass);
  finial.position.set(0, 18.7, -3.4);
  g.add(finial);

  // Rear hall windows & colonnade portico
  for (const wx of [-7.4, -4.8, 4.8, 7.4]) {
    addBox(g, 1.25, 2.5, 0.16, wx, 3.0, -0.88, winMat, false);
    addBox(g, 1.25, 2.0, 0.16, wx, 5.8, -0.88, winMat, false);
  }
  for (const cx of [-1.8, -0.6, 0.6, 1.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 12), m.limestoneLight);
    col.position.set(cx, 2.34, -0.3);
    col.castShadow = true;
    g.add(col);
  }
  addBox(g, 4.8, 0.48, 2.0, 0, 4.6, -0.3, m.limestoneLight);

  // Courtyard circular fountain
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.55, 20), m.limestoneDark);
  basin.position.set(0, 0.5, 2.6);
  basin.castShadow = true;
  basin.receiveShadow = true;
  g.add(basin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.18, 20), m.water);
  water.position.set(0, 0.72, 2.6);
  g.add(water);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.5, 10), m.limestoneLight);
  jet.position.set(0, 1.35, 2.6);
  g.add(jet);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), m.brass);
  orb.position.set(0, 2.2, 2.6);
  g.add(orb);

  return g;
}

function buildMuseum(isNight: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = getMats();
  const winMat = isNight ? m.windowNight : m.windowDay;

  // Stepped classical podium
  addBox(g, 23.2, 0.36, 15.0, 0, 0.18, 0, m.limestoneDark, false);
  addBox(g, 21.8, 0.48, 13.4, 0, 0.58, -0.4, m.plaza, false);

  // Grand front entry stairs
  for (let i = 0; i < 3; i++) {
    addBox(g, 9.4 + i * 0.6, 0.24, 0.85, 0, 0.16 + (2 - i) * 0.22, 6.2 + i * 0.55, m.limestoneLight, false);
  }

  // Main gallery wings
  addBox(g, 19.6, 6.4, 9.4, 0, 4.02, -0.8, m.limestone);
  addBox(g, 20.4, 0.52, 10.2, 0, 7.36, -0.8, m.limestoneLight);
  addBox(g, 18.8, 0.6, 8.6, 0, 7.82, -0.8, m.limestoneDark);

  // Flanking glass skylight strips
  for (const sx of [-6.2, 6.2]) {
    addBox(g, 5.2, 0.65, 4.2, sx, 8.32, -0.8, m.skylight, false);
    addBox(g, 5.4, 0.16, 4.4, sx, 8.05, -0.8, m.copperDark, false);
  }

  // Central domed rotunda
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 2.2, 24), m.limestoneLight);
  drum.position.set(0, 8.9, -0.8);
  drum.castShadow = true;
  g.add(drum);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.0, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    m.skylight,
  );
  dome.position.set(0, 9.9, -0.8);
  g.add(dome);
  const crown = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.2, 8, 24), m.copperTeal);
  crown.rotation.x = Math.PI * 0.5;
  crown.position.set(0, 9.95, -0.8);
  g.add(crown);
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 10), m.brass);
  finial.position.set(0, 14.3, -0.8);
  g.add(finial);

  // 6 grand front portico columns + pediment
  for (let i = 0; i < 6; i++) {
    const cx = -4.5 + i * 1.8;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.1, 14), m.limestoneLight);
    col.position.set(cx, 3.85, 5.0);
    col.castShadow = true;
    g.add(col);
  }
  addBox(g, 10.6, 0.72, 2.2, 0, 7.12, 4.8, m.limestoneLight);
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-5.3, 0);
  pedShape.lineTo(5.3, 0);
  pedShape.lineTo(0, 2.1);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 1.9, bevelEnabled: false });
  const ped = new THREE.Mesh(pedGeo, m.limestoneLight);
  ped.position.set(0, 7.48, 3.85);
  ped.castShadow = true;
  g.add(ped);

  // Tall facade gallery windows & bronze forecourt sculptures
  for (const wx of [-7.6, -5.6, 5.6, 7.6]) {
    addBox(g, 1.25, 3.8, 0.18, wx, 3.8, 3.95, winMat, false);
  }
  addBox(g, 2.6, 3.4, 0.2, 0, 2.6, 3.94, winMat, false);

  for (const side of [-1, 1]) {
    const sx = side * 7.8;
    addBox(g, 1.2, 1.1, 1.2, sx, 0.9, 5.6, m.limestoneDark);
    const sc = new THREE.Mesh(new THREE.TorusKnotGeometry(0.42, 0.13, 36, 8), m.brass);
    sc.position.set(sx, 2.05, 5.6);
    sc.castShadow = true;
    g.add(sc);
    addHedgePlanter(g, side * 9.8, 5.8, m);
  }

  return g;
}

function buildConcertHall(isNight: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = getMats();
  const winMat = isNight ? m.windowNight : m.windowDay;

  // Grand terraced apron + reflecting strips
  addBox(g, 23.4, 0.34, 15.2, 0, 0.17, 0, m.plaza, false);
  addBox(g, 19.6, 0.42, 11.4, 0, 0.54, -0.5, m.limestoneDark, false);
  for (const side of [-1, 1]) {
    addBox(g, 4.4, 0.14, 1.8, side * 7.2, 0.36, 6.0, m.water, false);
  }

  // Sculpted drum foyer & golden glass arcades
  const base = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 5.6, 24), m.limestoneLight);
  base.scale.set(1.22, 1.0, 0.72);
  base.position.set(0, 3.5, -0.6);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const glassRing = new THREE.Mesh(new THREE.CylinderGeometry(7.7, 7.9, 3.6, 24), winMat);
  glassRing.scale.set(1.23, 1.0, 0.75);
  glassRing.position.set(0, 2.9, -0.4);
  g.add(glassRing);

  // Exterior colonnade ribs wrapping the facade
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = Math.cos(a) * 9.6;
    const rz = Math.sin(a) * 5.9 - 0.6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 5.8, 10), m.limestoneLight);
    col.position.set(rx, 3.55, rz);
    col.castShadow = true;
    g.add(col);
  }

  // Soaring ribbed copper-teal acoustic vault crown (ribs share dome group scale so they hug 100% flush!)
  const domeGroup = new THREE.Group();
  domeGroup.scale.set(1.18, 0.68, 0.70);
  domeGroup.position.set(0, 6.2, -0.6);
  const vault = new THREE.Mesh(
    new THREE.SphereGeometry(7.8, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54),
    m.copperTeal,
  );
  vault.castShadow = true;
  domeGroup.add(vault);

  const archGeo = new THREE.TorusGeometry(7.85, 0.14, 8, 28, Math.PI);
  for (let i = 0; i < 6; i++) {
    const arch = new THREE.Mesh(archGeo, m.brass);
    arch.rotation.y = (i / 6) * Math.PI;
    domeGroup.add(arch);
  }
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(7.85, 0.18, 8, 32), m.brass);
  baseRing.rotation.x = Math.PI * 0.5;
  baseRing.position.y = 0.08;
  domeGroup.add(baseRing);
  g.add(domeGroup);

  // Golden crown lantern ring
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 1.2, 16), m.brass);
  lantern.position.set(0, 11.4, -0.6);
  g.add(lantern);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.2, 12), m.copperDark);
  spire.position.set(0, 13.0, -0.6);
  g.add(spire);

  // Entry awning & warm steps
  addBox(g, 8.6, 0.4, 2.6, 0, 4.4, 5.1, m.copperDark);
  addBox(g, 8.8, 0.12, 2.8, 0, 4.62, 5.1, m.brass, false);
  for (let i = 0; i < 3; i++) {
    addBox(g, 7.2 + i * 0.8, 0.22, 0.9, 0, 0.14 + (2 - i) * 0.18, 5.8 + i * 0.55, m.limestoneLight, false);
  }
  addHedgePlanter(g, -9.8, 4.4, m);
  addHedgePlanter(g, 9.8, 4.4, m);

  return g;
}

export function buildMajorProjectMesh(defId: MajorProjectDefId, isNight: boolean): THREE.Group {
  if (defId === 'project_university') return buildUniversity(isNight);
  if (defId === 'project_museum') return buildMuseum(isNight);
  return buildConcertHall(isNight);
}
