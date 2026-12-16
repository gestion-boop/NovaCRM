import { statusForError, supabaseAdmin } from './_supabaseAdmin.js';
import { authentifierCleEnv, extraireCle, resoudreClePersonne, type IdentiteAgent } from './_agentKeys.js';
import { resoudrePerimetre, agenceAutorisee, agenceDemandee, type PerimetreAgent } from './_agentScope.js';

/**
 * POST /api/agent — API dédiée à l'agent Muse de Sylvain (chantier
 * « API agent NovaCRM », validé le 2026-12-15, périmètre complet
 * lecture + écriture).
 *
 * Un seul fichier avec dispatch par champ `action`, même patron que
 * api/clients/guest.ts, pour rester sous la limite de fonctions
 * serverless du plan Vercel Hobby.
 *
 * Authentification (v2, 2026-12-16 — clés par personne, demande
 * explicite de Sylvain) : en-tête `x-agent-key` (ou `Authorization:
 * Bearer <clé>`). Deux sources acceptées, voir api/_agentKeys.ts :
 *  1. la clé historique `AGENT_API_KEY` (variable d'environnement
 *     Vercel, comparaison à temps constant), rattachée à Sylvain —
 *     rétrocompatibilité, révocation = changer la variable ;
 *  2. une clé personnelle : seule son empreinte SHA-256 est stockée
 *     (table `agent_api_keys`) ; si elle est active, l'appel tourne
 *     sous l'identité du détenteur. Révocation individuelle =
 *     désactiver la ligne (is_active = false).
 * Clé absente, inconnue ou désactivée : refus total (401), sans
 * distinction. Aucune authentification configurée : 503.
 *
 * Identité d'action : les écritures portent l'identité du détenteur
 * de la clé (pour la clé historique : Sylvain, via
 * `AGENT_ACTING_USER_ID` ou à défaut le profil dont l'e-mail est
 * celui du super_admin) dans `user_id` / `created_by` / `sender_id`,
 * pour déclencher les notifications existantes et respecter la
 * sémantique des tables (ex. scheduled_messages.user_id).
 *
 * Cloisonnement (v2.1, 2026-12-16 — « il faut que ça concerne
 * vraiment l'utilisateur ») : le périmètre de données d'une clé
 * personnelle est celui de son détenteur, résolu par
 * api/_agentScope.ts depuis `agency_members` (la table de
 * rattachement que tout le CRM utilise) : lectures restreintes à ses
 * agences, écritures refusées hors périmètre, `whoami` limité à ses
 * agences. Durcissement v2.2 (2026-12-16) : une clé personnelle est
 * TOUJOURS limitée aux `agency_members` de son détenteur, même s'il
 * est super_admin sur le web — seule la clé historique garde le
 * périmètre complet. Les refus hors périmètre reprennent les
 * messages « introuvable / inconnue » existants : aucune fuite sur
 * l'existence des données des autres agences.
 *
 * Chaque action est journalisée dans `nova_action_log`.
 * Aucune suppression physique de fiche client : corbeille
 * (`deleted_at`) et archivage (`archived_at`) seulement.
 */

const AGENT_KEY = process.env.AGENT_API_KEY || '';
const SUPER_ADMIN_EMAIL = 's.grazia@conseilfinances.fr';
const API_VERSION = 'agent-v2.2-2026-12-16';

// ─── Utilitaires ────────────────────────────────────────────────────────────

let actingUserCache: { id: string; full_name: string | null; email: string | null } | null = null;
async function actingUser() {
  if (actingUserCache) return actingUserCache;
  const envId = (process.env.AGENT_ACTING_USER_ID || '').trim();
  if (envId) {
    const { data } = await supabaseAdmin.from('profiles').select('id, full_name, email').eq('id', envId).maybeSingle();
    if (data) {
      actingUserCache = data as any;
      return actingUserCache;
    }
  }
  const { data } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email')
    .ilike('email', SUPER_ADMIN_EMAIL)
    .limit(1);
  const profil = (data || [])[0];
  if (!profil) throw new Error("Profil d'action introuvable (AGENT_ACTING_USER_ID non défini et super_admin absent de profiles).");
  actingUserCache = profil as any;
  return actingUserCache;
}

async function journaliser(action: string, args: unknown, ok: boolean, message: string, userId?: string) {
  try {
    await supabaseAdmin.from('nova_action_log').insert({
      agent_user_id: userId || null,
      tool_name: `api_agent:${action}`,
      args: args ?? {},
      ok,
      result_message: String(message || '').slice(0, 500),
    } as any);
  } catch {
    // La journalisation ne doit jamais faire échouer l'action elle-même.
  }
}

const nettoyer = (v: unknown, max: number) =>
  Array.from(String(v ?? ''))
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c))
    .join('')
    .trim()
    .slice(0, max);

