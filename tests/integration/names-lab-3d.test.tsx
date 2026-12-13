import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import NamesLab3D, { NAMES_SCENARIOS } from '@/labs/fs/NamesLab3D';
import { runNames } from '@/simulations/fs/dirs';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/names${q}`]}>
        <NamesLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const stepsOf = (id: string) => {
  const sc = NAMES_SCENARIOS.find((s) => s.id === id)!;
  return runNames(sc.structure, sc.script);
};

describe('Directories and mounting lab (3D)', () => {
  it('mount: the step that crosses /mnt/usb is shown with the stick’s root, as the engine computed it', async () => {
    const r = stepsOf('mount');
    const i = r.findIndex((s) => s.kind === 'mountCross');
    renderLab('?scenario=mount&at=mountCross&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${r.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText('Cross a mount point').length).toBeGreaterThan(0);
    // Two directory reads from the SSD so far (/ and /mnt), none from RAM.
    expect(screen.getByText('2 from disk · 0 from RAM')).toBeTruthy();
    // The SSD directory under the mount point is hidden while the stick is mounted.
    expect(screen.getByText('covered by the mount: hidden')).toBeTruthy();
  });

  it('single level: the clash names the owner of notes.txt', async () => {
    renderLab('?scenario=single&at=clash');
    expect((await screen.findAllByText('Name already used')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('it belongs to ali');
  });

  it('tree: the second request reads /home from RAM, as the engine says', async () => {
    const r = stepsOf('tree');
    const cached = r.filter((s) => s.kind === 'readDir' && s.io === 'cached').map((s) => s.data.dir);
    expect(cached).toEqual(['/home']);
    renderLab(`?scenario=tree&step=${r.length}`);
    expect(await screen.findByText('5 from disk · 1 from RAM')).toBeTruthy();
  });

  it('garbage collection: after the sweep only / is left in Detail A', async () => {
    const r = stepsOf('gc');
    renderLab(`?scenario=gc&step=${r.length}`);
    expect(await screen.findByText(`STEP ${r.length + 1} OF ${r.length + 1}`)).toBeTruthy();
    expect(screen.queryByText('/home/ali')).toBeNull();
    expect(r.at(-1)!.state.dirs).toHaveProperty('root');
    expect(Object.keys(r.at(-1)!.state.dirs)).toEqual(['root']);
  });

  it('every linked Module 10 topic opens a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'names');
    expect(topics.map((t) => t.id).sort()).toEqual(['m10-directory-structures', 'm10-general-graph', 'm10-mounting', 'm10-single-level', 'm10-two-level']);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('names', t.id).split('?')[1]);
      expect(stepsOf(q.get('scenario')!).some((s) => s.kind === q.get('at')), t.id).toBe(true);
    }
  });
});
