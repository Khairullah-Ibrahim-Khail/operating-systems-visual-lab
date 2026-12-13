/**
 * Blocking, non-blocking and asynchronous I/O (Silberschatz §12.3.4), on one TCP socket.
 *
 * Program P1 must receive `want` bytes from a network socket and also draw its window once every
 * millisecond (like a game or a video player). Packets arrive at known times: the network card writes each
 * one into RAM (DMA), interrupts, and the kernel's network stack puts it on the socket's receive queue.
 *   blocking     — read(fd, buf, n) on a normal socket. If the queue has data it copies what is there (at most n)
 *                  and returns; if not, P1 sleeps on the socket's wait queue until a packet arrives. A stream
 *                  socket returns as soon as some data is there; it does not wait for all n bytes.
 *                  The loop is: read until all bytes are in, then draw.
 *   nonblocking  — the socket has O_NONBLOCK. read() never sleeps: it copies what is there, or fails at once
 *                  with EAGAIN. The loop, once per ms: try read(), then draw one frame.
 *   async        — io_uring: P1 puts a receive request on the submission queue and calls io_uring_enter once;
 *                  the call returns at once. When data arrives, the kernel receives it into P1's buffer and
 *                  puts a completion entry on the completion queue, which P1 reads from shared memory, with no
 *                  system call. A receive completes with what is there (like recv), so P1 submits again for
 *                  the rest. The loop, once per ms: look at the completion queue, then draw one frame.
 * Blocking and non-blocking read() are both synchronous: the bytes are copied during the call.
 * Times are in ms; a system call and a copy take no time here (they take microseconds), a frame takes 1 ms,
 * and a woken process runs at once (the CPU is otherwise running P2). The run ends at `end` ms.
 * One step = one thing a learner should see; every step records the full state.
 */

export type CallMode = "blocking" | "nonblocking" | "async";
export const CALL_MODES: CallMode[] = ["blocking", "nonblocking", "async"];

export interface Packet {
  t: number;
  bytes: number;
}

export type Pattern = "spread" | "ready";
export const PATTERNS: Record<Pattern, Packet[]> = {
  /** Three packets, the last one 8.5 ms after P1 starts. */
  spread: [
    { t: 1.5, bytes: 400 },
    { t: 4.5, bytes: 300 },
    { t: 8.5, bytes: 300 },
  ],
  /** All the data is already waiting in the socket when P1 starts. */
  ready: [{ t: 0, bytes: 1000 }],
};
export const WANT = 1000;
export const END_MS = 12;

export type P1State = "running" | "sleeping" | "done";

export interface CallState {
  t: number;
  /** Bytes on the socket's receive queue (in the kernel), and in P1's buffer. */
  queued: number;
  got: number;
  /** P1 knows it has all the bytes (async: once it has seen the last completion). */
  complete: boolean;
  p1: P1State;
  /** What the CPU runs now. */
  cpu: "p1" | "p2" | "kernel";
  frames: number;
  /** End times of the frames drawn. */
  frameEnds: number[];
  syscalls: number;
  eagain: number;
  /** Async: a receive request in flight (bytes asked), and completion entries not yet read. */
  pending: number | null;
  cqes: number[];
  /** Time line: what P1 did, and when packets came. */
  segs: Array<{ from: number; to: number; kind: "frame" | "sleep" | "idle" }>;
  arrivals: number[];
}

export type CallKind =
  | "start"
  | "read" // a synchronous read() returns data
  | "eagain" // a non-blocking read() fails with EAGAIN
  | "sleep" // a blocking read() finds nothing: P1 sleeps
  | "arrive" // a packet: NIC → RAM (DMA) → IRQ → socket queue
  | "wake" // the sleeping read() is woken, copies and returns
  | "submit" // io_uring: a receive request is submitted
  | "kcopy" // async: the kernel receives into P1's buffer and posts a completion
  | "cqe" // P1 reads a completion entry
  | "cqEmpty" // P1 looks at the completion queue: empty
  | "frame" // P1 draws one frame
  | "done"; // P1 has all the bytes

export interface CallStep {
  kind: CallKind;
  t: number;
  /** Bytes moved or asked in this step. */
  bytes: number;
  data: Record<string, string | number>;
  state: CallState;
}

export interface CallInput {
  mode: CallMode;
  pattern: Pattern;
}

