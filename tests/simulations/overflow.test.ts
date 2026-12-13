import { describe, expect, it } from 'vitest';
import { frameOf, inputOf, runOverflow, STACK_FIXED, type Protections } from '@/simulations/security/overflow';

const P = (canary = false, nx = false, aslr = false): Protections => ({ canary, nx, aslr });
const last = (s: ReturnType<typeof runOverflow>) => s[s.length - 1];
const kinds = (s: ReturnType<typeof runOverflow>) => s.map((x) => x.kind);

describe('the frame of greet()', () => {
  it('without a canary: name[16] at RBP-0x10, saved RBP at RBP, return address at RBP+8', () => {
    const f = frameOf(STACK_FIXED, false);
    expect(f.map((s) => [s.role, s.addr.toString(16)])).toEqual([
      ['buf0', '7fffffffe3d0'],
      ['buf8', '7fffffffe3d8'],
      ['rbp', '7fffffffe3e0'],
      ['ret', '7fffffffe3e8'],
    ]);
  });
  it('with a canary: it sits between name[] and the saved RBP', () => {
    expect(frameOf(STACK_FIXED, true).map((s) => s.role)).toEqual(['buf0', 'buf8', 'canary', 'rbp', 'ret']);
    expect(frameOf(STACK_FIXED, true)[0].addr).toBe(STACK_FIXED - 0x18);
  });
  it('the attack fills every slot up to and including the return address', () => {
    expect(inputOf('attack', false).length).toBe(frameOf(STACK_FIXED, false).length);
    expect(inputOf('attack', true).length).toBe(frameOf(STACK_FIXED, true).length);
    expect(inputOf('attack', false).at(-1)!.text).toBe('0x7fffffffe3d0');
  });
});

describe('outcomes', () => {
  it('a short name: greet returns to main', () => {
    const run = runOverflow('normal', P(true, true, true));
    expect(kinds(run)).toEqual(['start', 'call', 'prologue', 'copy', 'check', 'ret', 'returned', 'done']);
    expect(last(run).state.out).toBe('Hello, alice');
    expect(last(run).state.end).toBeNull();
  });
  it('no defences: RET jumps into the buffer and the attacker’s code runs', () => {
    const run = runOverflow('attack', P());
    const ret = run.find((x) => x.kind === 'ret')!;
    expect(ret.data.to).toBe('0x7fffffffe3d0');
    expect(last(run).data.result).toBe('hijacked');
    expect(run.some((x) => x.kind === 'hijack')).toBe(true);
  });
  it('canary: the epilogue finds AAAAAAAA instead of the canary and stops before RET', () => {
    const run = runOverflow('attack', P(true));
    const check = run.find((x) => x.kind === 'check')!;
    expect(check.data).toMatchObject({ ok: 0, found: 'AAAAAAAA' });
    expect(run.some((x) => x.kind === 'ret')).toBe(false);
    expect(last(run).state.end).toBe('*** stack smashing detected ***: terminated');
    expect(last(runOverflow('attack', P(true), 'windows')).state.end).toBe('0xC0000409 STATUS_STACK_BUFFER_OVERRUN');
  });
  it('NX: RET reaches the stack, but fetching code there is a page fault (error 0x15)', () => {
    const run = runOverflow('attack', P(false, true));
    expect(run.find((x) => x.kind === 'fault')!.data).toMatchObject({ why: 'nx', va: '0x7fffffffe3d0', err: '0x15' });
    expect(last(runOverflow('attack', P(false, true), 'windows')).state.end).toBe('0xC0000005 STATUS_ACCESS_VIOLATION');
  });
  it('ASLR: the stack moved, the old address has no page (error 0x14)', () => {
    const run = runOverflow('attack', P(false, false, true));
    expect(run.find((x) => x.kind === 'fault')!.data).toMatchObject({ why: 'unmapped', err: '0x14' });
    expect(run.find((x) => x.kind === 'prologue')!.data.rbp).toBe('0x7ffd5f3e0c40');
  });
  it('is deterministic', () => {
    for (const c of [false, true]) for (const n of [false, true]) for (const a of [false, true]) expect(runOverflow('attack', P(c, n, a))).toEqual(runOverflow('attack', P(c, n, a)));
  });
  it('the saved frame pointer belongs to the same stack as the frame (ASLR moves both)', () => {
    // main's frame is 0x30 above greet's: 0x7fffffffe3e0 + 0x30 = 0x7fffffffe410; 0x7ffd5f3e0c40 + 0x30 = 0x7ffd5f3e0c70.
    const fixed = runOverflow('normal', { canary: false, nx: false, aslr: false });
    const moved = runOverflow('normal', { canary: false, nx: false, aslr: true });
    expect(fixed[0].state.slots.find((s) => s.role === 'rbp')!.value).toBe('0x7fffffffe410');
    expect(moved[0].state.slots.find((s) => s.role === 'rbp')!.value).toBe('0x7ffd5f3e0c70');
  });
});

describe('Windows x64 (MSVC): no frame pointer, its own addresses', () => {
  it('sub rsp, 0x38: name[16] at RSP+0x20, the /GS cookie (or padding) at RSP+0x30, the return address at RSP+0x38', () => {
    // base 0x14fe50 is RSP+0x30, so RSP = 0x14fe20 and name[] starts at 0x14fe40.
    expect(frameOf(0x14fe50, true, 'windows').map((s) => [s.role, s.addr.toString(16)])).toEqual([
      ['buf0', '14fe40'],
      ['buf8', '14fe48'],
      ['canary', '14fe50'],
      ['ret', '14fe58'],
    ]);
    expect(frameOf(0x14fe50, false, 'windows').map((s) => s.role)).toEqual(['buf0', 'buf8', 'pad', 'ret']);
  });
  it('no defences: RET jumps to name[] at 0x14fe40; the return to main is in the EXE at 0x140000000+', () => {
    const run = runOverflow('attack', P(), 'windows');
    expect(run.find((x) => x.kind === 'call')!.data.ret).toBe('0x14000109a');
    expect(run.find((x) => x.kind === 'ret')!.data.to).toBe('0x14fe40');
    expect(last(run).data.result).toBe('hijacked');
  });
  it('the cookie check runs before RET; DEP faults on the stack; ASLR moves the EXE and the stack', () => {
    expect(runOverflow('attack', P(true), 'windows').find((x) => x.kind === 'check')!.data).toMatchObject({ ok: 0, found: 'AAAAAAAA' });
    expect(runOverflow('attack', P(false, true), 'windows').find((x) => x.kind === 'fault')!.data).toMatchObject({ why: 'nx', va: '0x14fe40', err: '0x15' });
    const moved = runOverflow('normal', P(false, false, true), 'windows');
    expect(moved.find((x) => x.kind === 'call')!.data.ret).toBe('0x7ff6a1b2109a');
    expect(last(moved).data.result).toBe('normal');
    expect(runOverflow('attack', P(false, false, true), 'windows').find((x) => x.kind === 'fault')!.data.why).toBe('unmapped');
  });
});
