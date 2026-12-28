import type { Landscape } from '../world/mapConfig';
import * as THREE from 'three/webgpu';
import {
  mx_noise_float,
  attribute, cameraPosition, cameraViewMatrix,
  vec4,
  vec2,
  vec3,
  float,
  time,
  positionWorld,
  normalWorld,
  mix,
  smoothstep,
  clamp,
  sin,
  cos,
  dot,
  normalize,
  pow,
  max,
  uniform,
} from 'three/tsl';

export interface SkyUniforms {
  polar: { value: number };
  zenith: { value: THREE.Color };
  midSky: { value: THREE.Color };
  horizon: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 };
  sunColor: { value: THREE.Color };
  sunStrength: { value: number };
  cloudColor: { value: THREE.Color };
}

/**
 * Dynamic Day-Night Sky Dome driven by TSL uniforms synchronized to simulation hour (0..24)!
 */
export function createDaylightSkyMaterial(): { mat: THREE.MeshBasicNodeMaterial; uniforms: SkyUniforms } {
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const polar = uniform(0);
  const zenith = uniform(new THREE.Color(0.28, 0.56, 0.86));
  const midSky = uniform(new THREE.Color(0.61, 0.80, 0.94));
  const horizon = uniform(new THREE.Color(0.95, 0.91, 0.82));
  const sunDir = uniform(new THREE.Vector3(-0.56, 0.52, 0.64).normalize());
  const sunColor = uniform(new THREE.Color(1.0, 0.94, 0.78));
  const sunStrength = uniform(0.9);
  const cloudColor = uniform(new THREE.Color(0.98, 0.97, 0.94));

  const dir = normalize(positionWorld);
  const elev = clamp(dir.y.mul(1.05).add(0.05), 0.0, 1.0);

  let col = mix(horizon, midSky, smoothstep(0.02, 0.34, elev));
  col = mix(col, zenith, smoothstep(0.28, 0.88, elev));

  const sunDot = max(float(0.0), dot(dir, normalize(sunDir)));
  col = col.add(sunColor.mul(pow(sunDot, float(6.0)).mul(0.32).mul(sunStrength)));
  col = col.add(sunColor.mul(pow(sunDot, float(96.0)).mul(0.9).mul(sunStrength)));

  const t = time.mul(0.008);
  const cloudUV = vec2(
    dir.x.mul(2.1).div(max(float(0.24), elev.add(0.18))).add(t),
    dir.z.mul(1.9).div(max(float(0.24), elev.add(0.18))).add(t.mul(0.3)),
  );
  const c1 = sin(cloudUV.x.mul(1.9).add(sin(cloudUV.y.mul(1.5).add(t.mul(2.0))))).mul(0.5).add(0.5);
  const c2 = cos(cloudUV.x.mul(3.4).sub(cloudUV.y.mul(2.2))).mul(0.5).add(0.5);
  const cloudMask = smoothstep(0.46, 0.86, c1.mul(0.58).add(c2.mul(0.42)))
    .mul(smoothstep(0.05, 0.24, elev))
    .mul(smoothstep(0.92, 0.35, elev));
  col = mix(col, cloudColor, cloudMask.mul(0.46));
  const phase = dir.x.mul(8).add(dir.z.mul(5)).add(time.mul(0.12));
  const altitude = elev.sub(sin(phase).mul(0.09)).sub(sin(phase.mul(2.7)).mul(0.038));
  const curtain = smoothstep(0.26,0.32,altitude).mul(float(1).sub(smoothstep(0.32,0.65,altitude)));
  const glow = mix(vec3(0.04,0.85,0.56),vec3(0.35,0.21,0.83),smoothstep(0.32,0.55,altitude));
  col = col.add(glow.mul(curtain).mul(polar).mul(float(1).sub(smoothstep(0.18,0.75,sunStrength)))
    .mul(sin(phase.mul(11)).mul(0.08).add(0.42)));

  mat.colorNode = col;
  return { mat, uniforms: { polar, zenith, midSky, horizon, sunDir, sunColor, sunStrength, cloudColor } };
}

/**
 * Shimmering sunlit Azure River (`晴岚河`) TSL NodeMaterial.
 */
