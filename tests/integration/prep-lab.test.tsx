import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import PrepLab3D from '@/labs/disk/PrepLab3D';
import { runPrep, type BadMethod, type PrepOs, type PrepStory, type SwapKind } from '@/simulations/disk/prep';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/prep${q}`]}>
        <PrepLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Disk preparation lab (3D)', () => {
  it('bad blocks: the comparison of sparing and slipping (hand-worked: 15 vs 4 sector times of 0.694 ms)', async () => {
    renderLab('?story=bad&method=spare');
    const t = await screen.findByRole('table', { name: 'Reading notes.txt after the repair' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(rows).toEqual([
      ['Its sectors', '4, 11, 6', '4, 6, 7'],
      ['Read time', '10.42 ms', '2.78 ms'],
      ['Sectors copied', '0', '5'],
    ]);
  });

  it('sparing: the sector map shows LBA 16 in the spare sector and ✕ in sector 5 of track 1', async () => {
    renderLab('?story=bad&method=spare&at=spare');
    expect((await screen.findAllByText('Sector sparing')).length).toBeGreaterThan(0);
    const grid = screen.getByRole('table', { name: 'A · Every sector, track by track' });
    const track1 = within(grid).getAllByRole('row')[2];
    expect(Array.from(track1.children).map((c) => c.textContent)).toEqual(['Track 1', '11', '12', '13', '14', '15', '✕', '17', '18', '19', '20', '21', '16']);
  });

  it('formatting (Linux): the MBR partition table, from the engine', async () => {
    renderLab('?story=format&os=linux&at=done');
    expect((await screen.findAllByText('The result')).length).toBeGreaterThan(0);
    const t = screen.getByRole('table', { name: 'The partition table (MBR)' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(rows).toEqual([
      ['1', '0x83 Linux', '1', '43', 'ext4'],
      ['2', '0x82 Linux swap', '44', '22', 'swap'],
    ]);
  });

  it('swap partition: page A goes to slot 1, LBA 45', async () => {
    renderLab('?story=swap&swap=part&at=pageOut');
    expect((await screen.findAllByText('Page A out')).length).toBeGreaterThan(0);
    const t = screen.getByRole('table', { name: 'The swap slots' });
    const rows = within(t).getAllByRole('row').slice(1, 3).map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(rows).toEqual([
      ['0', '44', 'swap header'],
      ['1', '45', 'page A'],
    ]);
  });

  it('the formatting, bad-block and swap topics open a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'prep');
    expect(topics.map((t) => t.id).sort()).toEqual(['m12-bad-blocks', 'm12-formatting', 'm12-swap-space']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('prep', t.id).split('?')[1]);
      const run = runPrep(q.get('story') as PrepStory, { os: (q.get('os') ?? 'linux') as PrepOs, method: (q.get('method') ?? 'spare') as BadMethod, swap: (q.get('swap') ?? 'part') as SwapKind });
      expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
