import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import ThrLab3D, { mainEvent, phaseOf } from '@/labs/threads/ThrLab3D';
import { THREAD_SCENARIOS, runThreads } from '@/simulations/threads/engine';
import { curriculum } from '@/curriculum/registry';
import { labLink } from '@/curriculum/labLinks';

const renderLab = (q = '') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/threads${q}`]}>
        <ThrLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
const stepsOf = (id: string) => runThreads(THREAD_SCENARIOS.find((s) => s.id === id)!.setup);
const head = (id: string, i: number) => {
  const st = stepsOf(id);
  return `TICK ${st[i].t} · STEP ${i + 1} OF ${st.length}`;
};
const rowOf = (ut: string) => within(screen.getByRole('table', { name: 'Thread control blocks (one per thread)' })).getByText(ut).closest('tr')!;

describe('Threads lab (3D)', () => {
  it('one-to-one: T2 blocks on the disk while the other threads keep both cores busy', async () => {
    const st = stepsOf('one-to-one');
    const i = st.findIndex((s) => s.events.some((e) => e.kind === 'block'));
    renderLab('?scenario=one-to-one&at=block&freeze=0.5');
    expect(await screen.findByText(head('one-to-one', i))).toBeTruthy();
    expect(within(rowOf('T2')).getByText('blocked: disk')).toBeTruthy();
    // Kernel threads are scheduled separately: in the next tick both cores still run a thread.
    expect(st[i + 1].ran.filter(Boolean).length).toBe(2);
  });

  it('many-to-one: one blocking call stops the whole process, and only one core is ever used', async () => {
    const st = stepsOf('many-to-one');
    for (const s of st) expect(s.ran.filter(Boolean).length).toBeLessThanOrEqual(1);
    const i = st.findIndex((s) => s.events.some((e) => e.kind === 'block'));
    renderLab('?scenario=many-to-one&at=block&freeze=0.5');
    expect(await screen.findByText(head('many-to-one', i))).toBeTruthy();
    expect(screen.getAllByText(/every thread of the process/).length).toBeGreaterThan(0);
  });

  it('card C draws exactly what the engine ran on each core in each tick', () => {
    renderLab('?scenario=parallelism');
    const st = stepsOf('parallelism');
    st.forEach((s, i) =>
      s.ran.forEach((ut, c) => {
        expect(screen.getByRole('button', { name: `t = ${s.t}, CPU${c}: ${ut ?? 'idle'}` })).toBeTruthy();
        void i;
      }),
    );
  });

  it('join: the main thread shows "blocked: join" until its child exits', async () => {
    const st = stepsOf('join');
    const i = st.findIndex((s) => s.events.some((e) => e.kind === 'exit'));
    renderLab('?scenario=join&at=exit&freeze=0.5');
    expect(await screen.findByText(head('join', i))).toBeTruthy();
    const waiting = st[i].state.users.filter((u) => u.state === 'blocked');
    expect(waiting.length).toBeGreaterThan(0);
    for (const u of waiting) expect(within(rowOf(u.id)).getByText('blocked: join')).toBeTruthy();
  });

  it('thread pool: card A counts the finished tasks from the engine', async () => {
    const st = stepsOf('pool');
    const i = st.findIndex((s) => s.events.some((e) => e.kind === 'taskDone'));
    renderLab('?scenario=pool&at=taskDone&freeze=0.5');
    expect(await screen.findByText(head('pool', i))).toBeTruthy();
    const total = THREAD_SCENARIOS.find((s) => s.id === 'pool')!.setup.tasks!;
    expect(screen.getByText(`${st[i].state.tasksDone.length} / ${total}`)).toBeTruthy();
  });

  it('the main event and its phase', () => {
    expect(mainEvent({ t: 0, ran: [], events: [{ kind: 'run', ut: 'T1' }, { kind: 'block', ut: 'T2' }], state: {} as never })!.kind).toBe('block');
    expect(phaseOf({ kind: 'create', ut: 'T1' })).toBe('create');
    expect(phaseOf({ kind: 'joined', ut: 'T1' })).toBe('wait');
    expect(phaseOf({ kind: 'exit', ut: 'T1' })).toBe('end');
    expect(phaseOf(null)).toBe('run');
  });

  it('every thread topic opens a real scenario at a real event', () => {
    const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId === 'threads');
    expect(topics.length).toBeGreaterThan(10);
    for (const t of topics) {
      const q = new URLSearchParams(labLink('threads', t.id).split('?')[1]);
      const sc = THREAD_SCENARIOS.find((s) => s.id === q.get('scenario'));
      expect(sc, t.id).toBeTruthy();
      const at = q.get('at');
      if (at) expect(stepsOf(sc!.id).some((s) => s.events.some((e) => e.kind === at)), `${t.id} at=${at}`).toBe(true);
    }
  });
});
