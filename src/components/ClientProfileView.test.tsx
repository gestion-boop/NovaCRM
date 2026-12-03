// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClientProfileView from './ClientProfileView';

const fx = vi.hoisted(() => ({
  mobile: false,
  stage: 'stage-1',
  rpc: vi.fn(),
  insert: vi.fn(),
  contact: { id: 'client-test', agencyId: 'agency-test', name: 'Camille Martin', type: 'Acquéreur', phone: '0600000000', email: 'camille@example.invalid', comments: '', createdAt: '2025-01-02' },
}));
vi.mock('@/lib/supabase', () => {
  const builder = (table: string): any => {
    const data = table === 'pipelines' ? [{ id: 'p1', name: 'Pipeline test', owner_id: null }]
      : table === 'pipeline_stages' ? [{ id: 'stage-1', name: 'Prise de contact' }, { id: 'stage-2', name: 'Montage' }]
      : table === 'leads' ? { stage_id: fx.stage, pipeline_id: 'p1' }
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
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'user-test', email: 'agent@example.invalid', displayName: 'Agent' }, userProfile: { role: 'agent' } }) }));
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => ({ contacts: [fx.contact], updateContact: { mutateAsync: vi.fn() } }), matchesAgency: () => true }));
vi.mock('@/hooks/useDeals', () => ({ useDeals: () => ({ deals: [] }) }));
vi.mock('@/hooks/useTasks', () => ({ useTasks: () => ({ tasks: [] }) }));
vi.mock('@/hooks/useApporteurs', () => ({ useApporteurs: () => ({ apporteurs: [] }) }));
vi.mock('@/hooks/useAssignableUsers', () => ({ useAssignableUsers: () => [] }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => fx.mobile, useIsCoarsePointer: () => fx.mobile }));
vi.mock('@/hooks/useLeadChat', () => ({ useLeadChat: () => ({ messages: [] }) }));
vi.mock('@/hooks/useDocumentRequests', () => ({ useDocumentRequests: () => ({ requests: [] }), DOC_REQUEST_STATUS_LABELS: {}, DOC_CATEGORIES: [] }));

function open(mobile: boolean) {
  fx.mobile = mobile;
  fx.stage = 'stage-1';
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nova = vi.fn();
  render(<QueryClientProvider client={client}><ClientProfileView clientId={fx.contact.id} onBack={vi.fn()} onOpenNova={nova} /></QueryClientProvider>);
  return nova;
}
afterEach(() => { cleanup(); vi.clearAllMocks(); });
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
});
