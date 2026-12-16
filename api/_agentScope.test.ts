import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  resoudrePerimetre,
  agenceAutorisee,
  agenceDemandee,
  type PerimetreAgent,
} from './_agentScope.js';
import type { IdentiteAgent } from './_agentKeys.js';

/**
 * Tests du périmètre de données v2.2 pour POST /api/agent :
 * résolution depuis `agency_members` (la table de rattachement du
 * CRM), clé historique seule en périmètre complet, clé personnelle
 * TOUJOURS restreinte aux agences de son détenteur — même s'il est
 * super_admin sur le web — et refus hors périmètre, avec un faux
 * client Supabase injecté.
 */

// ─── Fixtures ───────────────────────────────────────────────────────────────

const CF = '30f96ea9-41da-41c2-a95e-f5e7898d8e'; // Conseils Finances
const NOVAVISIO = '0cd9362c-316e-4b57-af0b-b6cea092961b'; // Novavisio
const IMMOSPHERA = '15157da9-71ea-4760-ae1c-3bc99d9caa20'; // Immosphera
const TOUTES = [CF, NOVAVISIO, IMMOSPHERA];

const MELANIE = { id: '15bcec53-de3e-40b8-8b7e-bb6874836f29', full_name: 'Mélanie Grazia', email: 'gestion@immosphera.fr' };
const SYLVAIN = { id: '4f6eea64-ce42-40ff-b0cd-bbd68cb5ca29', full_name: 'Sylvain Grazia', email: 's.grazia@conseilfinances.fr' };
const AUTRE = { id: '99999999-9999-4999-8999-999999999999', full_name: 'Sans Agence', email: 'personne@example.fr' };

const identitePersonne = (user: typeof MELANIE): IdentiteAgent => ({ source: 'personne', user, keyId: 'k', keyLabel: 'test' });
const identiteEnv = (): IdentiteAgent => ({ source: 'env', user: SYLVAIN });

// ─── Faux client Supabase ───────────────────────────────────────────────────
// Chaînes utilisées par resoudrePerimetre (v2.2) :
// from('agencies').select() (await, clé d'environnement seulement),
// from('agency_members').select().eq() (await, clés personnelles).
// La table `user_roles` reste simulée à dessein : les fixtures peuvent
// y déclarer un rôle super_admin pour prouver que la règle v2.2
// l'ignore pour les clés personnelles (le code ne la lit plus).

