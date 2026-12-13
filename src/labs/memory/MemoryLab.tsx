import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  BELADY_REFS,
  SILBERSCHATZ_REFS,
  replace,
  type ReplAlgo,
} from "@/simulations/memory/replacement";
import {
  processLayout,
  runVm,
  type VmOs,
  type VmStep,
} from "@/simulations/memory/vm";
import { VmMaps, VmState, VmView } from "./VmView";
import { ReclaimView, type RcOs } from "./ReclaimView";
import { MultiprogView, ProcTable, ThrashingChart } from "./MultiprogView";
import { KernelAllocView, OpList } from "./KernelAllocView";
import { ShareView } from "./ShareView";
import { HashedView, InvertedView, MultilevelView } from "./PageTableViews";
import {
  BindingView,
  ProtectionView,
  SegmentationView,
  SwappingView,
} from "./BindingViews";
import { HierarchyView, VmBasicsView } from "./FundamentalsViews";
import {
  HIERARCHY,
  hierarchySteps,
  twoProcesses,
} from "@/simulations/memory/fundamentals";
import {
  bindingStages,
  protection,
  segmentation,
  swapping,
  LIMIT,
  type BindOs,
} from "@/simulations/memory/binding";
import {
  hashedTable,
  invertedTable,
  multilevel,
} from "@/simulations/memory/pagetables";
import {
  LocalityView,
  PffView,
  ReadaheadView,
  WorkingSetView,
} from "./VmConceptViews";
import {
  conceptTrace,
  runPff,
  runReadahead,
  TRACE_LEN,
  TRACE_PAGES,
  workingSets,
  type ReadaheadMode,
} from "@/simulations/memory/vmconcepts";
import { makeTrace } from "@/simulations/memory/multiprog";
import { runSharing, type ShareOs } from "@/simulations/memory/sharing";
import {
  ALLOC_WORKLOAD,
  runAllocators,
  type AllocOs,
} from "@/simulations/memory/allocators";
import {
  MP_DEFAULT,
  runMultiprog,
  thrashingCurve,
  type MpPolicy,
} from "@/simulations/memory/multiprog";
import {
  parseRefs,
  RECLAIM_REFS,
  runReclaim,
} from "@/simulations/memory/reclaim";
import {
  allocate,
  silberschatzHoles,
  type AllocOp,
  type Block,
  type FitAlgo,
  type Partitioning,
} from "@/simulations/memory/allocation";
import { colorMap } from "@/visualizations/processes/processColors";
import { AllocView } from "./AllocView";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import {
  ExplorerHeader,
  type PanelKey,
} from "../cpu-scheduling/explorer/ExplorerHeader";
import { PlaybackBar } from "../cpu-scheduling/explorer/PlaybackBar";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { FloatingPlayback } from "../cpu-scheduling/explorer/FloatingPlayback";

const ALGOS: ReplAlgo[] = ["fifo", "opt", "lru", "clock", "lfu", "mfu"];
const PRESETS = [
  { id: "silberschatz", refs: SILBERSCHATZ_REFS },
  { id: "belady", refs: BELADY_REFS },
];

const FITS: FitAlgo[] = ["first", "best", "worst", "next"];
const ALLOC_SETS: Array<{
  id: string;
  initial: () => Block[];
  ops: AllocOp[];
}> = [
  {
    id: "silberschatz",
    initial: silberschatzHoles,
    ops: [
      { op: "alloc", p: "P1", size: 212 },
      { op: "alloc", p: "P2", size: 417 },
      { op: "alloc", p: "P3", size: 112 },
      { op: "alloc", p: "P4", size: 426 },
    ],
  },
  {
    id: "fragmentation",
    initial: () => [
      { start: 0, size: 100, owner: "OS" },
      { start: 100, size: 900, owner: null },
    ],
    ops: [
      { op: "alloc", p: "A", size: 200 },
      { op: "alloc", p: "B", size: 150 },
      { op: "alloc", p: "C", size: 250 },
      { op: "alloc", p: "D", size: 150 },
      { op: "alloc", p: "F", size: 150 },
      { op: "free", p: "B" },
      { op: "free", p: "D" },
      { op: "alloc", p: "E", size: 250 },
      { op: "compact" },
      { op: "alloc", p: "E", size: 250 },
    ],
  },
];

const MODES = [
  "replace",
  "translate",
  "allocate",
  "ws",
  "kalloc",
  "share",
  "ptables",
  "binding",
  "basics",
] as const;
const PT_SUBS = ["multilevel", "hashed", "inverted"] as const;
const BD_SUBS = ["binding", "protection", "segmentation", "swapping"] as const;
const FD_SUBS = ["hierarchy", "vmbasics"] as const;
type FdSub = (typeof FD_SUBS)[number];
type BdSub = (typeof BD_SUBS)[number];
type PtSub = (typeof PT_SUBS)[number];
type Mode = (typeof MODES)[number];
const MP_POLICIES: MpPolicy[] = [
  "global",
  "equal",
  "proportional",
  "ws",
  "pff",
];
const VC_SUBS = ["thrashing", "locality", "wset", "pff", "prepage"] as const;
type VcSub = (typeof VC_SUBS)[number];
const PFF_LOW = 0.1;
const PFF_HIGH = 0.3;

