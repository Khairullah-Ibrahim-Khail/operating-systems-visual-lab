import { describe, expect, it } from 'vitest';
import { BOOT_SCENARIOS } from '@/simulations/boot/engine';
import { labLink } from '@/curriculum/labLinks';

describe('Boot blocks topic (Module 12)', () => {
  it('opens the Boot lab disk view at the step where the BIOS reads the MBR', () => {
    const q = new URLSearchParams(labLink('boot', 'm12-boot-blocks').split('?')[1]);
    expect(q.get('view')).toBe('disk');
    const sc = BOOT_SCENARIOS.find((s) => s.id === q.get('scenario'))!;
    // The lab's step= counts from 1.
    const st = sc.steps[Number(q.get('step')) - 1];
    expect(st.baseKey ?? st.key).toBe('mbr');
  });
});

describe('Secure Boot topic (Module 13)', () => {
  it('opens the Boot lab at the step where the firmware verifies shim', () => {
    const q = new URLSearchParams(labLink('boot', 'm13-secure-boot').split('?')[1]);
    const sc = BOOT_SCENARIOS.find((s) => s.id === q.get('scenario'))!;
    const st = sc.steps[Number(q.get('step')) - 1];
    expect(st.baseKey ?? st.key).toBe('sbVerifyShim');
  });
});

describe('Trusted execution topic (Module 13)', () => {
  it('opens the config view at the step where the firmware measures shim into the TPM PCRs', () => {
    const q = new URLSearchParams(labLink('boot', 'm13-trusted-execution').split('?')[1]);
    expect(q.get('view')).toBe('config');
    const sc = BOOT_SCENARIOS.find((s) => s.id === q.get('scenario'))!;
    const st = sc.steps[Number(q.get('step')) - 1];
    expect(st.baseKey ?? st.key).toBe('sbVerifyShim');
    expect(st.measure?.some((m) => m.startsWith('PCR 4'))).toBe(true);
  });
});