const estUuid = (v: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

async function agenceValide(agencyId: string): Promise<boolean> {
  if (!estUuid(agencyId)) return false;
  const { data } = await supabaseAdmin.from('agencies').select('id').eq('id', agencyId).maybeSingle();
  return Boolean(data);
}

// ─── Cloisonnement v2.1 : agence d'un enregistrement / d'un canal ──────────

/** Agence d'un enregistrement portant une colonne `agency_id`
 * (leads, reminders, notes, internal_project_tasks…). `trouve: false`
 * si l'enregistrement n'existe pas. */
async function agenceDe(table: string, id: string): Promise<{ trouve: boolean; agencyId: string | null }> {
  const { data } = await supabaseAdmin.from(table).select('agency_id').eq('id', id).maybeSingle();
  if (!data) return { trouve: false, agencyId: null };
  return { trouve: true, agencyId: (data as any).agency_id ?? null };
}

/** Agence d'un canal de chat : chat_channels.project_id →
 * chat_projects.agency_id (les messages portent l'id du canal). */
async function agenceDuCanal(channelId: string): Promise<{ trouve: boolean; agencyId: string | null }> {
  const { data: canal } = await supabaseAdmin.from('chat_channels').select('project_id').eq('id', channelId).maybeSingle();
  if (!canal) return { trouve: false, agencyId: null };
  const { data: projet } = await supabaseAdmin.from('chat_projects').select('agency_id').eq('id', (canal as any).project_id).maybeSingle();
  if (!projet) return { trouve: false, agencyId: null };
  return { trouve: true, agencyId: (projet as any).agency_id ?? null };
}

/** Garde d'écriture/lecture unitaire pour un périmètre restreint :
 * renvoie true si l'accès doit être refusé (enregistrement absent ou
 * hors périmètre — même réponse, aucune fuite). Ne fait rien (false)
 * pour un périmètre illimité : le comportement historique est
 * conservé à l'identique. */
async function horsPerimetre(perimetre: PerimetreAgent, table: string, id: string): Promise<boolean> {
  if (perimetre.illimite) return false;
  const r = await agenceDe(table, id);
  return !r.trouve || !agenceAutorisee(perimetre, r.agencyId);
}

function ok(res: any, data: unknown) {
  res.status(200).json({ ok: true, data });
}
function echec(res: any, message: string, status = 400) {
  res.status(status).json({ ok: false, error: message });
}

// ─── Clients (table `leads`) ────────────────────────────────────────────────

// Champs de `leads` acceptés en création/mise à jour (liste blanche,
// alignée sur les payloads de useContacts.ts et de l'outil Nova
// create_contact). Tout le reste est ignoré.
const CHAMPS_LEAD = [
  'full_name', 'first_name', 'last_name', 'email', 'phone', 'company',
  'comments', 'notes', 'contact_type', 'lead_type', 'temperature',
  'budget', 'estimated_value', 'sector', 'property_type',
  'mandate_number', 'source', 'assigned_to', 'pipeline_id', 'stage_id',
  'honoraires_courtier', 'montant_credit', 'banque_choisie',
  'com_banque', 'decision_banque', 'signed_at', 'pending_quote_amount',
  'recurring_amount', 'linked_lead_id', 'referrer_id',
] as const;

function extraireChampsLead(params: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const champ of CHAMPS_LEAD) {
    if (params && params[champ] !== undefined) out[champ] = params[champ];
  }
  return out;
}

async function clientsList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 50, 1), 200);
  const offset = Math.max(Number(params?.offset) || 0, 0);
  let q = supabaseAdmin.from('leads').select('*', { count: 'exact' });
  if (params?.agency_id) {
    // Hors périmètre : même message qu'une agence inconnue (aucune fuite).
    if (!agenceAutorisee(perimetre, String(params.agency_id))) return echec(res, 'Agence inconnue.');
    if (!(await agenceValide(String(params.agency_id)))) return echec(res, 'Agence inconnue.');
    q = q.eq('agency_id', String(params.agency_id));
  } else if (!perimetre.illimite) {
    q = q.in('agency_id', perimetre.agencyIds);
  }
  if (params?.pipeline_id) q = q.eq('pipeline_id', String(params.pipeline_id));
  if (params?.stage_id) q = q.eq('stage_id', String(params.stage_id));
  if (params?.assigned_to) q = q.eq('assigned_to', String(params.assigned_to));
  if (params?.search) {
    const s = nettoyer(params.search, 120).replace(/[%_,()]/g, ' ');
    if (s) q = q.or(`full_name.ilike.%${s}%,email.ilike.%${s}%,phone.ilike.%${s}%,mandate_number.ilike.%${s}%`);
  }
  if (!params?.include_trashed) q = q.is('deleted_at', null);
  if (!params?.include_archived) q = q.is('archived_at', null);
  const { data, error, count } = await q.order('updated_at', { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  return ok(res, { clients: data || [], total: count ?? (data || []).length, limit, offset });
}

async function clientsGet(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de fiche manquant ou invalide.');
  const { data, error } = await supabaseAdmin.from('leads').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return echec(res, 'Fiche client introuvable.', 404);
  if (!agenceAutorisee(perimetre, (data as any).agency_id)) return echec(res, 'Fiche client introuvable.', 404);
  return ok(res, { client: data });
}

async function clientsCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const agencyId = String(params?.agency_id || '');
  if (!agenceAutorisee(perimetre, agencyId)) return echec(res, 'Agence inconnue ou manquante.');
  if (!(await agenceValide(agencyId))) return echec(res, 'Agence inconnue ou manquante.');
  const champs = extraireChampsLead(params);
  const first = nettoyer(params?.first_name, 80);
  const last = nettoyer(params?.last_name, 80);
  const full = nettoyer(params?.full_name, 160) || [first, last].filter(Boolean).join(' ');
  if (!full && !champs.email && !champs.phone) return echec(res, 'Nom, e-mail ou téléphone requis pour créer une fiche.');
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('leads')
    .insert({
      ...champs,
      full_name: full || (champs.full_name as string) || null,
      first_name: first || null,
      last_name: last || null,
      agency_id: agencyId,
      created_by: userId,
      assigned_to: (champs.assigned_to as string) || userId,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return ok(res, { client: data });
}

async function clientsUpdate(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de fiche manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'leads', id)) return echec(res, 'Fiche client introuvable.', 404);
  const champs = extraireChampsLead(params);
  if (Object.keys(champs).length === 0) return echec(res, 'Aucun champ à mettre à jour.');
  const { data, error } = await supabaseAdmin
    .from('leads')
    .update({ ...champs, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return ok(res, { client: data });
}

async function clientsSetFlag(res: any, params: any, champ: 'deleted_at' | 'archived_at', valeur: string | null, libelle: string, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de fiche manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'leads', id)) return echec(res, 'Fiche client introuvable.', 404);
  const { error } = await supabaseAdmin
    .from('leads')
    .update({ [champ]: valeur, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
  return ok(res, { id, [libelle]: true });
}

// ─── Pipeline ───────────────────────────────────────────────────────────────

async function pipelinesList(res: any, params: any, perimetre: PerimetreAgent) {
  const demandee = agenceDemandee(perimetre, params?.agency_id);
  if (!demandee.ok) return echec(res, 'Agence inconnue.');
  let q = supabaseAdmin.from('pipelines').select('*');
  if (demandee.agencyId) q = q.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) q = q.in('agency_id', perimetre.agencyIds);
  const { data: pipelines, error } = await q;
  if (error) throw new Error(error.message);
  let sq = supabaseAdmin.from('pipeline_stages').select('*');
  if (demandee.agencyId) sq = sq.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) sq = sq.in('agency_id', perimetre.agencyIds);
  const { data: stages, error: sErr } = await sq;
  if (sErr) throw new Error(sErr.message);
  return ok(res, { pipelines: pipelines || [], stages: stages || [] });
}

