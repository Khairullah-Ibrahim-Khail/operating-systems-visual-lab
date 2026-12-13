import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import PrivescLab3D from '@/labs/security/PrivescLab3D';
import { runPrivesc } from '@/simulations/security/privesc';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/privesc${q}`]}>
        <PrivescLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Privilege escalation lab (3D)', () => {
  it('Linux 777: bob may write the root script; Detail A shows the “other” class decided', async () => {
    renderLab('?at=write');
    expect((await screen.findAllByText('bob may write the root script!')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The permission check, rule by rule').at(-1)).toEqual(['Other', 'rwx']);
  });

  it('the root job reads /etc/shadow at the first rule', async () => {
    renderLab('?at=run');
    expect((await screen.findAllByText('bob’s line runs as root')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The permission check, rule by rule')).toEqual([['Root?', 'yes, euid 0']]);
  });

  it('Card C: with mode 755 the write is refused and the job never runs bob’s line', async () => {
    renderLab('?fixed=1');
    expect(rowsOf('bob, with each setting')).toEqual([
      ['What bob tries', 'Mode 777', 'Mode 755'],
      ['read /etc/shadow himself', 'no', 'no'],
      ['change the root script', 'yes', 'no'],
      ['his line reads /etc/shadow as root', 'yes', 'never runs'],
    ]);
  });

  it('Windows: the Users ACE allows write in the misconfigured case', async () => {
    renderLab('?os=windows&at=write');
    expect((await screen.findAllByText('bob may replace the service program!')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The permission check, rule by rule').at(-1)).toEqual(['3 Allow Users: RWX', 'mine · got W']);
  });

  it('the linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'privesc');
    expect(topics.map((t) => t.id)).toEqual(['m13-privilege-escalation']);
    const q = new URLSearchParams(labLink('privesc', 'm13-privilege-escalation').split('?')[1]);
    expect(runPrivesc({ os: 'linux', fixed: false }).some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
