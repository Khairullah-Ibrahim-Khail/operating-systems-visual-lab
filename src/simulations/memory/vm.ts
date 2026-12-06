/**
 * Virtual memory on x86-64, as Linux and Windows both use it (same hardware, different software).
 *
 * A 48-bit virtual address is split 9 | 9 | 9 | 9 | 12: four table indexes (PML4, PDPT, PD, PT)
 * and the byte offset in a 4 KiB page. On a TLB miss the MMU walks the four tables, starting at
 * the frame in CR3; every table is itself a 4 KiB frame of RAM. A missing entry raises a page fault
 * and the kernel's handler fixes it:
 *   - missing intermediate tables are allocated (zeroed frames);
 *   - anonymous memory (heap, stack) touched for the first time gets a zeroed frame — minor fault;
 *   - a file page already in the page cache is just mapped — minor fault;
 *   - a file page not in memory is read from the file on the SSD — major fault;
 *   - a page that was swapped out is read back from swap — major fault.
 * When no frame is free the kernel reclaims the least recently used process page: a clean file
 * page is dropped (it can be re-read from its file), an anonymous page is written to swap. The TLB
 * entry of an evicted page is invalidated.
 */

export type VmOs = 'linux' | 'windows';
export type AccessOp = 'fetch' | 'read' | 'write';

export interface Vma {
  name: string;
  start: number;
  pages: number;
  kind: 'file' | 'anon';
  file?: string;
  perm: string;
  /** A shared library whose page is already in the page cache (used by other processes). */
  shared?: boolean;
}

export type FrameKind = 'kernel' | 'table' | 'user' | 'cache' | 'free';

export interface Frame {
  kind: FrameKind;
  /** Table level for page-table frames: 4 = PML4 … 1 = PT. */
  level?: number;
  /** Virtual page number mapped here (user / cache frames). */
  vpn?: number;
  /** Region name (code, heap, …) for user frames. */
  region?: string;
  file?: string;
  lastUse: number;
}

export interface Pte {
  present: boolean;
  frame?: number;
  swapSlot?: number;
}

export type VmKind =
  | 'access'
  | 'tlbHit'
  | 'tlbMiss'
  | 'walk'
  | 'fault'
  | 'allocTable'
  | 'reclaim'
  | 'zeroFill'
  | 'readFile'
  | 'mapCache'
  | 'swapIn'
  | 'pteSet'
  | 'tlbFill'
  | 'physical';

export interface VmStep {
  kind: VmKind;
  /** Index of the access in the list. */
  n: number;
  va: number;
  op: AccessOp;
  /** Indexes [PML4, PDPT, PD, PT] and offset. */
  idx: [number, number, number, number];
  offset: number;
  /** Walk level (4…1) or table level allocated. */
  level?: number;
  /** Frame involved in this step (table read, frame filled, victim). */
  frame?: number;
  /** Physical address (physical step). */
  pa?: number;
  /** Fault type, reclaim action, region. */
  data: Record<string, string | number>;
  frames: Frame[];
  tlb: Array<{ vpn: number; frame: number }>;
  /** Per page of every region: where it is now. */
  pages: Array<{ region: string; vpn: number; state: 'none' | 'ram' | 'swap'; frame?: number }>;
  swap: number[];
  stats: { accesses: number; tlbHits: number; minor: number; major: number; swapOuts: number };
  cr3: number;
  /** Frames holding the PML4, PDPT, PD and PT for this address (null = not created yet). */
  path: Array<number | null>;
}

export interface VmSetup {
  os: VmOs;
  vmas: Vma[];
  frames: number;
  tlbSize: number;
  accesses: Array<{ va: number; op: AccessOp }>;
}

const PAGE = 4096;
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const splitVa = (va: number): { idx: [number, number, number, number]; offset: number } => ({
  idx: [Math.floor(va / 2 ** 39) % 512, Math.floor(va / 2 ** 30) % 512, Math.floor(va / 2 ** 21) % 512, Math.floor(va / 2 ** 12) % 512],
  offset: va % PAGE,
});