async function clientsMoveStage(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const leadId = String(params?.lead_id || '');
  if (!estUuid(leadId)) return echec(res, 'lead_id manquant ou invalide.');
  const { data: lead, error: leadErr } = await supabaseAdmin
    .from('leads')
    .select('id, agency_id, pipeline_id, stage_id')
    .eq('id', leadId)
    .maybeSingle();
  if (leadErr) throw new Error(leadErr.message);
  if (!lead) return echec(res, 'Fiche client introuvable.', 404);
  if (!agenceAutorisee(perimetre, (lead as any).agency_id)) return echec(res, 'Fiche client introuvable.', 404);

  let stageId = String(params?.stage_id || '');
  if (!estUuid(stageId)) {
    const nomEtape = nettoyer(params?.stage_name, 120);
    if (!nomEtape) return echec(res, 'stage_id ou stage_name requis.');
    let sq = supabaseAdmin.from('pipeline_stages').select('id, name').ilike('name', `%${nomEtape}%`);
    if ((lead as any).pipeline_id) sq = sq.eq('pipeline_id', (lead as any).pipeline_id);
    const { data: stages } = await sq.limit(5);
    if (!stages || stages.length === 0) return echec(res, `Étape introuvable : « ${nomEtape} ».`, 404);
    if (stages.length > 1) {
      const exact = stages.find((s: any) => String(s.name).toLowerCase() === nomEtape.toLowerCase());
      if (!exact) return echec(res, `Plusieurs étapes correspondent à « ${nomEtape} » : ${stages.map((s: any) => s.name).join(', ')}. Précisez stage_id.`);
      stageId = (exact as any).id;
    } else {
      stageId = (stages[0] as any).id;
    }
  }

  const { data, error } = await supabaseAdmin
    .from('leads')
    .update({ stage_id: stageId, updated_at: new Date().toISOString() })
    .eq('id', leadId)
    .select()
    .single();
  if (error) throw new Error(error.message);

  let followup: unknown = null;
  const jours = Number(params?.followup_in_days);
  if (Number.isFinite(jours) && jours > 0) {
    const due = new Date(Date.now() + jours * 24 * 3600 * 1000).toISOString();
    const { data: fu, error: fuErr } = await supabaseAdmin
      .from('deal_followups')
      .insert({
        lead_id: leadId,
        agency_id: (lead as any).agency_id,
        created_by: userId,
        stage_id_at_creation: stageId,
        due_at: due,
        message: nettoyer(params?.followup_message, 1000) || null,
        status: 'pending',
      } as any)
      .select()
      .single();
    if (!fuErr) followup = fu;
  }
  return ok(res, { client: data, followup });
}

// ─── Tâches / rappels (table `reminders`) ───────────────────────────────────

const PRIORITES_REMINDER: Record<string, string> = {
  low: 'low', basse: 'low',
  normal: 'normal', normale: 'normal', moyenne: 'normal',
  urgent: 'urgent', urgente: 'urgent', haute: 'urgent',
};
const normaliserPriorite = (v: unknown, defaut = 'normal') =>
  PRIORITES_REMINDER[String(v || '').toLowerCase().trim()] || defaut;

async function tasksList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 100, 1), 500);
  const demandee = agenceDemandee(perimetre, params?.agency_id);
  if (!demandee.ok) return echec(res, 'Agence inconnue.');
  // Ciblage par fiche : la fiche doit être dans le périmètre.
  if (estUuid(params?.lead_id) && (await horsPerimetre(perimetre, 'leads', String(params.lead_id)))) {
    return echec(res, 'Fiche client introuvable.', 404);
  }
  let q = supabaseAdmin.from('reminders').select('*');
  if (demandee.agencyId) q = q.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) q = q.in('agency_id', perimetre.agencyIds);
  if (params?.lead_id) q = q.eq('lead_id', String(params.lead_id));
  if (params?.assigned_to) q = q.eq('assigned_to', String(params.assigned_to));
  if (params?.overdue) {
    q = q.eq('is_done', false).lt('due_at', new Date().toISOString());
  } else if (params?.done === undefined) {
    // Par défaut : tâches ouvertes seulement.
    q = q.eq('is_done', false);
  } else if (params?.done !== 'all') {
    q = q.eq('is_done', Boolean(params.done));
  }
  const { data, error } = await q.order('due_at', { ascending: true }).limit(limit);
  if (error) throw new Error(error.message);
  return ok(res, { tasks: data || [] });
}

