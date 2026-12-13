import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import VnetLab3D from '@/labs/virtualization/VnetLab3D';
import { runVnet, type VnOs, type VnScen } from '@/simulations/virtualization/vnet';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/vnet${q}`]}>
        <VnetLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const ports = () => within(screen.getByRole('list', { name: 'Switch ports (frames sent)' })).getAllByRole('listitem').slice(1);

describe('Virtual networking lab (3D)', () => {
  it('Linux flood: the ARP broadcast leaves by vnet1 and virbr0, not vnet0', async () => {
    renderLab('?os=linux&scen=vm2vm&at=flood');
    expect((await screen.findAllByText('Broadcast: a copy to every other port')).length).toBeGreaterThan(0);
    const lit = ports().filter((li) => li.style.fontWeight === '700').map((li) => li.textContent);
    expect(lit).toEqual(['vnet1 · 1', 'virbr0 · 1']);
    expect(screen.getByRole('table', { name: 'The frame now' }).textContent).toContain('ff:ff:ff:ff:ff:ff');
  });

  it('Linux NAT: the source becomes 198.51.100.7:49200', async () => {
    renderLab('?os=linux&scen=nat&at=nat');
    expect((await screen.findAllByText('MASQUERADE: the source becomes the host')).length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: 'The frame now' }).textContent).toContain('198.51.100.7:49200 → 203.0.113.80:80');
  });

  it('Windows VM to VM: the last step says the real NIC carried nothing', async () => {
    renderLab('?os=windows&scen=vm2vm&at=done');
    expect((await screen.findAllByText('The real network card sent nothing')).length).toBeGreaterThan(0);
    expect(ports().map((li) => li.textContent)).toEqual(['VM1 port · 2', 'VM2 port · 2', 'host port · 1']);
  });

  it('each linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'vnet');
    expect(topics.map((t) => t.id)).toEqual(['m14-virtual-networking']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('vnet', t.id).split('?')[1]);
      expect(runVnet({ os: q.get('os') as VnOs, scen: q.get('scen') as VnScen }).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
