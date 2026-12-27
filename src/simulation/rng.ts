/**
 * Seeded Mulberry32 deterministic PRNG so simulations & tests are 100% reproducible and serializable.
 */
export interface RngState {
  seed: number;
}

export function nextRandom(state: RngState): number {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(state.seed ^ (state.seed >>> 15), 1 | state.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(state: RngState, min: number, max: number): number {
  return min + nextRandom(state) * (max - min);
}

export function randInt(state: RngState, minInclusive: number, maxInclusive: number): number {
  return Math.floor(randRange(state, minInclusive, maxInclusive + 0.999999));
}

export function pickOne<T>(state: RngState, arr: readonly T[]): T {
  const idx = Math.min(arr.length - 1, Math.floor(nextRandom(state) * arr.length));
  return arr[idx] as T;
}
