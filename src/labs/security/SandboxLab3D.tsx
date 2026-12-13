import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { APPARMOR_PROFILE, LINUX_FILES, NET_TARGET, PID, SB_LAYERS, SB_REQS, SELINUX_RULES, WIN_FILES, runSandbox, type Lsm, type SbLayer, type SbOs, type SbReq, type SbStep, type Verdict } from "@/simulations/security/sandbox";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { ACCESS_ROWS, AccessPc3D, type AccessFlow, type AccessPartId, type AccessTile } from "@/visualizations/three/AccessPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1700;
export const PHASES = ["ask", "check", "answer", "sum"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: SbStep | null): Phase {
  switch (s?.kind) {
    case "layer":
      return "check";
    case "log":
    case "result":
      return "answer";
    case "done":
      return "sum";
    default:
      return "ask";
  }
}
export function flowOf(s: SbStep | null): AccessFlow {
  switch (s?.kind) {
    case "ask":
      return "request";
    case "layer":
      return ["dac", "lsm", "mic", "user", "appc"].includes(String(s.data.layer)) && s.data.verdict !== "notAsked" ? "decide" : "request";
    case "log":
      return "write";
    default:
      return null;
  }
}

const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const PROC_C = "#2563eb";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const vColor = (v: Verdict | undefined) => (v === "pass" ? OK_C : v === "deny" || v === "kill" ? NO_C : SLATE);

