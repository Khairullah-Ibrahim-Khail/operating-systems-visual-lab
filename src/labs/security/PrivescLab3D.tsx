import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { modeString } from "@/simulations/security/access";
import { BOB, CRON_JOB, CRON_LINE, SECRET, SHADOW, runPrivesc, scriptFile, serviceExe, type PeOs, type PeStep } from "@/simulations/security/privesc";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { ACCESS_ROWS, AccessPc3D, type AccessFlow, type AccessPartId, type AccessTile } from "@/visualizations/three/AccessPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1800;
export const PHASES = ["try", "plant", "trigger", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: PeStep | null): Phase {
  switch (s?.kind) {
    case "write":
    case "edit":
      return "plant";
    case "trigger":
      return "trigger";
    case "run":
    case "done":
      return "result";
    default:
      return "try";
  }
}
export function flowOf(s: PeStep | null): AccessFlow {
  switch (s?.kind) {
    case "try":
    case "write":
    case "run":
      return "decide";
    case "edit":
      return "write";
    case "trigger":
      return "request";
    default:
      return null;
  }
}

const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const USER_C = "#2563eb";
const ROOT_C = "#be123c";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);

/** Privilege escalation lab (Module 13): a privileged job runs a file an ordinary user may change. */
export default function PrivescLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`pe.${key}` as MessageKey, p);
  const a = (key: string, p?: Record<string, string | number>) => t(`acc.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<PeOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [fixed, setFixed] = useState(() => params.get("fixed") === "1");
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runPrivesc({ os, fixed }), [os, fixed]);
  const both = useMemo(() => ({ bad: runPrivesc({ os, fixed: false }), good: runPrivesc({ os, fixed: true }) }), [os]);
  const steps = useMemo<Array<PeStep | null>>(() => [null, ...run], [run]);
  const runKey = `pe:${os}:${+fixed}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s?.kind === at) : -1;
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
  const lin = os === "linux";
  const jobFile = lin ? scriptFile(fixed) : serviceExe(fixed);
  const secretPath = lin ? SHADOW.path : SECRET.path;
  const job = st.actor === "job";

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${os}`;
      case "try":
        return `try.${os}`;
      case "write":
        return `write.${Number(d.ok) ? "ok" : "no"}.${os}`;
      case "done":
        return `done.${Number(d.escalated) ? "bad" : "good"}`;
      default:
        return `${step.kind}.${os}`;
    }
  })();
  const text = { title: k(`title.${key}`), body: [k(`step.${key}`)] };
  const decision = st.decision;
  const deniedNow = !!decision && !decision.ok;
  const color = job ? ROOT_C : deniedNow ? OK_C : step?.kind === "write" ? NO_C : USER_C;

  // ---- Panels -----------------------------------------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false, filled = false): AccessTile => ({ top, sub, color: c, state: filled ? "ok" : "line", hot });
  const who = job ? (lin ? CRON_JOB : null) : lin ? BOB : null;
  const cred: AccessTile[] = [
    { top: job ? k(`job.${os}`) : k(`user.${os}`), sub: job ? (lin ? "root" : "SYSTEM") : "bob", color: job ? ROOT_C : USER_C, state: "ok", hot: step?.kind === "trigger" },
    ...pad(
      lin
        ? [line("uid / euid", `${who!.ruid} / ${who!.euid}`, job ? ROOT_C : USER_C, step?.kind === "trigger"), line("groups", who!.groups.join(", "), job ? ROOT_C : USER_C)]
        : [line(k("f.user"), job ? "SYSTEM" : "bob", job ? ROOT_C : USER_C, step?.kind === "trigger"), line(k("f.groups"), job ? "Administrators, …" : "Users, Everyone, …", job ? ROOT_C : USER_C), line(k("f.integrity"), job ? "System" : "Medium", job ? ROOT_C : USER_C)],
    ),
  ];
  const traceRows: AccessTile[] = (decision?.trace ?? []).slice(-ACCESS_ROWS).map((r) => {
    const ruleKey = r.rule === "aceSkip" ? `rule.aceSkip.${r.vars.type}` : `rule.${r.rule}`;
    const resKey = r.rule === "aceSkip" ? `res.aceSkip.${r.vars.why}` : `res.${r.rule}`;
    return line(a(ruleKey, r.vars), a(resKey, r.vars), r.hit ? (decision!.ok ? OK_C : NO_C) : SLATE, r.hit, r.hit);
  });
  const check: AccessTile[] = [
    { top: k("checkHead"), sub: decision ? (decision.ok ? k("allowed") : decision.err ?? k("denied")) : "", color: decision ? (decision.ok ? OK_C : NO_C) : "#334155", state: "ok", hot: false },
    ...pad(traceRows),
  ];
  const short = (p: string) => (p.length > 22 ? `…${p.slice(-21)}` : p);
  const obj: AccessTile[] = [
    { top: k("filesHead"), sub: "", color: "#334155", state: "ok", hot: false },
    ...pad([
      line(short(secretPath), lin ? `root:shadow ${modeString(SHADOW.mode)}` : "alice, SYSTEM, Admins", SLATE, st.target === "secret"),
      line(short(jobFile.path), lin ? `root ${modeString(scriptFile(fixed).mode)}` : `Users: ${serviceExe(fixed).dacl[2].mask}`, fixed ? SLATE : NO_C, st.target === "jobFile" || step?.kind === "edit"),
      line(lin ? "/etc/cron.d/backup" : "BackupSvc", lin ? "runs as root" : "LocalSystem", ROOT_C, step?.kind === "trigger"),
      line(k("f.content"), st.script[st.script.length - 1].slice(0, 26), step && ["edit", "trigger", "run", "done"].includes(step.kind) && !fixed ? NO_C : SLATE, step?.kind === "edit", step?.kind === "edit"),
    ]),
  ];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "try":
      case "run":
        return { out: lin ? `open(${secretPath}, O_RDONLY)` : "CreateFile(GENERIC_READ)", back: decision ? (decision.ok ? k("allowed") : decision.err) : undefined };
      case "write":
        return { out: lin ? `open(${jobFile.path}, O_WRONLY)` : "CreateFile(GENERIC_WRITE)", back: decision ? (decision.ok ? k("allowed") : decision.err) : undefined };
      case "edit":
        return { out: k(`wire.edit.${os}`) };
      case "trigger":
        return { out: lin ? "cron: fork + execve as uid 0" : "SCM: start as LocalSystem" };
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
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.actor"), value: job ? (lin ? "root" : "SYSTEM") : "bob", tone: job ? ROOT_C : undefined },
        { label: k("row.file"), value: fixed ? k("fixedShort") : k("badShort") },
        { label: k("row.result"), value: step?.kind === "done" ? (Number(d.escalated) ? k("escalated") : k("stopped")) : "…", tone: step?.kind === "done" ? (Number(d.escalated) ? NO_C : OK_C) : undefined },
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
          <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as PeOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k(`fileLabel.${os}`)}</div>
          <Segmented
            label={k(`fileLabel.${os}`)}
            value={fixed ? "1" : "0"}
            onChange={(v) => setFixed(v === "1")}
            options={[
              { value: "0", label: k(`bad.${os}`) },
              { value: "1", label: k(`good.${os}`) },
            ]}
          />
        </div>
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
          <div className="text-[13px] text-ink">{k(`real.label.${os}`)}</div>
          {lin && <p className="font-mono text-ink">{CRON_LINE}</p>}
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C -----------------------------------------------------------------------------------------------
  const res = (r: PeStep[], kind: string) => {
    const s = r.find((x) => x.kind === kind);
    return s ? (Number(s.data.ok) ? k("yes") : k("no")) : k("neverRuns");
  };
  const rowsC: Array<[string, string, string]> = [
    [k(`c.try.${os}`), res(both.bad, "try"), res(both.good, "try")],
    [k(`c.write.${os}`), res(both.bad, "write"), res(both.good, "write")],
    [k(`c.run.${os}`), res(both.bad, "run"), res(both.good, "run")],
  ];
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{k("col.what")}</th>
            <th className="py-0.5 pr-2 font-semibold">{k(`bad.${os}`)}</th>
            <th className="py-0.5 font-semibold">{k(`good.${os}`)}</th>
          </tr>
        </thead>
        <tbody>
          {rowsC.map(([w, b, g]) => (
            <tr key={w} className="border-t border-hair text-ink">
              <td className="py-0.5 pr-2">{w}</td>
              <td className="py-0.5 pr-2" style={{ color: b === k("yes") && w !== rowsC[0][0] ? NO_C : undefined }}>
                {b}
              </td>
              <td className="py-0.5">{g}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k("cardCNote")}</p>
    </SheetCard>
  );

  // ---- Detail A: the permission check, rule by rule ---------------------------------------------------------
  const detail = (
    <div className="max-w-[440px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {decision ? (
          <>
            <p className="mb-1 font-mono text-[11px]">
              {job ? (lin ? "root" : "SYSTEM") : "bob"} → {st.target === "secret" ? secretPath : jobFile.path} ({lin ? (step?.kind === "write" ? "w" : "r") : step?.kind === "write" ? "W" : "R"})
            </p>
            <table className="text-[11.5px]" aria-label={k("detail")}>
              <tbody>
                {decision.trace.map((r, i) => (
                  <tr key={i} style={{ color: r.hit ? (decision.ok ? OK_C : NO_C) : undefined }}>
                    <td className="pr-3">{a(r.rule === "aceSkip" ? `rule.aceSkip.${r.vars.type}` : `rule.${r.rule}`, r.vars)}</td>
                    <td>{a(r.rule === "aceSkip" ? `res.aceSkip.${r.vars.why}` : `res.${r.rule}`, r.vars)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="text-ink-soft">{k("noCheck")}</p>
        )}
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
        lessonTo="/topic/m13-privilege-escalation"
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
