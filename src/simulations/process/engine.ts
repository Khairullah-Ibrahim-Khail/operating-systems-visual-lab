/**
 * Process life-cycle engine. A scenario is a short script of system calls; the engine applies
 * the operating system's rules and records one step per event with a full snapshot:
 *   POSIX / Linux — fork() copies the caller, exec() replaces its program, exit() leaves a zombie
 *                   until the parent's wait() reaps it, orphans are adopted by PID 1 (init).
 *   Windows       — CreateProcess() starts a new process with a new program (no fork); a finished
 *                   process object stays until its last handle is closed; no re-parenting.
 * One CPU: the process that makes a call is dispatched first (Ready → Running).
 */

export type ProcModel = 'theory' | 'linux' | 'windows';

export type PState = 'new' | 'ready' | 'running' | 'waiting' | 'ready-suspended' | 'waiting-suspended' | 'zombie' | 'terminated';

export interface Proc {
  pid: number;
  ppid: number;
  /** Program the process runs (changes on exec). */
  image: string;
  state: PState;
  /** What a waiting process waits for. */
  waitsFor?: 'child' | 'io' | 'handle';
  exitCode?: number;
  /** Address space: copied by fork, replaced by exec. */
  memory: { text: string; data: string; heap: string; stack: string };
  /** Windows: handles this process holds to other processes. */
  handles: number[];
  /** Order of creation (for layout). */
  born: number;
}

export type Op =
  | { op: 'admit'; pid: number }
  | { op: 'run'; pid: number }
  | { op: 'fork'; by: number }
  | { op: 'exec'; by: number; image: string }
  | { op: 'createProcess'; by: number; image: string }
  | { op: 'wait'; by: number }
  | { op: 'waitHandle'; by: number; target: number }
  | { op: 'closeHandle'; by: number; target: number }
  | { op: 'exit'; by: number; code: number }
  | { op: 'io'; by: number }
  | { op: 'ioDone'; pid: number }
  | { op: 'timeout'; pid: number }
  | { op: 'swapOut'; pid: number }
  | { op: 'swapIn'; pid: number }
  | { op: 'sleep'; by: number };

export type StepKind =
  | 'admit'
  | 'dispatch'
  | 'fork'
  | 'exec'
  | 'create'
  | 'wait'
  | 'waitReap'
  | 'block'
  | 'wake'
  | 'timeout'
  | 'exit'
  | 'zombie'
  | 'reap'
  | 'reparent'
  | 'closeHandle'
  | 'freed'
  | 'swapOut'
  | 'swapIn'
  | 'sleep';

export interface PStep {
  kind: StepKind;
  /** Process the step is about. */
  pid: number;
  data: Record<string, string | number>;
  /** State transition shown in the state diagram, if any. */
  transition?: [PState, PState];
  procs: Proc[];
  running: number | null;
  /** Index of the script operation that produced this step. */
  op: number;
}

export interface ProcRun {
  steps: PStep[];
}

