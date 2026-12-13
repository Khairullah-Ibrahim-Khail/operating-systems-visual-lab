import { proc, type Op, type Proc, type ProcModel } from '@/simulations/process/engine';

export interface Scenario {
  id: string;
  model: ProcModel;
  initial: Proc[];
  script: Op[];
  /** Source shown beside the simulation (C / Win32 / pseudo-code). */
  code: string[];
  /** For each script operation, the code line (0-based) it executes. */
  lines: number[];
}

// Linux: PID 1 is init (systemd); the shell (bash) is its child. An idle systemd sleeps in
// epoll_wait() (ps shows S) until an event, such as a child's SIGCHLD, wakes it.
const linuxStart = () => [proc(1, 0, 'systemd', 'waiting', 0), proc(100, 1, 'bash', 'running', 1)];
// Windows: no PID 1 / init; explorer starts cmd. PIDs are multiples of 4. explorer.exe's parent is
// userinit.exe, which exits right after starting it, so explorer's parent id names a process that is
// gone (as Task Manager and Process Explorer show). It is not 4: PID 4 is the System process.
// An idle explorer.exe waits for window messages, so its thread is Waiting.
const winStart = () => [proc(1000, 872, 'explorer.exe', 'waiting', 0), proc(1200, 1000, 'cmd.exe', 'running', 1)];

