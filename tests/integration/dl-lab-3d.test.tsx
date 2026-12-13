import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import DeadlockLab3D, { edgesOf, holdersOf, ragPhase } from '@/labs/deadlock/DeadlockLab3D';
import { DL_SCENARIOS, bankerSteps, ragSteps } from '@/labs/deadlock/scenarios';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/deadlocks${q}`]}>
        <DeadlockLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rag = (id: string) => {
  const sc = DL_SCENARIOS.find((s) => s.id === id)!;
  if (sc.kind !== 'rag') throw new Error(id);
  return ragSteps(sc);
};

describe('Deadlock lab (3D)', () => {
  it('the circle P1 → R2 → P2 → R1 → P1: every edge of it is drawn red, and the kernel tables agree', async () => {
    const st = rag('deadlock');
    const i = st.findIndex((s) => s.kind === 'stall');
    expect(st[i].deadlocked).toEqual(['P1', 'P2']);
    const edges = edgesOf(st[i]);
    expect(edges).toHaveLength(4);
    expect(edges.every((e) => e.hot === 'deadlock')).toBe(true);
    renderLab('?scenario=deadlock&at=stall&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    const procs = screen.getByRole('table', { name: 'Processes' });
    expect(within(within(procs).getByText('P1').closest('tr')!).getByText('R2')).toBeTruthy();
    expect(screen.getByText('All four hold: DEADLOCK')).toBeTruthy();
  });

  it('interactive recovery: detection, then aborting P2 lets P1 finish', async () => {
    const st = rag('deadlock');
    renderLab(`?scenario=deadlock&step=${st.length + 1}&freeze=0.5`);
    expect(await screen.findByText(`STEP ${st.length + 1} OF ${st.length + 1}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run deadlock detection' }));
    expect(await screen.findByText(`STEP ${st.length + 2} OF ${st.length + 2}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abort P2' }));
    expect(await screen.findByText(`STEP ${st.length + 3} OF ${st.length + 4}`)).toBeTruthy();
    expect(screen.getAllByText(/aborts P2/).length).toBeGreaterThan(0);
  });

  it('a cycle with two instances is not a deadlock (Silberschatz Fig. 8.10): amber, not red', () => {
    const st = rag('cycle-no-deadlock');
    const withCycle = st.find((s) => s.cycle.length)!;
    expect(withCycle.deadlocked).toEqual([]);
    const hot = edgesOf(withCycle).filter((e) => e.hot);
    expect(hot.length).toBeGreaterThan(0);
    expect(hot.every((e) => e.hot === 'cycle')).toBe(true);
  });

  it('instances are coloured by their holders, free ones last', () => {
    const st = rag('cycle-no-deadlock');
    const s = st[1].state; // P2 and P3 each hold one R1
    expect(holdersOf(s, 'R1', 2)).toEqual(['P2', 'P3']);
    expect(holdersOf(st[0].state, 'R1', 2)).toEqual(['P2', null]);
    expect(ragPhase(st[0])).toBe('request');
  });

  it("Banker's safety check reaches the textbook's safe state", async () => {
    const sc = DL_SCENARIOS.find((s) => s.id === 'banker-safety')!;
    if (sc.kind !== 'banker') throw new Error();
    const steps = bankerSteps(sc);
    expect(steps[steps.length - 1].kind === 'safety' && steps[steps.length - 1]).toMatchObject({ s: { kind: 'safe' } });
    renderLab(`?scenario=banker-safety&step=${steps.length + 1}&freeze=0.5`);
    expect(await screen.findByText(`STEP ${steps.length + 1} OF ${steps.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText('Safe state').length).toBeGreaterThan(0);
    // Available (3, 3, 2) from Silberschatz §8.6.3.3.
    expect(screen.getAllByText(/\(3, 3, 2\)/).length).toBeGreaterThan(0);
  });

  it('every deadlock topic opens a real scenario at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'deadlocks');
    expect(topics.length).toBeGreaterThan(10);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('deadlocks', t.id).split('?')[1]);
      const sc = DL_SCENARIOS.find((s) => s.id === q.get('scenario'));
      expect(sc, t.id).toBeTruthy();
      const at = q.get('at');
      if (at) expect(rag(sc!.id).some((s) => s.kind === at), `${t.id} at=${at}`).toBe(true);
    }
  });
});
