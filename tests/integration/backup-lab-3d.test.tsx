import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import BackupLab3D from '@/labs/fs/BackupLab3D';
import { runBackup } from '@/simulations/fs/backup';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/backup${q}`]}>
        <BackupLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Backup and restore lab (3D)', () => {
  it('the comparison table is the engine’s count for each scheme', async () => {
    renderLab('?scheme=incremental');
    const t = await screen.findByRole('table', { name: 'The three schemes, same week' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(rows).toEqual(['Full3015', 'Incremental12612', 'Differential24210']);
  });

  it('differential, Wednesday night: Detail A shows the versions each backup holds', async () => {
    const r = runBackup('differential');
    // The last copy of Wednesday night.
    const i = r.steps.map((s, n) => (s.kind === 'copy' && s.state.day === 'Wed' ? n : -1)).filter((n) => n >= 0).at(-1)!;
    renderLab(`?scheme=differential&step=${i + 1}`);
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.steps.length + 1}`)).toBeTruthy();
    const t = screen.getByRole('table', { name: 'Versions held by each backup' });
    const a = within(t).getByText('A').closest('tr')!.textContent;
    // A: v1 Sun (full), v2 Mon, v2 Tue, v3 Wed; on the SSD now v3, still marked.
    expect(a).toBe('A b20v1v2v2v3v3●');
    expect(screen.getByText('14')).toBeTruthy();
  });

  it('at the end, D is shown as lost and the SSD as restored', async () => {
    const r = runBackup('full');
    renderLab(`?scheme=full&step=${r.steps.length}`);
    expect((await screen.findAllByText('What came back')).length).toBeGreaterThan(0);
    expect(screen.getByText('new, restored')).toBeTruthy();
    expect(document.body.textContent).toContain('Lost: D');
  });

  it('the recovery topic opens a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'backup');
    expect(topics.map((t) => t.id)).toEqual(['m10-recovery']);
    const q = new URLSearchParams(labLink('backup', 'm10-recovery').split('?')[1]);
    expect(runBackup(q.get('scheme') as 'incremental').steps.some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
