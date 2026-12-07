import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import DeadlockLab from '@/labs/deadlock/DeadlockLab';

describe('Deadlocks lab', () => {
  it('detects the deadlock and denies the unsafe Banker request', () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/lab/deadlocks?scenario=deadlock&step=7']}>
          <DeadlockLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Deadlock' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Request denied/ }));
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByRole('heading', { name: 'Request denied' })).toBeTruthy();
  });
});

describe('Deadlocks lab: detection and recovery', () => {
  const open = () =>
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/lab/deadlocks?scenario=deadlock&step=7']}>
          <DeadlockLab />
        </MemoryRouter>
      </I18nProvider>,
    );
  const next = (n: number) => {
    for (let i = 0; i < n; i++) fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  };
  const rowState = (p: string) => screen.getAllByRole('row').find((r) => r.textContent?.startsWith(p))!.children[1].textContent;

  it('reaches the deadlock with both processes blocked', () => {
    open();
    expect(screen.getByRole('heading', { name: 'Deadlock' })).toBeTruthy();
    expect(rowState('P1')).toBe('Blocked');
    expect(rowState('P2')).toBe('Blocked');
  });

  it('runs detection, then aborting P1 lets P2 take the printer and finish', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Run deadlock detection' }));
    expect(screen.getByRole('heading', { name: 'Deadlock detection' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abort P1' }));
    expect(screen.getByRole('heading', { name: 'Process aborted' })).toBeTruthy();
    expect(rowState('P1')).toContain('Terminated');
    expect(screen.getAllByRole('row').find((r) => r.textContent?.startsWith('R1'))!.children[1].textContent).toBe('P2');
    next(1);
    expect(rowState('P2')).toBe('Terminated');
    // Another recovery can be tried from the detection step.
    fireEvent.click(screen.getByRole('button', { name: 'Try another recovery' }));
    expect(screen.getByRole('heading', { name: 'Deadlock detection' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abort P2' })).toBeTruthy();
  });

  it('preempting the scanner from P2 lets P1 finish first, then P2', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Run deadlock detection' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preempt Scanner from P2' }));
    expect(screen.getByRole('heading', { name: 'Resource preempted' })).toBeTruthy();
    expect(screen.getAllByRole('row').find((r) => r.textContent?.startsWith('R2'))!.children[1].textContent).toBe('P1');
    next(2);
    expect(rowState('P1')).toBe('Terminated');
    expect(rowState('P2')).toBe('Terminated');
  });
});
