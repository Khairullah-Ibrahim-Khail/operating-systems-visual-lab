import { describe, expect, it } from 'vitest';
import { EOF, bitmapText, freeRuns, initAlloc, readsToBlock, runAlloc, type AllocMethod, type AllocOp, type AllocSetup } from '@/simulations/fs/allocation';

// Silberschatz (10th ed., Fig. 14.6–14.8): file "jeep" in blocks 9 → 16 → 1 → 10 → 25; index block 19.
const jeep = (method: AllocMethod): AllocSetup => ({ n: 32, method, free: 'bitmap', reserved: 0, preset: [{ name: 'jeep', blocks: [9, 16, 1, 10, 25], index: method === 'indexed' ? 19 : undefined }] });
const read4: AllocOp[] = [{ op: 'read', name: 'jeep', i: 4 }];
const result = (steps: ReturnType<typeof runAlloc>) => steps.find((s) => s.kind === 'readData')!.data;

describe('allocation: reaching block 4 of "jeep" (Silberschatz Fig. 14.6–14.8)', () => {
  it('linked: reads 9, 16, 1, 10 for their pointers, then 25 → 6 reads with the directory block', () => {
    const steps = runAlloc(jeep('linked'), read4);
    expect(steps.filter((s) => s.kind === 'readPointer').map((s) => s.block)).toEqual([9, 16, 1, 10]);
    expect(result(steps)).toMatchObject({ block: 25, reads: 6, ram: 0 });
  });
  it('FAT: four table lookups in RAM (9→16→1→10→25), one data read → 2 reads', () => {
    const st = initAlloc(jeep('fat'));
    expect([st.fat[9], st.fat[16], st.fat[1], st.fat[10], st.fat[25]]).toEqual([16, 1, 10, 25, EOF]);
    const steps = runAlloc(jeep('fat'), read4);
    expect(steps.filter((s) => s.kind === 'readFat').map((s) => `${s.data.block}→${s.data.next}`)).toEqual(['9→16', '16→1', '1→10', '10→25']);
    expect(steps.filter((s) => s.kind === 'readFat').every((s) => s.io === null)).toBe(true);
    expect(result(steps)).toMatchObject({ block: 25, reads: 2, ram: 4 });
  });
  it('indexed: index block 19, then block 25 → 3 reads', () => {
    const steps = runAlloc(jeep('indexed'), read4);
    expect(steps.find((s) => s.kind === 'readIndex')).toMatchObject({ block: 19, data: { slot: 4, target: 25 } });
    expect(result(steps)).toMatchObject({ block: 25, reads: 3 });
  });
  it('contiguous: block i is start + i, one read', () => {
    const steps = runAlloc({ n: 32, method: 'contiguous', free: 'bitmap', reserved: 0, preset: [{ name: 'mail', blocks: [19, 20, 21, 22, 23, 24] }] }, [{ op: 'read', name: 'mail', i: 4 }]);
    expect(result(steps)).toMatchObject({ block: 23, reads: 2 });
  });
  it('reads to a data block grow with i only for linked allocation', () => {
    expect([0, 4, 9].map((i) => readsToBlock('linked', i))).toEqual([1, 5, 10]);
    expect([0, 4, 9].map((i) => readsToBlock('fat', i))).toEqual([1, 1, 1]);
    expect([0, 4, 9].map((i) => readsToBlock('indexed', i))).toEqual([2, 2, 2]);
  });
});

describe('free space: bitmap and counting (Silberschatz §14.5)', () => {
  // Free: 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 17, 18, 25, 26, 27 — every other block is allocated.
  const freeSet = [2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 17, 18, 25, 26, 27];
  const used = Array.from({ length: 32 }, (_, b) => b).filter((b) => !freeSet.includes(b));
  const st = initAlloc({ n: 32, method: 'linked', free: 'list', reserved: 0, preset: [{ name: 'x', blocks: used }] });
  it('gives the textbook bitmap (1 = free)', () => {
    expect(bitmapText(st.owner)).toBe('00111100111111000110000001110000');
  });
  it('the counting form lists (first block, count) runs', () => {
    expect(freeRuns(st.owner)).toEqual([[2, 4], [8, 6], [17, 2], [25, 3]]);
  });
  it('the linked free list starts at 2 and chains the free blocks in order', () => {
    const chain: number[] = [];
    for (let b = st.freeHead; b !== EOF; b = st.next[b]) chain.push(b);
    expect(chain).toEqual(freeSet);
  });
});

