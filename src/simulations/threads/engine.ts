/**
 * Threads of one process on a multicore machine.
 *
 * A process owns one address space (code, data, heap) and its open files; every thread has its
 * own registers, program counter, stack and control block (TCB). User threads are mapped onto
 * kernel threads by the threading model, and only kernel threads are scheduled onto cores:
 *   one-to-one   — each user thread has its own kernel thread (Linux NPTL, Windows).
 *   many-to-one  — all user threads share one kernel thread; a user-level library picks which one
 *                  runs. Only one core can be used, and a blocking system call blocks them all.
 *   many-to-many — user threads are multiplexed over k kernel threads (Solaris before 9, Go's
 *                  runtime is similar in spirit). A blocked user thread keeps its kernel thread.
 * The kernel scheduler gives runnable kernel threads round-robin turns of `quantum` ticks on the
 * free cores. A thread pool is a fixed set of worker threads that take tasks from a queue.
 */

export type Model = 'one-to-one' | 'many-to-one' | 'many-to-many';
export type Action = { k: 'cpu'; n: number } | { k: 'io'; n: number } | { k: 'join'; t: string } | { k: 'task' } | { k: 'exit' };

export interface ThreadSpec {
  id: string;
  /** Tick at which the thread is created (pthread_create / CreateThread). */
  start: number;
  code: Action[];
}

export interface ThreadsSetup {
  model: Model;
  cores: number;
  /** Kernel threads for many-to-many. */
  kernelThreads?: number;
  quantum: number;
  threads: ThreadSpec[];
  /** Thread pool: tasks waiting in the queue, each needing `taskTicks` of CPU. */
  tasks?: number;
  taskTicks?: number;
}

export type UState = 'new' | 'ready' | 'running' | 'blocked' | 'done';

export interface UThread {
  id: string;
  state: UState;
  pc: number;
  /** Remaining ticks of the current CPU or I/O action. */
  left: number;
  kt: number;
  cpuTicks: number;
  /** Task the worker is executing, if any. */
  task: number | null;
  /** Per-thread copy of a thread-local variable (e.g. errno). */
  tls: number;
}

export interface KThread {
  id: number;
  state: 'ready' | 'running' | 'blocked' | 'idle';
  /** User thread currently attached. */
  ut: string | null;
  core: number | null;
  slice: number;
}

export interface ThreadsState {
  t: number;
  users: UThread[];
  kernels: KThread[];
  cores: Array<{ kt: number | null; ut: string | null }>;
  taskQueue: number[];
  tasksDone: number[];
  sharedCounter: number;
}

export type TEventKind = 'create' | 'run' | 'preempt' | 'block' | 'wake' | 'exit' | 'join' | 'joined' | 'task' | 'taskDone' | 'idle' | 'switchUser';

export interface TEvent {
  kind: TEventKind;
  ut?: string;
  kt?: number;
  core?: number;
  task?: number;
  other?: string;
}

