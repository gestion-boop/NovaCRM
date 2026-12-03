// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '@/types';
import { localReminderDay } from '@/lib/rappelsNavigation';
import RappelsView from './RappelsView';

const fixture = vi.hoisted(() => ({
  tasks: [] as Task[],
  update: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  wide: true,
}));

vi.mock('@/hooks/useTasks', () => ({
  useTasks: () => ({ tasks: fixture.tasks, updateTask: { mutateAsync: fixture.update }, addTask: { mutateAsync: fixture.add }, deleteTask: { mutateAsync: fixture.remove } }),
}));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({ contacts: [{ id: 'alice', name: 'Élodie Martin' }, { id: 'bob', name: 'Camille Robin' }] }),
}));
vi.mock('./TaskModal', () => ({
  default: ({ defaultContactId, nextAction, nextActionAgencyId, initialTask, onClose }: {
    defaultContactId?: string; nextAction?: boolean; nextActionAgencyId?: string; initialTask?: Task; onClose: () => void;
  }) => <div role="dialog" aria-label={nextAction ? 'Planifier la prochaine action' : 'Formulaire de tâche'} data-contact={defaultContactId} data-agency={nextActionAgencyId} data-edit-id={initialTask?.id}>
    <button type="button" onClick={onClose}>Annuler le formulaire</button>
  </div>,
}));

function task(id: string, title: string, dueDate: string, overrides: Partial<Task> = {}): Task {
  return { id, title, dueDate, createdAt: '2025-01-02T09:00:00Z', agencyId: 'agency-1', completed: false, contactId: 'alice', ...overrides };
}

