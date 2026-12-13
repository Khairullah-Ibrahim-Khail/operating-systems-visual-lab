import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import FsLab3D, { phaseOf, touchOf } from '@/labs/fs/FsLab3D';
import { FS_SCENARIOS, FS_SETUP } from '@/labs/fs/scenarios';
import { runFs } from '@/simulations/fs/inodefs';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/file-system${q}`]}>
        <FsLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const stepsOf = (id: string) => runFs(FS_SETUP, FS_SCENARIOS.find((s) => s.id === id)!.script);

describe('File-system lab (3D)', () => {
  it('the indirect lookup: Detail A shows inode 17 and the sum, as the engine computed it', async () => {
    const st = stepsOf('direct');
    const i = st.findIndex((s) => s.kind === 'mapBlock');
    expect(st[i].data).toMatchObject({ kind: 'indirect', via: 27, slot: 0, block: 28 });
    renderLab('?scenario=direct&at=mapBlock&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Inode 17' })).toBeTruthy();
    expect(screen.getByText(/slot 12 − 12 = 0 of the indirect block → disk block 28/)).toBeTruthy();
    expect(screen.getAllByText(/single-indirect block 27/).length).toBeGreaterThan(0);
  });

  it('a directory read shows the real entries of the directory block, with the found name marked', async () => {
    const st = stepsOf('read');
    const i = st.findIndex((s) => s.kind === 'dirScan');
    renderLab('?scenario=read&at=dirScan&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    const dir = screen.getByRole('table', { name: `Directory · block ${st[i].block}` });
    const names = within(dir).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(names).toEqual(['.2', '..2', 'lost+found11', 'home12', 'etc15']);
  });

  it('permission denied on /etc/shadow, as the engine says', async () => {
    const st = stepsOf('perm');
    const i = st.findIndex((s) => s.kind === 'denied');
    expect(st[i].data).toMatchObject({ err: 'EACCES', mode: 'rw-r-----', need: 'r' });
    renderLab('?scenario=perm&at=denied&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText(/EACCES/).length).toBeGreaterThan(0);
  });

  it('fsync writes back only the file’s own blocks; the directory and bitmaps stay dirty', () => {
    const st = stepsOf('create');
    const end = st.findIndex((s) => s.kind === 'return' && s.data.call === 'fsync');
    expect(st.slice(0, end).filter((s) => s.kind === 'writeback').map((s) => s.block)).toEqual([4, 32]);
    expect([...st[end].state.dirty].sort((a, b) => a - b)).toEqual([2, 3, 9]);
  });

  it('every step has a phase, and every disk step moves its own block', () => {
    for (const sc of FS_SCENARIOS)
      for (const s of stepsOf(sc.id)) {
        expect(['find', 'change', 'data', 'result']).toContain(phaseOf(s));
        const t = touchOf(s);
        if (s.io && s.block !== null && s.kind !== 'mapBlock') expect(t.block, `${sc.id} ${s.kind}`).toBe(s.block);
      }
  });

  it('every linked Module 10 topic opens a real story at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'file-system');
    expect(topics.length).toBe(17);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('file-system', t.id).split('?')[1]);
      const sc = FS_SCENARIOS.find((s) => s.id === q.get('scenario'));
      expect(sc, t.id).toBeTruthy();
      const at = q.get('at');
      if (at) expect(stepsOf(sc!.id).some((s) => s.kind === at), `${t.id} at=${at}`).toBe(true);
    }
  });
});
