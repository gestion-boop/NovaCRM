// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileBottomNav } from './MobileBottomNav';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ activeAgency: { name: 'NovaVisio' } }) }));
vi.mock('@/hooks/useModaleOuverte', () => ({ useModaleOuverte: () => false }));

afterEach(cleanup);

describe('barre de navigation mobile unifiée', () => {
  it.each(['accueil', 'clients', 'pipeline', 'mail', 'agenda', 'parametres'])('garde les cinq mêmes raccourcis dans %s', (currentNav) => {
    render(<MobileBottomNav currentNav={currentNav} onNavigate={vi.fn()} onOpenDictation={vi.fn()} onOpenMobileMenu={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Accueil', 'Clients', 'Dicter à Nova', 'Pipeline', 'Menu']);
    expect(buttons.filter((button) => button.getAttribute('aria-current') === 'page').map((button) => button.textContent))
      .toEqual(({ accueil: ['Accueil'], clients: ['Clients'], pipeline: ['Pipeline'] } as Record<string, string[]>)[currentNav] || []);
  });

  it('garde les actions de navigation, de dictée et de menu', () => {
    const onNavigate = vi.fn(), onOpenDictation = vi.fn(), onOpenMobileMenu = vi.fn();
    render(<MobileBottomNav currentNav="mail" menuOpen onNavigate={onNavigate} onOpenDictation={onOpenDictation} onOpenMobileMenu={onOpenMobileMenu} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clients' }));
    expect(onNavigate).toHaveBeenCalledWith('clients');
    fireEvent.click(screen.getByRole('button', { name: 'Dicter à Nova' }));
    expect(onOpenDictation).toHaveBeenCalledTimes(1);
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(menu);
    expect(onOpenMobileMenu).toHaveBeenCalledTimes(1);
  });
});
