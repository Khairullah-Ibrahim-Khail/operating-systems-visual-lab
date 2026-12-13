import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import CloudLab3D from '@/labs/virtualization/CloudLab3D';
import { runCloud, type ClScene } from '@/simulations/virtualization/cloud';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/cloud${q}`]}>
        <CloudLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Cloud computing lab (3D)', () => {
  it('models: at the first hand-over (IaaS) the stack shows hardware as the provider’s, the rest as yours', async () => {
    renderLab('?scen=models&at=hand');
    expect((await screen.findAllByText('Servers, storage, network: now the provider’s job')).length).toBeGreaterThan(0);
    const stack = within(screen.getByRole('list', { name: 'The stack' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(stack).toEqual([
      'Your applicationyou',
      'Runtime, middlewareyou',
      'Operating systemyou',
      'Hypervisoryou',
      'Servers, storage, networkprovider',
      'Your data, who can sign inyou',
    ]);
  });

  it('models: the who-runs-what table matches NIST for every model', async () => {
    renderLab('?scen=models');
    const table = await screen.findByRole('table', { name: 'Who runs each layer' });
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows[2]).toEqual(['Operating system', 'you', 'you', 'provider', 'provider']);
    expect(rows[4]).toEqual(['Servers, storage, network', 'you', 'provider', 'provider', 'provider']);
  });

  it('scale: minute 4 shows the autoscaler’s sum from the engine: ⌈4 × 100 ÷ 60⌉ = 7', async () => {
    // lab step N = engine step N-1; engine step 0 is "start", so minute 4 is lab step 6
    renderLab('?scen=scale&step=6');
    expect((await screen.findAllByText('Too busy: start more copies')).length).toBeGreaterThan(0);
    expect(screen.getByText((_, el) => el?.tagName === 'DIV' && el.className.includes('font-mono') && /⌈ 4 × 100 ÷ 60 ⌉ = 7/.test(el.textContent ?? ''))).toBeTruthy();
    const pay = screen.getByRole('table', { name: 'What it cost' });
    expect(pay.textContent).toContain('75 copy-min');
    expect(pay.textContent).toContain('112 copy-min');
  });

  it('tenants: C2 finds no room', async () => {
    renderLab('?scen=tenants&step=7');
    expect((await screen.findAllByText('C2 finds no room')).length).toBeGreaterThan(0);
  });

  it('each linked topic opens a real step of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'cloud');
    expect(topics.map((t) => t.id)).toEqual(['m14-cloud-fundamentals']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('cloud', t.id).split('?')[1]);
      expect(runCloud(q.get('scen') as ClScene).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