/** Sandboxing lab (Module 13): one compromised program asks for four things; each OS layer says yes or no. */
export default function SandboxLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`sbx.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<SbOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [lsm, setLsm] = useState<Lsm>(() => (params.get("lsm") === "selinux" ? "selinux" : "apparmor"));
  const [sandbox, setSandbox] = useState(() => params.get("sandbox") !== "0");
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const cfg = useMemo(() => ({ os, lsm, sandbox }), [os, lsm, sandbox]);
  const run = useMemo(() => runSandbox(cfg), [cfg]);
  const both = useMemo(() => ({ off: runSandbox({ ...cfg, sandbox: false }), on: runSandbox({ ...cfg, sandbox: true }) }), [cfg]);
  const steps = useMemo<Array<SbStep | null>>(() => [null, ...run], [run]);
  const runKey = `sbx:${os}:${lsm}:${+sandbox}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const req = params.get("req");
    const first = at ? steps.findIndex((s) => s?.kind === at && (!req || s.data.req === req)) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? run[0].state;
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const req: SbReq | null = st.req >= 0 ? SB_REQS[st.req] : step?.kind === "result" || step?.kind === "log" ? (d.req as SbReq) : null;
  const lsmName = os === "linux" ? k(`lsmName.${lsm}`) : "";
  const gotText = st.stolen.length ? st.stolen.map((x) => k(`got.${x === "id_rsa" ? "key" : x === "shell" ? "shell" : "net"}`)).join(", ") : k("nothing");

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${os}.${sandbox ? "on" : "off"}`;
      case "ask":
        return `ask.${d.req}.${os}`;
      case "layer": {
        const l = d.layer as SbLayer;
        const v = d.verdict as Verdict;
        if (l === "seccomp" && v === "pass") return sandbox ? "layer.seccomp.allow" : "layer.seccomp.off";
        if (l === "lsm") return sandbox ? `layer.lsm.${v}.${lsm}` : "layer.lsm.off";
        if (l === "dac" && v === "pass") return d.req === "shell" ? "layer.dac.exec" : `layer.dac.pass.${d.req}`;
        return `layer.${l}.${v}`;
      }
      case "log":
        return `log.${os}`;
      case "result":
        return Number(d.ok) ? `result.ok.${d.req}` : "result.no";
      case "done":
        return st.stolen.length ? "done.stolen" : "done.safe";
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, lsm: lsmName, n: st.stolen.length, target: NET_TARGET };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const bad = step?.kind === "result" ? !!Number(d.ok) && d.req !== "doc" : step?.kind === "done" ? st.stolen.length > 0 : false;
  const blocked = (step?.kind === "layer" && (d.verdict === "deny" || d.verdict === "kill")) || (step?.kind === "result" && !Number(d.ok));
  const color = blocked ? OK_C : bad ? NO_C : PROC_C;

  // ---- Left panel: the process ------------------------------------------------------------------------------
  const cred: AccessTile[] = [
    { top: os === "linux" ? `viewer · pid ${PID}` : `viewer.exe · pid ${PID}`, sub: st.alive ? k("running") : k("killed"), color: st.alive ? PROC_C : NO_C, state: "ok", hot: !st.alive },
    ...pad(
      os === "linux"
        ? [
            { top: k("f.user"), sub: "uid 1000 (alice)", color: PROC_C, state: "line" as const, hot: false },
            { top: "seccomp", sub: sandbox ? k("filterOn") : k("off"), color: PROC_C, state: "line" as const, hot: step?.kind === "layer" && d.layer === "seccomp" },
            { top: lsm === "apparmor" ? "AppArmor" : "SELinux", sub: sandbox ? (lsm === "apparmor" ? k("profileOn") : "viewer_t") : lsm === "apparmor" ? "unconfined" : "unconfined_t", color: PROC_C, state: "line" as const, hot: step?.kind === "layer" && d.layer === "lsm" },
            { top: k("f.got"), sub: gotText, color: st.stolen.length ? NO_C : PROC_C, state: "line" as const, hot: step?.kind === "result" && !!Number(d.ok) && d.req !== "doc" },
          ]
        : [
            { top: k("f.user"), sub: "alice", color: PROC_C, state: "line" as const, hot: step?.kind === "layer" && d.layer === "user" },
            { top: k("f.integrity"), sub: sandbox ? "Low" : "Medium", color: PROC_C, state: "line" as const, hot: step?.kind === "layer" && d.layer === "mic" },
            { top: "AppContainer", sub: sandbox ? "S-1-15-2-…" : k("none"), color: PROC_C, state: "line" as const, hot: step?.kind === "layer" && (d.layer === "appc" || d.layer === "wfp" || d.layer === "child") },
            { top: k("f.got"), sub: gotText, color: st.stolen.length ? NO_C : PROC_C, state: "line" as const, hot: step?.kind === "result" && !!Number(d.ok) && d.req !== "doc" },
          ],
    ),
  ];

  // ---- Middle panel: the layers -----------------------------------------------------------------------------
  const verdictWord = (l: SbLayer, v: Verdict | undefined) => (v === undefined ? "" : l === "seccomp" && v !== "notAsked" && sandbox ? (v === "pass" ? "ALLOW" : v === "kill" ? "KILL_PROCESS" : "ERRNO(EPERM)") : k(`v.${v}`));
  const check: AccessTile[] = [
    { top: k("checksHead"), sub: req ? k(`reqShort.${req}`) : "", color: "#334155", state: "ok", hot: false },
    ...pad(
      SB_LAYERS[os].map((l) => {
        const v = st.layers[l];
        const hot = step?.kind === "layer" && d.layer === l;
        return { top: k(`layerName.${l}`, { lsm: lsmName }), sub: verdictWord(l, v), color: vColor(v), state: v === "pass" || v === "deny" || v === "kill" ? ("ok" as const) : ("line" as const), hot };
      }),
    ),
  ];

  // ---- Right panel: what is asked for, and the log ----------------------------------------------------------
  const lastLog = st.log.length ? st.log[st.log.length - 1] : "";
  const shortLog = lastLog ? (lastLog.startsWith("apparmor") ? 'apparmor="DENIED" …' : lastLog.startsWith("avc") ? "avc: denied { read } …" : lastLog.startsWith("type=SECCOMP") ? "type=SECCOMP sig=31 …" : lastLog.slice(0, 10)) : k("empty");
  const objRows: AccessTile[] = (() => {
    if (!req) return [];
    const line = (top: string, sub: string, hot = false): AccessTile => ({ top, sub, color: SLATE, state: "line", hot });
    if (req === "net") return [line(k("f.where"), NET_TARGET), line(k("f.kind"), "TCP")];
    if (req === "shell") return os === "linux" ? [line(k("f.file"), "/bin/sh"), line(k("f.mode"), "root 0755")] : [line(k("f.file"), "cmd.exe")];
    if (os === "linux") {
      const f = LINUX_FILES[req];
      return [
        line(k("f.file"), f.path.replace("/home/alice", "~")),
        line(k("f.mode"), `${f.owner} ${f.mode}`, step?.kind === "layer" && d.layer === "dac"),
        lsm === "apparmor" ? line(k("f.profile"), req === "doc" ? "Documents/** r" : k("noRule"), step?.kind === "layer" && d.layer === "lsm") : line(k("f.label"), f.selinux, step?.kind === "layer" && d.layer === "lsm"),
      ];
    }
    const f = WIN_FILES[req];
    return [line(k("f.file"), req === "doc" ? "…\\LocalState\\report.pdf" : "~\\.ssh\\id_rsa"), ...f.aces.slice(0, 2).map((a, i) => line(`ACE ${i + 1}`, a, step?.kind === "layer" && ((d.layer === "user" && i === 0) || (d.layer === "appc" && i === 1 && f.grantsApp))))];
  })();
  const obj: AccessTile[] = [
    { top: k("targetHead"), sub: req ? k(`reqShort.${req}`) : "", color: "#334155", state: "ok", hot: false },
    ...pad([...objRows.slice(0, ACCESS_ROWS - 1)]).slice(0, ACCESS_ROWS - 1),
    { top: k(`logName.${os}`), sub: shortLog, color: lastLog ? NO_C : SLATE, state: lastLog ? "ok" : "line", hot: step?.kind === "log" },
  ];

  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "ask":
        return { out: os === "linux" ? `${d.call}() · nr ${d.nr}` : `${d.call}()` };
      case "layer":
        return { out: `${k(`layerName.${d.layer}`, { lsm: lsmName })}: ${verdictWord(d.layer as SbLayer, d.verdict as Verdict)}` };
      case "log":
        return { out: k("wire.log") };
      default:
        return null;
    }
  })();

  // ---- Card A -----------------------------------------------------------------------------------------------
  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={step ? text.title : k("start")}
      body={
        <div className="space-y-2">
          {text.body.map((b, i) => (
            <p key={i}>
              <RichText text={b} />
            </p>
          ))}
        </div>
      }
      onPhase={(i) => {
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map(() => false)}
      rows={[
        { label: k("row.req"), value: req ? `${st.req + 1} / 4 · ${k(`reqShort.${req}`)}` : "—" },
        { label: k("row.sandbox"), value: sandbox ? k("on") : k("off") },
        { label: k("row.got"), value: gotText, tone: st.stolen.length ? NO_C : OK_C },
      ]}
    />
  );

  const controls = (
    <div className="flex items-center gap-2">
      <button onClick={player.prev} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("prev")}>
        <SkipBack size={16} />
      </button>
      <button onClick={player.playing ? player.pause : player.play} className="rounded-full bg-ink p-2.5 text-panel" aria-label={player.playing ? k("pause") : k("play")}>
        {player.playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button onClick={player.next} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("next")}>
        <SkipForward size={16} />
      </button>
      <button onClick={player.reset} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("restart")}>
        <RotateCcw size={16} />
      </button>
      <span className="ml-1 pr-1 text-[12px] tabular-nums text-ink-soft">
        {idx + 1} / {steps.length}
      </span>
    </div>
  );

  // ---- Card B -----------------------------------------------------------------------------------------------
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as SbOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("sandboxLabel")}</div>
          <Segmented
            label={k("sandboxLabel")}
            value={sandbox ? "on" : "off"}
            onChange={(v) => setSandbox(v === "on")}
            options={[
              { value: "off", label: k("off") },
              { value: "on", label: k("on") },
            ]}
          />
        </div>
        {os === "linux" && (
          <div className="space-y-2">
            <div className="text-[13px] text-ink">{k("lsmLabel")}</div>
            <Segmented label={k("lsmLabel")} value={lsm} onChange={(v) => setLsm(v as Lsm)} options={(["apparmor", "selinux"] as const).map((v) => ({ value: v, label: k(`lsmName.${v}`) }))} />
          </div>
        )}
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("speed")}</div>
          <Segmented
            label={k("speed")}
            value={player.speed}
            onChange={player.setSpeed}
            options={[
              { value: 0.25, label: "1/4" },
              { value: 0.5, label: "1/2" },
              { value: 1, label: "1×" },
              { value: 2, label: "2×" },
            ]}
          />
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="space-y-1.5 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k(`rules.${os === "linux" ? lsm : "windows"}`)}</div>
          {(os === "linux" ? (lsm === "apparmor" ? APPARMOR_PROFILE : SELINUX_RULES) : [k("rules.w1"), k("rules.w2"), k("rules.w3")]).map((r) => (
            <p key={r} className="font-mono">
              {r}
            </p>
          ))}
          {os === "linux" && <p>{k("rules.seccomp")}</p>}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: each request with the sandbox off and on ------------------------------------------------------
  const resOf = (r: SbStep[], q: SbReq) => r.at(-1)!.state.results.find((x) => x?.req === q);
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{k("col.req")}</th>
            <th className="py-0.5 pr-2 font-semibold">{k("col.off")}</th>
            <th className="py-0.5 font-semibold">{k("col.on")}</th>
          </tr>
        </thead>
        <tbody>
          {SB_REQS.map((q) => {
            const off = resOf(both.off, q);
            const on = resOf(both.on, q);
            const cell = (r: typeof on, good: boolean) => <span style={{ color: !r ? SLATE : r.ok === good ? OK_C : NO_C }}>{r ? r.ret : k("neverRan")}</span>;
            return (
              <tr key={q} className={`border-t border-hair ${req === q ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`reqLong.${q}`)}</td>
                <td className="py-0.5 pr-2 font-mono">{cell(off, q === "doc")}</td>
                <td className="py-0.5 font-mono">{cell(on, q === "doc")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k("cardCNote")}</p>
    </SheetCard>
  );

  // ---- Detail A: the layers for this request ----------------------------------------------------------------
  const layerRows = SB_LAYERS[os].filter((l) => st.layers[l] !== undefined);
  const detail = (
    <div className="max-w-[470px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {req ? (
          <table className="text-[11.5px]" aria-label={k("detail")}>
            <tbody>
              {layerRows.map((l) => (
                <tr key={l}>
                  <td className="pr-3 font-semibold">{k(`layerName.${l}`, { lsm: lsmName })}</td>
                  <td className="pr-3 text-ink-soft">{k(`asks.${l}`)}</td>
                  <td className="font-mono" style={{ color: vColor(st.layers[l]) }}>
                    {verdictWord(l, st.layers[l])}
                  </td>
                </tr>
              ))}
              {layerRows.length === 0 && (
                <tr>
                  <td className="text-ink-soft">{k("noLayerYet")}</td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <p className="text-ink-soft">{k("noLayerYet")}</p>
        )}
        {step?.kind === "log" && <p className="mt-1 break-all font-mono text-[10.5px] leading-snug text-ink">{String(d.line)}</p>}
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${x}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <AccessPc3D
        stepKey={`${runKey}:${idx}`}
        flow={flowOf(step)}
        color={color}
        cred={cred}
        check={check}
        obj={obj}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, partName(x)])),
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${x}.${os}`)])),
          busy: k("hover.busy"),
          idle: k("hover.idle"),
        }}
        zoomLabels={{ zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset view" }}
      />
    ) : (
      <div className="grid h-full place-items-center text-[13px] text-ink-soft">WebGL is not available in this browser.</div>
    );
  const legend = narrow && layers.labels && (
    <ol className="grid grid-cols-2 gap-x-3 gap-y-1 px-1 text-[12px] text-ink">
      {callouts.map((c) => (
        <li key={c.id} className="flex gap-1.5">
          <span className="font-semibold">{c.n}</span> {c.label}
        </li>
      ))}
    </ol>
  );
  const layerIds = (["flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || l !== "orbit");

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m13-sandboxing"
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText")}
        views={{
          label: k("view.label"),
          value: view,
          options: (["3d", "2d"] as const).map((v) => ({ id: v, label: k(`view.${v}`) })),
          onChange: (v) => setView(v as "3d" | "2d"),
        }}
        showLabel={k("show")}
        toggles={layerIds.map((l) => ({ id: l, label: k(`layer.${l}`), on: layers[l] }))}
        onToggle={(x, on) => setLayers((y) => ({ ...y, [x]: on }))}
        narrow={narrow}
        title={title}
        cardA={cardA}
        cardB={cardB}
        cardC={cardC}
        detail={detail}
        controls={controls}
        legend={legend}
        stage={machine}
        present={{
          start: k("present.start"),
          stop: k("present.stop"),
          play: k("play"),
          pause: k("pause"),
          player,
          caption: {
            badge: phaseNames[phIdx],
            badgeColor: `var(--ph${phIdx + 1})`,
            heading: step ? text.title : k("start"),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={text.body.join(" ")} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
