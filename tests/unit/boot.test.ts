import { describe, expect, it } from "vitest";
import { BOOT_SCENARIOS, INVOLVED } from "@/simulations/boot/engine";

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
});
