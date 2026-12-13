import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import EncryptionLab3D from '@/labs/security/EncryptionLab3D';
import { runEncryption } from '@/simulations/security/encryption';
import { aesRounds, block16, fromHex, hexBytes } from '@/simulations/security/crypto';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/encryption${q}`]}>
        <EncryptionLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const rowsOf = (name: string) => {
  const t = screen.getByRole('table', { name });
  return within(t).getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
};

describe('Encryption lab (3D)', () => {
  it('AES round 1: Detail A shows the state grid column by column, as FIPS-197 lays it out', async () => {
    renderLab('?story=disk&at=round&step=5');
    expect((await screen.findAllByText('AES: mix in the key')).length).toBeGreaterThan(0);
    const s = hexBytes(aesRounds(fromHex('2b7e151628aed2a6abf7158809cf4f3c'), block16('salary: 90,000'))[0].state);
    const rows = rowsOf('A · The 16 bytes, as AES holds them');
    expect(rows[0]).toEqual([s.slice(0, 2), s.slice(8, 10), s.slice(16, 18), s.slice(24, 26)]);
    expect(rows[1][0]).toBe(s.slice(2, 4));
  });

  it('public key: alice decrypts 2790 back to 65', async () => {
    renderLab('?story=public&at=decrypt');
    expect((await screen.findAllByText('alice decrypts with d')).length).toBeGreaterThan(0);
    expect(rowsOf('A · The arithmetic')).toEqual([
      ['alice computes', '2790^2753 mod 3233'],
      ['result', '65'],
    ]);
  });

  it('signature: a changed Windows driver is refused with Code 52', async () => {
    renderLab('?story=sign&os=windows&tampered=1&at=load');
    expect((await screen.findAllByText('Code 52: signature not verified')).length).toBeGreaterThan(0);
  });

  it('the linked topic opens a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'encryption');
    expect(topics.map((t) => t.id)).toEqual(['m13-encryption']);
    const q = new URLSearchParams(labLink('encryption', 'm13-encryption').split('?')[1]);
    expect(runEncryption({ story: 'disk', os: 'linux', tampered: false }).some((s) => s.kind === q.get('at'))).toBe(true);
  });
});
