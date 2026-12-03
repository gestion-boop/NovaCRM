// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClientProfileView from './ClientProfileView';
import { CLIENT_TASKS_TAB } from '@/lib/clientProfileNavigation';

import type { Task } from '@/types';

const fx = vi.hoisted(() => ({
  mobile: false,
  canChat: true,
  stage: 'stage-1',
  rpc: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  tasks: [] as Task[],
  notes: [] as { id: string; lead_id: string; body: string; created_at: string }[],
  contact: { id: 'client-test', agencyId: 'agency-test', name: 'Camille Martin', type: 'Acquéreur', phone: '0600000000', email: 'camille@example.invalid', comments: '', createdAt: '2025-01-02' },
}));
vi.mock('@/lib/supabase', () => {
  const builder = (table: string): any => {
    const data = table === 'pipelines' ? [{ id: 'p1', name: 'Pipeline test', owner_id: null }]
      : table === 'pipeline_stages' ? [{ id: 'stage-1', name: 'Prise de contact' }, { id: 'stage-2', name: 'Montage' }]
      : table === 'leads' ? { stage_id: fx.stage, pipeline_id: 'p1' }
      : table === 'comments' ? fx.notes
      : table === 'client_guest_access' ? null : [];
    const result = Promise.resolve({ data, error: null });
    return new Proxy({}, { get: (_target, key) => {
      if (key === 'then') return result.then.bind(result);
      if (key === 'insert') return (value: unknown) => { fx.insert(table, value); return result; };
      return () => builder(table);
    } });
  };
  return { supabase: { from: builder, channel: () => builder('channel'), removeChannel: vi.fn(), auth: { getSession: async () => ({ data: { session: null } }) }, rpc: async (name: string, value: any) => { fx.rpc(name, value); fx.stage = value.p_stage_id; return { error: null }; } } };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'user-test', email: 'agent@example.invalid', displayName: 'Agent' }, userProfile: { role: 'agent', agencyIds: fx.canChat ? [fx.contact.agencyId] : [] } }) }));
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => ({ contacts: [fx.contact], updateContact: { mutateAsync: fx.update } }), matchesAgency: () => true }));
vi.mock('@/hooks/useDeals', () => ({ useDeals: () => ({ deals: [] }) }));
vi.mock('@/hooks/useTasks', () => ({ useTasks: () => ({ tasks: fx.tasks }) }));
vi.mock('@/hooks/useApporteurs', () => ({ useApporteurs: () => ({ apporteurs: [] }) }));
vi.mock('@/hooks/useAssignableUsers', () => ({ useAssignableUsers: () => [] }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => fx.mobile, useIsCoarsePointer: () => fx.mobile }));
vi.mock('@/hooks/useLeadChat', () => ({ useLeadChat: () => ({ messages: [] }) }));
vi.mock('@/hooks/useDocumentRequests', () => ({ useDocumentRequests: () => ({ requests: [] }), DOC_REQUEST_STATUS_LABELS: {}, DOC_CATEGORIES: [] }));

