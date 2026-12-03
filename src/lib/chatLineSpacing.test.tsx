// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { compactChatLineSpacing, pasteCompactChatText } from './chatLineSpacing';

afterEach(cleanup);

function Editor({ original = '' }: { original?: string }) {
  const [text, setText] = useState(compactChatLineSpacing(original));
  return (
    <>
      <textarea aria-label="Message" value={text} onChange={(e) => setText(e.target.value)}
        onPaste={(e) => pasteCompactChatText(e, setText)} />
      <p data-testid="message-preview">{compactChatLineSpacing(text)}</p>
    </>
  );
}

describe('espacement du texte collé dans le chat', () => {
  it('limite les lignes vides multiples et garde les retours simples, les paragraphes, les liens et les mentions', () => {
    const text = 'Bonjour @Camille\r\nSuite du message\r\n\r\nPremier paragraphe\r\n \r\n\u00a0\r\nhttps://exemple.fr/dossier';
    expect(compactChatLineSpacing(text))
      .toBe('Bonjour @Camille\nSuite du message\n\nPremier paragraphe\n\nhttps://exemple.fr/dossier');
  });

  it('remplace la sélection lors du collage et conserve le curseur après le texte', async () => {
    render(<Editor original="Avant [ancien] après" />);
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
    field.setSelectionRange(6, 14);
    const clipboardData = { items: [{ kind: 'string' }], getData: () => 'Bonjour\n\n\n\nMerci' };

    expect(fireEvent.paste(field, { clipboardData })).toBe(false);
    expect(field.value).toBe('Avant Bonjour\n\nMerci après');
    await waitFor(() => expect(field.selectionStart).toBe('Avant Bonjour\n\nMerci'.length));
    expect(field.selectionEnd).toBe(field.selectionStart);
    expect(screen.getByTestId('message-preview').textContent).toBe(field.value);
  });

  it('garde le collage natif s’il n’y a rien à compacter ou si une pièce jointe est présente', () => {
    render(<Editor />);
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
    expect(fireEvent.paste(field, { clipboardData: { items: [{ kind: 'string' }], getData: () => 'A\n\nB' } }))
      .toBe(true);
    expect(fireEvent.paste(field, { clipboardData: { items: [{ kind: 'file' }], getData: () => 'A\n\n\nB' } }))
      .toBe(true);
    expect(field.value).toBe('');
  });

  it('affiche un ancien message compact sans modifier sa source', () => {
    const original = 'Paragraphe A\n\n\n\nParagraphe B';
    render(<Editor original={original} />);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Paragraphe A\n\nParagraphe B');
    expect(screen.getByTestId('message-preview').textContent).toBe('Paragraphe A\n\nParagraphe B');
    expect(original).toBe('Paragraphe A\n\n\n\nParagraphe B');
  });
});
