/**
 * Where in its lab each topic is simulated: the query string that opens the right mode,
 * subtopic, algorithm or OS. A topic without an entry opens its lab at the start.
 */
const MEMORY: Record<string, string> = {
  "m03-process-definition": "mode=share",
  "m02-memory-hierarchy": "mode=basics&sub=hierarchy",
  "m02-cache-levels": "mode=basics&sub=hierarchy",
  "m02-ram-rom": "mode=basics&sub=hierarchy",
  "m02-secondary-storage": "mode=basics&sub=hierarchy",
  // Module 8 — memory management
  "m08-logical-addresses": "mode=basics&sub=vmbasics",
  "m08-physical-addresses": "mode=translate",
  "m08-address-binding": "mode=binding&sub=binding",
  "m08-compile-time-binding": "mode=binding&sub=binding",
  "m08-load-time-binding": "mode=binding&sub=binding&step=4",
  "m08-execution-time-binding": "mode=binding&sub=binding&step=5",
  "m08-relocation": "mode=binding&sub=protection",
  "m08-protection": "mode=binding&sub=protection",
  "m08-paging": "mode=translate",
  "m08-page-tables": "mode=translate",
  "m08-multilevel-page-tables": "mode=ptables&sub=multilevel",
  "m08-hashed-page-tables": "mode=ptables&sub=hashed",
  "m08-inverted-page-tables": "mode=ptables&sub=inverted",
  "m08-segmentation": "mode=binding&sub=segmentation",
  "m08-segmentation-paging": "mode=binding&sub=segmentation",
  "m08-swapping": "mode=binding&sub=swapping",
  "m08-buddy-slab": "mode=kalloc",
  // Module 9 — virtual memory
  "m09-fundamentals": "mode=basics&sub=vmbasics",
  "m09-demand-paging": "mode=translate",
  "m09-page-faults": "mode=translate&step=5",
  "m09-page-fault-handling": "mode=translate&step=5",
  "m09-copy-on-write": "mode=share",
  "m09-memory-mapped-files": "mode=share&step=12",
  "m09-page-replacement": "mode=replace&rc=linux",
  "m09-fifo": "mode=replace&rc=theory&algo=fifo",
  "m09-optimal": "mode=replace&rc=theory&algo=opt",
  "m09-lru": "mode=replace&rc=theory&algo=lru",
  "m09-second-chance": "mode=replace&rc=theory&algo=clock",
  "m09-clock": "mode=replace&rc=theory&algo=clock",
  "m09-lfu": "mode=replace&rc=theory&algo=lfu",
  "m09-mfu": "mode=replace&rc=theory&algo=mfu",
  "m09-beladys-anomaly":
    "mode=replace&rc=theory&algo=fifo&preset=belady&frames=4",
};

/** Every CPU-scheduling topic now opens the 3D scheduling lab (SCHEDULING below). */
const CPU: Record<string, string> = {};

