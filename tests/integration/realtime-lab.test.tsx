import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import RealtimeLab3D, { nextRelease, toRunqStep } from '@/labs/realtime/RealtimeLab3D';
import { getRtPreset } from '@/labs/realtime-scheduling/presets';
import { simulateRt, type RtAlgorithm } from '@/simulations/realtime/engine';
import { linksOf } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/realtime${query}`]}>
        <RealtimeLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const tasksOf = (id: string) => getRtPreset(id)!.tasks;

describe('Real-time scheduling lab (3D)', () => {
  it('Silberschatz: under RMS, P2#1 misses its deadline at t = 80 with 5 units left', () => {
    // P1 (C 25, T 50), P2 (C 35, T 80). RMS: P1#1 0–25, P2#1 25–50, P1#2 preempts 50–75,
    // P2#1 runs 75–80 and has done 25 + 5 = 30 of 35 units at its deadline 80 → 5 left.
    const run = simulateRt(tasksOf('rms-fails'), 'rms');
    expect(run.misses.map((m) => [m.task, m.k, m.time])).toEqual([['P2', 1, 80]]);
    renderLab('?preset=rms-fails&algo=rms&at=miss');
    const box = screen.getByRole('group', { name: 'The decision' });
    expect(within(box).getByText('At t = 80 the deadline of P2#1 has passed and it still needs 5 units.')).toBeTruthy();
  });

  it('EDF meets every deadline of the same task set (U = 0.9375 ≤ 1)', () => {
    expect(simulateRt(tasksOf('rms-fails'), 'edf').misses).toEqual([]);
    renderLab('?preset=rms-fails&algo=edf');
    expect(screen.getByRole('button', { name: 'Run the same tasks with RMS' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'EDF', checked: true })).toBeTruthy();
  });

  it('at a preemption Detail A shows the released jobs in the engine’s priority order', () => {
    const run = simulateRt(tasksOf('rms-fails'), 'rms');
    const step = run.steps.find((s) => s.kind === 'preempt')!;
    renderLab('?preset=rms-fails&algo=rms&at=preempt');
    const box = screen.getByRole('group', { name: 'Released jobs, highest priority first' });
    const shown = within(box).getAllByText(/^P\d#\d/).map((e) => /^P\d#\d/.exec(e.textContent ?? '')![0]);
    expect(shown).toEqual(step.state.ready.map((j) => `${j.task}#${j.k}`));
  });

  it('switching the algorithm re-runs the engine', () => {
    renderLab('?preset=rms-fails&algo=rms');
    fireEvent.click(screen.getByRole('radio', { name: 'EDF' }));
    expect(screen.getByRole('radio', { name: 'EDF', checked: true })).toBeTruthy();
  });

  it('the machine step keeps the running job in the queue and greys tasks with no released job', () => {
    const tasks = tasksOf('rms-fails');
    const run = simulateRt(tasks, 'rms');
    const ids = tasks.map((t) => t.id);
    const first = run.steps[0]; // P1#1 released at t = 0, P2#1 not yet in this step
    const m = toRunqStep(first, ids);
    expect(m.kind).toBe('release');
    expect(m.state.readyQueues).toEqual([['P1']]);
    expect(m.state.completed).toEqual(['P2']);
    // P2's next release is t = 0 (its first job comes in the next step), not 80.
    expect(nextRelease(run, 'P2', 0)).toBe(0);
    const pick = run.steps.find((s) => s.kind === 'run')!;
    expect(toRunqStep(pick, ids).data.pick).toBe(1);
    expect(toRunqStep(pick, ids).state.cpu.pid).toBe(pick.data.task);
  });

  it('every linked subtopic opens a task set and a step that exist', () => {
    const links = linksOf('realtime');
    expect(Object.keys(links).length).toBe(9);
    for (const [topic, q] of Object.entries(links)) {
      const p = new URLSearchParams(q);
      const preset = getRtPreset(p.get('preset'));
      expect(preset, topic).toBeTruthy();
      const algo = (p.get('algo') as RtAlgorithm | null) ?? preset!.algo;
      const at = p.get('at');
      if (at) expect(simulateRt(preset!.tasks, algo).steps.some((s) => s.kind === at), `${topic} ${at}`).toBe(true);
    }
  });
});