async function tasksCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const agencyId = String(params?.agency_id || '');
  if (!agenceAutorisee(perimetre, agencyId)) return echec(res, 'Agence inconnue ou manquante.');
  if (!(await agenceValide(agencyId))) return echec(res, 'Agence inconnue ou manquante.');
  // Fiche rattachée éventuelle : elle aussi doit être dans le périmètre.
  if (estUuid(params?.lead_id) && (await horsPerimetre(perimetre, 'leads', String(params.lead_id)))) {
    return echec(res, 'Fiche client introuvable.', 404);
  }
  const title = nettoyer(params?.title, 300);
  if (!title) return echec(res, 'Titre de tâche requis.');
  if (!params?.due_at || Number.isNaN(Date.parse(String(params.due_at)))) return echec(res, "due_at (ISO) requis.");
  const payload: Record<string, unknown> = {
    agency_id: agencyId,
    lead_id: estUuid(params?.lead_id) ? String(params.lead_id) : null,
    title,
    label: title,
    priority: normaliserPriorite(params?.priority),
    due_at: new Date(String(params.due_at)).toISOString(),
    user_id: userId,
    assigned_to: estUuid(params?.assigned_to) ? String(params.assigned_to) : userId,
    is_done: false,
    description: nettoyer(params?.description, 4000) || null,
  };
  const { data, error } = await supabaseAdmin.from('reminders').insert(payload as any).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { task: data });
}

async function tasksUpdate(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de tâche manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'reminders', id)) return echec(res, 'Tâche introuvable.', 404);
  const patch: Record<string, unknown> = {};
  if (params?.title !== undefined) {
    patch.title = nettoyer(params.title, 300);
    patch.label = patch.title;
  }
  if (params?.due_at !== undefined) {
    if (Number.isNaN(Date.parse(String(params.due_at)))) return echec(res, 'due_at invalide.');
    patch.due_at = new Date(String(params.due_at)).toISOString();
  }
  if (params?.priority !== undefined) patch.priority = normaliserPriorite(params.priority);
  if (params?.assigned_to !== undefined) patch.assigned_to = estUuid(params.assigned_to) ? String(params.assigned_to) : null;
  if (params?.is_done !== undefined) patch.is_done = Boolean(params.is_done);
  if (params?.description !== undefined) patch.description = nettoyer(params.description, 4000) || null;
  if (Object.keys(patch).length === 0) return echec(res, 'Aucun champ à mettre à jour.');
  const { data, error } = await supabaseAdmin.from('reminders').update(patch as any).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { task: data });
}

async function tasksDelete(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de tâche manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'reminders', id)) return echec(res, 'Tâche introuvable.', 404);
  const { error } = await supabaseAdmin.from('reminders').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return ok(res, { id, deleted: true });
}

// ─── Projets internes (task_boards / internal_project_tasks) ────────────────

const PRIORITES_BOARD: Record<string, string> = {
  basse: 'basse', low: 'basse',
  normale: 'normale', normal: 'normale', moyenne: 'normale',
  haute: 'haute', high: 'haute',
  urgente: 'urgente', urgent: 'urgente',
};
const STATUTS_BOARD = ['a_faire', 'en_cours', 'a_verifier', 'termine'];

async function boardsList(res: any, params: any, perimetre: PerimetreAgent) {
  const demandee = agenceDemandee(perimetre, params?.agency_id);
  if (!demandee.ok) return echec(res, 'Agence inconnue.');
  let q = supabaseAdmin.from('task_boards').select('*');
  if (demandee.agencyId) q = q.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) q = q.in('agency_id', perimetre.agencyIds);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ok(res, { boards: data || [] });
}

async function boardTasksList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 200, 1), 500);
  // Ciblage par projet : le projet doit être dans le périmètre.
  if (estUuid(params?.board_id) && (await horsPerimetre(perimetre, 'task_boards', String(params.board_id)))) {
    return echec(res, 'Projet interne introuvable.', 404);
  }
  let q = supabaseAdmin.from('internal_project_tasks').select('*');
  if (!perimetre.illimite && !params?.board_id) q = q.in('agency_id', perimetre.agencyIds);
  if (params?.board_id) q = q.eq('board_id', String(params.board_id));
  if (params?.status) q = q.eq('status', String(params.status));
  const { data, error } = await q.order('position', { ascending: true }).limit(limit);
  if (error) throw new Error(error.message);
  return ok(res, { tasks: data || [] });
}

