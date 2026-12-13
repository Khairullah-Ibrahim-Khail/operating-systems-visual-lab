import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  CL_LAYERS,
  CL_MODELS,
  CL_SCENES,
  HOST_VCPU,
  ownersOf,
  runCloud,
  SCALE,
  type ClLayer,
  type ClScaleState,
  type ClScene,
  type ClStep,
  type ClTenant,
} from "@/simulations/virtualization/cloud";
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
export const PHASES: Record<ClScene, readonly string[]> = {
  models: ["onprem", "iaas", "paas", "saas"],
  scale: ["steady", "rush", "enough", "down"],
  tenants: ["empty", "placing", "full", "apart"],
};
export function phaseOf(scene: ClScene, s: ClStep | null): number {
  if (!s || s.kind === "start") return 0;
  if (scene === "models") return Math.max(0, s.state.models!.model);
  if (scene === "scale") {
    const m = s.state.scale!;
    if (s.kind === "done" || m.action === "down") return 3;
    if (m.over > 0 || m.booting > 0) return 1;
    return m.minute < 2 ? 0 : 2;
  }
  if (s.kind === "place") return s.data.host === -1 ? 2 : 1;
  return 3;
}
export function flowOf(s: ClStep | null): AccessFlow {
  if (!s) return null;
  if (s.kind === "hand") return "write";
  if (s.kind === "minute") return "decide";
  if (s.kind === "place") return s.data.host === 0 ? "decide" : s.data.host === 1 ? "write" : null;
  return null;
}

const SLATE = "#475569";
const YOU_C = "#2563eb";
const PROV_C = "#d97706";
const OK_C = "#059669";
const BAD_C = "#dc2626";
const TENANT_C: Record<ClTenant, string> = { A: "#7c3aed", B: "#0891b2", C: "#db2777" };
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);

