import type { IpcOp, Mechanism } from '@/simulations/ipc/engine';
import type { ProcModel } from '@/simulations/process/engine';

export interface IpcScenario {
  id: string;
  model: ProcModel;
  mech: Mechanism;
  names: [string, string];
  capacity?: number;
  script: IpcOp[];
  codeA: string[];
  codeB: string[];
  /** Per script operation: the line (0-based) in the code of the process that performs it. */
  lines: number[];
}

/** One mechanism per scenario (names and texts come from `ipc.scenario.<id>`). */
export const IPC_SCENARIOS: IpcScenario[] = [
  // ---- Theory ----
  {
    id: 'message-passing',
    model: 'theory',
    mech: 'mq',
    names: ['P', 'Q'],
    capacity: 3,
    script: [{ op: 'receive', by: 'B' }, { op: 'send', by: 'A', msg: 'm1' }, { op: 'send', by: 'A', msg: 'm2' }, { op: 'send', by: 'A', msg: 'm3' }, { op: 'receive', by: 'B' }, { op: 'receive', by: 'B' }],
    codeA: ['send(Q, m1);', 'send(Q, m2);', 'send(Q, m3);'],
    codeB: ['receive(P, &m);   // blocks: queue empty', 'receive(P, &m);', 'receive(P, &m);'],
    lines: [0, 0, 1, 2, 1, 2],
  },
  {
    id: 'shared-memory',
    model: 'theory',
    mech: 'shm',
    names: ['Producer', 'Consumer'],
    script: [{ op: 'store', by: 'A', cell: 0, value: 'item1' }, { op: 'load', by: 'B', cell: 0 }, { op: 'store', by: 'A', cell: 1, value: 'item2' }, { op: 'load', by: 'B', cell: 1 }],
    codeA: ['buffer[0] = item1;', 'buffer[1] = item2;'],
    codeB: ['x = buffer[0];', 'y = buffer[1];'],
    lines: [0, 0, 1, 1],
  },
  // ---- Linux ----
  {
    id: 'pipe',
    model: 'linux',
    mech: 'pipe',
    names: ['parent', 'child'],
    script: [
      { op: 'read', by: 'B', n: 4 },
      { op: 'write', by: 'A', data: 'hello' },
      { op: 'write', by: 'A', data: 'world!!' },
      { op: 'write', by: 'A', data: 'MORE' },
      { op: 'read', by: 'B', n: 8 },
      { op: 'close', by: 'A' },
      { op: 'read', by: 'B', n: 8 },
      { op: 'read', by: 'B', n: 8 },
    ],
    codeA: ['int fd[2]; pipe(fd);  /* then fork() */', 'write(fd[1], "hello", 5);', 'write(fd[1], "world!!", 7);', 'write(fd[1], "MORE", 4);', 'close(fd[1]);'],
    codeB: ['/* child, after fork() */', 'n = read(fd[0], buf, 4);  // pipe empty: blocks', 'n = read(fd[0], buf, 8);', 'n = read(fd[0], buf, 8);', 'n = read(fd[0], buf, 8);  // 0 = end of file'],
    lines: [1, 1, 2, 3, 2, 4, 3, 4],
  },
  {
    id: 'fifo',
    model: 'linux',
    mech: 'fifo',
    names: ['writer', 'reader'],
    script: [{ op: 'write', by: 'A', data: 'ping' }, { op: 'read', by: 'B', n: 8 }, { op: 'close', by: 'A' }, { op: 'read', by: 'B', n: 8 }],
    codeA: ['mkfifo("/tmp/demo", 0600);', 'fd = open("/tmp/demo", O_WRONLY);', 'write(fd, "ping", 4);', 'close(fd);'],
    codeB: ['fd = open("/tmp/demo", O_RDONLY);', 'n = read(fd, buf, 8);', 'n = read(fd, buf, 8);  // 0 = end of file'],
    lines: [2, 1, 3, 2],
  },
  {
    id: 'mq',
    model: 'linux',
    mech: 'mq',
    names: ['client', 'server'],
    capacity: 4,
    script: [{ op: 'send', by: 'A', msg: 'AB' }, { op: 'send', by: 'A', msg: 'CDE' }, { op: 'receive', by: 'B' }, { op: 'receive', by: 'B' }],
    codeA: ['q = mq_open("/jobs", O_WRONLY|O_CREAT, 0600, &attr);', 'mq_send(q, "AB", 2, 0);', 'mq_send(q, "CDE", 3, 0);'],
    codeB: ['q = mq_open("/jobs", O_RDONLY);', 'mq_receive(q, buf, size, NULL);  // "AB"', 'mq_receive(q, buf, size, NULL);  // "CDE"'],
    lines: [1, 2, 1, 2],
  },
  {
    id: 'shm',
    model: 'linux',
    mech: 'shm',
    names: ['writer', 'reader'],
    script: [{ op: 'store', by: 'A', cell: 0, value: '42' }, { op: 'load', by: 'B', cell: 0 }, { op: 'store', by: 'A', cell: 1, value: '7' }, { op: 'load', by: 'B', cell: 1 }],
    codeA: ['fd = shm_open("/demo", O_CREAT|O_RDWR, 0600);', 'ftruncate(fd, 4096);', 'int *p = mmap(NULL, 4096, PROT_WRITE, MAP_SHARED, fd, 0);', 'p[0] = 42;', 'p[1] = 7;'],
    codeB: ['fd = shm_open("/demo", O_RDWR, 0);', 'int *p = mmap(NULL, 4096, PROT_READ, MAP_SHARED, fd, 0);', 'x = p[0];', 'y = p[1];'],
    lines: [3, 2, 4, 3],
  },
  {
    id: 'signals',
    model: 'linux',
    mech: 'signal',
    names: ['sender', 'target'],
    script: [
      { op: 'handler', by: 'B', signal: 'SIGUSR1', action: 'catch' },
      { op: 'kill', by: 'A', signal: 'SIGUSR1' },
      { op: 'handler', by: 'B', signal: 'SIGTERM', action: 'ignore' },
      { op: 'kill', by: 'A', signal: 'SIGTERM' },
      { op: 'handler', by: 'B', signal: 'SIGKILL', action: 'catch' },
      { op: 'kill', by: 'A', signal: 'SIGKILL' },
    ],
    codeA: ['kill(target, SIGUSR1);', 'kill(target, SIGTERM);', 'kill(target, SIGKILL);'],
    codeB: ['signal(SIGUSR1, on_usr1);   // catch', 'signal(SIGTERM, SIG_IGN);   // ignore', 'signal(SIGKILL, on_kill);   // fails: EINVAL'],
    lines: [0, 0, 1, 1, 2, 2],
  },
  {
    id: 'socket',
    model: 'linux',
    mech: 'socket',
    names: ['client', 'server'],
    script: [{ op: 'write', by: 'A', data: 'GET /' }, { op: 'read', by: 'B', n: 8 }, { op: 'write', by: 'B', data: '200 OK' }, { op: 'read', by: 'A', n: 8 }],
    codeA: ['socketpair(AF_UNIX, SOCK_STREAM, 0, sv);  /* then fork() */', 'write(sv[0], "GET /", 5);', 'n = read(sv[0], buf, 8);'],
    codeB: ['/* child uses sv[1] */', 'n = read(sv[1], buf, 8);', 'write(sv[1], "200 OK", 6);'],
    lines: [1, 1, 2, 2],
  },
  // ---- Windows ----
  {
    id: 'win-pipe',
    model: 'windows',
    mech: 'pipe',
    names: ['parent.exe', 'child.exe'],
    script: [{ op: 'read', by: 'B', n: 4 }, { op: 'write', by: 'A', data: 'hello' }, { op: 'close', by: 'A' }, { op: 'read', by: 'B', n: 8 }, { op: 'read', by: 'B', n: 8 }],
    codeA: ['CreatePipe(&hRead, &hWrite, &sa, 0);  /* child inherits hRead */', 'WriteFile(hWrite, "hello", 5, &n, NULL);', 'CloseHandle(hWrite);'],
    codeB: ['ReadFile(hRead, buf, 4, &n, NULL);  // blocks: empty', 'ReadFile(hRead, buf, 8, &n, NULL);', 'ReadFile(hRead, buf, 8, &n, NULL);  // fails: ERROR_BROKEN_PIPE'],
    lines: [0, 1, 2, 1, 2],
  },
  {
    id: 'win-named-pipe',
    model: 'windows',
    mech: 'fifo',
    names: ['server.exe', 'client.exe'],
    script: [{ op: 'write', by: 'A', data: 'ping' }, { op: 'read', by: 'B', n: 8 }],
    codeA: ['h = CreateNamedPipe(L"\\\\.\\pipe\\demo", PIPE_ACCESS_OUTBOUND, …);', 'ConnectNamedPipe(h, NULL);', 'WriteFile(h, "ping", 4, &n, NULL);'],
    codeB: ['h = CreateFile(L"\\\\.\\pipe\\demo", GENERIC_READ, …);', 'ReadFile(h, buf, 8, &n, NULL);'],
    lines: [2, 1],
  },
  {
    id: 'win-shm',
    model: 'windows',
    mech: 'shm',
    names: ['writer.exe', 'reader.exe'],
    script: [{ op: 'store', by: 'A', cell: 0, value: '42' }, { op: 'load', by: 'B', cell: 0 }],
    codeA: ['h = CreateFileMapping(INVALID_HANDLE_VALUE, NULL, PAGE_READWRITE, 0, 4096, L"Local\\demo");', 'int *p = MapViewOfFile(h, FILE_MAP_WRITE, 0, 0, 0);', 'p[0] = 42;'],
    codeB: ['h = OpenFileMapping(FILE_MAP_READ, FALSE, L"Local\\demo");', 'int *p = MapViewOfFile(h, FILE_MAP_READ, 0, 0, 0);', 'x = p[0];'],
    lines: [2, 2],
  },
  {
    id: 'win-terminate',
    model: 'windows',
    mech: 'signal',
    names: ['taskmgr.exe', 'app.exe'],
    script: [{ op: 'kill', by: 'A', signal: 'TerminateProcess' }],
    codeA: ['h = OpenProcess(PROCESS_TERMINATE, FALSE, pid);', 'TerminateProcess(h, 1);'],
    codeB: ['/* app.exe cannot intercept TerminateProcess */'],
    lines: [1],
  },
];

export const ipcFor = (m: ProcModel) => IPC_SCENARIOS.filter((s) => s.model === m);
