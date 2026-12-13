import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import BufLab3D from '@/labs/io/BufLab3D';
import { runBuffering, type BufMode } from '@/simulations/io/buffering';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/buffering${q}`]}>
        <BufLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Buffering and caching lab (3D)', () => {
  it('the comparison table shows the hand-worked totals for 4 blocks', async () => {
    renderLab('?mode=single');
    const t = await screen.findByRole('table', { name: 'The same 4 blocks, each way' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // T = 100, M = 20, C = 80 µs. None 4·180 = 720 (SSD 400/720 = 56%); single 560 (71%); double and ring 500 (80%);
    // cached 4·100 = 400 with no SSD read.
    expect(rows).toEqual(['None720 µs4056%', 'Single560 µs4471%', 'Double500 µs4480%', 'Ring500 µs4480%', 'Cached400 µs040%']);
  });

  it('single buffer: P1 first waits 100 µs for block 0', async () => {
    renderLab('?mode=single&at=wait');
    expect(await screen.findByText('P1 has to wait')).toBeTruthy();
    expect(document.body.textContent).toContain('P1 needs block 0, but it is not ready yet. P1 waits 100 µs and does nothing.');
  });

  it('double buffering: while P1 works on block 0, the SSD already reads block 1 into buffer 1', async () => {
    renderLab('?mode=double&at=compute');
    expect(await screen.findByText('P1 works on the block')).toBeTruthy();
    expect(document.body.textContent).toContain('At the same time the SSD is reading block 1 into buffer 1.');
    expect(document.body.textContent).toContain('4·100 + 20 + 80 = 500 µs');
  });

  it('the Buffering and Caching topics open a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'buffering');
    expect(topics.map((t) => t.id)).toEqual(['m11-buffering', 'm11-caching']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('buffering', t.id).split('?')[1]);
      expect(runBuffering(q.get('mode') as BufMode, 4).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
