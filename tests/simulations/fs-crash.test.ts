import { describe, expect, it } from 'vitest';
import { HOME, JOURNAL0, runCrash, writesOf, type Blk } from '@/simulations/fs/crash';

// The cases of OSTEP ch. 42 ("Crash Consistency: FSCK and Journaling"): an append writes the data
// block D, the inode I and the bitmap B, and the power may fail between any two of them.
const run = (mode: 'none' | 'ordered' | 'journal', k: number, order?: Blk[]) => runCrash(mode, k, order);

describe('no journal (ext2) + fsck', () => {
  it('only D reached the disk: consistent, as if the append never happened', () => {
    expect(run('none', 1).outcome).toEqual({ consistent: true, newData: false, garbage: false, leak: false });
  });
  it('D and I but not B: fsck finds a block in use that the bitmap calls free, and sets the bit', () => {
    const r = run('none', 2);
    const fix = r.steps.find((s) => s.kind === 'fsckFix')!;
    expect(fix).toMatchObject({ block: HOME.B, data: { fix: 'setBit' } });
    expect(r.outcome).toEqual({ consistent: true, newData: true, garbage: false, leak: false });
  });
  it('only I (metadata first): fsck fixes the bitmap, but the file now shows garbage', () => {
    expect(run('none', 1, ['I', 'B', 'D']).outcome).toEqual({ consistent: true, newData: false, garbage: true, leak: false });
  });
  it('I and B but not D: fsck sees nothing wrong, and the garbage stays', () => {
    const r = run('none', 2, ['I', 'B', 'D']);
    expect(r.steps.some((s) => s.kind === 'fsckFix')).toBe(false);
    expect(r.outcome.garbage).toBe(true);
  });
  it('only B: a space leak, which fsck frees', () => {
    const r = run('none', 1, ['B', 'I', 'D']);
    expect(r.steps.find((s) => s.kind === 'fsckFix')!.data).toEqual({ fix: 'clearBit' });
    expect(r.outcome).toEqual({ consistent: true, newData: false, garbage: false, leak: true });
  });
  it('all three written: no crash, no fsck', () => {
    const r = run('none', 3);
    expect(r.steps.some((s) => s.kind === 'crash')).toBe(false);
    expect(r.outcome.newData).toBe(true);
  });
});

describe('ordered journaling (ext3/ext4 default)', () => {
  it('writes D home, then TxB I B in the journal, flush, TxE, flush, then checkpoints I and B: 7 writes', () => {
    expect(writesOf('ordered')).toBe(7);
    const r = run('ordered', 99);
    const w = r.steps.filter((s) => s.kind === 'write').map((s) => `${s.data.what}@${s.block}`);
    expect(w).toEqual([`D@${HOME.D}`, `TxB@${JOURNAL0}`, `I@${JOURNAL0 + 1}`, `B@${JOURNAL0 + 2}`, `TxE@${JOURNAL0 + 3}`, `I@${HOME.I}`, `B@${HOME.B}`]);
    const flushes = r.steps.map((s, i) => (s.kind === 'flush' ? i : -1)).filter((i) => i >= 0);
    expect(flushes.length).toBe(2);
  });
  it('crash before the commit block: the transaction is thrown away; consistent, the append is lost', () => {
    const r = run('ordered', 4);
    expect(r.steps.some((s) => s.kind === 'discard')).toBe(true);
    expect(r.outcome).toEqual({ consistent: true, newData: false, garbage: false, leak: false });
  });
  it('crash after the commit block: I and B are replayed; consistent with the new data', () => {
    const r = run('ordered', 5);
    expect(r.steps.filter((s) => s.kind === 'replay').map((s) => s.data.what)).toEqual(['I', 'B']);
    expect(r.outcome).toEqual({ consistent: true, newData: true, garbage: false, leak: false });
  });
  it('wherever the power fails, the file system is consistent and never shows garbage', () => {
    for (let k = 0; k <= writesOf('ordered'); k++) {
      const o = run('ordered', k).outcome;
      expect(o.consistent, `k=${k}`).toBe(true);
      expect(o.garbage, `k=${k}`).toBe(false);
    }
  });
});

describe('full data journaling', () => {
  it('writes the data twice (journal and home): 8 writes', () => {
    expect(writesOf('journal')).toBe(8);
  });
  it('a crash after the commit replays I, B and D', () => {
    expect(run('journal', 5).steps.filter((s) => s.kind === 'replay').map((s) => s.data.what)).toEqual(['I', 'B', 'D']);
    expect(run('journal', 5).outcome.newData).toBe(true);
  });
  it('wherever the power fails: consistent and no garbage', () => {
    for (let k = 0; k <= 8; k++) expect(run('journal', k).outcome).toMatchObject({ consistent: true, garbage: false });
  });
});

describe('crash model: invariants', () => {
  it('RAM is empty after the crash; before it, a block leaves RAM only once its home copy is new', () => {
    for (const mode of ['none', 'ordered', 'journal'] as const)
      for (let k = 0; k <= writesOf(mode); k++) {
        const steps = run(mode, k).steps;
        const crash = steps.findIndex((s) => s.kind === 'crash');
        steps.forEach((s, i) => {
          if (crash >= 0 && i >= crash) {
            if (s.kind !== 'result') expect(s.state.ram, `${mode} k=${k} ${s.kind}`).toEqual([]);
            return;
          }
          for (const b of ['D', 'I', 'B'] as Blk[]) if (!s.state.ram.includes(b)) expect(s.state.home[b], `${mode} k=${k} ${b}`).toBe('new');
        });
      }
  });
  it('is deterministic', () => expect(run('ordered', 3)).toEqual(run('ordered', 3)));
});
