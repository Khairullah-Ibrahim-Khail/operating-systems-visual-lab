import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m13');

export const module13: CurriculumModule = {
  id: 'm13',
  number: 13,
  title: 'Protection and Security',
  summary: 'Protection mechanisms inside the OS and defences against external threats, demonstrated with safe, conceptual simulations.',
  color: 'security',
  topics: [
    t('fundamentals', 'Security Fundamentals', 'Confidentiality, integrity and availability; threats, vulnerabilities and attacks.', 'Distinguish protection from security and define the CIA triad.', {}),
    t('protection-domains', 'Protection Domains', 'Sets of (object, rights) pairs and domain switching.', 'Model domains and domain switching with an access matrix.', { prerequisites: ['m13-fundamentals'], visualizations: ['table'] , labId: 'access-control', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('authentication', 'Authentication', 'Proving identity: passwords, salted hashes, multi-factor authentication.', 'Trace a salted-hash password check.', { prerequisites: ['m13-fundamentals'], visualizations: ['flowchart', 'step-algorithm'] }),
    t('authorization', 'Authorization', 'Deciding what an authenticated subject may do.', 'Evaluate authorization decisions against a policy.', { prerequisites: ['m13-authentication'], visualizations: ['flowchart'] , labId: 'access-control', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('access-control', 'Access Control', 'Discretionary, mandatory and role-based access control.', 'Compare DAC, MAC and RBAC.', { prerequisites: ['m13-authorization'], visualizations: ['comparison'] , labId: 'access-control', contentInLab: true, status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' } }),
    t('acls', 'Access Control Lists', 'Columns of the access matrix stored with objects.', 'Evaluate an ACL for a request.', { prerequisites: ['m13-protection-domains'], visualizations: ['table'] , labId: 'access-control', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('capabilities', 'Capability-Based Security', 'Rows of the access matrix held by subjects as unforgeable tokens.', 'Compare capabilities with ACLs, including revocation.', { prerequisites: ['m13-acls'], visualizations: ['comparison'] , labId: 'access-control', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('user-kernel-mode', 'User and Kernel Mode', 'Mode switching as the foundation of OS protection.', 'Explain how dual mode protects the kernel from user code.', { prerequisites: ['m01-user-kernel-mode'], visualizations: ['architecture'] }),
    t('privilege-levels', 'Privilege Levels', 'Protection rings (x86 rings 0–3) and exception levels (ARM EL0–EL3).', 'Map OS components to privilege rings.', { prerequisites: ['m13-user-kernel-mode'], visualizations: ['architecture'] }),
    t('memory-protection', 'Memory Protection', 'Page permissions, NX bit and address-space separation.', 'Explain how page-level permissions stop code execution from data pages.', { prerequisites: ['m08-page-tables'], visualizations: ['memory'] }),
    t('process-isolation', 'Process Isolation', 'Separate address spaces and controlled IPC.', 'Explain how virtual memory isolates processes.', { prerequisites: ['m13-memory-protection'], visualizations: ['memory', 'architecture'] }),
    t('file-permissions', 'File Permissions', 'Permission bits, setuid and least privilege.', 'Evaluate file-access decisions including setuid programs.', { prerequisites: ['m10-permissions'], visualizations: ['table'] , labId: 'access-control', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('encryption', 'Encryption Fundamentals', 'Symmetric and asymmetric encryption, hashing and digital signatures.', 'Distinguish symmetric, asymmetric and hash functions and their uses in an OS.', { prerequisites: ['m13-fundamentals'], visualizations: ['flowchart'] }),
    t('secure-boot', 'Secure Boot', 'Verifying each boot stage’s signature in a chain of trust.', 'Trace the chain of trust and what happens when a signature check fails.', { prerequisites: ['m01-booting', 'm13-encryption'], visualizations: ['flowchart', 'step-algorithm'], labId: 'boot', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('trusted-execution', 'Trusted Execution', 'TPMs, measured boot and secure enclaves.', 'Explain measured boot and attestation.', { prerequisites: ['m13-secure-boot'], visualizations: ['architecture'] }),
    t('threats', 'Security Threats', 'Program threats and system/network threats.', 'Classify common OS-level threats.', { prerequisites: ['m13-fundamentals'] }),
    t('malware', 'Malware Fundamentals', 'Viruses, worms, trojans, ransomware and rootkits.', 'Distinguish malware types by how they spread and persist.', { prerequisites: ['m13-threats'], visualizations: ['comparison'] }),
    t('privilege-escalation', 'Privilege Escalation', 'Gaining higher privileges than granted.', 'Explain conceptually how privilege escalation breaks the protection model and which mechanisms limit it.', { prerequisites: ['m13-privilege-levels'], visualizations: ['flowchart'] }),
    t('buffer-overflow', 'Buffer Overflow Fundamentals', 'How unchecked writes corrupt the stack, and the OS defences: stack canaries, NX, ASLR.', 'Show conceptually how an overflow overwrites a return address and how each defence stops it.', { prerequisites: ['m02-stack-pointer'], visualizations: ['memory', 'step-algorithm'] }),
    t('sandboxing', 'Sandboxing', 'Restricting a process to a minimal set of resources.', 'Explain how sandboxes restrict system calls and file access.', { prerequisites: ['m13-process-isolation'], visualizations: ['architecture'] }),
    t('os-security-mechanisms', 'OS Security Mechanisms', 'Auditing, logging, SELinux/AppArmor, Windows integrity levels.', 'Compare mandatory access control frameworks in Linux and Windows.', { prerequisites: ['m13-access-control'], visualizations: ['comparison'] }),
  ],
};