const SCHEDULING: Record<string, string> = {
  // Two cores, per-core run queues: an idle core pulls a waiting process from the busy one.
  "m04-multiprocessor-scheduling": "os=textbook&algo=rr&preset=convoy&cpus=2&at=migrate",
  "m03-ready-queue": "os=textbook&algo=fcfs&preset=stallings&at=arrival",
  "m03-process-queues": "os=textbook&algo=rr&preset=io-mix&at=block",
  "m03-waiting-queue": "os=textbook&algo=rr&preset=io-mix&at=block",
  "m03-process-scheduling": "os=textbook&algo=rr&preset=io-mix",
  "m03-device-queues": "os=textbook&algo=rr&preset=io-mix&at=block",
  "m03-short-term-scheduler": "os=textbook&algo=rr&preset=rr-textbook&at=select",
  "m04-fundamentals": "os=textbook&algo=fcfs&preset=stallings",
  "m04-preemptive": "os=textbook&algo=srtf&preset=srtf-textbook&at=preempt",
  "m04-non-preemptive": "os=textbook&algo=sjf&preset=srtf-textbook&at=select",
  "m04-fcfs": "os=textbook&algo=fcfs&preset=convoy",
  "m04-sjf": "os=textbook&algo=sjf&preset=sjf-textbook&at=select",
  "m04-srtf": "os=textbook&algo=srtf&preset=srtf-textbook&at=preempt",
  "m04-priority": "os=textbook&algo=priority-np&preset=priority-textbook&at=select",
  "m04-round-robin": "os=textbook&algo=rr&preset=rr-textbook&at=timer",
  "m04-mlq": "os=textbook&algo=mlq&preset=mlq",
  "m04-mlfq": "os=textbook&algo=mlfq&preset=mlfq",
  "m04-hrrn": "os=textbook&algo=hrrn&preset=stallings&at=select",
  "m04-dispatcher": "os=textbook&algo=rr&preset=switch-cost&at=switch",
  "m04-starvation": "os=textbook&algo=priority-p&preset=starvation",
  "m04-aging": "os=textbook&algo=priority-p&preset=starvation&aging=2",
  "m04-fair-share": "os=textbook&algo=lottery&preset=lottery",
  "m17-scheduling": "os=linux&algo=eevdf&preset=linux-desktop&at=select",
  "m04-criteria": "os=textbook&view=measures&algo=sjf&preset=sjf-textbook&metric=waiting&at=end",
  "m04-cpu-utilization": "os=textbook&view=measures&algo=rr&preset=io-mix&metric=utilization&at=end",
  "m04-throughput": "os=textbook&view=measures&algo=sjf&preset=sjf-textbook&metric=throughput&at=end",
  "m04-turnaround-time": "os=textbook&view=measures&algo=fcfs&preset=convoy&metric=turnaround&at=end",
  "m04-waiting-time": "os=textbook&view=measures&algo=fcfs&preset=convoy&metric=waiting&at=end",
  "m04-response-time": "os=textbook&view=measures&algo=rr&preset=rr-textbook&metric=response&at=end",
  "m04-arrival-time": "os=textbook&view=measures&algo=fcfs&preset=stallings&metric=arrival&at=end",
  "m04-burst-time": "os=textbook&view=measures&algo=sjf&preset=sjf-textbook&metric=burst&at=end",
  "m04-completion-time": "os=textbook&view=measures&algo=fcfs&preset=stallings&metric=completion&at=end",
  "m04-dispatch-latency": "os=textbook&view=measures&algo=rr&preset=switch-cost&metric=latency&at=end",
};

const REALTIME: Record<string, string> = {
  "m04-realtime-fundamentals": "preset=rms-ok",
  "m04-rms": "algo=rms&preset=rms-ok&at=preempt",
  "m04-edf": "algo=edf&preset=rms-fails&at=preempt",
  "m16-tasks-deadlines": "preset=rms-ok&at=complete",
  "m16-periodic": "preset=harmonic&at=release",
  "m16-rt-scheduling": "algo=rms&preset=rms-fails&at=miss",
  "m16-rms": "algo=rms&preset=above-bound",
  "m16-edf": "algo=edf&preset=rms-fails",
  "m16-response-time-analysis": "algo=rms&preset=rms-ok",
};

/** Process lab: each topic opens its scenario at the event that shows it (`at` = first step of that kind). */
const PROCESS: Record<string, string> = {
  "m03-program-vs-process": "scenario=fork-exec-wait&at=exec",
  "m03-process-states": "scenario=five-state&at=block",
  "m03-five-state-model": "scenario=five-state",
  "m03-seven-state-model": "scenario=seven-state&at=swapOut",
  "m03-creation": "scenario=create-wait&at=create",
  "m03-termination": "scenario=fork-exec-wait&at=exit",
  "m03-suspension": "scenario=seven-state&at=swapOut",
  "m03-resumption": "scenario=seven-state&at=swapIn",
  "m03-pcb": "scenario=fork-exec-wait&at=fork",
  "m03-long-term-scheduler": "scenario=five-state&at=admit",
  "m03-medium-term-scheduler": "scenario=seven-state&at=swapOut",
  "m03-process-hierarchy": "scenario=fork-twice",
  "m03-parent-child": "scenario=fork-exec-wait&at=wait",
  "m03-fork-exec": "scenario=fork-exec-wait&at=fork",
  "m03-zombie": "scenario=zombie&at=exit",
  "m03-orphan": "scenario=orphan&at=reparent",
};

