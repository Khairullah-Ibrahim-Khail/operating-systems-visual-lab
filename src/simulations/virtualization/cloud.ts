/**
 * Cloud computing fundamentals, in three scenes.
 *
 *  models  — who manages which layer under on-premises, IaaS, PaaS and SaaS. The split follows the NIST
 *            definitions (SP 800-145): with IaaS you control the OS and what runs on it; with PaaS only your
 *            deployed application (and its settings); with SaaS none of the stack. Your data, and who may sign in
 *            and see it, stay yours in every model (Microsoft Learn, "Shared responsibility in the cloud").
 *
 *  scale   — elasticity. An autoscaler watches CPU use and adds or removes copies of a web server. The rule is
 *            the one Kubernetes documents for its Horizontal Pod Autoscaler:
 *              desired = ceil(current × currentUse / targetUse)
 *            with its documented defaults: no change while the ratio is within 10% of 1, and when scaling down,
 *            the highest recommendation of the last 5 minutes is used (the stabilisation window). The load, the
 *            capacity of one copy, the target, the boot time and the limits are EXAMPLE values the lab states.
 *            Simplifications: the autoscaler checks once a minute (Kubernetes checks every 15 s), and CPU use
 *            is measured on ready copies only and cannot pass 100%.
 *
 *  tenants — multi-tenancy. VMs from three customers (tenants) are placed on shared hosts by a simple
 *            example rule (first host with enough free vCPUs). Real clouds use their own, unpublished placement
 *            rules. When no host has room the request fails (AWS, for example, reports
 *            InsufficientInstanceCapacity).
 */

export type ClScene = "models" | "scale" | "tenants";
export const CL_SCENES: ClScene[] = ["models", "scale", "tenants"];

// ---- Scene 1: service models ---------------------------------------------------------------------------------

export type ClModel = "onprem" | "iaas" | "paas" | "saas";
export const CL_MODELS: ClModel[] = ["onprem", "iaas", "paas", "saas"];
/** Top of the stack first. "hw" is the building, servers, storage and network. */
export type ClLayer = "app" | "runtime" | "os" | "virt" | "hw";
export const CL_LAYERS: ClLayer[] = ["app", "runtime", "os", "virt", "hw"];
export type ClOwner = "you" | "provider";
/** NIST SP 800-145: how far up the stack the provider manages, per model. */
const PROVIDER_UP_TO: Record<ClModel, number> = { onprem: 0, iaas: 2, paas: 4, saas: 5 };
export function ownersOf(model: ClModel): Record<ClLayer, ClOwner> {
  const n = PROVIDER_UP_TO[model];
  const bottomUp = [...CL_LAYERS].reverse();
  return Object.fromEntries(bottomUp.map((l, i) => [l, i < n ? "provider" : "you"])) as Record<ClLayer, ClOwner>;
}

export interface ClModelsState {
  model: number;
  owners: Record<ClLayer, ClOwner>;
}

// ---- Scene 2: elasticity ---------------------------------------------------------------------------------------

/** Example values. One copy serves CAP requests per second at 100% CPU. */
export const SCALE = {
  cap: 100,
  targetPct: 60,
  /** Kubernetes default: --horizontal-pod-autoscaler-tolerance=0.1 */
  tolerance: 0.1,
  min: 2,
  max: 10,
  /** Example: a new copy serves 2 minutes after it is started. */
  bootMin: 2,
  /** Kubernetes default scale-down stabilisation window: 300 s = 5 one-minute checks. */
  windowMin: 5,
  start: 2,
  /** Example load, requests per second, one value per minute. */
  load: [120, 120, 300, 450, 450, 450, 450, 300, 150, 120, 120, 120, 120, 120, 120, 120],
} as const;

export interface ClScaleState {
  minute: number;
  load: number;
  ready: number;
  booting: number;
  /** Ready + booting: the copies you pay for. */
  total: number;
  served: number;
  /** Requests per second the ready copies could not take this minute. */
  over: number;
  /** CPU use of the ready copies, percent, one decimal. */
  usePct: number;
  /** This minute's recommendation, and the one actually used after the window. */
  rec: number;
  final: number;
  /** "hold" inside the tolerance, "up", "down", or "same". */
  action: "hold" | "up" | "down" | "same";
  paid: number;
  peak: number;
}

// ---- Scene 3: multi-tenancy ----------------------------------------------------------------------------------

export type ClTenant = "A" | "B" | "C";
export const HOST_VCPU = 8;
export const HOSTS = 2;
export const TENANT_VMS: Array<{ id: string; tenant: ClTenant; vcpu: number }> = [
  { id: "A1", tenant: "A", vcpu: 4 },
  { id: "B1", tenant: "B", vcpu: 2 },
  { id: "C1", tenant: "C", vcpu: 4 },
  { id: "A2", tenant: "A", vcpu: 2 },
  { id: "B2", tenant: "B", vcpu: 4 },
  { id: "C2", tenant: "C", vcpu: 2 },
];
export interface ClTenantsState {
  hosts: Array<{ vms: Array<{ id: string; tenant: ClTenant; vcpu: number }>; free: number }>;
  failed: string[];
}

