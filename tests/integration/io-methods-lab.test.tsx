import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import IoLab3D from '@/labs/io/IoLab3D';
import { runIo, type IoMode } from '@/simulations/io/methods';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/io-methods${q}`]}>
        <IoLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('I/O methods lab (3D)', () => {
  it('the comparison table is the engine’s totals for 4 sectors at 60 µs', async () => {
    renderLab('?mode=interrupt');
    const t = await screen.findByRole('table', { name: 'The same read, three ways (in microseconds)' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // Hand-worked in tests/simulations/io-methods.test.ts.
    expect(rows).toEqual(['Polling364.2364.20%0', 'Interrupts371.72131.7265%4', 'DMA263.83.3299%1']);
  });

  it('polling: the spin step shows 500 status reads that all say BSY', async () => {
    const r = runIo({ mode: 'polling', sectors: 4, driveUs: 60 });
    const i = r.findIndex((s) => s.kind === 'spin');
    renderLab('?mode=polling&at=spin');
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.length + 1}`)).toBeTruthy();
    expect(document.body.textContent).toContain('500 reads');
    expect(document.body.textContent).toContain('→ 0x80 ×500');
  });

  it('DMA: the command step lists the 11 real register writes', async () => {
    renderLab('?mode=dma&at=command');
    expect(await screen.findByText('11 register access(es)')).toBeTruthy();
    expect(document.body.textContent).toContain('← 0xC8');
    expect(document.body.textContent).toContain('← 0x00200000');
  });

  it('every Module 11 topic it covers opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'io-methods');
    expect(topics.map((t) => t.id)).toEqual([
      'm11-io-hardware', 'm11-io-software', 'm11-device-controllers', 'm11-device-drivers',
      'm11-polling', 'm11-interrupt-driven-io', 'm11-dma', 'm11-interrupt-handling',
    ]);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('io-methods', t.id).split('?')[1]);
      expect(runIo({ mode: q.get('mode') as IoMode, sectors: 4, driveUs: 60 }).some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