const IPC: Record<string, string> = {
  "m03-ipc": "scenario=message-passing",
  "m03-shared-memory": "scenario=shared-memory",
  "m03-message-passing": "scenario=message-passing",
  "m03-pipes": "scenario=pipe",
  "m03-named-pipes": "scenario=fifo",
  "m03-signals": "scenario=signals",
  "m03-sockets": "scenario=socket",
};

const SYNC: Record<string, string> = {
  "m05-thread-synchronization": "scenario=race",
  "m06-race-conditions": "scenario=race",
  "m06-critical-section": "scenario=race",
  "m06-mutual-exclusion": "scenario=mutex&at=block",
  "m06-progress": "scenario=peterson&at=spin",
  "m06-bounded-waiting": "scenario=peterson&at=spin",
  "m06-peterson": "scenario=peterson",
  "m06-mutex": "scenario=mutex&at=block",
  "m06-spinlocks": "scenario=spinlock&at=spin",
  "m06-semaphores": "scenario=semaphore&at=block",
  "m06-binary-semaphores": "scenario=binary-semaphore&at=block",
  "m06-counting-semaphores": "scenario=semaphore&at=wake",
  "m06-monitors": "scenario=condvar&at=block",
  "m06-condition-variables": "scenario=condvar&at=wake",
  "m06-atomic-operations": "scenario=cas&at=retry",
  "m06-test-and-set": "scenario=spinlock&at=spin",
  "m06-compare-and-swap": "scenario=cas&at=retry",
  "m06-producer-consumer": "scenario=producer-consumer",
  "m06-dining-philosophers": "scenario=philosophers&at=deadlock",
  "m06-readers-writers": "scenario=readers-writers&at=block",
  "m06-sleeping-barber": "scenario=barber",
};

const ACCESS: Record<string, string> = {
  "m10-indexed-access": "method=index&at=searchIndex",
};

const BACKUP: Record<string, string> = {
  "m10-recovery": "scheme=incremental&at=restoreSet",
};

const NAMES: Record<string, string> = {
  "m10-directory-structures": "scenario=tree&at=readDir",
  "m10-single-level": "scenario=single&at=clash",
  "m10-two-level": "scenario=two&at=found",
  "m10-general-graph": "scenario=gc&at=gcFree",
  "m10-mounting": "scenario=mount&at=mountCross",
};

const CRASH: Record<string, string> = {
  "m10-journaling": "mode=ordered&cut=5&at=replay",
  "m10-consistency": "mode=none&cut=2&at=fsckFix",
};

const ALLOC: Record<string, string> = {
  "m10-contiguous-allocation": "scenario=holes&method=contiguous&at=noSpace",
  "m10-linked-allocation": "scenario=reach&method=linked&at=readPointer",
  "m10-free-lists": "scenario=churn&method=linked&free=list&at=takeHead",
};

const IOC: Record<string, string> = {
  "m11-blocking-io": "mode=blocking&at=sleep",
  "m11-non-blocking-io": "mode=nonblocking&at=eagain",
  "m11-synchronous-io": "mode=blocking&at=wake",
  "m11-asynchronous-io": "mode=async&at=kcopy",
};

const BUF: Record<string, string> = {
  "m11-buffering": "mode=double&at=read",
  "m11-caching": "mode=cached&at=hit",
};

const SPOOL: Record<string, string> = {
  "m11-spooling": "scenario=three&mode=spooled&at=jobStart",
  "m11-device-allocation": "scenario=three&mode=dedicated&at=openWait",
  "m11-device-reservation": "scenario=deadlock&mode=dedicated&at=deadlock",
};

const DISK: Record<string, string> = {
  "m12-magnetic-disks": "algo=fcfs&at=start",
  "m12-disk-architecture": "algo=fcfs&at=pick",
  "m12-access-time": "algo=fcfs&at=seek",
  "m12-seek-time": "algo=fcfs&at=seek",
  "m12-rotational-latency": "algo=fcfs&at=rotate",
  "m12-transfer-time": "algo=fcfs&at=transfer",
  "m12-disk-scheduling": "algo=sstf",
  "m12-fcfs": "algo=fcfs",
  "m12-sstf": "algo=sstf",
  "m12-scan": "algo=scan&dir=down",
  "m12-c-scan": "algo=cscan&dir=up",
  "m12-look": "algo=look&dir=down",
  "m12-c-look": "algo=clook&dir=up",
  "m11-io-scheduling": "algo=sstf",
};

