/**
 * Thread interleaving on one CPU. Each thread runs a list of instructions; a schedule says which
 * thread executes the next instruction, so any interleaving can be reproduced exactly. Shared
 * variables, mutexes (blocking, FIFO hand-off), test-and-set spinlocks, semaphores, condition
 * variables and a bounded buffer behave as in Silberschatz ch. 6–7. The engine reports when two
 * threads are in a critical section at once (mutual exclusion violated) and when every unfinished
 * thread is blocked (deadlock).
 */

export type Instr =
  | { k: "load"; r: string; v: string }
  | { k: "add"; r: string; n: number }
  | { k: "store"; v: string; r: string }
  | { k: "set"; v: string; value: number }
  /** Busy-wait: repeat while the condition holds (one check per step). */
  | {
      k: "spinWhile";
      text: string;
      cond: (sh: Record<string, number>) => boolean;
    }
  | { k: "lock"; m: string }
  | { k: "unlock"; m: string }
  /** Test-and-set spinlock: atomically old = m; m = 1; repeat while old was 1. */
  | { k: "tas"; m: string }
  | { k: "release"; m: string }
  | { k: "P"; s: string }
  | { k: "V"; s: string }
  /** Compare-and-swap: if v == r then v = r + 1 (success) else r = v and retry from `retry`. */
  | { k: "cas"; v: string; r: string; retry: number }
  | { k: "enter" }
  | { k: "exit" }
  | { k: "put"; item: string }
  | { k: "get" }
  | { k: "condWait"; c: string; m: string }
  | { k: "condSignal"; c: string }
  /** Reader-writer lock (reader preference): many readers together, or one writer alone. */
  | { k: "rdlock"; rw: string }
  | { k: "wrlock"; rw: string }
  | { k: "rwunlock"; rw: string; w?: boolean }
  | { k: "work"; text: string }
  /** Read shared variable v and jump to `to` if the condition holds (an if statement). */
  | {
      k: "jumpIf";
      v: string;
      text: string;
      cond: (sh: Record<string, number>) => boolean;
      to: number;
      label: string;
    }
  /** Unconditional jump (the end of an if branch). */
  | { k: "goto"; to: number; label: string };

export interface ThreadSpec {
  name: string;
  code: Instr[];
}

export interface ThreadState {
  name: string;
  pc: number;
  regs: Record<string, number>;
  state: "ready" | "running" | "blocked" | "done";
  blockedOn?: string;
  inCS: boolean;
  spins: number;
  /** Item taken from the buffer (consumer). */
  got?: string;
}

export interface SyncState {
  threads: ThreadState[];
  shared: Record<string, number>;
  mutexes: Record<string, { owner: string | null; queue: string[] }>;
  sems: Record<string, { value: number; queue: string[] }>;
  conds: Record<string, string[]>;
  /** Reader-writer locks: current readers, the writer, and the waiting threads in order. */
  rwlocks: Record<
    string,
    {
      readers: string[];
      writer: string | null;
      queue: Array<{ t: string; w: boolean }>;
    }
  >;
  buffer: string[];
  bufferCap: number;
}

export type SyncKind =
  | "exec"
  | "block"
  | "wake"
  | "spin"
  | "acquire"
  | "violation"
  | "deadlock"
  | "done"
  | "retry";

export interface SyncStep {
  kind: SyncKind;
  thread: string;
  /** Instruction index executed (or attempted) by `thread`. */
  pc: number;
  data: Record<string, string | number>;
  state: SyncState;
}

