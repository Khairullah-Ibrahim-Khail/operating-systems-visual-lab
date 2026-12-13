import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ProcLab3D, { phaseOf, statOf } from '@/labs/process/ProcLab3D';
import { SCENARIOS } from '@/labs/process/scenarios';
import { memRows, treeLayouts } from '@/labs/process/procLayout';
import { runScenario } from '@/simulations/process/engine';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/process-lifecycle${q}`]}>
        <ProcLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const stepsOf = (id: string) => {
  const s = SCENARIOS.find((x) => x.id === id)!;
  return runScenario(s.model, s.initial, s.script).steps;
};

describe('Process lab (3D)', () => {
  it('opens fork → exec → wait at the fork, in Linux words', () => {
    renderLab('?scenario=fork-exec-wait');
    expect(screen.getByText(`STEP 1 OF ${stepsOf('fork-exec-wait').length}`)).toBeTruthy();
    expect(screen.getAllByText('fork()').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/copy-on-write/).length).toBeGreaterThan(0);
  });

  it('the zombie step: ps shows Z and <defunct>, as on a real Linux system', async () => {
    const steps = stepsOf('zombie');
    const i = steps.findIndex((s) => s.kind === 'exit');
    renderLab('?scenario=zombie&at=exit&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 1} OF ${steps.length}`)).toBeTruthy();
    const ps = screen.getByRole('table', { name: 'ps -o pid,ppid,stat,comm' });
    const child = within(ps).getByText('bash <defunct>').closest('tr')!;
    expect(within(child).getByText('Z')).toBeTruthy();
    // The parent is sleeping (busy in sleep(), not in wait()).
    const parent = within(ps).getByText('100', { selector: 'td:first-child' }).closest('tr')!;
    expect(within(parent).getByText('S')).toBeTruthy();
  });

  it('Windows: CreateProcess, no fork; Task Manager hides an ended process held by a handle', async () => {
    renderLab('?scenario=create-wait&at=exit&freeze=0.5');
    const steps = stepsOf('create-wait');
    const i = steps.findIndex((s) => s.kind === 'exit');
    expect(steps[i].procs.find((p) => p.pid === 1204)!.state).toBe('terminated');
    expect(await screen.findByText(`STEP ${i + 1} OF ${steps.length}`)).toBeTruthy();
    const tm = screen.getByRole('table', { name: 'Task Manager · Details' });
    expect(within(tm).queryByText('notepad.exe')).toBeNull();
    expect(within(tm).getByText('cmd.exe')).toBeTruthy();
  });

  it('switching the model to Windows opens a Windows scenario', () => {
    renderLab('?scenario=fork-exec-wait');
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect(screen.getAllByText('CreateProcess()').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Windows has no fork/).length).toBeGreaterThan(0);
  });

  it('ps STAT letters follow the Linux states: R running or ready, S sleeping, Z zombie', () => {
    const p = { pid: 1, ppid: 0, image: 'x', memory: { text: '', data: '', heap: '', stack: '' }, handles: [], born: 0 };
    expect(statOf({ ...p, state: 'running' })).toBe('R');
    expect(statOf({ ...p, state: 'ready' })).toBe('R');
    expect(statOf({ ...p, state: 'waiting' })).toBe('S');
    expect(statOf({ ...p, state: 'zombie' })).toBe('Z');
  });

  it('every event belongs to exactly one phase, and each scenario creates or runs something', () => {
    for (const sc of SCENARIOS) {
      const steps = stepsOf(sc.id);
      const phases = new Set(steps.map((s) => phaseOf(s.kind)));
      expect(phases.size, sc.id).toBeGreaterThan(1);
    }
  });

  it('tree: fork(); fork(); gives bash two children and one grandchild (4 bash processes)', () => {
    const steps = stepsOf('fork-twice');
    const { at, dims } = treeLayouts(steps);
    const last = at[at.length - 1];
    // systemd (g0) → bash 100 (g1) → 101, 102 (g2) → 103 (g3, child of 101).
    expect(last.get(1)!.g).toBe(0);
    expect(last.get(100)!.g).toBe(1);
    expect(last.get(101)!.g).toBe(2);
    expect(last.get(102)!.g).toBe(2);
    expect(last.get(103)!.g).toBe(3);
    expect(dims.gens).toBe(4);
    // One row per leaf: 103 (under 101) and 102.
    expect(dims.slots).toBe(2);
    expect(steps[steps.length - 1].procs.filter((p) => p.image === 'bash')).toHaveLength(4);
  });

  it('tree: an orphan moves under init in Linux, but keeps its place in Windows', () => {
    const lin = treeLayouts(stepsOf('orphan'));
    const after = lin.at[stepsOf('orphan').findIndex((s) => s.kind === 'reparent')];
    expect(after.get(101)!.g).toBe(1);
    const win = treeLayouts(stepsOf('no-reparent'));
    expect(win.at[win.at.length - 1].get(1204)!.g).toBe(2);
  });

  it('memory rows: one per process of the run, in order of creation, never reused', () => {
    const { rowOf, rows } = memRows(stepsOf('fork-twice'));
    expect(rows).toBe(5);
    expect(rowOf).toEqual({ 1: 0, 100: 1, 101: 2, 102: 3, 103: 4 });
  });

  it('every process topic opens a real scenario at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'process-lifecycle');
    expect(topics.length).toBeGreaterThan(10);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('process-lifecycle', t.id).split('?')[1]);
      const sc = SCENARIOS.find((s) => s.id === q.get('scenario'));
      expect(sc, t.id).toBeTruthy();
      const at = q.get('at');
      if (at) expect(stepsOf(sc!.id).some((s) => s.kind === at), `${t.id} at=${at}`).toBe(true);
    }
  });
});
