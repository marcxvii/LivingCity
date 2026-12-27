import { describe, expect, it } from 'vitest';
import { FrameTimingTracker } from '../src/renderer/frameTiming';

describe('FrameTimingTracker (02-11)', () => {
  it('records raw 120 ms stall honestly without clamping it to 50 ms', () => {
    const tracker = new FrameTimingTracker(240);
    // 9 smooth 16 ms frames + 1 real 120 ms hitch
    for (let i = 0; i < 9; i++) tracker.record(16);
    tracker.record(120);

    const snap = tracker.getSnapshot();
    expect(snap.sampleCount).toBe(10);
    expect(snap.lastFrameMs).toBe(120);
    expect(snap.maxFrameMs).toBe(120);
    expect(snap.p99FrameMs).toBe(120);
    expect(snap.medianFrameMs).toBe(16);
    expect(snap.slowFrames50ms).toBe(1);
    // True mean: (9*16 + 120) / 10 = 26.4 ms (~38 FPS), NOT clamped (9*16 + 50)/10 = 19.4 ms
    expect(snap.avgFrameMs).toBe(26.4);
    expect(snap.fps).toBe(Math.round(1000 / 26.4));
  });

  it('keeps single 120 ms frame intact and clears cleanly on reset()', () => {
    const tracker = new FrameTimingTracker(120);
    tracker.record(120);
    const s1 = tracker.getSnapshot();
    expect(s1.medianFrameMs).toBe(120);
    expect(s1.p99FrameMs).toBe(120);
    expect(s1.slowFrames50ms).toBe(1);
    expect(s1.fps).toBe(8);

    tracker.reset();
    const s2 = tracker.getSnapshot();
    expect(s2.sampleCount).toBe(0);
    expect(s2.slowFrames50ms).toBe(0);
    expect(s2.maxFrameMs).toBe(0);
  });

  it('ignores zero/negative/non-finite frame intervals', () => {
    const tracker = new FrameTimingTracker(60);
    tracker.record(0);
    tracker.record(-12);
    tracker.record(Number.NaN);
    tracker.record(Number.POSITIVE_INFINITY);
    expect(tracker.getSnapshot().sampleCount).toBe(0);
  });
});