const RAID: Record<string, string> = {
  "m12-raid": "level=raid5&at=writeStripe",
  "m12-raid0": "level=raid0&at=lost",
  "m12-raid1": "level=raid1&at=degraded",
  "m12-raid5": "level=raid5&at=updWrite",
  "m12-raid6": "level=raid6&story=two&at=rebuild",
  "m12-raid10": "level=raid10&story=two&at=survive",
  "m12-reliability": "level=raid5&story=two&at=lost",
};

/** SSD lab: the SSD topic opens at the first garbage collection, without TRIM, where the hidden writes show. */
const SSD: Record<string, string> = {
  "m12-ssds": "trim=0&at=gcStart",
};

/** Disk preparation lab: each topic opens its own story at the moment that shows it. */
const PREP: Record<string, string> = {
  "m12-formatting": "story=format&os=linux&at=partTable",
  "m12-bad-blocks": "story=bad&method=spare&at=spare",
  "m12-swap-space": "story=swap&swap=part&at=pageOut",
};

const RINGS: Record<string, string> = {
  "m13-user-kernel-mode": "story=syscall&at=trap",
  "m13-privilege-levels": "story=priv&at=trap",
  "m13-memory-protection": "story=pages&at=fault",
  "m13-process-isolation": "story=isolation&at=switch",
};

const OVERFLOW: Record<string, string> = {
  "m13-buffer-overflow": "input=attack&at=copy",
};

const SANDBOX: Record<string, string> = {
  "m13-sandboxing": "sandbox=1&at=layer&req=key",
  "m13-os-security-mechanisms": "sandbox=1&lsm=selinux&at=log",
};

const AUTH: Record<string, string> = {
  "m13-authentication": "at=compare",
};

const PRIVESC: Record<string, string> = {
  "m13-privilege-escalation": "at=trigger",
};

const ENCRYPTION: Record<string, string> = {
  "m13-encryption": "story=disk&at=round",
};

const HYPERVISOR: Record<string, string> = {
  "m14-fundamentals": "tech=trap&at=silent",
  "m14-hypervisors": "tech=hw&at=exit",
  "m14-full-virtualization": "tech=bt&at=translate",
  "m14-paravirtualization": "tech=para&at=hypercall",
  "m14-hardware-assisted": "tech=hw&at=exit",
};

const CONTAINERS: Record<string, string> = {
  "m14-containers": "scen=isolate&at=ps",
  "m14-container-isolation": "scen=isolate&at=mount",
  "m14-namespaces": "scen=isolate&at=clone",
  "m14-cgroups": "scen=cpu&at=throttle",
};

const VDISK: Record<string, string> = {
  "m14-virtual-storage": "format=qcow2&scen=snapshot&at=cow",
};

const VNET: Record<string, string> = {
  "m14-virtual-networking": "os=linux&scen=vm2vm&at=flood",
};

const VMLIFE: Record<string, string> = {
  "m14-virtual-machines": "os=linux&scen=migrate&dirty=200&at=round",
};

const HVTYPES: Record<string, string> = {
  "m14-type1": "hv=hyperv&at=serve",
  "m14-type2": "hv=vbox&at=emulate",
};

const VMCT: Record<string, string> = {
  "m14-vm-vs-container": "os=linux&at=exec",
};

const CLOUD: Record<string, string> = {
  "m14-cloud-fundamentals": "scen=models&at=hand",
};

const MALWARE: Record<string, string> = {
  "m13-malware": "story=virus&at=check",
  "m13-threats": "story=worm&at=tick",
  "m13-fundamentals": "story=ransom&at=note",
};

const ACCESS_CONTROL: Record<string, string> = {
  "m13-access-control": "story=perm&at=decide",
  "m13-file-permissions": "story=perm&step=5",
  "m13-authorization": "story=dacl&at=decide",
  "m13-acls": "story=acl&at=decide",
  "m13-capabilities": "story=handle&at=useFd",
  "m13-protection-domains": "story=setuid&at=exec",
};
const IOM: Record<string, string> = {
  "m11-io-hardware": "mode=interrupt&at=command",
  "m11-io-software": "mode=interrupt&at=request",
  "m11-device-controllers": "mode=polling&at=ready",
  "m11-device-drivers": "mode=dma&at=command",
  "m11-polling": "mode=polling&at=spin",
  "m11-interrupt-driven-io": "mode=interrupt&at=irq",
  "m11-dma": "mode=dma&at=dmaMove",
  "m11-interrupt-handling": "mode=interrupt&at=irq",
};

