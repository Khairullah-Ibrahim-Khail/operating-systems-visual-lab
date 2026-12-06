import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { BELADY_REFS, SILBERSCHATZ_REFS, replace, type ReplAlgo } from '@/simulations/memory/replacement';
import { translate, type TransStep } from '@/simulations/memory/translation';
import { useStepPlayer } from '@/animations/hooks/useStepPlayer';
import { usePlaybackKeys } from '@/animations/hooks/usePlaybackKeys';
import { ExplorerHeader, type PanelKey } from '../cpu-scheduling/explorer/ExplorerHeader';
import { PlaybackBar } from '../cpu-scheduling/explorer/PlaybackBar';
import { FloatingPlayback } from '../cpu-scheduling/explorer/FloatingPlayback';

const ALGOS: ReplAlgo[] = ['fifo', 'opt', 'lru', 'clock', 'lfu', 'mfu'];
const PRESETS = [
  { id: 'silberschatz', refs: SILBERSCHATZ_REFS },
  { id: 'belady', refs: BELADY_REFS },
];
const ADDR_SETS = [
  { id: 'basic', addrs: [0x1234, 0x1ff0, 0x0040, 0x2a00, 0x1008, 0x3c10, 0x0044] },
  { id: 'locality', addrs: [0x0010, 0x0014, 0x0018, 0x1000, 0x1004, 0x0020, 0x1008] },
];
const TCFG = { pageSize: 4096, frames: 3, tlbSize: 2 };
const hex = (n: number, w = 4) => `0x${n.toString(16).toUpperCase().padStart(w, '0')}`;

