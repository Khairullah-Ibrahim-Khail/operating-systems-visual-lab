import { describe, expect, it } from 'vitest';
import { SHARE_NS, SHARE_SCENARIOS, runSharing, seen, validateShare, type ShStep } from '@/simulations/memory/cow';

const scen = (id: string) => SHARE_SCENARIOS.find((s) => s.id === id)!;
const runOf = (id: string) => runSharing(scen(id).os, scen(id).ops);
/** The state after operation i has finished. */
const after = (steps: ShStep[], i: number) => steps.filter((s) => s.op === i).at(-1)!.state;
const opNs = (steps: ShStep[], i: number) => steps.filter((s) => s.op === i).reduce((a, s) => a + s.ns, 0);

describe('Linux fork and copy-on-write', () => {
  const steps = runOf('fork');
  // Frames at start: 0 code, 1 data, 2 heap, 3 stack.
  it('fork copies the page tables, not the memory: every frame is mapped twice, private pages become CoW', () => {
    const s = after(steps, 0);
    expect(s.frames.filter(Boolean).length).toBe(4);
    expect(s.frames.slice(0, 4).map((f) => f!.maps)).toEqual([2, 2, 2, 2]);
    for (const p of [0, 1])
      for (const page of ['data', 'heap', 'stack'] as const) expect(s.procs[p].ptes[page]).toMatchObject({ writable: false, cow: true });
    expect(s.procs[1].ptes.code).toMatchObject({ writable: false, cow: false, shared: true });
  });

  it('the child’s first write to heap copies it into a new frame; the parent still sees A', () => {
    const s = after(steps, 2);
    expect(s.procs[1].ptes.heap!.frame).toBe(4);
    expect(s.frames[4]).toMatchObject({ kind: 'copy', maps: 1, value: 'B' });
    expect(s.frames[2]!.maps).toBe(1);
    expect(seen(s, 1, 'heap')).toBe('B');
    expect(seen(after(steps, 3), 0, 'heap')).toBe('A');
    // fault 400 + copy 1000 + TLB flush 100 + the store 62.5 ns
    expect(opNs(steps, 2)).toBe(1_562.5);
    expect(steps.filter((s) => s.op === 2).map((s) => s.kind)).toEqual(['protFault', 'copy', 'tlbFlush', 'access']);
  });

  it('after the parent copies data, the child is the only mapper left: its write reuses the frame', () => {
    const s4 = after(steps, 4);
    expect(s4.procs[0].ptes.data!.frame).toBe(5);
    expect(s4.frames[1]!.maps).toBe(1);
    expect(steps.filter((s) => s.op === 5).map((s) => s.kind)).toEqual(['protFault', 'reuse', 'access']);
    const s5 = after(steps, 5);
    expect(s5.procs[1].ptes.data!.frame).toBe(1);
    expect(seen(s5, 0, 'data')).toBe('E');
    expect(seen(s5, 1, 'data')).toBe('E');
    expect(s5.stats).toMatchObject({ copies: 2, reuse: 1 });
  });

  it('exit frees the child’s private frames; shared ones stay for the parent', () => {
    const s = after(steps, 6);
    expect(s.frames[1]).toBeNull();
    expect(s.frames[4]).toBeNull();
    expect(s.frames[0]!.maps).toBe(1);
    expect(s.frames[3]!.maps).toBe(1);
    // The parent's stack is still marked CoW; its next write will reuse the frame without copying.
    expect(s.procs[0].ptes.stack).toMatchObject({ cow: true, writable: false });
  });
});

