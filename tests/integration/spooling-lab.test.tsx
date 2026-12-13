import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SpoolLab3D from '@/labs/io/SpoolLab3D';
import { runDevices, type DevMode, type DevScenario } from '@/simulations/io/devices';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/spooling${q}`]}>
        <SpoolLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Device allocation and spooling lab (3D)', () => {
  it('three programs: the comparison table shows the hand-worked times', async () => {
    renderLab('?scenario=three&mode=dedicated');
    const t = await screen.findByRole('table', { name: 'The same story, each way' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // Worked out in tests/simulations/io-devices.test.ts.
    expect(rows).toEqual(['Dedicated9 / 15 / 21 s21 sin order', 'No rules9 / 7 / 8 s9 smixed up', 'Spooled6 / 4 / 5 s11 sin order']);
  });

  it('printer and scanner: dedicated devices deadlock; spooling the printer does not', async () => {
    renderLab('?scenario=deadlock&mode=dedicated&at=deadlock');
    expect((await screen.findAllByText('Deadlock')).length).toBeGreaterThan(0);
    const t = screen.getByRole('table', { name: 'The same story, each way' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(rows).toEqual(['Dedicatedstuck forever—deadlock', 'No rules4.5 / 2.5 s4.5 sin order', 'Spooled2.5 / 1.5 s3.5 sin order']);
    expect(document.body.textContent).toContain('P2 waits for the printer, held by P1; P1 waits for the scanner, held by P2');
  });

  it('spooled: the spooler, not the program, owns the printer', async () => {
    renderLab('?scenario=three&mode=spooled&at=jobStart');
    expect(await screen.findByText('The spooler starts a job')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'A · The kernel’s device table' });
    // At 4 s P2's job is the only one closed so far (P3 closes at 5 s, P1 at 6 s), so the queue behind it is empty.
    expect(within(table).getAllByRole('row')[1].textContent).toBe('printervirtual (spooled)the spooler—');
    expect(document.body.textContent).toContain('The spooler is printing P2’s job: page 1 of 2.');
  });

  it('the three Module 11 topics open a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'spooling');
    expect(topics.map((t) => t.id).sort()).toEqual(['m11-device-allocation', 'm11-device-reservation', 'm11-spooling']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('spooling', t.id).split('?')[1]);
      expect(runDevices(q.get('scenario') as DevScenario, q.get('mode') as DevMode).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
