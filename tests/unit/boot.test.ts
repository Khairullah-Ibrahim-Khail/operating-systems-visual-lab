import { describe, expect, it } from "vitest";
import {
  BOOT_SCENARIOS,
  FAILURES,
  INVOLVED,
  withFailure,
} from "@/simulations/boot/engine";
import { en as ui } from "@/i18n/locales/en/ui";
import { DURATION, configsOf } from "@/simulations/boot/configs";
import { layoutOf } from "@/simulations/boot/layout";
import { memMap } from "@/simulations/boot/memmap";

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

  it("every step of every path lists the hardware and software it uses", () => {
    for (const s of BOOT_SCENARIOS)
      for (const st of s.steps)
        expect(INVOLVED[st.key], `${s.id}/${st.key}`).toBeDefined();
  });

  it("data only comes from devices that exist on that machine", () => {
    for (const s of BOOT_SCENARIOS)
      for (const st of s.steps) {
        const from = st.move?.from;
        if (from === "usb" || from === "server")
          expect(s.extra).toContain(from);
        if (st.file)
          expect([s.disk.device ?? "ssd"]).toContain(
            st.move?.from === "kbd"
              ? (s.disk.device ?? "ssd")
              : (st.move?.from ?? "ssd"),
          );
      }
  });

  it("Windows in BIOS mode: MBR, then the active partition boot sector, then bootmgr, then BCD, then winload.exe", () => {
    const keys = sc("bios-windows").steps.map((s) => s.key);
    const order = [
      "mbrWin",
      "vbr",
      "bootmgrBios",
      "bcdBios",
      "winloadBios",
      "kernelWinBios",
    ].map((k) => keys.indexOf(k));
    expect(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1]))).toBe(
      true,
    );
  });

  it("Secure Boot measures every stage, and a rejected loader makes the firmware try the next entry", () => {
    const sb = sc("secure-boot").steps;
    expect(
      sb
        .find((s) => s.key === "sbVerifyShim")!
        .measure!.some((m) => m.startsWith("PCR 7")),
    ).toBe(true);
    const fail = sc("secure-boot-fail").steps;
    const i = fail.findIndex((s) => s.fail);
    expect(fail[i].key).toBe("sbReject");
    expect(fail[i].ram!.some((r) => r.label.includes("loader.efi"))).toBe(
      false,
    );
    expect(fail[i + 1].key).toBe("sbNext");
  });

  it("systemd-boot loads the kernel from the EFI System Partition (it cannot read ext4)", () => {
    const k = sc("uefi-sdboot").steps.find((s) => s.key === "loadLinuxSd")!;
    expect(k.file!.part).toBe("esp");
  });

  it("network boot never touches the local SSD; the VM has no power supply or TPM", () => {
    expect(
      sc("pxe").steps.some(
        (s) => s.move?.from === "ssd" || s.move?.to === "ssd",
      ),
    ).toBe(false);
    expect(sc("vm").hide).toEqual(expect.arrayContaining(["psu", "tpm"]));
  });

  it("dual boot: GRUB chainloads the Windows Boot Manager after the menu choice", () => {
    const keys = sc("dual-boot").steps.map((s) => s.key);
    expect(keys.indexOf("chainload")).toBe(keys.indexOf("grubMenuDual") + 1);
  });

  it("every failure breaks a real step of its path, and fatal ones stop the boot", () => {
    for (const f of FAILURES) {
      const base = sc(f.scenario);
      expect(
        base.steps.some((s) => s.key === f.at),
        f.id,
      ).toBe(true);
      const steps = withFailure(base, f);
      const i = steps.findIndex((s) => s.key === `fail.${f.id}`);
      expect(steps[i + 1].key).toBe(`next.${f.id}`);
      if (f.fatal) expect(steps.length).toBe(i + 2);
      else expect(steps.at(-1)!.key).toBe(base.steps.at(-1)!.key);
      if (f.missing)
        expect(
          base.disk.parts.find((p) => p.id === f.missing!.part)?.files,
          f.id,
        ).toContain(f.missing.name);
      // A load that failed adds nothing to RAM.
      if (!f.loaded)
        expect(steps[i].ram).toEqual(i > 0 ? steps[i - 1].ram : null);
    }
  });

  it("every failure has its name, explanations, causes and recovery written", () => {
    const texts = (
      ui as unknown as {
        boot: { failure: Record<string, Record<string, string>> };
      }
    ).boot.failure;
    for (const f of FAILURES)
      for (const k of [
        "name",
        "failTitle",
        "failBody",
        "nextTitle",
        "nextBody",
        "causes",
        "recovery",
      ])
        expect(texts[f.id]?.[k], `${f.id}.${k}`).toBeTruthy();
  });

  it("every step of every path has its title and explanation written", () => {
    const steps = (
      ui as unknown as {
        boot: { step: Record<string, { title: string; body: string }> };
      }
    ).boot.step;
    for (const s of BOOT_SCENARIOS)
      for (const st of s.steps)
        expect(steps[st.key]?.body, `${s.id}/${st.key}`).toBeTruthy();
  });

  it("every step has a typical duration, and config files point at steps that exist", () => {
    for (const s of BOOT_SCENARIOS) {
      for (const st of s.steps)
        expect(DURATION[st.key], `${s.id}/${st.key}`).toBeGreaterThan(0);
      const keys = new Set(s.steps.map((x) => x.key));
      for (const f of configsOf(s))
        expect(
          f.usedAt.length === 0 || f.usedAt.some((u) => keys.has(u)),
          `${s.id}/${f.id}`,
        ).toBe(true);
    }
  });

  it("disk layouts are consistent: GPT keeps 34 sectors at each end, MBR keeps the 1 MiB gap", () => {
    for (const s of BOOT_SCENARIOS) {
      const lay = layoutOf(s);
      if (!lay) continue;
      const parts = lay.blocks.filter((b) => b.kind === "part");
      expect(parts[0].first).toBe(2048);
      for (let i = 1; i < parts.length; i++)
        expect(parts[i].first).toBe(parts[i - 1].last + 1);
      if (lay.scheme === "GPT") {
        expect(parts.at(-1)!.last).toBe(lay.sectors - 34);
        expect(lay.blocks.at(-1)!.first).toBe(lay.sectors - 1);
      } else expect(parts.at(-1)!.last).toBe(lay.sectors - 1);
    }
  });

  it("the memory map puts the reset vector in the flash and the MBR at 0x7C00", () => {
    const bios = sc("bios-mbr");
    const rows = memMap(
      bios,
      bios.steps.find((x) => x.key === "mbr")!,
    );
    expect(rows.find((r) => r.id === "flash")!.end).toBe(0xffffffff);
    expect(rows.find((r) => r.id === "mbr")!.start).toBe(0x7c00);
    const lin = sc("uefi-linux");
    expect(
      memMap(
        lin,
        lin.steps.find((x) => x.key === "loadLinux")!,
      ).find((r) => r.id === "kernel")!.start,
    ).toBe(16 * 1024 * 1024);
  });
});