const FILESYS: Record<string, string> = {
  "m10-file-concepts": "scenario=read",
  "m10-file-attributes": "scenario=read&at=inodeRead",
  "m10-file-operations": "scenario=read&at=fdOpen",
  "m10-access-methods": "scenario=direct",
  "m10-sequential-access": "scenario=read&at=dataRead",
  "m10-direct-access": "scenario=direct&at=mapBlock",
  "m10-tree": "scenario=read&at=dirScan",
  "m10-acyclic-graph": "scenario=hardlink&at=dirAdd",
  "m10-indexed-allocation": "scenario=direct&at=mapBlock",
  "m10-free-space": "scenario=create&at=allocBlock",
  "m10-bitmaps": "scenario=create&at=allocBlock",
  "m10-fcb": "scenario=read&at=inodeRead",
  "m10-inodes": "scenario=direct&at=mapBlock",
  "m10-permissions": "scenario=perm&at=denied",
  "m10-protection": "scenario=perm&at=denied",
  "m10-hard-links": "scenario=hardlink&at=linkCount",
  "m10-symbolic-links": "scenario=symlink&at=followLink",
};

const DEADLOCK: Record<string, string> = {
  "m07-definition": "scenario=deadlock",
  "m07-necessary-conditions": "scenario=deadlock&at=stall",
  "m07-mutual-exclusion": "scenario=deadlock&at=grant",
  "m07-hold-and-wait": "scenario=deadlock&at=wait",
  "m07-no-preemption": "scenario=preemption&at=preempt",
  "m07-circular-wait": "scenario=deadlock&at=stall",
  "m07-rag": "scenario=cycle-no-deadlock",
  "m07-prevention": "scenario=prevention",
  "m07-avoidance": "scenario=banker-safety",
  "m07-detection": "scenario=deadlock&at=stall",
  "m07-recovery": "scenario=recovery&at=abort",
  "m07-process-termination": "scenario=recovery&at=abort",
  "m07-resource-preemption": "scenario=preemption&at=preempt",
  "m07-wait-for-graph": "scenario=deadlock&at=stall",
  "m07-bankers": "scenario=banker-grant",
  "m07-safe-state": "scenario=banker-safety",
  "m07-unsafe-state": "scenario=banker-deny",
  "m07-safe-sequence": "scenario=banker-safety",
};

const ARCH: Record<string, string> = {
  "m06-memory-barriers": "scenario=reorder",
  "m02-io-controllers": "scenario=nested",
  "m02-dma": "scenario=nested",
  "m02-hardware-organization": "scenario=arith&view=3d",
  "m02-cpu-cores": "scenario=mesi",
  "m02-superscalar-ooo": "scenario=ooo",
  "m02-speculative-execution": "scenario=speculation",
  "m02-smt": "scenario=smt",
  "m02-simd": "scenario=simd",
  "m02-risc-cisc": "scenario=cisc",
  "m02-multicore-architecture": "scenario=mesi",
  "m02-multiprocessor-architecture": "scenario=race",
  "m01-system-calls": "scenario=syscall",
  "m01-user-kernel-mode": "scenario=protection",
  "m01-interrupts": "scenario=nested",
  "m01-syscall-interface": "scenario=syscall",
  "m03-context-switching": "scenario=switch",
  "m02-pipelining": "scenario=raw",
  "m02-data-hazards": "scenario=loaduse",
  "m02-control-hazards": "scenario=branch",
  "m02-structural-hazards": "scenario=struct",
  "m02-cpu-architecture": "scenario=arith",
  "m02-registers": "scenario=arith",
  "m02-program-counter": "scenario=loop",
  "m02-instruction-register": "scenario=arith&step=2",
  "m02-stack-pointer": "scenario=timer",
  "m02-gp-registers": "scenario=arith",
  "m02-alu": "scenario=arith&step=12",
  "m02-control-unit": "scenario=arith&step=3",
  "m02-fetch-decode-execute": "scenario=arith",
  "m02-machine-instructions": "scenario=loop",
  "m02-interrupt-controller": "scenario=nested",
  "m02-timer": "scenario=timer",
  "m02-cache": "scenario=arith",
  "m02-memory-bus": "scenario=arith&step=4",
  "m02-data-bus": "scenario=arith&step=4",
  "m02-address-bus": "scenario=arith&step=4",
  "m02-control-bus": "scenario=arith&step=4",
  "m02-privileged-instructions": "scenario=protection",
  "m02-hardware-protection": "scenario=protection",
};

