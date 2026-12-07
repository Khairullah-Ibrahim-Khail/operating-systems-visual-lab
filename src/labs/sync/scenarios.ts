import type { Instr, SyncSetup } from "@/simulations/sync/engine";
import type { ProcModel } from "@/simulations/process/engine";

export interface SyncScenario {
  id: string;
  setup: SyncSetup;
  schedule: string[];
}

const inc = (): Instr[] => [
  { k: "load", r: "r1", v: "counter" },
  { k: "add", r: "r1", n: 1 },
  { k: "store", v: "counter", r: "r1" },
];

/** Scenarios, one idea each (texts come from `sync.scenario.<id>`). */
export const SYNC_SCENARIOS: SyncScenario[] = [
  {
    id: "race",
    setup: {
      shared: { counter: 0 },
      threads: [
        { name: "A", code: inc() },
        { name: "B", code: inc() },
      ],
    },
    // A loads and adds, B does its whole counter++, then A stores: one update is lost.
    schedule: ["A", "A", "B", "B", "B", "A"],
  },
  {
    id: "mutex",
    setup: {
      shared: { counter: 0 },
      mutexes: ["m"],
      threads: ["A", "B"].map((name) => ({
        name,
        code: [
          { k: "lock", m: "m" },
          { k: "enter" },
          ...inc(),
          { k: "exit" },
          { k: "unlock", m: "m" },
        ] as Instr[],
      })),
    },
    schedule: ["A", "A", "A", "B", "A", "A", "A", "A"],
  },
  {
    id: "spinlock",
    setup: {
      shared: { lock: 0 },
      threads: ["A", "B"].map((name) => ({
        name,
        code: [
          { k: "tas", m: "lock" },
          { k: "enter" },
          { k: "work", text: "update shared data" },
          { k: "exit" },
          { k: "release", m: "lock" },
        ] as Instr[],
      })),
    },
    schedule: ["A", "A", "B", "B", "B", "A", "A", "B", "A"],
  },
  {
    id: "peterson",
    setup: {
      shared: { flagA: 0, flagB: 0, turn: 0 },
      threads: [
        {
          name: "A",
          code: [
            { k: "set", v: "flagA", value: 1 },
            { k: "set", v: "turn", value: 1 },
            {
              k: "spinWhile",
              text: "flag[B] && turn == B",
              cond: (s) => s.flagB === 1 && s.turn === 1,
            },
            { k: "enter" },
            { k: "exit" },
            { k: "set", v: "flagA", value: 0 },
          ],
        },
        {
          name: "B",
          code: [
            { k: "set", v: "flagB", value: 1 },
            { k: "set", v: "turn", value: 0 },
            {
              k: "spinWhile",
              text: "flag[A] && turn == A",
              cond: (s) => s.flagA === 1 && s.turn === 0,
            },
            { k: "enter" },
            { k: "exit" },
            { k: "set", v: "flagB", value: 0 },
          ],
        },
      ],
    },
    schedule: ["A", "B", "A", "B", "A", "B", "A", "B", "A", "B", "A", "B"],
  },
  {
    id: "cas",
    setup: {
      shared: { counter: 0 },
      threads: ["A", "B"].map((name) => ({
        name,
        code: [
          { k: "load", r: "r1", v: "counter" },
          { k: "cas", v: "counter", r: "r1", retry: 0 },
        ] as Instr[],
      })),
    },
    schedule: ["A", "B", "A", "B"],
  },
  {
    id: "semaphore",
    setup: {
      sems: { printers: 2 },
      threads: ["A", "B", "C"].map((name) => ({
        name,
        code: [
          { k: "P", s: "printers" },
          { k: "work", text: "print" },
          { k: "V", s: "printers" },
        ] as Instr[],
      })),
    },
    schedule: ["A", "B", "C", "A", "A"],
  },
  {
    id: "binary-semaphore",
    setup: {
      shared: { counter: 0 },
      sems: { lock: 1 },
      threads: ["A", "B"].map((name) => ({
        name,
        code: [
          { k: "P", s: "lock" },
          { k: "enter" },
          ...inc(),
          { k: "exit" },
          { k: "V", s: "lock" },
        ] as Instr[],
      })),
    },
    // The same counter as the mutex scenario, guarded by a semaphore that starts at 1.
    schedule: ["A", "A", "A", "B", "A", "A", "A", "A"],
  },
  {
    id: "readers-writers",
    setup: {
      shared: { data: 0 },
      rwlocks: ["rw"],
      threads: [
        {
          name: "R1",
          code: [
            { k: "rdlock", rw: "rw" },
            { k: "load", r: "r1", v: "data" },
            { k: "rwunlock", rw: "rw" },
          ],
        },
        {
          name: "W",
          code: [
            { k: "wrlock", rw: "rw" },
            { k: "enter" },
            { k: "set", v: "data", value: 1 },
            { k: "exit" },
            { k: "rwunlock", rw: "rw", w: true },
          ],
        },
        {
          name: "R2",
          code: [
            { k: "rdlock", rw: "rw" },
            { k: "load", r: "r1", v: "data" },
            { k: "rwunlock", rw: "rw" },
          ],
        },
      ],
    },
    // R1 reads; W must wait; R2 arrives later but still gets in (reader preference), so W waits for both.
    schedule: ["R1", "W", "R2", "R1", "R1", "R2", "R2"],
  },
  {
    id: "producer-consumer",
    setup: {
      sems: { empty: 2, full: 0 },
      mutexes: ["m"],
      bufferCap: 2,
      threads: [
        {
          name: "Producer",
          code: ["x1", "x2", "x3"].flatMap(
            (item) =>
              [
                { k: "P", s: "empty" },
                { k: "lock", m: "m" },
                { k: "put", item },
                { k: "unlock", m: "m" },
                { k: "V", s: "full" },
              ] as Instr[],
          ),
        },
        {
          name: "Consumer",
          code: [0, 1, 2].flatMap(
            () =>
              [
                { k: "P", s: "full" },
                { k: "lock", m: "m" },
                { k: "get" },
                { k: "unlock", m: "m" },
                { k: "V", s: "empty" },
              ] as Instr[],
          ),
        },
      ],
    },
    schedule: [
      "Consumer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
      "Producer",
    ],
  },
  {
    id: "barber",
    setup: {
      shared: { waiting: 0 },
      sems: { customers: 0, barber: 0 },
      mutexes: ["m"],
      threads: [
        {
          name: "Barber",
          // Two rounds of the barber's endless loop, written out.
          code: [0, 1].flatMap(
            () =>
              [
                { k: "P", s: "customers" },
                { k: "lock", m: "m" },
                { k: "load", r: "r1", v: "waiting" },
                { k: "add", r: "r1", n: -1 },
                { k: "store", v: "waiting", r: "r1" },
                { k: "V", s: "barber" },
                { k: "unlock", m: "m" },
                { k: "work", text: "cut hair" },
              ] as Instr[],
          ),
        },
        ...["C1", "C2", "C3"].map((name) => ({
          name,
          code: [
            { k: "lock", m: "m" },
            {
              k: "jumpIf",
              v: "waiting",
              text: "waiting == CHAIRS (1)",
              cond: (sh: Record<string, number>) => sh.waiting >= 1,
              to: 10,
              label: "leave",
            },
            { k: "load", r: "r1", v: "waiting" },
            { k: "add", r: "r1", n: 1 },
            { k: "store", v: "waiting", r: "r1" },
            { k: "V", s: "customers" },
            { k: "unlock", m: "m" },
            { k: "P", s: "barber" },
            { k: "work", text: "get a haircut" },
            { k: "goto", to: 12, label: "end" },
            { k: "work", text: "leave: the waiting room is full" },
            { k: "unlock", m: "m" },
          ] as Instr[],
        })),
      ],
    },
    // The barber sleeps; C1 wakes him and is served; C2 sits in the only chair; C3 finds it taken and leaves.
    schedule: [
      "Barber",
      ...Array(8).fill("C1"),
      ...Array(7).fill("Barber"),
      ...Array(7).fill("C2"),
      ...Array(3).fill("C3"),
    ],
  },
  {
    id: "condvar",
    setup: {
      shared: { ready: 0 },
      mutexes: ["m"],
      conds: ["c"],
      threads: [
        {
          name: "Waiter",
          code: [
            { k: "lock", m: "m" },
            { k: "condWait", c: "c", m: "m" },
            { k: "work", text: "use the data" },
            { k: "unlock", m: "m" },
          ],
        },
        {
          name: "Signaler",
          code: [
            { k: "lock", m: "m" },
            { k: "set", v: "ready", value: 1 },
            { k: "condSignal", c: "c" },
            { k: "unlock", m: "m" },
          ],
        },
      ],
    },
    schedule: [
      "Waiter",
      "Waiter",
      "Signaler",
      "Signaler",
      "Signaler",
      "Signaler",
    ],
  },
  {
    id: "philosophers",
    setup: {
      mutexes: ["fork0", "fork1", "fork2"],
      threads: [0, 1, 2].map((i) => ({
        name: `P${i}`,
        code: [
          { k: "lock", m: `fork${i}` },
          { k: "lock", m: `fork${(i + 1) % 3}` },
          { k: "work", text: "eat" },
          { k: "unlock", m: `fork${(i + 1) % 3}` },
          { k: "unlock", m: `fork${i}` },
        ] as Instr[],
      })),
    },
    // Every philosopher picks up the left fork, then all wait for the right one: deadlock.
    schedule: ["P0", "P1", "P2", "P0", "P1", "P2"],
  },
];

