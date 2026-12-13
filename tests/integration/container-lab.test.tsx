import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ContainerLab3D from '@/labs/virtualization/ContainerLab3D';
import { runContainer, type CtScen } from '@/simulations/virtualization/containers';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/containers${q}`]}>
        <ContainerLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Container lab (3D)', () => {
  it('ps: Detail A shows the same processes as PID 1 / 7 inside and 4242 / 4318 on the host', async () => {
    renderLab('?scen=isolate&at=ps');
    expect((await screen.findAllByText('Two views of the same processes')).length).toBeGreaterThan(0);
    const items = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((li) => li.textContent);
    expect(items('Inside the container').slice(1, 3)).toEqual(['PID 1 nginx', 'PID 7 sh']);
    expect(items('On the host').slice(1, 3)).toEqual(['PID 4242 nginx (container)', 'PID 4318 sh (container)']);
  });

  it('default mode: mount is refused with EPERM', async () => {
    renderLab('?scen=isolate&at=mount');
    expect((await screen.findAllByText('mount: EPERM')).length).toBeGreaterThan(0);
  });

  it('cpu.max: the last step reports 150 ms of CPU in 300 ms, 50 %', async () => {
    renderLab('?scen=cpu&at=done');
    expect((await screen.findAllByText('150 ms of CPU in 300 ms: 50%')).length).toBeGreaterThan(0);
  });

  it('memory.max: the OOM step is reached at 256 MiB', async () => {
    renderLab('?scen=memory&at=done');
    expect((await screen.findAllByText('Stopped at 256 MiB')).length).toBeGreaterThan(0);
  });

  it('each linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'containers');
    expect(topics.map((t) => t.id).sort()).toEqual(['m14-cgroups', 'm14-container-isolation', 'm14-containers', 'm14-namespaces']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('containers', t.id).split('?')[1]);
      const scen = q.get('scen') as CtScen;
      expect(runContainer({ scen, flag: scen !== 'isolate' }).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
