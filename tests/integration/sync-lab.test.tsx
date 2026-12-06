import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SyncLab from '@/labs/sync/SyncLab';

describe('Synchronization lab', () => {
  it('shows the lost update and names the lock in each OS API', () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/lab/synchronization?scenario=mutex']}>
          <SyncLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getAllByText(/acquire\(m\);/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    expect(screen.getAllByText(/pthread_mutex_lock\(&m\);/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    expect(screen.getAllByText(/EnterCriticalSection\(&m\);/).length).toBeGreaterThan(0);
  });
});