describe('creating files', () => {
  // 16 blocks, 0–1 kept by the file system. a, b, c, d take 3 each: 2–4, 5–7, 8–10, 11–13; 14–15 stay free.
  const frag: AllocOp[] = [
    { op: 'create', name: 'a', blocks: 3 },
    { op: 'create', name: 'b', blocks: 3 },
    { op: 'create', name: 'c', blocks: 3 },
    { op: 'create', name: 'd', blocks: 3 },
    { op: 'delete', name: 'b' },
    { op: 'delete', name: 'd' },
    { op: 'create', name: 'e', blocks: 6 },
  ];
  it('contiguous fails with 8 blocks free: the largest hole has 5 (external fragmentation)', () => {
    const steps = runAlloc({ n: 16, method: 'contiguous', free: 'bitmap' }, frag);
    expect(steps.filter((s) => s.kind === 'take').map((s) => [s.data.start, s.data.length])).toEqual([[2, 3], [5, 3], [8, 3], [11, 3]]);
    expect(steps.find((s) => s.kind === 'noSpace')!.data).toEqual({ name: 'e', need: 6, free: 8, largest: 5 });
  });
  it('linked allocation places the same file in the holes: 5, 6, 7, 11, 12, 13', () => {
    const steps = runAlloc({ n: 16, method: 'linked', free: 'bitmap' }, frag);
    expect(steps.some((s) => s.kind === 'noSpace')).toBe(false);
    const e = steps.at(-1)!.state.files.find((f) => f.name === 'e')!;
    expect(e.blocks).toEqual([5, 6, 7, 11, 12, 13]);
    const st = steps.at(-1)!.state;
    expect([5, 6, 7, 11, 12, 13].map((b) => st.next[b])).toEqual([6, 7, 11, 12, 13, EOF]);
  });
  it('indexed allocation takes the index block first', () => {
    const steps = runAlloc({ n: 16, method: 'indexed', free: 'bitmap' }, [{ op: 'create', name: 'f', blocks: 3 }]);
    const f = steps.at(-1)!.state.files[0];
    expect(f.index).toBe(2);
    expect(f.blocks).toEqual([3, 4, 5]);
    expect(steps.find((s) => s.kind === 'writeIndex')!.data).toMatchObject({ block: 2, list: '3, 4, 5' });
  });
  it('a free list costs one read per block taken, and one write per block freed (LIFO)', () => {
    const steps = runAlloc({ n: 16, method: 'linked', free: 'list' }, [
      { op: 'create', name: 'a', blocks: 2 },
      { op: 'delete', name: 'a' },
      { op: 'create', name: 'b', blocks: 1 },
    ]);
    expect(steps.filter((s) => s.kind === 'takeHead').map((s) => s.block)).toEqual([2, 3, 3]);
    expect(steps.filter((s) => s.kind === 'pushFree').map((s) => s.block)).toEqual([2, 3]);
  });
});

describe('allocation: invariants', () => {
  const ops: AllocOp[] = [
    { op: 'create', name: 'a', blocks: 4 },
    { op: 'create', name: 'b', blocks: 2 },
    { op: 'delete', name: 'a' },
    { op: 'create', name: 'c', blocks: 5 },
    { op: 'read', name: 'c', i: 3 },
  ];
  for (const method of ['contiguous', 'linked', 'fat', 'indexed'] as AllocMethod[])
    for (const free of ['bitmap', 'list'] as const)
      it(`${method} + ${free}: each block has one owner, files and owners agree, the free list holds exactly the free blocks`, () => {
        for (const s of runAlloc({ n: 20, method, free }, ops)) {
          const st = s.state;
          const seen = new Set<number>();
          for (const f of st.files)
            for (const b of [...f.blocks, ...(f.index !== null ? [f.index] : [])]) {
              expect(seen.has(b)).toBe(false);
              seen.add(b);
              expect(st.owner[b]).toBe(f.name);
            }
          const freeBlocks = st.owner.map((o, b) => (o === null ? b : -1)).filter((b) => b >= 0);
          expect(freeBlocks.length + seen.size + 2).toBe(20);
          if (free === 'list' && method !== 'contiguous' && s.kind !== 'take') {
            const chain = new Set<number>();
            for (let b = st.freeHead; b !== EOF; b = st.next[b]) chain.add(b);
            expect([...chain].sort((x, y) => x - y)).toEqual(freeBlocks);
          }
        }
      });
});
