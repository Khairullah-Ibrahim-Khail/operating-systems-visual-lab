import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import AccessLab3D from '@/labs/security/AccessLab3D';
import { runAccess, type AccessStory } from '@/simulations/security/access';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/access-control${q}`]}>
        <AccessLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Access control lab (3D)', () => {
  it('Windows DACL: the deny entry for Interns stops Ivan before the Staff allow is read', async () => {
    renderLab('?story=dacl&step=5');
    expect((await screen.findAllByText('Denied: winword.exe (Ivan) may not write plan.docx')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The access matrix now')).toEqual([
      ['Who', 'plan.docx'],
      ['winword.exe (Alice)', 'RW'],
      ['winword.exe (Ivan)', 'R-'],
      ['winword.exe (Bob)', 'R-'],
    ]);
    const answers = rowsOf('Requests and answers').slice(1).map((r) => r[3]);
    expect(answers).toEqual(['allowed', 'denied', '…', '…']);
  });

  it('Linux ACL: carol may read through her entry (r-- & mask rw-), dave gets nothing', async () => {
    renderLab('?story=acl&at=decide');
    expect((await screen.findAllByText('Allowed: carol may read plan.txt')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The access matrix now')).toEqual([
      ['Who', 'plan.txt'],
      ['alice', 'rw-'],
      ['bob', 'rw-'],
      ['carol', 'r--'],
      ['dave', '---'],
    ]);
  });

  it('set-user-ID: after execve of passwd, alice’s process has root’s rights to /etc/shadow', async () => {
    renderLab('?story=setuid&at=exec');
    expect((await screen.findAllByText('alice runs passwd')).length).toBeGreaterThan(0);
    // Before: other bits r-x on passwd and --- on shadow. After: euid 0 → read and write anything, run what has an x bit.
    expect(rowsOf('A · The access matrix now')).toEqual([
      ['Who', 'passwd', 'shadow'],
      ['alice', 'rwx', 'rw-'],
    ]);
  });

  it('an open descriptor keeps working after chmod 000', async () => {
    renderLab('?story=handle&at=useFd');
    expect((await screen.findAllByText('alice reads with fd 3')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The access matrix now')).toEqual([
      ['Who', 'notes.txt'],
      ['alice', '---'],
      ['bob', '---'],
    ]);
  });

  it('the six linked topics each open a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'access-control');
    expect(topics.map((t) => t.id).sort()).toEqual(['m13-access-control', 'm13-acls', 'm13-authorization', 'm13-capabilities', 'm13-file-permissions', 'm13-protection-domains']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('access-control', t.id).split('?')[1]);
      const run = runAccess(q.get('story') as AccessStory);
      const at = q.get('at');
      const step = Number(q.get('step'));
      expect(at ? run.some((s) => s.kind === at) : step > 0 && step <= run.length).toBe(true);
    }
  });
});
