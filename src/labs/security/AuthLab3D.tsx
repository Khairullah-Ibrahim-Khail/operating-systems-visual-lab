import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { ACCOUNTS, WORDLIST, runAuth, storedHash, type AuthConfig, type AuthOs, type AuthStep } from "@/simulations/security/auth";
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
export const PHASES = ["type", "hash", "check", "attack"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: AuthStep | null): Phase {
  switch (s?.kind) {
    case "salt":
    case "hash":
      return "hash";
    case "compare":
    case "result":
      return "check";
    case "steal":
    case "guess":
    case "done":
      return "attack";
    default:
      return "type";
  }
}
export function flowOf(s: AuthStep | null): AccessFlow {
  switch (s?.kind) {
    case "type":
    case "salt":
    case "hash":
    case "compare":
    case "guess":
      return "request";
    case "read":
    case "steal":
      return "decide";
    default:
      return null;
  }
}

const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const USER_C = "#2563eb";
const ATT_C = "#c2410c";
const SAME_C = "#7c3aed";
const short = (h: string, n = 12) => (h ? `${h.slice(0, n)}…` : "");
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);

/** Authentication lab (Module 13): a password is checked by hashing it; a salt changes what a stolen file gives away. */
export default function AuthLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`auth.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<AuthOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [right, setRight] = useState(() => params.get("right") !== "0");
  const [salt, setSalt] = useState(() => params.get("salt") !== "0");
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const cfg: AuthConfig = useMemo(() => ({ os, right, salt }), [os, right, salt]);
  const salted = os === "linux" && salt;
  const run = useMemo(() => runAuth(cfg), [cfg]);
  const steps = useMemo<Array<AuthStep | null>>(() => [null, ...run], [run]);
  const runKey = `auth:${os}:${+right}:${+salted}`;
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
  const attack = phase === "attack";
  const alice = ACCOUNTS[0];
  const fileName = os === "linux" ? "/etc/shadow" : "SAM";

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${os}`;
      case "read":
        return `read.${os}`;
      case "hash":
        return os === "windows" ? "hash.windows" : salted ? "hash.salted" : "hash.plain";
      case "compare":
        return Number(d.match) ? "compare.same" : "compare.diff";
      case "result":
        return `result.${Number(d.ok) ? "ok" : "no"}.${os}`;
      case "steal":
        return `steal.${os}`;
      case "guess":
        return Number(d.n) ? (salted ? "guess.hitSalted" : "guess.hit") : salted ? "guess.missSalted" : "guess.miss";
      case "done":
        return salted ? "done.salted" : os === "windows" ? "done.windows" : "done.plain";
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, file: fileName, hashes: st.hashesDone, typedLen: st.typed.length, users: ACCOUNTS.length };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = attack ? ATT_C : st.match === false ? NO_C : st.match ? OK_C : USER_C;

  // ---- Panels -----------------------------------------------------------------------------------------------
  const dots = (n: number) => "•".repeat(n);
  const line = (top: string, sub: string, c: string, hot = false, filled = false): AccessTile => ({ top, sub, color: c, state: filled ? "ok" : "line", hot });
  const cred: AccessTile[] = attack
    ? [
        { top: k("attacker"), sub: "", color: ATT_C, state: "ok", hot: false },
        ...pad([
          line(k("f.guess"), st.word || "—", ATT_C, step?.kind === "guess"),
          line(k("f.hashes"), String(st.hashesDone), ATT_C),
          line(k("f.cracked"), st.cracked.length ? st.cracked.map((x) => x.user).join(", ") : k("none"), st.cracked.length ? NO_C : ATT_C, step?.kind === "guess" && Number(d.n) > 0, st.cracked.length > 0),
        ]),
      ]
    : [
        { top: os === "linux" ? k("loginLinux") : "LSASS", sub: "", color: USER_C, state: "ok", hot: false },
        ...pad([
          line(k("f.user"), st.typed ? alice.user : "", USER_C, step?.kind === "type"),
          line(k("f.typed"), st.typed ? dots(st.typed.length) : "", USER_C, step?.kind === "type"),
          ...(salted ? [line(k("f.salt"), step && ["read", "salt", "hash", "compare", "result"].includes(step.kind) ? alice.salt : "", USER_C, step?.kind === "salt")] : []),
          line(k("f.session"), st.loggedIn ? k("open") : st.match === false ? k("refused") : "", st.loggedIn ? OK_C : st.match === false ? NO_C : USER_C, step?.kind === "result", step?.kind === "result"),
        ]),
      ];
  const check: AccessTile[] = attack
    ? [
        { top: k("cpuHead"), sub: "", color: "#334155", state: "ok", hot: false },
        ...pad([
          line(k("f.fn"), os === "windows" ? "MD4 (NT hash)" : "SHA-256", SLATE),
          line(k("f.guessHash"), d.hash ? short(String(d.hash)) : salted && st.word ? k("perUser") : "", ATT_C, step?.kind === "guess"),
          line(k("f.match"), step?.kind === "guess" ? (Number(d.n) ? String(d.found) : k("noMatch")) : "", Number(d.n) ? NO_C : SLATE, step?.kind === "guess", step?.kind === "guess" && Number(d.n) > 0),
        ]),
      ]
    : [
        { top: k("cpuHead"), sub: "", color: "#334155", state: "ok", hot: false },
        ...pad([
          line(k("f.input"), step && ["salt", "hash", "compare", "result"].includes(step.kind) ? (salted ? `${alice.salt} + ${dots(st.typed.length)}` : dots(st.typed.length)) : "", USER_C, step?.kind === "salt"),
          line(k("f.fn"), step && ["hash", "compare", "result"].includes(step.kind) ? (os === "windows" ? "MD4(UTF-16LE)" : "SHA-256") : "", SLATE, step?.kind === "hash"),
          line(k("f.computed"), short(st.computed), st.match === false ? NO_C : st.match ? OK_C : USER_C, step?.kind === "hash" || step?.kind === "compare", st.match !== null),
          line(k("f.stored"), st.stored && step?.kind !== "type" ? short(st.stored) : "", SLATE, step?.kind === "compare" || step?.kind === "read"),
          line(k("f.same"), st.match === null ? "" : st.match ? k("yes") : k("no"), st.match ? OK_C : NO_C, step?.kind === "compare", st.match !== null),
        ]),
      ];
  const hashes = ACCOUNTS.map((a) => storedHash({ ...cfg, salt: salted }, a));
  const obj: AccessTile[] = [
    { top: fileName, sub: os === "linux" ? k("rootOnly") : k("systemOnly"), color: "#334155", state: "ok", hot: step?.kind === "steal" },
    ...pad(
      ACCOUNTS.map((a, i) => {
        const dup = hashes.filter((h) => h === hashes[i]).length > 1;
        const cracked = st.cracked.some((x) => x.user === a.user);
        return line(a.user, short(hashes[i], 10), cracked ? NO_C : dup ? SAME_C : SLATE, (step?.kind === "read" && i === 0) || (step?.kind === "guess" && String(d.found).includes(a.user)), cracked || (dup && attack));
      }),
    ),
  ];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "type":
        return { out: dots(st.typed.length) };
      case "read":
        return { out: k("wire.read", { file: fileName }) };
      case "salt":
        return { out: `${alice.salt} + ${dots(st.typed.length)}` };
      case "hash":
        return { out: short(String(d.out), 16) };
      case "compare":
        return { out: Number(d.match) ? k("wire.same") : k("wire.diff") };
      case "steal":
        return { out: k("wire.copy", { file: fileName }) };
      case "guess":
        return { out: `"${d.word}"` };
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
        { label: k("row.login"), value: st.loggedIn ? k("open") : st.match === false ? k("refused") : "…", tone: st.loggedIn ? OK_C : st.match === false ? NO_C : undefined },
        { label: k("row.hashes"), value: String(st.hashesDone) },
        { label: k("row.cracked"), value: st.cracked.length ? st.cracked.map((x) => `${x.user} (${x.password})`).join(", ") : k("none"), tone: st.cracked.length ? NO_C : undefined },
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
  const onOff = (label: string, value: boolean, set: (v: boolean) => void, a: string, b: string) => (
    <div className="space-y-2">
      <div className="text-[13px] text-ink">{label}</div>
      <Segmented
        label={label}
        value={value ? "1" : "0"}
        onChange={(v) => set(v === "1")}
        options={[
          { value: "1", label: a },
          { value: "0", label: b },
        ]}
      />
    </div>
  );
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as AuthOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        {onOff(k("typedLabel"), right, setRight, k("typedRight"), k("typedWrong"))}
        {os === "linux" ? onOff(k("saltLabel"), salt, setSalt, k("on"), k("off")) : <p className="text-[12px] leading-snug text-ink-soft">{k("noSaltWindows")}</p>}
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
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the three stored hashes ----------------------------------------------------------------------
  const cardC = (
    <SheetCard letter="C" title={k("cardC", { file: fileName }).toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC", { file: fileName })}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{k("col.user")}</th>
            {salted && <th className="py-0.5 pr-2 font-semibold">{k("col.salt")}</th>}
            <th className="py-0.5 pr-2 font-semibold">{k("col.hash")}</th>
            <th className="py-0.5 font-semibold">{k("col.cracked")}</th>
          </tr>
        </thead>
        <tbody>
          {ACCOUNTS.map((a, i) => {
            const dup = hashes.filter((h) => h === hashes[i]).length > 1;
            const cr = st.cracked.find((x) => x.user === a.user);
            return (
              <tr key={a.user} className="border-t border-hair text-ink">
                <td className="py-0.5 pr-2">{a.user}</td>
                {salted && <td className="py-0.5 pr-2 font-mono">{a.salt}</td>}
                <td className="py-0.5 pr-2 font-mono" style={{ color: dup ? SAME_C : undefined }}>
                  {short(hashes[i], 24)}
                </td>
                <td className="py-0.5" style={{ color: cr ? NO_C : undefined }}>
                  {cr ? cr.password : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k(hashes[1] === hashes[2] ? "cardCSame" : "cardCDiff")}</p>
    </SheetCard>
  );

  // ---- Detail A ---------------------------------------------------------------------------------------------
  const detailRows: Array<[string, string, string?]> = attack
    ? WORDLIST.map((w) => {
        const g = run.find((s) => s.kind === "guess" && s.data.word === w)!;
        const done = run.indexOf(g) + 1 <= idx;
        return [`"${w}"`, done ? (g.data.n ? String(g.data.found) : k("noMatch")) : "…", done && g.data.n ? NO_C : undefined];
      })
    : [
        [k("d.typed"), st.typed ? dots(st.typed.length) : "—"],
        ...(salted ? ([[k("d.salt"), alice.salt]] as Array<[string, string]>) : []),
        [k("d.computed"), st.computed || "—", st.match === false ? NO_C : st.match ? OK_C : undefined],
        [k("d.stored"), st.stored && step?.kind !== "type" ? st.stored : "—"],
      ];
  const detail = (
    <div className="max-w-[520px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(attack ? "detailAttack" : "detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="text-[11px]" aria-label={k(attack ? "detailAttack" : "detail")}>
          <tbody>
            {detailRows.map(([a, b, c]) => (
              <tr key={a}>
                <td className="pr-3 font-semibold">{a}</td>
                <td className="break-all font-mono" style={{ color: c }}>
                  {b}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${x}`, { file: fileName });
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
        lessonTo="/topic/m13-authentication"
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
