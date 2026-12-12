import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import PagingLab from '@/labs/paging/PagingLab';
import { BELADY_STRING, PAGING_REFS, parsePagingRefs, runPaging } from '@/simulations/memory/paging';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/paging${query}`]}>
        <PagingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const run = (algo: 'fifo' | 'clock' | 'lru', text = PAGING_REFS, frames = 3) => runPaging({ refs: parsePagingRefs(text), frames, algo, tlbSize: 2 });

describe('Paging lab', () => {
  it('opens on the first reference, in the Reference phase', () => {
    renderLab();
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Reference', selected: true })).toBeTruthy();
    expect(screen.getByText(/REFERENCE 1 OF 20/)).toBeTruthy();
  });

  it('shows the step the engine is on: phase, victim and text match runPaging', () => {
    const steps = run('fifo');
    const i = steps.findIndex((s) => s.kind === 'victim');
    renderLab(`?algo=fifo&step=${i + 1}`);
    const s = steps[i];
    expect(s.phase).toBe('choose');
    expect(screen.getByRole('tab', { name: 'Choose', selected: true })).toBeTruthy();
    // FIFO's first victim on the textbook string is page 7 (Silberschatz Fig. 10.12).
    expect(s.victim).toBe(7);
    expect(screen.getByText(`page 7 (${s.data.d ? 'dirty' : 'clean'})`)).toBeTruthy();
    expect(screen.getByText(new RegExp(`REFERENCE ${s.t + 1} OF 20`))).toBeTruthy();
  });

  it('the fault count in Detail A is the engine’s at the end of the run', () => {
    const steps = run('lru');
    renderLab(`?algo=lru&step=${steps.length}`);
    // Silberschatz: LRU makes 12 faults on this string with 3 frames.
    expect(steps.at(-1)!.state.stats.faults).toBe(12);
    expect(screen.getByText('12 faults')).toBeTruthy();
  });

  it("Belady's string switches to FIFO and its run", () => {
    renderLab('?algo=lru');
    fireEvent.click(screen.getByRole('button', { name: 'Belady’s string' }));
    expect((screen.getByLabelText('Replacement algorithm') as HTMLSelectElement).value).toBe('fifo');
    expect((screen.getByLabelText(/Reference string/) as HTMLInputElement).value).toBe(BELADY_STRING);
  });

  it('jumps to the next page fault', () => {
    renderLab('?algo=clock');
    fireEvent.click(screen.getByRole('button', { name: 'Next page fault' }));
    expect(screen.getByText('Page fault: the kernel takes over')).toBeTruthy();
  });

  it('a bad reference string is refused with a message, not run', () => {
    renderLab();
    fireEvent.change(screen.getByLabelText(/Reference string/), { target: { value: '7 0 x 12' } });
    expect(screen.getByText(/Use pages 0–9/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Use' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
