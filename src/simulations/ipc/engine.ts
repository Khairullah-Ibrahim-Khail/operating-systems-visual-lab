/**
 * Inter-process communication between two processes, A and B, through a kernel object.
 *   pipe / fifo / socket — byte streams kept in a kernel buffer (no message boundaries); a reader
 *                          blocks while the buffer is empty, a writer while it is full; read
 *                          returns 0 (end of file) once every write end is closed. A socket is
 *                          full duplex: one stream in each direction.
 *   mq                   — messages kept whole, in order, up to a fixed number; send blocks when
 *                          the queue is full, receive when it is empty.
 *   shm                  — one memory region mapped into both address spaces: a write is visible
 *                          to the other process at once, with no copy through the kernel.
 *   signal               — the kernel marks a signal pending in the target; at delivery the target's
 *                          handler runs (or the default action, e.g. terminate). SIGKILL cannot be
 *                          caught or ignored.
 * Buffer sizes are tiny on purpose (real pipes hold 64 KiB) so that blocking is visible.
 */

export type Mechanism = 'pipe' | 'fifo' | 'socket' | 'mq' | 'shm' | 'signal';
export type Side = 'A' | 'B';

export type IpcOp =
  | { op: 'write'; by: Side; data: string }
  | { op: 'read'; by: Side; n: number }
  | { op: 'close'; by: Side }
  | { op: 'send'; by: Side; msg: string }
  | { op: 'receive'; by: Side }
  | { op: 'store'; by: Side; cell: number; value: string }
  | { op: 'load'; by: Side; cell: number }
  | { op: 'handler'; by: Side; signal: string; action: 'catch' | 'ignore' | 'default' }
  | { op: 'kill'; by: Side; signal: string }
  | { op: 'run'; by: Side };

export interface IpcProc {
  name: string;
  pid: number;
  state: 'running' | 'ready' | 'blocked' | 'terminated';
  blockedOn?: 'empty' | 'full';
  /** What the process holds in its own memory after reads (its local buffer). */
  local: string;
  /** Signal dispositions set with sigaction()/signal(). */
  handlers: Record<string, 'catch' | 'ignore' | 'default'>;
  pending: string[];
  /** Write end of the channel still open. */
  writeOpen: boolean;
}

export interface IpcState {
  A: IpcProc;
  B: IpcProc;
  /** Byte stream A→B (pipe, fifo, socket) — or the only stream. */
  stream: string;
  /** Socket only: stream B→A. */
  back: string;
  messages: string[];
  shm: string[];
  capacity: number;
}

export type IpcStepKind = 'write' | 'writePartial' | 'blockFull' | 'read' | 'blockEmpty' | 'eof' | 'close' | 'wakeReader' | 'wakeWriter' | 'send' | 'receive' | 'store' | 'load' | 'handler' | 'kill' | 'deliver' | 'ignored' | 'terminated' | 'run';

export interface IpcStep {
  kind: IpcStepKind;
  by: Side;
  data: Record<string, string | number>;
  /** Index of the script operation. */
  op: number;
  state: IpcState;
}

const other = (s: Side): Side => (s === 'A' ? 'B' : 'A');
const UNCATCHABLE = new Set(['SIGKILL', 'SIGSTOP', 'TerminateProcess']);
const DEFAULT_TERMINATES = new Set(['SIGTERM', 'SIGINT', 'SIGKILL', 'SIGUSR1', 'SIGHUP', 'TerminateProcess']);

