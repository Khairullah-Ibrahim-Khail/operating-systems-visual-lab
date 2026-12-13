import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import SyncLab3D, { futexWord, phaseOf, touchOf } from '@/labs/sync/SyncLab3D';
import { SYNC_SCENARIOS } from '@/labs/sync/scenarios';
import { runSync } from '@/simulations/sync/engine';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/synchronization${q}`]}>
        <SyncLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const scOf = (id: string) => SYNC_SCENARIOS.find((s) => s.id === id)!;
const stepsOf = (id: string) => runSync(scOf(id).setup, scOf(id).schedule);
const insOf = (id: string, i: number) => {
  const s = stepsOf(id)[i];
  return scOf(id).setup.threads.find((x) => x.name === s.thread)!.code[s.pc];
};

describe('Synchronization lab (3D)', () => {
  it('race: the lost update. Both threads add 1, but counter ends at 1', async () => {
    const st = stepsOf('race');
    expect(st[st.length - 1].state.shared.counter).toBe(1);
    // The lab has one extra step before the first instruction.
    renderLab(`?scenario=race&step=${st.length + 1}&freeze=0.5`);
    expect(await screen.findByText(`STEP ${st.length + 1} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText(/counter = 1/).length).toBeGreaterThan(0);
  });

  it('Linux mutex: B sleeps through futex(FUTEX_WAIT), and the futex word says 2 while it waits', async () => {
    const st = stepsOf('mutex');
    const i = st.findIndex((s) => s.kind === 'block');
    expect(futexWord(st[i].state.mutexes.m)).toBe(2);
    const handoff = st.findIndex((s) => s.kind === 'wake');
    expect(futexWord(st[handoff].state.mutexes.m)).toBe(1);
    expect(futexWord(st[st.length - 1].state.mutexes.m)).toBe(0);
    renderLab('?scenario=mutex&os=linux&at=block&freeze=0.5');
    expect(await screen.findByText(`STEP ${i + 2} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText(/futex\(FUTEX_WAIT\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('pthread_mutex_lock(&m);').length).toBeGreaterThan(0);
  });

  it('the moving data goes where the instruction really goes', () => {
    const race = stepsOf('race');
    expect(touchOf(race[0], insOf('race', 0), race[0].state)).toEqual({ row: 'var:counter', flow: 'read' });
    expect(touchOf(race[1], insOf('race', 1), race[1].state)).toEqual({ row: null, flow: 'reg' });
    const spin = stepsOf('spinlock');
    const s = spin.findIndex((x) => x.kind === 'spin');
    expect(touchOf(spin[s], insOf('spinlock', s), spin[s].state)).toEqual({ row: 'var:lock', flow: 'atomic' });
    const mx = stepsOf('mutex');
    const b = mx.findIndex((x) => x.kind === 'block');
    expect(touchOf(mx[b], insOf('mutex', b), mx[b].state)).toEqual({ row: 'kernel', flow: 'sleep' });
    const pe = stepsOf('peterson');
    const p = pe.findIndex((x) => x.kind === 'spin');
    expect(touchOf(pe[p], insOf('peterson', p), pe[p].state).flow).toBe('read');
    expect(touchOf(pe[p], insOf('peterson', p), pe[p].state).row).toMatch(/^var:(flagA|flagB|turn)$/);
  });

  it('phases follow the engine: a block waits, an acquire locks, a wake releases', () => {
    const mx = stepsOf('mutex');
    expect(phaseOf(mx[mx.findIndex((x) => x.kind === 'block')], undefined)).toBe('wait');
    expect(phaseOf(mx[0], insOf('mutex', 0))).toBe('lock');
    expect(phaseOf(mx[mx.findIndex((x) => x.kind === 'wake')], undefined)).toBe('release');
    expect(phaseOf(null, undefined)).toBe('run');
  });

  it('card C has one box per engine step, with the thread that ran it', () => {
    renderLab('?scenario=cas');
    stepsOf('cas').forEach((s, i) => {
      expect(screen.getByRole('button', { name: new RegExp(`^${i + 2}: ${s.thread} · `) })).toBeTruthy();
    });
  });

  it('dining philosophers end in a deadlock that the lab names', async () => {
    const st = stepsOf('philosophers');
    expect(st[st.length - 1].kind).toBe('deadlock');
    renderLab('?scenario=philosophers&at=deadlock&freeze=0.5');
    expect(await screen.findByText(`STEP ${st.length + 1} OF ${st.length + 1}`)).toBeTruthy();
    expect(screen.getAllByText(/Deadlock/).length).toBeGreaterThan(0);
  });

  it('every synchronization topic opens a real scenario at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'synchronization');
    expect(topics.length).toBeGreaterThan(10);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('synchronization', t.id).split('?')[1]);
      const sc = SYNC_SCENARIOS.find((s) => s.id === q.get('scenario'));
      expect(sc, t.id).toBeTruthy();
      const at = q.get('at');
      if (at) expect(stepsOf(sc!.id).some((s) => s.kind === at), `${t.id} at=${at}`).toBe(true);
    }
  });
});
