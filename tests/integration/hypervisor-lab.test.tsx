import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import HypervisorLab3D from '@/labs/virtualization/HypervisorLab3D';
import { runVcpu, type VTech } from '@/simulations/virtualization/vcpu';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/hypervisor${q}`]}>
        <HypervisorLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Hypervisor lab (3D)', () => {
  it('trap and emulate: popf is the silent failure, marked in Detail A', async () => {
    renderLab('?tech=trap&at=silent');
    expect((await screen.findAllByText('popf: no trap, and no effect')).length).toBeGreaterThan(0);
    const rows = rowsOf('A · The guest kernel’s code');
    expect(rows[3]).toEqual(['▶', '0xc0101006', 'popf', 'no trap: wrong!']);
    expect(rows[1][3]).toBe('trap (#GP)');
  });

  it('VT-x on Windows: the port write is emulated by vmwp.exe', async () => {
    renderLab('?tech=hw&host=windows&at=user');
    expect((await screen.findAllByText('Hyper-V hands the port to vmwp.exe')).length).toBeGreaterThan(0);
  });

  it('Card C compares the four techniques, computed from the runs', async () => {
    renderLab();
    await screen.findByRole('table', { name: 'Popek–Goldberg: which instructions trap?' });
    const rows = rowsOf('Popek–Goldberg: which instructions trap?');
    expect(rows[4]).toEqual(['popf', 'no', 'yes', 'no trap: wrong!', 'rewritten inline', 'shared page', 'runs natively']);
    expect(rows[5]).toEqual(['out dx, al', 'yes', 'yes', 'trap (#GP)', 'calls the VMM', 'hypercall', 'VM exit 30']);
  });

  it('each linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'hypervisor');
    expect(topics).toHaveLength(5);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('hypervisor', t.id).split('?')[1]);
      expect(runVcpu({ tech: q.get('tech') as VTech, host: 'linux' }).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
