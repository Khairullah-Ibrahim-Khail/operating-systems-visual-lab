import { describe, expect, it } from 'vitest';
import { GUEST, NEW_CR3, V_TECHS, popekGoldberg, runVcpu } from '@/simulations/virtualization/vcpu';

const last = (s: ReturnType<typeof runVcpu>) => s[s.length - 1].state;
const kinds = (s: ReturnType<typeof runVcpu>) => s.map((x) => x.kind);

describe('Popek–Goldberg on this instruction set', () => {
  it('POPF is the one sensitive instruction that is not privileged (Robin & Irvine 2000)', () => {
    expect(popekGoldberg(GUEST)).toEqual({ ok: false, bad: ['popf'] });
  });
  it('with POPF made privileged, the condition would hold', () => {
    expect(popekGoldberg(GUEST.map((i) => ({ ...i, privileged: i.privileged || i.id === 'popf' }))).ok).toBe(true);
  });
});

describe('classic trap-and-emulate (guest kernel in ring 1)', () => {
  const s = runVcpu({ tech: 'trap', host: 'linux' });
  it('cli, mov cr3, out and hlt each fault with #GP: 4 traps', () => {
    expect(s.filter((x) => x.kind === 'trap').map((x) => [x.data.instr, x.data.vector])).toEqual([
      ['cli', '#GP'],
      ['cr3', '#GP'],
      ['out', '#GP'],
      ['hlt', '#GP'],
    ]);
    expect(last(s).traps).toBe(4);
  });
  it('popf neither faults nor sets IF: the guest is left with interrupts off', () => {
    expect(s.find((x) => x.kind === 'silent')!.data.instr).toBe('popf');
    expect(last(s).guestIF).toBe(0);
    expect(last(s).wrong).toBe(true);
  });
});

describe('the techniques that fix it', () => {
  for (const tech of ['bt', 'para', 'hw'] as const) {
    it(`${tech}: the guest ends with IF = 1, CR3 = 0x356000 and "A" on the serial port`, () => {
      const st = last(runVcpu({ tech, host: 'linux' }));
      expect([st.guestIF, st.guestCr3, st.serial, st.wrong]).toEqual([1, NEW_CR3, 'A', false]);
    });
  }
  it('binary translation: one translation, 3 calls into the VMM, no traps', () => {
    const st = last(runVcpu({ tech: 'bt', host: 'linux' }));
    expect([st.vmmCalls, st.traps]).toEqual([3, 0]);
    expect(kinds(runVcpu({ tech: 'bt', host: 'linux' })).filter((k) => k === 'translate')).toHaveLength(1);
  });
  it('Xen paravirtualization: 3 hypercalls; cli and popf only touch the shared page', () => {
    const s = runVcpu({ tech: 'para', host: 'linux' });
    expect(s.filter((x) => x.kind === 'hypercall').map((x) => x.data.call)).toEqual(['mmuext_op (NEW_BASEPTR)', 'console_io (write)', 'sched_op (block)']);
    expect(s.filter((x) => x.kind === 'shared').map((x) => [x.data.instr, x.data.mask])).toEqual([
      ['cli', 1],
      ['popf', 0],
    ]);
  });
  it('VT-x with EPT: only out and hlt exit, with basic exit reasons 30 and 12', () => {
    const s = runVcpu({ tech: 'hw', host: 'linux' });
    expect(s.filter((x) => x.kind === 'exit').map((x) => [x.data.instr, x.data.reason])).toEqual([
      ['out', 30],
      ['hlt', 12],
    ]);
    expect(s.filter((x) => x.kind === 'native').map((x) => x.data.instr)).toEqual(['add', 'cli', 'cr3', 'popf']);
  });
  it('the port write is emulated by QEMU on Linux (KVM) and by vmwp.exe on Windows (Hyper-V)', () => {
    expect(runVcpu({ tech: 'hw', host: 'linux' }).find((x) => x.kind === 'user')!.data.who).toBe('QEMU');
    expect(runVcpu({ tech: 'hw', host: 'windows' }).find((x) => x.kind === 'user')!.data.who).toBe('vmwp.exe');
  });
});

describe('every run', () => {
  it('is deterministic, starts and ends in the guest kernel, and leaves VT-x in non-root mode', () => {
    for (const tech of V_TECHS)
      for (const host of ['linux', 'windows'] as const) {
        const a = runVcpu({ tech, host });
        expect(a).toEqual(runVcpu({ tech, host }));
        expect(last(a).level).toBe('kernel');
        if (tech === 'hw') expect(last(a).vmx).toBe('nonroot');
      }
  });
});
