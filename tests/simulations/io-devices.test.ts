import { describe, expect, it } from 'vitest';
import { DEV_MODES, DEV_SCENARIOS, devTotals, runDevices } from '@/simulations/io/devices';

// Hand-worked. A page takes 2 s to prepare and 1 s to print. P1 prints 3 pages, P2 2 pages (both start at 0 s),
// P3 2 pages (starts at 1 s).
//  Dedicated:   P1 holds the printer 0–9 s (prepare 0–2, print 2–3, 3–5, 5–6, 6–8, 8–9). P2 gets it at 9 and ends at
//               15; P3 gets it at 15 and ends at 21. The printer prints only 7 s of the 21.
//  Interleaved: pages print as soon as they are ready: P1 2–3, P2 3–4, P3 4–5, P1 5–6, P2 6–7, P3 7–8, P1 8–9.
//               All done at 9 s, but the paper is P1 P2 P3 P1 P2 P3 P1: mixed.
//  Spooled:     programs only write spool files: P2 closes its file at 4 s, P3 at 5 s, P1 at 6 s. The spooler then
//               prints P2 4–6, P3 6–8, P1 8–11. Programs end at 6, 4 and 5 s.
describe('device allocation and spooling', () => {
  it('dedicated printer: one program at a time', () => {
    const r = devTotals('three', 'dedicated');
    expect(r.exits).toEqual({ P1: 9000, P2: 15000, P3: 21000 });
    expect(r.end).toBe(21000);
    expect(r.printerBusy).toBe(7000);
    expect(r.paper).toEqual(['P1', 'P1', 'P1', 'P2', 'P2', 'P3', 'P3']);
    expect(r.mixed).toBe(false);
  });

  it('no reservation: fast, but the pages are mixed', () => {
    const r = devTotals('three', 'interleaved');
    expect(r.exits).toEqual({ P1: 9000, P2: 7000, P3: 8000 });
    expect(r.paper).toEqual(['P1', 'P2', 'P3', 'P1', 'P2', 'P3', 'P1']);
    expect(r.mixed).toBe(true);
  });

  it('spooled: programs finish early, the spooler prints whole jobs in the order they were closed', () => {
    const r = devTotals('three', 'spooled');
    expect(r.exits).toEqual({ P1: 6000, P2: 4000, P3: 5000 });
    expect(r.end).toBe(11000);
    expect(r.paper).toEqual(['P2', 'P2', 'P3', 'P3', 'P1', 'P1', 'P1']);
    expect(r.mixed).toBe(false);
    const starts = runDevices('three', 'spooled').filter((s) => s.kind === 'jobStart').map((s) => [s.p, s.t]);
    expect(starts).toEqual([['P2', 4000], ['P3', 6000], ['P1', 8000]]);
  });

  it('two dedicated devices: P1 holds the printer and waits for the scanner, P2 the other way round: deadlock at 1.5 s', () => {
    const run = runDevices('deadlock', 'dedicated');
    const last = run[run.length - 1];
    expect(last.kind).toBe('deadlock');
    expect(last.t).toBe(1500);
    // P2 blocks last: P2 waits for the printer, held by P1, which waits for the scanner, held by P2.
    expect(last.state.deadlock).toEqual(['P2', 'printer', 'P1', 'scanner', 'P2']);
    expect(run.find((s) => s.kind === 'openWait' && s.p === 'P1')!.t).toBe(1000);
  });

  it('spooling the printer breaks the cycle', () => {
    // P2 scans 0.5–1.5, spools its page and closes both at 1.5; P1 gets the scanner at 1.5, scans 1.5–2.5.
    // Printer: P2’s job 1.5–2.5, P1’s job 2.5–3.5.
    const r = devTotals('deadlock', 'spooled');
    expect(r.deadlock).toBeNull();
    expect(r.exits).toEqual({ P1: 2500, P2: 1500 });
    expect(r.end).toBe(3500);
    expect(r.paper).toEqual(['P2', 'P1']);
    expect(runDevices('deadlock', 'spooled').find((s) => s.kind === 'grant')).toMatchObject({ p: 'P1', dev: 'scanner', t: 1500 });
  });

  it('invariants: a device has at most one holder, time never goes back, every page is printed once', () => {
    for (const sc of DEV_SCENARIOS)
      for (const m of DEV_MODES) {
        const run = runDevices(sc, m);
        let t = 0;
        for (const s of run) {
          expect(s.t).toBeGreaterThanOrEqual(t);
          t = s.t;
          for (const d of ['printer', 'scanner'] as const) expect(s.state.procs.filter((p) => p.holds.includes(d)).length).toBeLessThanOrEqual(1);
        }
        const end = run[run.length - 1].state;
        if (!end.deadlock) expect(end.paper.length).toBe(end.procs.reduce((a, p) => a + p.pages, 0));
        expect(runDevices(sc, m)).toEqual(run);
      }
  });

  it('rejects unknown input', () => {
    // @ts-expect-error testing bad input
    expect(() => runDevices('x', 'dedicated')).toThrow();
  });
});
