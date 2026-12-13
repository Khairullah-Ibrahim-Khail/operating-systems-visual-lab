import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SchedulingLab, { LAB_ALGOS } from '@/labs/scheduling/SchedulingLab';
import { getPreset } from '@/labs/cpu-scheduling/presets';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { validateCpuInput } from '@/simulations/cpu-scheduling/validate';
import { DEFAULT_CONFIG, osOf, type CpuAlgorithm, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import { linksOf } from '@/curriculum/labLinks';
import { METRICS } from '@/labs/cpu-scheduling/explorer/MetricsView';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/scheduling${query}`]}>
        <SchedulingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** Run the engine the way the lab does, independently of the view. */
function run(algo: CpuAlgorithm, presetId: string, aging = 0) {
  const p = getPreset(presetId)!;
  const config: SchedulerConfig = { ...DEFAULT_CONFIG, ...p.config, algorithm: algo };
  if (aging > 0) config.agingInterval = aging;
  const v = validateCpuInput(p.processes.map((x) => ({ ...x })), config);
  if (!v.ok) throw new Error('invalid preset');
  return simulateCpu(v.value.processes, v.value.config);
}

describe('CPU scheduling lab (3D)', () => {
  it('opens on the textbook system at the first event', () => {
    renderLab();
    expect(screen.getByRole('radio', { name: 'Textbook', checked: true })).toBeTruthy();
    expect(screen.getAllByText('Event').length).toBeGreaterThan(0);
  });

  it('at a decision, Detail A lists the engine’s candidates and the queue it keeps', () => {
    const sim = run('eevdf', 'linux-desktop');
    const i = sim.trace.findIndex((s) => s.kind === 'select');
    const step = sim.trace[i];
    renderLab('?os=linux&algo=eevdf&preset=linux-desktop&at=select');
    const box = screen.getByRole('group', { name: 'The run queue, head first' });
    const queued = step.state.readyQueues.flat();
    for (const id of queued) expect(within(box).getByText(id)).toBeTruthy();
    expect(screen.getAllByText(String(step.data.pid)).length).toBeGreaterThan(0);
  });

  it('the results table fills only with processes the engine has finished', () => {
    const sim = run('rr', 'rr-textbook');
    const last = sim.trace[sim.trace.length - 1];
    renderLab('?os=textbook&algo=rr&preset=rr-textbook&at=exit');
    // At the first exit only one process is done, so the averages wait.
    expect(screen.getByText(/Averages appear when every process has finished \(1 of/)).toBeTruthy();
    expect(Object.keys(last.state.finished).length).toBe(sim.result.processes.length);
  });

  it('switching to Windows re-runs the engine with the Windows dispatcher', () => {
    renderLab();
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect(screen.getByRole('radio', { name: 'Windows', checked: true })).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Algorithm' }) as HTMLSelectElement).value).toBe('win-priority');
  });

  it('the Measures view shows the engine’s waiting time for every process at the end', () => {
    const sim = run('fcfs', 'convoy');
    renderLab('?os=textbook&view=measures&algo=fcfs&preset=convoy&metric=waiting&at=end');
    const box = screen.getByRole('group', { name: 'Measures' });
    // Silberschatz convoy: P1 24, P2 3, P3 3 arriving at 0 → waiting 0, 24, 27 (average 17).
    expect(sim.result.processes.map((p) => p.waiting)).toEqual([0, 24, 27]);
    for (const p of sim.result.processes) expect(within(box).getAllByText(String(p.waiting)).length).toBeGreaterThan(0);
    expect(within(box).getAllByText('17').length).toBeGreaterThan(0);
  });

  it('every linked subtopic opens an algorithm, workload and step that exist', () => {
    const links = linksOf('scheduling');
    expect(Object.keys(links).length).toBe(32);
    for (const [topic, q] of Object.entries(links)) {
      const p = new URLSearchParams(q);
      const algo = p.get('algo') as CpuAlgorithm;
      expect(LAB_ALGOS[osOf(algo)], topic).toContain(algo);
      expect(getPreset(p.get('preset')), topic).toBeTruthy();
      const at = p.get('at');
      if (at && at !== 'end') expect(run(algo, p.get('preset')!, Number(p.get('aging')) || 0).trace.some((s) => s.kind === at), `${topic} ${at}`).toBe(true);
      const metric = p.get('metric');
      if (metric) expect(METRICS as readonly string[], topic).toContain(metric);
    }
  });
});