export interface ThreadsStep {
  t: number;
  events: TEvent[];
  /** Which user thread executed on each core during this tick. */
  ran: Array<string | null>;
  state: ThreadsState;
}

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function runThreads(setup: ThreadsSetup, maxTicks = 80): ThreadsStep[] {
  const { model, cores, quantum } = setup;
  const nK = model === 'one-to-one' ? setup.threads.length : model === 'many-to-one' ? 1 : Math.max(1, setup.kernelThreads ?? 2);
  const users: UThread[] = setup.threads.map((th, i) => ({ id: th.id, state: 'new', pc: 0, left: 0, kt: model === 'one-to-one' ? i : model === 'many-to-one' ? 0 : -1, cpuTicks: 0, task: null, tls: 0 }));
  const kernels: KThread[] = Array.from({ length: nK }, (_, i) => ({ id: i, state: 'idle', ut: null, core: null, slice: 0 }));
  const st: ThreadsState = { t: 0, users, kernels, cores: Array.from({ length: cores }, () => ({ kt: null, ut: null })), taskQueue: Array.from({ length: setup.tasks ?? 0 }, (_, i) => i + 1), tasksDone: [], sharedCounter: 0 };
  const spec = (u: UThread) => setup.threads.find((x) => x.id === u.id)!;
  const action = (u: UThread) => spec(u).code[u.pc];
  const out: ThreadsStep[] = [];
  const kq: number[] = []; // ready queue of kernel threads
  const enqueueK = (k: KThread) => {
    if (!kq.includes(k.id)) kq.push(k.id);
    k.state = 'ready';
  };
  const U = (id: string) => users.find((u) => u.id === id)!;

  /** Starts the user thread's next action; returns false when it blocks or finishes. */
  const begin = (u: UThread, ev: TEvent[]): 'cpu' | 'io' | 'wait' | 'done' => {
    for (;;) {
      const a = action(u);
      if (!a || a.k === 'exit') {
        u.state = 'done';
        ev.push({ kind: 'exit', ut: u.id });
        return 'done';
      }
      if (a.k === 'cpu') {
        if (u.left <= 0) u.left = a.n;
        return 'cpu';
      }
      if (a.k === 'io') {
        if (u.left <= 0) u.left = a.n;
        u.state = 'blocked';
        ev.push({ kind: 'block', ut: u.id });
        return 'io';
      }
      if (a.k === 'join') {
        if (U(a.t).state === 'done') {
          ev.push({ kind: 'joined', ut: u.id, other: a.t });
          u.pc++;
          continue;
        }
        u.state = 'blocked';
        ev.push({ kind: 'join', ut: u.id, other: a.t });
        return 'wait';
      }
      if (a.k === 'task') {
        if (u.task === null) {
          const next = st.taskQueue.shift();
          if (next === undefined) {
            u.pc++;
            continue;
          }
          u.task = next;
          u.left = setup.taskTicks ?? 2;
          ev.push({ kind: 'task', ut: u.id, task: next });
        }
        return 'cpu';
      }
    }
  };

  /** Which user thread a kernel thread should run (user-level scheduling for M:1 and M:N). */
  const pickUser = (k: KThread): UThread | null => {
    if (model === 'one-to-one') {
      const u = users[k.id];
      return u.state === 'ready' || u.state === 'running' ? u : null;
    }
    const mine = k.ut ? U(k.ut) : null;
    if (mine && (mine.state === 'running' || mine.state === 'ready')) return mine;
    if (mine && mine.state === 'blocked' && model === 'many-to-many') return null; // the blocked thread keeps its kernel thread
    if (mine && mine.state === 'blocked' && model === 'many-to-one') return null; // the only kernel thread is blocked in the kernel
    // Library scheduler: first ready user thread not attached elsewhere.
    const free = users.find((u) => u.state === 'ready' && (u.kt === -1 || u.kt === k.id) && !kernels.some((o) => o !== k && o.ut === u.id));
    return free ?? null;
  };

  for (let t = 0; t < maxTicks; t++) {
    st.t = t;
    const ev: TEvent[] = [];
    // Creation.
    for (const u of users)
      if (u.state === 'new' && spec(u).start <= t) {
        u.state = 'ready';
        ev.push({ kind: 'create', ut: u.id, kt: u.kt });
        if (model === 'one-to-one') enqueueK(kernels[u.kt]);
      }
    // Wake threads whose I/O finished (the device interrupt) and joins that completed.
    for (const u of users) {
      if (u.state === 'blocked' && action(u)?.k === 'io' && u.left <= 0) {
        u.pc++;
        u.state = 'ready';
        ev.push({ kind: 'wake', ut: u.id });
      }
      const a = action(u);
      if (u.state === 'blocked' && a?.k === 'join' && U(a.t).state === 'done') {
        u.pc++;
        u.state = 'ready';
        ev.push({ kind: 'joined', ut: u.id, other: a.t });
      }
    }
    // Kernel threads become runnable when one of their user threads can run.
    for (const k of kernels) {
      if (k.state === 'running') continue;
      const u = pickUser(k);
      if (u) {
        if (model !== 'one-to-one' && k.ut !== u.id) {
          if (k.ut) ev.push({ kind: 'switchUser', kt: k.id, ut: u.id, other: k.ut });
          k.ut = u.id;
          if (model === 'many-to-many') u.kt = k.id;
        }
        if (model === 'one-to-one') k.ut = u.id;
        if (k.state !== 'ready') enqueueK(k);
      } else if (k.state === 'ready') {
        kq.splice(kq.indexOf(k.id), 1);
        k.state = k.ut && U(k.ut).state === 'blocked' ? 'blocked' : 'idle';
      } else if (k.ut && U(k.ut).state === 'blocked') k.state = 'blocked';
    }
    // Preempt kernel threads whose slice is over, one for each kernel thread that is waiting.
    let waitingK = kq.length - st.cores.filter((c) => c.kt === null).length;
    st.cores.forEach((c, ci) => {
      if (c.kt === null) return;
      const k = kernels[c.kt];
      if (k.slice >= quantum && waitingK > 0) {
        waitingK--;
        ev.push({ kind: 'preempt', kt: k.id, ut: k.ut ?? undefined, core: ci });
        if (k.ut) U(k.ut).state = 'ready';
        k.core = null;
        k.slice = 0;
        c.kt = null;
        c.ut = null;
        enqueueK(k);
      }
    });
    // Dispatch onto free cores.
    st.cores.forEach((c, ci) => {
      while (c.kt === null && kq.length) {
        const k = kernels[kq.shift()!];
        const u = pickUser(k);
        if (!u) {
          k.state = 'idle';
          continue;
        }
        k.ut = u.id;
        if (model === 'many-to-many') u.kt = k.id;
        k.state = 'running';
        k.core = ci;
        k.slice = 0;
        c.kt = k.id;
        c.ut = u.id;
        u.state = 'running';
        ev.push({ kind: 'run', ut: u.id, kt: k.id, core: ci });
      }
    });
    // Execute one tick on every busy core.
    const ran = st.cores.map((c) => c.ut);
    st.cores.forEach((c, ci) => {
      if (c.kt === null) return;
      const k = kernels[c.kt];
      const u = U(c.ut!);
      const what = begin(u, ev);
      if (what === 'cpu') {
        u.left--;
        u.cpuTicks++;
        k.slice++;
        st.sharedCounter++;
        u.tls++;
        if (u.left <= 0) {
          if (u.task !== null) {
            st.tasksDone.push(u.task);
            ev.push({ kind: 'taskDone', ut: u.id, task: u.task });
            u.task = null;
          } else u.pc++;
          // The next action starts at once: a system call that blocks (I/O, join) or exit
          // takes the thread off the core at the end of this tick.
          const nxt = action(u);
          if (!nxt || nxt.k === 'exit' || nxt.k === 'io' || (nxt.k === 'join' && U(nxt.t).state !== 'done')) begin(u, ev);
        }
      }
      if (u.state === 'blocked' || u.state === 'done') {
        // The kernel thread leaves the core: it blocks with its user thread (or the library has
        // nothing else to run on it).
        k.core = null;
        k.slice = 0;
        c.kt = null;
        c.ut = null;
        if (model === 'one-to-one' || u.state === 'blocked') k.state = u.state === 'done' ? 'idle' : 'blocked';
        else k.state = 'idle';
        if (u.state === 'done' && model !== 'one-to-one') {
          k.ut = null;
          const other = pickUser(k);
          if (other) {
            k.ut = other.id;
            if (model === 'many-to-many') other.kt = k.id;
            enqueueK(k);
          }
        }
        ev.push({ kind: 'idle', core: ci });
      }
    });
    // I/O progresses for blocked threads.
    for (const u of users) if (u.state === 'blocked' && action(u)?.k === 'io') u.left--;
    out.push({ t, events: ev, ran, state: copy(st) });
    if (users.every((u) => u.state === 'done')) break;
  }
  return out;
}

