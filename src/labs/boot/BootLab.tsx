import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  BOOT_SCENARIOS,
  FAILURES,
  PARTS,
  cpuBits,
  involvedOf,
  withFailure,
  type Loc,
} from "@/simulations/boot/engine";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import {
  ExplorerHeader,
  type PanelKey,
} from "../cpu-scheduling/explorer/ExplorerHeader";
import { PlaybackBar } from "../cpu-scheduling/explorer/PlaybackBar";
import { FloatingPlayback } from "../cpu-scheduling/explorer/FloatingPlayback";
import { BootScene } from "@/visualizations/three/BootScene";
import { DiskView } from "./DiskView";
import { MemView } from "./MemView";
import { ConfigView, TimelineView } from "./ConfigTimeline";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

const STAGE_COLOR: Record<string, string> = {
  power: "#64748b",
  firmware: "#b45309",
  loader: "#2563eb",
  kernel: "#dc2626",
  user: "#16a34a",
};

/** Boot process lab: from the power button to the login screen, for UEFI + Linux, UEFI + Windows and BIOS + MBR. */
export default function BootLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`boot.${key}` as MessageKey, p);
  const [params, setParams] = useSearchParams();
  const [id, setId] = useState(
    () =>
      (
        BOOT_SCENARIOS.find((s) => s.id === params.get("scenario")) ??
        BOOT_SCENARIOS[0]
      ).id,
  );
  const sc = BOOT_SCENARIOS.find((s) => s.id === id)!;
  const webgl = useMemo(() => canUseWebGL(), []);
  const VIEWS = ["3d", "2d", "disk", "memory", "config", "timeline"] as const;
  type View = (typeof VIEWS)[number];
  const [view, setView] = useState<View>(() =>
    VIEWS.includes(params.get("view") as View)
      ? (params.get("view") as View)
      : "3d",
  );
  const flat = view === "2d";
  const [picked, setPicked] = useState<Loc | null>(() =>
    PARTS.includes(params.get("pick") as Loc)
      ? (params.get("pick") as Loc)
      : null,
  );
  // A failure the learner introduced into this path (or none).
  const [failId, setFailId] = useState<string | null>(() => params.get("fail"));
  const failure = FAILURES.find((f) => f.id === failId && f.scenario === id);
  const steps = useMemo(
    () => (failure ? withFailure(sc, failure) : sc.steps),
    [sc, failure],
  );
  const player = useStepPlayer(
    steps.length,
    2200,
    `${id}|${failure?.id ?? ""}`,
  );
  usePlaybackKeys(player);
  // When a failure is chosen, jump to the step just before it fails.
  useEffect(() => {
    if (!failure) return;
    const i = steps.findIndex((s) => s.fail);
    const tm = setTimeout(() => player.seek(Math.max(0, i - 1)), 0);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure?.id]);
  useEffect(() => {
    const n = Number(params.get("step"));
    if (n > 0) setTimeout(() => player.seek(Math.min(n, steps.length) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: false,
  });
  const step = steps[player.index] ?? null;
  const isFail =
    !!step && (step.key.startsWith("fail.") || step.key.startsWith("next."));
  const title = (st: typeof step) =>
    st && failure && st.key.startsWith("fail.")
      ? k(`failure.${failure.id}.failTitle`)
      : st && failure && st.key.startsWith("next.")
        ? k(`failure.${failure.id}.nextTitle`)
        : st
          ? k(`step.${st.key}.title`)
          : "";
  const choose = (x: typeof id) => {
    setId(x);
    setFailId(null);
    setParams((p) => {
      p.set("scenario", x);
      p.delete("step");
      return p;
    });
  };
  // Phones and narrow windows: one column, the machine first, then the explanation, then the paths.
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(max-width: 900px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 900px)");
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const gridStyle = narrow
    ? {
        gridTemplateAreas: `"center"${panels.right ? ' "right"' : ""}${panels.left ? ' "left"' : ""}`,
        gridTemplateColumns: "minmax(0,1fr)",
        gridTemplateRows: `34rem${panels.right ? " auto" : ""}${panels.left ? " auto" : ""}`,
      }
    : {
        gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"`,
        gridTemplateColumns: [
          panels.left && "15rem",
          "minmax(0,1fr)",
          panels.right && "24rem",
        ]
          .filter(Boolean)
          .join(" "),
        gridTemplateRows: "minmax(0,1fr)",
      };
  // A virtual machine renames its parts (vCPU, guest RAM, virtio disk …).
  const pn = (part: string) =>
    sc.relabel?.includes(part as Loc)
      ? k(`over.${sc.id}.${part === "monitor" ? "screen" : part}`)
      : k(`part.${part}`);
  const labels = {
    flash: pn("flash"),
    battery: k("part.battery"),
    pch: pn("pch"),
    cpu: pn("cpu"),
    ram: pn("ram"),
    ssd: pn("ssd"),
    monitor: pn("monitor"),
    psu: k("part.psu"),
    button: k("part.button"),
    tpm: k("part.tpm"),
    gpu: pn("gpu"),
    kbd: pn("kbd"),
    nic: k("part.nic"),
    usb: k("part.usb"),
    server: k("part.server"),
    machine: sc.id === "vm" ? k("over.vm.machine") : undefined,
    disk: k(`disk.${sc.disk.device ?? (sc.id === "vm" ? "vm" : "ssd")}`),
    memory: k("part.memory"),
    notReady: k("notReady"),
    mode: Object.fromEntries(
      ["off", "real", "protected", "long"].map((m) => [m, k(`mode.${m}`)]),
    ),
    priv: Object.fromEntries(
      ["none", "firmware", "kernel", "user"].map((m) => [m, k(`priv.${m}`)]),
    ),
    screen: Object.fromEntries(
      [
        "logo",
        "grub",
        "text",
        "login",
        "spinner",
        "signin",
        "post",
        "console",
        "sdboot",
        "sbviolation",
        "bootmenu",
        "grubLive",
        "live",
        "pxe",
        "grubDual",
        "tiano",
      ].map((m) => [m, k(`screen.${m}`)]),
    ),
    hint: k(flat ? "hint2d" : "hint"),
    zoomIn: k("zoomIn"),
    zoomOut: k("zoomOut"),
    resetView: k("resetView"),
  };
  return (
    <div
      className={`flex flex-col gap-3 bg-xbg ${narrow ? "min-h-dvh p-2" : "h-dvh p-3"}`}
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={k(`scenario.${id}.title`)}
        topic={k("topic")}
        steps={steps.length}
        index={player.index}
        panels={panels}
        onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
      />
      <div
        className={`grid gap-3 ${narrow ? "" : "min-h-0 flex-1"}`}
        style={gridStyle}
      >
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
              {k("paths")}
            </h2>
            {(["standard", "security", "sources"] as const).map((g) => (
              <div key={g} className="mt-2">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                  {k(`group.${g}`)}
                </div>
                <ul className="mt-1 space-y-1">
                  {BOOT_SCENARIOS.filter((s) => s.group === g).map((s) => (
                    <li key={s.id}>
                      <button
                        onClick={() => choose(s.id)}
                        className={`w-full border px-2 py-1.5 text-start text-[12.5px] ${s.id === id ? "border-active bg-play/10 font-bold text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
                      >
                        {k(`scenario.${s.id}.title`)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {FAILURES.some((f) => f.scenario === id) && (
              <>
                <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">
                  {k("diag.pick")}
                </h3>
                <ul className="mt-1 space-y-0.5 text-[12px]">
                  <li>
                    <button
                      onClick={() => setFailId(null)}
                      className={`w-full px-2 py-0.5 text-start ${!failure ? "font-bold text-ink" : "text-ink-soft hover:text-ink"}`}
                    >
                      {k("diag.none")}
                    </button>
                  </li>
                  {FAILURES.filter((f) => f.scenario === id).map((f) => (
                    <li key={f.id}>
                      <button
                        onClick={() => setFailId(f.id)}
                        className={`w-full border-s-2 px-2 py-0.5 text-start ${failure?.id === f.id ? "border-danger bg-danger/10 font-bold text-danger" : "border-transparent text-ink-soft hover:text-ink"}`}
                      >
                        {k(`failure.${f.id}.name`)}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">
              {k("stages")}
            </h3>
            <ol className="mt-1 space-y-0.5 text-[12px]">
              {steps.map((s, i) => (
                <li key={i}>
                  <button
                    onClick={() => player.seek(i)}
                    className={`flex w-full items-center gap-2 px-2 py-0.5 text-start ${player.index === i ? "bg-play/15 font-bold text-ink" : "text-ink-soft hover:text-ink"}`}
                  >
                    <span
                      className="h-2 w-2 shrink-0"
                      style={{
                        background: s.fail ? "#dc2626" : STAGE_COLOR[s.stage],
                      }}
                      aria-hidden
                    />
                    {i + 1}. {title(s)}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}
        <section
          className="relative flex min-h-0 flex-col border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          <div className="mb-2 flex shrink-0 flex-wrap">
            {VIEWS.map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`border px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${view === v ? "border-play bg-play text-white" : "border-hair text-ink-soft hover:text-ink"}`}
              >
                {k(`views.${v}`)}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(2200, player.speed)}>
              {view === "config" ? (
                <ConfigView sc={sc} step={step} k={k} />
              ) : view === "timeline" ? (
                <TimelineView
                  steps={steps}
                  index={player.index}
                  title={(x) => title(x)}
                  k={k}
                />
              ) : view === "memory" ? (
                <MemView
                  sc={sc}
                  step={step}
                  prev={steps[player.index - 1] ?? null}
                  k={k}
                />
              ) : view === "disk" ? (
                <DiskView
                  key={`${sc.id}|${failure?.id ?? ""}|${player.index}`}
                  sc={sc}
                  step={step}
                  failureId={failure?.id}
                  k={k}
                />
              ) : webgl ? (
                <BootScene
                  prev={steps[player.index - 1] ?? null}
                  failure={failure}
                  scenario={sc}
                  step={step}
                  flat={flat}
                  labels={labels}
                  picked={picked}
                  onPick={setPicked}
                />
              ) : (
                <ul className="p-4 text-[13px] text-ink">
                  {(step?.ram ?? []).map((r) => (
                    <li key={r.id}>{r.label}</li>
                  ))}
                </ul>
              )}
            </MotionBudget.Provider>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>
        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} / {steps.length}
            </div>
            {step && (
              <>
                <div
                  className="mt-1 text-[11px] font-bold uppercase tracking-[0.1em]"
                  style={{ color: STAGE_COLOR[step.stage] }}
                >
                  {k(`stage.${step.stage}`)}
                </div>
                <h3
                  className={`mt-0.5 text-xl font-bold uppercase tracking-[0.06em] ${step.fail ? "text-danger" : "text-ink"}`}
                >
                  {title(step)}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-ink">
                  {isFail && failure
                    ? k(
                        `failure.${failure.id}.${step.key.startsWith("fail.") ? "failBody" : "nextBody"}`,
                      )
                    : k(`step.${step.key}.body`)}
                </p>
                {isFail && failure && (
                  <div className="mt-3 border border-danger bg-xbg p-3 text-[12px] text-ink">
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-danger">
                      {k("diag.title")}
                    </div>
                    <dl className="mt-1 grid grid-cols-[7.5rem_1fr] gap-x-2 gap-y-1">
                      <dt className="text-ink-soft">{k("diag.stage")}</dt>
                      <dd>{k(`stage.${step.stage}`)}</dd>
                      <dt className="text-ink-soft">{k("diag.component")}</dt>
                      <dd>
                        {pn(failure.part)} ·{" "}
                        {steps.find((x) => x.key.startsWith("fail."))?.run}
                      </dd>
                      <dt className="text-ink-soft">{k("diag.message")}</dt>
                      <dd className="whitespace-pre-line font-mono text-[11.5px] text-danger">
                        {failure.message}
                      </dd>
                      <dt className="text-ink-soft">{k("diag.next")}</dt>
                      <dd>
                        {failure.nextRun}
                        {failure.fatal ? "" : ` (${k("diag.recovers")})`}
                      </dd>
                    </dl>
                    <div className="mt-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                      {k("diag.causes")}
                    </div>
                    <ul className="mt-0.5 list-disc ps-4 leading-snug">
                      {k(`failure.${failure.id}.causes`)
                        .split("\n")
                        .map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                    </ul>
                    <div className="mt-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                      {k("diag.recovery")}
                    </div>
                    <ul className="mt-0.5 list-disc ps-4 font-mono text-[11.5px] leading-snug">
                      {k(`failure.${failure.id}.recovery`)
                        .split("\n")
                        .map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                    </ul>
                    <button
                      onClick={() => setFailId(null)}
                      className="mt-3 border border-play bg-play px-3 py-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-white hover:opacity-90"
                    >
                      {k("diag.fix")}
                    </button>
                  </div>
                )}
                {step.measure && (
                  <div className="mt-3 border-s-2 border-[#7c3aed] bg-xbg p-2">
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#7c3aed]">
                      {k("measured")}
                    </div>
                    <ul className="mt-1 font-mono text-[11.5px] leading-snug text-ink">
                      {step.measure.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <table className="mt-4 w-full text-[12px] text-ink">
                  <tbody>
                    <tr className="border-t border-hair/60">
                      <td className="py-1 text-ink-soft">{k("col.runs")}</td>
                      <td className="py-1 font-bold">{step.run}</td>
                    </tr>
                    <tr className="border-t border-hair/60">
                      <td className="py-1 text-ink-soft">{k("col.mode")}</td>
                      <td className="py-1">{k(`mode.${step.mode}`)}</td>
                    </tr>
                    <tr className="border-t border-hair/60">
                      <td className="py-1 text-ink-soft">{k("col.priv")}</td>
                      <td className="py-1">{k(`priv.${step.priv}`)}</td>
                    </tr>
                    {step.file && (
                      <tr className="border-t border-hair/60">
                        <td className="py-1 text-ink-soft">{k("col.file")}</td>
                        <td className="py-1 font-mono">{step.file.name}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {picked && (
                  <Inspector
                    part={picked}
                    used={involvedOf(step, failure).hw.includes(picked)}
                    data={
                      step.move &&
                      (step.move.from === picked ||
                        step.move.to === picked ||
                        (picked === "flash" && step.move.from === "nvram"))
                        ? `${step.move.label} (${pn(step.move.from === "screen" ? "monitor" : step.move.from === "nvram" ? "flash" : step.move.from)} → ${pn(step.move.to === "screen" ? "monitor" : step.move.to === "nvram" ? "flash" : step.move.to)})`
                        : ""
                    }
                    k={k}
                    onClose={() => setPicked(null)}
                  />
                )}
                <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                  {k("regs.title")}
                </h4>
                <table className="mt-1 w-full font-mono text-[11.5px] text-ink">
                  <tbody>
                    {(["pe", "pg", "lma"] as const).map((r) => (
                      <tr key={r} className="border-t border-hair/60">
                        <td className="py-0.5 text-ink-soft">
                          {k(`regs.${r}`)}
                        </td>
                        <td className="py-0.5 text-end font-bold">
                          {step.mode === "off" ? "—" : cpuBits(step)[r]}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-hair/60">
                      <td className="py-0.5 align-top text-ink-soft">
                        {k("regs.ip")}
                      </td>
                      <td className="py-0.5 text-end">{cpuBits(step).ip}</td>
                    </tr>
                  </tbody>
                </table>
                {!picked && (
                  <p className="mt-3 text-[11.5px] italic text-ink-soft">
                    {k("inspect.hint")}
                  </p>
                )}
                {involvedOf(step, failure).hw.length > 0 && (
                  <>
                    <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                      {k("hwUsed")}
                    </h4>
                    <p className="mt-1 text-[12px] text-ink">
                      {involvedOf(step, failure)
                        .hw.map((h) =>
                          k(`part.${h === "screen" ? "monitor" : h}`),
                        )
                        .join(" · ")}
                    </p>
                    <h4 className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                      {k("swUsed")}
                    </h4>
                    <ul className="mt-1 list-disc ps-4 text-[12px] leading-snug text-ink">
                      {involvedOf(step, failure).sw.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </>
                )}
                {step.procs.length > 0 && (
                  <>
                    <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                      {k("procs")}
                    </h4>
                    <ul className="mt-1 font-mono text-[12px] text-ink">
                      {step.procs.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
            <div className="mt-4 border-s-2 border-hair bg-xbg p-3 text-[12px] leading-relaxed text-ink-soft">
              <b className="text-ink">{k("aboutTitle")}</b>{" "}
              {k(`scenario.${id}.about`)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** The inspector card for one part: what it is, what it does, how it is connected, and its role in this step. */
function Inspector({
  part,
  used,
  data,
  k,
  onClose,
}: {
  part: Loc;
  used: boolean;
  data: string;
  k: (key: string) => string;
  onClose: () => void;
}) {
  const base = `inspect.part.${part}`;
  const name = k(`part.${part === "screen" ? "monitor" : part}`);
  const row = (label: string, text: string) => (
    <div className="mt-1.5">
      <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {label}
      </div>
      <div className="text-[12px] leading-snug text-ink">{text}</div>
    </div>
  );
  return (
    <div className="mt-4 border border-[#f59e0b] bg-xbg p-3">
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#b45309]">
          {k("inspect.title")}
        </span>
        <button
          onClick={onClose}
          className="text-[11px] text-ink-soft hover:text-ink"
        >
          {k("inspect.close")} ✕
        </button>
      </div>
      <div className="mt-0.5 text-[15px] font-bold text-ink">{name}</div>
      {row(
        k("inspect.state"),
        `${used ? k("inspect.used") : k("inspect.idle")}${data ? ` ${data}` : ""}`,
      )}
      {row(k("inspect.type"), k(`${base}.type`))}
      {row(k("inspect.purpose"), k(`${base}.purpose`))}
      {row(k("inspect.io"), k(`${base}.io`))}
      {row(k("inspect.conn"), k(`${base}.conn`))}
    </div>
  );
}
