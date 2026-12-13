import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SegmentationLab from '@/labs/segmentation/SegmentationLab';
import { runSegmentation, type SegScenario } from '@/simulations/memory/segmentation';
import { linksOf } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/segmentation${query}`]}>
        <SegmentationLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Segmentation lab', () => {
  it('opens on the textbook example at access 1', () => {
    renderLab();
    expect(screen.getByText('ACCESS 1 OF 3')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Textbook', checked: true })).toBeTruthy();
    expect(screen.getAllByText('Logical address (s = 2, d = 53)').length).toBeGreaterThan(0);
  });

  it('the textbook result is the engine’s physical address (4300 + 53 = 4353)', () => {
    const steps = runSegmentation('textbook');
    const acc = steps.find((s) => s.kind === 'access' && s.lookup === 0)!;
    renderLab('?os=textbook&at=access&lookup=0');
    expect(within(row('Physical address')).getByText(String(acc.physical))).toBeTruthy();
    const box = screen.getByRole('group', { name: 'Check and add' });
    expect(within(box).getByText('4300 + 53 = 4353')).toBeTruthy();
  });

  it('the out-of-segment offset shows the trap', () => {
    renderLab('?os=textbook&at=trap');
    expect(within(row('Physical address')).getByText('trap')).toBeTruthy();
    expect(screen.getByText('trap: outside the segment')).toBeTruthy();
  });

  it('a second DS access on Linux uses the register copy and walks the engine’s page tables', () => {
    const steps = runSegmentation('linux');
    const walks = steps.filter((s) => s.lookup === 1 && s.kind === 'walk');
    renderLab('?os=linux&at=access&lookup=1');
    expect(screen.getByText(/kept in the segment register/)).toBeTruthy();
    const box = screen.getByRole('group', { name: 'Check and add' });
    for (const w of walks) expect(within(box).getByText(new RegExp(`^${w.walk!.level}\\[`))).toBeTruthy();
    expect(within(row('Memory reads')).getByText(String(walks.length))).toBeTruthy();
  });

  it('switching to Windows re-runs the engine with PAE (three reads per walk)', () => {
    renderLab('?os=linux');
    fireEvent.click(screen.getByRole('radio', { name: 'Windows x86' }));
    expect(screen.getByRole('radio', { name: 'Windows x86', checked: true })).toBeTruthy();
    expect(screen.getByText(/Windows 8 and later need PAE/)).toBeTruthy();
    expect(runSegmentation('windows').filter((s) => s.lookup === 1 && s.kind === 'walk')).toHaveLength(3);
  });

  it('both linked subtopics open a step that exists', () => {
    const links = linksOf('segmentation');
    expect(Object.keys(links)).toHaveLength(2);
    for (const q of Object.values(links)) {
      const p = new URLSearchParams(q);
      const steps = runSegmentation(p.get('os') as SegScenario);
      const at = p.get('at');
      if (at) expect(steps.some((s) => s.kind === at && s.lookup === Number(p.get('lookup')))).toBe(true);
    }
  });
});