// ---- Steps -----------------------------------------------------------------------------------------------------

export interface ClState {
  models?: ClModelsState;
  scale?: ClScaleState;
  tenants?: ClTenantsState;
}
export interface ClStep {
  kind: "start" | "model" | "hand" | "always" | "minute" | "place" | "isolate" | "shared" | "done";
  data: Record<string, string | number>;
  state: ClState;
}
const snap = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function runModels(): ClStep[] {
  const steps: ClStep[] = [];
  const st: ClModelsState = { model: -1, owners: ownersOf("onprem") };
  const push = (kind: ClStep["kind"], data: ClStep["data"] = {}) => steps.push({ kind, data, state: { models: snap(st) } });
  push("start");
  CL_MODELS.forEach((m, i) => {
    st.model = i;
    push("model", { model: m });
    const next = ownersOf(m);
    // Hand each layer over from the bottom up, one step each.
    for (const l of [...CL_LAYERS].reverse()) {
      if (next[l] !== st.owners[l]) {
        st.owners[l] = next[l];
        push("hand", { model: m, layer: l });
      }
    }
  });
  push("always");
  push("done");
  return steps;
}

export function runScale(): ClStep[] {
  const S = SCALE;
  const steps: ClStep[] = [];
  let ready: number = S.start;
  let boot: number[] = []; // minute each booting copy becomes ready
  const hist: number[] = [];
  let paid = 0;
  let peak: number = S.start;
  const st0: ClScaleState = { minute: -1, load: 0, ready, booting: 0, total: ready, served: 0, over: 0, usePct: 0, rec: ready, final: ready, action: "same", paid: 0, peak };
  steps.push({ kind: "start", data: {}, state: { scale: snap(st0) } });
  S.load.forEach((load, t) => {
    const nowReady = boot.filter((m) => m <= t).length;
    ready += nowReady;
    boot = boot.filter((m) => m > t);
    const total = ready + boot.length;
    const served = Math.min(load, ready * S.cap);
    const over = load - served;
    // CPU use of the ready copies, capped at 100%: use = served / (ready × cap).
    const usePct = Math.round((served * 1000) / (ready * S.cap)) / 10;
    // Tolerance: |use/target − 1| ≤ 0.1, in integers: |served·100 − ready·cap·target|·10 ≤ ready·cap·target.
    const goal = ready * S.cap * S.targetPct;
    const inTol = Math.abs(served * 100 - goal) * 10 <= goal;
    // desired = ceil(ready × use / target) = ceil(served·100 / (cap·target)).
    let rec = inTol ? total : Math.ceil((served * 100) / (S.cap * S.targetPct));
    rec = Math.min(S.max, Math.max(S.min, rec));
    hist.push(rec);
    let action: ClScaleState["action"] = inTol ? "hold" : "same";
    let final = total;
    if (rec > total) {
      final = rec;
      for (let i = 0; i < rec - total; i++) boot.push(t + S.bootMin);
      action = "up";
    } else {
      const windowMax = Math.max(...hist.slice(-S.windowMin));
      if (windowMax < total) {
        final = Math.max(S.min, windowMax);
        ready -= total - final; // stop ready copies (none are booting when scaling down here)
        action = "down";
      }
    }
    const nowTotal = ready + boot.length;
    paid += nowTotal;
    peak = Math.max(peak, nowTotal);
    const st: ClScaleState = { minute: t, load, ready, booting: boot.length, total: nowTotal, served, over, usePct, rec, final, action, paid, peak };
    steps.push({ kind: "minute", data: { minute: t, action, added: nowReady }, state: { scale: st } });
  });
  const last = steps[steps.length - 1].state.scale as ClScaleState;
  steps.push({ kind: "done", data: { paid: last.paid, fixed: last.peak * S.load.length }, state: { scale: snap(last) } });
  return steps;
}

export function runTenants(): ClStep[] {
  const steps: ClStep[] = [];
  const st: ClTenantsState = { hosts: Array.from({ length: HOSTS }, () => ({ vms: [], free: HOST_VCPU })), failed: [] };
  const push = (kind: ClStep["kind"], data: ClStep["data"] = {}) => steps.push({ kind, data, state: { tenants: snap(st) } });
  push("start");
  for (const vm of TENANT_VMS) {
    const freeBefore = st.hosts.map((h) => h.free).join(",");
    const h = st.hosts.findIndex((x) => x.free >= vm.vcpu);
    if (h >= 0) {
      st.hosts[h].vms.push({ ...vm });
      st.hosts[h].free -= vm.vcpu;
    } else st.failed.push(vm.id);
    push("place", { vm: vm.id, tenant: vm.tenant, vcpu: vm.vcpu, host: h, freeBefore });
  }
  push("isolate");
  push("shared");
  push("done");
  return steps;
}

export function runCloud(scene: ClScene): ClStep[] {
  return scene === "models" ? runModels() : scene === "scale" ? runScale() : runTenants();
}
