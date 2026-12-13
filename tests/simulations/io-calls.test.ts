import { describe, expect, it } from 'vitest';
import { CALL_MODES, callTotals, runCalls, type Pattern } from '@/simulations/io/calls';

// Hand-worked, packets 400 B at 1.5 ms, 300 B at 4.5 ms, 300 B at 8.5 ms; P1 wants 1000 B; the run ends at 12 ms.
//  Blocking:     read() sleeps 0→1.5 (400), 1.5→4.5 (300), 4.5→8.5 (300): all in at 8.5, 3 system calls.
//                Frames only after that: 8.5→9.5, 9.5→10.5, 10.5→11.5 = 3 frames; the window froze 9.5 ms.
//  Non-blocking: read() at t = 0,1,…,9 (one per frame): data at t = 2, 5, 9, EAGAIN 7 times; 10 calls.
//                12 frames, never more than 1 ms apart; all in at 9.
//  Async:        submit at 0, 2 and 5 (3 calls); completions read at 2, 5, 9; 12 frames; all in at 9.
describe('blocking, non-blocking and asynchronous reads', () => {
  it('blocking: few calls, but the window freezes until the data is in', () => {
    expect(callTotals({ mode: 'blocking', pattern: 'spread' })).toEqual({ frames: 3, completeAt: 8.5, syscalls: 3, eagain: 0, freeze: 9.5 });
    const steps = runCalls({ mode: 'blocking', pattern: 'spread' });
    expect(steps.filter((s) => s.kind === 'wake').map((s) => [s.t, s.bytes, s.data.slept])).toEqual([
      [1.5, 400, 1.5],
      [4.5, 300, 3],
      [8.5, 300, 4],
    ]);
    // While P1 sleeps, the CPU runs P2.
    expect(steps.filter((s) => s.kind === 'sleep').every((s) => s.state.cpu === 'p2' && s.state.p1 === 'sleeping')).toBe(true);
  });

  it('non-blocking: the window keeps drawing, but 7 of 10 calls fail with EAGAIN', () => {
    expect(callTotals({ mode: 'nonblocking', pattern: 'spread' })).toEqual({ frames: 12, completeAt: 9, syscalls: 10, eagain: 7, freeze: 1 });
    const reads = runCalls({ mode: 'nonblocking', pattern: 'spread' }).filter((s) => s.kind === 'read');
    expect(reads.map((s) => [s.t, s.bytes])).toEqual([
      [2, 400],
      [5, 300],
      [9, 300],
    ]);
  });

  it('async: 3 submissions, the kernel fills the buffer when data comes, completions need no call', () => {
    expect(callTotals({ mode: 'async', pattern: 'spread' })).toEqual({ frames: 12, completeAt: 9, syscalls: 3, eagain: 0, freeze: 1 });
    const steps = runCalls({ mode: 'async', pattern: 'spread' });
    // The bytes reach P1's buffer at the arrival time, before P1 asks.
    expect(steps.filter((s) => s.kind === 'kcopy').map((s) => [s.t, s.bytes])).toEqual([
      [1.5, 400],
      [4.5, 300],
      [8.5, 300],
    ]);
    expect(steps.filter((s) => s.kind === 'submit').map((s) => [s.t, s.bytes])).toEqual([
      [0, 1000],
      [2, 600],
      [5, 300],
    ]);
  });

  it('when the data is already there, no method waits', () => {
    for (const mode of CALL_MODES) {
      const t = callTotals({ mode, pattern: 'ready' });
      expect(t.completeAt).toBe(0);
      expect(t.frames).toBe(12);
      expect(t.syscalls).toBe(1);
      expect(t.eagain).toBe(0);
    }
  });

  it('invariants: bytes are never lost or made up, time never goes back', () => {
    for (const mode of CALL_MODES)
      for (const pattern of ['spread', 'ready'] as Pattern[]) {
        const steps = runCalls({ mode, pattern });
        let arrived = 0;
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i];
          if (s.kind === 'arrive') arrived += s.bytes;
          expect(s.state.queued + s.state.got).toBe(arrived);
          if (i) expect(s.t).toBeGreaterThanOrEqual(steps[i - 1].t);
        }
        expect(steps[steps.length - 1].state.got).toBe(1000);
        expect(runCalls({ mode, pattern })).toEqual(steps);
      }
  });
});
