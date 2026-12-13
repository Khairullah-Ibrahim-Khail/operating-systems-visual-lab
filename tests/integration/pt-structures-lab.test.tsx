import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import PtStructLab from '@/labs/ptstruct/PtStructLab';
import { STRUCTURES, runStructure } from '@/simulations/memory/ptstruct';
import { linksOf } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/pt-structures${query}`]}>
        <PtStructLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Page-table structures lab', () => {
  it('opens on the two-level table at lookup 1', () => {
    renderLab();
    expect(screen.getByText('LOOKUP 1 OF 4')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Two-level', checked: true })).toBeTruthy();
    expect(screen.getAllByText('P1 uses address 0x08048A10').length).toBeGreaterThan(0);
  });

  it('the inverted collision shows the engine’s chain of reads', () => {
    const r = runStructure('inverted');
    const reads = r.steps.filter((s) => s.lookup === 2 && s.kind === 'read').map((s) => s.read!.entry);
    const last = r.steps.findIndex((s) => s.lookup === 2 && s.kind === 'read' && s.read!.result === 'match');
    renderLab(`?table=inverted&at=access&lookup=2`);
    const box = screen.getByRole('group', { name: 'Entries read' });
    for (const e of reads) expect(within(box).getByText(e)).toBeTruthy();
    expect(within(row('Table reads')).getByText(String(r.steps[last].reads))).toBeTruthy();
  });

  it('the comparison table shows each structure’s RAM and reads from the engine', () => {
    renderLab();
    const table = screen.getByRole('table', { name: 'The same four lookups with each table' });
    for (const [st, name] of [
      ['linear', 'Single'],
      ['twoLevel', 'Two-level'],
      ['hashed', 'Hashed'],
      ['inverted', 'Inverted'],
    ] as const) {
      const r = runStructure(st);
      const tr = within(table).getByText(name).closest('tr')!;
      expect(within(tr).getByText(r.readsPer.join(' · '))).toBeTruthy();
    }
    expect(STRUCTURES).toHaveLength(4);
  });

  it('switching the table re-runs the engine', () => {
    renderLab('?table=twoLevel');
    fireEvent.click(screen.getByRole('radio', { name: 'Hashed' }));
    expect(screen.getByRole('radio', { name: 'Hashed', checked: true })).toBeTruthy();
    expect(screen.getByText(/PowerPC and IBM POWER CPUs have a hashed page table/)).toBeTruthy();
  });

  it('both linked subtopics open a step that exists', () => {
    const links = linksOf('pt-structures');
    expect(Object.keys(links)).toHaveLength(2);
    for (const q of Object.values(links)) {
      const p = new URLSearchParams(q);
      const r = runStructure(p.get('table') as 'hashed' | 'inverted');
      expect(r.steps.some((s) => s.kind === p.get('at') && s.lookup === Number(p.get('lookup')))).toBe(true);
    }
  });
});
