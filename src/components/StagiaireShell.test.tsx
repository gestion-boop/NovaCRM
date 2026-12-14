// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StagiaireShell } from './StagiaireShell';

const auth = vi.hoisted(() => ({ userProfile: { internAllowedModules: [] as string[] }, logout: vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: async () => ({ data: [] }) }) } }));
vi.mock('./StagiaireHome', () => ({ StagiaireHome: () => <div>Accueil test</div> }));
vi.mock('./InternalProjectBoard', () => ({ InternalProjectBoard: () => null }));
vi.mock('./DocumentsView', () => ({ default: () => null }));
vi.mock('./AgendaView', () => ({ default: () => null }));
vi.mock('./NotesView', () => ({ default: () => null }));
vi.mock('./ChatViewSupabase', () => ({ default: ({ conversationsOnly }: { conversationsOnly?: boolean }) =>
  <div>{conversationsOnly ? 'Conversations privées' : 'Canaux de projets'}</div> }));

afterEach(cleanup);

describe('Messagerie stagiaire', () => {
  it('ne montre aucune entrée de messagerie sans permission', () => {
    auth.userProfile.internAllowedModules = [];
    render(<StagiaireShell />);
    expect(screen.queryByRole('button', { name: /notifications de la messagerie/i })).toBeNull();
    expect(screen.queryByText('Messages')).toBeNull();
  });
  it('ouvre uniquement les conversations depuis la clochette', () => {
    auth.userProfile.internAllowedModules = ['messages'];
    render(<StagiaireShell />);
    fireEvent.click(screen.getByRole('button', { name: /notifications de la messagerie/i }));
    expect(screen.getByText('Conversations privées')).toBeTruthy();
    expect(screen.queryByText('Canaux de projets')).toBeNull();
  });
});