async function boardTasksCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const boardId = String(params?.board_id || '');
  if (!estUuid(boardId)) return echec(res, 'board_id manquant ou invalide.');
  const { data: board } = await supabaseAdmin.from('task_boards').select('id, agency_id').eq('id', boardId).maybeSingle();
  if (!board) return echec(res, 'Projet interne introuvable.', 404);
  if (!agenceAutorisee(perimetre, (board as any).agency_id)) return echec(res, 'Projet interne introuvable.', 404);
  const title = nettoyer(params?.title, 300);
  if (!title) return echec(res, 'Titre de tâche requis.');
  const { data: siblings } = await supabaseAdmin
    .from('internal_project_tasks')
    .select('position')
    .eq('board_id', boardId)
    .order('position', { ascending: false })
    .limit(1);
  const position = ((siblings || [])[0] as any)?.position != null ? Number((siblings as any)[0].position) + 1 : 0;
  const collaboratorIds = Array.isArray(params?.collaborator_ids)
    ? (params.collaborator_ids as unknown[]).map(String).filter(estUuid)
    : [];
  const { data, error } = await supabaseAdmin
    .from('internal_project_tasks')
    .insert({
      board_id: boardId,
      agency_id: (board as any).agency_id,
      title,
      description: nettoyer(params?.description, 8000) || null,
      priority: PRIORITES_BOARD[String(params?.priority || '').toLowerCase()] || 'normale',
      status: 'a_faire',
      due_date: params?.due_date || null,
      position,
      collaborator_ids: collaboratorIds,
      created_by: userId,
    } as any)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return ok(res, { task: data });
}

async function boardTasksUpdate(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de tâche manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'internal_project_tasks', id)) return echec(res, 'Tâche introuvable.', 404);
  const patch: Record<string, unknown> = {};
  if (params?.title !== undefined) patch.title = nettoyer(params.title, 300);
  if (params?.description !== undefined) patch.description = nettoyer(params.description, 8000) || null;
  if (params?.status !== undefined) {
    if (!STATUTS_BOARD.includes(String(params.status))) return echec(res, `Statut invalide (attendu : ${STATUTS_BOARD.join(', ')}).`);
    patch.status = String(params.status);
  }
  if (params?.priority !== undefined) patch.priority = PRIORITES_BOARD[String(params.priority).toLowerCase()] || 'normale';
  if (params?.due_date !== undefined) patch.due_date = params.due_date || null;
  if (params?.collaborator_ids !== undefined) {
    patch.collaborator_ids = Array.isArray(params.collaborator_ids)
      ? (params.collaborator_ids as unknown[]).map(String).filter(estUuid)
      : [];
  }
  if (Object.keys(patch).length === 0) return echec(res, 'Aucun champ à mettre à jour.');
  const { data, error } = await supabaseAdmin.from('internal_project_tasks').update(patch as any).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { task: data });
}

// ─── Rendez-vous ────────────────────────────────────────────────────────────
// Pas de table dédiée : l'agenda vit dans Google Agenda (OAuth par
// utilisateur, jetons jamais mis en cache côté serveur — cf.
// handleDailySummaryCron dans api/ai/agent.ts). Le repli propre, déjà
// la sémantique du CRM, est un rappel daté dans `reminders`.
// appointments.create crée donc ce rappel (type intégré au titre si
// fourni) ; la création d'un événement Google Agenda n'est PAS faite
// ici (à valider séparément via les Edge Functions google-calendar).

async function appointmentsCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const agencyId = String(params?.agency_id || '');
  if (!agenceAutorisee(perimetre, agencyId)) return echec(res, 'Agence inconnue ou manquante.');
  if (!(await agenceValide(agencyId))) return echec(res, 'Agence inconnue ou manquante.');
  if (estUuid(params?.lead_id) && (await horsPerimetre(perimetre, 'leads', String(params.lead_id)))) {
    return echec(res, 'Fiche client introuvable.', 404);
  }
  const title = nettoyer(params?.title, 300);
  if (!title) return echec(res, 'Titre de rendez-vous requis.');
  if (!params?.due_at || Number.isNaN(Date.parse(String(params.due_at)))) return echec(res, 'due_at (ISO) requis.');
  const payload: Record<string, unknown> = {
    agency_id: agencyId,
    lead_id: estUuid(params?.lead_id) ? String(params.lead_id) : null,
    title,
    label: title,
    priority: normaliserPriorite(params?.priority),
    due_at: new Date(String(params.due_at)).toISOString(),
    user_id: userId,
    assigned_to: estUuid(params?.assigned_to) ? String(params.assigned_to) : userId,
    is_done: false,
    description: nettoyer(params?.description, 4000) || null,
  };
  const { data, error } = await supabaseAdmin.from('reminders').insert(payload as any).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { appointment: data, google_calendar: 'non synchronisé (rendez-vous = rappel CRM daté)' });
}

async function appointmentsList(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const now = new Date().toISOString();
  const demandee = agenceDemandee(perimetre, params?.agency_id);
  if (!demandee.ok) return echec(res, 'Agence inconnue.');
  let q = supabaseAdmin
    .from('reminders')
    .select('*')
    .eq('is_done', false)
    .gte('due_at', now);
  if (demandee.agencyId) q = q.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) q = q.in('agency_id', perimetre.agencyIds);
  const { data: reminders, error } = await q.order('due_at', { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  let fq = supabaseAdmin
    .from('deal_followups')
    .select('*')
    .eq('status', 'pending');
  if (demandee.agencyId) fq = fq.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) fq = fq.in('agency_id', perimetre.agencyIds);
  const { data: followups } = await fq
    .order('due_at', { ascending: true })
    .limit(200);
  void userId;
  return ok(res, { appointments: reminders || [], followups_pending: followups || [] });
}

