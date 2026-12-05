import { reminderDate } from './rappelsNavigation';

interface DirectoryReminder {
  title?: string | null;
  label?: string | null;
  due_at?: string | null;
  is_done?: boolean;
}

const dueFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
export function clientNextAction(reminders: readonly DirectoryReminder[], now = new Date()) {
  let selected: DirectoryReminder | undefined;
  let date: Date | null = null;
  for (const reminder of reminders) {
    if (reminder.is_done) continue;
    const due = reminderDate(reminder.due_at ?? undefined);
    if (!selected || (due && (!date || due < date ||
      (+due === +date && (reminder.due_at ?? '').localeCompare(selected.due_at ?? '') < 0)))) {
      selected = reminder;
      date = due;
    }
  }
  if (!selected) return null;
  const title = selected.title?.trim() || selected.label?.trim() || 'Tâche à traiter';
  if (!date) return { title, tone: 'neutral', label: 'Sans échéance' } as const;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((+date - +today) / 86_400_000);
  if (days < 0) return { title, tone: 'overdue', label: `En retard · ${-days} j` } as const;
  if (days === 0) return { title, tone: 'today', label: 'Aujourd’hui' } as const;
  return { title, tone: 'upcoming', label: days === 1 ? 'Demain' : dueFormat.format(date) } as const;
}
export function normalizeDirectorySearch(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').trim();
}

export const CLIENT_PRIORITY_GROUPS = [
  { id: 'overdue', label: 'En retard' },
  { id: 'today', label: 'Aujourd’hui' },
  { id: 'other', label: 'Autres clients' },
] as const;

export function groupClientPriorities<T extends { id: string; archived_at?: string | null }>(
  clients: readonly T[], nextActions: ReadonlyMap<string, ReturnType<typeof clientNextAction>>,
) {
  const groups = { overdue: [] as T[], today: [] as T[], other: [] as T[] };
  for (const client of clients) {
    const tone = client.archived_at ? null : nextActions.get(client.id)?.tone;
    groups[tone === 'overdue' || tone === 'today' ? tone : 'other'].push(client);
  }
  return groups;
}
