import { DECISIONS_BANQUE } from './decisionBanque';
import { getTaskDateStatus } from './taskUtils';
import type { Deal, Task } from '@/types';

export type PipelineTask = { task: Task; status: ReturnType<typeof getTaskDateStatus> };
export type PipelineFilter = 'all' | 'overdue' | 'today';

export const normalizePipelineText = (value: string) => value
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

const isCaution = (stage: string) =>
  /^(?:att(?:ente)? (?:de |du )?)?retour (?:de (?:la )?)?caution$/.test(stage);
const isBankAppointment = (stage: string) =>
  /\b(?:rdv|rendez vous) (?:avec (?:la )?|de la )?banque\b|\baccord banque\b/.test(stage);
const isFinalStage = (stage: string) =>
  isBankAppointment(stage) || /\b(?:edition des offres|decompte|notaire|facture)\b/.test(stage);

export function bankDecisionForPipeline(decision: Deal['decisionBanque'], stage: string, stages: readonly string[]) {
  const match = DECISIONS_BANQUE.find(({ value }) => value === decision);
  if (!match) return null;
  const normalized = normalizePipelineText(stage);
  if (isFinalStage(normalized)) return null;
  if (!isCaution(normalized)) {
    const ordered = stages.map(normalizePipelineText);
    const index = ordered.indexOf(normalized);
    const caution = ordered.findIndex(isCaution);
    const appointment = ordered.findIndex(isBankAppointment);
    if (index < 0 || (caution >= 0 && index > caution) || (appointment >= 0 && index >= appointment)) return null;
  }
  return { ...match, couleur: match.value === 'refus_accord_travail' ? '#eab308' : match.couleur };
}

export function nextPipelineTasks(tasks: readonly Task[], agencyId: string): Map<string, PipelineTask> {
  const result = new Map<string, PipelineTask>();
  for (const task of tasks) {
    if (!task.contactId || task.completed || task.agencyId !== agencyId) continue;
    const status = getTaskDateStatus(task.dueDate);
    const current = result.get(task.contactId);
    if (!current || status.diffDays < current.status.diffDays ||
      (status.diffDays === current.status.diffDays && task.dueDate &&
        (!current.task.dueDate || task.dueDate < current.task.dueDate))) {
      result.set(task.contactId, { task, status });
    }
  }
  return result;
}

export function pipelineDueLabel({ task, status }: PipelineTask) {
  if (!task.dueDate) return 'Sans échéance';
  if (status.status === 'overdue') return `En retard · ${-status.diffDays} j`;
  if (status.status === 'today') return 'Aujourd’hui';
  if (status.status === 'upcoming') return 'Demain';
  const date = new Date(`${task.dueDate.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? 'Sans échéance' :
    new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
}
