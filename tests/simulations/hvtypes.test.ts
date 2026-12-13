import { describe, expect, it } from 'vitest';
import { HV, HVS, runHvTypes } from '@/simulations/virtualization/hvtypes';

const done = (id: (typeof HVS)[number]) => runHvTypes(id).at(-1)!;

describe('one disk read, through each hypervisor', () => {
  it('every path starts and ends in the guest and reads the SSD exactly once', () => {
    for (const id of HVS) {
      const hops = HV[id].hops;
      expect(hops[0].at).toBe('guest');
      expect(hops.at(-1)!.at).toBe('guest');
      expect(hops.filter((h) => h.at === 'disk').length).toBe(1);
    }
  });
  it('each read is one VM exit on every hypervisor', () => {
    for (const id of HVS) expect(done(id).data.exits).toBe(1);
  });
  it('type 1 with drivers in the hypervisor or root kernel (Hyper-V, ESXi) never goes through host user space', () => {
    expect(done('hyperv').data.user).toBe(0);
    expect(done('esxi').data.user).toBe(0);
  });
  it('KVM (QEMU) and VirtualBox go through host user space twice: request and reply', () => {
    expect(done('kvm').data.user).toBe(2);
    expect(done('vbox').data.user).toBe(2);
  });
  it('steps per read: ESXi 5, Hyper-V 7, KVM 8, VirtualBox 8', () => {
    expect(HVS.map((id) => done(id).data.hops)).toEqual([7, 5, 8, 8]);
  });
  it('Hyper-V’s root partition runs in VMX non-root mode like the guest; only the hypervisor runs in root mode', () => {
    const hops = HV.hyperv.hops;
    expect(hops.filter((h) => h.at === 'hostK').every((h) => h.mode === 'nonroot')).toBe(true);
    expect(hops.filter((h) => h.at === 'hyp').every((h) => h.mode === 'root0')).toBe(true);
  });
  it('only VirtualBox is type 2', () => {
    expect(HVS.filter((id) => HV[id].type === 2)).toEqual(['vbox']);
  });
});
