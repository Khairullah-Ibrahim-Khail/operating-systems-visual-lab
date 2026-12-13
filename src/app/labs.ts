import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export interface LabDefinition {
  id: string;
  /** UI-message namespace holding `title` and `description`, e.g. `lab.cpu`. */
  messages: string;
  component: LazyExoticComponent<ComponentType>;
}

/**
 * Implemented, routable labs. A lab id referenced by the curriculum but not
 * listed here is reported by the completeness audit.
 */
export const LABS: readonly LabDefinition[] = [
  {
    id: 'threads',
    messages: 'lab.thr',
    component: lazy(() => import('@/labs/threads/ThrLab3D')),
  },
  {
    id: 'cpu-architecture',
    messages: 'lab.arch',
    component: lazy(() => import('@/labs/cpu-arch/CpuArchLab')),
  },
  {
    id: 'cpu-scheduling',
    messages: 'lab.cpu',
    component: lazy(() => import('@/labs/cpu-scheduling/CpuSchedulingLab')),
  },
  {
    id: 'realtime-scheduling',
    messages: 'lab.rt',
    component: lazy(() => import('@/labs/realtime-scheduling/RealtimeLab')),
  },
  {
    id: 'process-lifecycle',
    messages: 'lab.proc',
    component: lazy(() => import('@/labs/process/ProcLab3D')),
  },
  {
    id: 'ipc',
    messages: 'lab.ipc',
    component: lazy(() => import('@/labs/ipc/IpcLab')),
  },
  {
    id: 'synchronization',
    messages: 'lab.sync',
    component: lazy(() => import('@/labs/sync/SyncLab3D')),
  },
  {
    id: 'deadlocks',
    messages: 'lab.dl',
    component: lazy(() => import('@/labs/deadlock/DeadlockLab3D')),
  },
  {
    id: 'file-system',
    messages: 'lab.fsys',
    component: lazy(() => import('@/labs/fs/FsLab3D')),
  },
  {
    id: 'allocation',
    messages: 'lab.alloc',
    component: lazy(() => import('@/labs/fs/AllocLab3D')),
  },
  {
    id: 'buffering',
    messages: 'lab.buffering',
    component: lazy(() => import('@/labs/io/BufLab3D')),
  },
  {
    id: 'disk',
    messages: 'lab.disk',
    component: lazy(() => import('@/labs/disk/DiskLab3D')),
  },
  {
    id: 'raid',
    messages: 'lab.raid',
    component: lazy(() => import('@/labs/disk/RaidLab3D')),
  },
  {
    id: 'ssd',
    messages: 'lab.ssd',
    component: lazy(() => import('@/labs/disk/SsdLab3D')),
  },
  {
    id: 'prep',
    messages: 'lab.prep',
    component: lazy(() => import('@/labs/disk/PrepLab3D')),
  },
  {
    id: 'access-control',
    messages: 'lab.accessControl',
    component: lazy(() => import('@/labs/security/AccessLab3D')),
  },
  {
    id: 'rings',
    messages: 'lab.rings',
    component: lazy(() => import('@/labs/security/RingsLab3D')),
  },
  {
    id: 'overflow',
    messages: 'lab.overflowLab',
    component: lazy(() => import('@/labs/security/OverflowLab3D')),
  },
  {
    id: 'sandbox',
    messages: 'lab.sandboxLab',
    component: lazy(() => import('@/labs/security/SandboxLab3D')),
  },
  {
    id: 'auth',
    messages: 'lab.authLab',
    component: lazy(() => import('@/labs/security/AuthLab3D')),
  },
  {
    id: 'privesc',
    messages: 'lab.privescLab',
    component: lazy(() => import('@/labs/security/PrivescLab3D')),
  },
  {
    id: 'encryption',
    messages: 'lab.encryptionLab',
    component: lazy(() => import('@/labs/security/EncryptionLab3D')),
  },
  {
    id: 'malware',
    messages: 'lab.malwareLab',
    component: lazy(() => import('@/labs/security/MalwareLab3D')),
  },
  {
    id: 'hypervisor',
    messages: 'lab.hypervisorLab',
    component: lazy(() => import('@/labs/virtualization/HypervisorLab3D')),
  },
  {
    id: 'containers',
    messages: 'lab.containerLab',
    component: lazy(() => import('@/labs/virtualization/ContainerLab3D')),
  },
  {
    id: 'vdisk',
    messages: 'lab.vdiskLab',
    component: lazy(() => import('@/labs/virtualization/VdiskLab3D')),
  },
  {
    id: 'vnet',
    messages: 'lab.vnetLab',
    component: lazy(() => import('@/labs/virtualization/VnetLab3D')),
  },
  {
    id: 'vmlife',
    messages: 'lab.vmlifeLab',
    component: lazy(() => import('@/labs/virtualization/VmLifeLab3D')),
  },
  {
    id: 'hvtypes',
    messages: 'lab.hvtypesLab',
    component: lazy(() => import('@/labs/virtualization/HvTypesLab3D')),
  },
  {
    id: 'vmct',
    messages: 'lab.vmctLab',
    component: lazy(() => import('@/labs/virtualization/VmCtLab3D')),
  },
  {
    id: 'cloud',
    messages: 'lab.cloudLab',
    component: lazy(() => import('@/labs/virtualization/CloudLab3D')),
  },
  {
    id: 'spooling',
    messages: 'lab.spooling',
    component: lazy(() => import('@/labs/io/SpoolLab3D')),
  },
  {
    id: 'io-calls',
    messages: 'lab.iocalls',
    component: lazy(() => import('@/labs/io/CallsLab3D')),
  },
  {
    id: 'io-methods',
    messages: 'lab.iomethods',
    component: lazy(() => import('@/labs/io/IoLab3D')),
  },
  {
    id: 'access-methods',
    messages: 'lab.access',
    component: lazy(() => import('@/labs/fs/IndexLab3D')),
  },
  {
    id: 'backup',
    messages: 'lab.backup',
    component: lazy(() => import('@/labs/fs/BackupLab3D')),
  },
  {
    id: 'names',
    messages: 'lab.names',
    component: lazy(() => import('@/labs/fs/NamesLab3D')),
  },
  {
    id: 'crash-recovery',
    messages: 'lab.crash',
    component: lazy(() => import('@/labs/fs/CrashLab3D')),
  },
  {
    id: 'boot',
    messages: 'lab.boot',
    component: lazy(() => import('@/labs/boot/BootLab3D')),
  },
  {
    id: 'memory',
    messages: 'lab.mem',
    component: lazy(() => import('@/labs/memory/MemoryLab')),
  },  {
    id: 'address-translation',
    messages: 'lab.xlat',
    component: lazy(() => import('@/labs/translation/TranslationLab')),
  },
  {
    id: 'paging',
    messages: 'lab.pg',
    component: lazy(() => import('@/labs/paging/PagingLab')),
  },
  {
    id: 'thrashing',
    messages: 'lab.th',
    component: lazy(() => import('@/labs/thrashing/ThrashingLab')),
  },
  {
    id: 'sharing',
    messages: 'lab.sh',
    component: lazy(() => import('@/labs/sharing/SharingLab')),
  },
  {
    id: 'contiguous',
    messages: 'lab.ct',
    component: lazy(() => import('@/labs/contiguous/ContiguousLab')),
  },
  {
    id: 'binding',
    messages: 'lab.bd',
    component: lazy(() => import('@/labs/binding/BindingLab')),
  },
  {
    id: 'pt-structures',
    messages: 'lab.ps',
    component: lazy(() => import('@/labs/ptstruct/PtStructLab')),
  },
  {
    id: 'segmentation',
    messages: 'lab.sg',
    component: lazy(() => import('@/labs/segmentation/SegmentationLab')),
  },
  {
    id: 'kernel-alloc',
    messages: 'lab.kl',
    component: lazy(() => import('@/labs/kalloc/KallocLab')),
  },
  {
    id: 'scheduling',
    messages: 'lab.sx',
    component: lazy(() => import('@/labs/scheduling/SchedulingLab')),
  },
  {
    id: 'realtime',
    messages: 'lab.rx',
    component: lazy(() => import('@/labs/realtime/RealtimeLab3D')),
  },
];

export const IMPLEMENTED_LAB_IDS: ReadonlySet<string> = new Set(LABS.map((l) => l.id));
export const getLab = (id: string) => LABS.find((l) => l.id === id);

// `lazy` is re-exported for lab registrations added below.
export { lazy };
