import { budgetFor } from '@/visualizations/three/motionBudget';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { runIpc, type IpcStep } from '@/simulations/ipc/engine';
import type { OsModel } from '@/simulations/cpu-scheduling/types';
import type { ProcModel } from '@/simulations/process/engine';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { IpcScene } from './IpcScene';
import { IPC_SCENARIOS, ipcFor } from './scenarios';

const toModel = (os: OsModel): ProcModel => (os === 'textbook' ? 'theory' : os);
const toOs = (m: ProcModel): OsModel => (m === 'theory' ? 'textbook' : m);

/** Inter-process communication lab: pipes, FIFOs, message queues, shared memory, signals, sockets. */
export default function IpcLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (IPC_SCENARIOS.find((s) => s.id === params.get('scenario')) ?? IPC_SCENARIOS.find((s) => s.id === 'pipe')!).id);
  const sc = IPC_SCENARIOS.find((s) => s.id === id)!;
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: true });
  const run = useMemo(() => runIpc(sc.mech, sc.names, sc.script, sc.capacity), [sc]);
  const steps = useMemo<Array<IpcStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, 1500, sc.id);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const step = steps[Math.min(player.index, steps.length - 1)];
  const initial = useMemo(() => runIpc(sc.mech, sc.names, [], sc.capacity), [sc]);
  const state = step?.state ?? {
    A: { name: sc.names[0], pid: 2001, state: 'ready' as const, local: '', handlers: {}, pending: [], writeOpen: true },
    B: { name: sc.names[1], pid: 2002, state: 'ready' as const, local: '', handlers: {}, pending: [], writeOpen: true },
    stream: '',
    back: '',
    messages: [],
    shm: ['·', '·', '·', '·'],
    capacity: sc.capacity ?? 8,
  };
  void initial;

  const tx = (key: string, p?: Record<string, string | number>) => {
    for (const k of [`ipc.${sc.model}.${key}`, `ipc.${key}`]) {
      const v = t(k as MessageKey, p);
      if (v !== k) return v;
    }
    return key;
  };
  const objName = tx(`obj.${sc.mech}`);
  const labels = useMemo(() => {
    const keys = ['state.running', 'state.ready', 'state.blocked', 'state.terminated', 'blocked.empty', 'blocked.full', 'userSpace', 'kernel', 'ram', 'bytes', 'samePage', 'noHandlers', 'action.catch', 'action.ignore', 'action.default'];
    return Object.fromEntries(keys.map((k) => [k, tx(`label.${k}`)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sc.model, t]);

  const view = (() => {
    if (!step) return { title: tx(`scenario.${sc.id}.title`), body: [tx(`scenario.${sc.id}.about`)] };
    const name = state[step.by].name;
    const d = { name, obj: objName, ...step.data, action: step.data.action ? tx(`label.action.${step.data.action}`) : '' } as Record<string, string | number>;
    const variant = step.kind === 'handler' && step.data.refused ? 'refused' : step.kind === 'terminated' && step.data.uncatchable ? 'uncatchable' : 'body';
    return { title: tx(`step.${step.kind}.title`), body: [tx(`step.${step.kind}.${variant}`, d)] };
  })();

  const line = step ? sc.lines[step.op] : -1;
  const code = (side: 'A' | 'B', lines: string[]) => (
    <div className="mt-3">
      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {side} · {side === 'A' ? sc.names[0] : sc.names[1]}
      </div>
      <pre className="mt-1 overflow-x-auto border border-hair bg-xbg py-1.5 text-[11px] leading-[1.55]">
        {lines.map((l, i) => (
          <div key={i} className={`px-2 ${step?.by === side && i === line ? 'bg-play/15 font-bold text-ink' : 'text-ink-soft'}`}>
            {l}
          </div>
        ))}
      </pre>
    </div>
  );

  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"${panels.bottom ? ` "${[panels.left && 'left', 'bottom', panels.right && 'bottom'].filter(Boolean).join(' ')}"` : ''}`,
    gridTemplateColumns: [panels.left && '22rem', 'minmax(0,1fr)', panels.right && '22rem'].filter(Boolean).join(' '),
    gridTemplateRows: panels.bottom ? 'minmax(0,1fr) 10rem' : 'minmax(0,1fr)',
  };

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader
        subject={tx(`scenario.${sc.id}.title`)}
        topic={t('ipc.topic')}
        steps={steps.length}
        index={player.index}
        panels={panels}
        onTogglePanel={(k) => setPanels((x) => ({ ...x, [k]: !x[k] }))}
        os={toOs(sc.model)}
        onOs={(os) => {
          const m = toModel(os);
          if (m !== sc.model) setId(ipcFor(m)[0].id);
        }}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.08em] text-ink">{t('ipc.mechanisms')}</h2>
            <ul className="mt-2 space-y-1">
              {ipcFor(sc.model).map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => setId(s.id)}
                    aria-current={s.id === sc.id ? 'true' : undefined}
                    className={`w-full border px-2 py-1.5 text-start text-[13px] ${s.id === sc.id ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}
                  >
                    {tx(`scenario.${s.id}.title`)}
                  </button>
                </li>
              ))}
            </ul>
            {code('A', sc.codeA)}
            {code('B', sc.codeB)}
          </section>
        )}
        <section className="relative flex min-h-0 flex-col border border-hair bg-panel p-3" style={{ gridArea: 'center' }}>
          <IpcScene mech={sc.mech} state={state} step={step} labels={labels} objName={objName} dur={budgetFor(1500, player.speed) / 1000} />
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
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
          </section>
        )}
        {panels.bottom && (
          <section className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3" style={{ gridArea: 'bottom' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">{t('explorer.eventFlow')}</h2>
            <IpcLog steps={steps} index={player.index} onSeek={player.seek} title={(s) => tx(`step.${s.kind}.title`)} names={sc.names} />
          </section>
        )}
      </div>
    </div>
  );
}

function IpcLog({ steps, index, onSeek, title, names }: { steps: Array<IpcStep | null>; index: number; onSeek: (i: number) => void; title: (s: IpcStep) => string; names: [string, string] }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    if (row && box.current) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[28rem] text-[13px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">No.</th>
            <th className="px-3 py-1.5 text-start">{t('explorer.col.event')}</th>
            <th className="px-3 py-1.5 text-start">{t('ipc.process')}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) =>
            s ? (
              <tr key={i} data-current={i === index ? 'true' : undefined} onClick={() => onSeek(i)} className={`cursor-pointer border-b border-hair/50 ${i === index ? 'bg-play/10' : ''} ${i > index ? 'opacity-55' : ''} hover:bg-play/5`}>
                <td className="px-3 py-1">{i}</td>
                <td className="px-3 py-1">{title(s)}</td>
                <td className="px-3 py-1">
                  {s.by} · {s.by === 'A' ? names[0] : names[1]}
                </td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}
