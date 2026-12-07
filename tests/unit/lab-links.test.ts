import { describe, expect, it } from "vitest";
import { curriculum } from "@/curriculum/registry";
import { labLink } from "@/curriculum/labLinks";
import { CPU_PRESETS } from "@/labs/cpu-scheduling/presets";
import { SCENARIOS as PROC } from "@/labs/process/scenarios";
import { IPC_SCENARIOS as IPC } from "@/labs/ipc/scenarios";
import { SYNC_SCENARIOS as SYNC } from "@/labs/sync/scenarios";
import { DL_SCENARIOS as DL } from "@/labs/deadlock/scenarios";

const topics = curriculum.flatMap((m) => m.topics).filter((t) => t.labId);
const query = (link: string) => new URLSearchParams(link.split("?")[1] ?? "");

describe("topic → lab deep links", () => {
  it("every topic with a lab opens a specific place in it, not the start page", () => {
    for (const t of topics)
      expect(labLink(t.labId!, t.id), t.id).toContain("?");
  });
  it("memory links name a real mode", () => {
    const modes = [
      "replace",
      "translate",
      "allocate",
      "ws",
      "kalloc",
      "share",
      "ptables",
      "binding",
      "basics",
    ];
    for (const t of topics.filter((x) => x.labId === "memory"))
      expect(modes, t.id).toContain(query(labLink("memory", t.id)).get("mode"));
  });
  it("CPU links name a real preset; scenario links name a real scenario", () => {
    const presets = CPU_PRESETS.map((p) => p.id);
    for (const t of topics.filter((x) => x.labId === "cpu-scheduling"))
      expect(presets, t.id).toContain(
        query(labLink("cpu-scheduling", t.id)).get("preset"),
      );
    const ids: Record<string, string[]> = {
      "process-lifecycle": PROC.map((s) => s.id),
      ipc: IPC.map((s) => s.id),
      synchronization: SYNC.map((s) => s.id),
      deadlocks: DL.map((s) => s.id),
    };
    for (const [lab, list] of Object.entries(ids))
      for (const t of topics.filter((x) => x.labId === lab))
        expect(list, t.id).toContain(query(labLink(lab, t.id)).get("scenario"));
  });
  it("different subtopics lead to different places", () => {
    expect(labLink("memory", "m08-buddy-slab")).not.toBe(
      labLink("memory", "m09-working-sets"),
    );
    expect(labLink("cpu-scheduling", "m04-mlfq")).not.toBe(
      labLink("cpu-scheduling", "m04-fcfs"),
    );
    expect(labLink("cpu-scheduling", "m04-aging")).toContain("aging=");
  });
});
