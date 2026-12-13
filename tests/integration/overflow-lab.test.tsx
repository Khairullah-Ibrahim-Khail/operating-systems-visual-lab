import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import OverflowLab3D from '@/labs/security/OverflowLab3D';
import { runOverflow } from '@/simulations/security/overflow';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/overflow${q}`]}>
        <OverflowLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Stack buffer overflow lab (3D)', () => {
  it('no defences, after the copy: Detail A shows the return address replaced by the buffer’s address', async () => {
    renderLab('?input=attack&at=ret');
    expect((await screen.findAllByText('RET loads the attacker’s address')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The stack frame, highest address first')).toEqual([
      ['Address', 'What', 'Holds now'],
      ['0x7fffffffe3e8', 'return address', '0x7fffffffe3d0'],
      ['0x7fffffffe3e0', 'saved RBP', 'BBBBBBBB'],
      ['0x7fffffffe3d8', 'name[8..15]', 'attacker code'],
      ['0x7fffffffe3d0', 'name[0..7]', 'attacker code'],
    ]);
  });

  it('canary on: the check finds AAAAAAAA and the program is stopped before RET', async () => {
    renderLab('?input=attack&canary=1&at=abort');
    expect((await screen.findAllByText('The program is stopped')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/stack smashing detected/).length).toBeGreaterThan(0);
  });

  it('Card C lists all 8 mixes, and only the mix with no defence is taken over (as the engine says)', async () => {
    renderLab('?input=attack');
    const rows = rowsOf('The same attack with every mix of defences').slice(1);
    expect(rows.length).toBe(8);
    expect(rows.filter((r) => r[3] === 'Taken over')).toEqual([['—', '—', '—', 'Taken over']]);
    expect(rows[1]).toEqual(['✓', '—', '—', 'Stopped by Stack canary']);
    expect(rows[2]).toEqual(['—', '✓', '—', 'Stopped by NX']);
    expect(rows[4]).toEqual(['—', '—', '✓', 'Stopped by ASLR']);
  });

  it('Windows: MSVC frame without a saved RBP, the /GS cookie, the EXE’s return address', async () => {
    renderLab('?os=windows&input=normal&canary=1&at=returned');
    expect((await screen.findAllByText('Back in main')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The stack frame, highest address first')).toEqual([
      ['Address', 'What', 'Holds now'],
      ['0x14fe58', 'return address', '0x14000109a'],
      ['0x14fe50', 'cookie ^ RSP', '0x9a3c51e07f28d200'],
      ['0x14fe48', 'name[8..15]', '?? ?? ?? ??'],
      ['0x14fe40', 'name[0..7]', '"alice\\0"'],
    ]);
  });

  it('the linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'overflow');
    expect(topics.map((t) => t.id)).toEqual(['m13-buffer-overflow']);
    const q = new URLSearchParams(labLink('overflow', 'm13-buffer-overflow').split('?')[1]);
    const run = runOverflow(q.get('input') as 'attack', { canary: false, nx: false, aslr: false });
    expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
