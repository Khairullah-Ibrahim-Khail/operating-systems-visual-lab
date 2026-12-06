import { msg, type ValidationIssue, type Validated } from '../core/types';
import { PRIORITY_RANGE, priorityKind, type ProcessSpec, type SchedulerConfig } from './types';

export const LIMITS = {
  maxProcesses: 15,
  maxArrival: 200,
  maxBurst: 100,
  maxQuantum: 50,
  maxContextSwitch: 5,
  maxPriority: 99,
  maxLevels: 4,
  maxBursts: 9,
  maxCpus: 4,
} as const;

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/**
 * Validates a process table and configuration. All times are integers so the
 * discrete-time engine is exact. Returns every issue, not just the first.
 */
export function validateCpuInput(processes: ProcessSpec[], config: SchedulerConfig): Validated<{ processes: ProcessSpec[]; config: SchedulerConfig }> {
  const issues: ValidationIssue[] = [];
  const add = (field: string, key: string, params?: Record<string, string | number>, row?: number) =>
    issues.push({ field, row, message: msg(`sim.validation.${key}`, params) });

  if (processes.length === 0) add('processes', 'empty');
  if (processes.length > LIMITS.maxProcesses) add('processes', 'tooMany', { max: LIMITS.maxProcesses });

  const seen = new Set<string>();
  processes.forEach((p, row) => {
    const id = p.id?.trim() ?? '';
    if (!id) add('id', 'idRequired', undefined, row);
    else if (id.length > 8) add('id', 'idTooLong', { max: 8 }, row);
    else if (seen.has(id.toLowerCase())) add('id', 'idDuplicate', { id }, row);
    seen.add(id.toLowerCase());

    if (!isInt(p.arrival) || p.arrival < 0 || p.arrival > LIMITS.maxArrival) add('arrival', 'arrivalRange', { max: LIMITS.maxArrival, id: id || row + 1 }, row);
    if (p.bursts && p.bursts.length > 0) {
      if (p.bursts.length % 2 === 0 || p.bursts.length > LIMITS.maxBursts) add('burst', 'burstsShape', { max: LIMITS.maxBursts, id: id || row + 1 }, row);
      else if (p.bursts.some((b) => !isInt(b) || b < 1 || b > LIMITS.maxBurst)) add('burst', 'burstRange', { max: LIMITS.maxBurst, id: id || row + 1 }, row);
    } else if (!isInt(p.burst) || p.burst < 1 || p.burst > LIMITS.maxBurst) add('burst', 'burstRange', { max: LIMITS.maxBurst, id: id || row + 1 }, row);

    // Priority ranges differ per model: textbook 0–99, Linux real-time 1–99, Linux nice −20…19, Windows 1–31.
    const kind = priorityKind(config.algorithm);
    const range = kind ? PRIORITY_RANGE[kind] : null;
    if (range && (!isInt(p.priority) || p.priority < range[0] || p.priority > range[1]))
      add('priority', 'priorityBetween', { min: range[0], max: range[1], id: id || row + 1 }, row);
    if (config.algorithm === 'mlq') {
      if (!isInt(p.queue) || p.queue < 0 || p.queue >= config.mlqQueues.length) add('queue', 'queueRange', { max: config.mlqQueues.length - 1, id: id || row + 1 }, row);
    }
  });

  const cpus = config.cpus ?? 1;
  if (!isInt(cpus) || cpus < 1 || cpus > LIMITS.maxCpus) add('cpus', 'cpusRange', { max: LIMITS.maxCpus });
  else if (cpus > 1 && (config.algorithm === 'mlq' || config.algorithm === 'mlfq')) add('cpus', 'cpusMultilevel');
  if ((config.algorithm === 'rr' || config.algorithm === 'linux-rr' || config.algorithm === 'win-priority') && (!isInt(config.quantum) || config.quantum < 1 || config.quantum > LIMITS.maxQuantum)) add('quantum', 'quantumRange', { max: LIMITS.maxQuantum });
  if (!isInt(config.contextSwitch) || config.contextSwitch < 0 || config.contextSwitch > LIMITS.maxContextSwitch) add('contextSwitch', 'switchRange', { max: LIMITS.maxContextSwitch });
  if (!isInt(config.agingInterval) || config.agingInterval < 0 || config.agingInterval > 100) add('agingInterval', 'agingRange', { max: 100 });

  if (config.algorithm === 'mlq') {
    if (config.mlqQueues.length < 1 || config.mlqQueues.length > LIMITS.maxLevels) add('mlqQueues', 'levelsRange', { max: LIMITS.maxLevels });
    config.mlqQueues.forEach((q, i) => {
      if (q.policy === 'rr' && (!isInt(q.quantum) || q.quantum < 1 || q.quantum > LIMITS.maxQuantum)) add('mlqQueues', 'levelQuantumRange', { level: i, max: LIMITS.maxQuantum });
    });
  }
  if (config.algorithm === 'mlfq') {
    if (config.mlfqQuanta.length < 1 || config.mlfqQuanta.length >= LIMITS.maxLevels) add('mlfqQuanta', 'levelsRange', { max: LIMITS.maxLevels });
    config.mlfqQuanta.forEach((q, i) => {
      if (!isInt(q) || q < 1 || q > LIMITS.maxQuantum) add('mlfqQuanta', 'levelQuantumRange', { level: i, max: LIMITS.maxQuantum });
    });
  }

  if (issues.length) return { ok: false, issues };
  return { ok: true, value: { processes: processes.map((p) => ({ ...p, id: p.id.trim() })), config } };
}
