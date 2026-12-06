import { describe, expect, it } from "vitest";
import { curriculum } from "@/curriculum/registry";
import { labLink } from "@/curriculum/labLinks";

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
];

describe("topic → lab deep links", () => {
  const memoryTopics = curriculum
    .flatMap((m) => m.topics)
    .filter((t) => t.labId === "memory");
  it("every memory topic opens its own part of the Memory lab, not the start page", () => {
    for (const t of memoryTopics) {
      const link = labLink("memory", t.id);
      expect(link, t.id).toMatch(/^\/lab\/memory\?mode=/);
      const mode = new URLSearchParams(link.split("?")[1]).get("mode")!;
      expect(MODES, t.id).toContain(mode);
    }
  });
  it("different subtopics lead to different places", () => {
    expect(labLink("memory", "m08-buddy-slab")).not.toBe(
      labLink("memory", "m09-working-sets"),
    );
    expect(labLink("memory", "m09-clock")).toContain("algo=clock");
    expect(labLink("memory", "m09-locality")).toContain("sub=locality");
  });
});
