import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m14');

export const module14: CurriculumModule = {
  id: 'm14',
  number: 14,
  title: 'Virtualization and Cloud Computing',
  summary: 'Hypervisors, virtual machines and containers: how one physical machine is shared safely between many isolated environments.',
  color: 'network',
  topics: [
    t('fundamentals', 'Virtualization Fundamentals', 'Abstracting hardware so several OS instances share one machine; Popek–Goldberg requirements.', 'State the Popek–Goldberg requirements for virtualization.', { prerequisites: ['m01-virtual-machines'], visualizations: ['architecture'], labId: 'hypervisor', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('hypervisors', 'Hypervisors', 'The virtual machine monitor that multiplexes hardware among guests.', 'Explain the role of the hypervisor and trap-and-emulate.', { prerequisites: ['m14-fundamentals'], visualizations: ['architecture'], labId: 'hypervisor', contentInLab: true, status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' } }),
    t('type1', 'Type 1 Hypervisors', 'Bare-metal hypervisors (Xen, ESXi, Hyper-V).', 'Explain the Type 1 architecture.', { prerequisites: ['m14-hypervisors'], visualizations: ['architecture'] }),
    t('type2', 'Type 2 Hypervisors', 'Hosted hypervisors (VirtualBox, VMware Workstation).', 'Compare Type 1 with Type 2 hypervisors.', { prerequisites: ['m14-hypervisors'], visualizations: ['architecture', 'comparison'] }),
    t('full-virtualization', 'Full Virtualization', 'Unmodified guests via trap-and-emulate or binary translation.', 'Explain binary translation for non-virtualizable instructions.', { prerequisites: ['m14-hypervisors'], visualizations: ['flowchart'], labId: 'hypervisor', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('paravirtualization', 'Para-Virtualization', 'Guests modified to call the hypervisor through hypercalls.', 'Compare paravirtualization with full virtualization.', { prerequisites: ['m14-full-virtualization'], visualizations: ['comparison'], labId: 'hypervisor', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('hardware-assisted', 'Hardware-Assisted Virtualization', 'Intel VT-x / AMD-V, nested page tables.', 'Explain VM entry/exit and nested paging.', { prerequisites: ['m14-full-virtualization'], visualizations: ['architecture', 'step-algorithm'], labId: 'hypervisor', contentInLab: true, status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' } }),
    t('virtual-machines', 'Virtual Machines', 'vCPUs, virtual memory, virtual devices and VM lifecycle including live migration.', 'Trace a VM’s lifecycle and the steps of live migration.', { prerequisites: ['m14-hypervisors'], visualizations: ['architecture', 'step-algorithm'] }),
    t('containers', 'Containers', 'OS-level virtualization sharing one kernel.', 'Explain how containers differ from VMs.', { prerequisites: ['m14-virtual-machines'], visualizations: ['architecture'], labId: 'containers', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('container-isolation', 'Container Isolation', 'Combining namespaces, cgroups, capabilities and seccomp.', 'Explain the layers of container isolation and their limits.', { prerequisites: ['m14-namespaces', 'm14-cgroups'], visualizations: ['architecture'], labId: 'containers', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('namespaces', 'Namespaces', 'Per-container views of PIDs, mounts, network, users and more.', 'Show how PID namespaces give a container its own PID 1.', { prerequisites: ['m14-containers'], visualizations: ['architecture'], labId: 'containers', contentInLab: true, status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' } }),
    t('cgroups', 'Control Groups', 'Kernel limits and accounting for CPU, memory and I/O.', 'Simulate cgroup CPU and memory limits.', { prerequisites: ['m14-containers'], visualizations: ['math', 'comparison'], labId: 'containers', contentInLab: true, status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' } }),
    t('virtual-networking', 'Virtual Networking', 'Virtual NICs, bridges, NAT and overlay networks.', 'Trace a packet between two VMs on a virtual bridge.', { prerequisites: ['m14-virtual-machines'], visualizations: ['network'] }),
    t('virtual-storage', 'Virtual Storage', 'Disk images, thin provisioning and snapshots.', 'Explain thin provisioning and copy-on-write snapshots.', { prerequisites: ['m14-virtual-machines'], visualizations: ['disk'] }),
    t('cloud-fundamentals', 'Cloud Computing Fundamentals', 'IaaS, PaaS, SaaS, elasticity and multi-tenancy.', 'Map cloud service models to the layers they manage.', { prerequisites: ['m14-virtual-machines'], visualizations: ['architecture'] }),
    t('vm-vs-container', 'VM versus Container', 'Isolation strength, start-up time, density and overhead.', 'Compare VMs and containers on isolation, overhead and start-up time.', { prerequisites: ['m14-containers'], visualizations: ['comparison'] }),
  ],
};
