import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * Forme des icônes de l'accueil (« Skin » des Paramètres) : chaque
 * utilisateur choisit, pour lui seul et par société, des tuiles rondes ou
 * rectangulaires (aspect actuel). Défaut : rectangulaire — personne ne voit
 * de changement tant qu'il n'a pas choisi.
 *
 * Stockage aligné sur le reste de l'accueil (voir tuilesMasquees.ts et
 * epinglesProjets.ts) :
 *  - copie instantanée dans le navigateur, par utilisateur et par société :
 *    `novasphere_icon_shape_v1_<uid>_<agencyId>` (même schéma de clé que la
 *    grille `novasphere_home_tiles_v3_<uid>_<agencyId>`) ;
 *  - copie compte dans la colonne existante `user_ui_settings.hidden_tiles`,
 *    sous la clé réservée `__skin_icones` = `{ [agencyId]: 'round'|'square' }`
 *    — aucune migration nécessaire, et les autres usages de la colonne
 *    (tuiles masquées par société, épingles projets) la préservent : ils
 *    réécrivent l'objet entier en le recopiant. Ici aussi, on relit la
 *    colonne juste avant d'écrire et on ne touche qu'à notre clé.
 */

export type FormeIcones = 'round' | 'square';
export const FORME_ICONES_DEFAUT: FormeIcones = 'square';

const CLE_SERVEUR = '__skin_icones';
export const EVENEMENT_FORME_ICONES = 'nv-forme-icones-accueil';

const agenceCle = (agencyId?: string | null) => agencyId || 'default';

export const cleFormeIconesLocale = (userId?: string | null, agencyId?: string | null) =>
  `novasphere_icon_shape_v1_${userId || 'anon'}_${agenceCle(agencyId)}`;

const normaliser = (v: unknown): FormeIcones | null => (v === 'round' || v === 'square' ? v : null);

/** Choix explicite gardé dans ce navigateur (null = jamais choisi ici). */
export function lireFormeIconesLocaleExplicite(userId?: string | null, agencyId?: string | null): FormeIcones | null {
  try {
    return normaliser(localStorage.getItem(cleFormeIconesLocale(userId, agencyId)));
  } catch {
    return null;
  }
}

/** Forme effective dans ce navigateur : le choix local, sinon le défaut. */
export function lireFormeIconesLocale(userId?: string | null, agencyId?: string | null): FormeIcones {
  return lireFormeIconesLocaleExplicite(userId, agencyId) ?? FORME_ICONES_DEFAUT;
}

function ecrireFormeIconesLocale(userId: string | null | undefined, agencyId: string | null | undefined, forme: FormeIcones) {
  try {
    localStorage.setItem(cleFormeIconesLocale(userId, agencyId), forme);
  } catch {
    /* stockage indisponible : la copie serveur fait foi au prochain chargement */
  }
}

// ── Colonne serveur (user_ui_settings.hidden_tiles, objet partagé) ──────────

const objetDepuis = (brut: unknown): Record<string, unknown> =>
  Array.isArray(brut)
    ? { __ancienne: brut }
    : brut && typeof brut === 'object'
      ? { ...(brut as Record<string, unknown>) }
      : {};

function extraireServeur(brut: unknown, agencyId?: string | null): FormeIcones | null {
  const dict = objetDepuis(brut)[CLE_SERVEUR];
  if (dict && typeof dict === 'object' && !Array.isArray(dict)) {
    return normaliser((dict as Record<string, unknown>)[agenceCle(agencyId)]);
  }
  return null;
}

async function lireBrutServeur(userId: string): Promise<unknown> {
  const { data, error } = await supabase
    .from('user_ui_settings')
    .select('hidden_tiles')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as any)?.hidden_tiles ?? null;
}

async function ecrireServeur(userId: string, agencyId: string | null | undefined, forme: FormeIcones, brutConnu?: unknown) {
  const brut = brutConnu !== undefined ? brutConnu : await lireBrutServeur(userId);
  const base = objetDepuis(brut);
  if (base._v === undefined) base._v = 2;
  const dictBrut = base[CLE_SERVEUR];
  const dict: Record<string, unknown> =
    dictBrut && typeof dictBrut === 'object' && !Array.isArray(dictBrut)
      ? { ...(dictBrut as Record<string, unknown>) }
      : {};
  dict[agenceCle(agencyId)] = forme;
  base[CLE_SERVEUR] = dict;
  const { error } = await supabase
    .from('user_ui_settings')
    .upsert({ user_id: userId, hidden_tiles: base } as any, { onConflict: 'user_id' });
  if (error) {
    // Colonne absente ou droits : on ne bloque pas l'utilisateur, le
    // navigateur garde le choix.
    console.warn('[forme icônes] synchronisation serveur impossible :', error.message);
  }
}

