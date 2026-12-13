import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import CrashLab3D from '@/labs/fs/CrashLab3D';
import { runCrash, writesOf } from '@/simulations/fs/crash';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/crash-recovery${q}`]}>
        <CrashLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Crash recovery lab (3D)', () => {
  it('ordered journal, cut after the commit: the replay step shows I new on disk and still in the journal', async () => {
    const r = runCrash('ordered', 5);
    const i = r.steps.findIndex((s) => s.kind === 'replay');
    renderLab('?mode=ordered&cut=5&at=replay&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.steps.length + 1}`)).toBeTruthy();
    const t = screen.getByRole('table', { name: 'The three blocks of the update' });
    const row = within(t).getByText('I · inode').closest('tr')!;
    expect(row.textContent).toContain('new');
    expect(row.textContent).toContain('yes');
    expect(row.textContent).toContain('lost');
  });

  it('the table of every power cut is the engine’s outcome for each cut', async () => {
    renderLab('?mode=none&order=ibd&cut=2');
    const t = await screen.findByRole('table', { name: 'Every possible power cut' });
    const cells = within(t).getAllByRole('row').map((r) => r.textContent);
    expect(cells).toEqual(['after 0consistent · append lost', 'after 1looks fine · GARBAGE', 'after 2looks fine · GARBAGE', 'no cutconsistent · new data']);
  });

  it('ordered and full journaling never leave garbage; no journal with metadata first does', () => {
    for (const m of ['ordered', 'journal'] as const) for (let c = 0; c <= writesOf(m); c++) expect(runCrash(m, c).outcome.garbage).toBe(false);
    expect(runCrash('none', 1, ['I', 'B', 'D']).outcome.garbage).toBe(true);
  });

  it('every linked Module 10 topic opens a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'crash-recovery');
    expect(topics.length).toBe(2);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('crash-recovery', t.id).split('?')[1]);
      const mode = q.get('mode') as 'none' | 'ordered' | 'journal';
      const r = runCrash(mode, Number(q.get('cut')));
      expect(r.steps.some((s) => s.kind === q.get('at')), t.id).toBe(true);
    }
  });
});