export function runVm(setup: VmSetup): VmStep[] {
  // Frames 0–2: kernel; frame 3: the process's PML4 (CR3); frame 4: a shared library page that is
  // already in the page cache (another process used it). Everything else starts free.
  const frames: Frame[] = Array.from({ length: setup.frames }, (): Frame => ({ kind: 'free', lastUse: -1 }));
  for (const f of [0, 1, 2]) frames[f] = { kind: 'kernel', lastUse: -1 };
  const cr3 = 3;
  frames[cr3] = { kind: 'table', level: 4, lastUse: -1 };
  const shared = setup.vmas.find((v) => v.shared);
  const cached = new Map<number, number>(); // vpn → page-cache frame
  if (shared) {
    frames[4] = { kind: 'cache', vpn: shared.start / PAGE, file: shared.file, region: shared.name, lastUse: -1 };
    cached.set(shared.start / PAGE, 4);
  }
  const tables: Record<number, Record<number, Pte>> = { [cr3]: {} };
  const swap: number[] = []; // vpn per swap slot
  const tlb: Array<{ vpn: number; frame: number }> = [];
  const touched = new Set<number>(); // anonymous pages that have contents (in RAM or swap)
  const stats = { accesses: 0, tlbHits: 0, minor: 0, major: 0, swapOuts: 0 };
  const steps: VmStep[] = [];
  let clock = 0;

  const vmaOf = (vpn: number) => setup.vmas.find((v) => vpn >= v.start / PAGE && vpn < v.start / PAGE + v.pages);
  const leafOf = (vpn: number): Pte | undefined => {
    const { idx } = splitVa(vpn * PAGE);
    let t = cr3;
    for (let l = 0; l < 3; l++) {
      const e = tables[t]?.[idx[l]];
      if (!e?.present) return undefined;
      t = e.frame!;
    }
    return tables[t]?.[idx[3]];
  };
  const pagesView = () =>
    setup.vmas.flatMap((v) =>
      Array.from({ length: v.pages }, (_, i) => {
        const vpn = v.start / PAGE + i;
        const pte = leafOf(vpn);
        return { region: v.name, vpn, state: pte?.present ? ('ram' as const) : pte?.swapSlot !== undefined ? ('swap' as const) : ('none' as const), frame: pte?.present ? pte.frame : undefined };
      }),
    );

  setup.accesses.forEach(({ va, op }, n) => {
    const { idx, offset } = splitVa(va);
    const vpn = Math.floor(va / PAGE);
    const vma = vmaOf(vpn)!;
    stats.accesses++;
    clock++;
    /** Which frame holds each level's table on this address's path, as far as it exists. */
    const pathNow = () => {
      const out: Array<number | null> = [cr3, null, null, null];
      let t = cr3;
      for (let l = 0; l < 3; l++) {
        const e = tables[t]?.[idx[l]];
        if (!e?.present) break;
        t = e.frame!;
        out[l + 1] = t;
      }
      return out;
    };
    const push = (kind: VmKind, extra: Partial<VmStep> = {}) =>
      steps.push({ kind, n, va, op, idx, offset, data: {}, frames: copy(frames), tlb: copy(tlb), pages: pagesView(), swap: [...swap], stats: { ...stats }, cr3, path: pathNow(), ...extra });

    /** A free frame, reclaiming the least recently used process page if memory is full. */
    const freeFrame = (): number => {
      let f = frames.findIndex((x) => x.kind === 'free');
      if (f >= 0) return f;
      const victims = frames.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === 'user' && x.vpn !== vpn);
      const { x: v, i } = victims.reduce((a, b) => (b.x.lastUse < a.x.lastUse ? b : a));
      const vv = vmaOf(v.vpn!)!;
      const pte = leafOf(v.vpn!)!;
      pte.present = false;
      delete pte.frame;
      const ti = tlb.findIndex((e) => e.vpn === v.vpn);
      if (ti >= 0) tlb.splice(ti, 1);
      // A dropped file page leaves the page cache too; it will be read from its file again.
      cached.delete(v.vpn!);
      let action: 'drop' | 'swapOut' = 'drop';
      if (vv.kind === 'anon') {
        action = 'swapOut';
        swap.push(v.vpn!);
        pte.swapSlot = swap.length - 1;
        stats.swapOuts++;
      }
      frames[i] = { kind: 'free', lastUse: -1 };
      push('reclaim', { frame: i, data: { action, victim: v.vpn! * PAGE, region: vv.name } });
      f = i;
      return f;
    };

    push('access', { data: { region: vma.name } });
    const hit = tlb.find((e) => e.vpn === vpn);
    if (hit) {
      stats.tlbHits++;
      tlb.splice(tlb.indexOf(hit), 1);
      tlb.unshift(hit);
      frames[hit.frame].lastUse = clock;
      push('tlbHit', { frame: hit.frame });
      push('physical', { frame: hit.frame, pa: hit.frame * PAGE + offset });
      return;
    }
    push('tlbMiss');

    // Hardware page walk
    let t = cr3;
    let faultLevel = 0;
    for (let l = 0; l < 4; l++) {
      const level = 4 - l;
      const e = tables[t]?.[idx[l]];
      push('walk', { level, frame: t, data: { index: idx[l], present: e?.present ? 1 : 0 } });
      if (!e?.present) {
        faultLevel = level;
        break;
      }
      t = e.frame!;
    }

    if (faultLevel) {
      // Page fault: the kernel creates missing tables, then provides the page.
      const pte = leafOf(vpn);
      const swapped = pte?.swapSlot !== undefined;
      const cacheFrame = vma.kind === 'file' ? cached.get(vpn) : undefined;
      const type = swapped ? 'swapIn' : vma.kind === 'anon' ? (touched.has(vpn) ? 'swapIn' : 'zeroFill') : cacheFrame !== undefined ? 'mapCache' : 'readFile';
      const major = type === 'swapIn' || type === 'readFile';
      if (major) stats.major++;
      else stats.minor++;
      push('fault', { level: faultLevel, data: { type, major: major ? 1 : 0, region: vma.name } });
      let table = cr3;
      for (let l = 0; l < 3; l++) {
        const level = 4 - l;
        let e = tables[table][idx[l]];
        if (!e?.present) {
          const f = freeFrame();
          frames[f] = { kind: 'table', level: level - 1, lastUse: clock };
          tables[f] = {};
          e = { present: true, frame: f };
          tables[table][idx[l]] = e;
          push('allocTable', { level: level - 1, frame: f });
        }
        table = e.frame!;
      }
      let frame: number;
      if (type === 'mapCache') {
        frame = cacheFrame!;
        frames[frame].lastUse = clock;
        push('mapCache', { frame, data: { file: vma.file ?? '' } });
      } else {
        frame = freeFrame();
        frames[frame] = { kind: 'user', vpn, region: vma.name, file: vma.file, lastUse: clock };
        if (type === 'zeroFill') push('zeroFill', { frame });
        else if (type === 'readFile') {
          cached.set(vpn, frame);
          push('readFile', { frame, data: { file: vma.file ?? '' } });
        } else {
          const slot = tables[table][idx[3]]?.swapSlot ?? swap.indexOf(vpn);
          if (slot >= 0) swap[slot] = -1;
          push('swapIn', { frame, data: { slot } });
        }
      }
      if (vma.kind === 'anon') touched.add(vpn);
      tables[table][idx[3]] = { present: true, frame };
      push('pteSet', { frame });
      // The faulting instruction is restarted; this time the walk succeeds.
      tlb.unshift({ vpn, frame });
      if (tlb.length > setup.tlbSize) tlb.pop();
      push('tlbFill', { frame });
      push('physical', { frame, pa: frame * PAGE + offset });
      return;
    }
    frames[t].lastUse = clock;
    tlb.unshift({ vpn, frame: t });
    if (tlb.length > setup.tlbSize) tlb.pop();
    push('tlbFill', { frame: t });
    push('physical', { frame: t, pa: t * PAGE + offset });
  });
  return steps;
}

