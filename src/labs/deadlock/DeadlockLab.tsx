import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { need } from '@/simulations/deadlock/banker';
import type { RagStep } from '@/simulations/deadlock/rag';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { DeadlockScene, instanceTimeline } from './DeadlockScene';
import { DeadlockMachine3D } from '@/visualizations/three/DeadlockMachine3D';
import { DeadlockDiagram } from '@/visualizations/three/DeadlockDiagram';
import { MotionBudget } from '@/visualizations/three/motionBudget';
import { budgetFor } from '@/visualizations/three/motionBudget';
import { DL_SCENARIOS, bankerSteps, ragSteps, type BankerStep } from './scenarios';

/** Deadlocks lab: resource-allocation graphs (detection, recovery, prevention) and the Banker's algorithm. */
export default function DeadlockLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (DL_SCENARIOS.find((s) => s.id === params.get('scenario')) ?? DL_SCENARIOS[0]).id);
  const sc = DL_SCENARIOS.find((s) => s.id === id)!;
  const [tab, setTab] = useState<'3d' | '2d' | 'graph'>(() => (params.get('view') === '2d' ? '2d' : params.get('view') === 'graph' ? 'graph' : '3d'));
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: false });
  const rag = useMemo(() => (sc.kind === 'rag' ? ragSteps(sc) : []), [sc]);
  const bank = useMemo(() => (sc.kind === 'banker' ? bankerSteps(sc) : []), [sc]);
  const owners = useMemo(() => (sc.kind === 'rag' ? instanceTimeline(sc.setup, rag) : []), [sc, rag]);
  const total = 1 + (sc.kind === 'rag' ? rag.length : bank.length);
  const player = useStepPlayer(total, 1500, sc.id);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const k = (key: string, p?: Record<string, string | number>) => t(`dl.${key}` as MessageKey, p);
  const vec = (v: number[]) => `(${v.join(', ')})`;
  const idx = player.index - 1;
  const ragStep: RagStep | null = sc.kind === 'rag' && idx >= 0 ? rag[idx] : null;
  const tr = { duration: (budgetFor(1500, player.speed) / 1000) * 0.7, ease: [0.65, 0, 0.35, 1] as [number, number, number, number] };
  const bStep: BankerStep | null = sc.kind === 'banker' && idx >= 0 ? bank[idx] : null;

  const view = (() => {
    if (idx < 0) return { title: k(`scenario.${sc.id}.title`), body: [k(`scenario.${sc.id}.about`)] };
    if (ragStep) {
      const d = { p: ragStep.p, r: ragStep.r ?? '', granted: (ragStep.granted ?? []).map((g) => `${g.r} → ${g.p}`).join(', ') };
      const body = [k(`rag.${ragStep.kind}`, d)];
      if (ragStep.granted?.length) body.push(k('rag.granted', d));
      if (ragStep.deadlocked.length) body.push(k('rag.deadlock', { list: ragStep.deadlocked.join(', ') }));
      else if (ragStep.cycle.length) body.push(k('rag.cycleOnly', { list: ragStep.cycle.join(', ') }));
      return { title: k(`rag.title.${ragStep.deadlocked.length ? 'deadlock' : ragStep.kind}`), body };
    }
    const b = bStep!;
    const s = b.state;
    const nd = need(s);
    if (b.kind === 'request') {
      const req = sc.kind === 'banker' && sc.req ? sc.req : { i: 0, v: [] };
      const d = { p: s.names[req.i], req: vec(req.v), need: vec(nd[req.i]), avail: vec(s.available) };
      return { title: k('bank.title.request'), body: [k(`bank.request.${b.outcome}`, d)] };
    }
    if (b.kind === 'outcome') return { title: k(`bank.title.${b.outcome}`), body: [k(`bank.outcome.${b.outcome}`)] };
    // Safety algorithm step
    const sv = b.s;
    const seq = sv.sequence.map((i) => s.names[i]).join(', ');
    if (sv.i !== null) {
      const d = { p: s.names[sv.i], need: vec(nd[sv.i]), work: vec(sv.work), alloc: vec(s.allocation[sv.i]) };
      const key = sv.kind === 'finish' ? 'finish' : sv.fits ? 'fits' : 'noFit';
      return { title: k(`bank.title.${key}`), body: [k(`bank.${key}`, d)] };
    }
    return { title: k(`bank.title.${sv.kind}`), body: [k(`bank.${sv.kind}`, { work: vec(sv.work), seq })] };
  })();
  const machineLabels = {
    device: { R1: k('scene.machine.device.R1'), R2: k('scene.machine.device.R2') },
    kernel: k('scene.machine.kernel'),
    usb: k('scene.machine.usb'),
    cpu: k('scene.machine.cpu'),
    ram: k('scene.machine.ram'),
    uses: k('scene.machine.uses'),
    free: k('scene.machine.free'),
    queue: k('scene.machine.queue'),
    state: { running: k('scene.state.running'), waiting: k('scene.state.waiting'), finished: k('scene.state.finished'), aborted: k('scene.state.aborted') },
    hint: k('scene.machine.hint'),
    zoomIn: k('scene.machine.zoomIn'),
    zoomOut: k('scene.machine.zoomOut'),
    resetView: k('scene.machine.resetView'),
  };
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"`,
    gridTemplateColumns: [panels.left && '16rem', 'minmax(0,1fr)', panels.right && '23rem'].filter(Boolean).join(' '),
    gridTemplateRows: 'minmax(0,1fr)',
  };

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader subject={k(`scenario.${sc.id}.title`)} topic={k('topic')} steps={total} index={player.index} panels={panels} onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))} />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            {(['rag', 'banker'] as const).map((group) => (
              <div key={group} className="mb-4">
                <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k(`group.${group}`)}</h2>
                <ul className="mt-1.5 space-y-1">
                  {DL_SCENARIOS.filter((s) => s.kind === group).map((s) => (
                    <li key={s.id}>
                      <button onClick={() => setId(s.id)} aria-current={s.id === sc.id ? 'true' : undefined} className={`w-full border px-2 py-1.5 text-start text-[13px] ${s.id === sc.id ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}>
                        {k(`scenario.${s.id}.title`)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        <section className="relative flex min-h-0 flex-col border border-hair bg-panel p-3" style={{ gridArea: 'center' }}>
          {sc.kind === 'banker' && <div className="mb-1 text-[11px] text-ink-soft">{k('legend.banker')}</div>}
          {sc.kind === 'rag' && (
            <div className="mb-2 flex">
              {(['3d', '2d', 'graph'] as const).map((v) => (
                <button key={v} onClick={() => setTab(v)} className={`border px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${tab === v ? 'border-play bg-play text-white' : 'border-hair text-ink-soft hover:text-ink'}`}>
                  {k(v === '3d' ? 'scene.view3d' : v === '2d' ? 'scene.view2d' : 'scene.viewGraph')}
                </button>
              ))}
            </div>
          )}
          {sc.kind === 'rag' && tab === '2d' ? (
            <div className="min-h-0 flex-1">
              <MotionBudget.Provider value={tr.duration * 1000}>
                <DeadlockDiagram setup={sc.setup} step={ragStep} steps={rag} idx={idx} owners={owners[idx + 1] ?? owners[0]} labels={{ ...machineLabels, pcbs: k('scene.pcbs'), holdsKey: k('scene.holdsKey'), waitsKey: k('scene.waitsKey'), wireKey: k('scene.wireKey') }} />
              </MotionBudget.Provider>
            </div>
          ) : sc.kind === 'rag' && tab === '3d' ? (
            <div className="min-h-0 flex-1">
              <MotionBudget.Provider value={tr.duration * 1000}>
                <DeadlockMachine3D
                  setup={sc.setup}
                  step={ragStep}
                  steps={rag}
                  idx={idx}
                  owners={owners[idx + 1] ?? owners[0]}
                  labels={machineLabels}
                />
              </MotionBudget.Provider>
            </div>
          ) : sc.kind === 'rag' ? (
            <div className="min-h-0 flex-1">
              <DeadlockScene
                setup={sc.setup}
                steps={rag}
                idx={idx}
                owners={owners[idx + 1] ?? owners[0]}
                tr={tr}
                labels={{
                  processes: k('scene.processes'),
                  table: k('scene.table'),
                  rag: k('scene.rag'),
                  wfg: k('scene.wfg'),
                  holds: k('scene.holds'),
                  waitsFor: k('scene.waitsFor'),
                  queue: k('scene.queue'),
                  free: k('scene.free'),
                  state: { running: k('scene.state.running'), waiting: k('scene.state.waiting'), finished: k('scene.state.finished'), aborted: k('scene.state.aborted') },
                  cond: { title: k('scene.cond.title'), me: k('scene.cond.me'), hw: k('scene.cond.hw'), np: k('scene.cond.np'), cw: k('scene.cond.cw') },
                  yes: k('scene.yes'),
                  no: k('scene.no'),
                  broken: k('scene.broken'),
                  verdict: { deadlock: k('scene.verdict.deadlock'), cycle: k('scene.verdict.cycle'), none: k('scene.verdict.none') },
                }}
              />
            </div>
          ) : (
            <BankerTables step={bStep} base={sc.state} k={k} vec={vec} />
          )}
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>

        {panels.right && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'right' }} aria-live="polite">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t('explorer.panelStep')} · {player.index + 1} / {total}
            </div>
            <h3 className={`mt-1 text-xl font-bold uppercase tracking-[0.06em] ${/deadlock|denied|unsafe/i.test(view.title) ? 'text-danger' : 'text-ink'}`}>{view.title}</h3>
            {view.body.map((b) => (
              <p key={b} className="mt-2 text-[13px] leading-relaxed text-ink">
                {b}
              </p>
            ))}
            <div className="mt-4 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">{k('realTitle')}</span>
              {k(sc.kind === 'rag' ? 'real.rag' : 'real.banker')}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function BankerTables({ step, base, k, vec }: { step: BankerStep | null; base: import('@/simulations/deadlock/banker').BankerState; k: (key: string, p?: Record<string, string | number>) => string; vec: (v: number[]) => string }) {
  const s = step?.state ?? base;
  const nd = need(s);
  const cur = step && step.kind === 'safety' ? step.s : null;
  const work = cur ? cur.work : s.available;
  const finish = cur ? cur.finish : s.names.map(() => false);
  const seq = cur ? cur.sequence : [];
  const head = (label: string) => (
    <th colSpan={s.resources.length} className="border-b border-hair px-2 py-1 text-center text-[11px] uppercase tracking-[0.1em] text-ink-soft">
      {label}
    </th>
  );
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="mx-auto mt-4 text-[15px] text-ink">
        <thead>
          <tr>
            <th />
            {head(k('col.allocation'))}
            {head(k('col.max'))}
            {head(k('col.need'))}
            <th className="border-b border-hair px-2 py-1 text-[11px] uppercase tracking-[0.1em] text-ink-soft">{k('col.finish')}</th>
          </tr>
          <tr className="text-[11px] text-ink-soft">
            <th />
            {[0, 1, 2].map((g) => s.resources.map((r) => <th key={`${g}${r}`} className={`px-2 ${g ? '' : ''}`}>{r}</th>))}
            <th />
          </tr>
        </thead>
        <tbody>
          {s.names.map((n, i) => {
            const active = cur && cur.i === i;
            const tone = active ? (cur!.kind === 'finish' || cur!.fits ? 'bg-success/15' : 'bg-danger/10') : '';
            return (
              <tr key={n} className={`border-b border-hair/60 ${tone}`}>
                <td className="px-2 py-1.5 font-bold">{n}</td>
                {s.allocation[i].map((v, j) => (
                  <td key={`a${j}`} className="px-2 text-center">
                    {v}
                  </td>
                ))}
                {s.max[i].map((v, j) => (
                  <td key={`m${j}`} className="px-2 text-center text-ink-soft">
                    {v}
                  </td>
                ))}
                {nd[i].map((v, j) => (
                  <td key={`n${j}`} className={`px-2 text-center font-bold ${active && cur!.kind === 'check' ? (v <= work[j] ? 'text-success' : 'text-danger') : ''}`}>
                    {v}
                  </td>
                ))}
                <td className="px-2 text-center">{finish[i] ? '✓' : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-6 text-[13px]">
        <div>
          <span className="text-[11px] uppercase tracking-[0.1em] text-ink-soft">{cur ? k('col.work') : k('col.available')}</span>{' '}
          <span className="font-mono text-[16px] font-bold text-play">{vec(work)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] uppercase tracking-[0.1em] text-ink-soft">{k('col.sequence')}</span>
          {seq.length ? seq.map((i) => (
            <span key={i} className="border border-success bg-success/10 px-2 py-0.5 font-bold text-ink">
              {s.names[i]}
            </span>
          )) : <span className="text-ink-soft">—</span>}
        </div>
      </div>
    </div>
  );
}