describe('Linux mmap: MAP_SHARED and MAP_PRIVATE', () => {
  const steps = runOf('mmap');
  it('the first read is a major fault (SSD); the second process finds the page in the page cache', () => {
    expect(steps.filter((s) => s.op === 3).map((s) => s.kind)).toEqual(['majorFault', 'fileRead', 'access']);
    expect(opNs(steps, 3)).toBe(400 + 80_000 + 62.5);
    expect(steps.filter((s) => s.op === 4).map((s) => s.kind)).toEqual(['minorFault', 'access']);
    const s = after(steps, 4);
    expect(s.procs[0].ptes.map!.frame).toBe(s.procs[1].ptes.map!.frame);
  });
  it('a shared write is seen by the private mapping until that one writes; then it has its own copy', () => {
    expect(seen(after(steps, 6), 1, 'map')).toBe('G');
    const s = after(steps, 7);
    expect(seen(s, 1, 'map')).toBe('H');
    expect(seen(s, 0, 'map')).toBe('G');
  });
  it('msync writes only the shared write to the file; the private write never reaches it', () => {
    const s = after(steps, 8);
    expect(s.file.value).toBe('G');
    expect(s.stats).toMatchObject({ major: 1, minor: 1, copies: 1, writeBacks: 1 });
    expect(s.frames[s.cacheFrame!]!.dirty).toBe(false);
  });
});

describe('Windows: no fork; image pages and section views', () => {
  it('a second app.exe shares the image pages; writing the DLL data page gives a private copy', () => {
    const steps = runOf('dll');
    const s0 = after(steps, 0);
    expect(s0.frames[0]!.maps).toBe(2);
    expect(s0.frames[1]).toMatchObject({ kind: 'image', maps: 2 });
    expect(steps.filter((s) => s.op === 2).map((s) => s.kind)).toEqual(['protFault', 'copy', 'tlbFlush', 'access']);
    const s3 = after(steps, 3);
    expect(seen(s3, 1, 'data')).toBe('E');
    expect(seen(s3, 0, 'data')).toBe('D');
    // Exit: P1's private frames go; the image page stays for P0.
    const s5 = after(steps, 5);
    expect(s5.frames[1]).toMatchObject({ kind: 'image', maps: 1 });
    expect(s5.frames.filter((f) => f?.kind === 'copy')).toEqual([]);
  });
  it('even alone, a write to a WriteCopy image page copies: the image must not change', () => {
    const steps = runSharing('windows', [{ op: 'write', proc: 0, page: 'data' }]);
    expect(steps.map((s) => s.kind)).toEqual(['protFault', 'copy', 'tlbFlush', 'access', 'done']);
  });
  it('section views behave like Linux shared / private mappings', () => {
    const s = after(runOf('section'), 8);
    expect(s.file.value).toBe('G');
    expect(seen(s, 1, 'map')).toBe('H');
  });
});

describe('rules and invariants', () => {
  it('rejects what the real system cannot do', () => {
    expect(validateShare('windows', [{ op: 'fork' }])[0]).toMatch(/no fork/);
    expect(validateShare('linux', [{ op: 'write', proc: 0, page: 'code' }])[0]).toMatch(/read-only/);
    expect(validateShare('linux', [{ op: 'read', proc: 0, page: 'map' }])[0]).toMatch(/map the file/);
    expect(validateShare('linux', [{ op: 'read', proc: 1, page: 'heap' }])[0]).toMatch(/not running/);
  });
  for (const sc of SHARE_SCENARIOS)
    it(`${sc.id}: every frame's map count equals the entries that point at it; time adds up`, () => {
      const steps = runSharing(sc.os, sc.ops);
      let ns = 0;
      for (const s of steps) {
        ns += s.ns;
        expect(s.state.stats.ns).toBe(ns);
        s.state.frames.forEach((f, i) => {
          if (!f) return;
          const n = s.state.procs.flatMap((p) => Object.values(p.ptes)).filter((e) => e?.present && e.frame === i).length;
          expect(f.maps).toBe(n);
        });
      }
      expect(runSharing(sc.os, sc.ops)).toEqual(steps);
    });
  it('costs are real orders of magnitude: a page-cache hit is 160× faster than reading the SSD', () => {
    expect(SHARE_NS.fileRead / SHARE_NS.minor).toBe(160);
  });
});