/** Address-space layouts at realistic addresses (x86-64, 4 KiB pages). */
export function processLayout(os: VmOs): { vmas: Vma[]; accesses: Array<{ va: number; op: AccessOp }>; frames: number } {
  const vmas: Vma[] =
    os === 'linux'
      ? [
          { name: 'code', start: 0x555555554000, pages: 2, kind: 'file', file: '/usr/bin/app', perm: 'r-x' },
          { name: 'heap', start: 0x555555559000, pages: 2, kind: 'anon', perm: 'rw-' },
          { name: 'libc', start: 0x7ffff7dc0000, pages: 1, kind: 'file', file: '/usr/lib/libc.so.6', perm: 'r-x', shared: true },
          { name: 'stack', start: 0x7ffffffde000, pages: 1, kind: 'anon', perm: 'rw-' },
        ]
      : [
          { name: 'code', start: 0x7ff6a1b21000, pages: 2, kind: 'file', file: 'C:\\app\\app.exe', perm: 'r-x' },
          { name: 'heap', start: 0x1f3a2c10000, pages: 2, kind: 'anon', perm: 'rw-' },
          { name: 'ntdll', start: 0x7ffc3d2a1000, pages: 1, kind: 'file', file: 'C:\\Windows\\System32\\ntdll.dll', perm: 'r-x', shared: true },
          { name: 'stack', start: 0x3c8e8fe000, pages: 1, kind: 'anon', perm: 'rw-' },
        ];
  const at = (name: string, off: number) => vmas.find((v) => v.name === name)!.start + off;
  const lib = os === 'linux' ? 'libc' : 'ntdll';
  return {
    vmas,
    // Small RAM so that memory runs out at the 7th access: the heap page goes to swap; later the
    // clean code page is dropped to make room when the heap page is read back.
    frames: os === 'linux' ? 15 : 19,
    accesses: [
      { va: at('code', 0x040), op: 'fetch' },
      { va: at('code', 0x100), op: 'fetch' },
      { va: at('heap', 0x010), op: 'write' },
      { va: at(lib, 0x120), op: 'fetch' },
      { va: at('stack', 0xf00), op: 'write' },
      { va: at('code', 0x200), op: 'fetch' },
      { va: at('code', 0x1010), op: 'fetch' },
      { va: at('stack', 0xe00), op: 'write' },
      { va: at('heap', 0x020), op: 'read' },
    ],
  };
}