/**
 * Réunit le choix du navigateur et celui du compte pour cette société.
 * Si le compte a un choix, il fait foi (et rafraîchit le navigateur) ; si
 * seul le navigateur en a un, il est poussé au compte (première synchro).
 * Renvoie la forme à afficher, ou null si aucun choix n'existe nulle part
 * (l'appelant garde alors le défaut / sa valeur courante).
 */
export async function chargerFormeIconesDepuisServeur(
  userId: string | null | undefined,
  agencyId: string | null | undefined,
): Promise<FormeIcones | null> {
  if (!userId) return null;
  try {
    const brut = await lireBrutServeur(userId);
    const serveur = extraireServeur(brut, agencyId);
    if (serveur) {
      ecrireFormeIconesLocale(userId, agencyId, serveur);
      return serveur;
    }
    const locale = lireFormeIconesLocaleExplicite(userId, agencyId);
    if (locale) {
      await ecrireServeur(userId, agencyId, locale, brut);
      return locale;
    }
    return null;
  } catch (e: any) {
    console.warn('[forme icônes] lecture serveur impossible :', e?.message || e);
    return null;
  }
}

/**
 * Enregistre un nouveau choix : navigateur immédiatement (l'accueil ouvert
 * dans le même onglet est prévenu par événement), compte ensuite.
 */
export async function definirFormeIcones(
  userId: string | null | undefined,
  agencyId: string | null | undefined,
  forme: FormeIcones,
): Promise<void> {
  ecrireFormeIconesLocale(userId, agencyId, forme);
  try {
    window.dispatchEvent(new CustomEvent(EVENEMENT_FORME_ICONES, { detail: { agencyId: agenceCle(agencyId), forme } }));
  } catch {
    /* pas de fenêtre (tests) : sans effet */
  }
  if (!userId) return;
  try {
    await ecrireServeur(userId, agencyId, forme);
  } catch (e: any) {
    console.warn('[forme icônes] écriture serveur impossible :', e?.message || e);
  }
}

// ── Classes d'affichage ──────────────────────────────────────────────────────

/**
 * Arrondi d'une tuile d'accueil « icône » (mobile, aperçus des Paramètres…) :
 * en mode rond, un cercle parfait remplace l'arrondi actuel ; sinon la
 * classe actuelle est rendue telle quelle (rendu strictement identique).
 */
export const classeArrondiTuile = (forme: FormeIcones, actuel: string): string =>
  forme === 'round' ? 'rounded-full' : actuel;

/**
 * Géométrie complète d'une grande tuile de l'accueil bureau (AccueilGrid) :
 * en mode carré, exactement les classes actuelles ; en mode rond, un cercle
 * parfait centré dans la case (diamètre = la hauteur actuelle, borné à la
 * largeur de la case), la disposition de la grille ne change pas.
 */
export const classesGrandeTuile = (forme: FormeIcones): string =>
  forme === 'round'
    ? 'w-full aspect-square max-w-[10rem] sm:max-w-[12rem] md:max-w-[13rem] mx-auto rounded-full'
    : 'h-40 sm:h-48 md:h-52 rounded-2xl sm:rounded-3xl';

// ── Hook partagé (accueil mobile, accueil bureau, Paramètres) ───────────────

export function useFormeIconesAccueil(userId?: string | null, agencyId?: string | null) {
  const [formeIcones, setFormeIcones] = useState<FormeIcones>(() => lireFormeIconesLocale(userId, agencyId));

  useEffect(() => {
    setFormeIcones(lireFormeIconesLocale(userId, agencyId));
    let annule = false;
    void chargerFormeIconesDepuisServeur(userId, agencyId).then((f) => {
      if (!annule && f) setFormeIcones(f);
    });
    const onEvt = (e: Event) => {
      const d = (e as CustomEvent<{ agencyId?: string }>).detail;
      if (d?.agencyId === agenceCle(agencyId)) setFormeIcones(lireFormeIconesLocale(userId, agencyId));
    };
    window.addEventListener(EVENEMENT_FORME_ICONES, onEvt);
    return () => {
      annule = true;
      window.removeEventListener(EVENEMENT_FORME_ICONES, onEvt);
    };
  }, [userId, agencyId]);

  const choisirFormeIcones = useCallback(
    (f: FormeIcones) => {
      setFormeIcones(f);
      void definirFormeIcones(userId, agencyId, f);
    },
    [userId, agencyId],
  );

  return { formeIcones, choisirFormeIcones };
}
