import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import DiskLab3D from '@/labs/disk/DiskLab3D';
import { runDisk, type DiskAlgo, type Dir } from '@/simulations/disk/scheduling';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/disk${q}`]}>
        <DiskLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

const moved = async () => {
  const t = await screen.findByRole('table', { name: 'The same 8 requests, six orders' });
  return within(t)
    .getAllByRole('row')
    .slice(1)
    .map((r) => [r.children[0].textContent, r.children[1].textContent]);
};

describe('Disk scheduling lab (3D)', () => {
  it('head movement matches the textbook (Silberschatz: FCFS 640, SSTF 236, SCAN towards 0 = 236)', async () => {
    renderLab('?algo=scan&dir=down');
    expect(await moved()).toEqual([
      ['FCFS', '640'],
      ['SSTF', '236'],
      ['SCAN', '236'],
      ['C-SCAN', '386'],
      ['LOOK', '208'],
      ['C-LOOK', '326'],
    ]);
  });

  it('FCFS, first request: seek 3.25 ms + rotation 6.41 ms + transfer 1.06 ms = done at 10.71 ms', async () => {
    renderLab('?algo=fcfs&at=complete');
    expect(await screen.findByText('Done: an interrupt')).toBeTruthy();
    // 1 + 0.05 × 45 = 3.25 ms; then sector 11 is 48.43 sectors away (6.41 ms); 8 sectors take 1.06 ms.
    expect(document.body.textContent).toContain('marks R1 done at 10.71 ms');
  });

  it('the turn of LOOK has its own text (a message key with a dot in it)', async () => {
    const run = runDisk('look', 'down');
    const turn = run.findIndex((s) => s.kind === 'pick' && !!s.data.turn);
    // Going down from 53: 37, 14 are served, then nothing is left below, so LOOK turns at cylinder 14.
    expect(run[turn].state.head).toBe(14);
    renderLab(`?algo=look&dir=down&step=${turn + 1}`);
    expect((await screen.findAllByText('The arm turns round')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('so the arm turns round right here');
    expect(document.body.textContent).not.toContain('dsk.step');
  });

  it('the 14 linked topics open a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'disk');
    expect(topics.length).toBe(14);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('disk', t.id).split('?')[1]);
      const run = runDisk(q.get('algo') as DiskAlgo, (q.get('dir') ?? 'up') as Dir);
      const at = q.get('at');
      if (at) expect(run.some((s) => s.kind === at)).toBe(true);
    }
  });
});