const THREADS: Record<string, string> = {
  "m05-process-vs-thread": "scenario=one-to-one",
  "m05-thread-lifecycle": "scenario=one-to-one&at=block",
  "m05-user-level-threads": "scenario=many-to-one&at=block",
  "m05-kernel-level-threads": "scenario=one-to-one&at=block",
  "m05-many-to-one": "scenario=many-to-one",
  "m05-one-to-one": "scenario=one-to-one",
  "m05-many-to-many": "scenario=many-to-many&at=block",
  "m05-multithreading": "scenario=one-to-one",
  "m05-thread-pools": "scenario=pool&at=taskDone",
  "m05-thread-creation": "scenario=join",
  "m05-thread-termination": "scenario=join&at=exit",
  "m05-thread-scheduling": "scenario=many-to-many",
  "m05-parallelism-vs-concurrency": "scenario=concurrency&at=preempt",
  "m05-multicore-programming": "scenario=parallelism",
  "m05-thread-local-storage": "scenario=parallelism",
  "m05-thread-libraries": "scenario=join",
};

const BOOT: Record<string, string> = {
  "m01-booting": "scenario=uefi-linux",
  "m01-bios-uefi": "scenario=bios-mbr",
  "m01-bootloaders": "scenario=uefi-linux&step=8&view=config",
  "m01-kernel-init": "scenario=uefi-linux&step=10",
  "m12-boot-blocks": "scenario=bios-mbr&step=4&view=disk",
  "m13-secure-boot": "scenario=secure-boot&step=6",
  "m13-trusted-execution": "scenario=secure-boot&step=6&view=config",
};

/** Address-translation lab: the first page-table read, and the first TLB hit, of the default run. */
const TRANSLATION: Record<string, string> = {
  "m08-address-translation": "step=4",
  "m08-tlb": "step=16",
  "m08-paging": "at=access",
  "m08-page-tables": "at=pteSet",
  "m08-multilevel-page-tables": "at=walk",
};

/**
 * Paging lab: each subtopic opens its algorithm at the moment that shows it (`at` = the first
 * step of that kind in the run), so the links stay right when the run changes.
 */
const CONTIGUOUS: Record<string, string> = {
  "m08-contiguous": "scenario=textbook&fit=first&at=examine",
  "m08-fixed-partitioning": "scenario=fixed&fit=best&at=place",
  "m08-variable-partitioning": "scenario=textbook&fit=first&at=place",
  "m08-first-fit": "scenario=textbook&fit=first&at=examine",
  "m08-best-fit": "scenario=textbook&fit=best&at=examine",
  "m08-worst-fit": "scenario=textbook&fit=worst&at=examine",
  "m08-next-fit": "scenario=textbook&fit=next&at=examine&p=P3",
  "m08-internal-fragmentation": "scenario=fixed&fit=best&at=fail",
  "m08-external-fragmentation": "scenario=fragmentation&fit=first&at=fail",
  "m08-compaction": "scenario=fragmentation&fit=first&at=move",
};

/** Binding lab: each subtopic opens the binding time and the moment that shows it. */
const BINDING: Record<string, string> = {
  // The goals of a memory manager in action: relocation (base register) and protection (limit check).
  "m08-fundamentals": "mode=exec&at=setRegs",
  "m08-logical-addresses": "mode=exec&at=exec",
  "m08-physical-addresses": "mode=compile&at=exec",
  "m08-address-binding": "mode=exec&at=compile",
  "m08-compile-time-binding": "mode=compile&at=compile",
  "m08-load-time-binding": "mode=load&at=patch",
  "m08-execution-time-binding": "mode=exec&at=setRegs",
  "m08-relocation": "mode=exec&at=swapIn",
  "m08-protection": "mode=exec&at=trap",
  "m08-swapping": "mode=exec&at=swapOut",
};

