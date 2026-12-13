import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SsdLab3D from '@/labs/disk/SsdLab3D';
import { runSsd } from '@/simulations/disk/ssd';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/ssd${q}`]}>
        <SsdLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('SSD lab (3D)', () => {
  it('the comparison table: with and without TRIM', async () => {
    renderLab('?trim=1');
    const t = await screen.findByRole('table', { name: 'The same files, with and without TRIM' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => Array.from(r.children).map((c) => c.textContent));
    // Hand-worked: TRIM on: 24 programs × 500 µs + 2 erases × 3 ms = 18 ms.
    // TRIM off: 28 programs × 500 µs + 4 page reads × 50 µs + 3 erases × 3 ms = 23.2 ms.
    expect(rows).toEqual([
      ['Pages the computer wrote', '24', '24'],
      ['Pages the flash wrote', '24', '28'],
      ['Copies by the SSD', '0', '4'],
      ['Blocks erased', '2', '3'],
      ['Write amplification', '1.00', '1.17'],
      ['Flash busy', '18 ms', '23.2 ms'],
    ]);
  });

  it('without TRIM, the first garbage collection picks block 0 (2 valid, 2 old)', async () => {
    renderLab('?trim=0&at=gcStart');
    expect((await screen.findAllByText('Garbage collection')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('It picks block 0, the block with the fewest valid pages (2 valid, 2 old)');
    const t = screen.getByRole('table', { name: 'A · What garbage collection sees' });
    expect(within(t).getAllByRole('row')[1].textContent).toBe('Block 0 · cleaning2200');
  });

  it('without TRIM, the SSD copies a page of the deleted file B', async () => {
    renderLab('?trim=0&at=copy');
    expect((await screen.findAllByText('Copy LBA 4')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('But file B was deleted!');
  });

  it('with TRIM, deleting B marks its 4 pages old at once', async () => {
    renderLab('?trim=1&at=trim');
    expect((await screen.findAllByText('File B deleted: TRIM')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('marks their 4 pages old at once');
  });

  it('the SSD topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'ssd');
    expect(topics.map((t) => t.id)).toEqual(['m12-ssds']);
    const q = new URLSearchParams(labLink('ssd', 'm12-ssds').split('?')[1]);
    expect(runSsd(q.get('trim') !== '0').some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
