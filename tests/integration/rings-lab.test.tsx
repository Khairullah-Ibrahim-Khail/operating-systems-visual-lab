import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import RingsLab3D from '@/labs/security/RingsLab3D';
import { runRings, type RingOs, type RingStory } from '@/simulations/security/rings';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/rings${q}`]}>
        <RingsLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('User and kernel mode lab (3D)', () => {
  it('syscall on Linux: Detail A lists what the CPU changed (RCX = 0x401018, CS = 0x10)', async () => {
    renderLab('?story=syscall&at=trap');
    expect((await screen.findAllByText('syscall: into the kernel')).length).toBeGreaterThan(0);
    expect(rowsOf('A · What changed in the CPU')).toEqual([
      ['RCX', '← 0x401018'],
      ['R11', '← 0x246 (IF=1)'],
      ['CS', '← 0x10 (CPL 0)'],
      ['RIP', '← entry_SYSCALL_64'],
    ]);
  });

  it('writing to the code page: the MMU check fails on R/W and the error code is 0x7', async () => {
    renderLab('?story=pages&at=fault');
    expect((await screen.findAllByText('Write to a read-only page')).length).toBeGreaterThan(0);
    expect(rowsOf('The MMU check')).toEqual([
      ['Is there a page? (P)', 'yes'],
      ['May user mode use it? (U/S)', 'yes'],
      ['May it be written? (R/W)', 'no, read-only'],
      ['May code run from it? (NX)', 'yes'],
    ]);
    expect(screen.getAllByText(/= P 1, W 1, U 1, I 0/).length).toBeGreaterThan(0);
  });

  it('Windows: hlt in user mode ends the program with 0xC0000096', async () => {
    renderLab('?os=windows&story=priv&at=end');
    expect((await screen.findAllByText('The program is ended')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Output').textContent).toContain('0xC0000096 STATUS_PRIVILEGED_INSTRUCTION');
  });

  it('the four linked topics each open a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'rings');
    expect(topics.map((t) => t.id).sort()).toEqual(['m13-memory-protection', 'm13-privilege-levels', 'm13-process-isolation', 'm13-user-kernel-mode']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('rings', t.id).split('?')[1]);
      const run = runRings(q.get('story') as RingStory, (q.get('os') ?? 'linux') as RingOs);
      expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
