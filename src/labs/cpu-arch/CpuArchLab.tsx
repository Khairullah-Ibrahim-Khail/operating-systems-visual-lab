import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { CPU_PROGRAMS, DATA, run, type CpuStep } from '@/simulations/cpu-arch/machine';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';
import { CpuArchScene } from '@/visualizations/three/CpuArchScene';
import { MotionBudget, budgetFor } from '@/visualizations/three/motionBudget';
import { canUseWebGL } from '@/visualizations/three/CpuMachine3D';

const STAGE_COLOR: Record<string, string> = { fetch: '#2563eb', decode: '#7c3aed', execute: '#d97706', memory: '#059669', writeback: '#0891b2', event: '#dc2626' };

/** CPU architecture lab: the instruction cycle on a real datapath, with exceptions, interrupts and system calls. */
export default function CpuArchLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (CPU_PROGRAMS.find((p) => p.id === params.get('scenario')) ?? CPU_PROGRAMS[0]).id);
  const [tab, setTab] = useState<'3d' | '2d'>(() => (params.get('view') === '2d' ? '2d' : '3d'));
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: true });
  const [picked, setPicked] = useState<string | null>(null);
  const webgl = useMemo(() => canUseWebGL(), []);
  const sc = CPU_PROGRAMS.find((p) => p.id === id)!;
  const steps = useMemo<Array<CpuStep | null>>(() => [null, ...run(sc.program)], [sc]);
  const player = useStepPlayer(steps.length, 1700, sc.id);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const step = steps[Math.min(player.index, steps.length - 1)];
  const k = (key: string, p?: Record<string, string | number>) => t(`arch.${key}` as MessageKey, p);
  const st = step?.state;
  const labels = {
    parts: Object.fromEntries(['PC', 'IR', 'MAR', 'MDR', 'SP', 'FLAGS', 'R0', 'R1', 'R2', 'R3', 'CU', 'ALU', 'L1I', 'L1D', 'RAM', 'PIC', 'TIMER'].map((x) => [x, k(`parts.${x}`)])),
    bus: k('bus'),
    memBus: k('memBus'),
    die: k('die'),
    user: k('user'),
    kernel: k('kernel'),
    hint: k('hint'),
    zoomIn: k('zoomIn'),
    zoomOut: k('zoomOut'),
    resetView: k('resetView'),
  };
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"${panels.bottom ? ` "${[panels.left && 'left', 'bottom', panels.right && 'bottom'].filter(Boolean).join(' ')}"` : ''}`,
    gridTemplateColumns: [panels.left && '15rem', 'minmax(0,1fr)', panels.right && '23rem'].filter(Boolean).join(' '),
    gridTemplateRows: panels.bottom ? 'minmax(0,1fr) 10rem' : 'minmax(0,1fr)',
  };
  const regs = st ? [['PC', st.PC], ['IR', st.IR || '—'], ['MAR', st.MAR], ['MDR', st.MDR], ['SP', st.SP], ['R0', st.regs.R0], ['R1', st.regs.R1], ['R2', st.regs.R2], ['R3', st.regs.R3], ['FLAGS', `Z${+st.flags.Z} N${+st.flags.N} C${+st.flags.C} V${+st.flags.V}`]] : [];
  const used = new Set((step?.transfers ?? []).flatMap((x) => [x.from, x.to]));

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader subject={k(`scenario.${sc.id}.title`)} topic={k('topic')} steps={steps.length} index={player.index} panels={panels} onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))} />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.08em] text-ink">{k('programs')}</h2>
            <ul className="mt-2 space-y-1">
              {CPU_PROGRAMS.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setId(p.id)} aria-current={p.id === sc.id ? 'true' : undefined} className={`w-full border px-2 py-1.5 text-start text-[13px] ${p.id === sc.id ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`}>
                    {k(`scenario.${p.id}.title`)}
                  </button>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">{t('sync.instruction')}</h3>
            <pre className="mt-1 bg-xbg py-1 text-[12px] leading-[1.7]">
              {sc.program.code.map((line, i) => {
                const here = st && st.mode === 'user' && step?.instr === line && (st.PC === i + 1 || step.stage !== 'fetch' || st.PC !== i);
                return (
                  <div key={i} className={`px-2 ${here ? 'bg-play/15 font-bold text-ink' : 'text-ink-soft'}`}>
                    {String(i).padStart(2, ' ')}  {line}
                  </div>
                );
              })}
            </pre>
          </section>
        )}

        <section className="relative flex min-h-0 flex-col border border-hair bg-panel p-3" style={{ gridArea: 'center' }}>
          <div className="mb-2 flex">
            {(['3d', '2d'] as const).map((v) => (
              <button key={v} onClick={() => setTab(v)} className={`border px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${tab === v ? 'border-play bg-play text-white' : 'border-hair text-ink-soft hover:text-ink'}`}>
                {k(v === '3d' ? 'view3d' : 'view2d')}
              </button>
            ))}
            {step && (
              <span className="ms-3 self-center text-[12px] font-bold uppercase tracking-[0.1em]" style={{ color: STAGE_COLOR[step.stage] }}>
                {k(`stageTitle.${step.stage}`)} · {step.instr}
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(1700, player.speed)}>
              {webgl ? <CpuArchScene step={step} mode={tab} labels={labels} picked={picked} onPick={setPicked} /> : <p className="p-4 text-[13px] text-ink-soft">WebGL is not available in this browser.</p>}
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
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em]" style={{ color: step ? STAGE_COLOR[step.stage] : undefined }}>
              {step ? k(`stageTitle.${step.stage}`) : k(`scenario.${sc.id}.title`)}
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-ink">{step ? k(`step.${step.key}`, step.data) : k(`scenario.${sc.id}.about`)}</p>
            {step && step.transfers.length > 0 && (
              <ul className="mt-2 space-y-0.5 font-mono text-[12px] text-ink">
                {step.transfers.map((x, i) => (
                  <li key={i}>
                    {x.from} → {x.to}: <b>{x.value}</b>
                  </li>
                ))}
              </ul>
            )}
            <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">{k('regs')}</h4>
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[12px]">
              {regs.map(([r, v]) => (
                <div key={r} className={`flex justify-between border-b border-hair/50 ${used.has(r as never) ? 'font-bold text-play' : 'text-ink'}`}>
                  <span>{r}</span>
                  <span className="truncate ps-2">{v}</span>
                </div>
              ))}
              {st && <div className="col-span-2 mt-1 text-[11px] font-bold" style={{ color: st.mode === 'kernel' ? '#dc2626' : '#16a34a' }}>{(st.mode === 'kernel' ? k('kernel') : k('user')).toUpperCase()}</div>}
            </div>
            <h4 className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">{k('memory')}</h4>
            <div className="mt-1 grid grid-cols-4 gap-1 font-mono text-[11px]">
              {Array.from({ length: 8 }, (_, i) => DATA + i).map((a) => (
                <div key={a} className="border border-hair px-1 text-center">
                  <div className="text-ink-soft">[{a}]</div>
                  <div className="font-bold text-ink">{st ? st.mem[a] : (sc.program.data?.[a] ?? 0)}</div>
                </div>
              ))}
              {st && st.mode === 'kernel' && [61, 62, 63].map((a) => (
                <div key={a} className="border border-danger/50 px-1 text-center">
                  <div className="text-ink-soft">[{a}]</div>
                  <div className="font-bold text-ink">{st.mem[a]}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 border border-hair bg-xbg p-2.5 text-[12px] text-ink">
              <div className="text-[11px] font-bold uppercase tracking-[0.1em]">{k('inspector')}</div>
              {picked ? (
                <>
                  <div className="mt-1 text-[14px] font-bold">{k(`parts.${picked}`)}</div>
                  <p className="mt-1 leading-relaxed">{k(`info.${picked}`)}</p>
                </>
              ) : (
                <p className="mt-1 text-ink-soft">{k('inspectHint')}</p>
              )}
            </div>
            <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">{k('realTitle')}</span>
              {k('real')}
            </div>
          </section>
        )}

        {panels.bottom && (
          <section className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3" style={{ gridArea: 'bottom' }}>
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">{t('explorer.eventFlow')}</h2>
            <StepLog steps={steps} index={player.index} onSeek={player.seek} k={k} />
          </section>
        )}
      </div>
    </div>
  );
}

function StepLog({ steps, index, onSeek, k }: { steps: Array<CpuStep | null>; index: number; onSeek: (i: number) => void; k: (key: string) => string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    if (row && box.current) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[34rem] text-[12.5px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">{k('col.n')}</th>
            <th className="px-3 py-1.5 text-start">{k('col.stage')}</th>
            <th className="px-3 py-1.5 text-start">{k('col.instr')}</th>
            <th className="px-3 py-1.5 text-start">{k('col.moves')}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) =>
            s ? (
              <tr key={i} data-current={i === index ? 'true' : undefined} onClick={() => onSeek(i)} className={`cursor-pointer border-b border-hair/50 ${i === index ? 'bg-play/10' : ''} ${i > index ? 'opacity-55' : ''} hover:bg-play/5`}>
                <td className="px-3 py-1">{i}</td>
                <td className="px-3 py-1 font-bold" style={{ color: STAGE_COLOR[s.stage] }}>{k(`stageTitle.${s.stage}`)}</td>
                <td className="px-3 py-1 font-mono">{s.instr ?? '—'}</td>
                <td className="px-3 py-1 font-mono text-[11.5px]">{s.transfers.map((x) => `${x.from}→${x.to}`).join('  ')}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}