async function followupsCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const leadId = String(params?.lead_id || '');
  if (!estUuid(leadId)) return echec(res, 'lead_id manquant ou invalide.');
  const { data: lead } = await supabaseAdmin.from('leads').select('id, agency_id, stage_id').eq('id', leadId).maybeSingle();
  if (!lead) return echec(res, 'Fiche client introuvable.', 404);
  if (!agenceAutorisee(perimetre, (lead as any).agency_id)) return echec(res, 'Fiche client introuvable.', 404);
  if (!params?.due_at || Number.isNaN(Date.parse(String(params.due_at)))) return echec(res, 'due_at (ISO) requis.');
  const { data, error } = await supabaseAdmin
    .from('deal_followups')
    .insert({
      lead_id: leadId,
      agency_id: (lead as any).agency_id,
      created_by: userId,
      stage_id_at_creation: (lead as any).stage_id || null,
      due_at: new Date(String(params.due_at)).toISOString(),
      message: nettoyer(params?.message, 1000) || null,
      status: 'pending',
    } as any)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return ok(res, { followup: data });
}

// ─── Notes (table `notes`) ──────────────────────────────────────────────────
// Schéma confirmé par NotesView.tsx : insert { agency_id, user_id,
// title, body, folder_id } — PAS de colonne lead_id utilisée par l'UI.
// L'outil Nova create_note promet pourtant un rattachement au client :
// si `lead_id` est fourni, on tente l'insert avec, et on réessaie sans
// si la colonne n'existe pas (schéma de base hors migrations du repo).

async function notesList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 100, 1), 500);
  const demandee = agenceDemandee(perimetre, params?.agency_id);
  if (!demandee.ok) return echec(res, 'Agence inconnue.');
  let q = supabaseAdmin.from('notes').select('*');
  if (demandee.agencyId) q = q.eq('agency_id', demandee.agencyId);
  else if (!perimetre.illimite) q = q.in('agency_id', perimetre.agencyIds);
  if (params?.folder_id) q = q.eq('folder_id', String(params.folder_id));
  const { data, error } = await q.order('updated_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return ok(res, { notes: data || [] });
}

async function notesCreate(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const agencyId = String(params?.agency_id || '');
  if (!agenceAutorisee(perimetre, agencyId)) return echec(res, 'Agence inconnue ou manquante.');
  if (!(await agenceValide(agencyId))) return echec(res, 'Agence inconnue ou manquante.');
  const title = nettoyer(params?.title, 300);
  const body = nettoyer(params?.body ?? params?.content, 20000);
  if (!title || !body) return echec(res, 'Titre et contenu de note requis.');
  const base: Record<string, unknown> = {
    agency_id: agencyId,
    user_id: userId,
    title,
    body,
    folder_id: estUuid(params?.folder_id) ? String(params.folder_id) : null,
  };
  if (estUuid(params?.lead_id)) {
    const tentative = await supabaseAdmin.from('notes').insert({ ...base, lead_id: String(params.lead_id) } as any).select().single();
    if (!tentative.error) return ok(res, { note: tentative.data });
    // Colonne absente : on retombe sur l'insert standard de l'UI.
  }
  const { data, error } = await supabaseAdmin.from('notes').insert(base as any).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { note: data });
}

async function notesUpdate(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de note manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'notes', id)) return echec(res, 'Note introuvable.', 404);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params?.title !== undefined) patch.title = nettoyer(params.title, 300);
  if (params?.body !== undefined || params?.content !== undefined) patch.body = nettoyer(params.body ?? params.content, 20000);
  if (params?.folder_id !== undefined) patch.folder_id = estUuid(params.folder_id) ? String(params.folder_id) : null;
  const { data, error } = await supabaseAdmin.from('notes').update(patch as any).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return ok(res, { note: data });
}

async function notesDelete(res: any, params: any, perimetre: PerimetreAgent) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de note manquant ou invalide.');
  if (await horsPerimetre(perimetre, 'notes', id)) return echec(res, 'Note introuvable.', 404);
  const { error } = await supabaseAdmin.from('notes').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return ok(res, { id, deleted: true });
}

// ─── Messages ───────────────────────────────────────────────────────────────

async function conversationsList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 100, 1), 500);
  let cq = supabaseAdmin
    .from('conversations')
    .select('*')
    .order('last_message_at', { ascending: false })
    .limit(limit);
  // Périmètre restreint : seules les conversations rattachées à une
  // de ses agences (les conversations sans agence sont hors périmètre).
  if (!perimetre.illimite) cq = cq.in('agency_id', perimetre.agencyIds);
  const { data: convs, error } = await cq;
  if (error) throw new Error(error.message);
  let channels: unknown[] = [];
  const ch = await supabaseAdmin.from('chat_channels').select('*').limit(limit);
  if (!ch.error) {
    channels = ch.data || [];
    if (!perimetre.illimite) {
      // Ne garder que les canaux dont le projet est dans le périmètre.
      const projectIds = [...new Set((channels as any[]).map((c) => c.project_id).filter(Boolean))];
      const { data: projets } = await supabaseAdmin
        .from('chat_projects')
        .select('id, agency_id')
        .in('id', projectIds.length ? projectIds : ['00000000-0000-0000-0000-000000000000']);
      const agenceParProjet = new Map((projets || []).map((p: any) => [p.id, p.agency_id ?? null]));
      channels = (channels as any[]).filter((c) => agenceAutorisee(perimetre, agenceParProjet.get(c.project_id) ?? null));
    }
  }
  void params;
  return ok(res, { conversations: convs || [], channels });
}

