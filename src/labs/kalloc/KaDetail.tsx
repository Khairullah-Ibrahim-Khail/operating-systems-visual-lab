import { ALLOC_WORKLOAD, type AllocOs, type AllocStep } from "@/simulations/memory/allocators";
import { KA_COLOURS } from "@/visualizations/three/KaMachine3D";

export interface KaDetailText {
  title: string;
  freeArea: string;
  order: string;
  empty: string;
  caches: string;
  noSlab: string;
  zeroed: string;
  free: string;
  vs: string;
  noVs: string;
  page: string;
  bytes: string;
}

const sizeOf = (who: string) => {
  const op = ALLOC_WORKLOAD.find((o) => o.op === "obj" && o.who === who);
  return op && op.op === "obj" ? op.size : 0;
};

/**
 * Detail A of the kernel allocator lab: the allocator's own bookkeeping at this step, from the
 * engine. Linux: free_area[0..4] (block start pages per order) and each SLUB slab with its object
 * slots. Windows: the zeroed and free page lists, and each VS page with its chunks to scale.
 */
export function KaDetail({ step, os, L }: { step: AllocStep; os: AllocOs; L: KaDetailText }) {
  const chip = (text: string, on: boolean, color = "var(--ph1)") => (
    <span
      key={text}
      className="rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink"
      style={{ border: `1.5px solid ${on ? color : "var(--hair)"}`, fontWeight: on ? 700 : 400 }}
    >
      {text}
    </span>
  );
  const touched = (p: number) => step.start !== undefined && p === step.start;

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{L.title.toUpperCase()}</div>
      <div className="min-h-[112px] space-y-1.5">
        {os === "linux" ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={L.freeArea}>
              <span className="text-[11px] text-ink-soft">{L.freeArea}:</span>
              {step.freeArea.map((list, o) => (
                <span key={o} className="flex items-center gap-1">
                  <span className="font-mono text-[11px] text-ink">
                    [{o}]<span className="text-ink-soft"> {1 << o}p</span>
                  </span>
                  {list.length === 0 ? <span className="text-[11px] text-ink-soft">{L.empty}</span> : list.map((b) => chip(`${L.page} ${b}`, touched(b)))}
                  {o < step.freeArea.length - 1 && <span className="px-0.5 text-ink-soft">·</span>}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={L.caches}>
              <span className="text-[11px] text-ink-soft">{L.caches}:</span>
              {step.caches.map((c) => (
                <span key={c.name} className="flex items-center gap-1">
                  <span className="font-mono text-[11px] font-semibold" style={{ color: KA_COLOURS[c.name] }}>
                    {c.name}
                  </span>
                  {c.slabs.length === 0 && <span className="text-[11px] text-ink-soft">{L.noSlab}</span>}
                  {c.slabs.map((sl) => (
                    <span
                      key={sl.pfn}
                      className="flex items-center gap-0.5 rounded-[4px] px-1 py-0.5"
                      style={{ border: `1.5px solid ${touched(sl.pfn) ? KA_COLOURS[c.name] : "var(--hair)"}` }}
                    >
                      <span className="mr-0.5 font-mono text-[10.5px] text-ink-soft">
                        {L.page} {sl.pfn}
                      </span>
                      {(sl.slots ?? []).map((who, i) => (
                        <span
                          key={i}
                          className="grid h-[18px] min-w-[22px] place-items-center rounded-[3px] font-mono text-[10px] text-white"
                          style={{ background: who ? KA_COLOURS[c.name] : "transparent", border: who ? "none" : "1px dashed var(--hair)" }}
                        >
                          {who ?? ""}
                        </span>
                      ))}
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={L.zeroed}>
              <span className="text-[11px] text-ink-soft">{L.zeroed}:</span>
              {step.lists.zeroed.length === 0 ? <span className="text-[11px] text-ink-soft">{L.empty}</span> : step.lists.zeroed.map((p) => chip(String(p), touched(p), "#16a34a"))}
            </div>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={L.free}>
              <span className="text-[11px] text-ink-soft">{L.free}:</span>
              {step.lists.free.length === 0 ? <span className="text-[11px] text-ink-soft">{L.empty}</span> : step.lists.free.map((p) => chip(String(p), touched(p), "#d97706"))}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={L.vs}>
              <span className="text-[11px] text-ink-soft">{L.vs}:</span>
              {step.caches[0].slabs.length === 0 && <span className="text-[11px] text-ink-soft">{L.noVs}</span>}
              {step.caches[0].slabs.map((sl) => (
                <span key={sl.pfn} className="flex items-center gap-1">
                  <span className="font-mono text-[10.5px] text-ink-soft">
                    {L.page} {sl.pfn}
                  </span>
                  <span
                    className="h-[12px] w-[120px] overflow-hidden rounded-[3px]"
                    style={{ border: `1.5px solid ${touched(sl.pfn) ? KA_COLOURS.VS : "var(--hair)"}` }}
                    aria-label={`${sl.bytes}/${sl.total} ${L.bytes}`}
                  >
                    <span className="block h-full" style={{ width: `${(sl.bytes! / sl.total) * 100}%`, background: KA_COLOURS.VS }} />
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums text-ink-soft">
                    {sl.bytes}/{sl.total} {L.bytes}
                  </span>
                  {sl.used.map((who) => chip(`${who} ${sizeOf(who)}`, false, KA_COLOURS.VS))}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