/** How an instruction is written in each model's API. */
export function instrText(ins: Instr, model: ProcModel): string {
  const L = model === "linux";
  const W = model === "windows";
  switch (ins.k) {
    case "load":
      return `load  ${ins.r} ← ${ins.v}`;
    case "add":
      return `add   ${ins.r}, ${ins.n}`;
    case "store":
      return `store ${ins.v} ← ${ins.r}`;
    case "set":
      return `${ins.v.replace(/flag([AB])/, "flag[$1]")} = ${ins.v === "turn" ? (ins.value ? "B" : "A") : ins.value ? "true" : "false"};`;
    case "spinWhile":
      return `while (${ins.text});`;
    case "lock":
      return L
        ? `pthread_mutex_lock(&${ins.m});`
        : W
          ? `EnterCriticalSection(&${ins.m});`
          : `acquire(${ins.m});`;
    case "unlock":
      return L
        ? `pthread_mutex_unlock(&${ins.m});`
        : W
          ? `LeaveCriticalSection(&${ins.m});`
          : `release(${ins.m});`;
    case "tas":
      return L
        ? `while (__atomic_test_and_set(&${ins.m}, …));`
        : W
          ? `while (InterlockedExchange(&${ins.m}, 1));`
          : `while (test_and_set(&${ins.m}));`;
    case "release":
      return L
        ? `__atomic_clear(&${ins.m}, …);`
        : W
          ? `InterlockedExchange(&${ins.m}, 0);`
          : `${ins.m} = false;`;
    case "P":
      return L
        ? `sem_wait(&${ins.s});`
        : W
          ? `WaitForSingleObject(${ins.s}, INFINITE);`
          : `wait(${ins.s});`;
    case "V":
      return L
        ? `sem_post(&${ins.s});`
        : W
          ? `ReleaseSemaphore(${ins.s}, 1, NULL);`
          : `signal(${ins.s});`;
    case "cas":
      return L
        ? `__atomic_compare_exchange_n(&${ins.v}, &${ins.r}, ${ins.r} + 1, …)`
        : W
          ? `InterlockedCompareExchange(&${ins.v}, ${ins.r} + 1, ${ins.r})`
          : `compare_and_swap(&${ins.v}, ${ins.r}, ${ins.r} + 1)`;
    case "enter":
      return "/* critical section start */";
    case "exit":
      return "/* critical section end */";
    case "put":
      return `buffer.put(${ins.item});`;
    case "get":
      return "item = buffer.get();";
    case "condWait":
      return L
        ? `pthread_cond_wait(&${ins.c}, &${ins.m});`
        : W
          ? `SleepConditionVariableCS(&${ins.c}, &${ins.m}, INFINITE);`
          : `${ins.c}.wait();`;
    case "condSignal":
      return L
        ? `pthread_cond_signal(&${ins.c});`
        : W
          ? `WakeConditionVariable(&${ins.c});`
          : `${ins.c}.signal();`;
    case "rdlock":
      return L
        ? `pthread_rwlock_rdlock(&${ins.rw});`
        : W
          ? `AcquireSRWLockShared(&${ins.rw});`
          : `read_lock(${ins.rw});`;
    case "wrlock":
      return L
        ? `pthread_rwlock_wrlock(&${ins.rw});`
        : W
          ? `AcquireSRWLockExclusive(&${ins.rw});`
          : `write_lock(${ins.rw});`;
    case "rwunlock":
      return L
        ? `pthread_rwlock_unlock(&${ins.rw});`
        : W
          ? `ReleaseSRWLock${ins.w ? "Exclusive" : "Shared"}(&${ins.rw});`
          : `${ins.w ? "write" : "read"}_unlock(${ins.rw});`;
    case "work":
      return `/* ${ins.text} */`;
    case "jumpIf":
      return `if (${ins.text}) goto ${ins.label};`;
    case "goto":
      return `goto ${ins.label};`;
  }
}
