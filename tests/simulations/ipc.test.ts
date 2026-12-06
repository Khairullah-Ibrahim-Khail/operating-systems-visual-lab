import { describe, expect, it } from 'vitest';
import { runIpc } from '@/simulations/ipc/engine';
import { IPC_SCENARIOS } from '@/labs/ipc/scenarios';

const run = (id: string) => {
  const s = IPC_SCENARIOS.find((x) => x.id === id)!;
  return runIpc(s.mech, s.names, s.script, s.capacity);
};
const kinds = (st: ReturnType<typeof run>) => st.map((s) => `${s.kind}:${s.by}`);

describe('pipes', () => {
  it('blocks the reader on an empty pipe and the writer on a full one; EOF after close', () => {
    const st = run('pipe');
    expect(kinds(st)).toEqual(['blockEmpty:B', 'write:A', 'wakeReader:B', 'write:A', 'blockFull:A', 'read:B', 'wakeWriter:A', 'close:A', 'read:B', 'eof:B']);
    expect(st.find((s) => s.kind === 'wakeReader')!.data.got).toBe('hell');
    expect(st.find((s) => s.kind === 'read')!.data.got).toBe('oworld!!');
    expect(st[st.length - 1].state.B.local).toBe('helloworld!!MORE');
  });
  it('a byte stream keeps no message boundaries, a message queue does', () => {
    const mq = run('mq');
    expect(mq.filter((s) => s.kind === 'receive').map((s) => s.data.msg)).toEqual(['AB', 'CDE']);
  });
});

describe('shared memory', () => {
  it('a store is visible to the other process at once', () => {
    const st = run('shm');
    expect(st[1]).toMatchObject({ kind: 'load', by: 'B', data: { value: '42' } });
  });
});

describe('signals', () => {
  it('caught, ignored, and SIGKILL cannot be caught', () => {
    const st = run('signals');
    expect(kinds(st)).toEqual(['handler:B', 'kill:A', 'deliver:B', 'handler:B', 'kill:A', 'ignored:B', 'handler:B', 'kill:A', 'terminated:B']);
    expect(st[6].data.refused).toBe(1);
  });
  it('Windows TerminateProcess ends the process without any handler', () => {
    const st = run('win-terminate');
    expect(st[st.length - 1]).toMatchObject({ kind: 'terminated', by: 'B' });
  });
});

describe('sockets', () => {
  it('carry data in both directions', () => {
    const st = run('socket');
    expect(st[st.length - 1].state.A.local).toBe('200 OK');
    expect(st[1].state.B.local).toBe('GET /');
  });
});

describe('scenario source', () => {
  it('maps every operation to a line of the right process', () => {
    for (const s of IPC_SCENARIOS) {
      expect(s.lines).toHaveLength(s.script.length);
      s.script.forEach((o, i) => expect(s.lines[i]).toBeLessThan((o.by === 'A' ? s.codeA : s.codeB).length));
    }
  });
});
