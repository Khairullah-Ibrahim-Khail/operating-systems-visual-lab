import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import IpcLab from '@/labs/ipc/IpcLab';

describe('IPC lab', () => {
  it('shows a blocking pipe read and switches to Windows pipes', () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/lab/ipc?scenario=pipe']}>
          <IpcLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByRole('heading', { name: 'Empty: reader blocks' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByRole('heading', { name: 'Empty: ReadFile waits' })).toBeTruthy();
  });
});
