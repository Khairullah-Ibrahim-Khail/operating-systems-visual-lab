import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { ENC_STORIES, MODULE, runEncryption, type EncOs, type EncStep, type EncStory } from "@/simulations/security/encryption";
import { RSA } from "@/simulations/security/crypto";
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
export const PHASES = ["setup", "compute", "move", "check"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: EncStep | null): Phase {
  switch (s?.kind) {
    case "round":
    case "rounds":
    case "encrypt":
    case "signIt":
      return "compute";
    case "write":
    case "send":
    case "ship":
    case "tamper":
      return "move";
    case "steal":
    case "read":
    case "eve":
    case "decrypt":
    case "verify":
    case "load":
    case "done":
      return "check";
    default:
      return "setup";
  }
}
export function flowOf(s: EncStep | null): AccessFlow {
  switch (s?.kind) {
    case "round":
    case "rounds":
    case "encrypt":
    case "signIt":
    case "decrypt":
    case "verify":
    case "hash":
      return "request";
    case "write":
    case "send":
    case "ship":
    case "tamper":
      return "write";
    case "unlock":
    case "steal":
    case "read":
    case "load":
      return "decide";
    default:
      return null;
  }
}

const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const KEY_C = "#b45309";
const DATA_C = "#2563eb";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const clip = (s: string, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Encryption lab (Module 13): disk encryption with AES, public-key encryption and signed drivers, with real arithmetic. */
export default function EncryptionLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`enc.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [story, setStory] = useState<EncStory>(() => (ENC_STORIES.includes(params.get("story") as EncStory) ? (params.get("story") as EncStory) : "disk"));
  const [os, setOs] = useState<EncOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [tampered, setTampered] = useState(() => params.get("tampered") === "1");
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runEncryption({ story, os, tampered }), [story, os, tampered]);
  const steps = useMemo<Array<EncStep | null>>(() => [null, ...run], [run]);
  const runKey = `enc:${story}:${os}:${+tampered}`;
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
  const mod = MODULE[os];

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${story}.${os}`;
      case "unlock":
        return `unlock.${os}`;
      case "round":
        return Number(d.r) === 0 ? "round0" : Number(d.r) === 10 ? "round10" : "round";
      case "verify":
        return Number(d.ok) ? "verify.ok" : "verify.bad";
      case "load":
        return `load.${Number(d.ok) ? "ok" : "no"}.${os}`;
      case "done":
        return `done.${story}`;
      case "ship":
        return `ship.${os}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, file: mod, n: RSA.n, e: RSA.e, d: RSA.d };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = st.ok === false ? NO_C : st.ok ? OK_C : phase === "compute" ? KEY_C : DATA_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const tiles = (list: Array<[string, string]>, hotKinds: string[], c: string) =>
    list.map(([n, v]): AccessTile => ({ top: n, sub: clip(v), color: /key|private|public/.test(n) ? KEY_C : c, state: "line", hot: !!step && hotKinds.includes(step.kind) }));
  const cred: AccessTile[] = [{ top: k("ramHead"), sub: "", color: DATA_C, state: "ok", hot: false }, ...pad(tiles(st.ram, ["unlock", "plain", "publish", "signIt", "read", "decrypt"], DATA_C))];
  const check: AccessTile[] = [
    { top: k(`cpuHead.${story}`), sub: "", color: st.ok === false ? NO_C : "#334155", state: "ok", hot: false },
    ...pad(st.cpu.map(([n, v]): AccessTile => ({ top: n, sub: clip(v, 24), color: st.ok === false ? NO_C : st.ok ? OK_C : KEY_C, state: step?.kind === "verify" || step?.kind === "round" ? "ok" : "line", hot: true }))),
  ];
  const obj: AccessTile[] = [{ top: k(`diskHead.${story}`), sub: "", color: "#334155", state: "ok", hot: false }, ...pad(tiles(st.disk, ["write", "send", "ship", "tamper", "steal"], step?.kind === "tamper" ? NO_C : SLATE))];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "unlock":
        return { out: k("wire.key") };
      case "round":
      case "rounds":
        return { out: `AES ${step.kind === "rounds" ? "3–9" : `round ${d.r}`}` };
      case "write":
        return { out: k("wire.write") };
      case "encrypt":
        return { out: `${d.m}^${RSA.e} mod ${RSA.n}` };
      case "decrypt":
        return { out: `${d.c}^${RSA.d} mod ${RSA.n}` };
      case "send":
        return { out: String(d.c) };
      case "signIt":
        return { out: `sig = ${d.s}` };
      case "verify":
        return { out: Number(d.ok) ? k("wire.match") : k("wire.noMatch") };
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
        { label: k("row.story"), value: k(`storyName.${story}`) },
        { label: k("row.algo"), value: k(`algo.${story}`) },
        { label: k("row.result"), value: st.ok === null ? "…" : st.ok ? k("okWord") : k("badWord"), tone: st.ok === null ? undefined : st.ok ? OK_C : NO_C },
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
          <div className="text-[13px] text-ink">{k("storyLabel")}</div>
          <Segmented label={k("storyLabel")} value={story} onChange={(v) => setStory(v as EncStory)} options={ENC_STORIES.map((v) => ({ value: v, label: k(`storyName.${v}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as EncOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        {story === "sign" && (
          <div className="space-y-2">
            <div className="text-[13px] text-ink">{k("tamperLabel", { file: mod })}</div>
            <Segmented
              label={k("tamperLabel", { file: mod })}
              value={tampered ? "1" : "0"}
              onChange={(v) => setTampered(v === "1")}
              options={[
                { value: "0", label: k("asShipped") },
                { value: "1", label: k("changed") },
              ]}
            />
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
          <div className="text-[13px] text-ink">{k(`real.label.${os}`)}</div>
          <p>
            <RichText text={k(`real.${story}.${os}`)} />
          </p>
          <p>
            <RichText text={k(`honest.${story}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the keys -------------------------------------------------------------------------------------
  const keyRows: Array<[string, string, string]> =
    story === "disk"
      ? [[k("kc.disk.key"), k(`kc.disk.who.${os}`), k("kc.disk.use")]]
      : story === "public"
        ? [
            [`${k("kc.pub")} (n = ${RSA.n}, e = ${RSA.e})`, k("kc.anyone"), k("kc.pubUse")],
            [`${k("kc.priv")} (d = ${RSA.d})`, "alice", k("kc.privUse")],
          ]
        : [
            [`${k("kc.priv")} (d = ${RSA.d})`, k("kc.vendor"), k("kc.signUse")],
            [`${k("kc.pub")} (n = ${RSA.n}, e = ${RSA.e})`, k(`kc.kernel.${os}`), k("kc.verifyUse")],
          ];
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{k("col.key")}</th>
            <th className="py-0.5 pr-2 font-semibold">{k("col.who")}</th>
            <th className="py-0.5 font-semibold">{k("col.use")}</th>
          </tr>
        </thead>
        <tbody>
          {keyRows.map(([a, b, c]) => (
            <tr key={a} className="border-t border-hair text-ink">
              <td className="py-0.5 pr-2 font-mono">{a}</td>
              <td className="py-0.5 pr-2">{b}</td>
              <td className="py-0.5">{c}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k(`cardCNote.${story}`)}</p>
    </SheetCard>
  );

  // ---- Detail A ---------------------------------------------------------------------------------------------
  const hex = String(d.hex ?? "");
  const grid = hex.length === 32 ? [0, 1, 2, 3].map((row) => [0, 1, 2, 3].map((col) => hex.slice(2 * (4 * col + row), 2 * (4 * col + row) + 2))) : null;
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(grid ? "detailGrid" : "detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {grid ? (
          <table className="font-mono text-[12px]" aria-label={k("detailGrid")}>
            <tbody>
              {grid.map((r, i) => (
                <tr key={i}>
                  {r.map((x, j) => (
                    <td key={j} className="px-1.5" style={{ color: phase === "compute" ? KEY_C : undefined }}>
                      {x}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : st.cpu.length ? (
          <table className="text-[11.5px]" aria-label={k("detail")}>
            <tbody>
              {st.cpu.map(([n, v]) => (
                <tr key={n}>
                  <td className="pr-3 font-semibold">{n}</td>
                  <td className="font-mono" style={{ color: st.ok === false ? NO_C : st.ok ? OK_C : undefined }}>
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-ink-soft">{k("noWork")}</p>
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
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${x}`)])),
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
        lessonTo="/topic/m13-encryption"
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
