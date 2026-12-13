import { describe, expect, it } from 'vitest';
import { KiB, MiB, QCOW, qcowSplit, runVdisk, vhdxSplit } from '@/simulations/virtualization/vdisk';

const last = (s: ReturnType<typeof runVdisk>) => s[s.length - 1];

describe('qcow2 address split (64 KiB clusters, 8192-entry L2 tables)', () => {
  it('an L2 table covers 8192 × 64 KiB = 512 MiB', () => {
    expect(QCOW.l2Entries * QCOW.cluster).toBe(512 * MiB);
  });
  it('600 MiB → cluster 9600 → L1 1, L2 1408 (9600 − 8192)', () => {
    expect(qcowSplit(600 * MiB)).toEqual({ l1: 1, l2: 1408, inCluster: 0, cluster: 9600 });
  });
  it('1 MiB + 4 KiB → cluster 16, offset 0x1000 inside it', () => {
    expect(qcowSplit(MiB + 4 * KiB)).toMatchObject({ l1: 0, l2: 16, inCluster: 0x1000 });
  });
});

describe('thin provisioning, worked by hand', () => {
  it('qcow2: 4 metadata + 2 L2 tables + 3 data clusters = 9 clusters = 576 KiB', () => {
    const s = runVdisk({ format: 'qcow2', scen: 'thin' });
    expect(s.filter((x) => x.kind === 'allocL2').map((x) => [x.data.l1, x.data.host])).toEqual([
      [0, '0x40000'],
      [1, '0x70000'],
    ]);
    expect(s.filter((x) => x.kind === 'alloc').map((x) => x.data.host)).toEqual(['0x50000', '0x60000', '0x80000']);
    expect(s.find((x) => x.kind === 'hit')!.data.host).toBe('0x61000');
    expect(last(s).data).toEqual({ size: 9 * 64 * KiB, units: 3, l2: 2 });
  });
  it('VHDX: 4 MiB of header, log, BAT and metadata + two 32 MiB blocks (0 and 18) = 68 MiB', () => {
    expect(vhdxSplit(600 * MiB).block).toBe(18);
    const s = runVdisk({ format: 'vhdx', scen: 'thin' });
    // 0 and 1 MiB are both in block 0 (0 … 32 MiB); 600 MiB / 32 MiB = 18.75 → block 18.
    expect(s.filter((x) => x.kind === 'alloc').map((x) => [x.data.unit, x.data.host])).toEqual([
      [0, '0x400000'],
      [18, '0x2400000'],
    ]);
    expect(s.filter((x) => x.kind === 'hit').length).toBe(2);
    expect(last(s).data.size).toBe(68 * MiB);
  });
  it('a read of a place never written returns zeros, in both formats', () => {
    for (const format of ['qcow2', 'vhdx'] as const) expect(runVdisk({ format, scen: 'thin' }).some((x) => x.kind === 'zeros')).toBe(true);
  });
});

describe('snapshots', () => {
  it('qcow2 overlay: a 4 KiB write first copies the other 60 KiB of the cluster from the base', () => {
    const s = runVdisk({ format: 'qcow2', scen: 'snapshot' });
    expect(s.find((x) => x.kind === 'cow')!.data).toEqual({ unit: 16, from: 'disk.qcow2', bytes: 60 * KiB });
    expect(s.find((x) => x.kind === 'readBase')!.data).toMatchObject({ file: 'disk.qcow2', what: 'boot sector', depth: 1 });
    expect(s.find((x) => x.kind === 'readTop')!.data).toMatchObject({ file: 'top.qcow2', what: 'notes.txt, changed', depth: 0 });
  });
  it('VHDX differencing disk: no copy; sector 0 still comes from the parent even though block 0 exists in the child', () => {
    const s = runVdisk({ format: 'vhdx', scen: 'snapshot' });
    expect(s.some((x) => x.kind === 'cow')).toBe(false);
    expect(s.find((x) => x.kind === 'readBase')!.data).toMatchObject({ file: 'disk.vhdx', what: 'boot sector' });
    expect(s.find((x) => x.kind === 'readTop')!.data).toMatchObject({ file: 'disk_<GUID>.avhdx', what: 'notes.txt, changed' });
  });
  it('the base file does not change after the snapshot', () => {
    for (const format of ['qcow2', 'vhdx'] as const) {
      const s = runVdisk({ format, scen: 'snapshot' });
      const at = s.findIndex((x) => x.kind === 'snapshot');
      expect(last(s).state.layers[0]).toEqual(s[at].state.layers[0]);
    }
  });
});
