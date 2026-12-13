import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import AllocLab3D, { ALLOC_SCENARIOS, setupOf } from '@/labs/fs/AllocLab3D';
import { runAlloc, type AllocMethod } from '@/simulations/fs/allocation';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/allocation${q}`]}>
        <AllocLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const stepsOf = (id: string, m: AllocMethod, free: 'bitmap' | 'list' = 'bitmap') => runAlloc(setupOf(id, m, free), ALLOC_SCENARIOS.find((s) => s.id === id)!.script);

describe('Allocation lab (3D)', () => {
  it('holes: contiguous allocation has no room for e although 11 blocks are free; the other three fit it', async () => {
    const st = stepsOf('holes', 'contiguous');
    const i = st.findIndex((s) => s.kind === 'noSpace');
    // a 1–2, b 3–4, c 5–6, d 7–8; a and c deleted → holes (1,2) (5,2) (9,7): 11 free, largest 7 < 8.
    expect(st[i].data).toEqual({ name: 'e', need: 8, free: 11, largest: 7 });
    for (const m of ['linked', 'fat', 'indexed'] as AllocMethod[]) expect(stepsOf('holes', m).some((s) => s.kind === 'noSpace'), m).toBe(false);
    renderLab('?scenario=holes&method=contiguous&at=noSpace&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText(/external fragmentation/).length).toBeGreaterThan(0);
  });

  it('reach block 4 of jeep: the chain 9 → 16 → 1 → 10 → 25 is drawn, and linked allocation needs 6 reads', async () => {
    const st = stepsOf('reach', 'linked');
    const last = st.filter((s) => s.kind === 'readData').at(-1)!;
    expect(last.data).toMatchObject({ block: 25, reads: 6 });
    renderLab('?scenario=reach&method=linked&at=readPointer&freeze=0.5');
    const table = await screen.findByRole('table', { name: 'Directory (block 0)' });
    expect(table.textContent).toContain('9 → 16 → 1 → 10 → 25 → end');
  });

  it('the cost table agrees with the engine for every method', async () => {
    renderLab('?scenario=reach&method=fat');
    const table = await screen.findByRole('table', { name: 'This story with each method' });
    const rows = [...table.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
    const expected = (['contiguous', 'linked', 'fat', 'indexed'] as AllocMethod[]).map((m) => String(stepsOf('reach', m).filter((s) => s.io === 'read').length));
    expect(rows.map((r) => r[1])).toEqual(expected);
    // Directory read twice, then the data: contiguous 2+2; linked 2 + 6; FAT 2+2; indexed 3+3.
    expect(expected).toEqual(['4', '8', '4', '6']);
  });

  it('every linked Module 10 topic opens a real story at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'allocation');
    expect(topics.length).toBeGreaterThan(2);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('allocation', t.id).split('?')[1]);
      const st = stepsOf(q.get('scenario')!, (q.get('method') ?? 'contiguous') as AllocMethod, (q.get('free') ?? 'bitmap') as 'bitmap' | 'list');
      const at = q.get('at');
      if (at) expect(st.some((s) => s.kind === at), `${t.id} at=${at}`).toBe(true);
    }
  });
});
