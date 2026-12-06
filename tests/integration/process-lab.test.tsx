import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ProcessLab from '@/labs/process/ProcessLab';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/process-lifecycle${q}`]}>
        <ProcessLab />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Process lab', () => {
  it('explains fork in Linux terms and switches to Windows CreateProcess', () => {
    renderLab('?scenario=fork-exec-wait');
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByRole('heading', { name: 'fork()' })).toBeTruthy();
    expect(screen.getByText(/copy-on-write/)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByRole('heading', { name: 'CreateProcess()' })).toBeTruthy();
    expect(screen.getByText(/Windows has no fork/)).toBeTruthy();
  });
});
