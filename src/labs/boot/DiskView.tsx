import { useState } from "react";
import type { BootScenario, BootStep } from "@/simulations/boot/engine";
import {
  diskState,
  gptHeader,
  layoutOf,
  mbrEntries,
  sizeOf,
  type DiskBlock,
} from "@/simulations/boot/layout";

type K = (key: string, p?: Record<string, string | number>) => string;

const KIND_COLOR: Record<DiskBlock["kind"], string> = {
  mbr: "#fde68a",
  pmbr: "#fde68a",
  gpthdr: "#bfdbfe",
  gptents: "#c7d2fe",
  gap: "#e5e7eb",
  part: "#dcfce7",
  backup: "#e0e7ff",
};

/**
 * The disk as the firmware sees it: sectors from LBA 0 to the end, with the MBR or GPT structures and
 * the partitions (not to scale). The structures the current step reads are outlined in blue, damaged
 * ones in red and backup copies used instead in green. Click a structure to see its bytes and fields.
 */
export function DiskView({
  sc,
  step,
  failureId,
  k,
}: {
  sc: BootScenario;
  step: BootStep | null;
  failureId?: string;
  k: K;
}) {
  const lay = layoutOf(sc);
  const st = diskState(sc, step, failureId);
  const auto =
    lay?.blocks.find((b) => st.bad.has(b.id))?.id ??
    lay?.blocks.find((b) => st.read.has(b.id) && b.kind !== "part")?.id ??
    lay?.blocks.find((b) => st.read.has(b.id))?.id;
  const [sel, setSel] = useState<string | null>(null);
  if (!lay)
    return (
      <p className="p-4 text-[13px] text-ink-soft">
        {k(`diskView.none.${sc.id === "pxe" ? "pxe" : "usb"}`)}
      </p>
    );
  const chosen =
    lay.blocks.find((b) => b.id === (sel ?? auto)) ?? lay.blocks[0];
  const border = (b: DiskBlock) =>
    st.bad.has(b.id)
      ? "#dc2626"
      : st.backup.has(b.id)
        ? "#16a34a"
        : st.read.has(b.id)
          ? "#2563eb"
          : "var(--hair)";
  const grow = (b: DiskBlock) => (b.kind === "part" ? 3 : 1);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-1 text-ink">
      <div className="text-[12px] text-ink-soft">
        {lay.device} · {lay.sectors.toLocaleString("en-US")}{" "}
        {k("diskView.sectors")} · <b className="text-ink">{lay.scheme}</b> ·{" "}
        {k("diskView.notToScale")}
      </div>
      {/* The disk, LBA 0 on the left */}
      <div className="flex min-h-[5.5rem] items-stretch gap-1">
        {lay.blocks.map((b) => (
          <button
            key={b.id}
            onClick={() => setSel(b.id)}
            style={{
              flexGrow: grow(b),
              flexBasis: 0,
              background: KIND_COLOR[b.kind],
              borderColor: border(b),
              borderWidth: border(b) === "var(--hair)" ? 1 : 3,
            }}
            className={`min-w-0 border p-1.5 text-start ${chosen.id === b.id ? "ring-2 ring-[#f59e0b] ring-offset-1" : ""}`}
            title={b.name}
          >
            <div className="truncate text-[11px] font-bold text-[#0f172a]">
              {b.name}
            </div>
            <div className="truncate font-mono text-[10px] text-[#334155]">
              LBA{" "}
              {b.first === b.last
                ? b.first.toLocaleString("en-US")
                : `${b.first.toLocaleString("en-US")}–${b.last.toLocaleString("en-US")}`}
            </div>
            <div className="truncate font-mono text-[10px] text-[#475569]">
              {sizeOf(b.last - b.first + 1)}
            </div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 text-[11px] text-ink-soft">
        <span>
          <span style={{ color: "#2563eb" }}>■</span> {k("diskView.keyRead")}
        </span>
        <span>
          <span style={{ color: "#dc2626" }}>■</span> {k("diskView.keyBad")}
        </span>
        <span>
          <span style={{ color: "#16a34a" }}>■</span> {k("diskView.keyBackup")}
        </span>
      </div>

      {/* Detail of the chosen structure */}
      <section className="border border-hair bg-xbg p-3">
        <h4 className="text-[13px] font-bold text-ink">{chosen.name}</h4>
        <p className="mt-1 text-[12px] leading-relaxed text-ink">
          {k(`diskView.about.${chosen.kind}`)}
        </p>
        {(chosen.kind === "mbr" || chosen.kind === "pmbr") && (
          <MbrBytes
            bad={st.bad.has(chosen.id)}
            entries={mbrEntries(lay).length}
            k={k}
          />
        )}
        {(chosen.kind === "mbr" || chosen.kind === "pmbr") && (
          <table className="mt-3 w-full font-mono text-[11.5px]">
            <thead className="text-ink-soft">
              <tr>
                <th className="text-start">#</th>
                <th className="text-start">{k("diskView.boot")}</th>
                <th className="text-start">{k("diskView.type")}</th>
                <th className="text-end">{k("diskView.firstLba")}</th>
                <th className="text-end">{k("diskView.sectorCount")}</th>
              </tr>
            </thead>
            <tbody>
              {mbrEntries(lay).map((e) => (
                <tr key={e.n} className="border-t border-hair/60">
                  <td>{e.n}</td>
                  <td>{e.boot === "80" ? "80 (active)" : "00"}</td>
                  <td>
                    {e.type} {e.typeName}
                  </td>
                  <td className="text-end">
                    {e.first.toLocaleString("en-US")}
                  </td>
                  <td className="text-end">
                    {e.count.toLocaleString("en-US")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(chosen.id === "gpthdr" || chosen.id === "bhdr") && (
          <table className="mt-3 w-full font-mono text-[11.5px]">
            <thead className="text-ink-soft">
              <tr>
                <th className="text-start">{k("diskView.offset")}</th>
                <th className="text-start">{k("diskView.size")}</th>
                <th className="text-start">{k("diskView.field")}</th>
                <th className="text-start">{k("diskView.value")}</th>
              </tr>
            </thead>
            <tbody>
              {gptHeader(lay).map(([o, n, f, v]) => (
                <tr key={o} className="border-t border-hair/60">
                  <td>{o}</td>
                  <td>{n}</td>
                  <td>{f}</td>
                  <td>
                    {chosen.id === "bhdr" && f === "My LBA"
                      ? String(lay.sectors - 1)
                      : chosen.id === "bhdr" && f === "Alternate (backup) LBA"
                        ? "1"
                        : chosen.id === "bhdr" && f === "Partition entries LBA"
                          ? String(lay.sectors - 33)
                          : v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(chosen.id === "gptents" || chosen.id === "bents") && (
          <table className="mt-3 w-full font-mono text-[11px]">
            <thead className="text-ink-soft">
              <tr>
                <th className="text-start">#</th>
                <th className="text-start">{k("diskView.typeGuid")}</th>
                <th className="text-end">{k("diskView.firstLba")}</th>
                <th className="text-end">{k("diskView.lastLba")}</th>
                <th className="text-start ps-2">{k("diskView.name")}</th>
              </tr>
            </thead>
            <tbody>
              {lay.blocks
                .filter((b) => b.kind === "part")
                .map((b, i) => (
                  <tr key={b.id} className="border-t border-hair/60">
                    <td>{i + 1}</td>
                    <td>
                      {b.type}
                      <div className="text-ink-soft">{b.typeName}</div>
                    </td>
                    <td className="text-end">
                      {b.first.toLocaleString("en-US")}
                    </td>
                    <td className="text-end">
                      {b.last.toLocaleString("en-US")}
                    </td>
                    <td className="ps-2">{b.name}</td>
                  </tr>
                ))}
              <tr className="border-t border-hair/60 text-ink-soft">
                <td colSpan={5}>
                  {k("diskView.emptyEntries", {
                    n: 128 - lay.blocks.filter((b) => b.kind === "part").length,
                  })}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {chosen.kind === "part" && (
          <div className="mt-2 font-mono text-[11.5px]">
            <div>
              {k("diskView.type")}: {chosen.type} ({chosen.typeName})
            </div>
            <div>
              LBA {chosen.first.toLocaleString("en-US")}–
              {chosen.last.toLocaleString("en-US")} ·{" "}
              {sizeOf(chosen.last - chosen.first + 1)}
            </div>
            <ul className="mt-1 list-disc ps-4 text-ink">
              {(sc.disk.parts.find((p) => p.id === chosen.id)?.files ?? []).map(
                (f) => (
                  <li
                    key={f}
                    className={
                      step?.file?.name === f
                        ? step.file.missing
                          ? "font-bold text-danger line-through"
                          : "font-bold text-[#2563eb]"
                        : ""
                    }
                  >
                    {f}
                  </li>
                ),
              )}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

/** The 512 bytes of an MBR as a 32 × 16 grid: boot code, four partition entries, signature. */
function MbrBytes({
  bad,
  entries,
  k,
}: {
  bad: boolean;
  entries: number;
  k: K;
}) {
  const color = (i: number) => {
    if (i < 446) return "#fde68a";
    if (i < 510) {
      const e = Math.floor((i - 446) / 16);
      return e < entries
        ? ["#86efac", "#93c5fd", "#c4b5fd", "#f9a8d4"][e]
        : "#e5e7eb";
    }
    return bad ? "#dc2626" : "#16a34a";
  };
  return (
    <div className="mt-2">
      <div
        className="grid w-fit gap-px"
        style={{ gridTemplateColumns: "repeat(32, 0.62rem)" }}
        role="img"
        aria-label={k("diskView.mbrBytes")}
      >
        {Array.from({ length: 512 }, (_, i) => (
          <span
            key={i}
            className="h-[0.62rem]"
            style={{ background: color(i) }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 text-[11px] text-ink-soft">
        <span>
          <span style={{ color: "#ca8a04" }}>■</span> {k("diskView.bytesCode")}
        </span>
        <span>
          <span style={{ color: "#2563eb" }}>■</span> {k("diskView.bytesTable")}
        </span>
        <span>
          <span style={{ color: bad ? "#dc2626" : "#16a34a" }}>■</span>{" "}
          {bad ? k("diskView.bytesSigBad") : k("diskView.bytesSig")}
        </span>
      </div>
    </div>
  );
}
