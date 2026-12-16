import type { IdentiteAgent } from './_agentKeys.js';

/**
 * Périmètre de données d'une clé pour POST /api/agent (v2.1,
 * 2026-12-16 — demande explicite de Sylvain : « il faut que ça
 * concerne vraiment l'utilisateur », après constat que la v2 résolvait
 * l'identité du détenteur mais laissait l'accès aux données global).
 *
 * Source de vérité du rattachement personne ↔ agences : la table
 * `agency_members` — c'est elle que l'application elle-même utilise
 * partout pour cloisonner : policies RLS (« lecture par les membres
 * de l'agence », fonction `is_agency_member`), bootstrap de session
 * (api/settings/bootstrap.ts renvoie les `agency_members` de
 * l'utilisateur comme SES agences) et gestion des accès par les admins
 * (api/admin/users/[id]/access.ts réécrit ces lignes). La table
 * `profiles` n'a aucun champ agence ; l'annuaire `teamMembers.ts`
 * (un `agencyId` par personne) n'est que de l'habillage et ne fait
 * pas foi pour les droits.
 *
 * Règle de périmètre (miroir du principe des policies du CRM :
 * « super_admin partout, sinon membre de l'agence ») :
 * - clé historique d'environnement (Sylvain) : périmètre complet ;
 * - détenteur super_admin (même règle que `isSuperAdminUser` dans
 *   api/_supabaseAdmin.ts : e-mail du super_admin ou ligne
 *   `user_roles` de rôle `super_admin`) : périmètre complet ;
 * - sinon : exactement les agences de ses lignes `agency_members`
 *   (liste vide = aucun accès aux données d'agence, fail closed).
 *
 * Le client Supabase est injecté (`db`), comme dans _agentKeys.ts,
 * pour rendre la logique testable unitairement.
 */

export interface PerimetreAgent {
  /** true = aucun cloisonnement (clé d'environnement ou super_admin). */
  illimite: boolean;
  /** Agences du périmètre. Si `illimite`, contient toutes les agences
   * connues (pour l'affichage, ex. whoami) ; les contrôles, eux, se
   * fient au drapeau `illimite`, pas à cette liste. */
  agencyIds: string[];
}

const SUPER_ADMIN_EMAIL = 's.grazia@conseilfinances.fr';

async function toutesLesAgences(db: any): Promise<string[]> {
  const { data } = await db.from('agencies').select('id');
  return (data || []).map((a: any) => String(a.id));
}

/** Résout le périmètre de données du détenteur d'une clé authentifiée. */
export async function resoudrePerimetre(db: any, identite: IdentiteAgent): Promise<PerimetreAgent> {
  if (identite.source === 'env') {
    return { illimite: true, agencyIds: await toutesLesAgences(db) };
  }
  const user = identite.user;
  let superAdmin = String(user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL;
  if (!superAdmin) {
    const { data } = await db.from('user_roles').select('role').eq('user_id', user.id).limit(1);
    superAdmin = (data || [])[0]?.role === 'super_admin';
  }
  if (superAdmin) {
    return { illimite: true, agencyIds: await toutesLesAgences(db) };
  }
  const { data } = await db.from('agency_members').select('agency_id').eq('user_id', user.id);
  return { illimite: false, agencyIds: (data || []).map((m: any) => String(m.agency_id)) };
}

/** L'agence donnée appartient-elle au périmètre ? Une agence absente
 * ou nulle n'appartient à aucun périmètre restreint. */
export function agenceAutorisee(perimetre: PerimetreAgent, agencyId: string | null | undefined): boolean {
  if (perimetre.illimite) return true;
  if (!agencyId) return false;
  return perimetre.agencyIds.includes(String(agencyId));
}

/**
 * Interprète le paramètre `agency_id` d'une lecture :
 * - absent : pas de choix explicite — la lecture sera restreinte à
 *   l'ensemble du périmètre (`agencyId: null`) ;
 * - présent et dans le périmètre : lecture ciblée sur cette agence ;
 * - présent mais hors périmètre : refus (`ok: false`), à traduire par
 *   le même message qu'une agence inconnue — aucune fuite.
 */
export function agenceDemandee(
  perimetre: PerimetreAgent,
  paramAgencyId: unknown,
): { ok: true; agencyId: string | null } | { ok: false } {
  if (paramAgencyId === undefined || paramAgencyId === null || paramAgencyId === '') {
    return { ok: true, agencyId: null };
  }
  const id = String(paramAgencyId);
  return agenceAutorisee(perimetre, id) ? { ok: true, agencyId: id } : { ok: false };
}
