// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StagiaireShell } from './StagiaireShell';

const mocks = vi.hoisted(() => ({
  auth: { userProfile: { internAllowedModules: [] as string[] }, currentUser: { uid: 'intern' }, logout: vi.fn() },
  data: [] as any[],
  queried: vi.fn(),
  written: vi.fn(),
  notify: null as null | (() => void),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/lib/supabase', () => ({ supabase: {
  from: (table: string) => {
    if (table !== 'notifications') return { select: async () => ({ data: [] }) };
    let isUpdate = false;
    const eqs: Record<string, string> = {};
    const q: any = {
      select: () => q,
      eq: (key: string, value: string) => { eqs[key] = value; return q; },
      is: () => q, order: () => q, limit: () => q,
      or: (filter: string) => { mocks.queried(filter); return q; },
      update: () => { isUpdate = true; return q; },
      then: (resolve: any) => {
        if (isUpdate) {
          mocks.written(eqs);
          mocks.data = mocks.data.map((a) => a.id === eqs.id ? { ...a, is_read: true } : a);
        }
        resolve({ data: mocks.data, error: null });
      },
    };
    return q;
  },
  channel: () => {
    const channel = {
      on: (_: string, __: object, callback: () => void) => { mocks.notify = callback; return channel; },
      subscribe: () => channel,
    };
    return channel;
  },
  removeChannel: vi.fn(),
} }));
vi.mock('./StagiaireHome', () => ({ StagiaireHome: () => <div>Accueil test</div> }));
vi.mock('./InternalProjectBoard', () => ({ InternalProjectBoard: () => null }));
vi.mock('./DocumentsView', () => ({ default: () => null }));
vi.mock('./AgendaView', () => ({ default: () => null }));
vi.mock('./NotesView', () => ({ default: () => null }));
vi.mock('./ChatViewSupabase', () => ({ default: ({ conversationsOnly, initialConversationId, initialHighlightMessageId }: any) =>
  <div>{conversationsOnly ? 'Conversations privées' : 'Canaux de projets'}{initialConversationId && ` : ${initialConversationId} / ${initialHighlightMessageId}`}</div> }));

const conversation = '11111111-2222-3333-4444-555555555555';
const message = 'aaaa0000-1111-2222-3333-444444444444';
const legacy = { id: 'legacy', title: 'Collègue Nova Visio', body: 'Nouveau message', link: `/messagerie?highlight=${message}`, entity_id: conversation, entity_type: 'conversation', is_read: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.data = [];
  mocks.notify = null;
  mocks.auth.userProfile.internAllowedModules = ['messages'];
});
afterEach(cleanup);

describe('Clochette de la messagerie stagiaire', () => {
  it('ne montre aucune entrée de messagerie sans permission', () => {
    mocks.auth.userProfile.internAllowedModules = [];
    render(<StagiaireShell />);
    expect(screen.queryByRole('button', { name: /notifications de la messagerie/i })).toBeNull();
    expect(screen.queryByText('Messages')).toBeNull();
    expect(mocks.queried).not.toHaveBeenCalled();
  });

  it('ouvre le panneau même sans notification, sans changer de page', async () => {
    render(<StagiaireShell />);
    fireEvent.click(screen.getByRole('button', { name: /notifications de la messagerie/i }));
    expect(await screen.findByText('Aucune notification de message pour l’instant.')).toBeTruthy();
    expect(screen.getByText('Accueil test')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Fermer les notifications' }), { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Notifications des conversations' })).toBeNull();
  });

  it('reçoit une alerte en direct puis ouvre le bon message historique et le marque lu', async () => {
    render(<StagiaireShell />);
    await waitFor(() => expect(mocks.notify).toBeTruthy());
    await act(async () => { mocks.data = [legacy]; mocks.notify?.(); });
    const bell = await screen.findByRole('button', { name: /1 non lu/ });
    fireEvent.click(bell);
    fireEvent.click(await screen.findByRole('button', { name: /Collègue Nova Visio/ }));
    expect(await screen.findByText(`Conversations privées : ${conversation} / ${message}`)).toBeTruthy();
    await waitFor(() => expect(mocks.written).toHaveBeenCalledWith({ user_id: 'intern', id: 'legacy' }));
    expect(await screen.findByRole('button', { name: /0 non lu/ })).toBeTruthy();
  });

  it('accepte les liens récents, mais pas les canaux ni les liens externes', async () => {
    const href = `/messagerie?conversation=${conversation}&message=${message}`;
    mocks.data = [
      { ...legacy, id: 'modern', title: 'Message direct récent', entity_type: 'message', link: href },
      { ...legacy, id: 'external', title: 'Lien externe', link: 'https://example.com' + href },
      { ...legacy, id: 'channel', title: 'Projet privé', link: `/messagerie?channel=${conversation}&message=${message}` },
    ];
    render(<StagiaireShell />);
    fireEvent.click(await screen.findByRole('button', { name: /1 non lu/ }));
    expect(await screen.findByText('Message direct récent')).toBeTruthy();
    expect(screen.queryByText('Lien externe')).toBeNull();
    expect(screen.queryByText('Projet privé')).toBeNull();
    expect(mocks.queried).toHaveBeenCalledWith(expect.stringContaining('entity_type.eq.conversation'));
  });
});
