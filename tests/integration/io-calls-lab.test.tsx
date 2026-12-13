import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import CallsLab3D from '@/labs/io/CallsLab3D';
import { runCalls, type CallMode } from '@/simulations/io/calls';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/io-calls${q}`]}>
        <CallsLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Blocking and asynchronous I/O lab (3D)', () => {
  it('the comparison table is the engine’s totals', async () => {
    renderLab('?mode=blocking');
    const t = await screen.findByRole('table', { name: 'The same program, three ways' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // Hand-worked in tests/simulations/io-calls.test.ts.
    expect(rows).toEqual(['Blocking38.5 ms39.5 ms', 'Non-blocking129 ms10 (7 EAGAIN)1 ms', 'Async129 ms31 ms']);
  });

  it('non-blocking: the first call fails with EAGAIN and the log shows it', async () => {
    const r = runCalls({ mode: 'nonblocking', pattern: 'spread' });
    const i = r.findIndex((s) => s.kind === 'eagain');
    renderLab('?mode=nonblocking&at=eagain');
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.length + 1}`)).toBeTruthy();
    const log = document.body.textContent ?? '';
    expect(log.slice(log.indexOf('WHAT THE CALLS'), log.indexOf('WHAT THE CALLS') + 120)).toContain('read(fd, buf, 1000) = -1  EAGAIN');
  });

  it('async: the kernel fills the buffer before P1 looks', async () => {
    renderLab('?mode=async&at=kcopy');
    expect(await screen.findByText('kernel: 400 B → buf, CQE')).toBeTruthy();
    expect(screen.getByText('400 / 1000 in P1’s buffer · 0 waiting')).toBeTruthy();
  });

  it('the four Module 11 topics open a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'io-calls');
    expect(topics.map((t) => t.id)).toEqual(['m11-blocking-io', 'm11-non-blocking-io', 'm11-synchronous-io', 'm11-asynchronous-io']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('io-calls', t.id).split('?')[1]);
      expect(runCalls({ mode: q.get('mode') as CallMode, pattern: 'spread' }).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
