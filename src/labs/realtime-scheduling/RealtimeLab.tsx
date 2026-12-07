import { budgetFor } from '@/visualizations/three/motionBudget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { analyze, simulateRt, validateRt, type RtAlgorithm, type RtStep, type RtTask } from '@/simulations/realtime/engine';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { colorMap } from '@/visualizations/processes/processColors';
import { EVENT_COLORS, type EventKind } from '@/visualizations/eventColors';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { RtTimeline } from './RtTimeline';
import { RtTaskDialog } from './RtTaskDialog';
import { RT_PRESETS, getRtPreset } from './presets';

type Step = { kind: 'intro' } | { kind: 'summary' } | RtStep;

const KIND: Record<string, EventKind> = { release: 'arrival', run: 'run', preempt: 'interrupt', complete: 'exit', miss: 'interrupt', idle: 'idle' };

/** Real-time scheduling lab: periodic tasks under RMS or EDF over one hyperperiod. */
export default function RealtimeLab() {
  const { t, formatNumber } = useI18n();
  const [params] = useSearchParams();
  const initial = getRtPreset(params.get('preset')) ?? RT_PRESETS[0];
  const [tasks, setTasks] = useState<RtTask[]>(initial.tasks);
  const [presetId, setPresetId] = useState(initial.id);
  const [algo, setAlgo] = useState<RtAlgorithm>(params.get('algo') === 'edf' ? 'edf' : initial.algo);
  const [editing, setEditing] = useState(false);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: true });

  const run = useMemo(() => simulateRt(tasks, algo), [tasks, algo]);
  const an = useMemo(() => analyze(tasks), [tasks]);
  const colors = useMemo(() => colorMap(tasks.map((x) => x.id)), [tasks]);
  const steps = useMemo<Step[]>(() => [{ kind: 'intro' }, ...run.steps, { kind: 'summary' }], [run]);
  const player = useStepPlayer(steps.length, 1100, `${algo}|${JSON.stringify(tasks)}`);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = steps[Math.min(player.index, steps.length - 1)];
  const now = step.kind === 'intro' ? 0 : step.kind === 'summary' ? run.horizon : (step.end ?? step.time);
  const state = step.kind === 'intro' ? null : step.kind === 'summary' ? run.steps[run.steps.length - 1]?.state ?? null : step.state;
  const keyOf = (j: { task: string; deadline: number }) => (algo === 'rms' ? tasks.find((x) => x.id === j.task)?.t ?? 0 : j.deadline);
  const k = (key: string, p?: Record<string, string | number>) => t(key as MessageKey, p);
  const fmt = (n: number, d = 3) => formatNumber(n, d);

  // Step explanation
  const view = (() => {
    if (step.kind === 'intro')
      return { title: k(`rt.algo.${algo}`), subtitle: k('rt.intro.subtitle'), body: [k(`rt.about.${algo}`), k('rt.model')], note: k(`rt.linux.${algo}`) };
    if (step.kind === 'summary') {
      const missed = run.misses.length;
      return { title: k('rt.step.summary.title'), subtitle: k('rt.step.summary.subtitle', { h: run.horizon }), body: [missed ? k('rt.step.summary.missed', { n: missed }) : k('rt.step.summary.ok')], note: '' };
    }
    const d = step.data;
    const job = `${d.task}#${d.k}`;
    switch (step.kind) {
      case 'release':
        return { title: k('rt.step.release.title'), subtitle: job, body: [k('rt.step.release.body', { job, c: d.c, deadline: d.deadline })], note: '' };
      case 'run':
        return { title: k('rt.step.run.title'), subtitle: job, body: [k(`rt.step.run.${algo}`, { job, key: d.key, candidates: d.candidates })], note: '' };
      case 'preempt':
        return { title: k('rt.step.preempt.title'), subtitle: `${job} → ${d.by}#${d.byK}`, body: [k(`rt.step.preempt.${algo}`, { job, by: `${d.by}#${d.byK}`, key: d.key })], note: '' };
      case 'complete':
        return {
          title: k('rt.step.complete.title'),
          subtitle: job,
          body: [k(Number(d.late) > 0 ? 'rt.step.complete.late' : 'rt.step.complete.ok', { job, time: step.time, response: d.response, deadline: d.deadline, late: d.late })],
          note: '',
        };
      case 'miss':
        return { title: k('rt.step.miss.title'), subtitle: job, body: [k('rt.step.miss.body', { job, remaining: d.remaining, time: step.time })], note: '' };
      default:
        return { title: k('rt.step.idle.title'), subtitle: '', body: [k('rt.step.idle.body', { time: step.time, end: step.end ?? step.time })], note: '' };
    }
  })();

  const seekTime = (tm: number) => {
    let best = 0;
    for (let i = 1; i < steps.length - 1; i++) {
      const s = steps[i] as RtStep;
      if (s.time <= tm) best = i;
    }
    player.seek(tm >= run.horizon ? steps.length - 1 : best);
  };

  const togglePanel = (p: PanelKey) => setPanels((x) => ({ ...x, [p]: !x[p] }));
  const algoSwitch = (
    <div className="flex shrink-0 border border-hair" role="radiogroup" aria-label={k('rt.algoSwitch')}>
      {(['rms', 'edf'] as const).map((a, i) => (
        <button
          key={a}
          role="radio"
          aria-checked={algo === a}
          onClick={() => setAlgo(a)}
          title={k(`rt.algo.${a}`)}
          className={`h-10 px-4 text-xs font-bold uppercase tracking-[0.1em] ${i ? 'border-s border-hair' : ''} ${algo === a ? 'bg-play text-white' : 'text-ink hover:bg-xbg'}`}
        >
          {a.toUpperCase()}
        </button>
      ))}
    </div>
  );

  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"${panels.bottom ? ` "${[panels.left && 'left', 'bottom', panels.right && 'bottom'].filter(Boolean).join(' ')}"` : ''}`,
    gridTemplateColumns: [panels.left && '17rem', 'minmax(0,1fr)', panels.right && '23rem'].filter(Boolean).join(' '),
    gridTemplateRows: panels.bottom ? 'minmax(0,1fr) 11.5rem' : 'minmax(0,1fr)',
  };
  const verdict = (ok: boolean) => (ok ? <Check size={14} className="text-success" aria-label="yes" /> : <X size={14} className="text-danger" aria-label="no" />);

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader
        subject={k(`rt.algo.${algo}`)}
        topic={k('rt.topic')}
        steps={steps.length}
        index={player.index}
        onEdit={() => setEditing(true)}
        editLabel={k('rt.editTasks')}
        panels={panels}
        onTogglePanel={togglePanel}
        extra={algoSwitch}
      />

      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.08em] text-ink">{k('rt.taskSet')}</h2>
            <table className="mt-2 w-full text-[13px] text-ink">
              <thead className="text-[11px] uppercase tracking-[0.08em] text-ink-soft">
                <tr>
                  <th className="py-1 text-start">{k('rt.col.task')}</th>
                  <th className="py-1 text-end">C</th>
                  <th className="py-1 text-end">T</th>
                  <th className="py-1 text-end">D</th>
                  <th className="py-1 text-end">C/T</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((x) => (
                  <tr key={x.id} className="border-t border-hair/70">
                    <td className="py-1.5">
                      <span className="me-1.5 inline-block h-3 w-3 align-middle" style={{ background: colors[x.id]?.fill }} aria-hidden />
                      <span className="font-bold">{x.id}</span>
                    </td>
                    <td className="py-1.5 text-end">{x.c}</td>
                    <td className="py-1.5 text-end">{x.t}</td>
                    <td className="py-1.5 text-end">{x.d ?? x.t}</td>
                    <td className="py-1.5 text-end">{fmt(x.c / x.t, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 className="mt-5 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k('rt.tests')}</h3>
            <dl className="mt-1 text-[12.5px] text-ink">
              <div className="flex justify-between border-b border-hair py-1.5">
                <dt>{k('rt.utilization')}</dt>
                <dd className="font-bold">U = {fmt(an.utilization)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-hair py-1.5">
                <dt title={k('rt.boundHint')}>{k('rt.rmsBound', { n: tasks.length })}</dt>
                <dd className="flex items-center gap-1.5">
                  {fmt(an.rmsBound)} {an.implicitDeadlines && verdict(an.rmsBoundPasses)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-hair py-1.5">
                <dt title={k('rt.rtaHint')}>{k('rt.rmsExact')}</dt>
                <dd>{verdict(an.rmsExact)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-hair py-1.5">
                <dt>{k('rt.edfTest')}</dt>
                <dd>{an.implicitDeadlines ? verdict(an.edfPasses) : <span className="text-ink-soft">—</span>}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11.5px] leading-snug text-ink-soft">
              {k('rt.responseTimes')}: {tasks.map((x) => `${x.id} ${an.responseTimes[x.id] ?? '✕'}`).join(' · ')}
            </p>

            <h3 className="mt-5 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k('rt.examples')}</h3>
            <ul className="mt-1 space-y-1">
              {RT_PRESETS.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => {
                      setTasks(p.tasks);
                      setPresetId(p.id);
                      setAlgo(p.algo);
                    }}
                    aria-current={presetId === p.id ? 'true' : undefined}
                    className={`w-full border px-2 py-1.5 text-start text-[12.5px] ${presetId === p.id ? 'border-select bg-select/5 text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}
                  >
                    {k(`rt.preset.${p.id}`)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Timeline + ready queue */}
        <section className="relative flex min-h-0 flex-col border border-hair bg-panel" style={{ gridArea: 'center' }}>
          <div className="relative min-h-0 flex-1 px-3 pt-3">
            <RtTimeline
              tasks={tasks}
              run={run}
              now={now}
              colors={colors}
              focusTask={'data' in step ? String(step.data.task ?? '') || null : null}
              onSeek={seekTime}
              labels={{ cpu: 'CPU', idle: k('rt.idle'), release: k('rt.release'), deadline: k('rt.deadline'), miss: k('rt.miss') }}
            />
            <FloatingPlayback>
              <PlaybackBar player={player} />
            </FloatingPlayback>
          </div>
          <div className="shrink-0 border-t border-hair px-4 py-3">
            <div className="mb-1.5 flex items-baseline justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              <span>{k('rt.readyQueue', { t: now })}</span>
              <span>{k(`rt.orderBy.${algo}`)}</span>
            </div>
            <div className="flex min-h-[3.25rem] flex-wrap items-center gap-2">
              {(state?.ready ?? []).length === 0 && <span className="text-[12px] text-ink-soft">{k('rt.emptyQueue')}</span>}
              {(state?.ready ?? []).map((j, i) => {
                const onCpu = state?.running && state.running.task === j.task && state.running.k === j.k;
                return (
                  <motion.div
                    layout
                    key={`${j.task}#${j.k}`}
                    transition={{ duration: (budgetFor(1100, player.speed) / 1000) * 0.4 }}
                    className={`flex items-center gap-2 border px-2 py-1 text-[12px] ${onCpu ? 'border-play bg-play/10' : 'border-hair'}`}
                  >
                    <span className="h-3 w-3" style={{ background: colors[j.task]?.fill }} aria-hidden />
                    <span className="font-bold text-ink">
                      {j.task}#{j.k}
                    </span>
                    <span className="text-ink-soft">
                      {algo === 'rms' ? `T=${keyOf(j)}` : `d=${keyOf(j)}`} · {k('rt.left', { n: j.remaining })}
                    </span>
                    {onCpu && <span className="bg-play px-1 text-[10px] font-bold uppercase text-white">CPU</span>}
                    {i === 0 && !onCpu && <span className="text-[10px] uppercase text-ink-soft">{k('rt.next')}</span>}
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {panels.right && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'right' }} aria-live="polite">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {k('explorer.panelStep')} · {player.index + 1} / {steps.length} · t = {now}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">{view.title}</h3>
            {view.subtitle && <p className="text-sm text-play">{view.subtitle}</p>}
            {view.body.map((b) => (
              <p key={b} className="mt-2 text-[13px] leading-relaxed text-ink">
                {b}
              </p>
            ))}
            {view.note && (
              <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
                <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">{k('linux.title')}</span>
                {view.note}
              </div>
            )}
            {step.kind === 'summary' && (
              <table className="mt-3 w-full text-xs text-ink">
                <thead>
                  <tr className="border-b border-hair text-[11px] uppercase tracking-[0.1em] text-ink-soft">
                    <th className="py-1 text-start">{k('rt.col.task')}</th>
                    <th className="py-1 text-end">{k('rt.col.done')}</th>
                    <th className="py-1 text-end">{k('rt.col.missed')}</th>
                    <th className="py-1 text-end">{k('rt.col.worst')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((x) => {
                    const st = state?.stats[x.id];
                    return (
                      <tr key={x.id} className="border-b border-hair/60">
                        <td className="py-1 font-bold">{x.id}</td>
                        <td className="py-1 text-end">{st?.done ?? 0}</td>
                        <td className={`py-1 text-end ${st?.missed ? 'font-bold text-danger' : ''}`}>{st?.missed ?? 0}</td>
                        <td className="py-1 text-end">{st?.worstResponse ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        )}

        {panels.bottom && (
          <section className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3" style={{ gridArea: 'bottom' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">{k('explorer.eventFlow')}</h2>
            <EventLog steps={steps} index={player.index} onSeek={player.seek} k={k} />
          </section>
        )}
      </div>

      {editing && (
        <RtTaskDialog
          tasks={tasks}
          onClose={() => setEditing(false)}
          onApply={(next) => {
            setTasks(next);
            setPresetId('');
            setEditing(false);
          }}
          validate={validateRt}
        />
      )}
    </div>
  );
}

function EventLog({ steps, index, onSeek, k }: { steps: Step[]; index: number; onSeek: (i: number) => void; k: (key: string, p?: Record<string, string | number>) => string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    if (row && box.current) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[34rem] text-[13px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">No.</th>
            <th className="px-3 py-1.5 text-start">{k('explorer.col.time')}</th>
            <th className="px-3 py-1.5 text-start">{k('explorer.col.event')}</th>
            <th className="px-3 py-1.5 text-start">{k('rt.col.job')}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => {
            if (s.kind === 'intro' || s.kind === 'summary') return null;
            const current = i === index;
            const color = EVENT_COLORS[KIND[s.kind]].light;
            return (
              <tr key={i} data-current={current ? 'true' : undefined} onClick={() => onSeek(i)} className={`cursor-pointer border-b border-hair/50 ${current ? 'bg-play/10' : ''} ${i > index ? 'opacity-55' : ''} hover:bg-play/5`}>
                <td className="px-3 py-1">
                  <span className="inline-grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: color }}>
                    {i}
                  </span>
                </td>
                <td className="px-3 py-1">{s.end !== undefined ? `${s.time} → ${s.end}` : s.time}</td>
                <td className="px-3 py-1">{k(`rt.step.${s.kind}.title`)}</td>
                <td className="px-3 py-1">{s.data.task ? `${s.data.task}#${s.data.k}` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
