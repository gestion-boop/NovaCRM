// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AgencyLogoSwitcher from './AgencyLogoSwitcher';
import type { Agency } from '@/types';

const agence = (id: string, name: string): Agency => ({ id, name, color: '#000000', city: 'Siège' });

const CONSEILS = agence('30f96ea9-41da-41c2-a95e-f5e7898f8d8e', 'Conseils Finances');
const IMMOSPHERA = agence('15157da9-71ea-4760-ae1c-3bc99d9caa20', 'Immosphera');
const NOVAVISIO = agence('0cd9362c-316e-4b57-af0b-b6cea092961b', 'Novavisio');
const TOUTES = agence('all', 'NovaSphere');

afterEach(() => cleanup());

it('cartes : les trois noms sont écrits en toutes lettres, NovaVisio garde sa casse', () => {
  render(
    <AgencyLogoSwitcher
      variant="cartes"
      agencies={[CONSEILS, IMMOSPHERA, NOVAVISIO]}
      selectedId={CONSEILS.id}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByText('Conseils Finances')).toBeTruthy();
  expect(screen.getByText('Immosphera')).toBeTruthy();
  expect(screen.getByText('NovaVisio')).toBeTruthy();
  const radios = screen.getAllByRole('radio');
  expect(radios).toHaveLength(3);
  expect(radios.find((r) => r.getAttribute('aria-checked') === 'true')?.getAttribute('aria-label')).toBe('Conseils Finances');
});

it('cartes : un clic sur une carte bascule la société via onSelect', () => {
  const onSelect = vi.fn();
  render(
    <AgencyLogoSwitcher
      variant="cartes"
      agencies={[CONSEILS, IMMOSPHERA, NOVAVISIO]}
      selectedId={CONSEILS.id}
      onSelect={onSelect}
    />,
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Immosphera' }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect.mock.calls[0][0].id).toBe(IMMOSPHERA.id);
});

it('cartes : une seule société (type Mélanie) — carte affichée avec son nom, aucune bascule possible', () => {
  const onSelect = vi.fn();
  render(
    <AgencyLogoSwitcher
      variant="cartes"
      agencies={[IMMOSPHERA]}
      selectedId={IMMOSPHERA.id}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByText('Immosphera')).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});

it('cartes : la vue consolidée « all » est exclue', () => {
  render(
    <AgencyLogoSwitcher
      variant="cartes"
      agencies={[TOUTES, CONSEILS, IMMOSPHERA]}
      selectedId={CONSEILS.id}
      onSelect={() => {}}
    />,
  );
  expect(screen.getAllByRole('radio')).toHaveLength(2);
  expect(screen.queryByText('NovaSphere')).toBeNull();
});

it('rangée (défaut) : comportement historique inchangé — seul le nom de l’agence active est affiché', () => {
  render(
    <AgencyLogoSwitcher
      agencies={[CONSEILS, IMMOSPHERA, NOVAVISIO]}
      selectedId={IMMOSPHERA.id}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByText('ImmoSphera')).toBeTruthy();
  expect(screen.queryByText('Conseils Finances')).toBeNull();
  expect(screen.queryByText('NovaVisio')).toBeNull();
});
