/**
 * Two virtual machines on one host, joined by a software switch; and one VM reaching the internet through NAT.
 *
 *  Linux (QEMU/KVM with libvirt's default network): each VM's virtio-net card is backed by a tap device on the
 *    host (vnet0, vnet1), and the taps are ports of the Linux bridge virbr0, whose own IP 192.168.122.1 is the
 *    VMs' gateway. The bridge learns which MAC is behind which port from the source MAC of each frame it gets
 *    (its forwarding database, `bridge fdb`). Broadcast frames go out of every port except the one they came in
 *    on. Traffic to the outside is routed by the host (net.ipv4.ip_forward = 1) and source-NATed by the
 *    iptables/nftables MASQUERADE rule libvirt adds; conntrack remembers the mapping and undoes it on replies.
 *    MASQUERADE keeps the source port when it is free, as here.
 *  Windows (Hyper-V): each VM's network adapter (netvsc in the guest) talks over VMBus to a port of the Hyper-V
 *    virtual switch in the host (vmswitch.sys). With an internal switch the host has its own adapter on it,
 *    "vEthernet (NATSwitch)", 192.168.100.1. Each switch port has one VM adapter with its own MAC. Broadcasts go
 *    to every other port. WinNAT (New-NetNat) translates the internal prefix to the host's address; which
 *    outside port it uses is its own choice, shown here as P.
 *
 * Addresses come from the documentation ranges (RFC 5737) for the host and the server. The bridge's own MAC is a
 * permanent entry of its forwarding database from the start.
 */

export type VnOs = "linux" | "windows";
export type VnScen = "vm2vm" | "nat";
export interface VnConfig {
  os: VnOs;
  scen: VnScen;
}
export type Field = [string, string];
export interface VnFrame {
  srcMac: string;
  dstMac: string;
  what: string;
  srcIp: string;
  dstIp: string;
}
export interface VnVm {
  name: string;
  ip: string;
  mac: string;
  arp: Field[];
}
export interface VnState {
  vms: VnVm[];
  /** Linux: learned MAC → port; Windows: the switch's ports and the MAC of the adapter on each. */
  table: Field[];
  nat: Array<{ inside: string; outside: string; remote: string }>;
  frame: VnFrame | null;
  /** Frames sent out of each switch port so far. */
  out: Record<string, number>;
  /** Frames on the host's real network card. */
  nic: { sent: number; got: number };
  at: "vm1" | "vm2" | "switch" | "host" | "nic" | null;
}
export type VnKind = "start" | "send" | "learn" | "flood" | "forward" | "recv" | "route" | "nat" | "wire" | "in" | "unnat" | "done";
export interface VnStep {
  kind: VnKind;
  data: Record<string, string | number>;
  state: VnState;
}

export const BCAST = "ff:ff:ff:ff:ff:ff";
export const SERVER = { ip: "203.0.113.80", port: 80 };
export const HOST_IP = "198.51.100.7";
export const SRC_PORT = 49200;
export const NET = {
  linux: {
    sw: "virbr0",
    ports: ["vnet0", "vnet1", "virbr0"] as const,
    prefix: "192.168.122.0/24",
    gw: "192.168.122.1",
    gwMac: "52:54:00:bb:00:01",
    vm: [
      { name: "VM1", ip: "192.168.122.10", mac: "52:54:00:aa:00:01" },
      { name: "VM2", ip: "192.168.122.11", mac: "52:54:00:aa:00:02" },
    ],
  },
  windows: {
    sw: "NATSwitch",
    ports: ["VM1 port", "VM2 port", "host port"] as const,
    prefix: "192.168.100.0/24",
    gw: "192.168.100.1",
    gwMac: "00:15:5d:00:00:fe",
    vm: [
      { name: "VM1", ip: "192.168.100.10", mac: "00:15:5d:00:00:01" },
      { name: "VM2", ip: "192.168.100.11", mac: "00:15:5d:00:00:02" },
    ],
  },
} as const;

