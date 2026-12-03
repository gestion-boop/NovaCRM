import type { Task } from '@/types';
import { getTaskDateStatus } from '@/lib/taskUtils';

export type ReminderStatus = 'overdue' | 'today' | 'upcoming' | 'completed';
export type ReminderFilter = ReminderStatus | 'all';
export type ReminderOrder = 'due' | 'recent' | 'manual';

export function reminderDate(dueDate?: string) {
  const part = dueDate?.split('T')[0];
  if (!part || !/^\d{4}-\d{2}-\d{2}$/.test(part)) return null;
  const [year, month, day] = part.split('-').map(Number);
  const local = new Date(year, month - 1, day);
  return local.getFullYear() === year && local.getMonth() === month - 1 && local.getDate() === day
    ? local : null;
}

export function reminderStatus(task: Pick<Task, 'completed' | 'dueDate'>): ReminderStatus {
  if (task.completed) return 'completed';
  const dateStatus = reminderDate(task.dueDate) && getTaskDateStatus(task.dueDate).status;
  return dateStatus === 'overdue' || dateStatus === 'today' ? dateStatus : 'upcoming';
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').trim();

export function pickReminders(tasks: Task[], options: { status: ReminderFilter; priority: string; search: string; order: ReminderOrder; contactName: (id?: string) => string }) {
  const search = normalize(options.search);
  const results = tasks.filter(task =>
    (options.status === 'all' || reminderStatus(task) === options.status)
      && (options.priority === 'all' || (task.priority ?? 'Moyenne') === options.priority)
      && (!search || normalize([task.title, task.description, options.contactName(task.contactId)].filter(Boolean).join(' ')).includes(search)),
  );
  if (options.order === 'manual') return results;
  if (options.order === 'recent') return results.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return results.sort((a, b) => {
    const aDate = reminderDate(a.dueDate)?.getTime() ?? Number.POSITIVE_INFINITY;
    const bDate = reminderDate(b.dueDate)?.getTime() ?? Number.POSITIVE_INFINITY;
    if (aDate !== bDate) return aDate - bDate;
    return aDate === Number.POSITIVE_INFINITY ? 0 : a.dueDate.localeCompare(b.dueDate);
  });
}

export function localReminderDay(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

export function rescheduledDueDate(day: string, previous: string) {
  if (!reminderDate(day)) return null;
  // Conserver l’heure et le fuseau déjà stockés. Une tâche non datée prend
  // l’heure par défaut des rappels plutôt que minuit.
  const time = previous.match(/T(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)$/)?.[1] ?? '09:00';
  return `${day}T${time}`;
}
