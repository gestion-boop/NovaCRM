// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENCIES } from '@/types';
import Sidebar, { type SidebarProps } from './Sidebar';

const fixture = vi.hoisted(() => ({ profile: { role: 'super_admin', displayName: 'Camille Laurent (NovaVisio)', email: 'demo@example.invalid', agencyIds: [] as string[] } }));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, userProfile: fixture.profile, activeAgency: { name: 'Conseils Finances' } }),
}));

beforeEach(() => {
  fixture.profile.role = 'super_admin';
  fixture.profile.agencyIds = [];
  localStorage.clear();
});
afterEach(cleanup);

function open(props: Partial<SidebarProps> = {}) {
  const handlers = { onSelectNav: vi.fn(), onSelectAgency: vi.fn(), onSignOut: vi.fn(), onCloseMobile: vi.fn(), onOpenInNewTab: vi.fn(), onOpenProfile: vi.fn(), onToggleTheme: vi.fn() };
  render(<Sidebar currentNav="accueil" selectedAgency={AGENCIES[0]} mobileOpen isDarkMode {...handlers} {...props} />);
  return handlers;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('Menu NovaCRM', () => {
  it('donne accès aux quatre raccourcis et conserve la fermeture et la navigation', () => {
    const h = open({ unreadRemindersCount: 14 });
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy();
    expect(button(/Changer d’agence : Conseils Finances/)).toBeTruthy();
    expect(button('Accueil').getAttribute('aria-current')).toBe('page');
    expect(button('Rappels 14')).toBeTruthy();
    expect(button('Agenda')).toBeTruthy();
    expect(button('Pipeline')).toBeTruthy();
    fireEvent.click(button('Clients'));
    expect(h.onSelectNav).toHaveBeenCalledWith('clients');
    expect(h.onCloseMobile).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Fermer le menu'));
    expect(h.onCloseMobile).toHaveBeenCalledTimes(2);
  });

  it('ne montre que les sociétés autorisées et sépare le compte de l’agence active', () => {
    fixture.profile.role = 'commercial';
    fixture.profile.agencyIds = [AGENCIES[0].id];
    const h = open();
    expect(screen.queryByRole('button', { name: /Changer d’agence/ })).toBeNull();
    expect(screen.queryByText(/NovaVisio/i)).toBeNull();
    fireEvent.click(button(/Mon compte/));
    expect(screen.getByText('Camille Laurent')).toBeTruthy();
    fireEvent.click(button('Mon profil'));
    expect(h.onOpenProfile).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Déconnexion'));
    expect(h.onSignOut).toHaveBeenCalledTimes(1);
  });

  it('garde le changement de compagnie, le thème et le nouvel onglet utilisables', () => {
    const h = open();
    fireEvent.click(button(/Changer d’agence/));
    fireEvent.click(button('Immosphera'));
    expect(h.onSelectAgency).toHaveBeenCalledWith(AGENCIES[2]);
    expect(button(/Changer d’agence/).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('switch', { name: 'Mode sombre' }));
    expect(h.onToggleTheme).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Ouvrir « Agenda » dans un nouvel onglet'));
    expect(h.onOpenInNewTab).toHaveBeenCalledWith('agenda');
  });

  it('garde les destinations existantes et leurs sélecteurs de visite guidée', () => {
    const h = open({ unreadMailCount: 5, unreadMessagesCount: 2 });
    expect(screen.queryByRole('button', { name: 'Chat Équipe 2' })).toBeNull();
    fireEvent.click(button('Échanges 7'));
    const list = document.getElementById('nv-menu-group-echanges')!;
    expect(within(list).getByRole('button', { name: 'Chat Équipe 2' }).getAttribute('data-tour')).toBe('nav-chat');
    expect(within(list).getByRole('button', { name: 'Mail 5' })).toBeTruthy();
    fireEvent.click(button('Outils de l’agence'));
    expect(button('Documents')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réserver caméra' })).toBeNull();
    fireEvent.click(button('Paramètres'));
    expect(h.onSelectNav).toHaveBeenCalledWith('parametres');
  });

  it('rend le chat et Nova accessibles au guide dès l’ouverture', () => {
    open({ tourOpen: true });
    expect(button('Chat Équipe').getAttribute('data-tour')).toBe('nav-chat');
    expect(button('Nova').getAttribute('data-tour')).toBe('nav-assistant-ia');
  });

  it('rend le focus au bouton qui a ouvert le panneau', async () => {
    function Demo() {
      const [visible, setVisible] = useState(false);
      return <><button type="button" onClick={() => setVisible(true)}>Ouvrir le menu</button>
        <Sidebar currentNav="accueil" selectedAgency={AGENCIES[0]} mobileOpen={visible}
          onSelectNav={vi.fn()} onSelectAgency={vi.fn()} onSignOut={vi.fn()} onCloseMobile={() => setVisible(false)} /></>;
    }
    render(<Demo />);
    const trigger = button('Ouvrir le menu');
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(button('Fermer le menu'));
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
