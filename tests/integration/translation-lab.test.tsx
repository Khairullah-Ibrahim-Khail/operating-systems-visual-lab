import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import TranslationLab from '@/labs/translation/TranslationLab';
import { processLayout, runVm } from '@/simulations/memory/vm';
import { accessStories } from '@/simulations/memory/translationStory';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/address-translation${query}`]}>
        <TranslationLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe('Address translation lab', () => {
  it('opens on the first step of the first access, in the Split phase', () => {
    renderLab();
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Split', selected: true })).toBeTruthy();
    expect(screen.getByText(/ACCESS 1 OF 9/)).toBeTruthy();
  });

  it('shows the engine step it is on: the text, the phase and the values match runVm', () => {
    const layout = processLayout('linux');
    const steps = runVm({ os: 'linux', vmas: layout.vmas, frames: layout.frames, tlbSize: 4, accesses: layout.accesses });
    renderLab('?step=2');
    // Step 2 of the run is the TLB lookup of access 1, a miss (the TLB starts empty).
    expect(steps[1].kind).toBe('tlbMiss');
    expect(screen.getByRole('tab', { name: 'Look up', selected: true })).toBeTruthy();
    expect(screen.getByText(/not there/)).toBeTruthy();
    expect(screen.getAllByText('0x' + steps[1].va.toString(16)).length).toBeGreaterThan(0);
  });

  it('jumps to the next page fault and reports the kernel taking over', () => {
    renderLab();
    fireEvent.click(screen.getByRole('button', { name: 'Next page fault' }));
    expect(screen.getByText('Page fault: the kernel takes over')).toBeTruthy();
  });

  it('a bigger TLB changes the run (more hits), as the engine says', () => {
    const layout = processLayout('linux');
    const hits = (tlbSize: number) => accessStories(runVm({ os: 'linux', vmas: layout.vmas, frames: layout.frames, tlbSize, accesses: layout.accesses })).filter((s) => s.tlbHit).length;
    renderLab('?tlb=1');
    expect(screen.getByText(new RegExp(`${hits(1)} of 9 accesses hit the TLB`))).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Second-level TLB entries'), { target: { value: '8' } });
    expect(screen.getByText(new RegExp(`${hits(8)} of 9 accesses hit the TLB`))).toBeTruthy();
  });

  it('a second-level TLB hit is shown as one: no walk, and the L1 TLB is refilled', () => {
    const layout = processLayout('linux');
    const steps = runVm({ os: 'linux', vmas: layout.vmas, frames: layout.frames, tlbSize: 4, accesses: layout.accesses });
    const i = steps.findIndex((s) => s.kind === 'stlbHit');
    expect(i).toBeGreaterThan(0);
    renderLab(`?step=${i + 1}`);
    expect(screen.getByText('hit (second-level TLB)')).toBeTruthy();
    expect(screen.getByText(/The MMU copies the entry into the L1 TLB/)).toBeTruthy();
    expect(screen.getByText('TLB hit: no walk needed')).toBeTruthy();
  });

  it('a major fault shows the NVMe doorbell, then the DMA, then the MSI-X interrupt, in engine order', () => {
    const layout = processLayout('linux');
    const steps = runVm({ os: 'linux', vmas: layout.vmas, frames: layout.frames, tlbSize: 4, accesses: layout.accesses });
    const i = steps.findIndex((s) => s.kind === 'nvmeSubmit');
    expect(steps.slice(i, i + 3).map((s) => s.kind)).toEqual(['nvmeSubmit', 'readFile', 'irq']);
    renderLab(`?step=${i + 1}`);
    expect(screen.getByText(/doorbell/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getAllByText('DMA').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByText(/MSI-X interrupt/)).toBeTruthy();
  });

  it('switches between the 3D machine and the 2D plan; the plan hides the 3D-only options', () => {
    renderLab();
    expect(screen.getByRole('radio', { name: '3D machine', checked: true })).toBeTruthy();
    expect(screen.getByText('Heat spreader')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: '2D plan' }));
    expect(screen.getByRole('radio', { name: '2D plan', checked: true })).toBeTruthy();
    expect(screen.queryByText('Heat spreader')).toBeNull();
    expect(screen.getByText('Data flow')).toBeTruthy();
  });
});