/** Cloud computing fundamentals lab (Module 14): service models, elasticity and multi-tenancy. */
export default function CloudLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`cl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scene, setScene] = useState<ClScene>(() => {
    const s = params.get("scen");
    return CL_SCENES.includes(s as ClScene) ? (s as ClScene) : "models";
  });
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runCloud(scene), [scene]);
  const steps = useMemo<Array<ClStep | null>>(() => [null, ...run], [run]);
  const runKey = `cl:${scene}`;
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
  const st = (step ?? run[0]).state;
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const phIdx = phaseOf(scene, step);
  const phaseNames = PHASES[scene].map((x) => k(`phase.${scene}.${x}`));
  const line = (top: string, sub: string, c: string, hot = false, state: AccessTile["state"] = "line"): AccessTile => ({ top, sub, color: c, state, hot });
  const head = (top: string, c: string): AccessTile => ({ top, sub: "", color: c, state: "ok", hot: false });

  // ---- Scene words and panels: straight from the engine's state ---------------------------------------------
  let titleKey = "intro";
  let bodyKey = "intro";
  let wp: Record<string, string | number> = {};
  let cred: AccessTile[] = [];
  let check: AccessTile[] = [];
  let obj: AccessTile[] = [];
  let tag: { out: string } | null = null;
  let color = YOU_C;
  let rows: Array<{ label: string; value: string; tone?: string }> = [];
  let extra = "";

  if (scene === "models") {
    const m = st.models!;
    const model = CL_MODELS[Math.max(0, m.model)];
    const mine = CL_LAYERS.filter((l) => m.owners[l] === "you");
    const theirs = CL_LAYERS.filter((l) => m.owners[l] === "provider");
    const hot = (l: ClLayer) => step?.kind === "hand" && d.layer === l;
    cred = [head(k("youHead"), YOU_C), ...pad(mine.map((l) => line(k(`layer.${l}`), "", YOU_C, hot(l), "ok")))];
    obj = [head(k("provHead"), PROV_C), ...pad(theirs.map((l) => line(k(`layer.${l}`), "", PROV_C, hot(l), "ok")))];
    check = [
      head(m.model < 0 ? k("modelHead") : k(`model.${model}`), m.model < 0 ? SLATE : PROV_C),
      ...pad([
        line(k("youGet"), m.model < 0 ? "…" : k(`get.${model}`), SLATE),
        line(k("examples"), m.model < 0 ? "…" : k(`ex.${model}`), SLATE),
        line(k("alwaysData"), k("you"), YOU_C, step?.kind === "always", "ok"),
        line(k("alwaysUsers"), k("you"), YOU_C, step?.kind === "always", "ok"),
      ]),
    ];
    if (step) {
      if (step.kind === "model") [titleKey, bodyKey] = [`models.model.${d.model}`, `models.modelStep.${d.model}`];
      else if (step.kind === "hand") [titleKey, bodyKey] = ["models.hand", `models.handStep.${d.layer}`];
      else [titleKey, bodyKey] = [`models.${step.kind}`, `models.${step.kind}Step`];
      wp = { layer: d.layer ? k(`layer.${d.layer}`) : "", model: d.model ? k(`model.${d.model}`) : "" };
    }
    tag = step?.kind === "hand" ? { out: `${k(`layer.${d.layer}`)} → ${k("provider")}` } : null;
    color = step?.kind === "hand" ? PROV_C : YOU_C;
    rows = [
      { label: k("row.model"), value: m.model < 0 ? "—" : k(`model.${model}`) },
      { label: k("row.you"), value: String(mine.length), tone: YOU_C },
      { label: k("row.provider"), value: String(theirs.length), tone: PROV_C },
    ];
  } else if (scene === "scale") {
    const s = st.scale!;
    const started = s.minute >= 0;
    obj = [
      head(k("reqHead"), SLATE),
      ...pad([
        line(k("load"), started ? k("rps", { n: s.load }) : "…", SLATE, step?.kind === "minute"),
        line(k("served"), started ? k("rps", { n: s.served }) : "…", OK_C, false, started ? "ok" : "line"),
        line(k("over"), started ? k("rps", { n: s.over }) : "…", s.over > 0 ? BAD_C : SLATE, s.over > 0, s.over > 0 ? "ok" : "line"),
      ]),
    ];
    check = [
      head(k("hpaHead"), PROV_C),
      ...pad([
        line(k("use"), started ? `${s.usePct}%` : "…", s.usePct >= 100 ? BAD_C : SLATE, step?.kind === "minute"),
        line(k("target"), `${SCALE.targetPct}%`, SLATE),
        line(k("rec"), started ? String(s.rec) : "…", PROV_C),
        line(k("action"), started ? k(`act.${s.action}`) : "…", s.action === "up" ? PROV_C : s.action === "down" ? OK_C : SLATE, s.action === "up" || s.action === "down"),
      ]),
    ];
    cred = [
      head(k("copiesHead"), YOU_C),
      ...pad([
        line(k("ready"), String(s.ready), OK_C, step?.kind === "minute" && Number(d.added) > 0, "ok"),
        line(k("booting"), String(s.booting), s.booting > 0 ? PROV_C : SLATE, s.booting > 0),
        line(k("limits"), `${SCALE.min} – ${SCALE.max}`, SLATE),
        line(k("paid"), k("copyMin", { n: s.paid }), YOU_C),
      ]),
    ];
    if (step) {
      if (step.kind === "minute") {
        const addedReady = Number(d.added) > 0;
        const kind = s.action === "hold" ? (s.minute < 2 ? "steady" : "hold") : s.action === "same" ? (s.booting > 0 ? "wait" : "window") : s.action;
        titleKey = `scale.${kind}`;
        bodyKey = `scale.${kind}`;
        wp = {
          m: s.minute,
          load: s.load,
          ready: s.ready,
          served: s.served,
          over: s.over,
          use: s.usePct,
          rec: s.rec,
          total: s.total,
          booting: s.booting,
          added: Number(d.added),
          prev: s.total,
          target: SCALE.targetPct,
          boot: SCALE.bootMin,
          cap: SCALE.cap,
        };
        if (addedReady) extra = k("step.scale.readyNote", wp);
      } else [titleKey, bodyKey] = [`scale.${step.kind}`, `scale.${step.kind}Step`];
      if (step.kind === "done") wp = { paid: d.paid, fixed: d.fixed, peak: s.peak, mins: SCALE.load.length };
      if (step.kind === "start") wp = { start: SCALE.start, cap: SCALE.cap, target: SCALE.targetPct };
    }
    tag = step?.kind === "minute" ? { out: k("rps", { n: s.load }) } : null;
    color = s.over > 0 ? BAD_C : s.action === "down" ? OK_C : YOU_C;
    rows = [
      { label: k("row.minute"), value: started ? String(s.minute) : "—" },
      { label: k("row.copies"), value: `${s.ready} + ${s.booting}`, tone: YOU_C },
      { label: k("row.over"), value: started ? k("rps", { n: s.over }) : "—", tone: s.over > 0 ? BAD_C : undefined },
    ];
  } else {
    const tn = st.tenants!;
    const vmRow = (v: { id: string; tenant: ClTenant; vcpu: number }) => line(v.id, k("vcpu", { n: v.vcpu }), TENANT_C[v.tenant], step?.kind === "place" && d.vm === v.id, "ok");
    cred = [head(k("host1", { n: HOST_VCPU, free: tn.hosts[0].free }), SLATE), ...pad(tn.hosts[0].vms.map(vmRow))];
    obj = [head(k("host2", { n: HOST_VCPU, free: tn.hosts[1].free }), SLATE), ...pad(tn.hosts[1].vms.map(vmRow))];
    if (step?.kind === "place") {
      const free = String(d.freeBefore).split(",").map(Number);
      const need = Number(d.vcpu);
      check = [
        head(k("placeHead"), SLATE),
        ...pad([
          line(k("asks", { vm: d.vm, n: need }), k("tenant", { t: d.tenant }), TENANT_C[d.tenant as ClTenant], true),
          ...free.map((f, i) => {
            const chosen = Number(d.host);
            const skipped = chosen >= 0 && i > chosen;
            return line(k("hostFree", { h: i + 1, f }), skipped ? k("notChecked") : f >= need ? k("yes") : k("no"), skipped ? SLATE : f >= need ? OK_C : BAD_C, chosen === i);
          }),
          line(k("result"), Number(d.host) < 0 ? k("noRoom") : k("onHost", { h: Number(d.host) + 1 }), Number(d.host) < 0 ? BAD_C : OK_C, false, "ok"),
        ]),
      ];
      titleKey = Number(d.host) < 0 ? "tenants.fail" : "tenants.place";
      bodyKey = Number(d.host) < 0 ? "tenants.failStep" : `tenants.placeStep.${d.vm}`;
      wp = { vm: d.vm, t: d.tenant, n: need, h: Number(d.host) + 1 };
    } else {
      const which = step?.kind === "shared" ? "shared" : "apart";
      check = [
        head(k(`${which}Head`), which === "shared" ? BAD_C : OK_C),
        ...pad((["cpu", "ram", "net", "disk"] as const).map((r) => line(k(`${which}.${r}`), "", which === "shared" ? BAD_C : OK_C, step?.kind === which, step ? "ok" : "line"))),
      ];
      if (step) [titleKey, bodyKey] = [`tenants.${step.kind}`, `tenants.${step.kind}Step`];
    }
    tag = step?.kind === "place" && Number(d.host) >= 0 ? { out: `${d.vm} → ${k("hostN", { h: Number(d.host) + 1 })}` } : null;
    color = step?.kind === "place" ? TENANT_C[d.tenant as ClTenant] : OK_C;
    const placed = tn.hosts.reduce((a, h) => a + h.vms.length, 0);
    rows = [
      { label: k("row.placed"), value: String(placed) },
      { label: k("row.free"), value: tn.hosts.map((h) => h.free).join(" · ") },
      { label: k("row.failed"), value: tn.failed.length ? tn.failed.join(", ") : "—", tone: tn.failed.length ? BAD_C : undefined },
    ];
  }
  const text = { title: k(`title.${titleKey}`, wp), body: [k(`step.${bodyKey}`, wp), extra].filter(Boolean) };

  // ---- Card A -----------------------------------------------------------------------------------------------
  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k(`titleA.${scene}`)} <span style={{ color: "var(--ph2)" }}>{k(`titleB.${scene}`)}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k(`story.${scene}`)}</p>
    </div>
  );
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES[scene].map((x) => k(`tag.${scene}.${x}`))}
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
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(scene, s) === i);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES[scene].map(() => false)}
      rows={rows}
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
          <div className="text-[13px] text-ink">{k("sceneLabel")}</div>
          <Segmented label={k("sceneLabel")} value={scene} onChange={(v) => setScene(v as ClScene)} options={CL_SCENES.map((v) => ({ value: v, label: k(`sceneName.${v}`) }))} />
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
            <RichText text={k(`real.${scene}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: one view per scene ----------------------------------------------------------------------------
  const curModel = scene === "models" ? st.models!.model : -1;
  const modelsTable = (
    <table className="w-full border-collapse text-[11.5px]" aria-label={k("whoTable")}>
      <thead>
        <tr className="text-left text-ink-soft">
          <th className="py-0.5 pr-2 font-semibold">{k("col.layer")}</th>
          {CL_MODELS.map((m, i) => (
            <th key={m} className="py-0.5 pr-2 font-semibold" style={{ color: i === curModel ? "var(--ink)" : undefined, textDecoration: i === curModel ? "underline" : undefined }}>
              {k(`model.${m}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {CL_LAYERS.map((l) => (
          <tr key={l} className="border-t border-hair">
            <td className="py-0.5 pr-2 text-ink">{k(`layer.${l}`)}</td>
            {CL_MODELS.map((m, i) => {
              const o = ownersOf(m)[l];
              return (
                <td key={m} className="py-0.5 pr-2 font-semibold" style={{ color: o === "you" ? YOU_C : PROV_C, opacity: curModel < 0 || i === curModel ? 1 : 0.55 }}>
                  {k(o)}
                </td>
              );
            })}
          </tr>
        ))}
        <tr className="border-t border-hair">
          <td className="py-0.5 pr-2 text-ink">{k("alwaysRow")}</td>
          {CL_MODELS.map((m, i) => (
            <td key={m} className="py-0.5 pr-2 font-semibold" style={{ color: YOU_C, opacity: curModel < 0 || i === curModel ? 1 : 0.55 }}>
              {k("you")}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
  const mins = run.filter((s) => s.kind === "minute").map((s) => s.state.scale as ClScaleState);
  const curMin = scene === "scale" ? st.scale!.minute : -1;
  const W = 420;
  const H = 120;
  const maxV = Math.max(...SCALE.load, ...mins.map((m) => m.ready * SCALE.cap));
  const bw = W / SCALE.load.length;
  const y = (v: number) => H - (v / maxV) * (H - 8);
  const scaleChart = (
    <div className="space-y-1.5">
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="w-full max-w-[400px]" role="img" aria-label={k("chartLabel")}>
        {mins.map((m, i) => (
          <rect key={i} x={i * bw + 2} y={y(m.ready * SCALE.cap)} width={bw - 4} height={H - y(m.ready * SCALE.cap)} fill={YOU_C} opacity={i <= curMin ? 0.35 : 0.1} />
        ))}
        <polyline fill="none" stroke={BAD_C} strokeWidth={2} points={SCALE.load.map((v, i) => `${i * bw + bw / 2},${y(v)}`).join(" ")} opacity={0.9} />
        {curMin >= 0 && <line x1={curMin * bw + bw / 2} x2={curMin * bw + bw / 2} y1={0} y2={H} stroke="var(--ink)" strokeDasharray="3 3" />}
        {SCALE.load.map((_, i) => (
          <text key={i} x={i * bw + bw / 2} y={H + 12} fontSize={9} textAnchor="middle" fill="var(--ink-soft)">
            {i}
          </text>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
        <span>
          <span className="mr-1 inline-block h-2 w-3 align-middle" style={{ background: YOU_C, opacity: 0.45 }} />
          {k("legendCap", { cap: SCALE.cap })}
        </span>
        <span>
          <span className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: BAD_C }} />
          {k("legendLoad")}
        </span>
        <span>{k("legendX")}</span>
      </div>
      <p className="text-[11px] text-ink-soft">{k("scaleNote", { boot: SCALE.bootMin, min: SCALE.min, max: SCALE.max })}</p>
    </div>
  );
  const scaleNumbers = mins.length > 0 && (
    <table className="w-full border-collapse self-start text-[11.5px]" aria-label={k("payTable")}>
      <tbody>
        <tr className="border-t border-hair">
          <td className="py-0.5 pr-2">{k("payElastic")}</td>
          <td className="py-0.5 text-right font-semibold tabular-nums">{k("copyMin", { n: mins.at(-1)!.paid })}</td>
        </tr>
        <tr className="border-t border-hair">
          <td className="py-0.5 pr-2">{k("payFixed", { peak: mins.at(-1)!.peak })}</td>
          <td className="py-0.5 text-right font-semibold tabular-nums">{k("copyMin", { n: mins.at(-1)!.peak * SCALE.load.length })}</td>
        </tr>
        <tr className="border-t border-hair">
          <td className="py-0.5 pr-2">{k("payLag")}</td>
          <td className="py-0.5 text-right font-semibold tabular-nums">{mins.filter((m) => m.over > 0).length}</td>
        </tr>
      </tbody>
    </table>
  );
  const tenantsTable = (
    <table className="w-full border-collapse text-[11.5px]" aria-label={k("isoTable")}>
      <thead>
        <tr className="text-left text-ink-soft">
          <th className="py-0.5 pr-2 font-semibold">{k("col.part")}</th>
          <th className="py-0.5 pr-2 font-semibold">{k("col.apart")}</th>
          <th className="py-0.5 font-semibold">{k("col.shared")}</th>
        </tr>
      </thead>
      <tbody>
        {(["cpu", "ram", "net", "disk", "hv"] as const).map((r) => (
          <tr key={r} className="border-t border-hair text-ink">
            <td className="py-0.5 pr-2">{k(`iso.${r}.part`)}</td>
            <td className="py-0.5 pr-2">
              <RichText text={k(`iso.${r}.apart`)} />
            </td>
            <td className="py-0.5">
              <RichText text={k(`iso.${r}.shared`)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const cardC = (
    <SheetCard letter="C" title={k(`cardC.${scene}`).toUpperCase()}>
      {scene === "models" ? (
        <div className="space-y-1.5">
          {modelsTable}
          <p className="text-[11px] text-ink-soft">{k("modelsNote")}</p>
        </div>
      ) : scene === "scale" ? (
        <div className="grid gap-3 md:grid-cols-[400px_1fr]">
          {scaleChart}
          {scaleNumbers}
        </div>
      ) : (
        <div className="space-y-1.5">
          {tenantsTable}
          <p className="text-[11px] text-ink-soft">{k("tenantsNote")}</p>
        </div>
      )}
    </SheetCard>
  );

  // ---- Detail A: the hidden part of each scene ---------------------------------------------------------------
  let detailBody: ReactNode = null;
  if (scene === "models") {
    const o = st.models!.owners;
    detailBody = (
      <div className="space-y-0.5" role="list" aria-label={k("stackLabel")}>
        {CL_LAYERS.map((l) => {
          const hotL = step?.kind === "hand" && d.layer === l;
          return (
            <div key={l} role="listitem" className="flex items-center justify-between rounded px-2 py-0.5 text-[11.5px] text-white" style={{ background: o[l] === "you" ? YOU_C : PROV_C, outline: hotL ? "2px solid var(--ink)" : undefined }}>
              <span>{k(`layer.${l}`)}</span>
              <span className="font-semibold">{k(o[l])}</span>
            </div>
          );
        })}
        <div role="listitem" className="flex items-center justify-between rounded border border-dashed px-2 py-0.5 text-[11.5px]" style={{ borderColor: YOU_C, color: YOU_C }}>
          <span>{k("alwaysRow")}</span>
          <span className="font-semibold">{k("you")}</span>
        </div>
      </div>
    );
  } else if (scene === "scale") {
    const s = st.scale!;
    const hist = mins.filter((m) => m.minute <= s.minute).slice(-SCALE.windowMin);
    detailBody =
      s.minute < 0 ? (
        <p className="text-[11.5px] text-ink-soft">{k("formulaIdle")}</p>
      ) : (
        <div className="space-y-1 text-[11.5px]">
          <div className="font-mono">
            {k("formula")} = ⌈ {s.ready} × {s.usePct} ÷ {SCALE.targetPct} ⌉ = <b>{Math.max(SCALE.min, Math.min(SCALE.max, Math.ceil((s.served * 100) / (SCALE.cap * SCALE.targetPct))))}</b>
          </div>
          <div>{k("tolLine", { r: (s.usePct / SCALE.targetPct).toFixed(2), inside: s.action === "hold" ? k("inside") : k("outside") })}</div>
          <div className="flex items-center gap-1">
            <span>{k("windowLine")}</span>
            {hist.map((m) => (
              <span key={m.minute} className="rounded border border-hair px-1 tabular-nums" style={{ fontWeight: m.rec === Math.max(...hist.map((x) => x.rec)) ? 700 : 400 }}>
                {m.rec}
              </span>
            ))}
          </div>
        </div>
      );
  } else {
    const tn = st.tenants!;
    detailBody = (
      <div className="space-y-1">
        {tn.hosts.map((h, i) => {
          const cells: Array<ClTenant | null> = [];
          h.vms.forEach((v) => {
            for (let c = 0; c < v.vcpu; c++) cells.push(v.tenant);
          });
          while (cells.length < HOST_VCPU) cells.push(null);
          return (
            <div key={i} className="flex items-center gap-1.5 text-[11.5px]" aria-label={k("hostN", { h: i + 1 })}>
              <span className="w-[52px] shrink-0">{k("hostN", { h: i + 1 })}</span>
              {cells.map((c, j) => (
                <span key={j} className="grid h-4 w-5 place-items-center rounded-sm text-[9px] text-white" style={{ background: c ? TENANT_C[c] : "transparent", border: c ? "none" : "1px dashed var(--hair)" }}>
                  {c ?? ""}
                </span>
              ))}
            </div>
          );
        })}
        <div className="text-[11px] text-ink-soft">{k("cellNote")}</div>
      </div>
    );
  }
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(`detailTitle.${scene}`).toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">{detailBody}</div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${scene}.${x}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <AccessPc3D
        stepKey={`${runKey}:${idx}`}
        device="nic"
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
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${scene}.${x}`)])),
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
        lessonTo="/topic/m14-cloud-fundamentals"
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k(`figText.${scene}`)}
        views={{
          label: k("view.label"),
          value: view,
          options: (["3d", "2d"] as const).map((v) => ({ id: v, label: k(`view.${v}`) })),
          onChange: (v) => setView(v as "3d" | "2d"),
        }}
        showLabel={k("show")}
        toggles={layerIds.map((l) => ({ id: l, label: k(`layerT.${l}`), on: layers[l] }))}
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
