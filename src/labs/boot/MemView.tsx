import { useState } from "react";
import type { BootScenario, BootStep } from "@/simulations/boot/engine";
import { hex, memMap, virtMap, type MemRow } from "@/simulations/boot/memmap";

type K = (key: string, p?: Record<string, string | number>) => string;

/** Memory sizes in binary units (KiB, MiB, GiB). */
const memSize = (bytes: number) =>
  bytes >= 1024 ** 3
    ? `${+(bytes / 1024 ** 3).toFixed(1)} GiB`
    : bytes >= 1024 ** 2
      ? `${+(bytes / 1024 ** 2).toFixed(1)} MiB`
      : `${+(bytes / 1024).toFixed(1)} KiB`;

const KIND: Record<MemRow["kind"], string> = {
  legacy: "#e5e7eb",
  fw: "#fde68a",
  boot: "#bfdbfe",
  kernel: "#fecaca",
  initrd: "#e9d5ff",
  user: "#bbf7d0",
  mmio: "#cbd5e1",
  free: "transparent",
};

/**
 * The physical memory map at the current step, ordered by address, and (once the kernel has its own
 * page tables) the virtual address layout. What this step put into memory is outlined in blue.
 */
export function MemView({
  sc,
  step,
  prev,
  k,
}: {
  sc: BootScenario;
  step: BootStep | null;
  prev: BootStep | null;
  k: K;
}) {
  const [tab, setTab] = useState<"phys" | "virt">("phys");
  const rows = memMap(sc, step);
  const before = new Set((prev?.ram ?? []).map((r) => r.id));
  const fresh = new Set(
    (step?.ram ?? []).filter((r) => !before.has(r.id)).map((r) => r.id),
  );
  const virt = virtMap(sc, step);
  const ramReady = step?.ram !== null && step !== null;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-1 text-ink">
      <div className="flex gap-1">
        {(["phys", "virt"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`border px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.06em] ${tab === t ? "border-play text-play" : "border-hair text-ink-soft hover:text-ink"}`}
          >
            {k(`memView.${t}`)}
          </button>
        ))}
      </div>
      <p className="text-[12px] leading-relaxed text-ink-soft">
        {k(tab === "phys" ? "memView.aboutPhys" : "memView.aboutVirt")}
      </p>
      {tab === "phys" && !ramReady && (
        <p className="text-[12.5px] font-bold text-[#b45309]">
          {k("notReady")}
        </p>
      )}
      {tab === "phys" && (
        <table className="w-full font-mono text-[11.5px]">
          <thead className="text-ink-soft">
            <tr>
              <th className="text-start">{k("memView.range")}</th>
              <th className="text-end pe-2">{k("memView.size")}</th>
              <th className="text-start">{k("memView.content")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isFresh =
                fresh.has(r.id) || (r.id === "ivt" && fresh.has("bios"));
              return (
                <tr
                  key={`${r.id}-${i}`}
                  className={`border-t border-hair/60 ${r.kind === "free" ? "text-ink-soft" : ""}`}
                  style={{
                    outline: isFresh ? "2px solid #2563eb" : undefined,
                    outlineOffset: -2,
                  }}
                >
                  <td className="whitespace-nowrap py-0.5 pe-2">
                    {r.example ? "≈ " : ""}
                    {hex(r.start)}–{hex(r.end)}
                  </td>
                  <td className="whitespace-nowrap py-0.5 pe-2 text-end">
                    {memSize(r.end - r.start + 1)}
                  </td>
                  <td className="py-0.5">
                    <span
                      className="me-1.5 inline-block h-2.5 w-2.5 align-middle"
                      style={{
                        background: KIND[r.kind],
                        border:
                          r.kind === "free"
                            ? "1px dashed var(--hair)"
                            : undefined,
                      }}
                      aria-hidden
                    />
                    <span className={r.kind === "free" ? "italic" : ""}>
                      {r.name}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {tab === "virt" &&
        (virt ? (
          <table className="w-full font-mono text-[11.5px]">
            <tbody>
              {virt.map(([a, n]) => (
                <tr key={a + n} className="border-t border-hair/60">
                  <td className="whitespace-nowrap py-0.5 pe-3">{a}</td>
                  <td className="py-0.5">{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[12.5px] text-[#b45309]">{k("memView.noVirt")}</p>
        ))}
      <p className="mt-1 text-[11px] text-ink-soft">{k("memView.note")}</p>
    </div>
  );
}
