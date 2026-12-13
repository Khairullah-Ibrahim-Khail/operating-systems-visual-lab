import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { BCAST, NET, runVnet, type VnOs, type VnScen, type VnStep } from "@/simulations/virtualization/vnet";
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
const OSES: VnOs[] = ["linux", "windows"];
const SCENS: VnScen[] = ["vm2vm", "nat"];
export const PHASES = ["send", "switch", "host", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: VnStep | null): Phase {
  switch (s?.kind) {
    case "learn":
    case "flood":
    case "forward":
      return "switch";
    case "route":
    case "nat":
    case "wire":
    case "in":
    case "unnat":
      return "host";
    case "done":
      return "result";
    default:
      return "send";
  }
}
export function flowOf(s: VnStep | null): AccessFlow {
  switch (s?.kind) {
    case "send":
    case "learn":
    case "flood":
    case "forward":
    case "recv":
    case "route":
    case "nat":
    case "unnat":
      return "request";
    case "wire":
      return "write";
    case "in":
      return "decide";
    default:
      return null;
  }
}

const SLATE = "#475569";
const VM1_C = "#2563eb";
const VM2_C = "#7c3aed";
const SW_C = "#d97706";
const HOST_C = "#334155";
const BC_C = "#dc2626";
const OK_C = "#059669";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const clip = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Virtual networking lab (Module 14): two VMs on a software switch, and NAT out to the internet. */
export default function VnetLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`vn.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<VnOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [scen, setScen] = useState<VnScen>(() => (params.get("scen") === "nat" ? "nat" : "vm2vm"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const net = NET[os];
  const linux = os === "linux";

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runVnet({ os, scen }), [os, scen]);
  const steps = useMemo<Array<VnStep | null>>(() => [null, ...run], [run]);
  const runKey = `vn:${os}:${scen}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = Number.isInteger(n) && n > 0 && n < steps.length ? n : at ? steps.findIndex((s) => s?.kind === at) : -1;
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
  const f = st.frame;

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${scen}.${os}`;
      case "send":
        return `send.${os}`;
      case "flood":
      case "route":
      case "nat":
      case "unnat":
        return `${step.kind}.${os}`;
      case "forward":
        return `forward.${os}`;
      case "recv":
        return d.learned ? "recv.arp" : "recv.data";
      case "done":
        return `done.${scen}.${os}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, sw: net.sw, gw: net.gw, prefix: net.prefix, what: f?.what ?? String(d.what ?? "") };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = f?.dstMac === BCAST ? BC_C : step?.kind === "done" ? OK_C : phase === "host" ? HOST_C : st.at === "vm2" ? VM2_C : phase === "switch" ? SW_C : VM1_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const vmRows: AccessTile[] = [];
  st.vms.forEach((v, i) => {
    const c = i === 0 ? VM1_C : VM2_C;
    vmRows.push(line(`${v.name} ${v.ip}`, v.mac, c, st.at === (i === 0 ? "vm1" : "vm2")));
    vmRows.push(line(k("arpCache"), v.arp.length ? v.arp.map(([ip, mac]) => `${ip.split(".").pop()} → …${mac.slice(-5)}`).join(", ") : k("empty"), c, step?.kind === "recv" && !!d.learned && d.vm === v.name));
  });
  const cred: AccessTile[] = [{ top: k("vmHead"), sub: "", color: VM1_C, state: "ok", hot: false }, ...pad(vmRows)];
  const outNow = step?.kind === "flood" ? String(d.ports).split(", ") : step?.kind === "forward" ? [String(d.port)] : [];
  const tableRows: AccessTile[] = st.table.map(([x, y]) => {
    const [port, mac] = linux ? [y, x] : [x, y];
    const own = linux && port === net.ports[2];
    return {
      ...line(port, `${mac}${own ? ` ${k("own")}` : ""} · ${k("sent", { n: st.out[port] ?? 0 })}`, SW_C, outNow.includes(port) || (step?.kind === "learn" && d.mac === mac)),
      state: "ok" as const,
    };
  });
  const check: AccessTile[] = [{ top: k(`swHead.${os}`, { sw: net.sw }), sub: "", color: SW_C, state: "ok", hot: false }, ...pad(tableRows)];
  const hostRows: AccessTile[] = [line(k("hostIp"), `${k(`hostIf.${os}`)} · 198.51.100.7`, HOST_C, step?.kind === "wire" || step?.kind === "in")];
  hostRows.push(line(k("nicCount"), k("nicSentGot", { s: st.nic.sent, g: st.nic.got }), HOST_C, step?.kind === "wire" || step?.kind === "in"));
  st.nat.forEach((m) => {
    hostRows.push(line(k("natIn"), m.inside, OK_C, step?.kind === "nat" || step?.kind === "unnat"));
    hostRows.push(line(k("natOut"), m.outside, OK_C, step?.kind === "nat" || step?.kind === "unnat"));
    hostRows.push(line(k("natRemote"), m.remote, SLATE, false));
  });
  const obj: AccessTile[] = [{ top: k(`hostHead.${os}`), sub: "", color: HOST_C, state: "ok", hot: false }, ...pad(hostRows)];
  const tag = (() => {
    if (!step || !f) return null;
    switch (step.kind) {
      case "send":
        return { out: clip(f.what, 22) };
      case "flood":
        return { out: k("wire.flood", { n: d.n }) };
      case "forward":
        return { out: `→ ${d.port}` };
      case "learn":
        return { out: k("wire.learn", { port: d.port }) };
      case "nat":
        return { out: `src → ${d.to}` };
      case "wire":
        return { out: k("wire.out") };
      case "in":
        return { out: k("wire.in") };
      case "unnat":
        return { out: `dst → ${d.to}` };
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
        <div className="space-y-2 [overflow-wrap:anywhere]">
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
        { label: k("row.switch"), value: k(`switchName.${os}`, { sw: net.sw }) },
        { label: k("row.frame"), value: f ? f.what : "…" },
        { label: k("row.nic"), value: k("nicSentGot", { s: st.nic.sent, g: st.nic.got }), tone: st.nic.sent + st.nic.got === 0 ? OK_C : undefined },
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
          <Segmented label={k("osLabel")} value={os} onChange={(v) => setOs(v as VnOs)} options={OSES.map((v) => ({ value: v, label: k(`osName.${v}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("scenLabel")}</div>
          <Segmented label={k("scenLabel")} value={scen} onChange={(v) => setScen(v as VnScen)} options={SCENS.map((v) => ({ value: v, label: k(`scenName.${v}`) }))} />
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
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <p>
            <RichText text={k(`real.${os}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: Linux and Windows, kept apart ---------------------------------------------------------------
  const ROWS = ["nic", "path", "switch", "find", "out", "overlay"] as const;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold">{k("col.job")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.linux")}</th>
              <th className="py-0.5 font-semibold">{k("col.windows")}</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r} className="border-t border-hair text-ink">
                <td className="py-0.5 pr-2">{k(`cmp.${r}.job`)}</td>
                <td className="py-0.5 pr-2">
                  <RichText text={k(`cmp.${r}.linux`)} />
                </td>
                <td className="py-0.5">
                  <RichText text={k(`cmp.${r}.windows`)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">
        <RichText text={k("cardCNote")} />
      </p>
    </SheetCard>
  );

  // ---- Detail A: the frame now, and the switch ports it leaves by ------------------------------------------
  const fields: Array<[string, string, boolean]> = f
    ? [
        [k("field.dstMac"), f.dstMac === BCAST ? `${f.dstMac} ${k("bcast")}` : f.dstMac, f.dstMac === BCAST],
        [k("field.srcMac"), f.srcMac, false],
        [k("field.ip"), `${f.srcIp} → ${f.dstIp}`, step?.kind === "nat" || step?.kind === "unnat"],
        [k("field.what"), f.what, false],
      ]
    : [];
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailTitle").toUpperCase()}</div>
      <div className="space-y-1.5 rounded border border-hair bg-panel/85 p-1.5">
        {f ? (
          <table className="w-full border-collapse text-[11.5px]" aria-label={k("detailFrame")}>
            <tbody>
              {fields.map(([n, v, hot]) => (
                <tr key={n} className="border-t border-hair first:border-t-0">
                  <td className="py-0.5 pr-2 text-ink-soft">{n}</td>
                  <td className="py-0.5 font-mono" style={{ color: hot ? (f.dstMac === BCAST ? BC_C : OK_C) : undefined, fontWeight: hot ? 700 : 400 }}>
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[11.5px] text-ink-soft">{k("detailIdle")}</p>
        )}
        <ol aria-label={k("detailPorts")} className="flex flex-wrap items-center gap-1 text-[11.5px]">
          <li className="text-ink-soft">{k("detailPorts")}:</li>
          {net.ports.map((p) => (
            <li key={p} className="rounded border px-1 font-mono" style={{ borderColor: outNow.includes(p) ? SW_C : "var(--hair)", color: outNow.includes(p) ? SW_C : undefined, fontWeight: outNow.includes(p) ? 700 : 400 }}>
              {p} · {st.out[p]}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(x === "check" || x === "obj" ? `callout.${x}.${os}` : `callout.${x}`);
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
        device="nic"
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
          about: Object.fromEntries(PARTS.map((x) => [x, k(x === "check" || x === "obj" ? `aboutPart.${x}.${os}` : `aboutPart.${x}`)])),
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
        lessonTo="/topic/m14-virtual-networking"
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
