/**
 * Pure frame-timing tracker that records RAW, unclamped inter-frame intervals.
 * Keeps animation `dt` clamping completely separate from performance telemetry
 * so long stalls (e.g. 120 ms) are honestly reflected in median / P99 / max / >50 ms counts.
 */

export interface FrameTimingSnapshot {
  sampleCount: number;
  avgFrameMs: number;
  medianFrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  slowFrames50ms: number;
  lastFrameMs: number;
  fps: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1));
  return sorted[idx]!;
}

export class FrameTimingTracker {
  private readonly maxSamples: number;
  private samples: number[] = [];
  private slowFrames50msTotal = 0;
  private lastFrameMs = 0;

  constructor(maxSamples = 240) {
    this.maxSamples = Math.max(16, maxSamples);
  }

  record(rawFrameMs: number): void {
    if (!Number.isFinite(rawFrameMs) || rawFrameMs <= 0) return;
    this.lastFrameMs = rawFrameMs;
    if (rawFrameMs > 50) {
      this.slowFrames50msTotal += 1;
    }
    this.samples.push(rawFrameMs);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  reset(): void {
    this.samples = [];
    this.slowFrames50msTotal = 0;
    this.lastFrameMs = 0;
  }

  getSnapshot(): FrameTimingSnapshot {
    const count = this.samples.length;
    if (count === 0) {
      return {
        sampleCount: 0,
        avgFrameMs: 0,
        medianFrameMs: 0,
        p99FrameMs: 0,
        maxFrameMs: 0,
        slowFrames50ms: 0,
        lastFrameMs: 0,
        fps: 0,
      };
    }

    let sum = 0;
    let max = 0;
    for (let i = 0; i < count; i++) {
      const v = this.samples[i]!;
      sum += v;
      if (v > max) max = v;
    }
    const avg = sum / count;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const median = quantile(sorted, 0.5);
    const p99 = quantile(sorted, 0.99);

    return {
      sampleCount: count,
      avgFrameMs: round1(avg),
      medianFrameMs: round1(median),
      p99FrameMs: round1(p99),
      maxFrameMs: round1(max),
      slowFrames50ms: this.slowFrames50msTotal,
      lastFrameMs: round1(this.lastFrameMs),
      fps: avg > 0 ? Math.round(1000 / avg) : 0,
    };
  }
}
