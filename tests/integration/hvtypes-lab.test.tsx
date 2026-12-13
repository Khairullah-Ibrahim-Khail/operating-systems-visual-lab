import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import HvTypesLab3D from '@/labs/virtualization/HvTypesLab3D';
import { runHvTypes, type HvId } from '@/simulations/virtualization/hvtypes';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/hvtypes${q}`]}>
        <HvTypesLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Hypervisor types lab (3D)', () => {
  it('Hyper-V serve step: the root partition layer is lit, and the CPU is in VMX non-root mode', async () => {
    renderLab('?hv=hyperv&at=serve');
    expect((await screen.findAllByText('storvsp.sys in the root partition takes it')).length).toBeGreaterThan(0);
    const stack = screen.getByLabelText('The layers of this design');
    const lit = [...stack.querySelectorAll('div')].filter((el) => (el as HTMLElement).style.fontWeight === '700').map((el) => el.textContent);
    expect(lit).toEqual(['Root partition: Windows + drivers']);
    expect(stack.textContent).toContain('the CPU is in VMX non-root mode');
  });

  it('the comparison table counts every design from the engine', async () => {
    renderLab('?hv=kvm');
    const table = await screen.findByRole('table', { name: 'One disk read, four designs' });
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows.map((r) => [r[0], r[3], r[4], r[5]])).toEqual([
      ['Hyper-V', '7', '1', '0'],
      ['VMware ESXi', '5', '1', '0'],
      ['KVM + QEMU', '8', '1', '2'],
      ['VirtualBox', '8', '1', '2'],
    ]);
  });

  it('each linked topic opens a real step of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'hvtypes');
    expect(topics.map((t) => t.id).sort()).toEqual(['m14-type1', 'm14-type2']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('hvtypes', t.id).split('?')[1]);
      expect(runHvTypes(q.get('hv') as HvId).some((s) => s.data.id === q.get('at'))).toBe(true);
    }
  });
});
