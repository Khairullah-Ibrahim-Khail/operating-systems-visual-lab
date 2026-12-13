import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import IndexLab3D from '@/labs/fs/IndexLab3D';
import { runIndexed } from '@/simulations/fs/indexed';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/access-methods${q}`]}>
        <IndexLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Access methods lab (3D)', () => {
  it('the table for these two keys is the engine’s count for each method', async () => {
    renderLab('?method=index&key=1120&key2=1150');
    const t = await screen.findByRole('table', { name: 'This file, these two keys' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // Sequential 7 then 1 read, 25 + 31 compares; direct 1, 1, 2; index 2, 1, 5 + 7; two-level 3, 1, 6 + 8.
    expect(rows).toEqual(['Sequential7156', 'Direct112', 'Index2112', 'Two-level3114']);
  });

  it('the big-file table shows the textbook numbers', async () => {
    renderLab();
    const t = await screen.findByRole('table', { name: 'A big file (textbook example)' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(rows).toEqual(['Sequential938938', 'Direct11', 'Index311', 'Two-level32']);
  });

  it('one-level index: the search step shows the keys compared and the block followed', async () => {
    const r = runIndexed('index', [1120, 1150]);
    const i = r.findIndex((s) => s.kind === 'searchIndex');
    renderLab('?method=index&at=searchIndex');
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.length + 1}`)).toBeTruthy();
    expect(document.body.textContent).toContain('compare 1060 1100 1120 1140');
    expect(screen.getByText('1 from SSD · 0 from RAM')).toBeTruthy();
  });

  it('the indexed-access topic opens a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'access-methods');
    expect(topics.map((t) => t.id)).toEqual(['m10-indexed-access']);
    const q = new URLSearchParams(labLink('access-methods', 'm10-indexed-access').split('?')[1]);
    expect(runIndexed(q.get('method') as 'index', [1120, 1150]).some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