function creerFauxDb(options: {
  agences?: string[];
  roles?: Record<string, string>;
  membres?: Record<string, string[]>;
} = {}) {
  const agences = options.agences ?? TOUTES;
  function requete(table: string) {
    const filtres: Record<string, unknown> = {};
    const q: any = {
      select: () => q,
      eq: (col: string, val: unknown) => {
        filtres[col] = val;
        return q;
      },
      limit: () => q,
      then: (resolve: (v: any) => void) => {
        if (table === 'agencies') {
          return resolve({ data: agences.map((id) => ({ id })), error: null });
        }
        if (table === 'user_roles') {
          const role = options.roles?.[String(filtres.user_id)];
          return resolve({ data: role ? [{ role }] : [], error: null });
        }
        if (table === 'agency_members') {
          const ids = options.membres?.[String(filtres.user_id)] || [];
          return resolve({ data: ids.map((agency_id) => ({ agency_id })), error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return q;
  }
  return { from: (table: string) => requete(table) };
}

// ─── Résolution du périmètre ────────────────────────────────────────────────

describe('resoudrePerimetre', () => {
  it('clé historique (env) : périmètre complet, toutes les agences', async () => {
    const db = creerFauxDb({ membres: { [SYLVAIN.id]: [CF] } });
    const p = await resoudrePerimetre(db, identiteEnv());
    expect(p.illimite).toBe(true);
    expect(p.agencyIds).toEqual(TOUTES);
  });

  it('détenteur super_admin par son rôle, en clé personnelle : restreint à ses agency_members (règle v2.2)', async () => {
    const db = creerFauxDb({ roles: { [AUTRE.id]: 'super_admin' }, membres: { [AUTRE.id]: [CF] } });
    const p = await resoudrePerimetre(db, identitePersonne(AUTRE));
    expect(p.illimite).toBe(false);
    expect(p.agencyIds).toEqual([CF]);
  });

  it('e-mail du super_admin historique, mais en clé personnelle : restreint à ses agency_members (règle v2.2)', async () => {
    const db = creerFauxDb({ roles: {}, membres: { [SYLVAIN.id]: [CF] } });
    const p = await resoudrePerimetre(db, identitePersonne(SYLVAIN));
    expect(p.illimite).toBe(false);
    expect(p.agencyIds).toEqual([CF]);
  });

  it('cas réel de Mélanie : super_admin web + membre d’Immosphera seule → périmètre = Immosphera, le reste refusé', async () => {
    // Donnée confirmée en production le 2026-12-16 : user_roles vaut
    // super_admin pour Mélanie, agency_members ne contient plus
    // qu'Immosphera. Sa clé personnelle ne doit voir qu'Immosphera.
    const db = creerFauxDb({ roles: { [MELANIE.id]: 'super_admin' }, membres: { [MELANIE.id]: [IMMOSPHERA] } });
    const p = await resoudrePerimetre(db, identitePersonne(MELANIE));
    expect(p.illimite).toBe(false);
    // whoami renvoie perimetre.agencyIds : restreint à Immosphera.
    expect(p.agencyIds).toEqual([IMMOSPHERA]);
    expect(agenceAutorisee(p, IMMOSPHERA)).toBe(true);
    expect(agenceAutorisee(p, CF)).toBe(false);
    expect(agenceAutorisee(p, NOVAVISIO)).toBe(false);
    expect(agenceDemandee(p, CF)).toEqual({ ok: false });
    expect(agenceDemandee(p, IMMOSPHERA)).toEqual({ ok: true, agencyId: IMMOSPHERA });
  });

  it('détentrice standard : exactement ses agences agency_members (whoami restreint)', async () => {
    const db = creerFauxDb({ roles: { [MELANIE.id]: 'commercial' }, membres: { [MELANIE.id]: [IMMOSPHERA] } });
    const p = await resoudrePerimetre(db, identitePersonne(MELANIE));
    expect(p.illimite).toBe(false);
    expect(p.agencyIds).toEqual([IMMOSPHERA]);
  });

  it('détentrice multi-agences : toutes ses lignes agency_members, rien de plus', async () => {
    const db = creerFauxDb({ membres: { [MELANIE.id]: [IMMOSPHERA, NOVAVISIO] } });
    const p = await resoudrePerimetre(db, identitePersonne(MELANIE));
    expect(p.agencyIds).toEqual([IMMOSPHERA, NOVAVISIO]);
    expect(agenceAutorisee(p, CF)).toBe(false);
  });

  it('aucun rattachement : périmètre restreint vide (fail closed)', async () => {
    const db = creerFauxDb({ membres: {} });
    const p = await resoudrePerimetre(db, identitePersonne(AUTRE));
    expect(p.illimite).toBe(false);
    expect(p.agencyIds).toEqual([]);
    expect(agenceAutorisee(p, IMMOSPHERA)).toBe(false);
  });
});

// ─── Contrôles d'agence ─────────────────────────────────────────────────────

describe('agenceAutorisee', () => {
  const restreint: PerimetreAgent = { illimite: false, agencyIds: [IMMOSPHERA] };
  const complet: PerimetreAgent = { illimite: true, agencyIds: TOUTES };

  it('périmètre complet : tout est autorisé', () => {
    expect(agenceAutorisee(complet, CF)).toBe(true);
    expect(agenceAutorisee(complet, 'nimporte-quoi')).toBe(true);
  });
  it('périmètre restreint : dedans oui, dehors non', () => {
    expect(agenceAutorisee(restreint, IMMOSPHERA)).toBe(true);
    expect(agenceAutorisee(restreint, CF)).toBe(false);
    expect(agenceAutorisee(restreint, NOVAVISIO)).toBe(false);
  });
  it('agence absente ou nulle : refusée en périmètre restreint', () => {
    expect(agenceAutorisee(restreint, null)).toBe(false);
    expect(agenceAutorisee(restreint, undefined)).toBe(false);
    expect(agenceAutorisee(restreint, '')).toBe(false);
  });
});

describe('agenceDemandee (paramètre agency_id des lectures)', () => {
  const restreint: PerimetreAgent = { illimite: false, agencyIds: [IMMOSPHERA] };
  const complet: PerimetreAgent = { illimite: true, agencyIds: TOUTES };

  it('sans paramètre : lecture sur tout le périmètre', () => {
    expect(agenceDemandee(restreint, undefined)).toEqual({ ok: true, agencyId: null });
    expect(agenceDemandee(restreint, '')).toEqual({ ok: true, agencyId: null });
  });
  it('agence du périmètre : lecture ciblée acceptée', () => {
    expect(agenceDemandee(restreint, IMMOSPHERA)).toEqual({ ok: true, agencyId: IMMOSPHERA });
  });
  it('agence hors périmètre : refus (lecture cross-agence impossible)', () => {
    expect(agenceDemandee(restreint, CF)).toEqual({ ok: false });
    expect(agenceDemandee(restreint, NOVAVISIO)).toEqual({ ok: false });
  });
  it('périmètre complet : toute agence demandée est acceptée', () => {
    expect(agenceDemandee(complet, CF)).toEqual({ ok: true, agencyId: CF });
  });
});

// ─── Garde de câblage dans api/agent.ts ─────────────────────────────────────
// Le dispatch doit résoudre le périmètre une fois et le passer aux
// handlers ; la version d'API doit refléter le cloisonnement v2.2.

describe('câblage du périmètre dans agent.ts', () => {
  const source = readFileSync(new URL('./agent.ts', import.meta.url), 'utf8');

  it('version v2.2 annoncée', () => {
    expect(source).toContain("agent-v2.2-2026-12-16");
  });
  it('le périmètre est résolu dans le handler et whoami le renvoie', () => {
    expect(source).toContain('resoudrePerimetre(');
    expect(source).toContain('agencies: perimetre.agencyIds');
  });
  it('les handlers de lecture et d’écriture reçoivent le périmètre', () => {
    for (const appel of [
      'clientsList(res, params, perimetre)',
      'clientsGet(res, params, perimetre)',
      'clientsCreate(res, params, userId, perimetre)',
      'clientsUpdate(res, params, perimetre)',
      'clientsMoveStage(res, params, userId, perimetre)',
      'tasksList(res, params, perimetre)',
      'tasksCreate(res, params, userId, perimetre)',
      'tasksUpdate(res, params, perimetre)',
      'tasksDelete(res, params, perimetre)',
      'boardsList(res, params, perimetre)',
      'boardTasksList(res, params, perimetre)',
      'boardTasksCreate(res, params, userId, perimetre)',
      'notesList(res, params, perimetre)',
      'notesCreate(res, params, userId, perimetre)',
      'notesUpdate(res, params, perimetre)',
      'notesDelete(res, params, perimetre)',
      'appointmentsCreate(res, params, userId, perimetre)',
      'appointmentsList(res, params, userId, perimetre)',
      'followupsCreate(res, params, userId, perimetre)',
      'conversationsList(res, params, perimetre)',
      'messagesList(res, params, perimetre)',
      'messagesSend(res, params, user, perimetre)',
      'messagesSchedule(res, params, userId, perimetre)',
      'pipelinesList(res, params, perimetre)',
    ]) {
      expect(source).toContain(appel);
    }
  });
});
