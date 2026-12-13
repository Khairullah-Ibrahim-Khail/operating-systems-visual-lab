import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import BindingLab from '@/labs/binding/BindingLab';
import { runBinding } from '@/simulations/memory/relocation';
import { labLink, linksOf } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/binding${query}`]}>
        <BindingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const row = (label: string) => screen.getByText(label).parentElement!;
const hex = (a: number) => `0x${a.toString(16).toUpperCase().padStart(4, '0')}`;

describe('Address binding lab', () => {
  it('opens on execution-time binding at the first step: build the program', () => {
    renderLab();
    expect(screen.getByText('STEP 1 OF 8')).toBeTruthy();
    expect(screen.getAllByText('Build the program').length).toBeGreaterThan(0);
    expect(screen.getByRole('radio', { name: 'Execution', checked: true })).toBeTruthy();
  });

  it('the first access shows the engine’s logical → physical address and the base/limit path', () => {
    const s = runBinding('exec').find((x) => x.kind === 'exec' && x.physical !== null)!;
    renderLab('?mode=exec&at=exec');
    expect(within(row('Address used')).getByText(`${hex(s.logical!)} → ${hex(s.physical!)}`)).toBeTruthy();
    expect(within(row('Registers')).getByText(`base ${hex(s.state.regs!.base)} · limit ${hex(s.state.regs!.limit)}`)).toBeTruthy();
    const path = screen.getByRole('group', { name: 'Where the address goes' });
    expect(within(path).getByText(`RAM @${hex(s.physical!)}`)).toBeTruthy();
  });

  it('load-time binding shows the patched field from the engine', () => {
    const s = runBinding('load').find((x) => x.kind === 'patch')!;
    renderLab('?mode=load&at=patch');
    expect(screen.getByRole('tab', { name: 'Load', selected: true })).toBeTruthy();
    expect(within(row('Address in the code')).getByText(hex(s.state.fields[0]))).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`${hex(s.patch!.from)} \\+ ${hex(s.patch!.to - s.patch!.from)}`)).length).toBeGreaterThan(0);
  });

  it('the limit register traps the bug; compile-time binding lets it hit J2', () => {
    renderLab('?mode=exec&at=trap');
    expect(screen.getByText('trap: addressing error')).toBeTruthy();
    const c = runBinding('compile').find((x) => x.kind === 'corrupt')!;
    renderLab('?mode=compile&at=corrupt');
    expect(screen.getByText(`${c.state.corrupted}’s memory is overwritten!`)).toBeTruthy();
  });

  it('the comparison table matches the engine for all three binding times', () => {
    renderLab();
    const table = screen.getByRole('table', { name: 'The same story with each binding time' });
    for (const [m, name] of [
      ['compile', 'Compile'],
      ['load', 'Load'],
      ['exec', 'Execution'],
    ] as const) {
      const back = runBinding(m).find((x) => x.kind === 'swapIn')!;
      const tr = within(table).getByText(name).closest('tr')!;
      expect(within(tr).getByText(hex(back.at!))).toBeTruthy();
    }
  });

  it('switching the binding time re-runs the engine', () => {
    renderLab('?mode=exec&at=swapIn');
    fireEvent.click(screen.getByRole('radio', { name: 'Compile' }));
    expect(screen.getByRole('radio', { name: 'Compile', checked: true })).toBeTruthy();
    expect(screen.getByText(/The compiler writes real addresses into the code/)).toBeTruthy();
  });

  it('every binding subtopic opens a step that exists', () => {
    const links = linksOf('binding');
    expect(Object.keys(links)).toHaveLength(10);
    for (const [topic, q] of Object.entries(links)) {
      expect(labLink('binding', topic)).toBe(`/lab/binding?${q}`);
      const p = new URLSearchParams(q);
      const steps = runBinding(p.get('mode') as 'compile' | 'load' | 'exec');
      expect(steps.some((x) => x.kind === p.get('at'))).toBe(true);
    }
  });
});