/** Memory lab: page replacement on a reference string, and paged address translation with a TLB. */
export default function MemoryLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(
    (MODES.find((m) => m === params.get("mode")) as Mode) ?? "replace",
  );
  const [mpPolicy, setMpPolicy] = useState<MpPolicy>(
    (MP_POLICIES.find((x) => x === params.get("policy")) as MpPolicy) ??
      "global",
  );
  const [mpN, setMpN] = useState(Number(params.get("n")) || MP_DEFAULT.n);
  const [mpFrames, setMpFrames] = useState(MP_DEFAULT.frames);
  const [mpDelta, setMpDelta] = useState(MP_DEFAULT.delta);
  const [mpPrepage, setMpPrepage] = useState(false);
  const [vcSub, setVcSub] = useState<VcSub>(
    (VC_SUBS.find((x) => x === params.get("sub")) as VcSub) ?? "thrashing",
  );
  const [vcDelta, setVcDelta] = useState(6);
  const [raMode, setRaMode] = useState<ReadaheadMode>("linux");
  const [ptSub, setPtSub] = useState<PtSub>(
    (PT_SUBS.find((x) => x === params.get("sub")) as PtSub) ?? "multilevel",
  );
  const [bdSub, setBdSub] = useState<BdSub>(
    (BD_SUBS.find((x) => x === params.get("sub")) as BdSub) ?? "binding",
  );
  const [fdSub, setFdSub] = useState<FdSub>(
    (FD_SUBS.find((x) => x === params.get("sub")) as FdSub) ?? "hierarchy",
  );
  const [bdOs, setBdOs] = useState<BindOs>(
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [ptOs, setPtOs] = useState<VmOs>(
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [shOs, setShOs] = useState<ShareOs>(
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [kaOs, setKaOs] = useState<AllocOs>(
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [fit, setFit] = useState<FitAlgo>(
    (FITS.find((f) => f === params.get("fit")) as FitAlgo) ?? "first",
  );
  const [partitioning, setPartitioning] = useState<Partitioning>(
    params.get("part") === "fixed" ? "fixed" : "variable",
  );
  const [allocSet, setAllocSet] = useState(
    params.get("set") === "fragmentation" ? "fragmentation" : "silberschatz",
  );
  const [algo, setAlgo] = useState<ReplAlgo>(
    (ALGOS.find((a) => a === params.get("algo")) as ReplAlgo) ?? "fifo",
  );
  const [frames, setFrames] = useState(
    Number(params.get("frames")) ||
      (params.get("rc") === "linux" || params.get("rc") === "windows" ? 4 : 3),
  );
  const [refsText, setRefsText] = useState(
    (params.get("preset") === "belady" ? BELADY_REFS : SILBERSCHATZ_REFS).join(
      " ",
    ),
  );
  const [rcOs, setRcOs] = useState<RcOs>(
    params.get("rc") === "linux"
      ? "linux"
      : params.get("rc") === "windows"
        ? "windows"
        : "theory",
  );
  const [rcRefsText, setRcRefsText] = useState(RECLAIM_REFS);
  const [vmOs, setVmOs] = useState<VmOs>(
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: false,
  });
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`mem.${key}` as MessageKey, p);

  const refs = useMemo(
    () =>
      refsText
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 0 && n < 100)
        .slice(0, 30),
    [refsText],
  );
  const repl = useMemo(
    () => (refs.length ? replace(refs, frames, algo) : []),
    [refs, frames, algo],
  );
  const rcRefs = useMemo(() => parseRefs(rcRefsText), [rcRefsText]);
  const osSteps = useMemo(
    () =>
      rcOs === "theory" || !rcRefs.length
        ? []
        : runReclaim(rcOs, rcRefs, frames),
    [rcOs, rcRefs, frames],
  );
  const mpCfg = useMemo(
    () => ({
      ...MP_DEFAULT,
      policy: mpPolicy,
      n: mpN,
      frames: mpFrames,
      delta: mpDelta,
      prepage: mpPrepage,
    }),
    [mpPolicy, mpN, mpFrames, mpDelta, mpPrepage],
  );
  const mpSteps = useMemo(
    () => (mode === "ws" ? runMultiprog(mpCfg) : []),
    [mode, mpCfg],
  );
  const mpCurve = useMemo(
    () => (mode === "ws" ? thrashingCurve(mpCfg) : []),
    [mode, mpCfg],
  );
  const mpRef = useMemo(
    () =>
      mode === "ws" && mpPolicy !== "global"
        ? thrashingCurve({ ...mpCfg, policy: "global" })
        : null,
    [mode, mpCfg, mpPolicy],
  );
  const kaSteps = useMemo(
    () => (mode === "kalloc" ? runAllocators(kaOs) : []),
    [mode, kaOs],
  );
  const shSteps = useMemo(
    () => (mode === "share" ? runSharing(shOs) : []),
    [mode, shOs],
  );
  const fdHier = useMemo(() => hierarchySteps(), []);
  const fdVm = useMemo(() => twoProcesses(), []);
  const bdStages = useMemo(() => bindingStages(bdOs), [bdOs]);
  const bdProt = useMemo(() => protection(), []);
  const bdSeg = useMemo(() => segmentation(bdOs), [bdOs]);
  const bdSwap = useMemo(() => swapping(), []);
  const ptLayout = useMemo(() => processLayout(ptOs), [ptOs]);
  const ptMl = useMemo(() => multilevel(ptLayout.vmas), [ptLayout]);
  const ptPages = useMemo(
    () =>
      ptLayout.vmas.flatMap((v) =>
        Array.from({ length: v.pages }, (_, i) => v.start + i * 4096),
      ),
    [ptLayout],
  );
  const ptHash = useMemo(() => {
    const vpns = ptPages.map((va) => Math.floor(va / 4096));
    return hashedTable(vpns, [vpns[2], vpns[0] + 7]);
  }, [ptPages]);
  const ptInv = useMemo(
    () =>
      invertedTable(
        [
          [1, 5],
          [2, 5],
          [1, 6],
          [2, 9],
          [1, 12],
          [2, 1],
          [1, 7],
          [2, 3],
        ],
        [
          [2, 9],
          [1, 7],
          [2, 5],
          [1, 4],
        ],
      ),
    [],
  );
  const vcTrace = useMemo(() => conceptTrace(), []);
  const vcLocs = useMemo(
    () => makeTrace(1, TRACE_PAGES, TRACE_LEN).map((r) => r.loc),
    [],
  );
  const vcWs = useMemo(() => workingSets(vcTrace, vcDelta), [vcTrace, vcDelta]);
  const pffSteps = useMemo(() => runPff(vcTrace, PFF_LOW, PFF_HIGH), [vcTrace]);
  const raSteps = useMemo(
    () => (mode === "ws" && vcSub === "prepage" ? runReadahead(raMode) : []),
    [mode, vcSub, raMode],
  );
  const raCompare = useMemo(
    () =>
      Object.fromEntries(
        (["demand", "linux", "windows"] as const).map((m) => [
          m,
          runReadahead(m).at(-1)!.stats,
        ]),
      ),
    [],
  );
  const layout = useMemo(() => processLayout(vmOs), [vmOs]);
  const trans = useMemo(
    () =>
      runVm({
        os: vmOs,
        vmas: layout.vmas,
        frames: layout.frames,
        tlbSize: 4,
        accesses: layout.accesses,
      }),
    [vmOs, layout],
  );
  const aset = ALLOC_SETS.find((a) => a.id === allocSet)!;
  const aInitial = useMemo(() => aset.initial(), [aset]);
  const alloc = useMemo(
    () => allocate(aInitial, aset.ops, fit, partitioning),
    [aInitial, aset, fit, partitioning],
  );
  const aColors = useMemo(
    () =>
      colorMap([
        ...new Set(
          aset.ops
            .filter((o) => o.op !== "compact")
            .map((o) => (o as { p: string }).p),
        ),
      ]),
    [aset],
  );
  const total =
    1 +
    (mode === "replace"
      ? rcOs === "theory"
        ? repl.length
        : osSteps.length
      : mode === "translate"
        ? trans.length
        : mode === "ws"
          ? vcSub === "thrashing"
            ? mpSteps.length
            : vcSub === "prepage"
              ? raSteps.length
              : TRACE_LEN
          : mode === "kalloc"
            ? kaSteps.length
            : mode === "share"
              ? shSteps.length
              : mode === "ptables"
                ? ptSub === "multilevel"
                  ? ptPages.length
                  : ptSub === "hashed"
                    ? ptHash.length
                    : ptInv.length
                : mode === "binding"
                  ? bdSub === "binding"
                    ? bdStages.length
                    : bdSub === "protection"
                      ? bdProt.length
                      : bdSub === "segmentation"
                        ? bdSeg.length
                        : bdSwap.length
                  : mode === "basics"
                    ? fdSub === "hierarchy"
                      ? fdHier.length
                      : fdVm.length
                    : alloc.length);
  const player = useStepPlayer(
    total,
    mode === "replace" ? 1200 : mode === "ws" ? 450 : 1400,
    `${mode}|${algo}|${frames}|${refs.join(",")}|${vmOs}|${fit}|${partitioning}|${allocSet}|${rcOs}|${rcRefsText}|${JSON.stringify(mpCfg)}|${kaOs}|${shOs}|${vcSub}|${vcDelta}|${raMode}|${ptSub}|${ptOs}|${bdSub}|${bdOs}|${fdSub}`,
  );
  usePlaybackKeys(player);
  const startStep = Number(params.get("step"));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const idx = player.index - 1;
  const vmLabels = useMemo(
    () => ({
      cpu: k("vm.hw.cpu"),
      ram: k("vm.hw.ram"),
      ssd: k("vm.hw.ssd"),
      swap: k(`vm.${vmOs}.swapName`),
      files: k("vm.hw.files"),
      physical: k("vm.hw.physical"),
      memBus: k("vm.hw.memBus"),
      pcie: k("vm.hw.pcie"),
      die: k("vm.hw.die"),
      block: Object.fromEntries(
        ["regs", "mmu", "l1i", "l1d", "l2", "l3", "imc"].map((b) => [
          b,
          k(`vm.hw.block.${b}`),
        ]),
      ) as Record<"regs" | "mmu" | "l1i" | "l1d" | "l2" | "l3" | "imc", string>,
      free: k("vm.frame.free"),
      kernel: k("vm.frame.kernel"),
      cache: k(`vm.${vmOs}.cacheName`),
      table: { 4: "PML4", 3: "PDPT", 2: "PD", 1: "PT" } as Record<
        number,
        string
      >,
      region: Object.fromEntries(
        ["code", "heap", "stack", "libc", "ntdll"].map((r) => [
          r,
          k(`vm.region.${r}`),
        ]),
      ),
      hint: k("vm.hint"),
      zoomIn: t("explorer.machine.zoomIn"),
      zoomOut: t("explorer.machine.zoomOut"),
      resetView: t("explorer.machine.resetView"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, vmOs],
  );
  const diaLabels = useMemo(
    () => ({
      free: vmLabels.free,
      kernel: vmLabels.kernel,
      table: vmLabels.table,
      region: vmLabels.region,
      cache: k(`vm.${vmOs}.dia.cacheShort`),
      cpu: k("vm.dia.cpu"),
      mmu: k("vm.dia.mmu"),
      tlbHit: k("vm.dia.tlbHit"),
      tlbMiss: k("vm.dia.tlbMiss"),
      tlbCount: k("vm.dia.tlbCount", { n: "{n}" }),
      notCreated: k("vm.dia.notCreated"),
      notPresent: k("vm.dia.notPresent"),
      handler: k(`vm.${vmOs}.dia.handler`),
      kernelSub: k(`vm.${vmOs}.dia.kernelSub`),
      ram: k("vm.dia.ram"),
      ssd: k("vm.dia.ssd"),
      ssdSub: k(`vm.${vmOs}.dia.ssdSub`),
      swapUse: k(`vm.${vmOs}.dia.swapUse`, { n: "{n}" }),
      op: Object.fromEntries(
        ["fetch", "read", "write"].map((o) => [o, k(`vm.dia.op.${o}`)]),
      ),
      packet: Object.fromEntries(
        ["pte", "fault", "newTable", "zeros", "map", "page", "drop", "doorbell"].map(
          (o) => [o, k(`vm.dia.packet.${o}`)],
        ),
      ) as {
        pte: string;
        fault: string;
        newTable: string;
        zeros: string;
        map: string;
        page: string;
        drop: string;
        doorbell: string;
      },
      hint: k("vm.dia.hint"),
      regs: k("vm.dia.regs"),
      hit: k("vm.dia.hit"),
      miss: k("vm.dia.miss"),
      lines: k("vm.dia.lines", { n: "{n}", m: "{m}" }),
      imc: k("vm.dia.imc"),
      imcSub: k("vm.dia.imcSub"),
      irq: k("vm.dia.irq"),
      pwc: k("vm.dia.pwc"),
      zoomIn: vmLabels.zoomIn,
      zoomOut: vmLabels.zoomOut,
      resetView: vmLabels.resetView,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vmLabels, vmOs],
  );
  const rcDiaLabels = useMemo(
    () => ({
      reclaimer: k(`rc.reclaimer.${rcOs}`),
      reclaimerSub:
        rcOs === "theory" ? k(`algo.${algo}`) : k(`rc.reclaimerSub.${rcOs}`),
      handler: k(`rc.handler.${rcOs}`),
      ssdSub: k(`rc.ssdSub.${rcOs}`),
      swap: k(`rc.swapName.${rcOs}`),
      zero: k("rc.zero"),
      cpu: k("vm.dia.cpu"),
      mmu: k("vm.dia.mmu"),
      mmuSub: k("rc.mmuSub"),
      imc: k("vm.dia.imc"),
      imcSub: k("vm.dia.imcSub"),
      ram: k("rc.ram"),
      ssd: k("vm.dia.ssd"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rcOs, algo, t],
  );
  const rs = mode === "replace" && idx >= 0 ? repl[idx] : null;
  const ts: VmStep | null =
    mode === "translate" && idx >= 0 ? trans[idx] : null;
  const as = mode === "allocate" && idx >= 0 ? alloc[idx] : null;

  const rcStep =
    mode === "replace" && rcOs !== "theory" && idx >= 0 ? osSteps[idx] : null;
  const mpStep = mode === "ws" && idx >= 0 ? mpSteps[idx] : null;
  const kaStep = mode === "kalloc" && idx >= 0 ? kaSteps[idx] : null;
  const shStep = mode === "share" && idx >= 0 ? shSteps[idx] : null;
  const view = (() => {
    if (mode === "basics") {
      if (idx < 0)
        return {
          title: k(`fd.sub.${fdSub}`),
          body: [k(fdSub === "hierarchy" ? "fd.hier.about" : "fd.vm.about")],
        };
      if (fdSub === "hierarchy") {
        const s = fdHier[idx];
        const lv = HIERARCHY.find((l) => l.key === s.level)!;
        return {
          title: k(`fd.hier.load${s.load}`),
          body: [
            k("fd.hier.step", {
              load: k(`fd.hier.load${s.load}`).split(":")[0],
              level: k(`fd.level.${s.level}`),
              size: lv.size,
              ns: lv.ns >= 1000 ? `${lv.ns / 1000} µs` : `${lv.ns} ns`,
              res: s.hit ? k("fd.hier.hit") : k("fd.hier.miss"),
            }),
          ],
        };
      }
      const r = fdVm[idx];
      const where = k(`fd.vm.where.${r.where}`, {
        f: r.frame !== null ? `0x${(r.frame * 4096).toString(16)}` : "",
      });
      return {
        title: `${k("fd.vm.proc", { p: r.proc })} · 0x${r.va.toString(16)}`,
        body: [
          k("fd.vm.step", {
            p: r.proc,
            va: `0x${r.va.toString(16)}`,
            region: r.region,
            where,
          }),
          k("fd.vm.note"),
        ],
      };
    }
    if (mode === "binding") {
      const about =
        bdSub === "binding"
          ? "bd.bind.about"
          : bdSub === "protection"
            ? "bd.prot.about"
            : bdSub === "segmentation"
              ? "bd.seg.about"
              : "bd.swap.about";
      if (idx < 0) return { title: k(`bd.sub.${bdSub}`), body: [k(about)] };
      const hx = (n: number) => `0x${n.toString(16)}`;
      if (bdSub === "binding") {
        const s = bdStages[idx];
        return {
          title: k(`bd.stage.${s.stage}`),
          body: [
            k(`bd.bind.step.${s.stage}`, { detail: s.detail, addr: s.address }),
          ],
        };
      }
      if (bdSub === "protection") {
        const s = bdProt[idx];
        return {
          title: s.scheme === "baselimit" ? "Base / limit" : "Page permissions",
          body: [
            k(`bd.prot.step.${s.reason}`, {
              a: hx(s.logical),
              lim: hx(LIMIT),
              pa: s.physical !== null ? hx(s.physical) : "",
              op: s.op,
            }),
          ],
        };
      }
      if (bdSub === "segmentation") {
        const s = bdSeg[idx];
        return {
          title: s.instr,
          body: [
            k("bd.seg.step", {
              instr: s.instr,
              selector: s.selector,
              base: hx(s.descriptor.base),
              off: hx(s.offset),
              lin: hx(s.linear),
              pa: hx(s.physical),
            }),
            k(`bd.seg.note.${s.note}`),
          ],
        };
      }
      const s = bdSwap[idx];
      return {
        title: k("bd.sub.swapping"),
        body: [k(`bd.swap.ev.${s.event}`)],
      };
    }
    if (mode === "ptables") {
      if (idx < 0)
        return {
          title: k(`pt.sub.${ptSub}`),
          body: [
            k(
              ptSub === "multilevel"
                ? "pt.ml.about"
                : ptSub === "hashed"
                  ? "pt.hash.about"
                  : "pt.inv.about",
            ),
          ],
        };
      if (ptSub === "multilevel") {
        const va = ptPages[idx];
        const ix = [
          Math.floor(va / 2 ** 39) % 512,
          Math.floor(va / 2 ** 30) % 512,
          Math.floor(va / 2 ** 21) % 512,
          Math.floor(va / 2 ** 12) % 512,
        ];
        return {
          title: `0x${va.toString(16)}`,
          body: [
            k("pt.ml.step", {
              va: `0x${va.toString(16)}`,
              a: ix[0],
              b: ix[1],
              c: ix[2],
              d: ix[3],
              n: ptMl.tables.length,
            }),
          ],
        };
      }
      if (ptSub === "hashed") {
        const s = ptHash[idx];
        const res = s.found
          ? k("pt.hash.found", { f: s.frame ?? "", n: s.probes })
          : k("pt.hash.missing", { n: s.probes });
        return {
          title: `${s.op === "insert" ? "Insert" : "Lookup"} VPN 0x${s.vpn.toString(16)}`,
          body: [
            s.op === "insert"
              ? k("pt.hash.step.insert", {
                  vpn: s.vpn.toString(16),
                  b: s.bucket,
                  col: s.probes ? k("pt.hash.step.col", { n: s.probes }) : "",
                })
              : k("pt.hash.step.lookup", {
                  vpn: s.vpn.toString(16),
                  b: s.bucket,
                  res,
                }),
          ],
        };
      }
      const s = ptInv[idx];
      const res =
        s.frame !== null
          ? k("pt.inv.found", { f: s.frame, n: s.chain.length })
          : k("pt.inv.missing", { n: s.chain.length });
      return {
        title: `(pid ${s.pid}, VPN ${s.vpn})`,
        body: [
          k("pt.inv.step", {
            pid: s.pid,
            vpn: s.vpn,
            a: s.anchor,
            n: s.chain.length,
            res,
          }),
        ],
      };
    }
    if (mode === "share") {
      if (!shStep)
        return { title: k(`sh.title.${shOs}`), body: [k(`sh.about.${shOs}`)] };
      const s = shStep;
      const d: Record<string, string | number> = {
        proc: s.proc !== null ? (s.procs[s.proc]?.name ?? "") : "",
        page: s.page ?? "",
        frame: s.frame ?? "",
        call: s.data.call ?? "",
      };
      const wkey = `mem.sh.step.windows.${s.kind}`;
      const wtxt = shOs === "windows" ? t(wkey as MessageKey, d) : wkey;
      return {
        title: k(`sh.kind.${s.kind}`),
        body: [wtxt !== wkey ? wtxt : k(`sh.step.${s.kind}`, d)],
      };
    }
    if (mode === "kalloc") {
      if (!kaStep)
        return { title: k(`ka.title.${kaOs}`), body: [k(`ka.about.${kaOs}`)] };
      const s = kaStep;
      const o = s.op;
      const call =
        o.op === "pages"
          ? kaOs === "linux"
            ? `alloc_pages(order ${Math.ceil(Math.log2(o.n))})`
            : o.contiguous
              ? `MmAllocateContiguousMemory(${o.n * 4096} bytes)`
              : `MmAllocatePagesForMdl(${o.n} page${o.n > 1 ? "s" : ""})`
          : o.op === "obj"
            ? kaOs === "linux"
              ? `kmalloc(${o.size})`
              : `ExAllocatePool2(POOL_FLAG_NON_PAGED, ${o.size}, 'Drv1')`
            : o.op === "freePages"
              ? kaOs === "linux"
                ? `__free_pages(${o.who})`
                : kaSteps.some((x) => x.op.op === "pages" && x.op.who === o.who && x.op.contiguous)
                  ? `MmFreeContiguousMemory(${o.who})`
                  : `MmFreePagesFromMdl(${o.who})`
              : kaOs === "linux"
                ? `kfree(${o.who})`
                : `ExFreePool(${o.who})`;
      const cache = s.caches.find((c) => c.name === s.cache);
      const d: Record<string, string | number> = {
        call,
        n:
          s.kind === "objAlloc" || s.kind === "objFree"
            ? (s.data.n ?? "")
            : (s.pages ?? ""),
        start: s.start ?? "",
        order: s.order ?? "",
        half: s.pages ? s.pages / 2 : "",
        buddy: s.data.buddy ?? "",
        o: s.order !== undefined ? s.order - 1 : "",
        other: s.data.b ?? "",
        who: s.data.who ?? "",
        cache: s.cache ?? "",
        total: s.data.total ?? (cache ? 4096 / cache.size : ""),
        size: s.data.size ?? cache?.size ?? "",
        found: s.data.found
          ? k("ka.step.windows.found", { start: s.start ?? "" })
          : "",
        zeroedNote:
          s.data.list === "zeroed" ? k("ka.step.windows.zeroedNote") : "",
      };
      if (s.kind === "merge" && s.start !== undefined)
        d.other =
          Number(s.data.a) === s.start ? Number(s.data.b) : Number(s.data.a);
      if (s.kind === "merge") d.n = s.pages ?? "";
      const wkey = `mem.ka.step.windows.${s.kind}`;
      const wtxt = kaOs === "windows" ? t(wkey as MessageKey, d) : wkey;
      const body = [wtxt !== wkey ? wtxt : k(`ka.step.${s.kind}`, d)];
      return { title: k(`ka.kind.${s.kind}`), body };
    }
    if (mode === "ws" && vcSub !== "thrashing") {
      const sub = vcSub;
      if (idx < 0) {
        const about =
          sub === "locality"
            ? "vc.loc.about"
            : sub === "wset"
              ? "vc.ws.about"
              : sub === "pff"
                ? "vc.pff.about"
                : "vc.ra.about";
        return { title: k(`vc.sub.${sub}`), body: [k(about)] };
      }
      if (sub === "locality") {
        const p = vcTrace[idx];
        const loc = vcLocs[idx];
        const prev = vcTrace.lastIndexOf(p, idx - 1);
        const recent = prev >= 0 && idx - prev <= 8;
        return {
          title: `${k("vc.sub.locality")} · t ${idx}`,
          body: [
            k("vc.loc.step", {
              t: idx,
              page: p,
              n: loc.length,
              pages: loc.join(", "),
              repeat: recent
                ? k("vc.loc.repeat", { k: idx - prev })
                : k("vc.loc.newPage"),
            }),
          ],
        };
      }
      if (sub === "wset") {
        const cur = vcWs[idx];
        const before = idx > 0 ? vcWs[idx - 1].size : cur.size;
        const change =
          cur.size > before
            ? k("vc.ws.grew")
            : cur.size < before
              ? k("vc.ws.shrank")
              : k("vc.ws.same");
        return {
          title: `WS(${idx}, ${vcDelta})`,
          body: [
            k("vc.ws.step", {
              t: idx,
              d: vcDelta,
              ws: `{${cur.ws.join(", ")}}`,
              n: cur.size,
              change,
            }),
          ],
        };
      }
      if (sub === "pff") {
        const s = pffSteps[idx];
        return {
          title: `${k("vc.sub.pff")} · t ${idx}`,
          body: [
            k(`vc.pff.ev.${s.event}`, {
              p: s.page,
              r: s.rate === null ? "—" : s.rate.toFixed(2),
              f: s.frames,
            }),
          ],
        };
      }
      const s = raSteps[idx];
      return {
        title: `${k(`vc.ra.modes.${raMode}`)} · ${s?.t ?? 0}`,
        body: [
          s
            ? k(`vc.ra.ev.${s.event}`, {
                p: s.cursor,
                n: s.io?.n ?? 0,
                start: s.io?.start ?? 0,
              })
            : "",
        ],
      };
    }
    if (mode === "ws") {
      if (!mpStep)
        return {
          title: k(`mp.policy.${mpPolicy}`),
          body: [k(`mp.about.${mpPolicy}`)],
        };
      const s = mpStep;
      const q = s.disk.queue.length - (s.event === "fault" ? 1 : 0);
      const p = s.pid ? s.procs[s.pid - 1] : null;
      const d = {
        pid: s.pid ?? "",
        page: s.page ?? "",
        frame: s.frame ?? "",
        frames: mpFrames,
        alloc: p?.alloc ?? "",
        queue: q > 0 ? k("mp.ev.queue", { q }) : "",
      };
      const key =
        s.event === "ioDone" && s.frame === null ? "ioDoneNoFrame" : s.event;
      const body = [k(`mp.ev.${key}`, d)];
      if (s.event === "idle" && s.disk.queue.length >= 2)
        body[0] += k("mp.ev.thrash");
      return {
        title: `${k("mp.tick")} ${s.t} · ${k(`mp.policy.${mpPolicy}`)}`,
        body,
      };
    }
    if (mode === "replace" && rcOs !== "theory") {
      if (!rcStep)
        return { title: k(`rc.title.${rcOs}`), body: [k(`rc.about.${rcOs}`)] };
      const s = rcStep;
      const own = (key: string, p: Record<string, string | number>) => {
        const w = `mem.rc.step.windows.${key}`;
        const v = rcOs === "windows" ? t(w as MessageKey, p) : w;
        return v !== w ? v : k(`rc.step.${key}`, p);
      };
      const d: Record<string, string | number> = {
        page: s.page,
        frame: s.frame ?? "—",
        from: s.data.from ? k(`rc.listName.${s.data.from}`) : "",
        to: s.data.to ? k(`rc.listName.${s.data.to}`) : "",
        age: s.data.age ?? "",
        dirty: s.kind === "hit" && s.ref.write ? k("rc.step.dirty") : "",
      };
      const key = s.kind === "hit" && s.data.zero ? "hitZero" : s.kind;
      const title = k(`rc.kind.${s.kind}`);
      return { title, body: [own(key, d)] };
    }
    if (mode === "replace") {
      if (!rs) return { title: k(`algo.${algo}`), body: [k(`about.${algo}`)] };
      if (rs.hit)
        return {
          title: k("repl.hitTitle"),
          body: [k("repl.hit", { page: rs.page, frame: rs.frame })],
        };
      if (rs.victim === null)
        return {
          title: k("repl.faultTitle"),
          body: [k("repl.faultFree", { page: rs.page, frame: rs.frame })],
        };
      const m = repl[idx - 1]?.meta[rs.frame];
      const why = k(`why.${algo}`, {
        victim: rs.victim,
        loaded: m?.loaded ?? 0,
        last: m?.lastUse ?? 0,
        next:
          m?.nextUse === null || m?.nextUse === undefined
            ? k("never")
            : String(m.nextUse),
        count: m?.count ?? 0,
      });
      return {
        title: k("repl.faultTitle"),
        body: [
          k("repl.faultEvict", {
            page: rs.page,
            frame: rs.frame,
            victim: rs.victim,
          }),
          why,
        ],
      };
    }
    if (mode === "allocate") {
      if (!as)
        return {
          title: k(`fit.${fit}`),
          body: [k(`fitAbout.${fit}`), k(`part.${partitioning}About`)],
        };
      if (as.kind === "alloc") {
        const hole = (idx > 0 ? alloc[idx - 1].blocks : aInitial).find(
          (b) => b.start === as.chosen && b.owner === null,
        );
        return {
          title: k("alloc.title.alloc"),
          body: [
            k(`alloc.why.${fit}`, {
              p: as.p!,
              size: as.size!,
              hole: hole?.size ?? 0,
              at: as.chosen ?? 0,
              n: as.candidates.length,
            }),
            ...(partitioning === "fixed"
              ? [
                  k("alloc.internalNote", {
                    waste: (hole?.size ?? 0) - as.size!,
                  }),
                ]
              : []),
          ],
        };
      }
      if (as.kind === "fail")
        return {
          title: k("alloc.title.fail"),
          body: [
            k(as.externalFrag ? "alloc.failExternal" : "alloc.fail", {
              p: as.p!,
              size: as.size!,
              free: as.freeTotal,
              largest: as.largestHole,
            }),
          ],
        };
      if (as.kind === "free")
        return {
          title: k("alloc.title.free"),
          body: [k("alloc.free", { p: as.p! })],
        };
      return {
        title: k("alloc.title.compact"),
        body: [
          k(partitioning === "fixed" ? "alloc.compactFixed" : "alloc.compact", {
            free: as.freeTotal,
          }),
        ],
      };
    }
    if (!ts)
      return {
        title: k("vm.title"),
        body: [k("vm.about"), k(`vm.${vmOs}.about`)],
      };
    const vk = (key: string, p?: Record<string, string | number>) => {
      const own = `mem.vm.${vmOs}.${key}`;
      const v = t(own as MessageKey, p);
      return v !== own ? v : k(`vm.${key}`, p);
    };
    const TABLE = ["", "PT", "PD", "PDPT", "PML4"];
    const d: Record<string, string | number> = {
      va: `0x${ts.va.toString(16)}`,
      op: vk(`op.${ts.op}`),
      region: vk(`region.${ts.data.region ?? ""}`),
      frame: ts.frame ?? "—",
      table: TABLE[ts.level ?? 0] ?? "",
      index: ts.data.index ?? "",
      file: ts.data.file ?? "",
      slot: ts.data.slot ?? "",
      victim:
        ts.data.victim !== undefined
          ? `0x${Number(ts.data.victim).toString(16)}`
          : "",
      pa: ts.pa !== undefined ? `0x${ts.pa.toString(16)}` : "",
      offset: `0x${ts.offset.toString(16)}`,
      type: ts.data.type ? vk(`faultType.${ts.data.type}`) : "",
      cached: ts.data.cached ?? "",
      tlb: ts.data.tlb ?? "",
      reason: ts.data.reason ?? "",
    };
    const variant =
      ts.kind === "walk"
        ? ts.data.present
          ? ts.level === 1
            ? "leaf"
            : "present"
          : "missing"
        : ts.kind === "reclaim"
          ? String(ts.data.action)
          : ts.kind === "fault" && ts.data.type === "segv"
            ? "segv"
            : ts.kind === "nvmeSubmit" || ts.kind === "irq"
              ? String(ts.data.op)
              : "body";
    if (ts.kind === "reclaim") d.region = vk(`region.${ts.data.region}`);
    const body = [vk(`step.${ts.kind}.${variant}`, d)];
    // Where the read was found in the cache hierarchy (page-table entries, instructions and data all go through it).
    if (ts.cache) {
      const c = ts.cache;
      const l1 = c.kind === "i" ? "L1i" : "L1d";
      body.push(
        k(`vm.cache.${c.level}`, {
          what: k(`vm.cache.what.${c.purpose}`),
          pa: `0x${c.pa.toString(16)}`,
          l1,
          c: c.cycles,
        }),
      );
    }
    if (ts.kind === "readFile" || ts.kind === "swapIn")
      body.push(k("vm.cache.dma"));
    return {
      title: vk(
        `kind.${ts.kind}${ts.kind === "fault" ? (ts.data.type === "segv" ? "Segv" : ts.data.major ? "Major" : "Minor") : ""}`,
      ),
      body,
    };
  })();

  const modeSwitch = (
    <label className="flex shrink-0 items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {k("mode")}
      </span>
      <select
        value={mode}
        onChange={(e) => setMode(e.target.value as Mode)}
        aria-label={k("mode")}
        className="h-10 border border-hair bg-panel px-3 text-xs font-bold uppercase tracking-[0.08em] text-ink"
      >
        {MODES.map((m) => (
          <option key={m} value={m}>
            {k(`modes.${m}`)}
          </option>
        ))}
      </select>
    </label>
  );
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"`,
    gridTemplateColumns: [
      panels.left && "16rem",
      "minmax(0,1fr)",
      panels.right && "22rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: "minmax(0,1fr)",
  };
  const item = (on: boolean) =>
    `w-full border px-2 py-1.5 text-start text-[13px] ${on ? "border-select bg-select/5 font-bold text-ink" : "border-transparent text-ink-soft hover:bg-xbg hover:text-ink"}`;

  return (
    <MotionBudget.Provider
      value={budgetFor(
        mode === "replace" ? 1200 : mode === "ws" ? 450 : 1400,
        player.speed,
      )}
    >
      <div
        className="flex h-dvh flex-col gap-3 bg-xbg p-3"
        style={{ fontFamily: "var(--font-tech)" }}
      >
        <ExplorerHeader
          subject={
            mode === "replace"
              ? rcOs === "theory"
                ? k(`algo.${algo}`)
                : k(`rc.title.${rcOs}`)
              : mode === "allocate"
                ? k(`fit.${fit}`)
                : mode === "ws"
                  ? k("mp.title")
                  : mode === "kalloc"
                    ? k(`ka.title.${kaOs}`)
                    : mode === "share"
                      ? k(`sh.title.${shOs}`)
                      : mode === "ptables"
                        ? k("pt.title")
                        : mode === "binding"
                          ? k("bd.title")
                          : mode === "basics"
                            ? k("fd.title")
                            : k("vm.title")
          }
          topic={k("topic")}
          steps={total}
          index={player.index}
          panels={panels}
          onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
          extra={modeSwitch}
        />
        <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
          {panels.left && (
            <section
              className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
              style={{ gridArea: "left" }}
            >
              {mode === "replace" ? (
                <>
                  <div
                    className="flex border border-hair"
                    role="radiogroup"
                    aria-label={k("rc.os")}
                  >
                    {(["theory", "linux", "windows"] as const).map((o) => (
                      <button
                        key={o}
                        role="radio"
                        aria-checked={rcOs === o}
                        onClick={() => {
                          setRcOs(o);
                          setFrames(o === "theory" ? 3 : 4);
                        }}
                        className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${rcOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {o === "theory"
                          ? k("rc.theory")
                          : o === "linux"
                            ? "Linux"
                            : "Windows"}
                      </button>
                    ))}
                  </div>
                  {rcOs !== "theory" ? (
                    <>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("frames")}
                      </h3>
                      <div className="mt-1 flex border border-hair">
                        {[3, 4, 5].map((n) => (
                          <button
                            key={n}
                            onClick={() => setFrames(n)}
                            aria-pressed={frames === n}
                            className={`flex-1 py-1.5 text-sm font-bold ${frames === n ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("refString")}
                      </h3>
                      <input
                        value={rcRefsText}
                        onChange={(e) => setRcRefsText(e.target.value)}
                        aria-label={k("refString")}
                        className="mt-1 w-full border border-hair bg-surface px-2 py-1 font-mono text-[12px]"
                      />
                      <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                        {k("rc.writeHint")}
                      </p>
                      <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
                        {k(`rc.about.${rcOs}`)}
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="mt-4 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                        {k("algorithms")}
                      </h2>
                      <ul className="mt-1.5 space-y-1">
                        {ALGOS.map((a) => (
                          <li key={a}>
                            <button
                              className={item(a === algo)}
                              onClick={() => setAlgo(a)}
                              aria-current={a === algo ? "true" : undefined}
                            >
                              {k(`algo.${a}`)}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("frames")}
                      </h3>
                      <div className="mt-1 flex border border-hair">
                        {[3, 4, 5].map((n) => (
                          <button
                            key={n}
                            onClick={() => setFrames(n)}
                            aria-pressed={frames === n}
                            className={`flex-1 py-1.5 text-sm font-bold ${frames === n ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("refString")}
                      </h3>
                      <input
                        value={refsText}
                        onChange={(e) => setRefsText(e.target.value)}
                        aria-label={k("refString")}
                        className="mt-1 w-full border border-hair bg-surface px-2 py-1 font-mono text-[12px]"
                      />
                      <div className="mt-2 space-y-1">
                        {PRESETS.map((p) => (
                          <button
                            key={p.id}
                            className={item(refsText === p.refs.join(" "))}
                            onClick={() => setRefsText(p.refs.join(" "))}
                          >
                            {k(`preset.${p.id}`)}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              ) : mode === "basics" ? (
                <>
                  <ul className="space-y-1">
                    {FD_SUBS.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === fdSub)}
                          onClick={() => setFdSub(x)}
                          aria-current={x === fdSub ? "true" : undefined}
                        >
                          {k(`fd.sub.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
                    {k(fdSub === "hierarchy" ? "fd.hier.about" : "fd.vm.about")}
                  </p>
                </>
              ) : mode === "binding" ? (
                <>
                  <ul className="space-y-1">
                    {BD_SUBS.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === bdSub)}
                          onClick={() => setBdSub(x)}
                          aria-current={x === bdSub ? "true" : undefined}
                        >
                          {k(`bd.sub.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {(bdSub === "binding" || bdSub === "segmentation") && (
                    <div
                      className="mt-4 flex border border-hair"
                      role="radiogroup"
                      aria-label={k("vm.os")}
                    >
                      {(["linux", "windows"] as const).map((o) => (
                        <button
                          key={o}
                          role="radio"
                          aria-checked={bdOs === o}
                          onClick={() => setBdOs(o)}
                          className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${bdOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                        >
                          {o === "linux" ? "Linux" : "Windows"}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
                    {k(
                      bdSub === "binding"
                        ? "bd.bind.about"
                        : bdSub === "protection"
                          ? "bd.prot.about"
                          : bdSub === "segmentation"
                            ? "bd.seg.about"
                            : "bd.swap.about",
                    )}
                  </p>
                </>
              ) : mode === "ptables" ? (
                <>
                  <ul className="space-y-1">
                    {PT_SUBS.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === ptSub)}
                          onClick={() => setPtSub(x)}
                          aria-current={x === ptSub ? "true" : undefined}
                        >
                          {k(`pt.sub.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {ptSub !== "inverted" && (
                    <div
                      className="mt-4 flex border border-hair"
                      role="radiogroup"
                      aria-label={k("vm.os")}
                    >
                      {(["linux", "windows"] as const).map((o) => (
                        <button
                          key={o}
                          role="radio"
                          aria-checked={ptOs === o}
                          onClick={() => setPtOs(o)}
                          className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${ptOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                        >
                          {o === "linux" ? "Linux" : "Windows"}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
                    {k(
                      ptSub === "multilevel"
                        ? "pt.ml.about"
                        : ptSub === "hashed"
                          ? "pt.hash.about"
                          : "pt.inv.about",
                    )}
                  </p>
                </>
              ) : mode === "share" ? (
                <>
                  <div
                    className="flex border border-hair"
                    role="radiogroup"
                    aria-label={k("vm.os")}
                  >
                    {(["linux", "windows"] as const).map((o) => (
                      <button
                        key={o}
                        role="radio"
                        aria-checked={shOs === o}
                        onClick={() => setShOs(o)}
                        className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${shOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {o === "linux" ? "Linux" : "Windows"}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
                    {k(`sh.about.${shOs}`)}
                  </p>
                </>
              ) : mode === "kalloc" ? (
                <>
                  <div
                    className="flex border border-hair"
                    role="radiogroup"
                    aria-label={k("vm.os")}
                  >
                    {(["linux", "windows"] as const).map((o) => (
                      <button
                        key={o}
                        role="radio"
                        aria-checked={kaOs === o}
                        onClick={() => setKaOs(o)}
                        className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${kaOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {o === "linux" ? "Linux" : "Windows"}
                      </button>
                    ))}
                  </div>
                  <h2 className="mt-3 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("ka.workload")}
                  </h2>
                  <OpList
                    os={kaOs}
                    ops={ALLOC_WORKLOAD}
                    current={kaStep ? kaStep.i : -1}
                    k={k}
                  />
                </>
              ) : mode === "ws" && vcSub !== "thrashing" ? (
                <>
                  <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("vc.subtopic")}
                  </h2>
                  <ul className="mt-1.5 space-y-1">
                    {VC_SUBS.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === vcSub)}
                          onClick={() => setVcSub(x)}
                          aria-current={x === vcSub ? "true" : undefined}
                        >
                          {k(`vc.sub.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {vcSub === "wset" && (
                    <>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("mp.delta")}
                      </h3>
                      <div className="mt-1 flex border border-hair">
                        {[4, 6, 8, 12].map((x) => (
                          <button
                            key={x}
                            onClick={() => setVcDelta(x)}
                            aria-pressed={vcDelta === x}
                            className={`flex-1 py-1.5 text-[12px] font-bold ${vcDelta === x ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {vcSub === "pff" && (
                    <p className="mt-3 text-[11px] text-ink-soft">
                      {k("mp.bounds", { lo: PFF_LOW, hi: PFF_HIGH })}
                    </p>
                  )}
                  {vcSub === "prepage" && (
                    <>
                      <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("vc.ra.modeTitle")}
                      </h3>
                      <ul className="mt-1 space-y-1">
                        {(["demand", "linux", "windows"] as const).map((m) => (
                          <li key={m}>
                            <button
                              className={item(m === raMode)}
                              onClick={() => setRaMode(m)}
                              aria-current={m === raMode ? "true" : undefined}
                            >
                              {k(`vc.ra.modes.${m}`)}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              ) : mode === "ws" ? (
                <>
                  <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("vc.subtopic")}
                  </h2>
                  <ul className="mt-1.5 space-y-1">
                    {VC_SUBS.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === vcSub)}
                          onClick={() => setVcSub(x)}
                          aria-current={x === vcSub ? "true" : undefined}
                        >
                          {k(`vc.sub.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h2 className="mt-4 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("mp.policyTitle")}
                  </h2>
                  <ul className="mt-1.5 space-y-1">
                    {MP_POLICIES.map((x) => (
                      <li key={x}>
                        <button
                          className={item(x === mpPolicy)}
                          onClick={() => setMpPolicy(x)}
                          aria-current={x === mpPolicy ? "true" : undefined}
                        >
                          {k(`mp.policy.${x}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                    {k("mp.processes")}
                  </h3>
                  <div className="mt-1 flex border border-hair">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((x) => (
                      <button
                        key={x}
                        onClick={() => setMpN(x)}
                        aria-pressed={mpN === x}
                        className={`flex-1 py-1.5 text-[12px] font-bold ${mpN === x ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  <h3 className="mt-3 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                    {k("mp.frames")}
                  </h3>
                  <div className="mt-1 flex border border-hair">
                    {[8, 12, 16].map((x) => (
                      <button
                        key={x}
                        onClick={() => setMpFrames(x)}
                        aria-pressed={mpFrames === x}
                        className={`flex-1 py-1.5 text-[12px] font-bold ${mpFrames === x ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  {mpPolicy === "ws" && (
                    <>
                      <h3 className="mt-3 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                        {k("mp.delta")}
                      </h3>
                      <div className="mt-1 flex border border-hair">
                        {[4, 8, 12].map((x) => (
                          <button
                            key={x}
                            onClick={() => setMpDelta(x)}
                            aria-pressed={mpDelta === x}
                            className={`flex-1 py-1.5 text-[12px] font-bold ${mpDelta === x ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {mpPolicy === "pff" && (
                    <p className="mt-2 text-[11px] text-ink-soft">
                      {k("mp.bounds", {
                        lo: MP_DEFAULT.pffLow,
                        hi: MP_DEFAULT.pffHigh,
                      })}
                    </p>
                  )}
                  <label className="mt-3 flex items-start gap-2 text-[12px] text-ink">
                    <input
                      type="checkbox"
                      checked={mpPrepage}
                      onChange={(e) => setMpPrepage(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <b>{k("mp.prepage")}</b> — {k("mp.prepageAbout")}
                    </span>
                  </label>
                  <ProcTable
                    step={mpStep}
                    k={k}
                    showAlloc={
                      mpPolicy === "equal" ||
                      mpPolicy === "proportional" ||
                      mpPolicy === "pff"
                    }
                  />
                </>
              ) : mode === "allocate" ? (
                <>
                  <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("placement")}
                  </h2>
                  <ul className="mt-1.5 space-y-1">
                    {FITS.map((f) => (
                      <li key={f}>
                        <button
                          className={item(f === fit)}
                          onClick={() => setFit(f)}
                          aria-current={f === fit ? "true" : undefined}
                        >
                          {k(`fit.${f}`)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                    {k("partitions")}
                  </h3>
                  <div className="mt-1 flex border border-hair">
                    {(["variable", "fixed"] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPartitioning(p)}
                        aria-pressed={partitioning === p}
                        className={`flex-1 py-1.5 text-[12px] font-bold ${partitioning === p ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {k(`part.${p}`)}
                      </button>
                    ))}
                  </div>
                  <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                    {k("requests")}
                  </h3>
                  <div className="mt-1 space-y-1">
                    {ALLOC_SETS.map((a) => (
                      <button
                        key={a.id}
                        className={item(a.id === allocSet)}
                        onClick={() => setAllocSet(a.id)}
                      >
                        {k(`allocSet.${a.id}`)}
                      </button>
                    ))}
                  </div>
                  <ol className="mt-3 space-y-0.5 font-mono text-[12px]">
                    {aset.ops.map((o, i) => (
                      <li
                        key={i}
                        className={
                          idx === i
                            ? "font-bold text-play"
                            : i < idx
                              ? "text-ink"
                              : "text-ink-soft"
                        }
                      >
                        {i + 1}.{" "}
                        {o.op === "alloc"
                          ? `${o.p}: ${o.size} KB`
                          : o.op === "free"
                            ? `free(${o.p})`
                            : k("alloc.compactOp")}
                        {i <= idx && alloc[i]?.kind === "fail" ? " ✕" : ""}
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <>
                  <div
                    className="flex border border-hair"
                    role="radiogroup"
                    aria-label={k("vm.os")}
                  >
                    {(["linux", "windows"] as const).map((o) => (
                      <button
                        key={o}
                        role="radio"
                        aria-checked={vmOs === o}
                        onClick={() => setVmOs(o)}
                        className={`flex-1 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${vmOs === o ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                      >
                        {o === "linux" ? "Linux" : "Windows"}
                      </button>
                    ))}
                  </div>
                  <h2 className="mt-3 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                    {k("vm.mapTitle")}
                  </h2>
                  <div className="mt-1.5">
                    <VmMaps os={vmOs} vmas={layout.vmas} step={ts} k={k} />
                  </div>
                </>
              )}
            </section>
          )}

          <section
            className="relative flex min-h-0 flex-col overflow-auto border border-hair bg-panel p-4"
            style={{ gridArea: "center" }}
          >
            {mode === "replace" ? (
              <ReclaimView
                os={rcOs}
                algo={algo}
                nFrames={frames}
                refs={
                  rcOs === "theory"
                    ? refs.map((page) => ({ page, write: false }))
                    : rcRefs
                }
                osSteps={osSteps}
                theorySteps={repl}
                idx={idx}
                machineLabels={{
                  ...vmLabels,
                  swap: k(`rc.swapName.${rcOs}`),
                  files: k(`rc.ssdSub.${rcOs}`),
                }}
                diaLabels={rcDiaLabels}
                k={k}
                freeze={
                  params.get("freeze") !== null
                    ? Number(params.get("freeze"))
                    : undefined
                }
                initialView={params.get("view") === "2d" ? "2d" : "3d"}
                hint={k("vm.dia.hint")}
                zoom={{
                  in: vmLabels.zoomIn,
                  out: vmLabels.zoomOut,
                  reset: vmLabels.resetView,
                }}
              />
            ) : mode === "basics" ? (
              fdSub === "hierarchy" ? (
                <HierarchyView
                  step={idx >= 0 ? fdHier[idx] : null}
                  all={fdHier}
                  k={k}
                />
              ) : (
                <VmBasicsView rows={fdVm} idx={idx} k={k} />
              )
            ) : mode === "binding" ? (
              bdSub === "binding" ? (
                <BindingView stages={bdStages} idx={idx} k={k} />
              ) : bdSub === "protection" ? (
                <ProtectionView step={idx >= 0 ? bdProt[idx] : null} k={k} />
              ) : bdSub === "segmentation" ? (
                <SegmentationView step={idx >= 0 ? bdSeg[idx] : null} k={k} />
              ) : (
                <SwappingView step={bdSwap[Math.max(0, idx)]} k={k} />
              )
            ) : mode === "ptables" ? (
              ptSub === "multilevel" ? (
                <MultilevelView
                  tables={ptMl.tables}
                  path={
                    idx >= 0
                      ? [
                          Math.floor(ptPages[idx] / 2 ** 39) % 512,
                          Math.floor(ptPages[idx] / 2 ** 30) % 512,
                          Math.floor(ptPages[idx] / 2 ** 21) % 512,
                          Math.floor(ptPages[idx] / 2 ** 12) % 512,
                        ]
                      : null
                  }
                  va={idx >= 0 ? `0x${ptPages[idx].toString(16)}` : ""}
                  multilevelBytes={ptMl.multilevelBytes}
                  flatBytes={ptMl.flatBytes}
                  k={k}
                  initialView={params.get("view") === "3d" ? "3d" : "2d"}
                />
              ) : ptSub === "hashed" ? (
                <HashedView
                  step={idx >= 0 ? ptHash[idx] : null}
                  buckets={8}
                  k={k}
                />
              ) : (
                <InvertedView step={idx >= 0 ? ptInv[idx] : null} k={k} />
              )
            ) : mode === "share" ? (
              <ShareView
                step={shStep}
                machineLabels={{ ...vmLabels, swap: "", files: "data.bin" }}
                labels={{
                  pageTable: k("sh.dia.pageTable"),
                  handler: k(`sh.dia.handler.${shOs}`),
                  imc: k("sh.dia.imc"),
                  ram: k("sh.dia.ram"),
                  ssd: k("sh.dia.ssd"),
                  refs: k("sh.dia.refs"),
                  hint: k("vm.dia.hint"),
                  zoomIn: vmLabels.zoomIn,
                  zoomOut: vmLabels.zoomOut,
                  resetView: vmLabels.resetView,
                }}
                k={k}
                freeze={
                  params.get("freeze") !== null
                    ? Number(params.get("freeze"))
                    : undefined
                }
                initialView={params.get("view") === "3d" ? "3d" : "2d"}
              />
            ) : mode === "kalloc" ? (
              <KernelAllocView
                os={kaOs}
                step={kaStep}
                machineLabels={{ ...vmLabels, swap: "", files: "" }}
                labels={{
                  caller: k("ka.dia.caller"),
                  callerSub: k(`ka.dia.callerSub.${kaOs}`),
                  objAlloc: k(`ka.dia.objAlloc.${kaOs}`),
                  objAllocSub: k(`ka.dia.objAllocSub.${kaOs}`),
                  pageAlloc: k(`ka.dia.pageAlloc.${kaOs}`),
                  pageAllocSub: k(`ka.dia.pageAllocSub.${kaOs}`),
                  zeroThread: k("ka.dia.zeroThread"),
                  ram: k("ka.dia.ram"),
                  freeArea: (order: number) =>
                    k("ka.dia.blocks", { n: 1 << order }),
                  zeroed: k("ka.dia.zeroed"),
                  free: k("ka.dia.free"),
                  hint: k("vm.dia.hint"),
                  zoomIn: vmLabels.zoomIn,
                  zoomOut: vmLabels.zoomOut,
                  resetView: vmLabels.resetView,
                }}
                k={k}
                freeze={
                  params.get("freeze") !== null
                    ? Number(params.get("freeze"))
                    : undefined
                }
                initialView={params.get("view") === "3d" ? "3d" : "2d"}
              />
            ) : mode === "ws" && vcSub === "locality" ? (
              <LocalityView
                initialView={params.get("view") === "3d" ? "3d" : "2d"}
                trace={vcTrace}
                locs={vcLocs}
                t={Math.max(0, idx)}
                k={k}
              />
            ) : mode === "ws" && vcSub === "wset" ? (
              <WorkingSetView
                initialView={params.get("view") === "3d" ? "3d" : "2d"}
                trace={vcTrace}
                t={Math.max(0, idx)}
                delta={vcDelta}
                k={k}
              />
            ) : mode === "ws" && vcSub === "pff" ? (
              <PffView
                steps={pffSteps}
                t={Math.max(0, idx)}
                low={PFF_LOW}
                high={PFF_HIGH}
                k={k}
              />
            ) : mode === "ws" && vcSub === "prepage" ? (
              <ReadaheadView
                steps={raSteps}
                idx={Math.max(0, idx)}
                compare={raCompare}
                k={k}
              />
            ) : mode === "ws" ? (
              <MultiprogView
                step={mpStep}
                frameCount={mpFrames}
                machineLabels={{
                  ...vmLabels,
                  swap: k("rc.swapName.linux"),
                  files: k("mp.dia.ssdSub"),
                }}
                labels={{
                  ready: k("mp.dia.ready"),
                  cpu: k("mp.dia.cpu"),
                  idle: k("mp.dia.idle"),
                  ssd: k("mp.dia.ssd"),
                  ssdSub: k("mp.dia.ssdSub"),
                  deviceQueue: k("mp.dia.deviceQueue"),
                  suspended: k("mp.dia.suspended"),
                  imc: k("mp.dia.imc"),
                  ram: k("mp.dia.ram"),
                  hint: k("vm.dia.hint"),
                  zoomIn: vmLabels.zoomIn,
                  zoomOut: vmLabels.zoomOut,
                  resetView: vmLabels.resetView,
                }}
                k={k}
                freeze={
                  params.get("freeze") !== null
                    ? Number(params.get("freeze"))
                    : undefined
                }
                initialView={params.get("view") === "3d" ? "3d" : "2d"}
              />
            ) : mode === "allocate" ? (
              <AllocView
                prev={idx > 0 ? alloc[idx - 1].blocks : aInitial}
                step={as}
                initial={aInitial}
                colors={aColors}
                k={k}
              />
            ) : (
              <VmView
                freeze={
                  params.get("freeze") !== null
                    ? Number(params.get("freeze"))
                    : undefined
                }
                step={ts}
                frameCount={layout.frames}
                labels={vmLabels}
                diaLabels={diaLabels}
                initialView={params.get("view") === "2d" ? "2d" : "3d"}
                k={k}
              />
            )}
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
                {t("explorer.panelStep")} · {player.index + 1} / {total}
              </div>
              <h3
                className={`mt-1 text-xl font-bold uppercase tracking-[0.06em] ${/fault/i.test(view.title) ? "text-danger" : "text-ink"}`}
              >
                {view.title}
              </h3>
              {view.body.map((b) => (
                <p
                  key={b}
                  className="mt-2 text-[13px] leading-relaxed text-ink"
                >
                  {b}
                </p>
              ))}
              <div className="mt-4 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
                <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                  {k("realTitle")}
                </span>
                {k(
                  mode === "replace"
                    ? rcOs === "theory"
                      ? "real.replace"
                      : `rc.real.${rcOs}`
                    : mode === "allocate"
                      ? "real.allocate"
                      : mode === "ws"
                        ? vcSub === "thrashing"
                          ? "mp.real"
                          : `vc.real.${vcSub}`
                        : mode === "kalloc"
                          ? `ka.real.${kaOs}`
                          : mode === "share"
                            ? `sh.real.${shOs}`
                            : mode === "ptables"
                              ? `pt.real.${ptSub}`
                              : mode === "binding"
                                ? `bd.real.${bdSub}`
                                : mode === "basics"
                                  ? `fd.real.${fdSub}`
                                  : `vm.${vmOs}.real`,
                )}
              </div>
              {mode === "translate" && <VmState step={ts} k={k} />}
              {mode === "ws" && vcSub === "thrashing" && mpCurve.length > 0 && (
                <ThrashingChart
                  curve={mpCurve}
                  reference={mpRef}
                  n={mpN}
                  k={k}
                />
              )}
              {mode === "replace" && rcOs === "theory" && rs && (
                <div className="mt-4 border border-hair p-2 text-[11.5px] text-ink-soft">
                  {k("rc.theoryStats", {
                    f: rs.faults,
                    h: rs.t + 1 - rs.faults,
                  })}
                </div>
              )}
              {rcStep && (
                <div className="mt-4 border border-hair p-2 text-[11.5px] text-ink-soft">
                  {k("rc.stats", {
                    h: rcStep.stats.hits,
                    mi: rcStep.stats.minor,
                    ma: rcStep.stats.major,
                    w: rcStep.stats.writes,
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </MotionBudget.Provider>
  );
}
