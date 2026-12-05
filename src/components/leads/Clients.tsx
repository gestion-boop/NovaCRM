import { matchesAgency } from "@/hooks/useContacts";
import { clientNextAction, normalizeDirectorySearch, groupClientPriorities, CLIENT_PRIORITY_GROUPS } from '@/lib/clientDirectory';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import './ClientsDirectory.css';
import { clicMailCrm } from '@/lib/composerMail';
import { useEffect, useState, useMemo, useRef, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import {
  Users,
  Mail,
  Phone,
  Calendar,
  Trash2,
  Pencil,
  ArchiveRestore,
  Search,
  Share2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  ChevronRight,
  Building2,
  Flame,
  Sun,
  Snowflake,
  Plus,
  ArrowUpRight, List, LayoutGrid, MoreHorizontal, SlidersHorizontal, Flag,
} from "lucide-react";
import { LeadDialog } from "@/components/leads/LeadDialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import ConsentStatusBadge from "@/components/consent/ConsentStatusBadge";
import { latestConsent } from "@/lib/consent";
import { useIsMobile } from "@/hooks/use-mobile";
import { mobileHomeBrand } from "@/components/MobileHomeControls";

type DirectoryView = 'list' | 'cards';
const DIRECTORY_VIEW_KEY = 'novacrm:gestion-clients:vue';
const scopeLabels = { all: 'Tous (agence)', mine: 'Mes clients', shared: 'Partagés avec moi' };
const typeLabels = { all: 'Tous types', Acquéreur: 'Acquéreurs', Vendeur: 'Vendeurs' };

const IMMOSPHERA_ID = "15157da9-71ea-4760-ae1c-3bc99d9caa20";

const tempLabel = { chaud: "Chaud", tiede: "Tiède", froid: "Froid" } as const;

// Icône + couleur pour le sélecteur cliquable Chaud/Tiède/Froid — l'icône
// reste la même en permanence, seule sa couleur change selon la
// température actuellement sélectionnée du lead.
const TEMP_OPTIONS: { value: "chaud" | "tiede" | "froid"; icon: typeof Flame; activeClass: string }[] = [
  { value: "chaud", icon: Flame, activeClass: "text-red-400 bg-red-500/20 border-red-500/50" },
  { value: "tiede", icon: Sun, activeClass: "text-[#F7BC5F] bg-[#F7BC5F]/20 border-[#F7BC5F]/50" },
  { value: "froid", icon: Snowflake, activeClass: "text-sky-400 bg-sky-500/20 border-sky-500/50" },
];

function getReminderStatus(reminders: any[]): "overdue" | "ongoing" | "upcoming" | null {
  if (!reminders || reminders.length === 0) return null;
  const now = new Date();
  const active = reminders.filter((r) => !r.is_done);
  if (active.length === 0) return null;
  const overdue = active.filter((r) => new Date(r.due_at) < now);
  if (overdue.length > 0) return "overdue";
  const soon = new Date(now.getTime() + 7 * 86_400_000);
  const ongoing = active.filter((r) => new Date(r.due_at) <= soon);
  if (ongoing.length > 0) return "ongoing";
  return "upcoming";
}

const STATUS_CONFIG = {
  overdue: {
    color: "bg-red-500",
    ring: "ring-red-500/40",
    label: "Tâche en retard",
    Icon: AlertCircle,
    chip: "bg-red-500/15 text-red-300 border-red-500/30",
  },
  ongoing: {
    color: "bg-[#F9C977]",
    ring: "ring-[#F9C977]/40",
    label: "Tâche en cours (< 7j)",
    Icon: Clock,
    chip: "bg-[#F9C977]/15 text-[#FAD592] border-[#F9C977]/30",
  },
  upcoming: {
    color: "bg-emerald-500",
    ring: "ring-emerald-500/40",
    label: "Tâche à venir",
    Icon: CheckCircle2,
    chip: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
};

interface ClientsProps {
  onSelectContact?: (contactId: string) => void;
}

const Clients = ({ onSelectContact }: ClientsProps) => {
  const { activeAgency: rawActiveAgency, currentUser: user, userProfile } = useAuth();
  const activeAgency = rawActiveAgency?.id === 'all' ? null : rawActiveAgency;
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const [search, setSearch] = useState("");
  const [directoryView, setDirectoryView] = useState<DirectoryView>(() => {
    try { return localStorage.getItem(DIRECTORY_VIEW_KEY) === 'cards' ? 'cards' : 'list'; }
    catch { return 'list'; }
  });
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileDirectoryView, setMobileDirectoryView] = useState<DirectoryView>('list');
  const currentView = isMobile ? mobileDirectoryView : directoryView;
  const changeDirectoryView = (view: DirectoryView) => {
    setDirectoryView(view);
    try { localStorage.setItem(DIRECTORY_VIEW_KEY, view); } catch { /* Stockage local indisponible. */ }
  };
  const [filter, setFilter] = useState<"all" | "chaud" | "tiede" | "froid">("all");
  // Demandé le 7 octobre : « un filtre acquéreurs et vendeurs pour
  // facilement retrouver les dossiers » — sur le type de fiche
  // (lead_type), à côté du filtre de température déjà existant.
  const [typeFilter, setTypeFilter] = useState<"all" | "Acquéreur" | "Vendeur">("all");
  const [scope, setScope] = useState<"mine" | "shared" | "all">("mine");
  const [, startTransition] = useTransition();

  // 30/09/2026, demande explicite : dans l'agence Immosphera, chaque
  // utilisateur ne voit que SES clients — le sélecteur « Tous (agence) » est
  // retiré. Les admins / super admins gardent la vue complète. Les fiches
  // « agence » sans propriétaire restent en base (réattribution prévue plus
  // tard) : elles ne sont simplement plus visibles des conseillers.
  const estImmosphera = !!activeAgency && matchesAgency(activeAgency.id, IMMOSPHERA_ID);
  const estAdmin = userProfile?.role === "super_admin" || userProfile?.role === "admin";
  const peutVoirToutAgence = !estImmosphera || estAdmin;
  const scopesDisponibles = (peutVoirToutAgence ? ["all", "mine", "shared"] : ["mine", "shared"]) as ("all" | "mine" | "shared")[];
  const scopeEffectif: "mine" | "shared" | "all" = scope === "all" && !peutVoirToutAgence ? "mine" : scope;

  useEffect(() => {
    if (!peutVoirToutAgence && scope === "all") {
      startTransition(() => setScope("mine"));
    }
  }, [peutVoirToutAgence, scope]);
  const [editing, setEditing] = useState<any | null>(null);
  const [open, setOpen] = useState(false);

  const { data: leads = [], isLoading, isError } = useQuery({
    queryKey: ["leads", rawActiveAgency?.id, scopeEffectif, user?.uid],
    enabled: !!rawActiveAgency && !!user,
    queryFn: async () => {
      let rows: any[] = [];

      if (scopeEffectif === "shared") {
        const { data: shares, error: sErr } = await supabase
          .from("client_shares")
          .select("lead_id")
          .eq("shared_with", user!.uid);
        if (sErr) throw sErr;
        const ids = (shares ?? []).map((s: any) => s.lead_id);
        if (ids.length === 0) return [];
        const { data, error } = await supabase
          .from("leads")
          .select("*, pipeline_stages(name)")
          .in("id", ids)
          .order("created_at", { ascending: false });
        if (error) throw error;
        rows = (data ?? []).filter((l: any) => !l.deleted_at);
      } else {
        let q = supabase
          .from("leads")
          .select("*, pipeline_stages(name)")
          .order("created_at", { ascending: false });
        // Ticket #52 : sélectionner "Toutes les sociétés" mettait
        // activeAgency à null, ce qui désactivait carrément la requête
        // (enabled: !!activeAgency) — plus aucun client ne s'affichait.
        // On ne filtre par agence que si une agence précise est choisie ;
        // "Toutes les sociétés" doit vraiment tout remonter.
        //
        // Urgence du 3 septembre : « Natacha n'a pas ses clients ». Le filtre
        // d'agence se faisait ici en base, sur l'UUID exact. Or beaucoup de
        // fiches Novavisio portent encore un identifiant d'agence hérité
        // (« novavisio », « agency-2 »…, voir matchesAgency) : ces fiches
        // n'apparaissaient jamais sur cet écran, alors que le pipeline et
        // les contacts, qui passent par matchesAgency, les montrent. Même
        // règle partout maintenant : on filtre côté application.
        // Tous les utilisateurs voient leurs propres clients par défaut
        // Le sélecteur "Tous" permet de voir tous les contacts de l'agence
        if (scopeEffectif !== "all") q = q.or(`created_by.eq.${user!.uid},assigned_to.eq.${user!.uid}`);
        const { data, error } = await q;
        if (error) throw error;
        rows = (data ?? []).filter((l: any) => !l.deleted_at && (!activeAgency || matchesAgency((l.agency_id as string) || "", activeAgency.id)));
      }

      const leadIds = rows.map((l: any) => l.id);
      const creatorIds = Array.from(new Set(rows.map((l: any) => l.created_by).filter(Boolean)));
      const assignedIds = Array.from(new Set(rows.map((l: any) => l.assigned_to).filter(Boolean)));
      const profileIds = Array.from(new Set([...creatorIds, ...assignedIds]));

      const [profilesRes, remindersRes, sharesRes, consentsRes] = await Promise.all([
        profileIds.length > 0
          ? supabase.from("profiles").select("id, full_name, email").in("id", profileIds)
          : Promise.resolve({ data: [] }),
        leadIds.length > 0
          ? supabase
              .from("reminders")
              .select("id, lead_id, due_at, is_done, user_id, assigned_to, title, label")
              .in("lead_id", leadIds)
              .eq("is_done", false)
              .or(`user_id.eq.${user!.uid},assigned_to.eq.${user!.uid}`)
          : Promise.resolve({ data: [] }),
        leadIds.length > 0
          ? supabase.from("client_shares").select("lead_id, shared_with").in("lead_id", leadIds)
          : Promise.resolve({ data: [] }),
        leadIds.length > 0
          ? supabase
              .from("confidential_questionnaires" as any)
              // Signalé (17/09/2026) : "signé sur la fiche mais en attente
              // dans la liste" — cette requête demandait signed_at/valid_until/
              // consent_status, trois colonnes qui n'ont JAMAIS existé sur
              // cette table (seules submitted_at/data le sont — voir
              // useLeadConsents dans ConsentViewDialog.tsx, qui ne les demande
              // pas). PostgREST rejetait donc la requête entière, et
              // `consentsRes.data` restait vide pour TOUS les clients : chacun
              // retombait sur "en attente" quel que soit son vrai statut.
              .select("lead_id, created_at, submitted_at, data")
              .in("lead_id", leadIds)
              .eq("kind", "consent")
          : Promise.resolve({ data: [] }),
      ]);

      const profilesById: Record<string, any> = {};
      (profilesRes.data ?? []).forEach((p: any) => {
        profilesById[p.id] = p;
      });

      const remindersByLead: Record<string, any[]> = {};
      (remindersRes.data ?? []).forEach((r: any) => {
        (remindersByLead[r.lead_id] ||= []).push(r);
      });

      const sharedWithByLead: Record<string, Set<string>> = {};
      (sharesRes.data ?? []).forEach((share: any) => {
        if (!share?.lead_id || !share?.shared_with) return;
        (sharedWithByLead[share.lead_id] ||= new Set<string>()).add(share.shared_with);
      });

      // Même règle que la fiche client (ClientProfileView : latestSignedConsent
      // ?? latestConsent(consentRecords)) : un consentement juste envoyé mais
      // pas encore signé doit afficher "Envoyé", pas "En attente" — sinon la
      // liste et la fiche affichaient deux statuts différents pour le même
      // client (signalé le 16 septembre). Fonction partagée (lib/consent.ts)
      // plutôt qu'une réimplémentation locale, pour que liste et fiche ne
      // puissent plus diverger si cette règle change un jour.
      const consentsByLead: Record<string, any[]> = {};
      ((consentsRes as any).data ?? []).forEach((c: any) => {
        if (!c?.lead_id) return;
        (consentsByLead[c.lead_id] ||= []).push(c);
      });
      const latestConsentByLead: Record<string, any> = {};
      Object.entries(consentsByLead).forEach(([leadId, records]) => {
        latestConsentByLead[leadId] = latestConsent(records);
      });

      return rows.map((l: any) => ({
        ...l,
        creator_profile: l.created_by ? (profilesById[l.created_by] ?? null) : null,
        assigned_profile: l.assigned_to ? (profilesById[l.assigned_to] ?? null) : null,
        is_assigned_contact_shared: Boolean(l.assigned_to && sharedWithByLead[l.id]?.has(l.assigned_to)),
        reminders: remindersByLead[l.id] ?? [],
        latest_consent: latestConsentByLead[l.id] ?? null,
        latest_consent_submitted_at: latestConsentByLead[l.id]?.submitted_at ?? null,
      }));
    },
  });

  // La liste des clients garde son propre badge de consentement (statut
  // calculé côté requête ci-dessus), sans passer par ClientProfileView —
  // sans cet abonnement, elle restait figée sur "en attente" tant que la
  // page n'était pas rechargée manuellement, même après une signature
  // (signalé le 16 septembre : "ben si c'est signé mais ce ne marque rien").
  useEffect(() => {
    const channel = supabase
      .channel('consentement-liste-clients')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'confidential_questionnaires' },
        () => qc.invalidateQueries({ queryKey: ['leads'] })
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  const nextActions = useMemo(() => {
    const now = new Date();
    return new Map<string, ReturnType<typeof clientNextAction>>(
      leads.map((lead: any) => [lead.id, clientNextAction(lead.reminders ?? [], now)]),
    );
  }, [leads]);

  const { filtered, overdueCount } = useMemo(() => {
    const value = normalizeDirectorySearch(search);
    const phone = /^[+\d ().-]+$/.test(value) ? value.replace(/\D/g, '') : '';
    const matches = leads.filter((l: any) => {
      if (filter !== "all" && l.temperature !== filter) return false;
      if (typeFilter !== "all" && l.lead_type !== typeFilter) return false;
      if (!value) return true;
      return [l.full_name, l.email, l.phone, l.company?.name].some((field) =>
        typeof field === 'string' && normalizeDirectorySearch(field).includes(value),
      ) || Boolean(phone && String(l.phone ?? '').replace(/\D/g, '').includes(phone));
    });
    const overdue = matches.filter((l: any) => (!isMobile || !l.archived_at) && nextActions.get(l.id)?.tone === 'overdue');
    return { filtered: overdueOnly ? overdue : matches, overdueCount: overdue.length };
  }, [leads, filter, typeFilter, search, overdueOnly, nextActions, isMobile]);

  /**
   * Extrait le nom de famille pour classer les contacts archivés.
   */
  const getLastName = (fullName?: string | null) => {
    const normalizedName = (fullName ?? "").trim().replace(/\s+/g, " ");
    if (!normalizedName) return "";

    const parts = normalizedName.split(" ");
    return parts.at(-1) ?? normalizedName;
  };

  /**
   * Ordre d'affichage :
   * 1. Tous les contacts actifs en premier, dans leur ordre actuel.
   * 2. Tous les contacts archivés à la fin, classés par nom de famille.
   */
  const displayedLeads = useMemo(() => {
    return filtered
      .map((lead: any, originalIndex: number) => ({ lead, originalIndex }))
      .sort((a, b) => {
        const aArchived = Boolean(a.lead.archived_at);
        const bArchived = Boolean(b.lead.archived_at);

        if (aArchived !== bArchived) {
          return aArchived ? 1 : -1;
        }

        if (!aArchived && !bArchived) {
          return a.originalIndex - b.originalIndex;
        }

        const lastNameComparison = getLastName(a.lead.full_name).localeCompare(getLastName(b.lead.full_name), "fr", {
          sensitivity: "base",
          ignorePunctuation: true,
        });

        if (lastNameComparison !== 0) return lastNameComparison;

        return (a.lead.full_name ?? "").localeCompare(b.lead.full_name ?? "", "fr", {
          sensitivity: "base",
          ignorePunctuation: true,
        });
      })
      .map(({ lead }) => lead);
  }, [filtered]);

  // Performance CWV (INP) : rendu progressif par lots de 36 cartes pour éviter
  // de saturer le thread principal lors du rendu simultané de centaines de clients.
  const BATCH_SIZE = 36;
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [scopeEffectif, filter, typeFilter, search, overdueOnly]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= displayedLeads.length || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          startTransition(() => {
            setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, displayedLeads.length));
          });
        }
      },
      { rootMargin: "450px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, displayedLeads.length]);

  const priorityGroups = useMemo(() => currentView === 'list' && isMobile
    ? groupClientPriorities(displayedLeads, nextActions)
    : null, [displayedLeads, nextActions, currentView, isMobile]);
  const leadsToRender = useMemo(() => displayedLeads.slice(0, visibleCount), [displayedLeads, visibleCount]);
  let remainingPriorityRows = visibleCount;

  const handleDelete = async (id: string) => {
    if (scopeEffectif === "shared") return;
    if (!confirm("Mettre ce contact à la corbeille ? Tu pourras le restaurer depuis les paramètres.")) return;
    try {
      // 3 septembre : corbeille au lieu de l'effacement. Rappels, rendez-vous,
      // documents et commentaires restent attachés à la fiche, pour qu'une
      // restauration depuis Paramètres → « Corbeille des clients » rende
      // tout. L'effacement définitif (avec ses dépendances) se fait là-bas.
      const { data: mises, error } = await supabase
        .from("leads")
        .update({ deleted_at: new Date().toISOString(), deleted_by: user?.uid || null } as any)
        .eq("id", id)
        .select("id");
      if (error) {
        return toast.error(
          /deleted_at/.test(error.message)
            ? "La corbeille n'est pas encore installée en base (migration 20260903120000_leads_corbeille_et_journal.sql à appliquer)."
            : error.message
        );
      }
      if (!mises || mises.length === 0) return toast.error("Mise à la corbeille refusée par la base : votre compte n'a pas le droit de modifier cette fiche.");
      toast.success("Contact mis à la corbeille (récupérable dans Paramètres)");
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["pipeline"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["home-counts"] });
    } catch (err: any) {
      toast.error(err?.message ?? "Impossible de supprimer ce contact");
    }
  };

  // Signalé : aucune action ne permettait de sortir un contact archivé de
  // cet état depuis sa carte — seul l'archivage existait, jamais le retour.
  const handleUnarchive = async (id: string) => {
    const { error } = await supabase.from("leads").update({ archived_at: null }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Contact désarchivé");
    qc.invalidateQueries({ queryKey: ["leads"] });
    qc.invalidateQueries({ queryKey: ["pipeline"] });
  };

  const handleSetTemperature = async (leadId: string, temperature: "chaud" | "tiede" | "froid") => {
    const { error } = await supabase.from("leads").update({ temperature }).eq("id", leadId);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["leads"] });
    qc.invalidateQueries({ queryKey: ["pipeline"] });
  };

  const formatCreatedDate = (date?: string | null) => {
    if (!date) return "Date inconnue";
    return new Date(date).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  };

  const getAssignedName = (lead: any) => lead.assigned_profile?.full_name || lead.assigned_profile?.email || null;

  // Beaucoup de fiches Immosphera n'ont pas de created_by (import, création
  // avant l'ajout du champ) mais ont bien un assigned_to — on l'affiche
  // plutôt que d'annoncer "Utilisateur inconnu" à tort (signalé le 20
  // septembre : « toute agence Immosphera, beaucoup de clients marqués
  // utilisateur inconnu »). Le libellé s'adapte pour rester honnête.
  const getCreatorName = (lead: any) =>
    lead.creator_profile?.full_name || lead.creator_profile?.email || getAssignedName(lead) || "Utilisateur inconnu";

  const getCreatorLabel = (lead: any) =>
    lead.creator_profile?.full_name || lead.creator_profile?.email ? "Créé par" : "Attribué à";

  const shouldShowAssignedBadge = (lead: any) =>
    Boolean(
      lead.assigned_to &&
      lead.assigned_to !== lead.created_by &&
      lead.is_assigned_contact_shared === true &&
      getAssignedName(lead),
    );

  const openContact = (id: string) => {
    onSelectContact?.(id);
  };

  const openContactFromRow = (event: React.MouseEvent<HTMLLIElement>, id: string) => {
    const { currentTarget, target } = event;
    // Le bouton du nom reste accessible au clavier. Le reste de la ligne
    // est un raccourci tactile/souris, pas le menu ni ses actions en portail.
    if (event.defaultPrevented || event.button !== 0 || !(target instanceof Element) ||
        !currentTarget.contains(target) ||
        target.closest('button, a, input, select, textarea, [role="button"], [role="menuitem"]')) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.anchorNode && currentTarget.contains(selection.anchorNode)) return;
    openContact(id);
  };

  const renderDirectoryRow = (lead: any, compact: boolean) => {
    const action = nextActions.get(lead.id);
    const name = lead.full_name || 'Client sans nom';
    const phone = String(lead.phone ?? '').replace(/[^+\d]/g, '');
    const temperature = lead.temperature as keyof typeof tempLabel | undefined;
    return (
      <li key={lead.id} data-lead-id={lead.id} className={compact ? "cd-client cd-priority-row" : "cd-row cd-client"} data-archived={!!lead.archived_at}
        onClick={(event) => openContactFromRow(event, lead.id)}>
        <div className="cd-person">
          <span className="cd-avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase() || 'C'}</span>
          <div className="min-w-0">
            <button type="button" className="cd-client-name" onClick={() => openContact(lead.id)}>
              {name}<ArrowUpRight size={14} aria-hidden="true" />
            </button>
            {compact ? <p className="cd-priority-context"><span>{lead.lead_type || 'Type non renseigné'}</span><span aria-hidden="true"> · </span><span>{lead.pipeline_stages?.name || 'Sans étape'}</span></p>
              : (lead.company?.name || lead.email || lead.phone) &&
                <p className="cd-secondary" title={lead.company?.name || lead.email || lead.phone}>{lead.company?.name || lead.email || lead.phone}</p>}
            {shouldShowAssignedBadge(lead) && <p className="cd-secondary">Attribué à {getAssignedName(lead)}</p>}
          </div>
        </div>
        {!compact && <><div className="cd-type">
          <span className="cd-tag">{lead.lead_type || 'Non renseigné'}</span>
          {temperature && tempLabel[temperature] && <span className="cd-tag" data-temperature={temperature}>{tempLabel[temperature]}</span>}
          {lead.archived_at && <span className="cd-tag">Archivé</span>}
          {lead.agency_id === IMMOSPHERA_ID && <ConsentStatusBadge record={lead.latest_consent} />}
        </div>
        <div className="cd-stage">
          <span className="cd-mobile-label">Pipeline</span>
          <span className={lead.pipeline_stages?.name ? 'cd-stage-name' : 'cd-muted'}>{lead.pipeline_stages?.name || 'Sans étape'}</span>
        </div>
        <div className="cd-next">
          <span className="cd-mobile-label">Prochaine action</span>
          {action ? <>
            <span className="cd-action-title">{action.title}</span>
            <span className="cd-tag cd-due" data-tone={action.tone}><Clock size={12} aria-hidden="true" />{action.label}</span>
          </> : <span className="cd-muted">Aucune action pour toi</span>}
        </div>
        </>}
        {compact && <>
          {(lead.archived_at || lead.agency_id === IMMOSPHERA_ID) && <div className="cd-priority-extra">
            {lead.archived_at && <span className="cd-tag">Archivé</span>}
            {lead.agency_id === IMMOSPHERA_ID && <ConsentStatusBadge record={lead.latest_consent} />}
          </div>}
          <div className="cd-priority-next" data-tone={lead.archived_at ? 'neutral' : action?.tone}>
            <Clock size={15} aria-hidden="true" />
            <span className="cd-priority-action">{action?.title || 'Aucune action prévue'}</span>
            {action && <span className="cd-priority-due">{action.label}</span>}
          </div>
        </>}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button type="button" className="cd-more" aria-label={`Actions : ${name}`}>
              <MoreHorizontal size={19} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem onSelect={() => openContact(lead.id)}><ChevronRight size={15} className="mr-2" /> Ouvrir la fiche</DropdownMenuItem>
            {lead.email && <DropdownMenuItem asChild>
              <a href={`mailto:${lead.email}`} onClick={clicMailCrm(lead.email)}><Mail size={15} className="mr-2" /> Écrire un e-mail</a>
            </DropdownMenuItem>}
            {isMobile && phone && <DropdownMenuItem asChild><a href={`tel:${phone}`}><Phone size={15} className="mr-2" /> Appeler</a></DropdownMenuItem>}
            {scopeEffectif === 'mine' && <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => { setEditing(lead); setOpen(true); }}><Pencil size={15} className="mr-2" /> Modifier les infos</DropdownMenuItem>
              {lead.archived_at && <DropdownMenuItem onSelect={() => void handleUnarchive(lead.id)}><ArchiveRestore size={15} className="mr-2" /> Désarchiver</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => void handleDelete(lead.id)} className="text-red-500"><Trash2 size={15} className="mr-2" /> Mettre à la corbeille</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Température</DropdownMenuLabel>
              {TEMP_OPTIONS.map(({value, icon: Icon}) => (
                <DropdownMenuItem key={value} disabled={temperature === value} onSelect={() => void handleSetTemperature(lead.id, value)}>
                  <Icon size={15} className="mr-2" /> {tempLabel[value]}{temperature === value ? ' (actuel)' : ''}
                </DropdownMenuItem>
              ))}
            </>}
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
    );
  };

  const filterActiveCount = Number(filter !== 'all') + Number(typeFilter !== 'all') + Number(scopeEffectif === 'shared');
  return (
    <div className={`space-y-4 md:space-y-6 w-full px-2.5 sm:px-6 pt-1 sm:pt-2 pb-6 ${isMobile ? 'cd-mobile-priority' : ''}`}
      data-client-brand={isMobile ? mobileHomeBrand(rawActiveAgency?.name, (rawActiveAgency as { slug?: string } | null)?.slug) : undefined}>
      <header className="cd-header" aria-labelledby="gestion-clients">
        <div className="cd-top">
          <div className="min-w-0">
            <h1 id="gestion-clients">{isMobile ? "Clients" : "Gestion des clients"}</h1>
            {!isMobile && <p aria-live="polite">
              {filtered.length} client{filtered.length !== 1 ? 's' : ''}
              {search || filter !== 'all' || typeFilter !== 'all' || overdueOnly ? ' après filtrage' : ''}
            </p>}
          </div>
          <div className="cd-top-actions">
            {!isMobile && <div className="cd-view-switch" role="group" aria-label="Affichage des clients">
              <button type="button" aria-pressed={directoryView === 'list'} onClick={() => changeDirectoryView('list')}>
                <List size={16} aria-hidden="true" /> Liste
              </button>
              <button type="button" aria-pressed={directoryView === 'cards'} onClick={() => changeDirectoryView('cards')}>
                <LayoutGrid size={15} aria-hidden="true" /> Cartes
              </button>
            </div>}
            <button type="button" className="cd-create" onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus size={17} aria-hidden="true" /> Nouveau client
            </button>
          </div>
        </div>

        <div className={`cd-control-line ${isMobile ? 'cd-priority-searchline' : ''}`}>
          <label className="cd-search"><Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Rechercher un client" placeholder="Nom, e-mail ou téléphone…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
            {search && <button type="button" aria-label="Effacer la recherche" onClick={() => setSearch('')}><XCircle size={16} /></button>}
          </label>
          {isMobile ? <button type="button" className="cd-priority-filter" aria-expanded={mobileFiltersOpen} aria-controls="cd-priority-filters"
            onClick={() => setMobileFiltersOpen((open) => !open)}><SlidersHorizontal size={17} aria-hidden="true" /> Filtres{filterActiveCount > 0 && <span className="cd-priority-count">{filterActiveCount}</span>}</button>
            : <div className="cd-pills" role="group" aria-label="Périmètre des clients">
            {scopesDisponibles.map((value) => (
              <button type="button" key={value} aria-pressed={scopeEffectif === value}
                onClick={() => startTransition(() => setScope(value))}>{scopeLabels[value]}</button>
            ))}
          </div>}
        </div>

        {isMobile && <div className="cd-pills cd-priority-scope" role="group" aria-label="Périmètre des clients et priorité">
          {scopesDisponibles.filter((value) => value !== 'shared' || scopeEffectif === 'shared').map((value) => <button type="button" key={value} aria-pressed={scopeEffectif === value}
            onClick={() => startTransition(() => setScope(value))}>{value === 'all' ? 'Tous' : value === 'shared' ? 'Partagés' : 'Mes clients'}</button>)}
          <button type="button" data-tone="overdue" aria-pressed={overdueOnly} onClick={() => setOverdueOnly((value) => !value)}>
            <Clock size={14} aria-hidden="true" /> En retard <strong>{overdueCount}</strong>
          </button>
        </div>}
        <div id={isMobile ? 'cd-priority-filters' : undefined} hidden={isMobile && !mobileFiltersOpen} className="cd-control-line cd-filters">
          {isMobile && <>
            <div className="cd-pills" role="group" aria-label="Affichage des clients">
              <button type="button" aria-pressed={currentView === 'list'} onClick={() => setMobileDirectoryView('list')}>Par priorité</button>
              <button type="button" aria-pressed={currentView === 'cards'} onClick={() => setMobileDirectoryView('cards')}>Cartes</button>
            </div>
            <div className="cd-pills" role="group" aria-label="Clients partagés">
              <button type="button" aria-pressed={scopeEffectif === 'shared'} onClick={() => startTransition(() => setScope(scopeEffectif === 'shared' ? 'mine' : 'shared'))}>Partagés avec moi</button>
            </div>
          </>}
          <div className="cd-pills" role="group" aria-label="Température">
            {(['all', 'chaud', 'tiede', 'froid'] as const).map((value) => (
              <button type="button" key={value} aria-pressed={filter === value}
                onClick={() => startTransition(() => setFilter(value))}>{value === 'all' ? 'Toutes températures' : tempLabel[value]}</button>
            ))}
          </div>
          <div className="cd-pills" role="group" aria-label="Type de client">
            {(['all', 'Acquéreur', 'Vendeur'] as const).map((value) => (
              <button type="button" key={value} aria-pressed={typeFilter === value}
                onClick={() => startTransition(() => setTypeFilter(value))}>{typeLabels[value]}</button>
            ))}
          </div>
          {!isMobile && <div className="cd-pills cd-priority">
            <button type="button" data-tone="overdue" aria-pressed={overdueOnly} onClick={() => setOverdueOnly((value) => !value)}>
              <Clock size={14} aria-hidden="true" /> En retard <strong>{overdueCount}</strong>
            </button>
          </div>}
          {(filter !== 'all' || typeFilter !== 'all' || overdueOnly) && (
            <button type="button" className="cd-reset" onClick={() => { setFilter('all'); setTypeFilter('all'); setOverdueOnly(false); }}>
              Réinitialiser les filtres
            </button>
          )}
        </div>
      </header>

      {isMobile && <div className="cd-priority-meta">
        <span aria-live="polite">{filtered.length} client{filtered.length !== 1 ? 's' : ''}</span>
        <span>{currentView === 'list' ? <Flag size={14} aria-hidden="true" /> : <LayoutGrid size={14} aria-hidden="true" />}{currentView === 'list' ? 'Par priorité' : 'Cartes'}</span>
      </div>}
      {priorityGroups && CLIENT_PRIORITY_GROUPS.map(({ id, label }) => {
        const batch = priorityGroups[id].slice(0, Math.max(0, remainingPriorityRows));
        remainingPriorityRows -= batch.length;
        return batch.length > 0 && <section key={id} className="cd-priority-group" data-priority={id} aria-label={label}>
          <div className="cd-priority-group-title">
            {id === 'other' ? <Users size={16} aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />}
            <h2>{label}</h2><span className="cd-priority-count">{priorityGroups[id].length}</span>
          </div>
          <ul>{batch.map((lead) => renderDirectoryRow(lead, true))}</ul>
        </section>;
      })}

      {!isMobile && currentView === 'list' && leadsToRender.length > 0 && (
        <section className="cd-directory" aria-label="Liste des clients">
          <div className="cd-row cd-column-head" aria-hidden="true">
            <span>Client</span><span>Type</span><span>Étape du pipeline</span><span>Prochaine action</span><span />
          </div>
          <ul className="cd-rows">
            {leadsToRender.map((lead) => renderDirectoryRow(lead, false))}
          </ul>
        </section>
      )}

      {/* ── Grille de cartes ── */}
      {currentView === 'cards' && <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5" aria-label="Cartes des clients">
        {leadsToRender.map((l: any) => {
          const reminderStatus = getReminderStatus(l.reminders ?? []);
          const statusCfg = reminderStatus ? STATUS_CONFIG[reminderStatus] : null;

          if (isMobile) {
            return (
              <div
                key={l.id}
                data-lead-id={l.id}
                onClick={() => openContact(l.id)}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-2xl border border-teal-500/20 bg-[#081e22]/95 shadow-md cursor-pointer p-3.5 pl-4 transition-all duration-150 active:scale-[0.99] [content-visibility:auto] [contain-intrinsic-size:0_140px]",
                  l.archived_at && "opacity-40 grayscale border-dashed"
                )}
              >
                {/* Liseré vertical doré */}
                <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#FAD592] via-[#F9C977] to-[#D9A34E]" />

                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {statusCfg && (
                      <span
                        title={statusCfg.label}
                        className={cn("shrink-0 h-2.5 w-2.5 rounded-full ring-2", statusCfg.color, statusCfg.ring)}
                      />
                    )}
                    <h3 className="font-extrabold text-base text-white truncate">{l.full_name}</h3>
                  </div>

                  {/* Température cliquable */}
                  <div className="flex items-center gap-0.5 shrink-0 bg-white/5 rounded-full p-0.5 border border-white/10" onClick={(e) => e.stopPropagation()}>
                    {TEMP_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const isActive = l.temperature === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          title={tempLabel[opt.value]}
                          onClick={() => void handleSetTemperature(l.id, opt.value)}
                          className={cn(
                            "w-5 h-5 rounded-full flex items-center justify-center border transition-colors",
                            isActive ? opt.activeClass : "text-gray-500 border-transparent hover:text-gray-300",
                          )}
                        >
                          <Icon className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Badges lead type / ville / consentement */}
                <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-400 mt-1">
                  {l.lead_type && (
                    <span className="px-2 py-0.5 rounded-md bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 text-[#F9C977] text-[10px] font-bold">
                      {l.lead_type}
                    </span>
                  )}
                  {l.agency_id === IMMOSPHERA_ID && <ConsentStatusBadge record={l.latest_consent} />}
                </div>

                {/* Actions 1-tap: Appel + Email + Fiche */}
                <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-white/5">
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {l.phone && (
                      <a
                        href={`tel:${String(l.phone).replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 text-xs font-semibold active:scale-90 transition-all"
                        title="Appeler"
                      >
                        <Phone className="w-3.5 h-3.5 text-teal-400" />
                        <span>Appeler</span>
                      </a>
                    )}
                    {l.email && (
                      <button
                        type="button"
                        onClick={clicMailCrm(l.email)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 text-[#F9C977] text-xs font-semibold active:scale-90 transition-all"
                        title="Écrire un e-mail"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 text-xs text-[#F7BC5F] font-bold">
                    <span>Fiche</span>
                    <ChevronRight className="w-4 h-4 text-[#F7BC5F]" />
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={l.id}
              data-lead-id={l.id}
              onClick={() => openContact(l.id)}
              className={cn(
                // Ticket #4 (nouvelle base) : fond de carte plus marqué, moins
                // transparent (bg-card/96 laissait trop transparaître le fond).
                "group relative flex h-full min-h-[175px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card cursor-pointer [content-visibility:auto] [contain-intrinsic-size:0_175px]",
                "hover:border-[hsl(43_55%_40%/0.42)] hover:shadow-[0_16px_40px_hsl(43_70%_28%/0.13)] hover:-translate-y-0.5 transition-all duration-200",
                l.archived_at && "opacity-35 grayscale border-dashed",
              )}
            >
              {/* Barre or gauche */}
              <div className="absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-[#FAD592] via-[#F9C977] to-[#D9A34E] opacity-90 shadow-[0_0_14px_rgba(251,191,36,0.30)] transition-opacity group-hover:opacity-100 pointer-events-none" />

              <div className="flex-1 pl-5 pr-4 pt-4 pb-3.5">
                {/* ── Ligne 1 : nom + actions ── */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {statusCfg && (
                      <span
                        title={statusCfg.label}
                        className={cn(
                          "mt-1.5 shrink-0 inline-flex h-2.5 w-2.5 rounded-full ring-2",
                          statusCfg.color,
                          statusCfg.ring,
                        )}
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold leading-tight truncate">{l.full_name}</h3>
                      {l.archived_at && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border">
                          Archivé
                        </span>
                      )}
                    </div>
                  </div>

                  {scopeEffectif === "mine" ? (
                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setEditing(l);
                          setOpen(true);
                        }}
                        className="p-1.5 rounded-full bg-[hsl(43_28%_14%)] border border-[hsl(43_55%_40%)] text-[hsl(43_65%_55%)] hover:bg-[hsl(43_28%_18%)] hover:border-[hsl(43_60%_48%)] transition-all duration-150"
                        title="Modifier les infos"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openContact(l.id)}
                        title="Créer un rendez-vous ou une tâche"
                        className="p-1.5 rounded-full bg-[hsl(43_28%_14%)] border border-[hsl(43_55%_40%)] text-[hsl(43_65%_55%)] hover:bg-[hsl(43_28%_18%)] hover:border-[hsl(43_60%_48%)] transition-all duration-150"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                      </button>
                      {l.archived_at && (
                        <button
                          onClick={() => handleUnarchive(l.id)}
                          className="p-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/50 transition-all duration-150"
                          title="Désarchiver le contact"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(l.id)}
                        className="p-1.5 rounded-full bg-destructive/10 border border-destructive/30 text-destructive hover:bg-destructive/20 hover:border-destructive/50 transition-all duration-150"
                        title="Supprimer le contact"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      <Share2 className="w-3 h-3" /> Partagé
                    </span>
                  )}
                </div>

                {/* ── Ligne 2 : badges ── */}
                <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                  <div
                    className="flex items-center gap-1 rounded-full bg-white/5 border border-white/10 p-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {TEMP_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const isActive = l.temperature === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          title={tempLabel[opt.value]}
                          onClick={() => void handleSetTemperature(l.id, opt.value)}
                          className={cn(
                            "w-6 h-6 rounded-full flex items-center justify-center border transition-colors",
                            isActive ? opt.activeClass : "text-gray-500 border-transparent hover:text-gray-300 hover:bg-white/5",
                          )}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                  {l.agency_id === IMMOSPHERA_ID && <ConsentStatusBadge record={l.latest_consent} />}
                  {l.lead_type && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-[hsl(43_28%_14%)] border-[hsl(43_55%_40%)] text-[hsl(43_65%_55%)]">
                      {l.lead_type}
                    </span>
                  )}
                  {shouldShowAssignedBadge(l) && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-violet-500/15 text-violet-200 border-violet-500/30">
                      Attribué à {getAssignedName(l)}
                    </span>
                  )}
                </div>

                {/* ── Contact ── */}
                <div className="space-y-1.5 text-[13px] mb-3">
                  {/* Demande (3 septembre) : e-mail et téléphone cliquables et
                      surlignés. stopPropagation : le clic ne doit pas aussi
                      ouvrir la fiche. */}
                  {l.email && (
                    <p className="flex items-center gap-2.5 text-muted-foreground">
                      <Mail className="w-4 h-4 shrink-0 text-primary/60" />
                      <a
                        href={`mailto:${l.email}`}
                        title="Écrire depuis la boîte Mail du CRM"
                        onClick={clicMailCrm(l.email)}
                        className="truncate text-primary underline underline-offset-2 decoration-primary/50 hover:decoration-primary"
                      >
                        {l.email}
                      </a>
                    </p>
                  )}
                  {l.phone && (
                    <p className="flex items-center gap-2.5 text-muted-foreground">
                      <Phone className="w-4 h-4 shrink-0 text-primary/60" />
                      <a
                        href={`tel:${String(l.phone).replace(/[^+\d]/g, '')}`}
                        title="Appeler"
                        onClick={(e) => e.stopPropagation()}
                        className="text-primary underline underline-offset-2 decoration-primary/50 hover:decoration-primary"
                      >
                        {l.phone}
                      </a>
                    </p>
                  )}
                  {/* Demandé le 2 septembre pour Novavisio : « cette
                      information-là doit être à la vue sur la fiche client
                      quand on est sur le panneau gestion des clients ».
                      Affiché dès qu'un professionnel est renseigné, quelle
                      que soit l'agence — un professionnel sans identité
                      visible n'aide personne. */}
                  {(l.company?.name || l.company?.address) && (
                    <p className="flex items-start gap-2.5 text-muted-foreground">
                      <Building2 className="w-4 h-4 shrink-0 text-primary/60 mt-0.5" />
                      <span className="min-w-0">
                        {l.company?.name && <span className="font-semibold text-foreground">{l.company.name}</span>}
                        {l.company?.name && l.company?.address && <span> — </span>}
                        {l.company?.address}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* ── Footer : créateur + flèche ── */}
              <div className="mt-auto shrink-0 px-5 py-3 bg-background/85 border-t border-border/40 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {getCreatorLabel(l)} <span className="font-semibold text-foreground">{getCreatorName(l)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">Le {formatCreatedDate(l.created_at)}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
              </div>
            </div>
          );
        })}
      </div>}

      {/* Sentinelle / Chargement progressif pour fluidité INP */}
      {visibleCount < displayedLeads.length && (
        <div ref={sentinelRef} className="py-6 flex flex-col items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => startTransition(() => setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, displayedLeads.length)))}
            className="px-5 py-2.5 rounded-xl bg-card border border-border hover:bg-accent text-xs font-bold text-foreground transition-all cursor-pointer shadow-sm active:scale-95"
          >
            Afficher plus de clients ({displayedLeads.length - visibleCount} restants)
          </button>
        </div>
      )}

      {isLoading ? <p role="status" className="py-9 text-center text-muted-foreground">Chargement des clients…</p>
        : isError ? <p role="alert" className="py-9 text-center text-muted-foreground">Impossible de charger les clients. Réessaie en actualisant la page.</p>
        : filtered.length === 0 && (
        <div className="text-center py-20 text-muted-foreground">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-lg font-medium">Aucun client trouvé</p>
          <p className="text-sm mt-1 opacity-70">Essayez de modifier votre recherche ou vos filtres</p>
        </div>
      )}

      <LeadDialog open={open} onOpenChange={setOpen} lead={editing} />
    </div>
  );
};

export default Clients;