/** Memory lab: page replacement on a reference string, and paged address translation with a TLB. */
export default function MemoryLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'replace' | 'translate'>(params.get('mode') === 'translate' ? 'translate' : 'replace');
  const [algo, setAlgo] = useState<ReplAlgo>((ALGOS.find((a) => a === params.get('algo')) as ReplAlgo) ?? 'fifo');
  const [frames, setFrames] = useState(Number(params.get('frames')) || 3);
  const [refsText, setRefsText] = useState((params.get('preset') === 'belady' ? BELADY_REFS : SILBERSCHATZ_REFS).join(' '));
  const [addrSet, setAddrSet] = useState('basic');
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: true, right: true, bottom: false });
  const k = (key: string, p?: Record<string, string | number>) => t(`mem.${key}` as MessageKey, p);

  const refs = useMemo(() => refsText.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 100).slice(0, 30), [refsText]);
  const repl = useMemo(() => (refs.length ? replace(refs, frames, algo) : []), [refs, frames, algo]);
  const addrs = ADDR_SETS.find((a) => a.id === addrSet)!.addrs;
  const trans = useMemo(() => translate(addrs, TCFG), [addrs]);
  const total = 1 + (mode === 'replace' ? repl.length : trans.length);
  const player = useStepPlayer(total, mode === 'replace' ? 1200 : 1400, `${mode}|${algo}|${frames}|${refs.join(',')}|${addrSet}`);
  usePlaybackKeys(player);
  const startStep = Number(params.get('step'));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const idx = player.index - 1;
  const rs = mode === 'replace' && idx >= 0 ? repl[idx] : null;
  const ts: TransStep | null = mode === 'translate' && idx >= 0 ? trans[idx] : null;

  const view = (() => {
    if (mode === 'replace') {
      if (!rs) return { title: k(`algo.${algo}`), body: [k(`about.${algo}`)] };
      if (rs.hit) return { title: k('repl.hitTitle'), body: [k('repl.hit', { page: rs.page, frame: rs.frame })] };
      if (rs.victim === null) return { title: k('repl.faultTitle'), body: [k('repl.faultFree', { page: rs.page, frame: rs.frame })] };
      const m = repl[idx - 1]?.meta[rs.frame];
      const why = k(`why.${algo}`, { victim: rs.victim, loaded: m?.loaded ?? 0, last: m?.lastUse ?? 0, next: m?.nextUse === null || m?.nextUse === undefined ? k('never') : String(m.nextUse), count: m?.count ?? 0 });
      return { title: k('repl.faultTitle'), body: [k('repl.faultEvict', { page: rs.page, frame: rs.frame, victim: rs.victim }), why] };
    }
    if (!ts) return { title: k('trans.title'), body: [k('trans.about')] };
    const d = { va: hex(ts.va), page: ts.page, offset: hex(ts.offset, 3), frame: ts.frame ?? '—', pa: ts.pa === null ? '—' : hex(ts.pa), victim: ts.victim ?? '' };
    return { title: k(`trans.kind.${ts.kind}`), body: [k(`trans.${ts.kind}`, d)] };
  })();

  const modeSwitch = (
    <div className="flex shrink-0 border border-hair" role="radiogroup" aria-label={k('mode')}>
      {(['replace', 'translate'] as const).map((m, i) => (
        <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`h-10 px-4 text-xs font-bold uppercase tracking-[0.1em] ${i ? 'border-s border-hair' : ''} ${mode === m ? 'bg-play text-white' : 'text-ink hover:bg-xbg'}`}>
          {k(`modes.${m}`)}
        </button>
      ))}
    </div>
  );
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && 'left', 'center', panels.right && 'right'].filter(Boolean).join(' ')}"`,
    gridTemplateColumns: [panels.left && '16rem', 'minmax(0,1fr)', panels.right && '22rem'].filter(Boolean).join(' '),
    gridTemplateRows: 'minmax(0,1fr)',
  };
  const item = (on: boolean) => `w-full border px-2 py-1.5 text-start text-[13px] ${on ? 'border-select bg-select/5 font-bold text-ink' : 'border-transparent text-ink-soft hover:bg-xbg hover:text-ink'}`;

  return (
    <div className="flex h-dvh flex-col gap-3 bg-xbg p-3" style={{ fontFamily: 'var(--font-tech)' }}>
      <ExplorerHeader subject={mode === 'replace' ? k(`algo.${algo}`) : k('trans.title')} topic={k('topic')} steps={total} index={player.index} panels={panels} onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))} extra={modeSwitch} />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'left' }}>
            {mode === 'replace' ? (
              <>
                <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k('algorithms')}</h2>
                <ul className="mt-1.5 space-y-1">
                  {ALGOS.map((a) => (
                    <li key={a}>
                      <button className={item(a === algo)} onClick={() => setAlgo(a)} aria-current={a === algo ? 'true' : undefined}>
                        {k(`algo.${a}`)}
                      </button>
                    </li>
                  ))}
                </ul>
                <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('frames')}</h3>
                <div className="mt-1 flex border border-hair">
                  {[3, 4, 5].map((n) => (
                    <button key={n} onClick={() => setFrames(n)} aria-pressed={frames === n} className={`flex-1 py-1.5 text-sm font-bold ${frames === n ? 'bg-play text-white' : 'text-ink hover:bg-xbg'}`}>
                      {n}
                    </button>
                  ))}
                </div>
                <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('refString')}</h3>
                <input value={refsText} onChange={(e) => setRefsText(e.target.value)} aria-label={k('refString')} className="mt-1 w-full border border-hair bg-surface px-2 py-1 font-mono text-[12px]" />
                <div className="mt-2 space-y-1">
                  {PRESETS.map((p) => (
                    <button key={p.id} className={item(refsText === p.refs.join(' '))} onClick={() => setRefsText(p.refs.join(' '))}>
                      {k(`preset.${p.id}`)}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">{k('addresses')}</h2>
                <div className="mt-1.5 space-y-1">
                  {ADDR_SETS.map((a) => (
                    <button key={a.id} className={item(a.id === addrSet)} onClick={() => setAddrSet(a.id)}>
                      {k(`addrSet.${a.id}`)}
                    </button>
                  ))}
                </div>
                <ol className="mt-3 space-y-0.5 font-mono text-[12px]">
                  {addrs.map((a, i) => (
                    <li key={i} className={ts?.n === i ? 'font-bold text-play' : 'text-ink-soft'}>
                      {i + 1}. {hex(a)}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-[11.5px] leading-snug text-ink-soft">{k('trans.config')}</p>
              </>
            )}
          </section>
        )}

        <section className="relative flex min-h-0 flex-col overflow-auto border border-hair bg-panel p-4" style={{ gridArea: 'center' }}>
          {mode === 'replace' ? <ReplGrid refs={refs} steps={repl} idx={idx} frames={frames} algo={algo} k={k} /> : <TransView step={ts} k={k} />}
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>

        {panels.right && (
          <section className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4" style={{ gridArea: 'right' }} aria-live="polite">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t('explorer.panelStep')} · {player.index + 1} / {total}
            </div>
            <h3 className={`mt-1 text-xl font-bold uppercase tracking-[0.06em] ${/fault/i.test(view.title) ? 'text-danger' : 'text-ink'}`}>{view.title}</h3>
            {view.body.map((b) => (
              <p key={b} className="mt-2 text-[13px] leading-relaxed text-ink">
                {b}
              </p>
            ))}
            <div className="mt-4 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">{k('realTitle')}</span>
              {k(mode === 'replace' ? 'real.replace' : 'real.translate')}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function ReplGrid({ refs, steps, idx, frames, algo, k }: { refs: number[]; steps: ReturnType<typeof replace>; idx: number; frames: number; algo: ReplAlgo; k: (key: string, p?: Record<string, string | number>) => string }) {
  const cur = idx >= 0 ? steps[idx] : null;
  const faults = cur?.faults ?? 0;
  return (
    <div>
      <table className="border-collapse text-[14px]">
        <thead>
          <tr>
            <th className="pe-3 text-start text-[11px] uppercase tracking-[0.1em] text-ink-soft">{k('reference')}</th>
            {refs.map((r, i) => (
              <th key={i} className={`h-9 w-9 border border-hair text-center font-bold ${i === idx ? 'bg-play text-white' : i < idx ? 'text-ink' : 'text-ink-soft/60'}`}>
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: frames }, (_, f) => (
            <tr key={f}>
              <td className="pe-3 text-[11px] uppercase tracking-[0.1em] text-ink-soft">
                {k('frame')} {f}
              </td>
              {refs.map((_, i) => {
                const s = i <= idx ? steps[i] : null;
                const v = s?.frames[f];
                const changed = s && !s.hit && s.frame === f;
                return (
                  <td key={i} className={`h-9 w-9 border border-hair text-center font-mono font-bold ${changed ? 'bg-danger/10 text-danger' : 'text-ink'} ${i === idx && s?.hit && s.frame === f ? 'bg-success/15' : ''}`}>
                    {s ? (v ?? '') : ''}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <td className="pe-3 text-[11px] uppercase tracking-[0.1em] text-ink-soft">{k('result')}</td>
            {refs.map((_, i) => (
              <td key={i} className={`h-7 text-center text-[11px] font-bold ${i <= idx ? (steps[i].hit ? 'text-success' : 'text-danger') : ''}`}>
                {i <= idx ? (steps[i].hit ? k('hitShort') : k('faultShort')) : ''}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <div className="mt-5 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k(`metaTitle.${algo}`)}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {Array.from({ length: frames }, (_, f) => {
          const m = cur?.meta[f];
          const page = cur?.frames[f];
          const handHere = algo === 'clock' && cur && cur.hand === f;
          return (
            <div key={f} className={`min-w-[8.5rem] border p-2 ${cur && cur.frame === f ? 'border-active' : 'border-hair'}`}>
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] uppercase tracking-[0.1em] text-ink-soft">
                  {k('frame')} {f}
                </span>
                {handHere && <span className="text-[11px] font-bold text-play">◀ {k('hand')}</span>}
              </div>
              <div className="font-mono text-[22px] font-bold text-ink">{page ?? '—'}</div>
              {m && (
                <div className="text-[11.5px] text-ink-soft">
                  {algo === 'fifo' && k('meta.loaded', { t: m.loaded })}
                  {algo === 'lru' && k('meta.lastUse', { t: m.lastUse })}
                  {algo === 'opt' && k('meta.nextUse', { t: m.nextUse === null ? k('never') : m.nextUse })}
                  {algo === 'clock' && k('meta.ref', { b: m.ref })}
                  {(algo === 'lfu' || algo === 'mfu') && k('meta.count', { n: m.count })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-4 text-[14px] text-ink">
        {k('faults')}: <b className="text-danger">{faults}</b> · {k('hits')}: <b className="text-success">{cur ? cur.t + 1 - faults : 0}</b>
        {cur && ` · ${k('faultRate')}: ${Math.round((faults / (cur.t + 1)) * 100)}%`}
      </div>
    </div>
  );
}

function TransView({ step, k }: { step: TransStep | null; k: (key: string, p?: Record<string, string | number>) => string }) {
  const on = (kinds: string[]) => !!step && kinds.includes(step.kind);
  const box = (active: boolean) => `border p-3 ${active ? 'border-active bg-play/5' : 'border-hair'}`;
  const pageBits = step ? step.page.toString(2).padStart(4, '0') : '----';
  const offBits = step ? step.offset.toString(2).padStart(12, '0') : '-'.repeat(12);
  return (
    <div className="flex flex-col gap-4">
      <div className={box(on(['split']))}>
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('trans.va')}</div>
        <div className="mt-1 flex items-center gap-3 font-mono">
          <span className="text-[20px] font-bold text-ink">{step ? hex(step.va) : '—'}</span>
          <span className="border border-play px-2 py-1 text-[13px] text-ink">
            {k('trans.pageNo')} <b>{pageBits}</b> = {step?.page ?? '—'}
          </span>
          <span className="border border-hair px-2 py-1 text-[13px] text-ink">
            {k('trans.offset')} <b>{offBits}</b> = {step ? hex(step.offset, 3) : '—'}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className={box(on(['tlbHit', 'tlbMiss']))}>
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">TLB</div>
          <table className="mt-1 w-full text-[13px]">
            <thead className="text-[11px] text-ink-soft">
              <tr>
                <th className="text-start">{k('trans.page')}</th>
                <th className="text-end">{k('trans.frameCol')}</th>
              </tr>
            </thead>
            <tbody>
              {(step?.tlb ?? []).map((e) => (
                <tr key={e.page} className={step && e.page === step.page && step.kind === 'tlbHit' ? 'font-bold text-success' : 'text-ink'}>
                  <td>{e.page}</td>
                  <td className="text-end">{e.frame}</td>
                </tr>
              ))}
              {!step?.tlb.length && (
                <tr>
                  <td colSpan={2} className="text-ink-soft">
                    {k('trans.emptyTlb')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className={box(on(['ptHit', 'fault', 'load', 'evict']))}>
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('trans.pageTable')}</div>
          <table className="mt-1 w-full text-[13px]">
            <thead className="text-[11px] text-ink-soft">
              <tr>
                <th className="text-start">{k('trans.page')}</th>
                <th>{k('trans.valid')}</th>
                <th className="text-end">{k('trans.frameCol')}</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3].map((p) => {
                const e = step?.pageTable[p];
                const cur = step && step.page === p;
                return (
                  <tr key={p} className={cur ? (step!.kind === 'fault' ? 'font-bold text-danger' : 'font-bold text-ink') : 'text-ink'}>
                    <td>{p}</td>
                    <td className="text-center">{e?.valid ? 'v' : 'i'}</td>
                    <td className="text-end">{e?.valid ? e.frame : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={box(on(['load', 'evict', 'physical']))}>
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('trans.memory')}</div>
          <div className="mt-1 space-y-1">
            {(step?.memory ?? [null, null, null]).map((p, f) => (
              <div key={f} className={`flex justify-between border px-2 py-1 text-[13px] ${step && step.frame === f && on(['load', 'physical']) ? 'border-play bg-play/10 font-bold' : 'border-hair'}`}>
                <span className="text-ink-soft">
                  {k('frame')} {f}
                </span>
                <span className="text-ink">{p === null ? '—' : `${k('trans.page')} ${p}`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-6 text-[14px]">
        <div className={box(on(['physical']))}>
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">{k('trans.pa')}</span> <b className="font-mono text-[18px] text-play">{step?.pa != null ? hex(step.pa) : '—'}</b>
        </div>
        <div className="text-ink-soft">
          {k('trans.stats', { a: step?.stats.accesses ?? 0, h: step?.stats.tlbHits ?? 0, f: step?.stats.faults ?? 0 })}
        </div>
        <div className={`${box(on(['fault', 'load']))} text-[12px] text-ink-soft`}>{k('trans.disk')}</div>
      </div>
    </div>
  );
}
