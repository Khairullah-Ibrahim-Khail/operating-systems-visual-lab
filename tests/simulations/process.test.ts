import { describe, expect, it } from 'vitest';
import { runScenario } from '@/simulations/process/engine';
import { SCENARIOS } from '@/labs/process/scenarios';

const run = (id: string) => {
  const s = SCENARIOS.find((x) => x.id === id)!;
  return runScenario(s.model, s.initial, s.script).steps;
};
const last = (steps: ReturnType<typeof run>) => steps[steps.length - 1];
const kinds = (steps: ReturnType<typeof run>) => steps.map((s) => `${s.kind}:${s.pid}`);

describe('POSIX / Linux process life cycle', () => {
  it('fork → wait → exec → exit: the waiting parent reaps the child at once', () => {
    const st = run('fork-exec-wait');
    expect(kinds(st)).toEqual(['fork:101', 'wait:100', 'dispatch:101', 'exec:101', 'exit:101', 'waitReap:100', 'dispatch:100']);
    const fork = st[0];
    expect(fork.procs.find((p) => p.pid === 101)!.image).toBe('bash'); // fork copies the program
    expect(st[3].procs.find((p) => p.pid === 101)!.image).toBe('ls'); // exec replaces it
    expect(last(st).procs.map((p) => p.pid)).toEqual([1, 100]); // child fully removed
  });

  it('fork(); fork(); creates four processes', () => {
    const st = run('fork-twice');
    const tree = last(st).procs.map((p) => `${p.pid}<${p.ppid}`);
    expect(tree).toEqual(['1<0', '100<1', '101<100', '102<100', '103<101']);
  });

  it('a child that exits before the parent waits stays a zombie until wait()', () => {
    const st = run('zombie');
    const afterExit = st.find((s) => s.kind === 'exit')!;
    expect(afterExit.procs.find((p) => p.pid === 101)).toMatchObject({ state: 'zombie', exitCode: 3 });
    expect(st.find((s) => s.kind === 'reap')).toMatchObject({ pid: 101, data: { parent: 100, code: 3 } });
  });

  it('when the parent exits, its zombie child is adopted and reaped by init (PID 1)', () => {
    const st = run('zombie-adopted');
    expect(kinds(st)).toContain('reparent:101');
    expect(st.find((s) => s.kind === 'reap' && s.pid === 101)!.data.parent).toBe(1);
    expect(last(st).procs.map((p) => p.pid)).toEqual([1]);
  });

  it('an orphan keeps running under init and is reaped by init when it exits', () => {
    const st = run('orphan');
    const re = st.find((s) => s.kind === 'reparent')!;
    expect(re.procs.find((p) => p.pid === 101)!.ppid).toBe(1);
    expect(re.procs.find((p) => p.pid === 101)!.state).toBe('ready');
    expect(last(st)).toMatchObject({ kind: 'reap', pid: 101, data: { parent: 1 } });
  });
});

describe('Windows process life cycle', () => {
  it('CreateProcess starts a new program; the process object lives until the last handle closes', () => {
    const st = run('create-wait');
    expect(st[0]).toMatchObject({ kind: 'create', pid: 1204, data: { image: 'notepad.exe' } });
    const exit = st.find((s) => s.kind === 'exit')!;
    expect(exit.procs.find((p) => p.pid === 1204)!.state).toBe('terminated');
    expect(kinds(st)).toContain('wake:1200');
    expect(last(st)).toMatchObject({ kind: 'freed', pid: 1204 });
  });

  it('does not re-parent: the child keeps its (stale) parent id', () => {
    const st = run('no-reparent');
    expect(st.some((s) => s.kind === 'reparent')).toBe(false);
    expect(last(st).procs.find((p) => p.pid === 1204)!.ppid).toBe(1200);
    expect(last(st).procs.some((p) => p.pid === 1200)).toBe(false);
  });
});

describe('state models', () => {
  it('five-state model walks every transition', () => {
    const tr = run('five-state').map((s) => s.transition?.join('→')).filter(Boolean);
    for (const t of ['new→ready', 'ready→running', 'running→waiting', 'running→ready', 'waiting→ready', 'running→terminated']) expect(tr).toContain(t);
  });
  it('seven-state model suspends a blocked process and brings it back', () => {
    const tr = run('seven-state').map((s) => s.transition?.join('→')).filter(Boolean);
    for (const t of ['waiting→waiting-suspended', 'waiting-suspended→ready-suspended', 'ready-suspended→ready']) expect(tr).toContain(t);
  });
  it('only one process is running at any step', () => {
    for (const s of SCENARIOS) for (const st of runScenario(s.model, s.initial, s.script).steps) expect(st.procs.filter((p) => p.state === 'running').length).toBeLessThanOrEqual(1);
  });
});

describe('scenario source', () => {
  it('maps every script operation to a line of its program', () => {
    for (const s of SCENARIOS) {
      expect(s.lines).toHaveLength(s.script.length);
      for (const l of s.lines) expect(l).toBeLessThan(s.code.length);
    }
  });
});
