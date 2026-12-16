import { describe, it, expect } from 'vitest';
import {
  empreinteCle,
  extraireCle,
  clesEgales,
  authentifierCleEnv,
  resoudreClePersonne,
} from './_agentKeys.js';

/**
 * Tests de l'authentification par clés pour POST /api/agent (v2) :
 * empreinte SHA-256, extraction d'en-tête, comparaison à temps
 * constant, rétrocompatibilité de la clé d'environnement et résolution
 * d'identité par personne (clé connue / inconnue / désactivée /
 * table absente), avec un faux client Supabase injecté.
 */

// ─── Faux client Supabase ───────────────────────────────────────────────────
// Reproduit uniquement les chaînes utilisées par resoudreClePersonne :
// from('agent_api_keys').select().eq().limit() (await),
// from('profiles').select().eq().maybeSingle(),
// from('agent_api_keys').update().eq() (await).

function creerFauxDb(options: { cles?: any[]; profils?: any[]; erreurTable?: boolean; erreurGenerique?: boolean } = {}) {
  const updates: { table: string; patch: any }[] = [];
  function requete(table: string) {
    let mode: 'select' | 'update' = 'select';
    const filtres: Record<string, unknown> = {};
    const q: any = {
      select: () => q,
      eq: (col: string, val: unknown) => {
        filtres[col] = val;
        return q;
      },
      limit: () => q,
      update: (patch: any) => {
        mode = 'update';
        updates.push({ table, patch });
        return q;
      },
      maybeSingle: async () => {
        if (table === 'profiles') {
          const rows = (options.profils || []).filter((p) => p.id === filtres.id);
          return { data: rows[0] || null, error: null };
        }
        return { data: null, error: null };
      },
      then: (resolve: (v: any) => void) => {
        if (mode === 'update') return resolve({ data: null, error: null });
        if (table === 'agent_api_keys') {
          if (options.erreurTable) {
            return resolve({
              data: null,
              error: { message: "Could not find the table 'public.agent_api_keys' in the schema cache" },
            });
          }
          if (options.erreurGenerique) {
            return resolve({ data: null, error: { message: 'Connection reset by peer' } });
          }
          const rows = (options.cles || []).filter((k) => k.key_hash === filtres.key_hash);
          return resolve({ data: rows, error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return q;
  }
  return { updates, from: (table: string) => requete(table) };
}

const PROFIL_MELANIE = { id: '11111111-1111-4111-8111-111111111111', full_name: 'Mélanie Grazia', email: 'gestion@immosphera.fr' };
const CLE_MELANIE = 'nova_mk_cle-de-test-melanie';
const LIGNE_ACTIVE = {
  id: '22222222-2222-4222-8222-222222222222',
  user_id: PROFIL_MELANIE.id,
  label: 'Mélanie — Muse',
  key_hash: empreinteCle(CLE_MELANIE),
  is_active: true,
};

// ─── Empreinte ──────────────────────────────────────────────────────────────

describe('empreinteCle', () => {
  it('calcule le SHA-256 hex attendu (vecteur connu "abc")', () => {
    expect(empreinteCle('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('est déterministe et distingue deux clés différentes', () => {
    expect(empreinteCle(CLE_MELANIE)).toBe(empreinteCle(CLE_MELANIE));
    expect(empreinteCle('nova_mk_autre')).not.toBe(empreinteCle(CLE_MELANIE));
  });
});

// ─── Extraction et comparaison ──────────────────────────────────────────────

describe('extraireCle', () => {
  it('lit x-agent-key en priorité', () => {
    expect(extraireCle({ headers: { 'x-agent-key': ' nova_mk_x ', authorization: 'Bearer autre' } })).toBe('nova_mk_x');
  });
  it('lit Authorization: Bearer', () => {
    expect(extraireCle({ headers: { authorization: 'Bearer nova_mk_y' } })).toBe('nova_mk_y');
  });
  it('renvoie une chaîne vide sans en-tête', () => {
    expect(extraireCle({ headers: {} })).toBe('');
    expect(extraireCle({})).toBe('');
  });
});

describe('clesEgales', () => {
  it('accepte deux valeurs identiques', () => {
    expect(clesEgales('abcdef', 'abcdef')).toBe(true);
  });
  it('refuse deux valeurs différentes de même longueur', () => {
    expect(clesEgales('abcdef', 'abcdeg')).toBe(false);
  });
  it('refuse des longueurs différentes et les valeurs vides', () => {
    expect(clesEgales('abc', 'abcd')).toBe(false);
    expect(clesEgales('', 'abc')).toBe(false);
    expect(clesEgales('abc', '')).toBe(false);
  });
});

describe('authentifierCleEnv (rétrocompatibilité)', () => {
  const ENV = 'cle-historique-sylvain';
  it('accepte la clé historique exacte', () => {
    expect(authentifierCleEnv(ENV, ENV)).toBe(true);
  });
  it('refuse une autre clé, une clé absente et une variable non configurée', () => {
    expect(authentifierCleEnv('autre-cle-presentee', ENV)).toBe(false);
    expect(authentifierCleEnv('', ENV)).toBe(false);
    expect(authentifierCleEnv(ENV, '')).toBe(false);
  });
});

// ─── Résolution par personne ────────────────────────────────────────────────

describe('resoudreClePersonne', () => {
  it('résout le profil du détenteur pour une clé active connue', async () => {
    const db = creerFauxDb({ cles: [LIGNE_ACTIVE], profils: [PROFIL_MELANIE] });
    const r = await resoudreClePersonne(db, CLE_MELANIE);
    expect(r.statut).toBe('ok');
    if (r.statut === 'ok') {
      expect(r.identite.source).toBe('personne');
      expect(r.identite.user).toEqual(PROFIL_MELANIE);
      expect(r.identite.keyId).toBe(LIGNE_ACTIVE.id);
      expect(r.identite.keyLabel).toBe('Mélanie — Muse');
    }
    // last_used_at mis à jour en best effort.
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0].patch.last_used_at).toBeTruthy();
  });

  it('refuse une clé inconnue', async () => {
    const db = creerFauxDb({ cles: [LIGNE_ACTIVE], profils: [PROFIL_MELANIE] });
    const r = await resoudreClePersonne(db, 'nova_mk_qui-nexiste-pas');
    expect(r.statut).toBe('inconnue');
  });

  it('refuse une clé désactivée, exactement comme une inconnue', async () => {
    const db = creerFauxDb({ cles: [{ ...LIGNE_ACTIVE, is_active: false }], profils: [PROFIL_MELANIE] });
    const r = await resoudreClePersonne(db, CLE_MELANIE);
    expect(r.statut).toBe('inconnue');
    expect(db.updates).toHaveLength(0);
  });

  it('refuse si le profil du détenteur a disparu', async () => {
    const db = creerFauxDb({ cles: [LIGNE_ACTIVE], profils: [] });
    const r = await resoudreClePersonne(db, CLE_MELANIE);
    expect(r.statut).toBe('inconnue');
  });

  it('signale la table absente (migration non appliquée)', async () => {
    const db = creerFauxDb({ erreurTable: true });
    const r = await resoudreClePersonne(db, CLE_MELANIE);
    expect(r.statut).toBe('table_absente');
  });

  it('signale une erreur base générique (fail closed côté appelant)', async () => {
    const db = creerFauxDb({ erreurGenerique: true });
    const r = await resoudreClePersonne(db, CLE_MELANIE);
    expect(r.statut).toBe('erreur');
  });
});
