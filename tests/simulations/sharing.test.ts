import { describe, expect, it } from "vitest";
import { runSharing } from "@/simulations/memory/sharing";

describe("Linux fork copy-on-write and mmap", () => {
  const st = runSharing("linux");
  it("fork copies page tables, not memory: private pages become read-only and shared (count 2)", () => {
    const f = st.find((s) => s.kind === "fork")!;
    const [p, c] = f.procs;
    expect(c!.ptes.map((e) => e.frame)).toEqual(p!.ptes.map((e) => e.frame));
    expect(p!.ptes.filter((e) => e.cow).length).toBe(3);
    expect(f.frames.filter(Boolean).every((x) => x!.refs === 2)).toBe(true);
  });
  it("the first write copies the page; the second writer finds count 1 and reuses it", () => {
    const copy = st.find((s) => s.kind === "copy")!;
    expect(copy.proc).toBe(1);
    expect(copy.frame).not.toBe(copy.from);
    const reuse = st.find((s) => s.kind === "reuse")!;
    expect(reuse.proc).toBe(0);
    expect(reuse.frames[reuse.frame!]!.refs).toBe(1);
  });
  it("MAP_SHARED: one read from the SSD, then the other process shares the same frame; writeback updates the file", () => {
    const major = st.find((s) => s.kind === "majorFault")!;
    const minor = st.find((s) => s.kind === "minorFault")!;
    expect(minor.frame).toBe(major.frame);
    expect(st.find((s) => s.kind === "writeback")!.file.version).toBe(2);
  });
  it("MAP_PRIVATE: a write makes a private copy and the file does not change", () => {
    const last = st.at(-1)!;
    expect(last.kind).toBe("copy");
    expect(last.file.version).toBe(2);
  });
});

describe("Windows image sections and file mappings", () => {
  const st = runSharing("windows");
  it("two processes share the DLL pages; a write to the WriteCopy data page gives a private copy", () => {
    const load = st.find((s) => s.kind === "load")!;
    expect(load.procs[1]!.ptes.find((e) => e.name === "dll data")!.frame).toBe(
      load.procs[0]!.ptes.find((e) => e.name === "dll data")!.frame,
    );
    const copy = st.find((s) => s.kind === "copy")!;
    expect(copy.proc).toBe(1);
  });
  it("both views of the section share one frame", () => {
    const minor = st.find((s) => s.kind === "minorFault")!;
    const a = minor.procs[0]!.ptes.find((e) => e.name === "view")!.frame;
    const b = minor.procs[1]!.ptes.find((e) => e.name === "view")!.frame;
    expect(a).toBe(b);
  });
});
