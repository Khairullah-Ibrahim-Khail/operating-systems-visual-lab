import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import RaidLab3D from '@/labs/disk/RaidLab3D';
import { runRaid, type RaidLevel, type RaidStory } from '@/simulations/disk/raid';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/raid${q}`]}>
        <RaidLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('RAID lab (3D)', () => {
  it('the comparison table: space, failures survived, small-write cost and textbook MTTDL', async () => {
    renderLab('?level=raid5');
    const t = await screen.findByRole('table', { name: 'The five levels side by side' });
    const rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
    // MTTF 100,000 h, MTTR 10 h: RAID 1 = 100,000² / 20 h = 57,078 years → 57,000; RAID 0 = 25,000 h = 2.9 years.
    expect(rows).toEqual(['RAID 016 TB012.9', 'RAID 14 TB1257,000', 'RAID 512 TB149,500', 'RAID 68 TB2647.6 million', 'RAID 108 TB1229,000']);
  });

  it('RAID 5 small write: the XOR worked out bit by bit, new P = 3C ⊕ 53 ⊕ 73 = 1C', async () => {
    renderLab('?level=raid5&at=updWrite');
    expect((await screen.findAllByText('A small write')).length).toBeGreaterThan(0);
    const t = screen.getByRole('table', { name: 'A · The arithmetic' });
    expect(within(t).getAllByRole('row').map((r) => r.textContent)).toEqual(['old P3C0011 1100', '⊕old D1530101 0011', '⊕new D1730111 0011', '=new P1C0001 1100']);
    expect(document.body.textContent).toContain('4 disk operations');
  });

  it('RAID 6 with two failed disks rebuilds D0 and D1 from P and Q', async () => {
    renderLab('?level=raid6&story=two&at=rebuild');
    expect((await screen.findAllByText('Rebuilding a stripe')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('gives 4F and 73');
  });

  it('RAID 0: one failed disk loses D1 and D5', async () => {
    renderLab('?level=raid0&at=lost');
    expect((await screen.findAllByText('Data lost')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('D1, D5 are lost');
  });

  it('the 7 RAID topics open a real event of the engine', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'raid');
    expect(topics.map((t) => t.id).sort()).toEqual(['m12-raid', 'm12-raid0', 'm12-raid1', 'm12-raid10', 'm12-raid5', 'm12-raid6', 'm12-reliability']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('raid', t.id).split('?')[1]);
      const run = runRaid(q.get('level') as RaidLevel, (q.get('story') ?? 'one') as RaidStory);
      expect(run.some((s) => s.kind === q.get('at'))).toBe(true);
    }
  });
});