export function createRiverWaterMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x3b96b8,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.28,
    clearcoatRoughness: 0.16,
    transparent: true,
    opacity: 0.92,
  });

  // Depth interpolates the very same triangles as the submerged bed.
  const depth = max(attribute('waterDepth', 'float'), 0);
  const wp = positionWorld.xz;
  const view = normalize(cameraPosition.sub(positionWorld));
  const flow = attribute('flow', 'vec2');
  const p = wp.sub(flow.mul(time));
  const swell = mx_noise_float(p.mul(0.31).add(time.mul(0.09)));
  const chop = mx_noise_float(p.mul(vec2(0.84, 1.5)).add(swell).sub(time.mul(0.24)));
  const fine = mx_noise_float(p.mul(2.6).add(chop.mul(0.55)));
  const slope = chop.mul(0.16).add(fine.mul(0.08));
  const n = normalize(vec3(slope, 1, swell.mul(0.15).add(fine.mul(0.1))));
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
  const fresnel = pow(float(1).sub(clamp(dot(n, view), 0, 1)), 3);
  const glint = smoothstep(0.11, 0.19, slope.add(swell.mul(0.06))).mul(1.65);
  const lace = float(1).sub(smoothstep(0.01, 0.085, chop.add(fine.mul(0.24)).abs()));
  const foam = float(1).sub(smoothstep(0.04, 0.36, depth.add(chop.mul(0.23))));
  const deep = smoothstep(0, 3.15, depth.add(swell.mul(0.44)));
  const sea = mix(vec3(0.025, 0.77, 0.62), vec3(0.003, 0.205, 0.34), deep);
  const water = mix(sea, vec3(0.57, 0.87, 1), fresnel.mul(0.85).add(foam.mul(0.54)));
  const lava = attribute('magma', 'float');
  const heat = smoothstep(-0.18, 0.45, swell.add(chop.mul(0.65))).add(lace.mul(0.35));
  mat.colorNode = mix(water, vec3(0.22, 0.026, 0.012), lava);
  mat.opacityNode = max(lava, clamp(deep.mul(0.47).add(0.4).add(fresnel).add(glint).add(foam.mul(0.4)), 0, 0.97));
  const breaker = smoothstep(0.89, 1, sin(depth.mul(6).add(swell.mul(1.6)).add(time.mul(1.9))))
    .mul(float(1).sub(smoothstep(0.3, 1.4, depth))).mul(0.24);
  const sparkle = breaker.add(lace.mul(float(1).sub(deep)).mul(0.23)).add(glint).add(foam.mul(0.26));
  mat.emissiveNode = mix(vec3(0.62, 1, 1).mul(sparkle), vec3(2.4, 0.31, 0.008).mul(heat), lava);
  mat.clearcoatNode = float(1).sub(lava).mul(0.28);
  mat.roughnessNode = max(lava, clamp(slope.add(0.25), 0.12, 0.45));
  return mat;
}

export interface TerrainUniforms {
  seasonTint: { value: THREE.Color };
  snowCoverage: { value: number };
}

/**
 * Painterly meadow & hillside terrain material driven by world-space elevation, noise & dynamic season uniforms.
 */
