import * as THREE from 'three/webgpu';
import {
  vec2,
  vec3,
  float,
  uv,
  time,
  positionWorld,
  normalWorld,
  cameraPosition,
  mix,
  smoothstep,
  clamp,
  sin,
  cos,
  fract,
  floor,
  dot,
  normalize,
  pow,
  abs,
  max,
  step,
  length,
  color,
  texture,
} from 'three/tsl';

/**
 * Notre-Dame Twilight Sky Dome (User Ref 2!):
 * Deep cobalt-indigo zenith -> rich twilight royal blue -> violet-silver luminous horizon veil,
 * painted drifting evening cloud ribbons, faint stars high above.
 */
export function createTwilightSkyDomeMaterial() {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const dir = normalize(positionWorld);
  const elev = clamp(dir.y.mul(0.95).add(0.06), 0.0, 1.0);

  const t = time.mul(0.010);
  const cloudUV = vec2(
    dir.x.mul(2.5).div(max(float(0.22), elev.add(0.16))).add(t),
    dir.z.mul(2.2).div(max(float(0.22), elev.add(0.16))),
  );
  const c1 = sin(cloudUV.x.mul(1.8).add(sin(cloudUV.y.mul(1.4).add(t.mul(1.6))))).mul(0.5).add(0.5);
  const c2 = cos(cloudUV.x.mul(3.0).sub(cloudUV.y.mul(2.0)).sub(t.mul(1.2))).mul(0.5).add(0.5);
  const clouds = smoothstep(0.32, 0.86, c1.mul(0.58).add(c2.mul(0.42)))
    .mul(smoothstep(0.03, 0.25, elev))
    .mul(smoothstep(0.92, 0.34, elev));

  const zenith = vec3(0.016, 0.034, 0.118);
  const royalBlue = vec3(0.055, 0.105, 0.255);
  const horizonViolet = vec3(0.19, 0.21, 0.36);
  const horizonGlow = vec3(0.34, 0.30, 0.42);

  let col = mix(horizonViolet, royalBlue, smoothstep(0.02, 0.36, elev));
  col = mix(col, zenith, smoothstep(0.32, 0.90, elev));
  col = mix(col, vec3(0.24, 0.32, 0.54), clouds.mul(0.34));

  // Soft warm dusk afterglow behind the cathedral apse (-Z direction!)
  const duskAlign = pow(clamp(dot(dir, normalize(vec3(0.0, 0.08, -1.0))), 0.0, 1.0), float(2.4));
  col = col.add(horizonGlow.mul(duskAlign).mul(smoothstep(0.45, 0.02, elev)).mul(0.42));

  // Subtle scattered round twilight stars (crisp circular dots, ZERO square blocks!)
  const sg = floor(vec2(dir.x.mul(180.0), dir.y.mul(120.0)));
  const sf = fract(vec2(dir.x.mul(180.0), dir.y.mul(120.0))).sub(0.5);
  const sh = fract(sin(dot(sg, vec2(127.1, 311.7))).mul(43758.5453));
  const dotMask = smoothstep(0.26, 0.04, length(sf));
  const star = step(0.9962, sh).mul(dotMask).mul(smoothstep(0.28, 0.72, elev)).mul(float(1.0).sub(clouds.mul(0.8)));
  col = col.add(vec3(0.84, 0.90, 1.0).mul(star.mul(0.48)));

  mat.colorNode = col;
  return mat;
}

/**
 * Dreamy Feathered Volumetric Stained-Glass God-Ray Shaft (Journey Ref 3 x Ref 5!).
 * Uses soft axial fade + Fresnel view-edge smoothing so shafts NEVER look like hard paper cones.
 */
export function createVolumetricRayMaterial(tintHex: string, intensity = 0.22) {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

  const v = uv();
  // Axial fade: soft near window origin (v.y = 1), feathered gently down to floor (v.y = 0)
  const axial = smoothstep(0.0, 0.28, v.y).mul(smoothstep(1.0, 0.72, v.y));
  // View-normal Fresnel so cylinder sides disappear softly!
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const edgeSoft = pow(clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0), float(1.85));
  // Gentle floating dust shimmer drifting down the light beam
  const shimmer = sin(v.y.mul(12.0).add(time.mul(0.28))).mul(0.08).add(0.92);

  const col = color(tintHex).mul(axial).mul(edgeSoft).mul(shimmer).mul(intensity);
  mat.colorNode = col;
  mat.opacityNode = clamp(axial.mul(edgeSoft).mul(intensity * 1.4), 0.0, 0.42);
  return mat;
}

/**
 * Luminous Jeweled Stained Glass NodeMaterial (glows gently without clipping white!).
 */
export function createStainedGlassMaterial(tex: THREE.Texture, tintHex: number, strength = 1.65) {
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    fog: false,
  });
  const sampled = texture(tex, uv());
  const gentleBreath = sin(time.mul(0.22)).mul(0.04).add(0.98);
  mat.colorNode = sampled.rgb.mul(color(tintHex)).mul(strength).mul(gentleBreath);
  return mat;
}

/**
 * Rain-kissed Forecourt Mirror Basin water material with subtle twilight ripples & sky reflection.
 */
export function createMirrorWaterMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x0a1428,
    roughness: 0.14,
    metalness: 0.14,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
  });
  const wp = positionWorld.xz;
  const r1 = sin(wp.x.mul(1.8).add(time.mul(0.95))).mul(cos(wp.y.mul(1.5).sub(time.mul(0.75))));
  const r2 = sin(length(fract(wp.mul(0.6)).sub(0.5)).mul(22.0).sub(time.mul(2.4)));
  const ripple = r1.mul(0.5).add(r2.mul(0.5)).mul(0.015);
  mat.roughnessNode = clamp(float(0.11).add(abs(ripple).mul(1.6)), 0.09, 0.24);
  mat.emissiveNode = vec3(0.06, 0.11, 0.22).add(vec3(0.10, 0.09, 0.08).mul(clamp(r1.mul(0.25).add(0.25), 0.0, 0.45)));
  return mat;
}

/**
 * Wet twilight granite plaza floor material with restrained rain-damp puddle gloss variation.
 */
export function createWetPlazaMaterial(map: THREE.Texture, roughMap: THREE.Texture, norMap: THREE.Texture) {
  const mat = new THREE.MeshStandardNodeMaterial({
    map,
    color: 0x707b90,
    roughnessMap: roughMap,
    normalMap: norMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.04,
  });
  const wp = positionWorld.xz;
  const puddle = smoothstep(0.36, 0.76, sin(wp.x.mul(0.19)).mul(cos(wp.y.mul(0.17))).mul(0.5).add(0.5));
  mat.roughnessNode = mix(float(0.84), float(0.58), puddle);
  return mat;
}

/**
 * Flickering Votive Candle Flame TSL NodeMaterial (phase-staggered per flame using world pos!).
 */
export function createCathedralCandleFlameMaterial() {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const v = uv();
  const seed = fract(sin(dot(positionWorld.xz, vec2(12.9898, 78.233))).mul(43758.5453));
  const flicker = sin(time.mul(10.5).add(seed.mul(30.0))).mul(0.10)
    .add(cos(time.mul(17.3).add(seed.mul(18.0))).mul(0.06))
    .add(0.95);
  const core = mix(vec3(1.0, 0.94, 0.66), vec3(1.0, 0.46, 0.12), smoothstep(0.15, 0.88, v.y));
  const edge = smoothstep(0.0, 0.22, v.y).mul(smoothstep(1.0, 0.22, v.y));
  mat.colorNode = core.mul(flicker).mul(3.1);
  mat.opacityNode = edge;
  return mat;
}