beforeEach(() => {
  fixture.tasks = [
    task('old', 'Relancer la banque', '2000-02-01T10:15:00+00:00', { description: 'Demander un retour.' }),
    task('recent', 'Confirmer le dossier', '2000-04-04', { contactId: 'bob' }),
    task('today', 'Appeler aujourd’hui', localReminderDay(), { contactId: 'bob' }),
    task('future', 'Préparer un rendez-vous', '2099-12-01'),
    task('done', 'Document reçu', '2000-01-01', { completed: true }),
    task('undated', 'Préparer les pièces', ''),
  ];
  fixture.wide = true;
  fixture.update.mockImplementation(async ({ id, updates }) => {
    fixture.tasks = fixture.tasks.map(record => record.id === id ? { ...record, ...updates } : record);
  });
  vi.stubGlobal('matchMedia', (media: string) => ({
    get matches() { return fixture.wide; }, media, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('Rappels & Alertes', () => {
  it('sépare le retard du jour, trie par échéance et recherche sans tenir compte des accents', () => {
    render(<RappelsView onSelectContact={vi.fn()} />);
    const tabs = screen.getByRole('navigation', { name: 'Échéances des rappels' });
    expect(within(tabs).getByRole('button', { name: /En retard.*2/ }).getAttribute('aria-pressed')).toBe('true');
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Relancer la banque');
    expect(rows[1].textContent).toContain('Confirmer le dossier');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'elodie' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem').textContent).toContain('Élodie Martin');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.click(within(tabs).getByRole('button', { name: /Aujourd’hui.*1/ }));
    expect(screen.getByRole('listitem').textContent).toContain('Appeler aujourd’hui');
    fireEvent.click(within(tabs).getByRole('button', { name: /À venir.*2/ }));
    expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual([
      expect.stringContaining('Préparer un rendez-vous'), expect.stringContaining('Sans date'),
    ]);
  });

  it('affiche le premier rappel dans le volet bureau dès l’ouverture, que l’on peut fermer', () => {
    render(<RappelsView onSelectContact={vi.fn()} />);
    const panel = screen.getByRole('complementary', { name: 'Détail de la tâche' });
    expect(within(panel).getByRole('heading', { name: 'Relancer la banque' })).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Fermer le détail' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(fixture.update).not.toHaveBeenCalled();
  });

  it('change le volet au clic sur la ligne d’une autre tâche, même si les titres sont identiques', () => {
    fixture.tasks = [
      { ...fixture.tasks[0], title: 'À faire', description: 'Premier dossier.' },
      { ...fixture.tasks[1], title: 'À faire', description: 'Deuxième dossier.' },
    ];
    render(<RappelsView onSelectContact={vi.fn()} />);
    const panel = screen.getByRole('complementary', { name: 'Détail de la tâche' });
    const first = screen.getByRole('button', { name: 'Ouvrir la tâche : À faire · Élodie Martin' });
    const second = screen.getByRole('button', { name: 'Ouvrir la tâche : À faire · Camille Robin' });
    expect(within(panel).getByText('Premier dossier.')).toBeTruthy();
    fireEvent.click(within(second).getByText('Camille Robin'));
    expect(within(panel).getByText('Deuxième dossier.')).toBeTruthy();
    expect(second.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(first).getByText('À faire'));
    expect(within(panel).getByText('Premier dossier.')).toBeTruthy();
    expect(fixture.update).not.toHaveBeenCalled();
  });

  it.each([true, false])('ouvre la prochaine action du bon contact depuis le rond, sans modifier la tâche (bureau=%s)', (wide) => {
    fixture.wide = wide;
    render(<RappelsView onSelectContact={vi.fn()} />);
    const circle = screen.getByRole('button', { name: 'Planifier la prochaine action : Confirmer le dossier · Camille Robin' });
    fireEvent.click(circle);
    const form = screen.getByRole('dialog', { name: 'Planifier la prochaine action' });
    expect(form.getAttribute('data-contact')).toBe('bob');
    expect(form.getAttribute('data-agency')).toBe('agency-1');
    expect(form.hasAttribute('data-edit-id')).toBe(false);
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.remove).not.toHaveBeenCalled();
    expect(fixture.add).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('button', { name: 'Annuler le formulaire' }));
    expect(circle.isConnected).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Planifier la prochaine action' })).toBeNull();
  });

  it('ouvre le détail, permet d’ouvrir la fiche, et termine sans supprimer la tâche', async () => {
    const onSelectContact = vi.fn();
    render(<RappelsView onSelectContact={onSelectContact} />);
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir la tâche : Relancer la banque/ }));
    const panel = screen.getByRole('complementary', { name: 'Détail de la tâche' });
    expect(within(panel).getByText('Demander un retour.')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Ouvrir la fiche client' }));
    expect(onSelectContact).toHaveBeenCalledWith('alice', expect.objectContaining({ status: 'overdue', selectedId: 'old' }), 'rdv');
    fireEvent.click(within(panel).getByRole('button', { name: 'Marquer terminée' }));
    await waitFor(() => expect(fixture.update).toHaveBeenCalledWith({ id: 'old', updates: { completed: true } }));
    expect(fixture.remove).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Terminées' }));
    expect(screen.getByRole('heading', { name: '2 tâches terminées' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Ouvrir la tâche : Relancer la banque/ })).toBeTruthy();
  });

  it.each([true, false])('affiche Ouvrir et cible directement les tâches du bon client (bureau=%s)', (wide) => {
    fixture.wide = wide;
    const onSelectContact = vi.fn();
    render(<RappelsView onSelectContact={onSelectContact} />);
    const action = screen.getByRole('button', { name: 'Ouvrir les tâches de Camille Robin : Confirmer le dossier' });
    expect(action.textContent).toBe('Ouvrir');
    expect(screen.queryByText('Ouvert', { exact: true })).toBeNull();
    fireEvent.click(action);
    expect(onSelectContact).toHaveBeenCalledWith('bob', expect.objectContaining({ status: 'overdue', selectedId: 'recent' }), 'rdv');
    expect(fixture.update).not.toHaveBeenCalled();
  });

  it('garde le détail accessible avec Ouvrir si aucun client n’est lié', () => {
    fixture.wide = false;
    fixture.tasks = [task('solo', 'Tâche sans client', '2000-02-01', { contactId: undefined })];
    const onSelectContact = vi.fn();
    render(<RappelsView onSelectContact={onSelectContact} />);
    const action = screen.getByRole('button', { name: 'Ouvrir le détail : Tâche sans client' });
    expect(action.textContent).toBe('Ouvrir');
    fireEvent.click(action);
    expect(screen.getByRole('dialog', { name: 'Détail de la tâche' })).toBeTruthy();
    expect(onSelectContact).not.toHaveBeenCalled();
  });

  it('restaure les filtres et la tâche ouverte au retour de la fiche client', () => {
    render(<RappelsView onSelectContact={vi.fn()} initialView={{ status: 'overdue', search: 'Élodie', priority: 'all', order: 'due', limit: 12, manualIds: [], selectedId: 'old' }} />);
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('Élodie');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(within(screen.getByRole('complementary')).getByText('Demander un retour.')).toBeTruthy();
  });

  it('sur mobile ouvre un panneau bas et valide un report en conservant l’heure', async () => {
    fixture.wide = false;
    render(<RappelsView onSelectContact={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir la tâche : Relancer la banque/ }));
    const panel = await screen.findByRole('dialog', { name: 'Détail de la tâche' });
    expect(panel.getAttribute('data-side')).toBe('bottom');
    expect(within(panel).getByRole('button', { name: 'Fermer le détail' })).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Reporter' }));
    fireEvent.change(within(panel).getByLabelText('Nouvelle échéance'), { target: { value: '2099-01-03' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Valider le report' }));
    await waitFor(() => expect(fixture.update).toHaveBeenCalledWith({ id: 'old', updates: { dueDate: '2099-01-03T10:15:00+00:00' } }));
    expect(fixture.remove).not.toHaveBeenCalled();
  });

  it('ne ferme pas le détail si le changement n’a pas pu être enregistré', async () => {
    fixture.update.mockRejectedValueOnce(new Error('offline'));
    render(<RappelsView onSelectContact={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir la tâche : Relancer la banque/ }));
    const panel = screen.getByRole('complementary');
    fireEvent.click(within(panel).getByRole('button', { name: 'Marquer terminée' }));
    expect(await within(panel).findByRole('alert')).toBeTruthy();
    expect(fixture.remove).not.toHaveBeenCalled();
  });
});
