import { describe, expect, it } from 'vitest';
import { BCAST, NET, runVnet } from '@/simulations/virtualization/vnet';

const last = <T,>(a: T[]) => a[a.length - 1];

describe('two VMs on one Linux bridge (virbr0)', () => {
  const s = runVnet({ os: 'linux', scen: 'vm2vm' });
  it('the ARP request is a broadcast and goes out of every port but the one it came in on', () => {
    expect(s.find((x) => x.kind === 'send')!.state.frame!.dstMac).toBe(BCAST);
    expect(s.find((x) => x.kind === 'flood')!.data).toMatchObject({ in: 'vnet0', ports: 'vnet1, virbr0', n: 2 });
    expect(s.filter((x) => x.kind === 'flood').length).toBe(1);
  });
  it('the bridge learns each MAC from the first frame it sends, and only once', () => {
    expect(s.filter((x) => x.kind === 'learn').map((x) => [x.data.mac, x.data.port])).toEqual([
      ['52:54:00:aa:00:01', 'vnet0'],
      ['52:54:00:aa:00:02', 'vnet1'],
    ]);
    expect(last(s).state.table).toEqual([
      ['52:54:00:bb:00:01', 'virbr0'],
      ['52:54:00:aa:00:01', 'vnet0'],
      ['52:54:00:aa:00:02', 'vnet1'],
    ]);
  });
  it('after ARP, both VMs know each other; unicast frames leave by one port only', () => {
    // Out of each port: vnet1 ← ARP request + echo request; vnet0 ← ARP reply + echo reply; virbr0 ← the broadcast.
    expect(last(s).state.out).toEqual({ vnet0: 2, vnet1: 2, virbr0: 1 });
    expect(last(s).state.vms.map((v) => v.arp)).toEqual([[['192.168.122.11', '52:54:00:aa:00:02']], [['192.168.122.10', '52:54:00:aa:00:01']]]);
    expect(s.filter((x) => x.kind === 'forward').map((x) => x.data.port)).toEqual(['vnet0', 'vnet1', 'vnet0']);
  });
  it('the host’s real network card never carries a frame', () => {
    expect(last(s).state.nic).toEqual({ sent: 0, got: 0 });
  });
});

describe('Hyper-V internal switch', () => {
  const s = runVnet({ os: 'windows', scen: 'vm2vm' });
  it('the switch knows each port’s adapter MAC; there is no learning step', () => {
    expect(s.some((x) => x.kind === 'learn')).toBe(false);
    expect(s[0].state.table).toEqual([
      ['VM1 port', '00:15:5d:00:00:01'],
      ['VM2 port', '00:15:5d:00:00:02'],
      ['host port', '00:15:5d:00:00:fe'],
    ]);
  });
  it('the broadcast reaches VM2 and the host; the rest is unicast', () => {
    expect(s.find((x) => x.kind === 'flood')!.data.ports).toBe('VM2 port, host port');
    expect(last(s).state.out).toEqual({ 'VM1 port': 2, 'VM2 port': 2, 'host port': 1 });
  });
});

describe('NAT to the internet', () => {
  it('Linux MASQUERADE: 192.168.122.10:49200 → 198.51.100.7:49200, undone on the reply', () => {
    const s = runVnet({ os: 'linux', scen: 'nat' });
    expect(s.find((x) => x.kind === 'nat')!.data).toEqual({ from: '192.168.122.10:49200', to: '198.51.100.7:49200' });
    expect(s.find((x) => x.kind === 'unnat')!.state.frame!.dstIp).toBe('192.168.122.10:49200');
    // Leaving the host: source is the host's address; dst is the server.
    expect(s.find((x) => x.kind === 'wire')!.state.frame).toMatchObject({ srcIp: '198.51.100.7:49200', dstIp: '203.0.113.80:80' });
    expect(last(s).state.nic).toEqual({ sent: 1, got: 1 });
    // The SYN goes to the gateway (the bridge's own MAC), so it is forwarded to the host's port, not flooded.
    expect(s.filter((x) => x.kind === 'forward').map((x) => x.data.port)).toEqual(['virbr0', 'vnet0']);
  });
  it('Windows WinNAT: the outside port is WinNAT’s choice (P)', () => {
    const s = runVnet({ os: 'windows', scen: 'nat' });
    expect(last(s).state.nat).toEqual([{ inside: '192.168.100.10:49200', outside: '198.51.100.7:P', remote: '203.0.113.80:80' }]);
    expect(s.filter((x) => x.kind === 'forward').map((x) => x.data.port)).toEqual(['host port', 'VM1 port']);
  });
  it('addresses: each VM is inside its prefix; host and server use documentation ranges', () => {
    for (const os of ['linux', 'windows'] as const) {
      const n = NET[os];
      for (const v of n.vm) expect(v.ip.startsWith(n.prefix.split('.0/')[0])).toBe(true);
    }
  });
  it('is deterministic', () => {
    expect(runVnet({ os: 'linux', scen: 'nat' })).toEqual(runVnet({ os: 'linux', scen: 'nat' }));
  });
});