/** Page-table structures lab: each structure at its most telling lookup. */
const PT_STRUCTURES: Record<string, string> = {
  "m08-hashed-page-tables": "table=hashed&at=read&lookup=1",
  "m08-inverted-page-tables": "table=inverted&at=read&lookup=2",
};

const SEGMENTATION: Record<string, string> = {
  "m08-segmentation": "os=textbook",
  "m08-segmentation-paging": "os=linux&at=add&lookup=1",
};

const KERNEL_ALLOC: Record<string, string> = {
  "m08-buddy-slab": "os=linux&at=split",
};

const SHARING: Record<string, string> = {
  "m09-copy-on-write": "scenario=fork&at=protFault",
  "m09-memory-mapped-files": "scenario=mmap&at=majorFault",
};

const THRASHING: Record<string, string> = {
  "m09-locality": "policy=global&n=1&frames=6",
  "m09-working-sets": "policy=ws&n=4&at=trim",
  "m09-thrashing": "policy=global&n=6&at=idle",
  "m09-pff": "policy=pff&n=4&at=grow",
  "m09-frame-allocation": "policy=proportional&n=4&at=fault",
  "m09-global-replacement": "policy=global&n=4&at=fault",
  "m09-local-replacement": "policy=equal&n=4&at=fault",
  "m09-prepaging": "policy=global&n=2&prepage=1&at=readStart",
};

const PAGING: Record<string, string> = {
  "m09-fundamentals": "algo=lru&step=1",
  "m09-demand-paging": "algo=fifo&step=1",
  "m09-page-faults": "algo=fifo&at=fault",
  "m09-page-fault-handling": "algo=fifo&at=readSubmit",
  "m09-page-replacement": "algo=fifo&at=writeBack",
  "m09-fifo": "algo=fifo&at=victim",
  "m09-optimal": "algo=opt&at=victim",
  "m09-lru": "algo=lru&at=victim",
  "m09-second-chance": "algo=second&at=scan",
  "m09-clock": "algo=clock&at=scan",
  "m09-lfu": "algo=lfu&at=victim",
  "m09-mfu": "algo=mfu&at=victim",
  "m09-beladys-anomaly": "algo=fifo&frames=4&refs=1+2+3+4+1+2+5+1+2+3+4+5&at=victim",
};

const LINKS: Record<string, Record<string, string>> = {
  boot: BOOT,
  threads: THREADS,
  "cpu-architecture": ARCH,
  memory: MEMORY,
  "address-translation": TRANSLATION,
  paging: PAGING,
  thrashing: THRASHING,
  sharing: SHARING,
  contiguous: CONTIGUOUS,
  binding: BINDING,
  "pt-structures": PT_STRUCTURES,
  segmentation: SEGMENTATION,
  "kernel-alloc": KERNEL_ALLOC,
  "cpu-scheduling": CPU,
  scheduling: SCHEDULING,
  realtime: REALTIME,
  "process-lifecycle": PROCESS,
  ipc: IPC,
  synchronization: SYNC,
  deadlocks: DEADLOCK,
  "file-system": FILESYS,
  allocation: ALLOC,
  "crash-recovery": CRASH,
  names: NAMES,
  backup: BACKUP,
  "access-methods": ACCESS,
  "io-methods": IOM,
  "io-calls": IOC,
  buffering: BUF,
  spooling: SPOOL,
  disk: DISK,
  raid: RAID,
  ssd: SSD,
  prep: PREP,
  "access-control": ACCESS_CONTROL,
  rings: RINGS,
  overflow: OVERFLOW,
  sandbox: SANDBOX,
  auth: AUTH,
  privesc: PRIVESC,
  encryption: ENCRYPTION,
  malware: MALWARE,
  hypervisor: HYPERVISOR,
  containers: CONTAINERS,
  vdisk: VDISK,
  vnet: VNET,
  vmlife: VMLIFE,
  hvtypes: HVTYPES,
  vmct: VMCT,
  cloud: CLOUD,
};

/** All deep links of a lab (for tests). */
export const linksOf = (labId: string) => LINKS[labId] ?? {};

export function labLink(labId: string, topicId: string): string {
  const q = LINKS[labId]?.[topicId];
  return `/lab/${labId}${q ? `?${q}` : ""}`;
}