export function runCalls(input: CallInput): CallStep[] {
  const { mode } = input;
  const packets = PATTERNS[input.pattern];
  if (!CALL_MODES.includes(mode) || !packets) throw new Error("invalid input");
  const st: CallState = {
    t: 0,
    queued: 0,
    got: 0,
    complete: false,
    p1: "running",
    cpu: "p1",
    frames: 0,
    frameEnds: [],
    syscalls: 0,
    eagain: 0,
    pending: null,
    cqes: [],
    segs: [],
    arrivals: [],
  };
  const steps: CallStep[] = [];
  const snap = (): CallState => ({ ...st, frameEnds: [...st.frameEnds], cqes: [...st.cqes], segs: st.segs.map((s) => ({ ...s })), arrivals: [...st.arrivals] });
  const push = (kind: CallKind, bytes = 0, data: Record<string, string | number> = {}) => steps.push({ kind, t: st.t, bytes, data, state: snap() });
  let next = 0; // next packet to arrive

  /** Packets that have arrived by time `t` are put on the socket queue (and may complete an async receive). */
  const deliverUpTo = (t: number, inclusive: boolean) => {
    while (next < packets.length && (inclusive ? packets[next].t <= t : packets[next].t < t)) {
      const p = packets[next++];
      const at = st.t;
      st.t = p.t;
      st.queued += p.bytes;
      st.arrivals.push(p.t);
      const prevCpu = st.cpu;
      st.cpu = "kernel";
      push("arrive", p.bytes, { n: next });
      if (mode === "async" && st.pending !== null) asyncComplete();
      st.cpu = prevCpu;
      st.t = Math.max(at, st.t);
    }
  };
  const asyncComplete = () => {
    const n = Math.min(st.queued, st.pending!);
    st.queued -= n;
    st.got += n;
    st.pending = null;
    st.cqes.push(n);
    push("kcopy", n, { n });
  };
  const frame = () => {
    const from = st.t;
    st.cpu = "p1";
    // Packets arriving during the frame are handled by the kernel at their own time.
    deliverUpTo(from + 1, true);
    st.t = from + 1;
    st.frames += 1;
    st.frameEnds.push(st.t);
    st.segs.push({ from, to: st.t, kind: "frame" });
    push("frame", 0, { i: st.frames, from, to: st.t });
  };

  deliverUpTo(0, true);
  push("start", 0, { want: WANT });

  if (mode === "blocking") {
    while (st.got < WANT) {
      st.syscalls += 1;
      if (st.queued > 0) {
        const n = Math.min(st.queued, WANT - st.got);
        st.queued -= n;
        st.got += n;
        push("read", n, { asked: WANT - st.got + n, n });
        continue;
      }
      // Nothing there: sleep until the next packet. The CPU runs P2 meanwhile.
      st.p1 = "sleeping";
      st.cpu = "p2";
      push("sleep", 0, { asked: WANT - st.got });
      const from = st.t;
      if (next >= packets.length) break;
      deliverUpTo(packets[next].t, true);
      st.segs.push({ from, to: st.t, kind: "sleep" });
      st.p1 = "running";
      st.cpu = "p1";
      const n = Math.min(st.queued, WANT - st.got);
      st.queued -= n;
      st.got += n;
      push("wake", n, { asked: WANT - st.got + n, n, slept: st.t - from });
    }
    st.complete = st.got >= WANT;
    push("done", st.got, {});
    while (st.t + 1 <= END_MS) frame();
  } else if (mode === "nonblocking") {
    while (st.t + 1 <= END_MS) {
      if (!st.complete) {
        st.syscalls += 1;
        if (st.queued > 0) {
          const n = Math.min(st.queued, WANT - st.got);
          st.queued -= n;
          st.got += n;
          push("read", n, { asked: WANT - st.got + n, n });
          if (st.got >= WANT) {
            st.complete = true;
            push("done", st.got, {});
          }
        } else {
          st.eagain += 1;
          push("eagain", 0, { asked: WANT - st.got });
        }
      }
      frame();
    }
  } else {
    const submit = () => {
      st.syscalls += 1;
      st.pending = WANT - st.got;
      push("submit", st.pending, { asked: st.pending });
      // io_uring first tries the receive at once: if data is already queued, it completes now.
      if (st.queued > 0) asyncComplete();
    };
    submit();
    while (st.t + 1 <= END_MS) {
      if (!st.complete) {
        if (st.cqes.length) {
          const n = st.cqes.shift()!;
          push("cqe", n, { n });
          if (st.got >= WANT) {
            st.complete = true;
            push("done", st.got, {});
          } else submit();
        } else push("cqEmpty", 0, {});
      }
      frame();
    }
  }
  return steps;
}

/** Totals for the comparison table. */
export function callTotals(input: CallInput) {
  const steps = runCalls(input);
  const s = steps[steps.length - 1].state;
  const done = steps.find((x) => x.kind === "done");
  let gap = 0;
  let last = 0;
  for (const e of s.frameEnds) {
    gap = Math.max(gap, e - last);
    last = e;
  }
  return { frames: s.frames, completeAt: done ? done.t : null, syscalls: s.syscalls, eagain: s.eagain, freeze: gap };
}
