import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import CpuSchedulingLab from '@/labs/cpu-scheduling/CpuSchedulingLab';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/cpu-scheduling${query}`]}>
        <CpuSchedulingLab />
      </MemoryRouter>
    </I18nProvider>,
  );
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
const panel = () => screen.getByText('Algorithm overview').closest('section')!;
const flow = () => screen.getByRole('table', { name: 'Event flow' });
const goToStep = (label: RegExp) => fireEvent.click(within(flow()).getAllByRole('button', { name: label })[0]);

describe('CPU scheduling explorer', () => {
  it('opens with what the algorithm does and the model it assumes', () => {
    renderLab('?preset=sjf-textbook');
    expect(within(panel()).getByText('Shortest Job First')).toBeTruthy();
    expect(within(panel()).getByText(/Picks the waiting process with the shortest CPU burst/)).toBeTruthy();
    expect(within(panel()).getByText(/CPU and I\/O bursts given in its table row/)).toBeTruthy();
  });

  it('walks through the real OS sequence with explanations', () => {
    renderLab('?preset=sjf-textbook');
    next();
    expect(within(panel()).getByRole('heading', { name: 'Process Arrives' })).toBeTruthy();
    next();
    expect(within(panel()).getByRole('heading', { name: 'Scheduler Decision' })).toBeTruthy();
    expect(within(panel()).getByText(/P4 has the shortest burst \(3\)/)).toBeTruthy();
    expect(within(panel()).getByText('▶ P4')).toBeTruthy();
    next();
    expect(within(panel()).getByRole('heading', { name: 'Dispatch' })).toBeTruthy();
    expect(within(panel()).getByText(/first time on the CPU/)).toBeTruthy();
    next();
    expect(within(panel()).getByRole('heading', { name: 'Running' })).toBeTruthy();
  });

  it('lists every kernel event in the event flow and jumps to it on click', () => {
    renderLab('?preset=rr-textbook');
    goToStep(/^Timer Interrupt P1$/);
    expect(within(panel()).getByText(/P1 has used its full quantum of 4/)).toBeTruthy();
    expect(within(panel()).getByText('User → Kernel')).toBeTruthy();
  });

  it('outlines each algorithm as numbered phases', () => {
    renderLab('?preset=rr-textbook');
    // Silberschatz RR q=4: P1 0–4, P2 4–7, P3 7–10, P1 10–30
    expect(screen.getAllByText('P1 runs')).toHaveLength(2);
    expect(screen.getByText(/t = 0 → 4 · Quantum expired/)).toBeTruthy();
    expect(screen.getByText(/t = 4 → 7 · Exits/)).toBeTruthy();
  });

  it('shows the turnaround and waiting formulas when a process exits', () => {
    renderLab('?preset=sjf-textbook');
    goToStep(/^Process Exits P4$/);
    expect(within(panel()).getByText('CT − AT = 3 − 0 = 3')).toBeTruthy();
    expect(within(panel()).getByText('TAT − BT = 3 − 3 = 0')).toBeTruthy();
  });

  it('ends with the verified averages', () => {
    renderLab('?preset=sjf-textbook');
    fireEvent.keyDown(window, { key: 'End' });
    expect(within(panel()).getByRole('heading', { name: 'Schedule Complete' })).toBeTruthy();
    const row = within(panel()).getByText('Avg. waiting').closest('div')!;
    expect(within(row).getByText('7')).toBeTruthy(); // Silberschatz SJF example
  });

  it('inspects a PCB field by field', () => {
    renderLab('?preset=sjf-textbook');
    next();
    fireEvent.click(screen.getAllByRole('button', { name: 'PCB P2' })[0]);
    expect(within(panel()).getByText('Process ID')).toBeTruthy();
    expect(within(panel()).getByText(/a real OS can only estimate/)).toBeTruthy();
  });

  it('edits processes in a dialog and applies only valid input', () => {
    renderLab('?preset=sjf-textbook');
    fireEvent.click(screen.getByRole('button', { name: 'Edit processes' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Bursts P1'), { target: { value: '0' } });
    expect(within(dialog).getByRole('alert').textContent).toMatch(/P1: burst time must be a whole number/);
    expect((within(dialog).getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Bursts P1'), { target: { value: '1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(window, { key: 'End' });
    // P1 (burst 1) now goes first: waiting 0+1+4+11 = 16 → average 4.
    const row = within(panel()).getByText('Avg. waiting').closest('div')!;
    expect(within(row).getByText('4')).toBeTruthy();
  });

  it('switching algorithm restarts from the overview', () => {
    renderLab('?preset=stallings');
    next();
    fireEvent.click(screen.getByRole('button', { name: /^HRRN/ }));
    expect(within(panel()).getByText('Highest Response Ratio Next')).toBeTruthy();
    expect(within(panel()).queryByRole('heading', { name: 'Process Arrives' })).toBeNull();
  });

  it('labels the model and explains how Linux differs at each step', () => {
    renderLab('?preset=rr-textbook');
    expect(within(panel()).getByText('Theory model')).toBeTruthy();
    expect(within(panel()).getByText(/Linux SCHED_RR/)).toBeTruthy();
    goToStep(/^Timer Interrupt P1$/);
    expect(within(panel()).getByText(/only sets TIF_NEED_RESCHED/)).toBeTruthy();
  });
  it('switches the operating-system model: Linux shows EEVDF with its red-black tree, Windows its boosts', () => {
    renderLab();
    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    expect(within(panel()).getAllByText('EEVDF').length).toBeGreaterThan(0);
    expect(within(panel()).getByText('Linux model')).toBeTruthy();
    expect(screen.getByRole('button', { name: /SCHED_RR|Linux SCHED_RR|RR/ })).toBeTruthy();
    // Linux wording: there is no separate dispatcher; schedule() picks the next task.
    goToStep(/schedule\(\) Picks a Task/);
    expect(within(panel()).getByRole('img', { name: 'Runqueue · red-black tree' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Scheduler Decision/ })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect(within(panel()).getByText('Windows model')).toBeTruthy();
    expect(within(panel()).getAllByText(/In Windows/).length).toBeGreaterThan(0);
    goToStep(/Dispatcher Decision/);
    expect(within(panel()).getByText('Thread')).toBeTruthy();
  });
  it('replays a recorded Linux trace instead of simulating', () => {
    renderLab('?algo=linux-trace');
    expect(within(panel()).getByText('Recorded on Linux')).toBeTruthy();
    expect(within(panel()).getByText(/hand-written example/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Load trace/ })).toBeTruthy();
    goToStep(/Task Sleeps/);
    expect(within(panel()).getByText('prev_state')).toBeTruthy();
  });
});
