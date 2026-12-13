import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import KallocLab from '@/labs/kalloc/KallocLab';
import { runAllocators } from '@/simulations/memory/allocators';
import { linksOf } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/kernel-alloc${query}`]}>
        <KallocLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Kernel memory allocation lab', () => {
  it('opens on Linux at request 1 with the real kernel call', () => {
    renderLab();
    expect(screen.getByText('REQUEST 1 OF 18')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Linux', checked: true })).toBeTruthy();
    expect(screen.getAllByText('alloc_pages(GFP_KERNEL, 0)').length).toBeGreaterThan(0);
  });

  it('after the first split Detail A shows the engine’s free_area lists', () => {
    const steps = runAllocators('linux');
    const alloc = steps.find((s) => s.kind === 'alloc')!;
    renderLab('?os=linux&at=alloc');
    const box = screen.getByRole('group', { name: 'free_area' });
    for (const list of alloc.freeArea) for (const b of list) expect(within(box).getByText(`page ${b}`)).toBeTruthy();
    expect(within(row('Free pages')).getByText('15 / 16')).toBeTruthy();
  });

  it('Windows shows the zeroed list and VS pages, and never splits', () => {
    renderLab('?os=windows&at=objAlloc');
    expect(screen.getByRole('group', { name: 'Zeroed list' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'VS pages' })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'The same 18 kernel calls' });
    const tr = within(table).getByText('Windows').closest('tr')!;
    expect(within(tr).getByText('0')).toBeTruthy();
    expect(within(tr).getByText('2')).toBeTruthy();
  });

  it('switching the system re-runs the engine', () => {
    renderLab('?os=linux');
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect(screen.getByRole('radio', { name: 'Windows', checked: true })).toBeTruthy();
    expect(screen.getAllByText(/MmAllocatePagesForMdl/).length).toBeGreaterThan(0);
  });

  it('the linked subtopic opens a step that exists', () => {
    const links = linksOf('kernel-alloc');
    expect(Object.keys(links)).toEqual(['m08-buddy-slab']);
    const p = new URLSearchParams(links['m08-buddy-slab']);
    expect(runAllocators(p.get('os') as 'linux').some((s) => s.kind === p.get('at'))).toBe(true);
  });
});
