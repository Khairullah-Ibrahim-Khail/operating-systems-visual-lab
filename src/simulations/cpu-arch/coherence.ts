/**
 * Cache coherence on a multicore CPU: the MESI protocol with snooping and write-invalidate.
 *
 * Each core has a private L1 cache; a line there is Modified (only copy, dirty), Exclusive (only
 * copy, clean), Shared (clean, other copies may exist) or Invalid. Every miss or upgrade goes on
 * the shared bus and every other cache snoops it:
 *   read hit (M/E/S)  — no bus traffic.
 *   read miss         — BusRd. A cache holding the line Modified flushes it (writes it back and
 *                       supplies it); all copies become Shared. With no other copy the line is
 *                       loaded Exclusive.
 *   write hit M       — no bus traffic.      write hit E — silently becomes M.
 *   write hit S       — BusUpgr: the other copies are invalidated; the line becomes M.
 *   write miss        — BusRdX: a Modified copy elsewhere is flushed, all others invalidated.
 * Instructions per core: LOAD (read into the core's register), ADD (register only), STORE (write
 * the register), and an atomic ADD (LOCK XADD): read-for-ownership and write as one bus operation.
 *
 * Store buffers (x86 TSO): SET puts a store into the core's private store buffer, so the core goes on
 * at once while its L1, memory and the other cores still see the old value. A LOAD first looks in the
 * core's own buffer (store forwarding). The buffer reaches the L1 later (DRAIN) or when the core runs
 * MFENCE, which empties it before any later load. So a store followed by a load of another address can
 * appear reordered to the other cores.
 */

export type Mesi = "M" | "E" | "S" | "I";
export type COp = {
  core: number;
  op: "load" | "add" | "store" | "atomic" | "set" | "fence" | "drain";
  addr: string;
  n?: number;
};
export type BusMsg = {
  kind: "BusRd" | "BusRdX" | "BusUpgr" | "Flush" | "Invalidate";
  from: number;
  to?: number;
  addr: string;
};

export interface CoherenceState {
  caches: Array<Record<string, { state: Mesi; value: number }>>;
  memory: Record<string, number>;
  regs: number[];
  /** Each core's store buffer, oldest first. */
  sb: Array<Array<{ addr: string; value: number }>>;
}