export interface SyncSetup {
  threads: ThreadSpec[];
  shared?: Record<string, number>;
  mutexes?: string[];
  sems?: Record<string, number>;
  conds?: string[];
  rwlocks?: string[];
  bufferCap?: number;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Runs the schedule (thread names, one instruction each), then round robin until all finish or deadlock. */
export function runSync(
  setup: SyncSetup,
  schedule: string[],
  maxSteps = 120,
): SyncStep[] {
  const specs = new Map(setup.threads.map((t) => [t.name, t]));
  const st: SyncState = {
    threads: setup.threads.map((t) => ({
      name: t.name,
      pc: 0,
      regs: {},
      state: "ready",
      inCS: false,
      spins: 0,
    })),
    shared: { ...(setup.shared ?? {}) },
    mutexes: Object.fromEntries(
      (setup.mutexes ?? []).map((m) => [m, { owner: null, queue: [] }]),
    ),
    sems: Object.fromEntries(
      Object.entries(setup.sems ?? {}).map(([k, v]) => [
        k,
        { value: v, queue: [] },
      ]),
    ),
    conds: Object.fromEntries((setup.conds ?? []).map((c) => [c, []])),
    rwlocks: Object.fromEntries(
      (setup.rwlocks ?? []).map((r) => [
        r,
        { readers: [], writer: null, queue: [] },
      ]),
    ),
    buffer: [],
    bufferCap: setup.bufferCap ?? 0,
  };
  const steps: SyncStep[] = [];
  const T = (n: string) => st.threads.find((t) => t.name === n)!;
  const push = (
    kind: SyncKind,
    thread: string,
    pc: number,
    data: SyncStep["data"] = {},
  ) => steps.push({ kind, thread, pc, data, state: copy(st) });
  const unblock = (name: string) => {
    const t = T(name);
    t.state = "ready";
    t.blockedOn = undefined;
  };

  /** Executes one instruction of thread `name`. */
  const stepThread = (name: string) => {
    const t = T(name);
    const code = specs.get(name)!.code;
    if (t.state === "done" || t.state === "blocked") return;
    if (t.pc >= code.length) {
      t.state = "done";
      push("done", name, t.pc);
      return;
    }
    st.threads.forEach((x) => x.state === "running" && (x.state = "ready"));
    t.state = "running";
    const ins = code[t.pc];
    const pc = t.pc;
    switch (ins.k) {
      case "load":
        t.regs[ins.r] = st.shared[ins.v];
        t.pc++;
        push("exec", name, pc, { r: ins.r, v: ins.v, value: t.regs[ins.r] });
        break;
      case "add":
        t.regs[ins.r] += ins.n;
        t.pc++;
        push("exec", name, pc, { r: ins.r, n: ins.n, value: t.regs[ins.r] });
        break;
      case "store":
        st.shared[ins.v] = t.regs[ins.r];
        t.pc++;
        push("exec", name, pc, { v: ins.v, value: st.shared[ins.v] });
        break;
      case "set":
        st.shared[ins.v] = ins.value;
        t.pc++;
        push("exec", name, pc, { v: ins.v, value: ins.value });
        break;
      case "spinWhile":
        if (ins.cond(st.shared)) {
          t.spins++;
          push("spin", name, pc, { cond: ins.text });
        } else {
          t.pc++;
          push("exec", name, pc, { cond: ins.text });
        }
        break;
      case "lock": {
        const m = st.mutexes[ins.m];
        if (m.owner === null) {
          m.owner = name;
          t.pc++;
          push("acquire", name, pc, { m: ins.m });
        } else {
          m.queue.push(name);
          t.state = "blocked";
          t.blockedOn = ins.m;
          push("block", name, pc, { m: ins.m, owner: m.owner });
        }
        break;
      }
      case "unlock": {
        const m = st.mutexes[ins.m];
        t.pc++;
        const next = m.queue.shift();
        m.owner = next ?? null;
        push("exec", name, pc, { m: ins.m, next: next ?? "" });
        if (next) {
          // Hand-off: the waiter now owns the mutex and continues after its lock().
          unblock(next);
          T(next).pc++;
          push("wake", next, T(next).pc - 1, { m: ins.m, by: name });
        }
        break;
      }
      case "tas": {
        const old = st.shared[ins.m] ?? 0;
        st.shared[ins.m] = 1;
        if (old === 1) {
          t.spins++;
          push("spin", name, pc, { m: ins.m, tas: 1 });
        } else {
          t.pc++;
          push("acquire", name, pc, { m: ins.m, tas: 1 });
        }
        break;
      }
      case "release":
        st.shared[ins.m] = 0;
        t.pc++;
        push("exec", name, pc, { m: ins.m });
        break;
      case "P": {
        const s = st.sems[ins.s];
        s.value--;
        if (s.value < 0) {
          s.queue.push(name);
          t.state = "blocked";
          t.blockedOn = ins.s;
          push("block", name, pc, { s: ins.s, value: s.value });
        } else {
          t.pc++;
          push("exec", name, pc, { s: ins.s, value: s.value });
        }
        break;
      }
      case "V": {
        const s = st.sems[ins.s];
        s.value++;
        t.pc++;
        push("exec", name, pc, { s: ins.s, value: s.value });
        if (s.value <= 0) {
          const next = s.queue.shift();
          if (next) {
            unblock(next);
            T(next).pc++;
            push("wake", next, T(next).pc - 1, { s: ins.s, by: name });
          }
        }
        break;
      }
      case "cas": {
        const cur = st.shared[ins.v];
        if (cur === t.regs[ins.r]) {
          st.shared[ins.v] = cur + 1;
          t.pc++;
          push("exec", name, pc, {
            v: ins.v,
            expected: cur,
            value: cur + 1,
            ok: 1,
          });
        } else {
          const expected = t.regs[ins.r];
          t.regs[ins.r] = cur;
          t.pc = ins.retry;
          push("retry", name, pc, { v: ins.v, expected, saw: cur });
        }
        break;
      }
      case "enter": {
        t.inCS = true;
        t.pc++;
        const inside = st.threads.filter((x) => x.inCS).map((x) => x.name);
        push(inside.length > 1 ? "violation" : "exec", name, pc, {
          inside: inside.join(", "),
        });
        break;
      }
      case "exit":
        t.inCS = false;
        t.pc++;
        push("exec", name, pc, {});
        break;
      case "put":
        st.buffer.push(ins.item);
        t.pc++;
        push("exec", name, pc, { item: ins.item, count: st.buffer.length });
        break;
      case "get": {
        t.got = st.buffer.shift();
        t.pc++;
        push("exec", name, pc, { item: t.got ?? "", count: st.buffer.length });
        break;
      }
      case "condWait": {
        // Atomically release the mutex and sleep on the condition.
        const m = st.mutexes[ins.m];
        st.conds[ins.c].push(name);
        t.state = "blocked";
        t.blockedOn = ins.c;
        const next = m.queue.shift();
        m.owner = next ?? null;
        push("block", name, pc, { c: ins.c, m: ins.m, cond: 1 });
        if (next) {
          unblock(next);
          T(next).pc++;
          push("wake", next, T(next).pc - 1, { m: ins.m, by: name });
        }
        break;
      }
      case "condSignal": {
        t.pc++;
        const w = st.conds[ins.c].shift();
        push("exec", name, pc, { c: ins.c, woke: w ?? "" });
        if (w) {
          // The woken thread must re-acquire the mutex before returning from wait().
          const mName = (specs.get(w)!.code[T(w).pc] as { m: string }).m;
          const m = st.mutexes[mName];
          if (m.owner === null) {
            m.owner = w;
            unblock(w);
            T(w).pc++;
            push("wake", w, T(w).pc - 1, { c: ins.c, m: mName, by: name });
          } else {
            m.queue.push(w);
            T(w).blockedOn = mName;
            // When the mutex is handed over, the thread continues after its condWait.
          }
        }
        break;
      }
      case "rdlock":
      case "wrlock": {
        const l = st.rwlocks[ins.rw];
        const w = ins.k === "wrlock";
        // Reader preference: a reader enters whenever no writer holds the lock, even if writers wait.
        const free = w
          ? l.writer === null && l.readers.length === 0
          : l.writer === null;
        if (free) {
          if (w) l.writer = name;
          else l.readers.push(name);
          t.pc++;
          push("acquire", name, pc, {
            rw: ins.rw,
            mode: w ? "write" : "read",
            readers: l.readers.length,
          });
        } else {
          l.queue.push({ t: name, w });
          t.state = "blocked";
          t.blockedOn = ins.rw;
          push("block", name, pc, {
            rw: ins.rw,
            mode: w ? "write" : "read",
            holder: l.writer ?? l.readers.join(", "),
          });
        }
        break;
      }
      case "rwunlock": {
        const l = st.rwlocks[ins.rw];
        t.pc++;
        if (l.writer === name) l.writer = null;
        else l.readers = l.readers.filter((r) => r !== name);
        push("exec", name, pc, { rw: ins.rw, readers: l.readers.length });
        if (l.writer === null && l.readers.length === 0 && l.queue.length) {
          // The lock is free: hand it to the first waiting writer, or to every waiting reader.
          const woken = l.queue[0].w
            ? [l.queue.shift()!]
            : l.queue.filter((q) => !q.w);
          l.queue = l.queue.filter((q) => !woken.includes(q));
          for (const q of woken) {
            if (q.w) l.writer = q.t;
            else l.readers.push(q.t);
            unblock(q.t);
            T(q.t).pc++;
            push("wake", q.t, T(q.t).pc - 1, {
              rw: ins.rw,
              by: name,
              mode: q.w ? "write" : "read",
            });
          }
        }
        break;
      }
      case "work":
        t.pc++;
        push("exec", name, pc, { text: ins.text });
        break;
      case "jumpIf": {
        const yes = ins.cond(st.shared);
        t.pc = yes ? ins.to : pc + 1;
        push("exec", name, pc, {
          v: ins.v,
          value: st.shared[ins.v],
          cond: ins.text,
          result: yes ? "true" : "false",
        });
        break;
      }
      case "goto":
        t.pc = ins.to;
        push("exec", name, pc, { label: ins.label });
        break;
    }
    if (t.state !== "blocked" && t.pc >= code.length) {
      t.state = "done";
      t.inCS = false;
      push("done", name, t.pc);
    }
  };

  const alive = () => st.threads.filter((t) => t.state !== "done");
  for (const name of schedule) {
    if (steps.length >= maxSteps) break;
    stepThread(name);
  }
  // Round robin until everyone finishes, or until all unfinished threads are blocked.
  let rr = 0;
  while (steps.length < maxSteps && alive().length) {
    const runnable = alive().filter((t) => t.state !== "blocked");
    if (!runnable.length) {
      push("deadlock", alive()[0].name, alive()[0].pc, {
        blocked: alive()
          .map((t) => `${t.name}→${t.blockedOn}`)
          .join(", "),
      });
      break;
    }
    stepThread(runnable[rr++ % runnable.length].name);
  }
  return steps;
}