async function messagesList(res: any, params: any, perimetre: PerimetreAgent) {
  const limit = Math.min(Math.max(Number(params?.limit) || 100, 1), 500);
  if (estUuid(params?.conversation_id)) {
    if (await horsPerimetre(perimetre, 'conversations', String(params.conversation_id))) {
      return echec(res, 'Conversation introuvable.', 404);
    }
    const { data, error } = await supabaseAdmin
      .from('messages')
      .select('*')
      .eq('conversation_id', String(params.conversation_id))
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return ok(res, { messages: data || [] });
  }
  if (params?.channel) {
    // Le canal doit être identifiable et dans le périmètre (fail
    // closed pour un périmètre restreint si on ne peut pas le rattacher).
    if (!perimetre.illimite) {
      if (!estUuid(params.channel)) return echec(res, 'Canal introuvable.', 404);
      const r = await agenceDuCanal(String(params.channel));
      if (!r.trouve || !agenceAutorisee(perimetre, r.agencyId)) return echec(res, 'Canal introuvable.', 404);
    }
    const { data, error } = await supabaseAdmin
      .from('chat_messages')
      .select('*')
      .eq('channel', String(params.channel))
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return ok(res, { messages: data || [] });
  }
  return echec(res, 'conversation_id ou channel requis.');
}

async function messagesSend(res: any, params: any, user: { id: string; full_name: string | null }, perimetre: PerimetreAgent) {
  const body = nettoyer(params?.body, 8000);
  if (!body) return echec(res, 'Corps de message requis.');
  // Conversation directe : insert dans `messages` (les déclencheurs
  // existants créent les notifications et mettent à jour la conversation).
  if (estUuid(params?.conversation_id)) {
    if (await horsPerimetre(perimetre, 'conversations', String(params.conversation_id))) {
      return echec(res, 'Conversation introuvable.', 404);
    }
    const conversationId = String(params.conversation_id);
    const { data, error } = await supabaseAdmin
      .from('messages')
      .insert({ conversation_id: conversationId, user_id: user.id, kind: 'text', body } as any)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.from('conversations').update({ last_message_at: new Date().toISOString() }).eq('id', conversationId);
    return ok(res, { message: data });
  }
  // Canal de chat (dossiers/équipe) : format JSONB exact de l'UI.
  if (params?.channel) {
    if (!perimetre.illimite) {
      if (!estUuid(params.channel)) return echec(res, 'Canal introuvable.', 404);
      const r = await agenceDuCanal(String(params.channel));
      if (!r.trouve || !agenceAutorisee(perimetre, r.agencyId)) return echec(res, 'Canal introuvable.', 404);
    }
    const channel = String(params.channel);
    const now = new Date().toISOString();
    const dataJson = {
      body,
      kind: 'text',
      sender_id: user.id,
      sender_name: user.full_name || 'NovaCRM',
      created_at: now,
    };
    const { data, error } = await supabaseAdmin
      .from('chat_messages')
      .insert({ channel, sender_id: user.id, data: dataJson, read_by: [user.id], is_deleted: false } as any)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return ok(res, { message: data });
  }
  return echec(res, 'conversation_id ou channel requis.');
}

async function messagesSchedule(res: any, params: any, userId: string, perimetre: PerimetreAgent) {
  const body = nettoyer(params?.body, 8000);
  if (!body) return echec(res, 'Corps de message requis.');
  if (!params?.scheduled_at || Number.isNaN(Date.parse(String(params.scheduled_at)))) {
    return echec(res, 'scheduled_at (ISO) requis.');
  }
  const conversationId = estUuid(params?.conversation_id) ? String(params.conversation_id) : null;
  const channelId = estUuid(params?.channel_id) ? String(params.channel_id) : null;
  // Contrainte CHECK de la table : une seule des deux destinations.
  if (Boolean(conversationId) === Boolean(channelId)) {
    return echec(res, 'Exactement une destination requise : conversation_id OU channel_id.');
  }
  // La destination doit appartenir au périmètre du détenteur.
  if (conversationId && (await horsPerimetre(perimetre, 'conversations', conversationId))) {
    return echec(res, 'Conversation introuvable.', 404);
  }
  if (channelId && !perimetre.illimite) {
    const r = await agenceDuCanal(channelId);
    if (!r.trouve || !agenceAutorisee(perimetre, r.agencyId)) return echec(res, 'Canal introuvable.', 404);
  }
  const { data, error } = await supabaseAdmin
    .from('scheduled_messages')
    .insert({
      user_id: userId,
      conversation_id: conversationId,
      channel_id: channelId,
      body,
      kind: 'text',
      scheduled_at: new Date(String(params.scheduled_at)).toISOString(),
      status: 'pending',
    } as any)
    .select()
    .single();
  if (error) throw new Error(error.message);
  // Livraison automatique : pg_cron + envoyer_messages_programmes()
  // (toutes les 5 minutes côté base). Rien d'autre à faire ici.
  return ok(res, { scheduled: data });
}

