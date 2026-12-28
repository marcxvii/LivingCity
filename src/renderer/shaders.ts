import * as THREE from 'three/webgpu';
import {
  mx_noise_float,
  uv,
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

  mat.colorNode = col;
  return { mat, uniforms: { zenith, midSky, horizon, sunDir, sunColor, sunStrength, cloudColor } };
}

/**
 * Shimmering sunlit Azure River (`晴岚河`) TSL NodeMaterial.
 */
export function createRiverWaterMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x3b96b8,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    transparent: true,
    opacity: 0.92,
  });

  const wp = positionWorld.xz;
  const drift = sin(wp.y.mul(0.31).add(wp.x.mul(0.18))).mul(1.4);
  const w1 = sin(wp.x.mul(0.22).add(drift).add(wp.y.mul(0.14)).add(time.mul(1.25)));
  const w2 = cos(wp.x.mul(0.36).sub(wp.y.mul(0.28)).sub(time.mul(0.92)));
  const w3 = sin(wp.y.mul(0.12).add(time.mul(0.68)));
  const shimmer = w1.mul(0.4).add(w2.mul(0.35)).add(w3.mul(0.25)).mul(0.5).add(0.5);

  const deep = vec3(0.025, 0.29, 0.47);
  const bank = smoothstep(0.51, 0.84, uv().x.mul(2).sub(1).abs());
  const ripple = sin(wp.y.mul(3.8).add(drift.mul(3)).add(time.mul(1.7)));
  const tint = bank.mul(0.68).add(shimmer.mul(0.26)).add(ripple.mul(0.04));
  mat.colorNode = mix(deep, vec3(0.19, 0.71, 0.56), tint);
  mat.roughnessNode = mix(float(0.08), float(0.22), shimmer);
  mat.emissiveNode = vec3(0.06, 0.16, 0.22).mul(pow(shimmer, float(3.0)).mul(0.34));
  return mat;
}

export interface TerrainUniforms {
  seasonTint: { value: THREE.Color };
  snowCoverage: { value: number };
}

/**
 * Painterly meadow & hillside terrain material driven by world-space elevation, noise & dynamic season uniforms.
 */
export function createTerrainMaterial(): { mat: THREE.MeshStandardNodeMaterial; uniforms: TerrainUniforms } {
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

  mat.colorNode = col;
  return { mat, uniforms: { seasonTint, snowCoverage } };
}