function open(mobile: boolean, initialTab?: typeof CLIENT_TASKS_TAB) {
  fx.mobile = mobile;
  fx.stage = 'stage-1';
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nova = vi.fn();
  render(<QueryClientProvider client={client}><ClientProfileView clientId={fx.contact.id} onBack={vi.fn()} onOpenNova={nova} initialTab={initialTab} /></QueryClientProvider>);
  return nova;
}
afterEach(() => { cleanup(); fx.tasks = []; fx.notes = []; fx.canChat = true; vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe('fiche client remaniée', () => {
  it('ne propose pas Appeler sur PC et mène aux Notes et aux Détails', async () => {
    open(false);
    expect(screen.queryByRole('link', { name: 'Appeler' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copier le numéro de téléphone' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les notes' }));
    expect(screen.getByRole('button', { name: 'Ajouter une note' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Détails' }));
    expect(screen.getByRole('heading', { name: 'Détails du dossier' })).toBeTruthy();
  });

  it.each([false, true])('montre le contenu des notes récentes dans Activité (mobile=%s)', async (mobile) => {
    const row = (id: string, created_at: string, body: string, lead_id = fx.contact.id) => ({ id, lead_id, body, created_at });
    fx.notes = [
      row('oldest', '2026-10-28', 'Note ancienne'),
      row('second', '2026-11-02', 'Justificatifs reçus.'),
      row('latest', '2026-11-04', '**Retour banque**\nRelancer vendredi.\nPréparer le dossier.'),
      row('third', '2026-10-31', 'Le client a rappelé.'),
      row('other', '2026-11-06', 'Autre fiche, texte à ne pas afficher', 'autre-client'),
    ];
    open(mobile);
    const latest = await screen.findByLabelText(/Lire la note : Retour banque/);
    const section = screen.getByRole('region', { name: 'Activité récente' });
    expect(within(latest).getByText('Relancer vendredi. Préparer le dossier.')).toBeTruthy();
    expect(within(section).getAllByRole('listitem')).toHaveLength(3);
    expect(within(section).queryByText(/Autre fiche/)).toBeNull();
    expect(within(section).queryByText('Note ancienne')).toBeNull();
    expect(latest.closest('details')?.open).toBe(false);
    fireEvent.click(latest);
    expect(latest.closest('details')?.open).toBe(true);
    expect(latest.closest('details')?.querySelector('p')?.textContent).toBe('Relancer vendredi.\nPréparer le dossier.');
    expect(screen.getByRole('button', { name: 'Activité' }).getAttribute('aria-current')).toBe('page');
    expect(fx.insert).not.toHaveBeenCalled();
    fireEvent.click(within(section).getByRole('button', { name: 'Voir les notes' }));
    expect(screen.getByRole('button', { name: 'Ajouter une note' })).toBeTruthy();
    expect(screen.getByText('Note ancienne')).toBeTruthy();
  });

  it('met en évidence les adresses et garde les raccourcis distincts', async () => {
    const url = 'https://exemple.fr/visite?vue=360';
    fx.notes = [{ id: 'link-note', lead_id: fx.contact.id, body: `Compte rendu : ${url}.`, created_at: '2026-11-04' }];
    open(false);
    const summary = await screen.findByLabelText(/Lire la note :/);
    const card = summary.closest('details')!;
    const mark = summary.querySelector('mark');
    expect(mark?.textContent).toBe(url);
    expect(mark?.closest('a')).toBeNull();
    fireEvent.click(summary);
    const link = within(card).getByRole('link', { name: url });
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getByRole('button', { name: 'Voir les notes' }).className).not.toBe(link.className);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les tâches et rendez-vous' }));
    expect(screen.getByRole('button', { name: 'Tâches' }).getAttribute('aria-current')).toBe('page');
  });

  it('ouvre directement l’onglet Tâches quand la fiche vient de Rappels', () => {
    open(false, CLIENT_TASKS_TAB);
    const navigation = screen.getByRole('navigation', { name: 'Rubriques de la fiche' });
    expect(within(navigation).getByRole('button', { name: 'Tâches' }).getAttribute('aria-current')).toBe('page');
    expect(within(navigation).getByRole('button', { name: 'RDV' }).hasAttribute('aria-current')).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Activité récente' })).toBeNull();
  });

  it('affiche les raccourcis permanents, Chat et Mail sans case Suivi', async () => {
    open(false);
    const actions = screen.getByRole('group', { name: 'Actions de la fiche' });
    await within(actions).findByRole('button', { name: /Prise de contact/ });
    expect(within(actions).getAllByRole('button')).toHaveLength(3);
    const navigation = screen.getByRole('navigation', { name: 'Rubriques de la fiche' });
    expect(within(navigation).getAllByRole('button').map(button => button.textContent))
      .toEqual(['Activité', 'Tâches', 'RDV', 'Notes', 'Chat', 'Mail', 'Documents', 'Détails']);
    const mail = within(navigation).getByRole('button', { name: 'Mail' });
    fireEvent.click(mail);
    expect(mail.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('heading', { name: 'E-mails' })).toBeTruthy();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Chat' }));
    expect(screen.getByRole('heading', { name: 'Chat' })).toBeTruthy();
    expect(screen.getByText('Aucune personne invitée sur ce dossier')).toBeTruthy();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Détails' }));
    fireEvent.click(within(navigation).getByRole('button', { name: 'Notes' }));
    expect(screen.getByRole('button', { name: 'Ajouter une note' })).toBeTruthy();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Activité' }));
    expect(within(navigation).getByRole('button', { name: 'Activité' }).getAttribute('aria-current')).toBe('page');
  });

  it('signale uniquement les tâches ouvertes en retard de la fiche, même sur l’onglet sélectionné', () => {
    const task = { id: 'todo-overdue', title: 'Rappeler', dueDate: '2000-01-01', contactId: fx.contact.id, completed: false } as Task;
    const future = { ...task, id: 'future', dueDate: '2099-01-01' };
    const completed = { ...task, id: 'done', completed: true };
    const distantClient = { ...task, id: 'other', contactId: 'other-contact' };
    fx.tasks = [task, { ...task, id: 'todo-overdue-2' }, future, completed, distantClient];
    open(false);
    const navigation = screen.getByRole('navigation', { name: 'Rubriques de la fiche' });
    const tasks = within(navigation).getByRole('button', { name: 'Tâches : 2 tâches en retard' });
    expect(tasks.classList.contains('bg-red-700')).toBe(true);
    fireEvent.click(tasks);
    expect(tasks.getAttribute('aria-current')).toBe('page');
    expect(tasks.classList.contains('bg-red-700')).toBe(true);
    cleanup();

    fx.tasks = [future, { ...task, completed: true }, completed, distantClient];
    open(false);
    const neutral = within(screen.getByRole('navigation', { name: 'Rubriques de la fiche' })).getByRole('button', { name: 'Tâches' });
    expect(neutral.classList.contains('bg-red-700')).toBe(false);
  });

  it('garde Mail accessible aux personnes qui n’ont pas accès au chat', () => {
    fx.canChat = false;
    open(false);
    const navigation = screen.getByRole('navigation', { name: 'Rubriques de la fiche' });
    expect(within(navigation).queryByRole('button', { name: 'Chat' })).toBeNull();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Mail' }));
    expect(screen.getByRole('heading', { name: 'E-mails' })).toBeTruthy();
  });

  it.each([false, true])('ouvre directement la discussion Nova depuis la mascotte centrée (mobile=%s)', async (mobile) => {
    const nova = open(mobile);
    fireEvent.click(screen.getByRole('button', { name: 'Documents' }));
    const trigger = screen.getByRole('button', { name: "Nova" });
    expect(trigger.querySelector('img')?.getAttribute('src')).toBe('/nova-mascotte/states/nova-idle.png');
    expect(trigger.classList.contains('justify-self-center')).toBe(true);
    fireEvent.click(trigger);
    expect(nova).toHaveBeenCalledTimes(1);
    expect(nova).toHaveBeenCalledWith();
    expect(screen.queryByRole('dialog', { name: 'Outils Nova' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Documents' }).getAttribute('aria-current')).toBe('page');
  });

  it('place Appeler sur mobile et attend une validation avant de déplacer le dossier', async () => {
    open(true);
    expect(screen.getByRole('link', { name: 'Appeler' }).getAttribute('href')).toBe('tel:0600000000');
    fireEvent.click(await screen.findByRole('button', { name: /Prise de contact · 1\/2/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Pipeline' });
    expect(sheet.getAttribute('data-side')).toBe('bottom');
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Montage' }));
    expect(fx.rpc).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Valider le changement' }));
    await waitFor(() => expect(fx.rpc).toHaveBeenCalledWith('change_lead_stage', expect.objectContaining({ p_lead_id: 'client-test', p_stage_id: 'stage-2' })));
  });

  it('enregistre le compte rendu comme une note non partagée du bon client', async () => {
    open(false);
    fireEvent.click(screen.getByRole('button', { name: 'Compte rendu' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Texte du compte rendu' }), { target: { value: 'Rappeler demain.' } });
    expect(fx.insert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la note' }));
    await waitFor(() => expect(fx.insert).toHaveBeenCalledWith('comments', expect.objectContaining({ lead_id: 'client-test', is_shared: false, body: expect.stringContaining('Rappeler demain.') })));
  });
  it('affiche les coordonnées dans l’en-tête et sauvegarde les ajouts uniquement depuis Modifier la fiche', async () => {
    open(false);
    const coordonnees = screen.getByRole('region', { name: 'Coordonnées du client' });
    expect(within(coordonnees).getByRole('link', { name: fx.contact.email })).toBeTruthy();
    expect(within(coordonnees).getByText(fx.contact.phone)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Détails' }));
    expect(screen.queryByRole('button', { name: /Ajouter un autre numéro/ })).toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Autres actions' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Modifier la fiche' }));
    await screen.findByRole('heading', { name: 'Modifier la fiche' });
    const extra = screen.getByRole('region', { name: 'Coordonnées et contacts supplémentaires' });
    fireEvent.click(within(extra).getByRole('button', { name: /Ajouter un autre numéro/ }));
    fireEvent.change(within(extra).getByRole('textbox', { name: 'Numéro supplémentaire' }), { target: { value: '0600000001' } });
    fireEvent.click(within(extra).getByRole('button', { name: 'Valider' }));
    await within(extra).findByRole('button', { name: /Ajouter un autre numéro/ });
    fireEvent.click(within(extra).getByRole('button', { name: /Ajouter un contact/ }));
    fireEvent.change(within(extra).getByLabelText('Lien avec le client'), { target: { value: 'Notaire' } });
    fireEvent.change(within(extra).getByRole('textbox', { name: 'E-mail du contact ajouté' }), { target: { value: 'contact@example.invalid' } });
    fireEvent.click(within(extra).getByRole('button', { name: 'Valider' }));
    await within(extra).findByRole('button', { name: /Ajouter un contact/ });
    expect(fx.update).not.toHaveBeenCalled();
    fireEvent.submit(extra.closest('form')!);
    await waitFor(() => expect(fx.update).toHaveBeenCalledWith({ id: fx.contact.id, updates: expect.objectContaining({
      coordonneesSupp: [expect.objectContaining({ type: 'phone', value: '0600000001' })],
      autresContacts: [expect.objectContaining({ relation: 'Notaire', email: 'contact@example.invalid' })],
    }) }));
  });

  it.each([[-2, 'red', 'En retard'], [0, 'orange', 'Aujourd’hui'], [1, 'orange', 'Demain'], [4, 'green', null]] as const)(
    'affiche une prochaine action compacte avec le bon repère visuel (J%j)',
    (delta, tone, label) => {
      const date = new Date();
      date.setDate(date.getDate() + delta);
      const dueDate = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
      fx.tasks = [{ id: 'todo-1', title: 'Rappeler le client', dueDate, contactId: fx.contact.id, completed: false } as Task];
      open(false);
      const action = screen.getByRole('button', { name: /Prochaine action Rappeler le client/ });
      expect(action.getAttribute('data-tone')).toBe(tone);
      expect(action.classList.contains('h-12')).toBe(true);
      if (label) {
        const status = within(action).getByText(label);
        expect(status.classList.contains('whitespace-nowrap')).toBe(true);
        expect(status.classList.contains('truncate')).toBe(false);
      }
    },
  );

  it('affiche et défile les résultats intermédiaires, puis garde la fin de la phrase en arrêtant', async () => {
    function result(text: string, isFinal: boolean) {
      return { results: [Object.assign([{ transcript: text }], { isFinal })] };
    }
    class Recognition {
      static current: Recognition;
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((event: ReturnType<typeof result>) => void) | null = null;
      onend: (() => void) | null = null;
      constructor() { Recognition.current = this; }
      start() {}
      stop() {}
      abort() {}
    }
    vi.stubGlobal('SpeechRecognition', Recognition);
    open(false);
    fireEvent.click(screen.getByRole('button', { name: 'Compte rendu' }));
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Texte du compte rendu' });
    Object.defineProperty(field, 'scrollHeight', { configurable: true, value: 280 });
    fireEvent.change(field, { target: { value: 'Suivi client\nPoint du jour :' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dicter' }));
    const rec = Recognition.current;
    expect(rec.interimResults).toBe(true);
    act(() => rec.onresult?.(result('Le client', false)));
    expect(field.value).toBe('Suivi client\nPoint du jour : Le client');
    act(() => rec.onresult?.(result('Le client rappelle demain', false)));
    expect(field.value).toBe('Suivi client\nPoint du jour : Le client rappelle demain');
    expect(field.scrollTop).toBe(280);
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer la note' });
    expect(save.disabled).toBe(true);
    act(() => rec.onresult?.(result('Le client rappelle demain matin.', true)));
    act(() => rec.onend?.());
    expect(save.disabled).toBe(false);
    expect(field.value).toBe('Suivi client\nPoint du jour : Le client rappelle demain matin.');
    fireEvent.click(save);
    await waitFor(() => expect(fx.insert).toHaveBeenCalledWith('comments', expect.objectContaining({ body: expect.stringContaining('Le client rappelle demain matin.') })));
  });

});
