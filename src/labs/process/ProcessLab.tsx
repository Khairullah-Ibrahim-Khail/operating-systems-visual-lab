import { budgetFor } from '@/visualizations/three/motionBudget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { runScenario, type PState, type PStep, type Proc, type ProcModel } from '@/simulations/process/engine';
import type { OsModel } from '@/simulations/cpu-scheduling/types';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { colorMap } from '@/visualizations/processes/processColors';
import { readStorage, writeStorage } from '@/shared/utilities/storage';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { ProcessTree } from './ProcessTree';
import { StateDiagram } from './StateDiagram';
import { SCENARIOS, scenariosFor } from './scenarios';

type Step = { kind: 'intro'; procs: Proc[] } | PStep;

const toModel = (os: OsModel): ProcModel => (os === 'textbook' ? 'theory' : os);
const toOs = (m: ProcModel): OsModel => (m === 'theory' ? 'textbook' : m);

/** Process life-cycle lab: creation, termination, hierarchy and states, per OS model. */
export default function ProcessLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const startScenario = SCENARIOS.find((s) => s.id === params.get('scenario')) ?? SCENARIOS.find((s) => s.id === readStorage('osvl.proc.scenario')) ?? SCENARIOS.find((s) => s.id === 'fork-exec-wait')!;
  const [scenarioId, setScenarioId] = useState(startScenario.id);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)!;
  const model = scenario.model;
  const [picked, setPicked] = useState<number | null>(null);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: true });

  const run = useMemo(() => runScenario(scenario.model, scenario.initial, scenario.script), [scenario]);
  const steps = useMemo<Step[]>(() => [{ kind: 'intro', procs: scenario.initial }, ...run.steps], [run, scenario]);
  const player = useStepPlayer(steps.length, 1500, scenario.id);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (id: string) => {
    setScenarioId(id);
    setPicked(null);
    writeStorage('osvl.proc.scenario', id);
  };
  const chooseOs = (os: OsModel) => {
    const m = toModel(os);
    if (m !== model) choose(scenariosFor(m)[0].id);
  };

  const step = steps[Math.min(player.index, steps.length - 1)];
  const procs = step.procs;
  const actor = step.kind === 'intro' ? null : step.pid;
  const allPids = useMemo(() => [...new Set(run.steps.flatMap((s) => s.procs.map((p) => p.pid)).concat(scenario.initial.map((p) => p.pid)))], [run, scenario]);
  const colors = useMemo(() => colorMap(allPids.map(String)), [allPids]);

  // Text lookup: the model's own wording first (proc.linux.* / proc.windows.* / proc.theory.*), then shared.
  const tx = (key: string, p?: Record<string, string | number>) => {
    const own = `proc.${model}.${key}`;
    const v = t(own as MessageKey, p);
    return v !== own ? v : t(`proc.${key}` as MessageKey, p);
  };
  const stateName = (s: PState) => tx(`state.${s === 'zombie' ? 'terminated' : s}`);
  const treeLabel = (p: Proc) => tx(`ps.${p.state === 'zombie' ? 'zombie' : p.state}`);

  const view = (() => {
    if (step.kind === 'intro') return { title: tx(`scenario.${scenario.id}.title`), body: [tx(`scenario.${scenario.id}.about`)] };
    const d = { pid: step.pid, ...step.data } as Record<string, string | number>;
    if (step.transition) {
      d.from = stateName(step.transition[0]);
      d.to = stateName(step.transition[1]);
    }
    const variant = step.kind === 'reap' && Number(step.data.parent) === 1 ? 'byInit' : step.kind === 'wait' && step.data.handle ? (step.data.signaled ? 'signaled' : 'handle') : step.kind === 'wake' && step.data.handle ? 'handle' : step.kind === 'timeout' ? String(step.data.reason) : 'body';
    const body = [tx(`step.${step.kind}.${variant}`, d)];
    if (step.kind === 'exit' && Number(step.data.orphans) > 0) body.push(tx('step.exit.orphans', d));
    return { title: tx(`step.${step.kind}.title`), body };
  })();

  const codeLine = step.kind === 'intro' ? -1 : scenario.lines[step.op] ?? -1;
  const inspect = procs.find((p) => p.pid === (picked ?? actor ?? -1)) ?? null;
  const seven = scenario.id === 'seven-state';

  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"${panels.bottom ? ` "${[panels.left && 'left', 'bottom', panels.right && 'bottom'].filter(Boolean).join(' ')}"` : ''}`,
    gridTemplateColumns: [panels.left && '19rem', 'minmax(0,1fr)', panels.right && '23rem'].filter(Boolean).join(' '),
    gridTemplateRows: panels.bottom ? 'minmax(0,1fr) 10.5rem' : 'minmax(0,1fr)',
  };

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader
        subject={tx(`scenario.${scenario.id}.title`)}
        topic={t('proc.topic')}
        steps={steps.length}
        index={player.index}
        panels={panels}
        onTogglePanel={(k) => setPanels((x) => ({ ...x, [k]: !x[k] }))}
        os={toOs(model)}
        onOs={chooseOs}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.08em] text-ink">{t('proc.scenarios')}</h2>
            <ul className="mt-2 space-y-1">
              {scenariosFor(model).map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => choose(s.id)}
                    aria-current={s.id === scenario.id ? 'true' : undefined}
                    className={`w-full border px-2 py-1.5 text-start text-[13px] ${s.id === scenario.id ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}
                  >
                    {tx(`scenario.${s.id}.title`)}
                  </button>
                </li>
              ))}
            </ul>
            <h3 className="mt-5 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">{t('proc.program')}</h3>
            <pre className="mt-1 overflow-x-auto border border-hair bg-xbg py-2 text-[11.5px] leading-[1.6]">
              {scenario.code.map((line, i) => (
                <div key={i} className={`px-2 ${i === codeLine ? 'bg-play/15 font-bold text-ink' : 'text-ink-soft'}`}>
                  <span className="me-2 inline-block w-4 text-end opacity-50">{i + 1}</span>
                  {line}
                </div>
              ))}
            </pre>
          </section>
        )}

        <section className="relative flex min-h-0 flex-col border border-hair bg-panel" style={{ gridArea: 'center' }}>
          <div className="flex items-baseline justify-between px-4 pt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
            <span>{t('proc.tree')}</span>
            <span>{t('proc.pickHint')}</span>
          </div>
          <div className="relative min-h-0 flex-[1.15] px-3">
            <ProcessTree procs={procs} actor={actor} stateLabel={treeLabel} onPick={setPicked} picked={picked} staleParent={(pp) => t('proc.staleParent', { pid: pp })} dur={(budgetFor(1500, player.speed) / 1000) * 0.7} />
            <FloatingPlayback>
              <PlaybackBar player={player} />
            </FloatingPlayback>
          </div>
          <div className="border-t border-hair px-4 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{tx(seven ? 'diagram.seven' : 'diagram.five')}</div>
          <div className="relative min-h-0 flex-1 px-3 pb-2">
            <StateDiagram procs={procs} transition={step.kind === 'intro' ? undefined : step.transition} seven={seven} label={stateName} colors={colors} zombieAsExit={model === 'linux'} />
          </div>
        </section>

        {panels.right && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'right' }} aria-live="polite">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t('explorer.panelStep')} · {player.index + 1} / {steps.length}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">{view.title}</h3>
            {view.body.map((b) => (
              <p key={b} className="mt-2 text-[13px] leading-relaxed text-ink">
                {b}
              </p>
            ))}
            {inspect && (
              <div className="mt-4 border-t border-hair pt-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
                  {tx('pcbTitle')} · {inspect.pid}
                </div>
                <dl className="mt-1 text-[12.5px]">
                  {(
                    [
                      ['pid', String(inspect.pid)],
                      ['ppid', String(inspect.ppid)],
                      ['state', stateName(inspect.state)],
                      ['image', inspect.image],
                      ['text', inspect.memory.text],
                      ['data', inspect.memory.data],
                      ['heap', inspect.memory.heap],
                      ['stack', inspect.memory.stack],
                      ...(inspect.exitCode !== undefined ? [['exit', String(inspect.exitCode)]] : []),
                      ...(model === 'windows' ? [['handles', inspect.handles.length ? inspect.handles.join(', ') : '—']] : []),
                    ] as Array<[string, string]>
                  ).map(([key, v]) => (
                    <div key={key} className="flex justify-between gap-3 border-b border-hair/70 py-1.5">
                      <dt className="text-ink-soft">{tx(`field.${key}`)}</dt>
                      <dd className="text-end font-bold text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        )}

        {panels.bottom && (
          <section className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3" style={{ gridArea: 'bottom' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">{t('explorer.eventFlow')}</h2>
            <Log steps={steps} index={player.index} onSeek={player.seek} title={(s) => tx(`step.${s.kind}.title`)} />
          </section>
        )}
      </div>
    </div>
  );
}

function Log({ steps, index, onSeek, title }: { steps: Step[]; index: number; onSeek: (i: number) => void; title: (s: PStep) => string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    if (row && box.current) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[30rem] text-[13px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">No.</th>
            <th className="px-3 py-1.5 text-start">{t('explorer.col.event')}</th>
            <th className="px-3 py-1.5 text-start">PID</th>
            <th className="px-3 py-1.5 text-start">{t('proc.transition')}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) =>
            s.kind === 'intro' ? null : (
              <tr key={i} data-current={i === index ? 'true' : undefined} onClick={() => onSeek(i)} className={`cursor-pointer border-b border-hair/50 ${i === index ? 'bg-play/10' : ''} ${i > index ? 'opacity-55' : ''} hover:bg-play/5`}>
                <td className="px-3 py-1">{i}</td>
                <td className="px-3 py-1">{title(s)}</td>
                <td className="px-3 py-1">{s.pid}</td>
                <td className="px-3 py-1 text-ink-soft">{s.transition ? `${s.transition[0]} → ${s.transition[1]}` : '—'}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
