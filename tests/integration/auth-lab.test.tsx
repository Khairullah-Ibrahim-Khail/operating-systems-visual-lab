import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import AuthLab3D from '@/labs/security/AuthLab3D';
import { runAuth } from '@/simulations/security/auth';
import { ntHash, sha256, utf8 } from '@/simulations/security/hashes';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/auth${q}`]}>
        <AuthLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Password authentication lab (3D)', () => {
  it('Linux: Detail A shows the full computed and stored hashes, equal', async () => {
    renderLab('?at=compare');
    expect((await screen.findAllByText('The two hashes are the same')).length).toBeGreaterThan(0);
    const h = sha256(utf8('Qw7rT2sunflower'));
    expect(rowsOf('A · The hashes, in full')).toEqual([
      ['Typed', '•••••••••'],
      ['Salt', 'Qw7rT2'],
      ['Computed', h],
      ['Stored', h],
    ]);
  });

  it('a typo: different hashes, "Login incorrect"', async () => {
    renderLab('?right=0&at=result');
    expect((await screen.findAllByText('Login incorrect')).length).toBeGreaterThan(0);
  });

  it('salt off: bob and carol share a hash and one guess cracks both', async () => {
    renderLab('?salt=0&at=done');
    expect((await screen.findAllByText('Same hash, same password')).length).toBeGreaterThan(0);
    const rows = rowsOf('What /etc/shadow holds');
    expect(rows[2][1]).toBe(rows[3][1]);
    expect(rows.slice(1).map((r) => r[2])).toEqual(['—', 'letmein', 'letmein']);
  });

  it('Windows: the NT hash (MD4 of UTF-16LE) is computed, with no salt column', async () => {
    renderLab('?os=windows&at=compare');
    expect((await screen.findAllByText('The two hashes are the same')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The hashes, in full')[1]).toEqual(['Computed', ntHash('sunflower')]);
    expect(rowsOf('What SAM holds')[0]).toEqual(['User', 'Stored hash', 'Cracked']);
  });

  it('the linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'auth');
    expect(topics.map((t) => t.id)).toEqual(['m13-authentication']);
    const q = new URLSearchParams(labLink('auth', 'm13-authentication').split('?')[1]);
    expect(runAuth({ os: 'linux', right: true, salt: true }).some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
