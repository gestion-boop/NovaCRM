import { describe, expect, it } from 'vitest';
import { clientNextAction, normalizeDirectorySearch, groupClientPriorities } from './clientDirectory';

const now = new Date(2026, 11, 3, 17);
describe('Gestion des clients : prochaine action', () => {
  it('retient la tâche ouverte la plus urgente et ignore les tâches terminées', () => {
    expect(clientNextAction([
      { title: 'Sans date', due_at: null },
      { title: 'Terminée', is_done: true, due_at: '2026-11-25' },
      { title: 'Action future', due_at: '2026-12-10' },
      { title: 'Relancer la banque', due_at: '2026-12-01T10:00:00+01:00' },
    ], now)).toEqual({ title: 'Relancer la banque', tone: 'overdue', label: 'En retard · 2 j' });
  });
  it('sépare Aujourd’hui du retard, y compris si l’heure du jour est passée', () => {
    expect(clientNextAction([{ title: 'Pièces', due_at: '2026-12-03T08:00:00+01:00' }], now)?.tone).toBe('today');
    expect(clientNextAction([{ label: 'Pièces', due_at: '2026-12-04' }], now)).toEqual({ title: 'Pièces', tone: 'upcoming', label: 'Demain' });
  });
  it('n’invente pas de date et ne traite pas de tâche terminée comme une action', () => {
    expect(clientNextAction([{ label: 'Note', due_at: '2026-02-31' }], now)).toEqual({ title: 'Note', tone: 'neutral', label: 'Sans échéance' });
    expect(clientNextAction([{ title: 'Terminée', is_done: true }], now)).toBeNull();
    expect(normalizeDirectorySearch('  ÉLODIE  ')).toBe('elodie');
  });
});

it('regroupe les dossiers actifs par échéance sans faire remonter les fiches archivées', () => {
  const clients = [{ id: 'later' }, { id: 'late' }, { id: 'due' }, { id: 'archive', archived_at: '2026-11-30' }, { id: 'none' }];
  const action = (due_at: string) => clientNextAction([{ title: 'Relance', due_at }], now);
  const groups = groupClientPriorities(clients, new Map([
    ['late', action('2026-12-01')], ['due', action('2026-12-03')], ['later', action('2026-12-08')], ['archive', action('2026-12-01')],
  ]));
  expect(groups.overdue.map((client) => client.id)).toEqual(['late']);
  expect(groups.today.map((client) => client.id)).toEqual(['due']);
  expect(groups.other.map((client) => client.id)).toEqual(['later', 'archive', 'none']);
});