/** Amdahl's law: speedup of a program whose fraction p can run in parallel on n cores. */
export const amdahl = (p: number, n: number) => 1 / (1 - p + p / n);

export interface ThreadsScenario {
  id: string;
  setup: ThreadsSetup;
}

const work = (n: number): Action[] => [{ k: 'cpu', n }, { k: 'exit' }];

export const THREAD_SCENARIOS: ThreadsScenario[] = [
  {
    id: 'one-to-one',
    // Three threads on two cores; T2 waits for the disk, the others keep both cores busy.
    setup: { model: 'one-to-one', cores: 2, quantum: 3, threads: [{ id: 'T1', start: 0, code: work(6) }, { id: 'T2', start: 0, code: [{ k: 'cpu', n: 2 }, { k: 'io', n: 4 }, { k: 'cpu', n: 2 }, { k: 'exit' }] }, { id: 'T3', start: 0, code: work(5) }] },
  },
  {
    id: 'many-to-one',
    // The same threads, but one kernel thread: one core only, and T2's disk read blocks everyone.
    setup: { model: 'many-to-one', cores: 2, quantum: 3, threads: [{ id: 'T1', start: 0, code: [{ k: 'cpu', n: 2 }, { k: 'cpu', n: 4 }, { k: 'exit' }] }, { id: 'T2', start: 0, code: [{ k: 'cpu', n: 2 }, { k: 'io', n: 4 }, { k: 'cpu', n: 2 }, { k: 'exit' }] }, { id: 'T3', start: 0, code: work(5) }] },
  },
  {
    id: 'many-to-many',
    setup: { model: 'many-to-many', cores: 2, kernelThreads: 2, quantum: 3, threads: [{ id: 'T1', start: 0, code: work(4) }, { id: 'T2', start: 0, code: [{ k: 'cpu', n: 2 }, { k: 'io', n: 4 }, { k: 'cpu', n: 1 }, { k: 'exit' }] }, { id: 'T3', start: 0, code: work(3) }, { id: 'T4', start: 0, code: work(3) }] },
  },
  {
    id: 'pool',
    // A pool of 3 workers on 2 cores serves a queue of 7 tasks.
    setup: { model: 'one-to-one', cores: 2, quantum: 4, tasks: 7, taskTicks: 2, threads: ['W1', 'W2', 'W3'].map((id) => ({ id, start: 0, code: [{ k: 'task' as const }, { k: 'exit' as const }] })) },
  },
  {
    id: 'concurrency',
    // Two threads on ONE core: they take turns (concurrency, not parallelism).
    setup: { model: 'one-to-one', cores: 1, quantum: 2, threads: [{ id: 'T1', start: 0, code: work(6) }, { id: 'T2', start: 0, code: work(6) }] },
  },
  {
    id: 'parallelism',
    // The same two threads on TWO cores: they run at the same time.
    setup: { model: 'one-to-one', cores: 2, quantum: 2, threads: [{ id: 'T1', start: 0, code: work(6) }, { id: 'T2', start: 0, code: work(6) }] },
  },
  {
    id: 'join',
    // main creates two workers at tick 1, then joins them (pthread_join / WaitForSingleObject).
    setup: { model: 'one-to-one', cores: 2, quantum: 4, threads: [{ id: 'main', start: 0, code: [{ k: 'cpu', n: 1 }, { k: 'join', t: 'W1' }, { k: 'join', t: 'W2' }, { k: 'cpu', n: 1 }, { k: 'exit' }] }, { id: 'W1', start: 1, code: work(3) }, { id: 'W2', start: 1, code: work(5) }] },
  },
];
