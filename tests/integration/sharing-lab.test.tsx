import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SharingLab from '@/labs/sharing/SharingLab';
import { SHARE_SCENARIOS, runSharing } from '@/simulations/memory/cow';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/sharing${query}`]}>
        <SharingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const stepsOf = (id: string) => {
  const sc = SHARE_SCENARIOS.find((s) => s.id === id)!;
  return runSharing(sc.os, sc.ops);
};
const row = (label: string) => screen.getByText(label).parentElement!;

describe('Sharing lab', () => {
  it('opens on fork(): Linux names, the first operation', () => {
    renderLab();
    expect(screen.getByText('OPERATION 1 OF 7')).toBeTruthy();
    expect(screen.getAllByText('The parent calls fork()').length).toBeGreaterThan(0);
    expect(screen.getByText(/copies the page tables/)).toBeTruthy();
  });

  it('the copy step shows the engine’s new frame and one entry pointing at it', () => {
    const steps = stepsOf('fork');
    const i = steps.findIndex((s) => s.kind === 'copy');
    renderLab(`?scenario=fork&step=${i + 1}`);
    const s = steps[i];
    expect(screen.getByRole('tab', { name: 'Kernel', selected: true })).toBeTruthy();
    expect(within(row('Frame')).getByText(`#${s.frame} · ${s.state.frames[s.frame!]!.value}`)).toBeTruthy();
    expect(within(row('Entries pointing at it')).getByText('1')).toBeTruthy();
    expect(screen.getByText(/copies the 4 KiB/)).toBeTruthy();
  });

  it('at the end of mmap: the file holds the shared write, the child its private copy', () => {
    const steps = stepsOf('mmap');
    renderLab(`?scenario=mmap&step=${steps.length}`);
    const end = steps.at(-1)!.state;
    expect(end.file.value).toBe('G');
    const fileRow = screen.getByText('In the file').parentElement!;
    expect(within(fileRow).getByText('G')).toBeTruthy();
    const mapRow = screen.getByText('data.bin (mmap)', { selector: 'td' }).parentElement!;
    expect(within(mapRow).getByText('H')).toBeTruthy();
  });

  it('switching to Windows uses its own model and words (no fork)', () => {
    renderLab();
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect((screen.getByLabelText('Scenario') as HTMLSelectElement).value).toBe('dll');
    expect(screen.getAllByText('A second app.exe is started (CreateProcess)').length).toBeGreaterThan(0);
    expect(screen.queryByText(/fork\(\)/)).toBeNull();
  });
});
