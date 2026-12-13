import { describe, expect, it } from 'vitest';
import { FILES, runBackup } from '@/simulations/fs/backup';

// Hand-worked week. Sunday: every file is version 1 and a full backup copies all 5.
// Changes: Mon A,B · Tue C · Wed A,D · Thu E · Fri B · Sat D (after Friday's backup, never saved).
// Versions after Friday: A3 (Mon, Wed), B3 (Mon, Fri), C2, D2, E2. Saturday makes D3.
const FRIDAY = { A: 3, B: 3, C: 2, D: 2, E: 2 };

describe('backups (Silberschatz §14.7.4)', () => {
  it('full every night: 5 copies × 6 nights = 30; restore reads only Friday’s 5', () => {
    const r = runBackup('full');
    expect(r.copies).toBe(30);
    expect(r.sets).toEqual(['Fri']);
    expect(r.reads).toBe(5);
  });
  it('incremental: 5 + 2 + 1 + 2 + 1 + 1 = 12 copies; restore needs all 6 sets, 12 reads', () => {
    const r = runBackup('incremental');
    const perNight = r.steps.filter((s) => s.kind === 'backupDone').map((s) => s.data.n);
    expect(perNight).toEqual([5, 2, 1, 2, 1, 1]);
    expect(r.copies).toBe(12);
    expect(r.sets).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(r.reads).toBe(12);
  });
  it('differential: 5 + 2 + 3 + 4 + 5 + 5 = 24 copies; restore needs Sunday and Friday only, 10 reads', () => {
    const r = runBackup('differential');
    const perNight = r.steps.filter((s) => s.kind === 'backupDone').map((s) => s.data.n);
    expect(perNight).toEqual([5, 2, 3, 4, 5, 5]);
    expect(r.copies).toBe(24);
    expect(r.sets).toEqual(['Sun', 'Fri']);
    expect(r.reads).toBe(10);
  });
  it('every scheme restores Friday’s versions and loses Saturday’s change to D', () => {
    for (const s of ['full', 'incremental', 'differential'] as const) {
      const r = runBackup(s);
      expect(r.restored, s).toEqual(FRIDAY);
      expect(r.lost, s).toEqual(['D']);
    }
  });
  it('differential leaves the mark set; full and incremental clear it', () => {
    const marksAfterMon = (s: 'incremental' | 'differential') => {
      const r = runBackup(s);
      const done = r.steps.filter((x) => x.kind === 'backupDone')[1];
      return FILES.filter((f) => done.state.mark[f]);
    };
    expect(marksAfterMon('incremental')).toEqual([]);
    expect(marksAfterMon('differential')).toEqual(['A', 'B']);
  });
  it('the SSD holds nothing between the failure and the restore', () => {
    const r = runBackup('incremental');
    const fail = r.steps.find((s) => s.kind === 'fail')!;
    expect(Object.values(fail.state.ssd).every((v) => v === null)).toBe(true);
    expect(fail.state.ssdAlive).toBe(false);
  });
  it('an incremental restore applies sets oldest first, so B ends at Friday’s version 3', () => {
    const r = runBackup('incremental');
    const bVersions = r.steps.filter((s) => s.kind === 'restoreCopy' && s.file === 'B').map((s) => s.data.version);
    expect(bVersions).toEqual([1, 2, 3]);
  });
  it('is deterministic', () => {
    expect(runBackup('differential')).toEqual(runBackup('differential'));
  });
});
