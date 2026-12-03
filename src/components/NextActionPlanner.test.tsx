// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENCIES, type Contact, type Task } from '@/types';
import { DEFAULT_TASK_TITLES_IMMOSPHERA, taskTitlesKey } from '@/lib/taskTitlePresets';
import { localReminderDay } from '@/lib/rappelsNavigation';
import TaskModal from './TaskModal';

const { CF, IMMO, NOVA } = { CF: AGENCIES[0], IMMO: AGENCIES[2], NOVA: AGENCIES[1] };
const fixture = vi.hoisted(() => ({ activeAgency: { id: '', name: '' }, user: null as { uid: string } | null, read: vi.fn(), from: vi.fn(), eq: vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ currentUser: fixture.user, activeAgency: fixture.activeAgency }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: fixture.from } }));

beforeEach(() => {
  fixture.activeAgency = CF;
  fixture.user = null;
  fixture.read.mockReset().mockResolvedValue({ data: null, error: null });
  fixture.eq.mockReset().mockReturnValue({ maybeSingle: fixture.read });
  fixture.from.mockReset().mockReturnValue({ select: () => ({ eq: fixture.eq }) });
});

const contacts = [{ id: 'first', name: 'Camille Laurent' }, { id: 'second', name: 'Alex Martin' }] as Contact[];
const existing = (overrides: Partial<Task>): Task => ({
  id: 'existing', title: 'Rendez-vous précédent', completed: false, dueDate: localReminderDay() + 'T09:00',
  agencyId: 'test', createdAt: '2025-01-02T09:00:00Z', contactId: 'first', ...overrides,
});
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const open = (props: Partial<React.ComponentProps<typeof TaskModal>> = {}) => {
  const onClose = vi.fn();
  const onAddTask = vi.fn();
  render(<TaskModal nextAction contacts={contacts} defaultContactId="first" allTasks={[existing({}), existing({ id: 'done', completed: true, title: 'Déjà terminé' })]} onClose={onClose} onAddTask={onAddTask} {...props} />);
  return { onClose, onAddTask };
};
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe('Planifier la prochaine action', () => {
  it('conserve le bon client, montre les conflits actifs et enregistre uniquement à la validation', async () => {
    const { onAddTask, onClose } = open();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Camille Laurent', { exact: true })).toBeTruthy();
    expect(screen.getByText(/Créneau déjà occupé : Rendez-vous précédent/)).toBeTruthy();
    expect(screen.queryByText(/Déjà terminé/)).toBeNull();
    expect(onAddTask).not.toHaveBeenCalled();
    fireEvent.click(button('Relance'));
    fireEvent.click(button('Appeler le client'));
    fireEvent.click(button('Demain'));
    fireEvent.click(button('14:30'));
    fireEvent.click(button(/Priorité et note/));
    fireEvent.click(button('Moyenne'));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Récupérer le devis.' } });
    fireEvent.change(screen.getByLabelText('Canal d’acquisition'), { target: { value: 'Ancien Client' } });
    fireEvent.click(button('Créer l’action'));
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await waitFor(() => expect(onAddTask).toHaveBeenCalledWith({
      contactId: 'first', title: 'Appeler le client', type: 'Relance', priority: 'Moyenne',
      dueDate: localReminderDay(tomorrow) + 'T14:30', completed: false,
      description: 'Récupérer le devis.', contactOrigin: 'Ancien Client',
    }));
    expect(onAddTask).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('permet de changer de client et de mois, puis annule sans créer de tâche', () => {
    const { onAddTask, onClose } = open();
    fireEvent.click(button('Changer'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Client' }), { target: { value: 'second' } });
    fireEvent.click(button('OK'));
    expect(screen.getByText('Alex Martin', { exact: true })).toBeTruthy();
    fireEvent.click(button('Autre date'));
    fireEvent.click(button('Mois suivant'));
    const date = new Date();
    const day = new Date(date.getFullYear(), date.getMonth() + 1, 1, 12);
    const label = day.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const calendarDay = within(document.querySelector('.na-calendar') as HTMLElement).getByRole('button', { name: label });
    fireEvent.click(calendarDay);
    expect(calendarDay.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Annuler'));
    expect(onAddTask).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('affiche l’échec de sauvegarde sans fermer ni effacer le formulaire', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onAddTask = vi.fn().mockRejectedValue(new Error('Impossible d’enregistrer'));
    const { onClose } = open({ onAddTask });
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre de l’action' }), { target: { value: 'Titre à garder' } });
    fireEvent.click(button('Créer l’action'));
    expect((await screen.findByRole('alert')).textContent).toBe('Impossible d’enregistrer');
    expect((within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Titre de l’action' }) as HTMLInputElement).value).toBe('Titre à garder');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignore le cache immobilier et montre les titres de courtage même sans réseau', () => {
    localStorage.setItem(taskTitlesKey(CF.id), JSON.stringify(DEFAULT_TASK_TITLES_IMMOSPHERA));
    open();
    const others = within(screen.getByRole('combobox', { name: 'Autres titres' }));
    expect(others.getByRole('option', { name: 'Att retour banque' })).toBeTruthy();
    expect(others.queryByRole('option', { name: 'Date compromis' })).toBeNull();
  });

  it('lit uniquement les réglages du compte et conserve les titres personnalisés de la bonne agence', async () => {
    fixture.user = { uid: 'courtier-test' };
    fixture.read.mockResolvedValue({ data: {
      task_titles: { [CF.id]: ['Mon suivi financement'], [IMMO.id]: ['Mon suivi immobilier'], [NOVA.id]: ['Mon suivi tournage'] },
      rdv_titles: ['Mon RDV personnalisé'],
    }, error: null });
    open();
    expect(await screen.findByRole('button', { name: 'Mon suivi financement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mon suivi immobilier' })).toBeNull();
    expect(fixture.from).toHaveBeenCalledWith('user_event_templates');
    expect(fixture.eq).toHaveBeenCalledWith('user_id', 'courtier-test');
    fireEvent.click(button('RDV'));
    expect(button('Mon RDV personnalisé')).toBeTruthy();
  });

  it('corrige un ancien modèle Immosphera copié à l’identique dans les réglages du courtage', async () => {
    fixture.user = { uid: 'courtier-test' };
    fixture.read.mockResolvedValue({ data: { task_titles: { [CF.id]: DEFAULT_TASK_TITLES_IMMOSPHERA }, rdv_titles: ['RDV vérifié'] }, error: null });
    open();
    fireEvent.click(button('RDV'));
    expect(await screen.findByRole('button', { name: 'RDV vérifié' })).toBeTruthy();
    fireEvent.click(button('Tâche'));
    const others = within(screen.getByRole('combobox', { name: 'Autres titres' }));
    expect(others.getByRole('option', { name: 'Att retour banque' })).toBeTruthy();
    expect(others.queryByRole('option', { name: "Att offre d'achat" })).toBeNull();
  });

  it('suit l’agence du rappel en vue toutes les agences et ne crée rien dans une autre société', async () => {
    fixture.activeAgency = { id: 'all', name: 'Toutes les agences' };
    const { onAddTask } = open({ nextActionAgencyId: IMMO.id });
    const others = within(screen.getByRole('combobox', { name: 'Autres titres' }));
    expect(others.getByRole('option', { name: 'Date compromis' })).toBeTruthy();
    expect(others.queryByRole('option', { name: 'Att retour banque' })).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Autres titres' }), { target: { value: 'Date compromis' } });
    fireEvent.click(button('Créer l’action'));
    await waitFor(() => expect(onAddTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Date compromis', agencyId: IMMO.id })));
  });

  it('laisse le formulaire classique inchangé hors de la prochaine action', () => {
    open({ nextAction: false });
    expect(screen.getByText('Planifier la prochaine tâche', { exact: true })).toBeTruthy();
    expect(button('Créer la tâche')).toBeTruthy();
    expect(screen.queryByText('Récapitulatif')).toBeNull();
  });
});
