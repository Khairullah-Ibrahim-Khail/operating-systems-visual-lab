import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { THREAD_SCENARIOS, amdahl, runThreads, type Model, type ThreadsSetup, type ThreadsStep } from '@/simulations/threads/engine';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { ThreadsScene } from '@/visualizations/three/ThreadsScene';
import { MotionBudget, budgetFor } from '@/visualizations/three/motionBudget';
import { canUseWebGL } from '@/visualizations/three/CpuMachine3D';
import { processHue } from '@/visualizations/processes/processColors';

const STATE_COLOR: Record<string, string> = { new: 'var(--ink-soft)', ready: '#16a34a', running: '#2563eb', blocked: '#d97706', done: 'var(--ink-soft)' };

/** Threads lab: one process, several threads, a threading model and a multicore CPU. */
export default function ThreadsLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (THREAD_SCENARIOS.find((s) => s.id === params.get('scenario')) ?? THREAD_SCENARIOS[0]).id);
  const sc = THREAD_SCENARIOS.find((s) => s.id === id)!;
  const [model, setModel] = useState<Model>(sc.setup.model);
  const [cores, setCores] = useState(sc.setup.cores);
  useEffect(() => {
    setModel(sc.setup.model);
    setCores(sc.setup.cores);
  }, [sc]);
  const setup: ThreadsSetup = useMemo(() => ({ ...sc.setup, model, cores }), [sc, model, cores]);
  const steps = useMemo<Array<ThreadsStep | null>>(() => [null, ...runThreads(setup)], [setup]);
  const player = useStepPlayer(steps.length, 1300, JSON.stringify(setup));
  usePlaybackKeys(player);
  useEffect(() => {
    const n = Number(params.get('step'));
    if (n > 0) player.seek(n - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: true });
  const [p, setP] = useState(0.9);
  const [n, setN] = useState(4);
  const webgl = useMemo(() => canUseWebGL(), []);
  const k = (key: string, v?: Record<string, string | number>) => t(`thr.${key}` as MessageKey, v);
  const step = steps[Math.min(player.index, steps.length - 1)];
  const st = step?.state;
  const lines = step
    ? step.events
        .filter((e) => e.kind !== 'idle')
        .flatMap((e) => {
          const line = k(`ev.${e.kind}`, { ut: e.ut ?? '', kt: e.kt ?? '', core: e.core ?? '', task: e.task ?? '', other: e.other ?? '' });
          return e.kind === 'block' && model === 'many-to-one' ? [line, k('ev.blockAll')] : [line];
        })
    : [];
  const ticks = steps.length - 1;
  const oneCore = useMemo(() => runThreads({ ...setup, cores: 1 }).length, [setup]);
  const twoCores = useMemo(() => runThreads({ ...setup, cores: 2 }).length, [setup]);
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"${panels.bottom ? ` "${[panels.left && 'left', 'bottom', panels.right && 'bottom'].filter(Boolean).join(' ')}"` : ''}`,
    gridTemplateColumns: [panels.left && '15rem', 'minmax(0,1fr)', panels.right && '24rem'].filter(Boolean).join(' '),
    gridTemplateRows: panels.bottom ? 'minmax(0,1fr) 11rem' : 'minmax(0,1fr)',
  };
  const labels = Object.fromEntries(['process', 'shared', 'code', 'data', 'heap', 'files', 'stack', 'kernel', 'kthread', 'core', 'ssd', 'idle', 'tasks', 'done', 'hint', 'zoomIn', 'zoomOut', 'resetView'].map((x) => [x, k(`scene.${x}`)])) as unknown as Parameters<typeof ThreadsScene>[0]['labels'];

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader subject={k(`scenario.${id}.title`)} topic={k('topic')} steps={steps.length} index={player.index} panels={panels} onTogglePanel={(x) => setPanels((o) => ({ ...o, [x]: !o[x] }))} />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k('scenarios')}</h2>
            <ul className="mt-1.5 space-y-1">
              {THREAD_SCENARIOS.map((s) => (
                <li key={s.id}>
                  <button onClick={() => setId(s.id)} aria-current={s.id === id ? 'true' : undefined} className={`w-full border px-2 py-1.5 text-start text-[13px] ${s.id === id ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}>
                    {k(`scenario.${s.id}.title`)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="relative flex min-h-0 flex-col border border-hair bg-panel p-3" style={{ gridArea: 'center' }}>
          <div className="mb-2 flex flex-wrap items-center gap-4 text-[12px] font-bold text-ink">
            <label className="flex items-center gap-1.5">
              {k('model')}
              <select value={model} onChange={(e) => setModel(e.target.value as Model)} className="border border-hair bg-panel px-1 py-0.5">
                {(['one-to-one', 'many-to-one', 'many-to-many'] as const).map((m) => (
                  <option key={m} value={m}>
                    {k(`models.${m}`)}
                  </option>
                ))}
              </select>
            </label>
            <span className="flex items-center gap-1">
              {k('cores')}
              {[1, 2, 4].map((c) => (
                <button key={c} onClick={() => setCores(c)} className={`border px-2 py-0.5 ${cores === c ? 'border-play bg-play text-white' : 'border-hair text-ink-soft'}`}>
                  {c}
                </button>
              ))}
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(1300, player.speed)}>
              {webgl ? <ThreadsScene setup={setup} step={step} labels={labels} /> : <p className="p-4 text-[13px] text-ink-soft">WebGL is not available in this browser.</p>}
            </MotionBudget.Provider>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>
        {panels.right && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'right' }} aria-live="polite">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t('explorer.panelStep')} · {player.index + 1} / {steps.length}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">{step ? `t = ${step.t}` : k(`scenario.${id}.title`)}</h3>
            {step ? (lines.length ? lines : [k('ev.none')]).map((l, i) => <p key={i} className="mt-2 text-[13px] leading-relaxed text-ink">{l}</p>) : <p className="mt-2 text-[13px] leading-relaxed text-ink">{k(`scenario.${id}.about`)}</p>}
            <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">{k('tcb.title')}</h4>
            <table className="mt-1 w-full text-[12px] text-ink">
              <thead className="text-[10.5px] uppercase tracking-[0.06em] text-ink-soft">
                <tr>
                  {(['thread', 'state', 'pc', 'kt', 'core', 'cpu', 'tls'] as const).map((h) => (
                    <th key={h} className="text-start">{k(`tcb.${h}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {setup.threads.map((th, i) => {
                  const u = st?.users[i];
                  const core = st ? st.cores.findIndex((c) => c.ut === th.id) : -1;
                  const kt = setup.model === 'one-to-one' ? i : setup.model === 'many-to-one' ? 0 : st ? st.kernels.findIndex((x) => x.ut === th.id) : -1;
                  return (
                    <tr key={th.id} className="border-t border-hair/60">
                      <td className="py-0.5 font-bold" style={{ color: `hsl(${processHue(i)} 60% 42%)` }}>{th.id}</td>
                      <td className="font-bold" style={{ color: STATE_COLOR[u?.state ?? 'new'] }}>{u?.state ?? 'new'}</td>
                      <td className="font-mono">{u?.pc ?? 0}</td>
                      <td className="font-mono">{kt >= 0 ? kt : '—'}</td>
                      <td className="font-mono">{core >= 0 ? core : '—'}</td>
                      <td className="font-mono">{u?.cpuTicks ?? 0}</td>
                      <td className="font-mono">{u?.tls ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1 text-[11px] leading-snug text-ink-soft">{k('tlsNote', { n: st?.sharedCounter ?? 0 })}</p>
            {(id === 'concurrency' || id === 'parallelism') && <p className="mt-2 text-[12px] font-bold text-ink">{k('measured', { a: oneCore, b: twoCores })}</p>}
            <div className="mt-3 border border-hair bg-xbg p-2.5 text-[12px] text-ink">
              <div className="text-[11px] font-bold uppercase tracking-[0.1em]">{k('amdahl.title')}</div>
              <label className="mt-1 flex items-center gap-2">
                {k('amdahl.p')} {Math.round(p * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={p} onChange={(e) => setP(Number(e.target.value))} className="flex-1" />
              </label>
              <label className="mt-1 flex items-center gap-2">
                {k('amdahl.n')}
                {[1, 2, 4, 8, 16].map((c) => (
                  <button key={c} onClick={() => setN(c)} className={`border px-1.5 ${n === c ? 'border-play bg-play text-white' : 'border-hair'}`}>
                    {c}
                  </button>
                ))}
              </label>
              <p className="mt-1">{k('amdahl.result', { s: amdahl(p, n).toFixed(2), max: p >= 1 ? '∞' : (1 / (1 - p)).toFixed(1) })}</p>
            </div>
            {(['linux', 'windows', 'history'] as const).map((x) => (
              <div key={x} className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
                {k(`real.${x}`)}
              </div>
            ))}
          </section>
        )}
        {panels.bottom && (
          <section className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3" style={{ gridArea: 'bottom' }}>
            <h2 className="text-[13px] font-bold uppercase tracking-[0.12em] text-ink">{k('gantt')}</h2>
            <div className="mt-2 min-h-0 flex-1 overflow-auto">
              <table className="text-[11px] text-ink">
                <thead>
                  <tr>
                    <th className="px-2 text-start">{k('scene.core')}</th>
                    {Array.from({ length: ticks }, (_, i) => (
                      <th key={i} className={`w-8 text-center font-mono ${step?.t === i ? 'bg-play/15' : ''}`}>{i}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: cores }, (_, c) => (
                    <tr key={c} className="border-t border-hair/50">
                      <td className="px-2 font-bold">{c}</td>
                      {steps.slice(1).map((s, i) => {
                        const ut = s!.ran[c];
                        const shown = player.index > 0 && i <= (step?.t ?? -1);
                        const idx = setup.threads.findIndex((x) => x.id === ut);
                        return (
                          <td key={i} className="h-6 text-center font-mono font-bold" style={{ background: shown && ut ? `hsl(${processHue(idx)} 60% 80%)` : undefined }}>
                            {shown && ut ? ut : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
