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
