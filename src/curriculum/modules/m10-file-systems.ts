import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m10');

export const module10: CurriculumModule = {
  id: 'm10',
  number: 10,
  title: 'File System Management',
  summary: 'Files, directories, allocation methods, free-space management, metadata structures, protection, mounting and crash consistency.',
  color: 'disk',
  topics: [
    t('file-concepts', 'File Concepts', 'A file as a named collection of related information on secondary storage.', 'Define a file and its logical structure.', { visualizations: ['file-explorer'] }),
    t('file-attributes', 'File Attributes', 'Name, identifier, type, location, size, protection, timestamps.', 'List file attributes and where they are stored.', { prerequisites: ['m10-file-concepts'], visualizations: ['table'] }),
    t('file-operations', 'File Operations', 'Create, open, read, write, seek, close, delete, truncate; the open-file table.', 'Trace open-file tables (per-process and system-wide) through open, read and close.', { prerequisites: ['m10-file-concepts'], visualizations: ['table', 'step-algorithm'] }),
    t('access-methods', 'File Access Methods', 'How data inside a file is read and written.', 'Compare sequential, direct and indexed access.', { prerequisites: ['m10-file-operations'], visualizations: ['comparison'] }),
    t('sequential-access', 'Sequential Access', 'Records processed in order with a current-position pointer.', 'Simulate sequential reads and rewinds.', { prerequisites: ['m10-access-methods'], visualizations: ['step-algorithm'] }),
    t('direct-access', 'Direct Access', 'Fixed-length records read in any order by block number.', 'Compute block numbers for direct access.', { prerequisites: ['m10-access-methods'], visualizations: ['math'] }),
    t('indexed-access', 'Indexed Access', 'An index of keys pointing to blocks.', 'Trace an indexed lookup.', { prerequisites: ['m10-access-methods'], visualizations: ['step-algorithm'] }),
    t('directory-structures', 'Directory Structures', 'Organising files by name.', 'Compare directory structures by naming, grouping and sharing.', { prerequisites: ['m10-file-concepts'], visualizations: ['file-explorer', 'comparison'] }),
    t('single-level', 'Single-Level Directories', 'One directory for all files.', 'Explain the naming problem of single-level directories.', { prerequisites: ['m10-directory-structures'], visualizations: ['file-explorer'] }),
    t('two-level', 'Two-Level Directories', 'A master directory with one directory per user.', 'Explain path names in a two-level directory.', { prerequisites: ['m10-single-level'], visualizations: ['file-explorer'] }),
    t('tree', 'Tree-Structured Directories', 'Arbitrary-depth hierarchy with absolute and relative paths.', 'Resolve absolute and relative paths in a directory tree.', { prerequisites: ['m10-two-level'], visualizations: ['file-explorer', 'step-algorithm'] }),
    t('acyclic-graph', 'Acyclic-Graph Directories', 'Shared files and subdirectories without cycles.', 'Explain sharing via links and the dangling-pointer problem.', { prerequisites: ['m10-tree'], visualizations: ['file-explorer'] }),
    t('general-graph', 'General-Graph Directories', 'Directories with cycles; traversal and garbage collection.', 'Explain why cycles complicate traversal and deletion.', { prerequisites: ['m10-acyclic-graph'], visualizations: ['file-explorer'] }),
    t('contiguous-allocation', 'Contiguous Allocation', 'Each file occupies consecutive blocks.', 'Simulate contiguous allocation and observe external fragmentation.', { prerequisites: ['m10-file-concepts'], visualizations: ['disk', 'step-algorithm'] }),
    t('linked-allocation', 'Linked Allocation', 'Each block points to the next; FAT variant.', 'Trace a file through linked blocks and a FAT.', { prerequisites: ['m10-contiguous-allocation'], visualizations: ['disk', 'step-algorithm'] }),
    t('indexed-allocation', 'Indexed Allocation', 'An index block lists the file’s blocks; linked, multilevel and combined schemes.', 'Compute maximum file size for multilevel and combined index schemes.', { prerequisites: ['m10-linked-allocation'], visualizations: ['disk', 'math'] }),
    t('free-space', 'Free-Space Management', 'Tracking which blocks are free.', 'Compare free-space methods by space and speed.', { prerequisites: ['m10-contiguous-allocation'], visualizations: ['comparison'] }),
    t('bitmaps', 'Bitmaps', 'One bit per block.', 'Find free blocks in a bitmap and compute bitmap size.', { prerequisites: ['m10-free-space'], visualizations: ['disk', 'math'] }),
    t('free-lists', 'Linked Free Lists', 'Free blocks chained together; grouping and counting variants.', 'Simulate allocation from a free list.', { prerequisites: ['m10-free-space'], visualizations: ['disk', 'step-algorithm'] }),
    t('fcb', 'File Control Blocks', 'Per-file metadata structure.', 'List FCB contents and how open() uses them.', { prerequisites: ['m10-file-attributes'], visualizations: ['table'] }),
    t('inodes', 'Inodes', 'UNIX index nodes with direct, single-, double- and triple-indirect pointers.', 'Compute maximum file size and block lookups for an inode.', { prerequisites: ['m10-fcb', 'm10-indexed-allocation'], visualizations: ['disk', 'math'] }),
    t('permissions', 'File Permissions', 'rwx for owner, group and others.', 'Decode and compute UNIX permission bits.', { prerequisites: ['m10-inodes'], visualizations: ['table'] }),
    t('protection', 'File Protection', 'Access lists, groups and passwords.', 'Compare protection schemes for files.', { prerequisites: ['m10-permissions'] }),
    t('hard-links', 'Hard Links', 'Multiple directory entries for one inode; link counts.', 'Trace link counts through link and unlink operations.', { prerequisites: ['m10-inodes'], visualizations: ['file-explorer', 'step-algorithm'] }),
    t('symbolic-links', 'Symbolic Links', 'Files that store a path to another file.', 'Compare symbolic with hard links, including dangling links.', { prerequisites: ['m10-hard-links'], visualizations: ['comparison'] }),
    t('mounting', 'File-System Mounting', 'Attaching a file system at a mount point.', 'Resolve paths across mount points.', { prerequisites: ['m10-tree'], visualizations: ['file-explorer', 'step-algorithm'] }),
    t('journaling', 'Journaling', 'Writing intended changes to a log before applying them.', 'Simulate a crash during a journaled update and replay the log.', { prerequisites: ['m10-consistency'], visualizations: ['step-algorithm', 'timeline'] }),
    t('consistency', 'File-System Consistency', 'Metadata invariants and how crashes break them.', 'Identify inconsistencies a crash can cause and how fsck detects them.', { prerequisites: ['m10-inodes', 'm10-free-space'], visualizations: ['step-algorithm'] }),
    t('recovery', 'File-System Recovery', 'Consistency checking, backups and restore.', 'Compare full, incremental and differential backup schemes.', { prerequisites: ['m10-consistency'], visualizations: ['timeline'] }),
  ],
};
