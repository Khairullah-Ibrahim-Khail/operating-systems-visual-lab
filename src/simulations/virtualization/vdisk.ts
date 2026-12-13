/**
 * A virtual disk is a file on the host. The guest sees a whole disk; the file only holds what was written.
 * Sources: QEMU docs/interop/qcow2.txt (clusters, L1/L2 tables, backing files); Microsoft “VHDX Format
 * Specification v1.00” (BAT, payload blocks, differencing disks); Hyper-V checkpoints (.avhdx).
 *
 *  Linux (QEMU/KVM), qcow2: 64 KiB clusters. A guest offset is split into an L1 index, an L2 index and an offset
 *    inside the cluster. Each L2 table is one cluster of 8-byte entries, so it has 8192 entries and covers
 *    8192 × 64 KiB = 512 MiB. A cluster is only given space in the file when the guest first writes to it; a
 *    read of a cluster never written returns zeros. A snapshot here is an external overlay
 *    (qemu-img create -f qcow2 -b base.qcow2 -F qcow2 top.qcow2): new writes go to the overlay; a partial write
 *    to a cluster the overlay does not have yet first copies the rest of that cluster from the base
 *    (copy-on-write). Reads of clusters the overlay lacks fall through to the base.
 *  Windows (Hyper-V), VHDX dynamic: 32 MiB payload blocks, found through the Block Allocation Table (BAT). The
 *    first write into a block gives the file a whole new block. A checkpoint creates a differencing disk
 *    (.avhdx) whose parent is the old file; new writes go to the child; reads of sectors the child has not
 *    written fall through to the parent.
 *
 * In this model the image's own header and tables take the start of the file: qcow2 4 clusters (header,
 * refcount table, refcount block, L1 table), VHDX 4 MiB (header, log, BAT and metadata regions, 1 MiB each, the
 * size of a new empty dynamic VHDX). New data is placed at the end of the file in the order it is first written.
 * Microsoft does not document the block size of a checkpoint's .avhdx, so the lab never shows its size.
 */

export type VdFormat = "qcow2" | "vhdx";
export type VdScen = "thin" | "snapshot";
export interface VdConfig {
  format: VdFormat;
  scen: VdScen;
}
export const KiB = 1024;
export const MiB = 1024 * KiB;
export const VIRTUAL_SIZE = 1024 * MiB;
export const QCOW = { cluster: 64 * KiB, l2Entries: (64 * KiB) / 8, metaClusters: 4 } as const;
export const VHDX = { block: 32 * MiB } as const;
/** The guest's writes, then a read of a place never written. */
export const WRITES = [
  { off: 0, what: "boot sector" },
  { off: 1 * MiB, what: "notes.txt" },
  { off: 1 * MiB + 4 * KiB, what: "notes.txt, next 4 KiB" },
  { off: 600 * MiB, what: "app.log" },
];
export const READ_HOLE = 300 * MiB;
/** After the snapshot: notes.txt is changed, then two reads. */
export const AFTER = { write: 1 * MiB, readBase: 0, readTop: 1 * MiB };

export const qcowSplit = (off: number) => {
  const cluster = Math.floor(off / QCOW.cluster);
  return { l1: Math.floor(cluster / QCOW.l2Entries), l2: cluster % QCOW.l2Entries, inCluster: off % QCOW.cluster, cluster };
};
export const vhdxSplit = (off: number) => ({ block: Math.floor(off / VHDX.block), inBlock: off % VHDX.block });

export type Field = [string, string];
export interface VdLayer {
  name: string;
  /** Map entries: guest unit (cluster or block) → host offset in this file. */
  map: Array<{ unit: number; host: number; what: string }>;
  /** qcow2: which L1 entries have an L2 table, and where. */
  l2: Array<{ l1: number; host: number }>;
  /** File size in bytes (metadata + allocated units). */
  size: number;
  /** 4 KiB pieces the guest wrote into this file, and what each holds (a VHDX differencing disk tracks
   *  which sectors it has in its sector bitmap). */
  written: Array<[number, string]>;
}
export interface VdState {
  layers: VdLayer[];
  /** The address being worked on, split as the format splits it. */
  lookup: Field[];
  guest: Field[];
  /** Where the data came from on the last read. */
  from: string | null;
}
export type VdKind = "create" | "write" | "lookup" | "allocL2" | "alloc" | "store" | "hit" | "read" | "zeros" | "snapshot" | "cow" | "readBase" | "readTop" | "done";
export interface VdStep {
  kind: VdKind;
  data: Record<string, string | number>;
  state: VdState;
}

const hex = (n: number) => `0x${n.toString(16)}`;
const meta = (f: VdFormat) => (f === "qcow2" ? QCOW.metaClusters * QCOW.cluster : 4 * MiB);
export const fmtSize = (n: number) => (n % MiB === 0 ? `${n / MiB} MiB` : `${n / KiB} KiB`);