export function runIpc(mech: Mechanism, names: [string, string], script: IpcOp[], capacity = 8): IpcStep[] {
  const mk = (name: string, pid: number): IpcProc => ({ name, pid, state: 'ready', local: '', handlers: {}, pending: [], writeOpen: true });
  const st: IpcState = { A: mk(names[0], 2001), B: mk(names[1], 2002), stream: '', back: '', messages: [], shm: Array.from({ length: 4 }, () => '·'), capacity };
  const steps: IpcStep[] = [];
  let op = 0;
  const push = (kind: IpcStepKind, by: Side, data: IpcStep['data'] = {}) => steps.push({ kind, by, data, op, state: JSON.parse(JSON.stringify(st)) });
  /** Stream that `by` writes into (socket: each side has its own direction). */
  const outOf = (by: Side) => (mech === 'socket' && by === 'B' ? 'back' : 'stream');
  const inOf = (by: Side) => (mech === 'socket' && by === 'A' ? 'back' : 'stream');
  const pendingWrite: Partial<Record<Side, string>> = {};
  const pendingRead: Partial<Record<Side, number>> = {};

  const setRun = (s: Side) => {
    if (st[s].state === 'terminated') return;
    const o = other(s);
    if (st[o].state === 'running') st[o].state = 'ready';
    st[s].state = 'running';
  };

  /** Moves as much pending data as possible; wakes blocked partners. */
  const progress = () => {
    for (const s of ['A', 'B'] as Side[]) {
      const w = pendingWrite[s];
      if (w !== undefined && st[s].state === 'blocked') {
        const key = outOf(s);
        const room = capacity - st[key].length;
        if (room > 0) {
          st[key] += w.slice(0, room);
          const rest = w.slice(room);
          if (rest) pendingWrite[s] = rest;
          else {
            delete pendingWrite[s];
            st[s].state = 'ready';
            st[s].blockedOn = undefined;
          }
          push('wakeWriter', s, { wrote: w.slice(0, room), left: rest.length });
        }
      }
      const r = pendingRead[s];
      if (r !== undefined && st[s].state === 'blocked') {
        const key = inOf(s);
        if (st[key].length > 0) {
          const got = st[key].slice(0, r);
          st[key] = st[key].slice(got.length);
          st[s].local += got;
          delete pendingRead[s];
          st[s].state = 'ready';
          st[s].blockedOn = undefined;
          push('wakeReader', s, { got });
        } else if (!st[other(s)].writeOpen) {
          delete pendingRead[s];
          st[s].state = 'ready';
          st[s].blockedOn = undefined;
          push('eof', s, {});
        }
      }
    }
  };

  for (const [i, o] of script.entries()) {
    op = i;
    const me = st[o.by];
    if (me.state === 'terminated') continue;
    if (me.state === 'blocked' && o.op !== 'run') continue;
    switch (o.op) {
      case 'run':
        setRun(o.by);
        push('run', o.by);
        break;
      case 'write': {
        setRun(o.by);
        const key = outOf(o.by);
        const room = capacity - st[key].length;
        const now = o.data.slice(0, room);
        st[key] += now;
        if (now.length === o.data.length) push('write', o.by, { data: o.data, n: o.data.length });
        else {
          pendingWrite[o.by] = o.data.slice(now.length);
          me.state = 'blocked';
          me.blockedOn = 'full';
          push(now.length ? 'writePartial' : 'blockFull', o.by, { data: o.data, n: now.length, left: o.data.length - now.length });
        }
        progress();
        break;
      }
      case 'read': {
        setRun(o.by);
        const key = inOf(o.by);
        if (st[key].length > 0) {
          const got = st[key].slice(0, o.n);
          st[key] = st[key].slice(got.length);
          me.local += got;
          push('read', o.by, { got, n: o.n });
        } else if (!st[other(o.by)].writeOpen) push('eof', o.by, {});
        else {
          pendingRead[o.by] = o.n;
          me.state = 'blocked';
          me.blockedOn = 'empty';
          push('blockEmpty', o.by, { n: o.n });
        }
        progress();
        break;
      }
      case 'close':
        setRun(o.by);
        me.writeOpen = false;
        push('close', o.by);
        progress();
        break;
      case 'send': {
        setRun(o.by);
        if (st.messages.length < capacity) {
          st.messages.push(o.msg);
          push('send', o.by, { msg: o.msg, count: st.messages.length });
          const r = other(o.by);
          if (st[r].state === 'blocked' && st[r].blockedOn === 'empty') {
            const m = st.messages.shift()!;
            st[r].local = m;
            st[r].state = 'ready';
            st[r].blockedOn = undefined;
            push('wakeReader', r, { got: m });
          }
        } else {
          me.state = 'blocked';
          me.blockedOn = 'full';
          push('blockFull', o.by, { msg: o.msg });
        }
        break;
      }
      case 'receive': {
        setRun(o.by);
        if (st.messages.length) {
          const m = st.messages.shift()!;
          me.local = m;
          push('receive', o.by, { msg: m, count: st.messages.length });
        } else {
          me.state = 'blocked';
          me.blockedOn = 'empty';
          push('blockEmpty', o.by, {});
        }
        break;
      }
      case 'store':
        setRun(o.by);
        st.shm[o.cell] = o.value;
        push('store', o.by, { cell: o.cell, value: o.value });
        break;
      case 'load':
        setRun(o.by);
        me.local = st.shm[o.cell];
        push('load', o.by, { cell: o.cell, value: st.shm[o.cell] });
        break;
      case 'handler':
        setRun(o.by);
        if (UNCATCHABLE.has(o.signal)) {
          push('handler', o.by, { signal: o.signal, action: o.action, refused: 1 });
          break;
        }
        me.handlers[o.signal] = o.action;
        push('handler', o.by, { signal: o.signal, action: o.action });
        break;
      case 'kill': {
        setRun(o.by);
        const target = st[other(o.by)];
        target.pending.push(o.signal);
        push('kill', o.by, { signal: o.signal, target: target.pid });
        // Delivery: when the target next returns to user mode.
        target.pending = target.pending.filter((x) => x !== o.signal);
        const disp = UNCATCHABLE.has(o.signal) ? 'default' : (target.handlers[o.signal] ?? 'default');
        if (disp === 'ignore') push('ignored', other(o.by), { signal: o.signal });
        else if (disp === 'catch') {
          target.local = `handled ${o.signal}`;
          push('deliver', other(o.by), { signal: o.signal });
        } else if (DEFAULT_TERMINATES.has(o.signal)) {
          target.state = 'terminated';
          push('terminated', other(o.by), { signal: o.signal, uncatchable: UNCATCHABLE.has(o.signal) ? 1 : 0 });
        } else push('ignored', other(o.by), { signal: o.signal, byDefault: 1 });
        break;
      }
    }
  }
  return steps;
}