async function messagesScheduledList(res: any, params: any, userId: string) {
  let q = supabaseAdmin.from('scheduled_messages').select('*').eq('user_id', userId);
  if (params?.status) q = q.eq('status', String(params.status));
  else q = q.eq('status', 'pending');
  const { data, error } = await q.order('scheduled_at', { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  return ok(res, { scheduled: data || [] });
}

async function messagesScheduledCancel(res: any, params: any, userId: string) {
  const id = String(params?.id || '');
  if (!estUuid(id)) return echec(res, 'Identifiant de message programmé manquant ou invalide.');
  const { data, error } = await supabaseAdmin
    .from('scheduled_messages')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select();
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return echec(res, 'Message programmé introuvable ou déjà envoyé.', 404);
  return ok(res, { id, cancelled: true });
}

// ─── Point d'entrée ─────────────────────────────────────────────────────────

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Méthode non autorisée.' });
    return;
  }
  // Authentification v2 : clé historique d'environnement (Sylvain) OU
  // clé personnelle (table agent_api_keys, identité du détenteur).
  // L'endpoint reste sûr par défaut : rien ne passe sans clé valide.
  const cle = extraireCle(req);
  let identite: IdentiteAgent | null = null;
  let viaEnv = false;
  if (cle && authentifierCleEnv(cle, AGENT_KEY)) {
    viaEnv = true;
  } else if (cle) {
    const resolution = await resoudreClePersonne(supabaseAdmin, cle);
    if (resolution.statut === 'ok') {
      identite = resolution.identite;
    } else if (resolution.statut === 'table_absente' && !AGENT_KEY) {
      // Ni variable d'environnement ni table des clés personnelles :
      // l'API n'est tout simplement pas configurée (comportement v1).
      res.status(503).json({ ok: false, error: 'API agent non configurée.' });
      return;
    } else if (resolution.statut === 'erreur') {
      // Panne base pendant la résolution : refus sec, jamais d'ouverture.
      console.error('[api/agent] résolution de clé personnelle en échec:', resolution.message);
    }
    // 'inconnue' (ou table absente avec clé env configurée) : 401 ci-dessous.
  } else if (!AGENT_KEY) {
    res.status(503).json({ ok: false, error: 'API agent non configurée.' });
    return;
  }
  if (!viaEnv && !identite) {
    res.status(401).json({ ok: false, error: 'Clé agent invalide.' });
    return;
  }

  const action = String(req.body?.action || '');
  const params = (req.body?.params ?? {}) as Record<string, unknown>;
  let user: { id: string; full_name: string | null; email: string | null } | null = null;

  try {
    if (action === 'health') {
      return ok(res, { version: API_VERSION, status: 'ok' });
    }
    // Identité d'action : celle du détenteur de la clé présentée
    // (clé personnelle), ou Sylvain pour la clé historique.
    user = identite ? identite.user : await actingUser();
    // actingUser() lève déjà une erreur quand le profil est introuvable ;
    // ce garde-fou ne sert qu'à la vérification de types (user non null).
    if (!user) throw new Error("Profil d'action introuvable.");
    const userId = user.id;
    // Périmètre de données v2.2 : pour une clé personnelle, toujours
    // les agency_members du détenteur (même s'il est super_admin sur
    // le web) ; complet pour la seule clé historique.
    const perimetre = await resoudrePerimetre(
      supabaseAdmin,
      identite ?? { source: 'env', user },
    );

    switch (action) {
      case 'whoami': {
        return ok(res, { user, agencies: perimetre.agencyIds });
      }
      case 'clients.list': await clientsList(res, params, perimetre); break;
      case 'clients.get': await clientsGet(res, params, perimetre); break;
      case 'clients.create': await clientsCreate(res, params, userId, perimetre); break;
      case 'clients.update': await clientsUpdate(res, params, perimetre); break;
      case 'clients.trash':
        await clientsSetFlag(res, params, 'deleted_at', new Date().toISOString(), 'trashed', perimetre); break;
      case 'clients.restore':
        await clientsSetFlag(res, params, 'deleted_at', null, 'restored', perimetre); break;
      case 'clients.archive':
        await clientsSetFlag(res, params, 'archived_at', new Date().toISOString(), 'archived', perimetre); break;
      case 'pipelines.list': await pipelinesList(res, params, perimetre); break;
      case 'clients.move_stage': await clientsMoveStage(res, params, userId, perimetre); break;
      case 'tasks.list': await tasksList(res, params, perimetre); break;
      case 'tasks.create': await tasksCreate(res, params, userId, perimetre); break;
      case 'tasks.update': await tasksUpdate(res, params, perimetre); break;
      case 'tasks.delete': await tasksDelete(res, params, perimetre); break;
      case 'boards.list': await boardsList(res, params, perimetre); break;
      case 'board_tasks.list': await boardTasksList(res, params, perimetre); break;
      case 'board_tasks.create': await boardTasksCreate(res, params, userId, perimetre); break;
      case 'board_tasks.update': await boardTasksUpdate(res, params, perimetre); break;
      case 'appointments.create': await appointmentsCreate(res, params, userId, perimetre); break;
      case 'appointments.list': await appointmentsList(res, params, userId, perimetre); break;
      case 'followups.create': await followupsCreate(res, params, userId, perimetre); break;
      case 'notes.list': await notesList(res, params, perimetre); break;
      case 'notes.create': await notesCreate(res, params, userId, perimetre); break;
      case 'notes.update': await notesUpdate(res, params, perimetre); break;
      case 'notes.delete': await notesDelete(res, params, perimetre); break;
      case 'conversations.list': await conversationsList(res, params, perimetre); break;
      case 'messages.list': await messagesList(res, params, perimetre); break;
      case 'messages.send': await messagesSend(res, params, user, perimetre); break;
      case 'messages.schedule': await messagesSchedule(res, params, userId, perimetre); break;
      case 'messages.scheduled.list': await messagesScheduledList(res, params, userId); break;
      case 'messages.scheduled.cancel': await messagesScheduledCancel(res, params, userId); break;
      default:
        return echec(res, `Action inconnue : « ${action} ».`);
    }
    await journaliser(action, params, true, 'ok', userId);
  } catch (e: any) {
    console.error('[api/agent] error:', e);
    await journaliser(action, params, false, e?.message || 'Erreur inconnue.', user?.id);
    res.status(statusForError(e?.message || '')).json({ ok: false, error: e?.message || 'Erreur inconnue.' });
  }
}
