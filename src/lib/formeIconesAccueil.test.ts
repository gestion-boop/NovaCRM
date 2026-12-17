// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Faux Supabase minimal : une seule « ligne » user_ui_settings en mémoire,
// select('hidden_tiles').eq().maybeSingle() la relit, upsert la remplace.
let ligneServeur: Record<string, unknown> | null = null;
const upserts: Array<Record<string, unknown>> = [];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: ligneServeur, error: null }),
        }),
      }),
      upsert: async (payload: Record<string, unknown>) => {
        upserts.push(payload);
        ligneServeur = { ...(ligneServeur || {}), ...payload };
        return { error: null };
      },
    }),
    auth: {},
  },
}));

import {
  chargerFormeIconesDepuisServeur,
  classeArrondiTuile,
  classesGrandeTuile,
  cleFormeIconesLocale,
  definirFormeIcones,
  lireFormeIconesLocale,
  lireFormeIconesLocaleExplicite,
} from './formeIconesAccueil';

describe('forme des icônes de l’accueil — préférence utilisateur', () => {
  beforeEach(() => {
    localStorage.clear();
    ligneServeur = null;
    upserts.length = 0;
  });

  it('défaut : rectangulaire tant que rien n’a été choisi', () => {
    expect(lireFormeIconesLocale('U', 'A')).toBe('square');
    expect(lireFormeIconesLocaleExplicite('U', 'A')).toBeNull();
  });

  it('lit le choix local, et ignore une valeur illisible', () => {
    localStorage.setItem(cleFormeIconesLocale('U', 'A'), 'round');
    expect(lireFormeIconesLocale('U', 'A')).toBe('round');
    localStorage.setItem(cleFormeIconesLocale('U', 'A'), 'nimporte-quoi');
    expect(lireFormeIconesLocale('U', 'A')).toBe('square');
    expect(lireFormeIconesLocaleExplicite('U', 'A')).toBeNull();
  });

  it('le choix est cloisonné par utilisateur et par société', () => {
    localStorage.setItem(cleFormeIconesLocale('U', 'A'), 'round');
    expect(lireFormeIconesLocale('U', 'B')).toBe('square');
    expect(lireFormeIconesLocale('V', 'A')).toBe('square');
    expect(cleFormeIconesLocale(null, null)).toBe('novasphere_icon_shape_v1_anon_default');
  });

  it('définir écrit le navigateur tout de suite et le compte ensuite', async () => {
    ligneServeur = {
      user_id: 'U',
      hidden_tiles: { _v: 2, A: [{ id: 'tuile-masquee' }], __epingles_projets: ['p1'] },
    };
    await definirFormeIcones('U', 'A', 'round');
    expect(localStorage.getItem(cleFormeIconesLocale('U', 'A'))).toBe('round');
    expect(upserts).toHaveLength(1);
    const colonne = upserts[0].hidden_tiles as Record<string, unknown>;
    // Notre clé est posée pour la société A…
    expect(colonne.__skin_icones).toEqual({ A: 'round' });
    // …sans toucher aux autres usages de la colonne.
    expect(colonne.A).toEqual([{ id: 'tuile-masquee' }]);
    expect(colonne.__epingles_projets).toEqual(['p1']);
  });

  it('définir pour une autre société conserve le choix des autres sociétés', async () => {
    ligneServeur = { user_id: 'U', hidden_tiles: { _v: 2, __skin_icones: { A: 'round' } } };
    await definirFormeIcones('U', 'B', 'square');
    const colonne = upserts[0].hidden_tiles as Record<string, unknown>;
    expect(colonne.__skin_icones).toEqual({ A: 'round', B: 'square' });
  });

  it('au chargement, le choix du compte fait foi et rafraîchit le navigateur', async () => {
    ligneServeur = { user_id: 'U', hidden_tiles: { _v: 2, __skin_icones: { A: 'round' } } };
    localStorage.setItem(cleFormeIconesLocale('U', 'A'), 'square');
    await expect(chargerFormeIconesDepuisServeur('U', 'A')).resolves.toBe('round');
    expect(localStorage.getItem(cleFormeIconesLocale('U', 'A'))).toBe('round');
  });

  it('au chargement, un choix seulement local est poussé au compte', async () => {
    ligneServeur = { user_id: 'U', hidden_tiles: { _v: 2, A: [] } };
    localStorage.setItem(cleFormeIconesLocale('U', 'A'), 'round');
    await expect(chargerFormeIconesDepuisServeur('U', 'A')).resolves.toBe('round');
    expect(upserts).toHaveLength(1);
    expect((upserts[0].hidden_tiles as Record<string, unknown>).__skin_icones).toEqual({ A: 'round' });
  });

  it('au chargement, aucun choix nulle part : null (le défaut s’applique)', async () => {
    ligneServeur = { user_id: 'U', hidden_tiles: { _v: 2 } };
    await expect(chargerFormeIconesDepuisServeur('U', 'A')).resolves.toBeNull();
    expect(upserts).toHaveLength(0);
    await expect(chargerFormeIconesDepuisServeur(null, 'A')).resolves.toBeNull();
  });

  it('application de la forme : classes rendues', () => {
    // Mode carré : strictement les classes actuelles.
    expect(classeArrondiTuile('square', 'rounded-2xl')).toBe('rounded-2xl');
    expect(classesGrandeTuile('square')).toBe('h-40 sm:h-48 md:h-52 rounded-2xl sm:rounded-3xl');
    // Mode rond : cercle parfait.
    expect(classeArrondiTuile('round', 'rounded-2xl')).toBe('rounded-full');
    expect(classesGrandeTuile('round')).toContain('rounded-full');
    expect(classesGrandeTuile('round')).toContain('aspect-square');
  });
});
