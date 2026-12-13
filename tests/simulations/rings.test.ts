import { describe, expect, it } from 'vitest';
import { mmuCheck, PF, runRings, storiesFor, type Page } from '@/simulations/security/rings';

const page = (o: Partial<Page>): Page => ({ va: 0x1000, name: 'x', present: true, u: true, w: true, nx: false, frame: 1, ...o });

describe('the MMU check and the #PF error code (Intel SDM §4.7)', () => {
  it('error code bits: P=1, W=2, U=4, I=16', () => {
    expect(PF).toEqual({ P: 1, W: 2, U: 4, I: 16 });
  });
  it('user write to a read-only present page: P|W|U = 0x7', () => {
    expect(mmuCheck(page({ w: false }), 'write', 3)).toEqual({ ok: false, err: 0x7, why: 'readOnly' });
  });
  it('user fetch from a no-execute page: P|U|I = 0x15', () => {
    expect(mmuCheck(page({ nx: true }), 'fetch', 3)).toEqual({ ok: false, err: 0x15, why: 'noExec' });
  });
  it('user read of a supervisor page (U/S = 0): P|U = 0x5; the kernel itself may read it', () => {
    expect(mmuCheck(page({ u: false }), 'read', 3)).toEqual({ ok: false, err: 0x5, why: 'user' });
    expect(mmuCheck(page({ u: false }), 'read', 0)).toEqual({ ok: true });
  });
  it('user read of an unmapped address: P=0, so only U = 0x4', () => {
    expect(mmuCheck(undefined, 'read', 3)).toEqual({ ok: false, err: 0x4, why: 'notPresent' });
    expect(mmuCheck(page({ present: false }), 'write', 0)).toEqual({ ok: false, err: 0x2, why: 'notPresent' });
  });
  it('allowed accesses', () => {
    expect(mmuCheck(page({}), 'write', 3)).toEqual({ ok: true });
    expect(mmuCheck(page({ w: false, nx: false }), 'fetch', 3)).toEqual({ ok: true });
  });
});

describe('stories', () => {
  const kinds = (s: ReturnType<typeof runRings>) => s.map((x) => x.kind);
  const regs = (s: ReturnType<typeof runRings>[number]) => Object.fromEntries(s.state.regs);

  it('Linux syscall: RCX = the address after SYSCALL, CS 0x33 → 0x10 → 0x33, RAX = 6 bytes written', () => {
    const run = runRings('syscall', 'linux');
    expect(kinds(run)).toEqual(['start', 'user', 'user', 'user', 'user', 'trap', 'kernel', 'kernel', 'return', 'done']);
    const trap = run.find((x) => x.kind === 'trap')!;
    // 0x401000 + mov(5) + mov(5) + lea(7) + mov(5) = 0x401016; SYSCALL is 2 bytes → 0x401018.
    expect(regs(trap)).toMatchObject({ CS: '0x10 (CPL 0)', RIP: 'entry_SYSCALL_64', RCX: '0x401018', R11: '0x246 (IF=1)' });
    expect(trap.state.level).toBe(0);
    const back = run.find((x) => x.kind === 'return')!;
    expect(regs(back)).toMatchObject({ CS: '0x33 (CPL 3)', RIP: '0x401018', RAX: '6' });
    expect(back.state.out).toBe('hello\n');
  });

  it('Windows syscall goes through ntdll and enters KiSystemCall64', () => {
    const run = runRings('syscall', 'windows');
    const trap = run.find((x) => x.kind === 'trap')!;
    expect(regs(trap)).toMatchObject({ RIP: 'KiSystemCall64', RCX: 'ntdll!NtWriteFile+0x14', CS: '0x10 (CPL 0)' });
    expect(regs(run.find((x) => x.kind === 'return')!)).toMatchObject({ RAX: '0 (STATUS_SUCCESS)', CS: '0x33 (CPL 3)' });
  });

  it('HLT in user mode: #GP (vector 13), then SIGSEGV on Linux and 0xC0000096 on Windows', () => {
    const lin = runRings('priv', 'linux');
    expect(lin.find((x) => x.kind === 'trap')!.data).toMatchObject({ vector: 13, name: '#GP', err: '0x0' });
    expect(lin.at(-2)!.state.end).toBe('Segmentation fault (core dumped)');
    expect(runRings('priv', 'windows').at(-2)!.state.end).toBe('0xC0000096 STATUS_PRIVILEGED_INSTRUCTION');
  });

  it('page bits: read data ok, then write code 0x7, run stack 0x15, read kernel 0x5', () => {
    for (const os of ['linux', 'windows'] as const) {
      const run = runRings('pages', os);
      expect(run.filter((x) => x.kind === 'access').map((x) => x.data.page)).toEqual(['data']);
      expect(run.filter((x) => x.kind === 'fault').map((x) => [x.data.page, x.data.err])).toEqual([
        ['code', '0x7'],
        ['stack', '0x15'],
        ['kernel', '0x5'],
      ]);
      expect(run.filter((x) => x.kind === 'trap').every((x) => x.data.vector === 14)).toBe(true);
      expect(run.filter((x) => x.kind === 'end').length).toBe(3);
    }
    const f = runRings('pages', 'linux').find((x) => x.kind === 'fault')!;
    expect(Object.fromEntries(f.state.regs).CR2).toBe('0x401000');
  });

  it('isolation: the same address gives A 111 and B 222; A’s frame is not reachable from B', () => {
    const run = runRings('isolation', 'linux');
    const reads = run.filter((x) => x.kind === 'access');
    expect(reads.map((x) => [x.state.proc, x.data.va, x.data.value, x.data.frame])).toEqual([
      ['A', '0x404000', 111, '0x1a2'],
      ['B', '0x404000', 222, '0x3c5'],
    ]);
    expect(Object.fromEntries(run.find((x) => x.kind === 'switch')!.state.regs).CR3).toBe('B’s tables');
    const fault = run.find((x) => x.kind === 'fault')!;
    expect(fault.data).toMatchObject({ va: '0x1a2000', why: 'notPresent', err: '0x4' });
  });

  it('arm64: SVC #0 with X8 = 64 → EL1, ESR_EL1 = 0x56000000, ERET back to EL0', () => {
    const run = runRings('arm');
    const trap = run.find((x) => x.kind === 'trap')!;
    // 0x400680 + 4 instructions × 4 bytes = 0x400690 is the SVC; it returns to 0x400694.
    expect(regs(trap)).toMatchObject({ 'PSTATE.EL': '1 (EL1)', X8: '64', ELR_EL1: '0x400694', ESR_EL1: '0x56000000 (SVC64)', PC: 'VBAR_EL1 + 0x400' });
    expect(regs(run.find((x) => x.kind === 'return')!)).toMatchObject({ 'PSTATE.EL': '0 (EL0)', PC: '0x400694', X0: '6' });
    // arm64 addresses, not x86 ones: the kernel image is in the upper half that TTBR1_EL1 maps.
    expect(run[0].state.tables.A.map((p) => p.va.toString(16))).toEqual(['400000', '411000', 'fffff2a1c000', 'ffff800080000000']);
  });

  it('arm64 is a Linux-only story here; every run is deterministic', () => {
    expect(storiesFor('windows')).not.toContain('arm');
    for (const s of storiesFor('linux')) for (const os of ['linux', 'windows'] as const) expect(runRings(s, os)).toEqual(runRings(s, os));
  });
});