export interface CoherenceStep {
  op: COp;
  hit: boolean;
  bus: BusMsg[];
  /** Key of the explanation. */
  key: string;
  /** Stores moved from the store buffer into the L1 in this step (fence or drain). */
  drained: Array<{ addr: string; value: number }>;
  state: CoherenceState;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function runCoherence(
  cores: number,
  ops: COp[],
  memory: Record<string, number> = {},
): CoherenceStep[] {
  const st: CoherenceState = {
    caches: Array.from({ length: cores }, () => ({})),
    memory: { ...memory },
    regs: Array(cores).fill(0),
    sb: Array.from({ length: cores }, () => []),
  };
  const line = (c: number, a: string) =>
    st.caches[c][a] ?? { state: "I" as Mesi, value: 0 };
  const others = (c: number) =>
    Array.from({ length: cores }, (_, i) => i).filter((i) => i !== c);
  const out: CoherenceStep[] = [];

  const readMiss = (c: number, a: string, bus: BusMsg[]) => {
    bus.push({ kind: "BusRd", from: c, addr: a });
    let shared = false;
    for (const o of others(c)) {
      const l = line(o, a);
      if (l.state === "M") {
        st.memory[a] = l.value;
        bus.push({ kind: "Flush", from: o, to: c, addr: a });
      }
      if (l.state !== "I") {
        st.caches[o][a] = { state: "S", value: l.value };
        shared = true;
      }
    }
    st.caches[c][a] = { state: shared ? "S" : "E", value: st.memory[a] ?? 0 };
    return shared;
  };
  const getOwnership = (c: number, a: string, bus: BusMsg[]) => {
    const mine = line(c, a);
    if (mine.state === "M") return "hitM";
    if (mine.state === "E") {
      st.caches[c][a] = { ...mine, state: "M" };
      return "hitE";
    }
    if (mine.state === "S") {
      bus.push({ kind: "BusUpgr", from: c, addr: a });
      for (const o of others(c))
        if (line(o, a).state !== "I") {
          st.caches[o][a] = { ...line(o, a), state: "I" };
          bus.push({ kind: "Invalidate", from: c, to: o, addr: a });
        }
      st.caches[c][a] = { ...mine, state: "M" };
      return "upgrade";
    }
    bus.push({ kind: "BusRdX", from: c, addr: a });
    for (const o of others(c)) {
      const l = line(o, a);
      if (l.state === "M") {
        st.memory[a] = l.value;
        bus.push({ kind: "Flush", from: o, to: c, addr: a });
      }
      if (l.state !== "I") {
        st.caches[o][a] = { ...l, state: "I" };
        bus.push({ kind: "Invalidate", from: c, to: o, addr: a });
      }
    }
    st.caches[c][a] = { state: "M", value: st.memory[a] ?? 0 };
    return "rdx";
  };

  for (const op of ops) {
    const bus: BusMsg[] = [];
    const c = op.core;
    let hit = true;
    let key = "";
    let drained: Array<{ addr: string; value: number }> = [];
    const fwd = [...st.sb[c]].reverse().find((e) => e.addr === op.addr);
    if (op.op === "load" && fwd) {
      st.regs[c] = fwd.value;
      key = "readForward";
    } else if (op.op === "set") {
      st.sb[c].push({ addr: op.addr, value: op.n ?? 1 });
      key = "bufferStore";
    } else if (op.op === "fence" || op.op === "drain") {
      drained = st.sb[c];
      st.sb[c] = [];
      for (const e of drained) {
        getOwnership(c, e.addr, bus);
        st.caches[c][e.addr] = { state: "M", value: e.value };
      }
      hit = bus.length === 0;
      key = drained.length ? op.op : `${op.op}Empty`;
    } else if (op.op === "load") {
      const l = line(c, op.addr);
      if (l.state === "I") {
        hit = false;
        key = readMiss(c, op.addr, bus) ? "readShared" : "readExclusive";
        if (bus.some((b) => b.kind === "Flush")) key = "readFlush";
      } else key = "readHit";
      st.regs[c] = line(c, op.addr).value;
    } else if (op.op === "add") {
      st.regs[c] += op.n ?? 1;
      key = "addReg";
    } else {
      // store or atomic
      if (op.op === "atomic") {
        const r = getOwnership(c, op.addr, bus);
        hit = r === "hitM" || r === "hitE";
        const l = line(c, op.addr);
        st.caches[c][op.addr] = { state: "M", value: l.value + (op.n ?? 1) };
        st.regs[c] = l.value + (op.n ?? 1);
        key = "atomic";
      } else {
        const r = getOwnership(c, op.addr, bus);
        hit = r === "hitM" || r === "hitE";
        st.caches[c][op.addr] = { state: "M", value: st.regs[c] };
        key =
          r === "hitM"
            ? "writeHitM"
            : r === "hitE"
              ? "writeHitE"
              : r === "upgrade"
                ? "writeUpgrade"
                : "writeMiss";
      }
    }
    out.push({ op, hit, bus, key, drained, state: copy(st) });
  }
  return out;
}

/** The value a program would see: the Modified copy if one exists, otherwise memory. */
export const coherentValue = (s: CoherenceState, a: string) =>
  s.caches.find((c) => c[a]?.state === "M")?.[a].value ?? s.memory[a] ?? 0;

export interface CoherenceScenario {
  id: string;
  cores: number;
  ops: COp[];
  memory: Record<string, number>;
}

export const COHERENCE_SCENARIOS: CoherenceScenario[] = [
  {
    id: "mesi",
    cores: 3,
    memory: { x: 10 },
    ops: [
      { core: 0, op: "load", addr: "x" },
      { core: 1, op: "load", addr: "x" },
      { core: 1, op: "add", addr: "x", n: 5 },
      { core: 1, op: "store", addr: "x" },
      { core: 0, op: "load", addr: "x" },
      { core: 2, op: "load", addr: "x" },
      { core: 2, op: "add", addr: "x", n: 1 },
      { core: 2, op: "store", addr: "x" },
      { core: 2, op: "store", addr: "x" },
    ],
  },
  {
    id: "race",
    cores: 2,
    memory: { counter: 0 },
    // Both cores run counter++ as load, add, store at the same time.
    ops: [
      { core: 0, op: "load", addr: "counter" },
      { core: 1, op: "load", addr: "counter" },
      { core: 0, op: "add", addr: "counter" },
      { core: 1, op: "add", addr: "counter" },
      { core: 0, op: "store", addr: "counter" },
      { core: 1, op: "store", addr: "counter" },
    ],
  },
  {
    id: "atomic",
    cores: 2,
    memory: { counter: 0 },
    // The same increment with LOCK XADD: read-for-ownership and write as one bus operation.
    ops: [
      { core: 0, op: "atomic", addr: "counter" },
      { core: 1, op: "atomic", addr: "counter" },
    ],
  },
  {
    id: "reorder",
    cores: 2,
    memory: { x: 0, y: 0 },
    // Store-buffering litmus test. Core 0: x = 1; r = y.   Core 1: y = 1; r = x.
    ops: [
      { core: 0, op: "set", addr: "x", n: 1 },
      { core: 1, op: "set", addr: "y", n: 1 },
      { core: 0, op: "load", addr: "y" },
      { core: 1, op: "load", addr: "x" },
      { core: 0, op: "drain", addr: "x" },
      { core: 1, op: "drain", addr: "y" },
    ],
  },
  {
    id: "fence",
    cores: 2,
    memory: { x: 0, y: 0 },
    // The same program with MFENCE between the store and the load on each core.
    ops: [
      { core: 0, op: "set", addr: "x", n: 1 },
      { core: 1, op: "set", addr: "y", n: 1 },
      { core: 0, op: "fence", addr: "x" },
      { core: 1, op: "fence", addr: "y" },
      { core: 0, op: "load", addr: "y" },
      { core: 1, op: "load", addr: "x" },
    ],
  },
];
