import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import VmLifeLab3D from '@/labs/virtualization/VmLifeLab3D';
import { runVmLife, type VlOs, type VlScen } from '@/simulations/virtualization/vmlife';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/vmlife${q}`]}>
        <VmLifeLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Virtual machines lab (3D)', () => {
  it('lifecycle: after virsh save, the state chip "shut off (saved)" is lit', async () => {
    renderLab('?os=linux&scen=lifecycle&at=save');
    expect((await screen.findAllByText('virsh save: RAM goes into a file')).length).toBeGreaterThan(0);
    const lit = within(screen.getByRole('list', { name: 'The VM’s states' })).getAllByText(/./).filter((el) => el.style.fontWeight === '700');
    expect(lit.map((el) => el.textContent)).toEqual(['shut off (saved)']);
  });

  it('pre-copy: the rounds show 4096 MiB then 819.2 MiB, and the downtime is 163.84 ms', async () => {
    renderLab('?os=linux&scen=migrate&dirty=200&at=done');
    expect((await screen.findAllByText('Moved, with 163.84 ms of downtime')).length).toBeGreaterThan(0);
    const rounds = screen.getByLabelText('Rounds of copying').textContent ?? '';
    expect(rounds).toContain('4096 MiB · 4.096 s');
    expect(rounds).toContain('819.2 MiB · 0.819 s');
    expect(rounds).toContain('163.84 ms');
  });

  it('Windows with a fast-writing guest: the lab says Hyper-V has no post-copy', async () => {
    renderLab('?os=windows&scen=migrate&dirty=1200&at=giveup');
    expect((await screen.findAllByText('Pre-copy cannot win here')).length).toBeGreaterThan(0);
  });

  it('each linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'vmlife');
    expect(topics.map((t) => t.id)).toEqual(['m14-virtual-machines']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('vmlife', t.id).split('?')[1]);
      const run = runVmLife({ os: q.get('os') as VlOs, scen: q.get('scen') as VlScen, dirty: Number(q.get('dirty')) });
      expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