export function runVdisk(cfg: VdConfig): VdStep[] {
  const { format } = cfg;
  const q = format === "qcow2";
  const unitSize = q ? QCOW.cluster : VHDX.block;
  const steps: VdStep[] = [];
  const base: VdLayer = { name: q ? "disk.qcow2" : "disk.vhdx", map: [], l2: [], size: meta(format), written: [] };
  const st: VdState = { layers: [base], lookup: [], guest: [], from: null };
  const push = (kind: VdKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as VdState });
  const unitOf = (off: number) => (q ? qcowSplit(off).cluster : vhdxSplit(off).block);
  const split = (off: number): Field[] => {
    if (q) {
      const s = qcowSplit(off);
      return [["guest offset", hex(off)], ["L1 index", String(s.l1)], ["L2 index", String(s.l2)], ["in cluster", hex(s.inCluster)]];
    }
    const s = vhdxSplit(off);
    return [["guest offset", hex(off)], ["BAT entry", String(s.block)], ["in block", hex(s.inBlock)]];
  };
  st.guest = [["virtual disk", "1 GiB"], ["file holds", q ? "header + tables: 4 clusters" : "header, log, BAT, metadata"]];
  push("create", { size: base.size });

  const write = (off: number, what: string, layer: VdLayer, cowFrom?: VdLayer) => {
    st.guest = [["writes 4 KiB at", hex(off)], ["data", what]];
    st.lookup = split(off);
    push("write", { off: hex(off), what });
    const unit = unitOf(off);
    const have = layer.map.find((m) => m.unit === unit);
    if (have) {
      push("hit", { unit, host: hex(have.host + (off % unitSize)) });
    } else {
      if (q) {
        const l1 = qcowSplit(off).l1;
        if (!layer.l2.some((x) => x.l1 === l1)) {
          layer.l2.push({ l1, host: layer.size });
          layer.size += QCOW.cluster;
          push("allocL2", { l1, host: hex(layer.l2[layer.l2.length - 1].host) });
        }
      }
      const host = layer.size;
      layer.map.push({ unit, host, what });
      layer.size += unitSize;
      push("alloc", { unit, host: hex(host), size: layer.size, file: layer.name, child: layer === base ? 0 : 1 });
      // qcow2 copies the rest of the cluster from the base first; VHDX marks only the written sectors instead.
      const old = cowFrom?.map.find((m) => m.unit === unit);
      if (old && q) push("cow", { unit, from: cowFrom!.name, bytes: unitSize - 4 * KiB });
    }
    const m = layer.map.find((x) => x.unit === unit)!;
    m.what = what;
    layer.written = [...layer.written.filter(([o]) => o !== off), [off, what]];
    push("store", { host: hex(m.host + (off % unitSize)), file: layer.name });
  };

  // Look an offset up through the chain of files, newest first.
  const read = (off: number, kind: "read" | "readBase" | "readTop") => {
    st.guest = [["reads 4 KiB at", hex(off)]];
    st.lookup = split(off);
    const unit = unitOf(off);
    for (let i = st.layers.length - 1; i >= 0; i--) {
      const m = st.layers[i].map.find((x) => x.unit === unit);
      // A VHDX differencing disk only answers for the sectors its bitmap marks; the rest come from the parent.
      if (m && (q || i === 0 || st.layers[i].written.some(([o]) => o === off))) {
        // The bytes: written here, or (qcow2) copied into this cluster from an older file, or zeros.
        const what = st.layers.slice(0, i + 1).reverse().flatMap((l) => l.written.filter(([o]) => o === off).map(([, w]) => w))[0] ?? "zeros";
        st.from = st.layers[i].name;
        st.guest.push(["data", what]);
        push(kind, { off: hex(off), file: st.layers[i].name, host: hex(m.host + (off % unitSize)), what, depth: st.layers.length - 1 - i });
        return;
      }
    }
    st.from = null;
    st.guest.push(["data", "zeros"]);
    push("zeros", { off: hex(off) });
  };

  for (const w of WRITES) write(w.off, w.what, base);
  if (cfg.scen === "thin") {
    st.lookup = [];
    read(READ_HOLE, "read");
    st.lookup = [];
    st.guest = [["virtual disk", "1 GiB"], ["file on host", fmtSize(base.size)]];
    push("done", { size: base.size, units: base.map.length, l2: base.l2.length });
    return steps;
  }

  // ---- snapshot ----
  const child: VdLayer = { name: q ? "top.qcow2" : "disk_<GUID>.avhdx", map: [], l2: [], size: meta(format), written: [] };
  st.layers.push(child);
  st.lookup = [];
  st.guest = [["base", `${base.name}: read-only now`], ["new writes", child.name]];
  push("snapshot", { base: base.name, top: child.name });
  write(AFTER.write, "notes.txt, changed", child, base);
  read(AFTER.readBase, "readBase");
  read(AFTER.readTop, "readTop");
  st.lookup = [];
  push("done", { size: child.size, units: child.map.length });
  return steps;
}