export function createTerrainMaterial(landscape?: Landscape): { mat: THREE.MeshStandardNodeMaterial; uniforms: TerrainUniforms } {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.94,
    metalness: 0.0,
  });

  const seasonTint = uniform(new THREE.Color(1, 1, 1));
  const snowCoverage = uniform(0.0);

  const wp = positionWorld.xz;
  const wy = positionWorld.y;
  const slope = float(1.0).sub(clamp(normalize(normalWorld).y, 0.0, 1.0));

  const n1 = sin(wp.x.mul(0.026)).mul(cos(wp.y.mul(0.024))).mul(0.5).add(0.5);
  const n2 = sin(wp.x.mul(0.075).add(1.4)).mul(sin(wp.y.mul(0.072).sub(0.8))).mul(0.5).add(0.5);
  const n3 = cos(wp.x.mul(0.16).sub(wp.y.mul(0.14))).mul(0.5).add(0.5);
  const patches = mx_noise_float(wp.mul(0.049)).mul(0.47);
  const turf = mx_noise_float(wp.mul(0.46)).mul(0.18);
  const grain = mx_noise_float(wp.mul(4.8)).mul(0.12);
  const meadowMix = n1.mul(0.4).add(n2.mul(0.34)).add(n3.mul(0.26)).add(patches).add(turf).add(grain);

  const meadowCool = vec3(0.105, 0.29, 0.09);
  const meadowBase = vec3(0.235, 0.465, 0.092);
  const meadowSun = vec3(0.5, 0.64, 0.16);
  let grass = mix(meadowCool, meadowBase, smoothstep(0.18, 0.58, meadowMix));
  grass = mix(grass, meadowSun, smoothstep(0.60, 0.90, meadowMix)).mul(seasonTint);

  const snowCol = vec3(0.88, 0.91, 0.95);
  const frostMask = clamp(snowCoverage.mul(smoothstep(0.22, 0.78, meadowMix.mul(0.7).add(0.38))), 0.0, 0.85);
  grass = mix(grass, snowCol, frostMask);

  const sand = vec3(0.76, 0.65, 0.45);
  const riverBed = vec3(0.26, 0.42, 0.40);
  let col = mix(riverBed, sand, smoothstep(-2.4, -0.35, wy));
  col = mix(col, grass, smoothstep(-0.46, -0.01, wy));

  const stone = vec3(0.50, 0.48, 0.43);
  col = mix(col, stone, smoothstep(0.14, 0.42, slope).mul(smoothstep(1.2, 6.0, wy)));
  const ridge = mix(vec3(0.28, 0.42, 0.29).mul(seasonTint), vec3(0.84, 0.89, 0.95), snowCoverage.mul(0.75));
  col = mix(col, ridge, smoothstep(14.0, 44.0, wy).mul(0.58));

  const pattern = clamp(meadowMix.mul(0.74).add(slope.mul(0.4)), 0, 1);
  if (landscape === 'desert') {
    const waves = sin(wp.x.mul(1.4).add(wp.y.mul(3)).add(patches.mul(14))).mul(0.03);
    col = mix(vec3(0.58, 0.245, 0.065), vec3(1, 0.76, 0.33), pattern.add(waves));
  } else if (landscape === 'glacier') {
    col = mix(vec3(0.12, 0.34, 0.53), vec3(0.87, 0.97, 1), clamp(pattern.add(0.42).sub(slope.mul(1.35)), 0, 1));
  } else if (landscape === 'volcano') {
    col = mix(vec3(0.026, 0.018, 0.031), vec3(0.19, 0.112, 0.095), pattern);
    const veins = mx_noise_float(wp.mul(0.097).add(turf.mul(0.5)));
    const u = wp.x.add(32);
    const v = wp.y.add(151);
    const streams = u.sub(v.mul(0.19)).add(sin(v.mul(0.27)).mul(2.6)).add(turf.mul(4)).abs();
    const run = float(1).sub(smoothstep(0.3, 2.2, streams)).mul(smoothstep(0, 9, v))
      .mul(float(1).sub(smoothstep(77, 90, v))).mul(sin(v.mul(1.5).sub(time.mul(2))).mul(0.22).add(0.78));
    const cracks = float(1).sub(smoothstep(0, 0.065, veins.abs())).mul(smoothstep(1, 30, wy));
    mat.emissiveNode = vec3(2.5, 0.26, 0.012).mul(max(run, max(cracks, smoothstep(52, 60, wy))));
  } else if (landscape === 'forest') {
    col = col.mul(vec3(0.49, 0.78, 0.72));
  } else if (landscape === 'coast') {
    col = mix(vec3(0.99, 0.77, 0.38).mul(pattern.mul(0.32).add(0.78)), col,
      smoothstep(9, 23, attribute('shore', 'float').add(patches.mul(12))));
  } else if (landscape === 'sky') {
    col = mix(vec3(0.56, 0.75, 0.94), mix(stone.mul(0.6), col, smoothstep(-3, 0, wy)), smoothstep(-100, -56, wy));
  }
  if (landscape !== 'sky') {
    const bed = wp.mul(0.63).sub(vec2(time.mul(0.18), time.mul(0.24)));
    const caustic = mx_noise_float(bed.add(mx_noise_float(bed.mul(1.9).add(time.mul(0.21))).mul(0.42)));
    const light = float(1).sub(smoothstep(0.008, 0.11, caustic.abs()));
    col = mix(col, vec3(0.036, 0.25, 0.22), float(1).sub(smoothstep(-3, -0.77, wy)));
    col = col.add(vec3(0.38,0.67,0.48).mul(light).mul(float(1).sub(smoothstep(-1.1, -0.61, wy))));
  }
  mat.colorNode = col;
  return { mat, uniforms: { seasonTint, snowCoverage } };
}