const INIT = 1;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Runs a scenario. `initial` lists the processes that exist at the start. */
export function runScenario(model: ProcModel, initial: Proc[], script: Op[]): ProcRun {
  const procs = new Map<number, Proc>(initial.map((p) => [p.pid, clone(p)]));
  // Windows process ids are multiples of 4; POSIX ids count up by one.
  const pidStep = model === 'windows' ? 4 : 1;
  const maxPid = Math.max(...initial.map((p) => p.pid));
  let nextPid = model === 'windows' ? maxPid + 4 - (maxPid % 4) : maxPid + 1;
  let born = initial.length;
  let running: number | null = initial.find((p) => p.state === 'running')?.pid ?? null;
  const steps: PStep[] = [];
  let opIndex = 0;
  const push = (kind: StepKind, pid: number, data: PStep['data'] = {}, transition?: [PState, PState]) =>
    steps.push({ kind, pid, data, transition, procs: [...procs.values()].map(clone).sort((a, b) => a.born - b.born), running, op: opIndex });
  const P = (pid: number) => procs.get(pid)!;
  const setState = (p: Proc, s: PState) => {
    const from = p.state;
    p.state = s;
    if (s === 'running') running = p.pid;
    else if (running === p.pid) running = null;
    return [from, s] as [PState, PState];
  };

  /** The caller of a system call must be on the CPU: preempt whoever runs, dispatch the caller. */
  const onCpu = (pid: number) => {
    const p = P(pid);
    if (p.state === 'running') return;
    if (running !== null && running !== pid) {
      const cur = P(running);
      push('timeout', cur.pid, { reason: 'switch' }, setState(cur, 'ready'));
    }
    push('dispatch', pid, {}, setState(p, 'running'));
  };

  /** A child became a zombie (or exited): reap it if the parent is waiting for it. */
  const tryReap = (child: Proc) => {
    const parent = procs.get(child.ppid);
    if (!parent) return;
    if (parent.pid === INIT) {
      // init (PID 1) waits for its children all the time and reaps adopted zombies at once.
      procs.delete(child.pid);
      push('reap', child.pid, { parent: INIT, code: child.exitCode ?? 0 });
      return;
    }
    if (parent.state === 'waiting' && parent.waitsFor === 'child') {
      procs.delete(child.pid);
      parent.waitsFor = undefined;
      push('waitReap', parent.pid, { child: child.pid, code: child.exitCode ?? 0 }, setState(parent, 'ready'));
    }
  };

  for (const [i, o] of script.entries()) {
    opIndex = i;
    switch (o.op) {
      case 'admit': {
        const p = P(o.pid);
        push('admit', p.pid, {}, setState(p, 'ready'));
        break;
      }
      case 'run': {
        onCpu(o.pid);
        break;
      }
      case 'fork': {
        onCpu(o.by);
        const parent = P(o.by);
        const child: Proc = { ...clone(parent), pid: (nextPid += pidStep) - pidStep, ppid: parent.pid, state: 'ready', waitsFor: undefined, exitCode: undefined, handles: [], born: born++ };
        procs.set(child.pid, child);
        push('fork', child.pid, { parent: parent.pid, child: child.pid, image: parent.image }, ['new', 'ready']);
        break;
      }
      case 'exec': {
        onCpu(o.by);
        const p = P(o.by);
        const old = p.image;
        p.image = o.image;
        p.memory = { text: `${o.image} code`, data: `${o.image} data`, heap: 'empty', stack: `main(argv)` };
        push('exec', p.pid, { from: old, image: o.image });
        break;
      }
      case 'createProcess': {
        onCpu(o.by);
        const parent = P(o.by);
        const child: Proc = {
          pid: (nextPid += pidStep) - pidStep,
          ppid: parent.pid,
          image: o.image,
          state: 'ready',
          memory: { text: `${o.image} code`, data: `${o.image} data`, heap: 'empty', stack: 'main()' },
          handles: [],
          born: born++,
        };
        procs.set(child.pid, child);
        parent.handles.push(child.pid);
        push('create', child.pid, { parent: parent.pid, child: child.pid, image: o.image }, ['new', 'ready']);
        break;
      }
      case 'wait': {
        onCpu(o.by);
        const parent = P(o.by);
        const zombie = [...procs.values()].find((c) => c.ppid === parent.pid && c.state === 'zombie');
        if (zombie) {
          procs.delete(zombie.pid);
          push('reap', zombie.pid, { parent: parent.pid, code: zombie.exitCode ?? 0 });
        } else {
          parent.waitsFor = 'child';
          push('wait', parent.pid, {}, setState(parent, 'waiting'));
        }
        break;
      }
      case 'waitHandle': {
        onCpu(o.by);
        const parent = P(o.by);
        const target = procs.get(o.target);
        if (target && target.state !== 'terminated') {
          parent.waitsFor = 'handle';
          push('wait', parent.pid, { target: o.target, handle: 1 }, setState(parent, 'waiting'));
        } else push('wait', parent.pid, { target: o.target, handle: 1, signaled: 1 });
        break;
      }
      case 'closeHandle': {
        onCpu(o.by);
        const p = P(o.by);
        p.handles = p.handles.filter((h) => h !== o.target);
        push('closeHandle', p.pid, { target: o.target });
        const target = procs.get(o.target);
        const stillHeld = [...procs.values()].some((x) => x.handles.includes(o.target));
        if (target && target.state === 'terminated' && !stillHeld) {
          procs.delete(o.target);
          push('freed', o.target, {});
        }
        break;
      }
      case 'exit': {
        onCpu(o.by);
        const p = P(o.by);
        p.exitCode = o.code;
        p.memory = { text: '—', data: '—', heap: '—', stack: '—' };
        if (model === 'theory') {
          // Five-state model: Running → Exit; the OS then releases the process.
          push('exit', p.pid, { code: o.code }, setState(p, 'terminated'));
          break;
        }
        if (model === 'windows') {
          const tr = setState(p, 'terminated');
          push('exit', p.pid, { code: o.code }, tr);
          // Threads waiting on this process handle are released (the process object is signaled).
          for (const w of procs.values())
            if (w.state === 'waiting' && w.waitsFor === 'handle' && w.handles.includes(p.pid)) {
              w.waitsFor = undefined;
              push('wake', w.pid, { target: p.pid, handle: 1 }, setState(w, 'ready'));
            }
          if (![...procs.values()].some((x) => x.handles.includes(p.pid))) {
            procs.delete(p.pid);
            push('freed', p.pid, {});
          }
          break;
        }
        // POSIX: children of the exiting process are adopted by init.
        const orphans = [...procs.values()].filter((c) => c.ppid === p.pid);
        const tr = setState(p, 'zombie');
        push('exit', p.pid, { code: o.code, orphans: orphans.length }, tr);
        for (const c of orphans) {
          c.ppid = INIT;
          push('reparent', c.pid, { from: p.pid, to: INIT });
          if (c.state === 'zombie') tryReap(c);
        }
        tryReap(p);
        break;
      }
      case 'io': {
        onCpu(o.by);
        const p = P(o.by);
        p.waitsFor = 'io';
        push('block', p.pid, {}, setState(p, 'waiting'));
        break;
      }
      case 'sleep': {
        onCpu(o.by);
        const p = P(o.by);
        p.waitsFor = 'io';
        push('sleep', p.pid, {}, setState(p, 'waiting'));
        break;
      }
      case 'ioDone': {
        const p = P(o.pid);
        p.waitsFor = undefined;
        push('wake', p.pid, {}, setState(p, p.state === 'waiting-suspended' ? 'ready-suspended' : 'ready'));
        break;
      }
      case 'timeout': {
        const p = P(o.pid);
        push('timeout', p.pid, { reason: 'quantum' }, setState(p, 'ready'));
        break;
      }
      case 'swapOut': {
        const p = P(o.pid);
        push('swapOut', p.pid, {}, setState(p, p.state === 'waiting' ? 'waiting-suspended' : 'ready-suspended'));
        break;
      }
      case 'swapIn': {
        const p = P(o.pid);
        push('swapIn', p.pid, {}, setState(p, p.state === 'waiting-suspended' ? 'waiting' : 'ready'));
        break;
      }
    }
  }
  return { steps };
}

/** A fresh process in the given state, running `image`. */
export function proc(pid: number, ppid: number, image: string, state: PState, born: number): Proc {
  return { pid, ppid, image, state, memory: { text: `${image} code`, data: `${image} data`, heap: 'heap', stack: 'stack' }, handles: [], born };
}
