import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SandboxLab3D from '@/labs/security/SandboxLab3D';
import { runSandbox, type Lsm } from '@/simulations/security/sandbox';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/sandbox${q}`]}>
        <SandboxLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Sandboxing lab (3D)', () => {
  it('Linux + AppArmor, the SSH key: Detail A shows seccomp yes, permissions yes, AppArmor no', async () => {
    renderLab('?sandbox=1&at=result&req=key');
    expect((await screen.findAllByText('Refused')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The layers for this request')).toEqual([
      ['seccomp', 'Is this system call on the list?', 'ALLOW'],
      ['Permissions', 'Do the permission bits allow it?', 'yes'],
      ['AppArmor', 'Does the policy allow it?', 'no'],
    ]);
  });

  it('Card C compares both runs, with the values the engine computed', async () => {
    renderLab('?sandbox=1');
    expect(rowsOf('The four requests, without and with the sandbox')).toEqual([
      ['Request', 'No sandbox', 'Sandbox'],
      ['1 Read the document', 'fd 3', 'fd 3'],
      ['2 Read the SSH key', 'fd 4', '-1 EACCES (Permission denied)'],
      ['3 Use the network', 'fd 4 (a TCP socket)', '-1 EPERM (Operation not permitted)'],
      ['4 Start a shell', '/bin/sh is running', 'killed by SIGSYS'],
    ]);
  });

  it('SELinux: the AVC line is shown when it is written', async () => {
    renderLab('?sandbox=1&lsm=selinux&at=log');
    expect((await screen.findAllByText('A line goes into the audit log')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/tcontext=unconfined_u:object_r:ssh_home_t:s0/).length).toBeGreaterThan(0);
  });

  it('Windows: the user check passes, the AppContainer check fails', async () => {
    renderLab('?os=windows&sandbox=1&at=result&req=key');
    expect((await screen.findAllByText('Refused')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The layers for this request')).toEqual([
      ['Integrity', 'Is it a write to a higher level?', 'yes'],
      ['DACL: user', 'Does the DACL allow the user?', 'yes'],
      ['DACL: app', 'Does the DACL allow the app?', 'no'],
    ]);
  });

  it('the linked topics open real events of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'sandbox');
    expect(topics.map((t) => t.id).sort()).toEqual(['m13-os-security-mechanisms', 'm13-sandboxing']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('sandbox', t.id).split('?')[1]);
      const run = runSandbox({ os: 'linux', sandbox: q.get('sandbox') === '1', lsm: (q.get('lsm') ?? 'apparmor') as Lsm });
      expect(run.some((s) => s.kind === q.get('at') && (!q.get('req') || s.data.req === q.get('req')))).toBe(true);
    }
  });
});