/** Scenarios, one idea each (names and descriptions come from `proc.scenario.<id>`). */
export const SCENARIOS: Scenario[] = [
  // ---- Theory: the state models ----
  {
    id: 'five-state',
    model: 'theory',
    initial: [proc(10, 0, 'A', 'new', 0), proc(11, 0, 'B', 'new', 1)],
    script: [{ op: 'admit', pid: 10 }, { op: 'admit', pid: 11 }, { op: 'run', pid: 10 }, { op: 'io', by: 10 }, { op: 'run', pid: 11 }, { op: 'timeout', pid: 11 }, { op: 'ioDone', pid: 10 }, { op: 'run', pid: 10 }, { op: 'exit', by: 10, code: 0 }, { op: 'run', pid: 11 }, { op: 'exit', by: 11, code: 0 }],
    code: [
      'admit(A); admit(B);        // long-term scheduler',
      'dispatch(A);               // short-term scheduler',
      'A: read(disk)              // A waits for I/O',
      'dispatch(B);',
      'timer interrupt            // B used its quantum',
      'disk interrupt             // A’s I/O is done',
      'dispatch(A);',
      'A: exit()',
      'dispatch(B); B: exit()',
    ],
    lines: [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8],
  },
  {
    id: 'seven-state',
    model: 'theory',
    initial: [proc(10, 0, 'A', 'new', 0), proc(11, 0, 'B', 'new', 1)],
    script: [{ op: 'admit', pid: 10 }, { op: 'admit', pid: 11 }, { op: 'run', pid: 10 }, { op: 'io', by: 10 }, { op: 'swapOut', pid: 10 }, { op: 'run', pid: 11 }, { op: 'ioDone', pid: 10 }, { op: 'swapIn', pid: 10 }, { op: 'exit', by: 11, code: 0 }, { op: 'run', pid: 10 }, { op: 'exit', by: 10, code: 0 }],
    code: [
      'admit(A); admit(B);',
      'dispatch(A); A: read(disk) // A blocks',
      'swap_out(A)                // medium-term scheduler frees memory',
      'dispatch(B);',
      'disk interrupt             // A: blocked/suspended → ready/suspended',
      'swap_in(A)                 // A is brought back into memory',
      'B: exit()',
      'dispatch(A); A: exit()',
    ],
    lines: [0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 7],
  },
  // ---- Linux ----
  {
    id: 'fork-exec-wait',
    model: 'linux',
    initial: linuxStart(),
    script: [{ op: 'fork', by: 100 }, { op: 'wait', by: 100 }, { op: 'exec', by: 101, image: 'ls' }, { op: 'exit', by: 101, code: 0 }, { op: 'run', pid: 100 }],
    code: [
      'pid_t pid = fork();',
      'if (pid > 0) {             // parent (bash)',
      '    wait(NULL);',
      '} else {                   // child',
      '    execlp("ls", "ls", NULL);',
      '    /* ls runs, then */ exit(0);',
      '}',
      '/* parent continues */',
    ],
    lines: [0, 2, 4, 5, 7],
  },
  {
    id: 'fork-twice',
    model: 'linux',
    initial: linuxStart(),
    script: [{ op: 'fork', by: 100 }, { op: 'fork', by: 100 }, { op: 'fork', by: 101 }],
    code: [
      'fork();                    // 1 process → 2',
      'fork();                    // each of the 2 forks → 4',
    ],
    lines: [0, 1, 1],
  },
  {
    id: 'zombie',
    model: 'linux',
    initial: linuxStart(),
    script: [{ op: 'fork', by: 100 }, { op: 'sleep', by: 100 }, { op: 'exit', by: 101, code: 3 }, { op: 'ioDone', pid: 100 }, { op: 'wait', by: 100 }],
    code: [
      'pid_t pid = fork();',
      'if (pid > 0) {',
      '    sleep(5);              // parent is busy, not waiting',
      '    /* wakes up */',
      '    wait(&status);         // reaps the zombie',
      '} else exit(3);            // child ends early',
    ],
    lines: [0, 2, 5, 3, 4],
  },
  {
    id: 'zombie-adopted',
    model: 'linux',
    initial: linuxStart(),
    script: [{ op: 'fork', by: 100 }, { op: 'sleep', by: 100 }, { op: 'exit', by: 101, code: 0 }, { op: 'ioDone', pid: 100 }, { op: 'exit', by: 100, code: 0 }],
    code: [
      'pid_t pid = fork();',
      'if (pid > 0) {',
      '    sleep(5);',
      '    exit(0);               // parent ends without wait()',
      '} else exit(0);',
    ],
    lines: [0, 2, 4, 2, 3],
  },
  {
    id: 'orphan',
    model: 'linux',
    initial: linuxStart(),
    script: [{ op: 'fork', by: 100 }, { op: 'exit', by: 100, code: 0 }, { op: 'run', pid: 101 }, { op: 'exit', by: 101, code: 0 }],
    code: [
      'pid_t pid = fork();',
      'if (pid > 0) exit(0);      // parent ends first',
      'else {',
      '    /* child keeps running */',
      '    exit(0);',
      '}',
    ],
    lines: [0, 1, 3, 4],
  },
  // ---- Windows ----
  {
    id: 'create-wait',
    model: 'windows',
    initial: winStart(),
    script: [{ op: 'createProcess', by: 1200, image: 'notepad.exe' }, { op: 'waitHandle', by: 1200, target: 1204 }, { op: 'exit', by: 1204, code: 0 }, { op: 'run', pid: 1200 }, { op: 'closeHandle', by: 1200, target: 1204 }],
    code: [
      'CreateProcess(L"notepad.exe", …, &pi);',
      'WaitForSingleObject(pi.hProcess, INFINITE);',
      '/* notepad runs, then */ ExitProcess(0);',
      '/* cmd continues */',
      'CloseHandle(pi.hProcess);',
    ],
    lines: [0, 1, 2, 3, 4],
  },
  {
    id: 'no-reparent',
    model: 'windows',
    initial: winStart(),
    script: [{ op: 'createProcess', by: 1200, image: 'notepad.exe' }, { op: 'closeHandle', by: 1200, target: 1204 }, { op: 'exit', by: 1200, code: 0 }, { op: 'run', pid: 1204 }],
    code: [
      'CreateProcess(L"notepad.exe", …, &pi);',
      'CloseHandle(pi.hProcess);',
      'ExitProcess(0);            // cmd ends first',
      '/* notepad keeps running */',
    ],
    lines: [0, 1, 2, 3],
  },
];

export const scenariosFor = (m: ProcModel) => SCENARIOS.filter((s) => s.model === m);