export function runVnet(cfg: VnConfig): VnStep[] {
  const n = NET[cfg.os];
  const linux = cfg.os === "linux";
  const [p1, p2, ph] = n.ports;
  const portOf = (mac: string) => (mac === n.vm[0].mac ? p1 : mac === n.vm[1].mac ? p2 : ph);
  const steps: VnStep[] = [];
  const st: VnState = {
    vms: n.vm.map((v) => ({ ...v, arp: [] })),
    table: linux ? [[n.gwMac, ph]] : [[p1, n.vm[0].mac], [p2, n.vm[1].mac], [ph, n.gwMac]],
    nat: [],
    frame: null,
    out: Object.fromEntries(n.ports.map((p) => [p, 0])),
    nic: { sent: 0, got: 0 },
    at: null,
  };
  const push = (kind: VnKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as VnState });

  /** One frame through the switch: in at `inPort`, then learn (Linux), then forward or flood. */
  const through = (inPort: string) => {
    const f = st.frame!;
    st.at = "switch";
    if (linux && !st.table.some(([m]) => m === f.srcMac)) {
      st.table.push([f.srcMac, inPort]);
      push("learn", { mac: f.srcMac, port: inPort });
    }
    if (f.dstMac === BCAST) {
      const outs = n.ports.filter((p) => p !== inPort);
      outs.forEach((p) => st.out[p]++);
      push("flood", { in: inPort, ports: outs.join(", "), n: outs.length });
      return;
    }
    const known = linux ? st.table.find(([m]) => m === f.dstMac) : st.table.find(([, m]) => m === f.dstMac);
    const to = known ? (linux ? known[1] : known[0]) : portOf(f.dstMac);
    st.out[to]++;
    push("forward", { in: inPort, port: to, mac: f.dstMac });
  };
  const vmSend = (i: 0 | 1, f: VnFrame) => {
    st.frame = f;
    st.at = i === 0 ? "vm1" : "vm2";
    push("send", { vm: n.vm[i].name, what: f.what, port: i === 0 ? p1 : p2 });
    through(i === 0 ? p1 : p2);
  };
  const recv = (i: 0 | 1, learn?: Field) => {
    st.at = i === 0 ? "vm1" : "vm2";
    if (learn) st.vms[i].arp.push(learn);
    push("recv", { vm: n.vm[i].name, what: st.frame!.what, learned: learn ? `${learn[0]} → ${learn[1]}` : "" });
  };

  push("start", {});
  if (cfg.scen === "vm2vm") {
    const [a, b] = n.vm;
    vmSend(0, { srcMac: a.mac, dstMac: BCAST, what: `ARP: who has ${b.ip}?`, srcIp: a.ip, dstIp: b.ip });
    recv(1, [a.ip, a.mac]);
    vmSend(1, { srcMac: b.mac, dstMac: a.mac, what: `ARP: ${b.ip} is at ${b.mac}`, srcIp: b.ip, dstIp: a.ip });
    recv(0, [b.ip, b.mac]);
    vmSend(0, { srcMac: a.mac, dstMac: b.mac, what: "ping: echo request", srcIp: a.ip, dstIp: b.ip });
    recv(1);
    vmSend(1, { srcMac: b.mac, dstMac: a.mac, what: "ping: echo reply", srcIp: b.ip, dstIp: a.ip });
    recv(0);
    st.frame = null;
    st.at = null;
    push("done", { bcast: 1, nic: st.nic.sent + st.nic.got });
    return steps;
  }

  // ---- NAT: VM1 opens a TCP connection to a server on the internet ----
  const a = n.vm[0];
  st.vms[0].arp.push([n.gw, n.gwMac]);
  const inside = `${a.ip}:${SRC_PORT}`;
  const remote = `${SERVER.ip}:${SERVER.port}`;
  const outsidePort = linux ? String(SRC_PORT) : "P";
  const outside = `${HOST_IP}:${outsidePort}`;
  vmSend(0, { srcMac: a.mac, dstMac: n.gwMac, what: "TCP SYN", srcIp: inside, dstIp: remote });
  st.at = "host";
  push("route", { dst: SERVER.ip, gw: n.gw });
  st.nat.push({ inside, outside, remote });
  st.frame = { srcMac: "host NIC", dstMac: "router", what: "TCP SYN", srcIp: outside, dstIp: remote };
  push("nat", { from: inside, to: outside });
  st.at = "nic";
  st.nic.sent++;
  push("wire", {});
  st.frame = { srcMac: "router", dstMac: "host NIC", what: "TCP SYN-ACK", srcIp: remote, dstIp: outside };
  st.nic.got++;
  push("in", { from: remote, to: outside });
  st.at = "host";
  st.frame = { srcMac: n.gwMac, dstMac: a.mac, what: "TCP SYN-ACK", srcIp: remote, dstIp: inside };
  push("unnat", { from: outside, to: inside });
  through(ph);
  recv(0);
  st.frame = null;
  st.at = null;
  push("done", { nic: st.nic.sent + st.nic.got });
  return steps;
}
