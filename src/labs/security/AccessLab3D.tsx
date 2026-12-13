import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { ACCESS_STORIES, STORY_OS, runAccess, type AccessStep, type AccessStory, type Decision } from "@/simulations/security/access";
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
export const PHASES = ["ask", "check", "change", "sum"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: AccessStep | null): Phase {
  if (!s || s.kind === "start" || s.kind === "request") return "ask";
  if (s.kind === "decide") return "check";
  if (s.kind === "done") return "sum";
  return "change";
}
export function flowOf(s: AccessStep | null): AccessFlow {
  switch (s?.kind) {
    case "request":
      return "request";
    case "decide":
      return "decide";
    case "exec":
      return "exec";
    case "chmod":
    case "useFd":
      return "write";
    default:
      return null;
  }
}

/** One colour per person, the same in every story. */
export const WHO_COLOR: Record<string, string> = { alice: "#2563eb", bob: "#d97706", carol: "#7c3aed", dave: "#0d9488", root: "#be123c", ivan: "#c2410c", low: "#64748b" };
const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const LINUX_STORIES = ACCESS_STORIES.filter((s) => STORY_OS[s] === "linux");
const WIN_STORIES = ACCESS_STORIES.filter((s) => STORY_OS[s] === "windows");

/** The lines of the credentials (or token) and of the file that the deciding rule looked at. */
function hotLines(d: Decision | null, objLines: Array<[string, string]>, os: "linux" | "windows", subjectUser: string) {
  const last = d?.trace[d.trace.length - 1];
  const none = { cred: [] as number[], obj: [] as number[] };
  if (!d || !last) return none;
  const at = (name: string) => objLines.findIndex(([n]) => n === name);
  if (os === "linux") {
    switch (last.rule) {
      case "root":
        return { cred: [1], obj: [] };
      case "owner":
        return { cred: [1], obj: [at("mode"), at("owner")] };
      case "other":
        return { cred: [1, 2], obj: [at("mode")] };
      case "namedUser":
        return { cred: [1], obj: [objLines.findIndex(([n]) => n.startsWith("user:")), at("mask")].filter((i) => i >= 0) };
      case "group":
        return { cred: [2], obj: [at("mode"), at("group")] };
      default:
        return none;
    }
  }
  if (last.rule === "micDeny") return { cred: [2], obj: [at("label")] };
  const i = Number(last.vars.i ?? 0);
  const sid = String(last.vars.sid ?? "");
  return { cred: [sid === subjectUser ? 0 : 1], obj: i > 0 ? [1 + i] : [] };
}

