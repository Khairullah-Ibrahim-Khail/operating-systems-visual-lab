import { describe, expect, it } from 'vitest';
import { density, runVmCt, VC_STEPS } from '@/simulations/virtualization/vmct';

describe('starting the same app in a VM and in a container', () => {
  it('Linux: the container is running after 4 steps (execve); the VM needs 6 (its own firmware, loader, kernel, init)', () => {
    const s = runVmCt({ os: 'linux' });
    const ctUp = s.findIndex((x) => x.state.ctUp);
    const vmUp = s.findIndex((x) => x.state.vmUp);
    // step 0 is "start", so step n = the n-th tick
    expect([ctUp, vmUp]).toEqual([4, 6]);
  });
  it('the VM adds a second kernel when its guest kernel starts; the container never does', () => {
    const s = runVmCt({ os: 'linux' });
    expect(s.at(-1)!.state.kernels).toBe(2);
    expect(s.find((x) => x.data.vm === 'kernel')!.state.kernels).toBe(2);
    expect(s.find((x) => x.data.vm === 'loader')!.state.kernels).toBe(1);
  });
  it('Windows: the container also starts its own system processes before the app', () => {
    expect(VC_STEPS.windows.ct).toEqual(['silo', 'limits', 'rootfs', 'services', 'app', 'syscall']);
    const s = runVmCt({ os: 'windows' });
    expect(s.findIndex((x) => x.state.ctUp)).toBe(5);
  });
  it('both runs end with the app making a system call', () => {
    for (const os of ['linux', 'windows'] as const) {
      expect(VC_STEPS[os].vm.at(-1)).toBe('syscall');
      expect(VC_STEPS[os].ct.at(-1)).toBe('syscall');
    }
  });
});

describe('density on a 64 GiB host with 4 GiB kept for the host', () => {
  it('guest OS 1024 MiB + app 256 MiB: 48 VMs (61440 / 1280) and 240 containers (61440 / 256)', () => {
    expect(density(1024, 256)).toEqual({ free: 61440, vms: 48, cts: 240, vmKernels: 49, ctKernels: 1 });
  });
  it('rounds down: 61440 / (512 + 512) = 60 VMs; 61440 / 128 = 480 containers', () => {
    expect(density(512, 512).vms).toBe(60);
    expect(density(2048, 128).cts).toBe(480);
    expect(density(2048, 128).vms).toBe(28); // 61440 / 2176 = 28.2
  });
});
