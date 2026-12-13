import { describe, expect, it } from 'vitest';
import { CL_LAYERS, ownersOf, runCloud, runModels, runScale, runTenants, SCALE, type ClScaleState } from '@/simulations/virtualization/cloud';

describe('service models (NIST SP 800-145)', () => {
  it('IaaS: the provider runs the hardware and the hypervisor; you run the OS and up', () => {
    expect(ownersOf('iaas')).toEqual({ app: 'you', runtime: 'you', os: 'you', virt: 'provider', hw: 'provider' });
  });
  it('PaaS: you only run your app; SaaS: the provider runs everything; on-premises: you run everything', () => {
    expect(ownersOf('paas')).toEqual({ app: 'you', runtime: 'provider', os: 'provider', virt: 'provider', hw: 'provider' });
    expect(Object.values(ownersOf('saas')).every((o) => o === 'provider')).toBe(true);
    expect(Object.values(ownersOf('onprem')).every((o) => o === 'you')).toBe(true);
  });
  it('hands the layers over one at a time, from the bottom up: hw, virt; os, runtime; app', () => {
    const hands = runModels().filter((s) => s.kind === 'hand').map((s) => `${s.data.model}:${s.data.layer}`);
    expect(hands).toEqual(['iaas:hw', 'iaas:virt', 'paas:os', 'paas:runtime', 'saas:app']);
  });
  it('the provider always manages a contiguous run of layers from the bottom', () => {
    for (const s of runModels()) {
      const o = s.state.models!.owners;
      const seq = CL_LAYERS.map((l) => o[l]);
      const firstProv = seq.indexOf('provider');
      if (firstProv >= 0) expect(seq.slice(firstProv).every((x) => x === 'provider')).toBe(true);
    }
  });
});

describe('elasticity (Kubernetes HPA rule, example load)', () => {
  const mins = runScale()
    .filter((s) => s.kind === 'minute')
    .map((s) => s.state.scale as ClScaleState);

  it('minute 0: 120 req/s on 2 copies of 100 is 60% = the target, so it holds', () => {
    expect(mins[0]).toMatchObject({ usePct: 60, action: 'hold', total: 2, over: 0 });
  });
  it('minute 2: 300 req/s but only 200 can be served → 100%; desired = ceil(2 × 100 / 60) = 4, so 2 more start', () => {
    expect(mins[2]).toMatchObject({ served: 200, over: 100, usePct: 100, rec: 4, action: 'up', ready: 2, booting: 2, total: 4 });
  });
  it('minute 4: the 2 new copies are ready after 2 minutes; 400 served of 450 → desired = ceil(4 × 100 / 60) = 7', () => {
    expect(mins[4]).toMatchObject({ ready: 4, served: 400, over: 50, rec: 7, action: 'up', booting: 3, total: 7 });
  });
  it('minute 6: 7 ready, 450/700 = 64.3%, within 10% of 60% → hold', () => {
    expect(mins[6]).toMatchObject({ ready: 7, over: 0, usePct: 64.3, action: 'hold', total: 7 });
  });
  it('the load falls at minute 7, but the 5-minute window keeps 7 copies until minute 11', () => {
    // recommendations: m7 ceil(300/60)=5, m8 ceil(150/60)=3, m9–m10 2 → window max stays 7 (from m4–m6)
    expect(mins.slice(7, 11).map((m) => m.total)).toEqual([7, 7, 7, 7]);
    expect(mins[7].rec).toBe(5);
    expect(mins[8].rec).toBe(3);
    // m11: window m7..m11 = [5,3,2,2,2] → 5; m12: [3,2,2,2,2] → 3; m13: all 2 → 2
    expect(mins.slice(11, 14).map((m) => [m.action, m.total])).toEqual([
      ['down', 5],
      ['down', 3],
      ['down', 2],
    ]);
  });
  it('pays 75 copy-minutes, against 7 × 16 = 112 for keeping the peak all the time', () => {
    // per minute: 2,2,4,4,7,7,7,7,7,7,7,5,3,2,2,2 = 75
    const done = runScale().at(-1)!;
    expect(done.data).toEqual({ paid: 75, fixed: 112 });
    expect(mins.map((m) => m.total).reduce((a, b) => a + b, 0)).toBe(75);
  });
  it('never goes below the minimum or above the maximum, and served + over = load', () => {
    for (const m of mins) {
      expect(m.total).toBeGreaterThanOrEqual(SCALE.min);
      expect(m.total).toBeLessThanOrEqual(SCALE.max);
      expect(m.served + m.over).toBe(m.load);
    }
  });
});

describe('multi-tenancy (example first-fit placement)', () => {
  it('fills host 1 with A1, B1, A2 and host 2 with C1, B2; C2 finds no room', () => {
    // 8 vCPUs each: A1 4 → h1 (4 left), B1 2 → h1 (2), C1 4 → h2 (4), A2 2 → h1 (0), B2 4 → h2 (0), C2 2 → none
    const end = runTenants().at(-1)!.state.tenants!;
    expect(end.hosts.map((h) => h.vms.map((v) => v.id))).toEqual([
      ['A1', 'B1', 'A2'],
      ['C1', 'B2'],
    ]);
    expect(end.hosts.map((h) => h.free)).toEqual([0, 0]);
    expect(end.failed).toEqual(['C2']);
  });
  it('one host holds VMs of different tenants', () => {
    const h1 = runTenants().at(-1)!.state.tenants!.hosts[0];
    expect(new Set(h1.vms.map((v) => v.tenant)).size).toBe(2);
  });
});

it('is deterministic', () => {
  for (const s of ['models', 'scale', 'tenants'] as const) expect(runCloud(s)).toEqual(runCloud(s));
});
