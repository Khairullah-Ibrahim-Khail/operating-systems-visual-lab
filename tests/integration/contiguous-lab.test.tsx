import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ContiguousLab from '@/labs/contiguous/ContiguousLab';
import { CT_SCENARIOS, runContiguous } from '@/simulations/memory/contiguous';
import type { FitAlgo } from '@/simulations/memory/allocation';
import { labLink } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/contiguous${query}`]}>
        <ContiguousLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const stepsOf = (id: string, algo: FitAlgo) => runContiguous(CT_SCENARIOS.find((s) => s.id === id)!, algo);
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Contiguous allocation lab', () => {
  it('opens on the textbook memory with first fit: P1 asks for 212 KB', () => {
    renderLab();
    expect(screen.getByText('OPERATION 1 OF 6')).toBeTruthy();
    expect(screen.getAllByText('P1 asks for 212 KB').length).toBeGreaterThan(0);
    expect(screen.getByRole('radio', { name: 'First', checked: true })).toBeTruthy();
  });

  it('the base/limit check shows the engine’s registers and the added address', () => {
    const steps = stepsOf('textbook', 'first');
    const i = steps.findIndex((s) => s.kind === 'check');
    renderLab(`?scenario=textbook&fit=first&step=${i + 1}`);
    const s = steps[i];
    expect(screen.getByRole('tab', { name: 'Load', selected: true })).toBeTruthy();
    expect(within(row('Registers')).getByText(`base ${s.regs!.base} · limit ${s.regs!.limit}`)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`${s.check!.logical} \\+ ${s.regs!.base} = `)).length).toBeGreaterThan(0);
  });

  it('a failed request shows the free total, the holes and the largest hole from the engine', () => {
    const steps = stepsOf('textbook', 'first');
    renderLab('?scenario=textbook&fit=first&at=fail');
    const f = steps.find((s) => s.kind === 'fail')!;
    expect(within(row('Free memory')).getByText(`${f.stats.freeTotal} KB in ${f.stats.holes} holes (largest ${f.stats.largestHole})`)).toBeTruthy();
    expect(screen.getAllByText(/external fragmentation/).length).toBeGreaterThan(0);
  });

  it('the comparison table matches the engine for all four rules', () => {
    renderLab();
    const table = screen.getByRole('table', { name: 'All four fit rules on this scenario' });
    for (const [a, name] of [
      ['first', 'First'],
      ['best', 'Best'],
      ['worst', 'Worst'],
      ['next', 'Next'],
    ] as const) {
      const end = stepsOf('textbook', a).at(-1)!;
      const tr = within(table).getByText(name).closest('tr')!;
      const cells = within(tr).getAllByRole('cell').map((c) => c.textContent);
      expect(cells.slice(1, 4)).toEqual([String(end.stats.placed), String(end.stats.failed), String(end.stats.holes)]);
    }
  });

  it('switching to best fit re-runs the engine: every hole is examined', () => {
    renderLab('?scenario=textbook&fit=first&at=examine');
    fireEvent.click(screen.getByRole('radio', { name: 'Best' }));
    expect(screen.getByRole('radio', { name: 'Best', checked: true })).toBeTruthy();
    expect(screen.getByText('Take the smallest hole that is big enough.')).toBeTruthy();
  });

  it('every linked topic opens at a step that exists', () => {
    for (const t of ['contiguous', 'fixed-partitioning', 'variable-partitioning', 'first-fit', 'best-fit', 'worst-fit', 'next-fit', 'internal-fragmentation', 'external-fragmentation', 'compaction']) {
      const q = new URLSearchParams(labLink('contiguous', `m08-${t}`).split('?')[1]);
      const steps = stepsOf(q.get('scenario')!, q.get('fit') as FitAlgo);
      const at = q.get('at');
      const who = q.get('p');
      expect(at === null || steps.some((s) => s.kind === at && (!who || s.p === who)), t).toBe(true);
    }
  });
});
