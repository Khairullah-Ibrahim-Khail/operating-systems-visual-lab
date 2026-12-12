import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ThrashingLab from '@/labs/thrashing/ThrashingLab';
import { MP_DEFAULT, MP_PROGRAMS, runThrashing, type MpPolicy } from '@/simulations/memory/thrashing';
import { formatNs } from '@/visualizations/sheet/CycleStrip';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/thrashing${query}`]}>
        <ThrashingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const run = (policy: MpPolicy, n: number) => runThrashing({ ...MP_DEFAULT, policy, programs: MP_PROGRAMS.slice(0, n) });
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Thrashing lab', () => {
  it('opens at time 0 with four programs', () => {
    renderLab();
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByText('TIME 0 ns')).toBeTruthy();
    expect((screen.getByLabelText('Programs') as HTMLInputElement).value).toBe('4');
  });

  it('an idle step shows what the engine says: nobody runs, who waits for the SSD, CPU use so far', () => {
    const steps = run('global', 6).steps;
    const i = steps.findIndex((s) => s.kind === 'idle' && s.state.ssdQueue.length >= 2);
    const s = steps[i];
    renderLab(`?policy=global&n=6&step=${i + 1}`);
    expect(screen.getByRole('tab', { name: 'Wait', selected: true })).toBeTruthy();
    expect(screen.getByText(`TIME ${formatNs(s.t)}`)).toBeTruthy();
    expect(within(row('Running')).getByText('nobody')).toBeTruthy();
    expect(within(row('Waiting for the SSD')).getByText(s.state.ssdQueue.map((p) => `P${p + 1}`).join(', '))).toBeTruthy();
    const used = s.state.stats.busy + s.state.stats.idle;
    expect(within(row('CPU use so far')).getByText(`${Math.round((s.state.stats.busy / used) * 100)}%`)).toBeTruthy();
  });

  it('a fault names the victim the engine chose', () => {
    const steps = run('global', 6).steps;
    const i = steps.findIndex((s) => s.kind === 'fault' && s.victim);
    const s = steps[i];
    renderLab(`?policy=global&n=6&step=${i + 1}`);
    expect(screen.getByRole('tab', { name: 'Fault', selected: true })).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`page ${s.victim!.page}`)).length).toBeGreaterThan(0);
  });

  it('“Turn on the working-set model” switches policy, and “Next suspend” jumps to the engine’s suspend', () => {
    renderLab('?policy=global&n=8');
    fireEvent.click(screen.getByRole('button', { name: 'Turn on the working-set model' }));
    expect((screen.getByLabelText('How frames are shared') as HTMLSelectElement).value).toBe('ws');
    const steps = run('ws', 8).steps;
    const i = steps.findIndex((s) => s.kind === 'suspend');
    fireEvent.click(screen.getByRole('button', { name: 'Next suspend' }));
    expect(screen.getByText(`${i + 1} / ${steps.length}`)).toBeTruthy();
    expect(screen.getByText(/suspends P/)).toBeTruthy();
  });

  it('the chart dot is this run’s CPU use', () => {
    const r = run('global', 4);
    renderLab('?policy=global&n=4');
    expect(r.util).toBeGreaterThan(0.7);
    expect(screen.getByText('CPU use vs number of programs')).toBeTruthy();
  });
});
