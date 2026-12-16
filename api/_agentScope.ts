import type { IdentiteAgent } from './_agentKeys.js';

/**
 * Périmètre de données d'une clé pour POST /api/agent (v2.1,
 * 2026-12-16 — demande explicite de Sylvain : « il faut que ça
 * concerne vraiment l'utilisateur », après constat que la v2 résolvait
 * l'identité du détenteur mais laissait l'accès aux données global ;
 * règle durcie en v2.2 le même jour, voir ci-dessous).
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
 * Règle de périmètre (v2.2, 2026-12-16 — décision de Sylvain après
 * confirmation par la donnée que le rôle web `super_admin` de
 * Mélanie, gérante Immosphera, donnait à sa clé personnelle le
 * périmètre complet malgré des `agency_members` réduits à sa seule
 * agence) :
 * - clé historique d'environnement (Sylvain) : périmètre complet —
 *   c'est la SEULE voie illimitée ;
 * - clé personnelle : TOUJOURS exactement les agences des lignes
 *   `agency_members` de son détenteur (liste vide = aucun accès aux
 *   données d'agence, fail closed), même si le détenteur est
 *   super_admin sur le web (e-mail ou ligne `user_roles`). Le statut
 *   d'admin web ne déborde donc jamais sur le périmètre d'une clé
 *   personnelle ; `user_roles` n'est même plus consulté ici.
 *
 * Le client Supabase est injecté (`db`), comme dans _agentKeys.ts,
 * pour rendre la logique testable unitairement.
 */

export interface PerimetreAgent {
  /** true = aucun cloisonnement (clé d'environnement historique
   * uniquement — jamais pour une clé personnelle). */
  illimite: boolean;
  /** Agences du périmètre. Si `illimite`, contient toutes les agences
   * connues (pour l'affichage, ex. whoami) ; les contrôles, eux, se
   * fient au drapeau `illimite`, pas à cette liste. */
  agencyIds: string[];
}

async function toutesLesAgences(db: any): Promise<string[]> {
  const { data } = await db.from('agencies').select('id');
  return (data || []).map((a: any) => String(a.id));
}

/** Résout le périmètre de données du détenteur d'une clé authentifiée. */
export async function resoudrePerimetre(db: any, identite: IdentiteAgent): Promise<PerimetreAgent> {
  if (identite.source === 'env') {
    return { illimite: true, agencyIds: await toutesLesAgences(db) };
  }
  const { data } = await db.from('agency_members').select('agency_id').eq('user_id', identite.user.id);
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
