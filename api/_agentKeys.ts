import { createHash, timingSafeEqual } from 'crypto';

/**
 * Clés API par personne pour POST /api/agent (v2, 2026-12-16, demande
 * explicite de Sylvain : « des clés par personne », pour que Mélanie —
 * et demain d'autres — utilise l'API avec SA clé, sous SON identité).
 *
 * Principe :
 * - La base ne stocke JAMAIS une clé en clair : uniquement son
 *   empreinte SHA-256 (table `agent_api_keys`, voir la migration
 *   20261216120000_agent_api_keys.sql).
 * - À chaque appel, on calcule l'empreinte de la clé présentée, on la
 *   cherche dans la table, et si la ligne est active on résout le
 *   profil NovaCRM du détenteur : les actions tournent alors sous SON
 *   identité et SON nom dans `nova_action_log`.
 * - Clé inconnue ou désactivée : même refus (401), aucune information
 *   ne fuite sur la raison.
 * - La clé historique `AGENT_API_KEY` (variable d'environnement Vercel)
 *   reste acceptée en parallèle, rattachée à Sylvain (rétrocompat) :
 *   voir `authentifierCleEnv`.
 *
 * Ce module ne dépend PAS de `_supabaseAdmin` : le client Supabase est
 * injecté (`db`), ce qui rend la logique testable unitairement avec un
 * faux client (voir _agentKeys.test.ts).
 */

export interface ProfilAgent {
  id: string;
  full_name: string | null;
  email: string | null;
}

export interface IdentiteAgent {
  source: 'env' | 'personne';
  user: ProfilAgent;
  keyId?: string;
  keyLabel?: string;
}

/** Empreinte SHA-256 (hex) d'une clé — c'est elle, et elle seule, qui
 * est stockée en base et comparée à la présentation d'une clé. */
export function empreinteCle(cle: string): string {
  return createHash('sha256').update(String(cle || ''), 'utf8').digest('hex');
}

/** Extrait la clé présentée : en-tête `x-agent-key` prioritaire, sinon
 * `Authorization: Bearer <clé>`. Chaîne vide si absente. */
export function extraireCle(req: any): string {
  const raw = req?.headers?.['x-agent-key'] || req?.headers?.authorization || '';
  return String(Array.isArray(raw) ? raw[0] : raw).replace(/^Bearer\s+/i, '').trim();
}

/** Comparaison à temps constant de deux chaînes (clés ou empreintes).
 * Longueurs différentes ou valeurs vides : faux, sans lever d'erreur. */
export function clesEgales(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

/** Rétrocompatibilité : la clé historique d'environnement (Sylvain)
 * reste valide tant que la variable est définie côté serveur. */
export function authentifierCleEnv(cle: string, cleEnv: string): boolean {
  if (!cleEnv || !cle) return false;
  return clesEgales(cle, cleEnv);
}

export type ResultatResolution =
  | { statut: 'ok'; identite: IdentiteAgent }
  | { statut: 'inconnue' }
  | { statut: 'table_absente' }
  | { statut: 'erreur'; message: string };

/**
 * Résout une clé « par personne » présentée à l'API.
 * - `ok` : clé active trouvée, profil du détenteur résolu,
 *   `last_used_at` mis à jour en tâche de fond (best effort).
 * - `inconnue` : clé absente de la table, désactivée, ou profil
 *   introuvable — l'appelant répond 401 dans tous les cas.
 * - `table_absente` : la table `agent_api_keys` n'existe pas encore
 *   (migration non appliquée) — l'appelant décide (503 si aucune autre
 *   authentification n'est configurée, 401 sinon).
 * - `erreur` : panne base inattendue — l'appelant refuse (fail closed).
 */
export async function resoudreClePersonne(db: any, cle: string): Promise<ResultatResolution> {
  const empreinte = empreinteCle(cle);
  const { data: lignes, error } = await db
    .from('agent_api_keys')
    .select('id, user_id, label, key_hash, is_active')
    .eq('key_hash', empreinte)
    .limit(1);
  if (error) {
    const msg = String(error.message || '');
    if (/agent_api_keys/.test(msg) && /(does not exist|Could not find|not found|schema cache)/i.test(msg)) {
      return { statut: 'table_absente' };
    }
    return { statut: 'erreur', message: msg };
  }
  const ligne = (lignes || [])[0];
  if (!ligne) return { statut: 'inconnue' };
  // Défense en profondeur : la ligne relue doit porter exactement
  // l'empreinte calculée, revérifiée à temps constant.
  if (!clesEgales(String(ligne.key_hash || ''), empreinte)) return { statut: 'inconnue' };
  // Clé désactivée : refus identique à une clé inconnue (aucune fuite).
  if (!ligne.is_active) return { statut: 'inconnue' };

  const { data: profil, error: erreurProfil } = await db
    .from('profiles')
    .select('id, full_name, email')
    .eq('id', ligne.user_id)
    .maybeSingle();
  if (erreurProfil) return { statut: 'erreur', message: String(erreurProfil.message || '') };
  if (!profil) return { statut: 'inconnue' };

  // Dernière utilisation : best effort, ne bloque jamais l'appel.
  try {
    await db.from('agent_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', ligne.id);
  } catch {
    // Silencieux par conception.
  }

  return {
    statut: 'ok',
    identite: {
      source: 'personne',
      user: profil as ProfilAgent,
      keyId: String(ligne.id),
      keyLabel: ligne.label ? String(ligne.label) : undefined,
    },
  };
}
