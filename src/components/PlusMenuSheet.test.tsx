// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlusMenuSheet } from './PlusMenuSheet';

afterEach(cleanup);

describe('feuille de choix du bouton + global', () => {
  it('ne rend rien quand elle est fermée', () => {
    const { container } = render(
      <PlusMenuSheet open={false} onClose={vi.fn()} onAddContact={vi.fn()} onAddReminder={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('propose les deux entrées « Ajouter un contact » et « Ajouter une alerte / rappel »', () => {
    render(<PlusMenuSheet open onClose={vi.fn()} onAddContact={vi.fn()} onAddReminder={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Ajouter un contact/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Ajouter une alerte \/ rappel/ })).toBeTruthy();
  });

  it('chaque entrée est un bouton d’au moins 44 px de haut', () => {
    render(<PlusMenuSheet open onClose={vi.fn()} onAddContact={vi.fn()} onAddReminder={vi.fn()} />);
    for (const name of [/Ajouter un contact/, /Ajouter une alerte \/ rappel/]) {
      const bouton = screen.getByRole('button', { name });
      expect(bouton.className).toContain('min-h-[64px]');
    }
  });

  it('« Ajouter un contact » appelle onAddContact, « Ajouter une alerte / rappel » appelle onAddReminder', () => {
    const onAddContact = vi.fn();
    const onAddReminder = vi.fn();
    render(<PlusMenuSheet open onClose={vi.fn()} onAddContact={onAddContact} onAddReminder={onAddReminder} />);
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un contact/ }));
    expect(onAddContact).toHaveBeenCalledTimes(1);
    expect(onAddReminder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter une alerte \/ rappel/ }));
    expect(onAddReminder).toHaveBeenCalledTimes(1);
  });

  it('se ferme par le bouton Fermer, le fond et la touche Échap', () => {
    const onClose = vi.fn();
    render(<PlusMenuSheet open onClose={onClose} onAddContact={vi.fn()} onAddReminder={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
