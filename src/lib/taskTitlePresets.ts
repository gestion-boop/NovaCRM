export const CONSEILS_FINANCES_AGENCY_ID = '30f96ea9-41da-41c2-a95e-f5e7898f8d8e';

export const DEFAULT_TASK_TITLES = ['Appeler le client','A faire','Att retour caution','Att retour client','Att retour banque','Att documents client','Att retour Back-office','Att retour assurance','Att accord banque','Att offre de prêt','Att décompte','Att date de signature','Envoi ODP notaire'];

// Immosphera — parcours d'une transaction immobilière, du premier rendez-vous
// à l'acte. Même style d'abréviation que Conseils Finances (« Att … »).
export const DEFAULT_TASK_TITLES_IMMOSPHERA = [
  'Appeler le client',
  'A faire',
  'Att RDV client',
  'Att RDV R1',
  'Att RDV R2',
  'Att retour visite',
  'Att offre d\'achat',
  'Att réponse vendeur',
  'Att confirmation financement',
  'Att date de compromis',
  'Date compromis',
  'Att levée des conditions',
  'Date acte authentique',
];

// NovaVisio — production de visites virtuelles et de contenus : validation du
// projet, tournage, livraison.
export const DEFAULT_TASK_TITLES_NOVAVISIO = [
  'Appeler le client',
  'A faire',
  'Att retour client',
  'Att documents client',
  'Att validation devis',
  'Att confirmation projet',
  'Planifier la prise de vue',
  'Att retour prestataire',
  'Projet à livrer',
  'Att validation finale',
  'Relancer le client',
];

/** Libellés de départ d'une agence, d'après son nom. */
export function defaultTaskTitlesFor(agencyName?: string | null): string[] {
  const n = (agencyName || '').toLowerCase();
  if (n.includes('immosphera')) return DEFAULT_TASK_TITLES_IMMOSPHERA;
  if (n.includes('novavisio')) return DEFAULT_TASK_TITLES_NOVAVISIO;
  return DEFAULT_TASK_TITLES;
}

/** Clé de stockage local, cloisonnée par agence. */
export function taskTitlesKey(agencyId?: string | null): string {
  return `novasphere:task-titles:${agencyId || 'default'}`;
}

/**
 * Lit la liste d'une agence dans la colonne `task_titles` (jsonb).
 * Trois formats acceptés :
 *   • `{ [agencyId]: [...] }` — format actuel ;
 *   • un tableau nu — format d'origine, antérieur au cloisonnement. Il ne
 *     contenait que du courtage : on ne l'applique donc qu'à Conseils
 *     Finances, pour ne pas imposer « Att offre de prêt » à Immosphera ;
 *   • rien — on retombe sur les libellés de départ de l'agence.
 */
export function lireTitresAgence(
  stocke: unknown,
  agencyId?: string | null,
  agencyName?: string | null,
): string[] | null {
  if (Array.isArray(stocke)) {
    const n = (agencyName || '').toLowerCase();
    const estConseils = !n.includes('immosphera') && !n.includes('novavisio');
    return estConseils && stocke.length ? (stocke as string[]) : null;
  }
  if (stocke && typeof stocke === 'object' && agencyId) {
    const liste = (stocke as Record<string, unknown>)[agencyId];
    if (Array.isArray(liste) && liste.length) return liste as string[];
  }
  return null;
}
export const DEFAULT_APPOINTMENT_TITLES = ['Rendez-vous client','Visite','Signature','Appel découverte','Réunion équipe'];

// Un ancien cache ou une liste de départ mal copiée ne doit pas faire
// passer le modèle immobilier/production pour une liste de courtage.
// Seule une copie exacte des modèles intégrés est ignorée ; les listes
// personnalisées restent intactes et rien n'est réécrit côté serveur.
export function nextActionTaskTitles(stocke: unknown, agencyId: string, agencyName: string) {
  const fallback = defaultTaskTitlesFor(agencyName);
  const titres = lireTitresAgence(stocke, agencyId, agencyName);
  if (!titres) return fallback;
  if (agencyId === CONSEILS_FINANCES_AGENCY_ID && [DEFAULT_TASK_TITLES_IMMOSPHERA, DEFAULT_TASK_TITLES_NOVAVISIO].some(
    model => model.length === titres.length && model.every((value, i) => value === titres[i])
  )) return fallback;
  return titres;
}
