import { describe, expect, it } from "vitest";
import { BOOT_SCENARIOS } from "@/simulations/boot/engine";

const sc = (id: string) => BOOT_SCENARIOS.find((s) => s.id === id)!;

describe("boot process", () => {
  it("RAM is unusable until the firmware has initialised the memory controller", () => {
    for (const s of BOOT_SCENARIOS) {
      expect(s.steps[0].ram).toBeNull();
      expect(s.steps[1].ram).toBeNull();
      expect(s.steps[2].ram).not.toBeNull();
    }
  });

  it("every file read names a file that exists on that partition", () => {
    for (const s of BOOT_SCENARIOS)
      for (const st of s.steps)
        if (st.file) {
          const part = s.disk.parts.find((p) => p.id === st.file!.part);
          expect(part?.files).toContain(st.file.name);
        }
  });

  it("UEFI boot services are dropped at ExitBootServices; runtime services stay", () => {
    for (const id of ["uefi-linux", "uefi-windows"]) {
      const steps = sc(id).steps;
      const i = steps.findIndex((s) => s.key.startsWith("exitBoot"));
      expect(steps[i - 1].ram!.some((r) => r.id === "fwbs")).toBe(true);
      expect(steps[i].ram!.some((r) => r.id === "fwbs")).toBe(false);
      expect(steps[i].ram!.some((r) => r.id === "fwrt")).toBe(true);
      expect(steps[i].priv).toBe("kernel");
    }
  });

  it("the CPU starts in real mode at the reset vector and ends in 64-bit user space", () => {
    for (const s of BOOT_SCENARIOS) {
      expect(s.steps[1].mode).toBe("real");
      expect(s.steps[1].move?.from).toBe("flash");
      const last = s.steps.at(-1)!;
      expect(last.mode).toBe("long");
      expect(last.priv).toBe("user");
    }
  });

  it("legacy BIOS loads the MBR before GRUB and stays in real mode until GRUB", () => {
    const steps = sc("bios-mbr").steps;
    const mbr = steps.findIndex((s) => s.key === "mbr");
    const core = steps.findIndex((s) => s.key === "core");
    expect(mbr).toBeLessThan(core);
    expect(steps.slice(1, core + 1).every((s) => s.mode === "real")).toBe(true);
  });

  it("PID 1 is systemd on Linux; smss.exe is the first Windows user process", () => {
    expect(
      sc("uefi-linux").steps.find((s) => s.key === "systemd")!.procs,
    ).toContain("PID 1 systemd");
    const win = sc("uefi-windows").steps;
    const firstUser = win.find((s) => s.priv === "user")!;
    expect(firstUser.key).toBe("smss");
  });
});
