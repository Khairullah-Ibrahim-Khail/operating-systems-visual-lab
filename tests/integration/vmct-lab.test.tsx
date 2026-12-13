import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import VmCtLab3D from '@/labs/virtualization/VmCtLab3D';
import { runVmCt } from '@/simulations/virtualization/vmct';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/vmct${q}`]}>
        <VmCtLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const cells = () => [...screen.getByRole('table', { name: 'How many fit' }).querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));

describe('VM versus container lab (3D)', () => {
  it('at execve the container is running while the VM is still booting its kernel', async () => {
    renderLab('?os=linux&at=exec');
    expect((await screen.findAllByText('The container is running')).length).toBeGreaterThan(0);
    const lit = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').filter((li) => li.style.fontWeight === '700').map((li) => li.textContent);
    expect(lit('VM')).toEqual(['4. guest kernel']);
    expect(lit('Container')).toEqual(['4. execve(): the app']);
  });

  it('density: 48 VMs or 240 containers for 1024 + 256 MiB; 60 VMs after picking a 512 MiB guest OS and 512 MiB app', async () => {
    renderLab('?os=linux');
    await screen.findByRole('table', { name: 'How many fit' });
    expect(cells()[1]).toEqual(['copies in 61440 MiB', '48', '240']);
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Guest OS per VM, MiB' })).getByText('512'));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'The app, MiB' })).getByText('512'));
    expect(cells()[1]).toEqual(['copies in 61440 MiB', '60', '120']);
  });

  it('each linked topic opens a real step of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'vmct');
    expect(topics.map((t) => t.id)).toEqual(['m14-vm-vs-container']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('vmct', t.id).split('?')[1]);
      expect(runVmCt({ os: 'linux' }).some((s) => s.data.ct === q.get('at') || s.data.vm === q.get('at'))).toBe(true);
    }
  });
});