/** Access control lab (Module 13): who may open which file — Linux permission bits, POSIX ACLs, set-user-ID, open file descriptors; Windows DACLs and integrity levels. */
export default function AccessLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`acc.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [story, setStory] = useState<AccessStory>(() => {
    const s = params.get("story") as AccessStory | null;
    return s && ACCESS_STORIES.includes(s) ? s : "perm";
  });
  const os = STORY_OS[story];
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runAccess(story), [story]);
  const steps = useMemo<Array<AccessStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `acc:${story}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const x = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(x) && x > 0 && x < steps.length ? x : -1;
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
  // The person and file in focus: this step's, else the last one named, else the first.
  const focus = (() => {
    for (let i = idx; i > 0; i--) {
      const s = steps[i];
      if (s?.subject) return { subject: s.subject, object: s.object ?? st.objects[0]?.id };
    }
    return { subject: st.subjects[0]?.id, object: st.objects[0]?.id };
  })();
  const subject = st.subjects.find((s) => s.id === focus.subject) ?? st.subjects[0];
  const object = st.objects.find((o) => o.id === focus.object) ?? st.objects[0];
  const decided = step?.kind === "decide";
  const ok = decided && Number(d.ok) === 1;

  // ---- Words ------------------------------------------------------------------------------------------------
  const want = String(d.want ?? "");
  const wantWord = (w: string) => k(`want.${w}`);
  const errWord = (e: string) => (e === "EACCES" ? k("err.eacces") : k("err.win"));
  const shortName = (path: string) => path.split(/[\\/]/).pop() ?? path;
  const call = (() => {
    if (!step) return "";
    if (step.kind === "request" || step.kind === "decide") {
      const w = String(d.want);
      if (os === "windows") return `CreateFile(${w === "W" ? "GENERIC_WRITE" : "GENERIC_READ"})`;
      if (step.kind === "request" && d.sys === "execve") return `execve("${d.path}")`;
      return `open(${w === "rw" ? "O_RDWR" : w === "w" ? "O_WRONLY" : "O_RDONLY"})`;
    }
    if (step.kind === "exec") return `execve("${d.path}")`;
    if (step.kind === "chmod") return `chmod("${shortName(String(d.path))}", 0${d.mode})`;
    if (step.kind === "useFd") return `read(${d.fd}, buf, 4096)`;
    return "";
  })();
  const fullCall = !/^(open|CreateFile)\(/.test(call) ? call : call.replace("(", os === "windows" ? `("${shortName(String(d.path))}", ` : `("${String(d.path)}", `);
  const vars: Record<string, string | number> = { ...d, who: os === "windows" && d.who ? (st.subjects.find((x) => x.id === d.who)?.name ?? d.who) : (d.who ?? ""), call: fullCall, file: d.path ? shortName(String(d.path)) : "", wantW: want ? wantWord(want) : "", errW: d.err ? errWord(String(d.err)) : "" };
  const text = (() => {
    if (!step) return { title: k("intro.title"), body: [k("intro.body")] };
    if (step.kind === "start") return { title: k(`title.start.${story}`), body: [k(`step.start.${story}`)] };
    if (step.kind === "done") return { title: k("title.done"), body: [k(`step.done.${story}`, vars)] };
    if (step.kind === "request") return { title: k("title.request", vars), body: [k(`step.request.${os}`, vars)] };
    if (step.kind === "decide") {
      const last = step.decision!.trace[step.decision!.trace.length - 1];
      return { title: k(ok ? "title.allowed" : "title.denied", vars), body: [k(`why.${last.rule}`, { ...vars, ...last.vars }), k(ok ? `step.ok.${os}` : `step.no.${os}`, vars)] };
    }
    return { title: k(`title.${step.kind}`, vars), body: [k(`step.${step.kind}`, vars)] };
  })();

  // ---- The three panels ---------------------------------------------------------------------------------------
  const color = (() => {
    if (!step || step.kind === "start" || step.kind === "done") return SLATE;
    if (decided) return ok ? OK_C : NO_C;
    return WHO_COLOR[subject?.id ?? ""] ?? SLATE;
  })();
  const hot = hotLines(decided ? step.decision : null, object?.lines ?? [], os, os === "windows" ? (subject?.lines[0]?.[1] ?? "") : "");
  const changedCred = step?.kind === "exec";
  const changedObj = step?.kind === "chmod";
  const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
  const subjColor = WHO_COLOR[subject?.id ?? ""] ?? SLATE;
  const cred: AccessTile[] = [
    { top: subject?.name ?? "", sub: "", color: subjColor, state: "ok", hot: step?.kind === "request" || changedCred },
    ...pad((subject?.lines ?? []).map(([n, v], i) => ({ top: n, sub: v, color: subjColor, state: "line" as const, hot: hot.cred.includes(i) || (changedCred && i === 1) || (step?.kind === "useFd" && n === `fd ${d.fd}`) }))),
  ];
  const obj: AccessTile[] = [
    { top: os === "windows" ? shortName(object?.name ?? "") : (object?.name ?? ""), sub: "", color: "#334155", state: "ok", hot: changedObj },
    ...pad((object?.lines ?? []).map(([n, v], i) => ({ top: n, sub: v, color: decided ? color : "#334155", state: "line" as const, hot: hot.obj.includes(i) || (changedObj && i === 0) }))),
  ];
  const ruleRow = (r: Decision["trace"][number], last: boolean): AccessTile => {
    const v = r.vars as Record<string, string | number>;
    const ruleKey = r.rule === "aceSkip" ? `rule.aceSkip.${v.type}` : `rule.${r.rule}`;
    const resKey = r.rule === "aceSkip" ? `res.aceSkip.${v.why}` : `res.${r.rule}`;
    return { top: k(ruleKey, v), sub: k(resKey, v), color, state: last ? "ok" : "line", hot: last };
  };
  const check: AccessTile[] = [
    { top: call || k("checkIdle"), sub: decided ? k(ok ? "verdict.ok" : "verdict.no") : "", color: decided ? color : SLATE, state: call ? "ok" : "line", hot: decided },
    ...pad(decided || step?.kind === "exec" ? (step.decision?.trace ?? []).map((r, i, a) => ruleRow(r, i === a.length - 1)) : step?.kind === "request"
        ? [{ top: k(`checkNext.${os}`), sub: "", color: SLATE, state: "line", hot: false }]
        : step?.kind === "chmod"
          ? [{ top: k("chmodRow"), sub: k("chmodRes"), color, state: "ok", hot: true }]
          : step?.kind === "useFd"
            ? [{ top: k("fdRow"), sub: k("fdRes", { fd: d.fd }), color, state: "ok", hot: true }]
            : []),
  ];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "request":
        return { out: call };
      case "decide":
        return { out: ok ? (d.fd !== "" && d.fd !== undefined ? k("wire.fd", { fd: d.fd }) : k("wire.handle")) : String(d.err) };
      case "exec":
        return { out: k("wire.exec") };
      case "chmod":
        return { out: `mode ${d.mode}` };
      case "useFd":
        return { out: k("wire.useFd", { fd: d.fd }) };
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
  const asked = st.results.length;
  const allowed = st.results.filter((r) => r.ok).length;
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
        { label: k("row.os"), value: k(`os.${os}`) },
        { label: k("row.asked"), value: String(asked) },
        { label: k("row.allowed"), value: String(allowed), tone: allowed ? OK_C : undefined },
        { label: k("row.denied"), value: String(asked - allowed), tone: asked - allowed ? NO_C : undefined },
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

  // ---- Card B: the system, the story, speed, and what the real commands are --------------------------------
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented
            label={k("osLabel")}
            value={os}
            onChange={(o) => setStory(o === "windows" ? "dacl" : "perm")}
            options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))}
          />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("storyLabel")}</div>
          <Segmented label={k("storyLabel")} value={story} onChange={(s) => setStory(s as AccessStory)} options={(os === "linux" ? LINUX_STORIES : WIN_STORIES).map((s) => ({ value: s, label: k(`storyName.${s}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`storyAbout.${story}`)} />
          </p>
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
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k(`real.label.${os}`)}</div>
          {[1, 2, 3].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${story}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: every request so far and the answer -------------------------------------------------------------
  const nameOf = (id: string) => (os === "linux" ? id : (st.subjects.find((s) => s.id === id)?.name ?? id));
  const fileName = (id: string) => shortName(st.objects.find((o) => o.id === id)?.name ?? id);
  const allResults = run[run.length - 1].state.results;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{k("col.who")}</th>
            <th className="py-0.5 pr-2 font-semibold">{k("col.what")}</th>
            <th className="py-0.5 pr-2 font-semibold">{k("col.file")}</th>
            <th className="py-0.5 font-semibold">{k("col.answer")}</th>
          </tr>
        </thead>
        <tbody>
          {allResults.map((r, i) => {
            const done = i < st.results.length;
            return (
              <tr key={i} className={`border-t border-hair ${done ? "text-ink" : "text-ink-soft/50"}`}>
                <td className="py-0.5 pr-2">{nameOf(r.who)}</td>
                <td className="py-0.5 pr-2">{wantWord(r.what)}</td>
                <td className="py-0.5 pr-2">{fileName(r.on)}</td>
                <td className="py-0.5 font-semibold" style={{ color: done ? (r.ok ? OK_C : NO_C) : undefined }}>
                  {done ? (r.ok ? k("ans.yes") : k("ans.no")) : "…"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </SheetCard>
  );

  // ---- Detail A: the access matrix right now ------------------------------------------------------------------
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="text-[11.5px] tabular-nums" aria-label={k("detail")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="pr-3 font-semibold">{k("dcol.who")}</th>
              {st.objects.map((o) => (
                <th key={o.id} className="pr-3 font-semibold">
                  {shortName(o.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {st.subjects.map((s) => {
              const on = s.id === subject?.id && !!step && step.kind !== "start" && step.kind !== "done";
              return (
                <tr key={s.id} className={on ? "font-semibold" : ""} style={{ color: on ? WHO_COLOR[s.id] : undefined }}>
                  <td className="pr-3">{nameOf(s.id)}</td>
                  {st.objects.map((o) => (
                    <td key={o.id} className="pr-3 font-mono">
                      {st.matrix[s.id]?.[o.id] ?? ""}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-1 text-[11.5px] leading-snug">
          <RichText text={k(`d.${os}`)} />
        </p>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${x}.${os}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <AccessPc3D
        stepKey={`${story}:${idx}`}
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
        lessonTo="/topic/m13-access-control"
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
