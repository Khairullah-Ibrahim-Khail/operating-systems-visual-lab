import { describe, expect, it } from 'vitest';
import { parseTrace, replayTrace, TRACE_LIMITS } from '@/simulations/cpu-scheduling/traceReplay';
import { EXAMPLE_TRACE } from '@/simulations/cpu-scheduling/exampleTrace';

describe('parsing recorded scheduler traces', () => {
  it('reads perf sched script output', () => {
    const p = parseTrace(EXAMPLE_TRACE);
    expect(p.error).toBeUndefined();
    expect(p.cpus).toBe(2);
    expect(p.events.filter((e) => e.kind === 'switch')).toHaveLength(14);
    expect(p.events.filter((e) => e.kind === 'migrate')).toHaveLength(1);
  });

  it('reads ftrace raw lines and trace-cmd report lines', () => {
    const ftrace = `            bash-2101    [000] d..2.  100.000100: sched_switch: prev_comm=bash prev_pid=2101 prev_prio=120 prev_state=S ==> next_comm=swapper/0 next_pid=0 next_prio=120`;
    const tcmd = [
      `          <idle>-0     [001]   200.000050: sched_wakeup:         gcc:3001 [120] CPU:001`,
      `          <idle>-0     [001]   200.000100: sched_switch:         swapper/1:0 [120] R ==> gcc:3001 [120]`,
    ].join('\n');
    const a = parseTrace(ftrace);
    expect(a.events[0]).toMatchObject({ kind: 'switch', cpu: 0, prev: { comm: 'bash', pid: 2101, state: 'S' }, next: { pid: 0 } });
    const b = parseTrace(tcmd);
    expect(b.events.map((e) => e.kind)).toEqual(['wakeup', 'switch']);
    expect(b.events[1]).toMatchObject({ next: { comm: 'gcc', pid: 3001 } });
  });

  it('reports clear errors', () => {
    expect(parseTrace('hello').error).toBe('empty');
    expect(parseTrace(`  x  1 [000]  1.0:  sched:sched_wakeup: comm=a pid=5 prio=120 target_cpu=000`).error).toBe('noSwitch');
    expect(parseTrace(`  x  1 [007]  1.0:  sched:sched_switch: prev_comm=a prev_pid=5 prev_prio=120 prev_state=S ==> next_comm=swapper/7 next_pid=0 next_prio=120`).error).toBe('tooManyCpus');
  });

  it('keeps a window the lab can show', () => {
    const lines: string[] = [];
    for (let i = 0; i < 40; i++)
      lines.push(`  t  1 [000]  1.${String(i).padStart(4, '0')}:  sched:sched_switch: prev_comm=t${i} prev_pid=${100 + i} prev_prio=120 prev_state=S ==> next_comm=t${i + 1} next_pid=${101 + i} next_prio=120`);
    const p = parseTrace(lines.join('\n'));
    const pids = new Set(p.events.flatMap((e) => (e.kind === 'switch' ? [e.prev.pid, e.next.pid] : [])));
    expect(pids.size).toBeLessThanOrEqual(TRACE_LIMITS.maxTasks);
    expect(p.totalEvents).toBe(40);
  });
});

describe('replaying a trace', () => {
  const r = replayTrace(parseTrace(EXAMPLE_TRACE));

  it('rebuilds the per-CPU timeline from sched_switch', () => {
    expect(r.cpus).toBe(2);
    const cpu0 = r.result.cpuGantt![0].filter((g) => g.kind === 'run').map((g) => `${g.pid}:${g.start}-${g.end}`);
    expect(cpu0).toEqual(['bash:0-0.4', 'cc1:1.23-6', 'make:6-9', 'make:10.93-11.62', 'bash:11.62-12.4']);
    expect(r.windowMs).toBe(12.4);
  });

  it('never shows a task on two CPUs and keeps every step consistent', () => {
    for (const s of r.trace) {
      const on = (s.state.cores ?? []).map((c) => c.pid).filter(Boolean);
      expect(new Set(on).size).toBe(on.length);
      for (const q of s.state.readyQueues) for (const pid of q) expect(on).not.toContain(pid);
    }
  });

  it('records the real events in order: preemption, sleep (D), migration, exit', () => {
    const kinds = r.trace.filter((s) => s.kind !== 'run' && s.kind !== 'idle').map((s) => `${s.kind}:${s.data.pid}`);
    expect(kinds).toContain('preempt:make');
    expect(kinds).toContain('block:cc1');
    expect(kinds).toContain('migrate:make');
    expect(kinds.indexOf('migrate:make')).toBeLessThan(kinds.indexOf('block:cc1'));
    expect(r.trace.find((s) => s.kind === 'block' && s.data.pid === 'cc1')!.data.state).toBe('D');
    expect(r.result.migrations).toBe(1);
  });

  it('measures run, ready and sleep time so that they add up to the lifetime', () => {
    for (const m of r.result.processes) expect(m.burst + m.waiting + m.io).toBeCloseTo(m.turnaround, 3);
    const make = r.result.processes.find((m) => m.id === 'make')!;
    expect(make.arrival).toBe(0);
    expect(make.completion).toBe(11.62);
    // make waited on a runqueue: 0–0.05 (new), 3.9–6.0 (preempted on CPU1, migrated, run on CPU0), 10.90–10.93 (woken).
    expect(make.waiting).toBeCloseTo(0.05 + 2.1 + 0.03, 3);
  });
});
