import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import VdiskLab3D from '@/labs/virtualization/VdiskLab3D';
import { runVdisk, type VdFormat, type VdScen } from '@/simulations/virtualization/vdisk';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/vdisk${q}`]}>
        <VdiskLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Virtual storage lab (3D)', () => {
  it('qcow2: 600 MiB splits into L1 index 1, L2 index 1408 (cluster 9600)', async () => {
    // The fourth write (600 MiB) is engine step 17; lab step = engine step + 1.
    const run = runVdisk({ format: 'qcow2', scen: 'thin' });
    const n = run.findIndex((s) => s.kind === 'write' && s.data.off === '0x25800000') + 1;
    renderLab(`?format=qcow2&scen=thin&step=${n}`);
    const split = await screen.findByLabelText('How the offset is split');
    expect(split.textContent).toContain('0x25800000');
    expect(split.textContent).toContain('L1 index [29]1');
    expect(split.textContent).toContain('L2 index [28–16]1408');
  });

  it('qcow2 thin: the file ends at 576 KiB', async () => {
    renderLab('?format=qcow2&scen=thin&at=done');
    expect((await screen.findAllByText('A 1 GiB disk in a 576 KiB file')).length).toBeGreaterThan(0);
  });

  it('VHDX thin: the file ends at 68 MiB', async () => {
    renderLab('?format=vhdx&scen=thin&at=done');
    expect((await screen.findAllByText('A 1 GiB disk in a 68 MiB file')).length).toBeGreaterThan(0);
  });

  it('VHDX checkpoint: sector 0 is answered by the parent', async () => {
    renderLab('?format=vhdx&scen=snapshot&at=readBase');
    expect((await screen.findAllByText('Block 0 is in the child, but this sector is not')).length).toBeGreaterThan(0);
    const chain = screen.getByRole('list', { name: 'Files, newest first' });
    const answered = within(chain).getByText('disk.vhdx');
    expect(answered.style.fontWeight).toBe('700');
  });

  it('each linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'vdisk');
    expect(topics.map((t) => t.id)).toEqual(['m14-virtual-storage']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('vdisk', t.id).split('?')[1]);
      const run = runVdisk({ format: q.get('format') as VdFormat, scen: q.get('scen') as VdScen });
      expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
