import { matchesAgency } from "@/hooks/useContacts";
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
  MoreHorizontal,
  MessageSquare,
  Target,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { LeadDialog } from "@/components/leads/LeadDialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import ConsentStatusBadge from "@/components/consent/ConsentStatusBadge";
import { latestConsent } from "@/lib/consent";
import { useIsMobile } from "@/hooks/use-mobile";

const IMMOSPHERA_ID = "15157da9-71ea-4760-ae1c-3bc99d9caa20";

const tempLabel = { chaud: "Chaud", tiede: "Tiède", froid: "Froid" } as const;

// Icône + couleur pour le sélecteur cliquable Chaud/Tiède/Froid — l'icône
// reste la même en permanence, seule sa couleur change selon la
// température actuellement sélectionnée du lead.
const TEMP_OPTIONS: { value: "chaud" | "tiede" | "froid"; icon: typeof Flame; activeClass: string }[] = [
  { value: "chaud", icon: Flame, activeClass: "text-red-400 bg-red-500/20 border-red-500/50" },
  { value: "tiede", icon: Sun, activeClass: "text-[#5eead4] bg-[#2dd4bf]/20 border-[#2dd4bf]/50" },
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
    color: "bg-[#2dd4bf]",
    ring: "ring-[#2dd4bf]/40",
    label: "Tâche en cours (< 7j)",
    Icon: Clock,
    chip: "bg-[#2dd4bf]/15 text-[#5eead4] border-[#2dd4bf]/30",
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
  const [filter, setFilter] = useState<"all" | "chaud" | "tiede" | "froid">("all");
  // Demandé le 7 octobre : « un filtre acquéreurs et vendeurs pour
  // facilement retrouver les dossiers » — sur le type de fiche
  // (lead_type), à côté du filtre de température déjà existant.
  const [typeFilter, setTypeFilter] = useState<"all" | "Acquéreur" | "Vendeur">("all");
  const [scope, setScope] = useState<"mine" | "shared" | "all">("mine");
  // Segments et tri du prototype validé, calculés sur les rappels déjà chargés.
  const [segment, setSegment] = useState<"tous" | "chauds" | "relancer" | "sans">("tous");
  const [tri, setTri] = useState<"action" | "contact" | "nom">("action");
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

  const { data: leads = [] } = useQuery({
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
              .select("id, lead_id, due_at, is_done, user_id, assigned_to")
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

  const prochaineEcheance = (l: any) => {
    const actives = (l.reminders ?? []).filter((r: any) => !r.is_done && r.due_at)
      .sort((a: any, b: any) => +new Date(a.due_at) - +new Date(b.due_at));
    return actives[0] ? new Date(actives[0].due_at) : null;
  };
  const segmentCounts = useMemo(() => ({
    tous: leads.length,
    chauds: leads.filter((l: any) => l.temperature === "chaud").length,
    relancer: leads.filter((l: any) => { const d = prochaineEcheance(l); return d && d <= new Date(Date.now() + 7 * 86400000); }).length,
    sans: leads.filter((l: any) => !prochaineEcheance(l)).length,
  }), [leads]);
  const filtered = useMemo(() => {
    return leads.filter((l: any) => {
      if (segment === "chauds" && l.temperature !== "chaud") return false;
      if (segment === "relancer") { const d = prochaineEcheance(l); if (!d || d > new Date(Date.now() + 7 * 86400000)) return false; }
      if (segment === "sans" && prochaineEcheance(l)) return false;
      if (filter !== "all" && l.temperature !== filter) return false;
      if (typeFilter !== "all" && l.lead_type !== typeFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        return (
          l.full_name?.toLowerCase().includes(s) ||
          l.email?.toLowerCase().includes(s) ||
          l.phone?.toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [leads, filter, typeFilter, search, segment]);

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
          if (tri === "nom") return (a.lead.full_name ?? "").localeCompare(b.lead.full_name ?? "", "fr", { sensitivity: "base" });
          if (tri === "contact") return +new Date(b.lead.updated_at || b.lead.created_at || 0) - +new Date(a.lead.updated_at || a.lead.created_at || 0);
          const da = prochaineEcheance(a.lead), db = prochaineEcheance(b.lead);
          if (da && db) return +da - +db;
          if (da) return -1;
          if (db) return 1;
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
  }, [filtered, tri]);

  // Performance CWV (INP) : rendu progressif par lots de 36 cartes pour éviter
  // de saturer le thread principal lors du rendu simultané de centaines de clients.
  const BATCH_SIZE = 36;
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [scopeEffectif, filter, typeFilter, search, segment, tri]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= displayedLeads.length) return;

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

  const leadsToRender = useMemo(() => {
    return displayedLeads.slice(0, visibleCount);
  }, [displayedLeads, visibleCount]);

  const handleDelete = async (id: string) => {
    if (scopeEffectif === "shared") return;
    if (!confirm("Supprimer définitivement ce contact ?")) return;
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

  return (
    <div className="nv-flat space-y-4 md:space-y-6 w-full px-2.5 sm:px-6 pt-1 sm:pt-2 pb-6">
      {/* ── En-tête mobile compact ── */}
      <div className="md:hidden space-y-2.5">
        {/* Scopes tabs compacts */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#0a1e20]/95 border border-[#144447] backdrop-blur-md">
          {scopesDisponibles.map((s) => (
            <button
              key={s}
              onClick={() => startTransition(() => setScope(s))}
              className={cn(
                "flex-1 py-1.5 px-2 rounded-xl text-xs font-bold text-center transition-all cursor-pointer",
                scopeEffectif === s
                  ? "bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] shadow-sm font-extrabold"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              {s === "mine" ? "Mes clients" : s === "shared" ? "Partagés" : "Tous"}
            </button>
          ))}
        </div>

        {/* Barre de recherche mobile + Nouveau lead */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher nom, e-mail, téléphone..."
              className="w-full bg-[#0a1e20]/95 border border-[#144447] focus:border-[#F7BC5F] rounded-2xl pl-10 pr-9 py-2.5 text-xs text-white placeholder-slate-400 outline-none shadow-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              >
                <XCircle className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => { setEditing(null); setOpen(true); }}
            className="h-9 px-3 rounded-2xl bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] text-xs font-black flex items-center gap-1.5 shrink-0 shadow-md active:scale-95"
            title="Nouveau client / lead"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Lead</span>
          </button>
        </div>

        {/* Filtres rapides en carrousel horizontal */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-2 px-2 custom-scrollbar snap-x">
          {(["all", "chaud", "tiede", "froid"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shrink-0 border transition-all",
                filter === f
                  ? "bg-[#F7BC5F]/20 text-[#FAD592] border-[#F7BC5F]/50 shadow-xs"
                  : "bg-white/5 border-white/10 text-slate-400"
              )}
            >
              {f === "all" ? `Tous (${filtered.length})` : f === "chaud" ? "🔥 Chaud" : f === "tiede" ? "☀️ Tiède" : "❄️ Froid"}
            </button>
          ))}
          {(["all", "Acquéreur", "Vendeur"] as const).filter(t => t !== "all").map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(typeFilter === t ? "all" : t)}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shrink-0 border transition-all",
                typeFilter === t
                  ? "bg-[#F7BC5F]/20 text-[#FAD592] border-[#F7BC5F]/50 shadow-xs"
                  : "bg-white/5 border-white/10 text-slate-400"
              )}
            >
              {t === "Acquéreur" ? "Acquéreurs" : "Vendeurs"}
            </button>
          ))}
        </div>
      </div>

      {/* ── En-tête Bureau ── */}
      <div className="hidden md:block rounded-2xl border border-border bg-card/95 px-4 py-4 shadow-card backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground drop-shadow-sm">
              Clients
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              {filtered.length} client{filtered.length !== 1 ? "s" : ""} actif{filtered.length !== 1 ? "s" : ""}. Cliquez une carte pour ouvrir la fiche client complète —
              {filter !== "all" || typeFilter !== "all" || search
                ? " filtrés"
                : scopeEffectif === "all"
                  ? " dans l'agence"
                  : scopeEffectif === "shared"
                    ? " partagés"
                    : " mes clients"}
            </p>
          </div>

          {/* Petite barre de recherche (la barre globale du haut n'existe plus) */}
          <div className="relative w-full max-w-md shrink-0 basis-[26rem]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un client (nom, e-mail, téléphone)…"
              aria-label="Rechercher un client"
              className="w-full bg-[#0a1e20]/90 border border-white/15 focus:border-[#F7BC5F] rounded-xl pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-400 outline-none transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                title="Effacer"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              >
                <XCircle className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 min-w-0 flex justify-end">
            <button
              type="button"
              onClick={() => { setEditing(null); setOpen(true); }}
              className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] font-extrabold text-sm flex items-center gap-2 justify-center shadow-md hover:brightness-110 active:scale-95 transition whitespace-nowrap"
              title="Nouveau client / lead"
              aria-label="Nouveau client / lead"
            >
              <Plus className="w-5 h-5 stroke-[3]" /> Nouveau client
            </button>
          </div>
        </div>

        {/* ── Scope : Mes clients / Partagés / Tous ── */}
        <div className="flex gap-2 flex-wrap mt-4">
          {scopesDisponibles.map((s) => (
            <button
              key={s}
              onClick={() => startTransition(() => setScope(s))}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold border transition-all duration-150 cursor-pointer",
                // Signalé : "gradient-gold"/"shadow-gold" n'existent nulle
                // part dans la config Tailwind du projet — aucun style
                // généré, donc le bouton actif se retrouvait sans fond ni
                // bordure (quasi invisible sur le fond sombre). Remplacé par
                // le même dégradé doré déjà utilisé ailleurs dans ce fichier.
                scopeEffectif === s
                  ? "bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] border-transparent shadow-lg shadow-[#F7BC5F]/30"
                  : "bg-background/70 border-border hover:bg-accent",
              )}
            >
              {s === "mine" ? (
                <>
                  <Users className="w-4 h-4" /> Mes clients
                </>
              ) : s === "shared" ? (
                <>
                  <Share2 className="w-4 h-4" /> Partagés avec moi
                </>
              ) : (
                <>
                  <Building2 className="w-4 h-4" /> Tous (agence)
                </>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Filtres Bureau ── */}
      <div className="hidden md:flex bg-card/95 border border-border rounded-2xl p-4 backdrop-blur-sm items-center gap-3 flex-wrap shadow-card">
        <div className="flex gap-1 p-1 rounded-full bg-background/70 border border-border" role="tablist" aria-label="Segments clients">
          {([["tous","Tous"],["chauds","Chauds"],["relancer","À relancer"],["sans","Sans prochaine action"]] as const).map(([v,label]) => (
            <button key={v} type="button" onClick={() => startTransition(() => setSegment(v))}
              className={cn("px-3.5 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition-colors cursor-pointer", segment === v ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label} <span className="text-[#F7BC5F] tabular-nums">{segmentCounts[v]}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground ml-auto">Trier par
          <select value={tri} onChange={(e) => setTri(e.target.value as typeof tri)} className="bg-background/70 border border-border rounded-xl px-3 py-2 text-[13px] font-semibold text-foreground outline-none cursor-pointer">
            <option value="action">Prochaine action</option>
            <option value="contact">Dernier contact</option>
            <option value="nom">Nom (A → Z)</option>
          </select>
        </label>
        <div className="flex gap-2 flex-wrap">
          {(["all", "chaud", "tiede", "froid"] as const).map((f) => (
            <button
              key={f}
              onClick={() => startTransition(() => setFilter(f))}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm font-semibold border transition-all duration-150 cursor-pointer",
                // "gradient-gold"/"shadow-gold" n'existent pas dans la config
                // Tailwind du projet, aucun style généré — bouton actif sans
                // fond ni bordure. Signalé le 7 octobre (« celui sélectionné
                // n'est pas avec un fond jaune »).
                filter === f
                  ? "bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] border-transparent shadow-lg shadow-[#F7BC5F]/30"
                  : "border-border hover:bg-accent",
              )}
            >
              {f === "all" ? "Tous" : tempLabel[f]}
            </button>
          ))}
        </div>
        {/* Filtre Acquéreurs/Vendeurs (7 octobre) — même famille de pastilles
            que la température, séparée pour rester lisible comme un second
            critère plutôt qu'une suite de la même liste. */}
        <div className="flex gap-2 flex-wrap sm:border-l sm:border-border sm:pl-3">
          {(["all", "Acquéreur", "Vendeur"] as const).map((t) => (
            <button
              key={t}
              onClick={() => startTransition(() => setTypeFilter(t))}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm font-semibold border transition-all duration-150 cursor-pointer",
                typeFilter === t
                  ? "bg-gradient-to-r from-[#FAD592] via-[#F9C977] to-[#D9A34E] text-[#1a1230] border-transparent shadow-lg shadow-[#F7BC5F]/30"
                  : "border-border hover:bg-accent",
              )}
            >
              {t === "all" ? "Tous types" : t === "Acquéreur" ? "Acquéreurs" : "Vendeurs"}
            </button>
          ))}
        </div>
      </div>

      {/* ── Grille de cartes ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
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
                  "group relative flex flex-col overflow-hidden rounded-2xl border border-[#144447] bg-[#0a1e20]/95 shadow-md cursor-pointer p-3.5 pl-4 transition-all duration-150 active:scale-[0.99] [content-visibility:auto] [contain-intrinsic-size:0_140px]",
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
                  {l.pipeline_stages?.name && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-white/5 border-white/15 text-foreground/80">{l.pipeline_stages.name}</span>
                  )}
                  {l.lead_type && (
                    <span className="px-2 py-0.5 rounded-md bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 text-[#FAD592] text-[10px] font-bold">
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 text-[#FAD592] text-xs font-semibold active:scale-90 transition-all"
                        title="Écrire un e-mail"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 text-xs text-[#FAD592] font-bold">
                    <span>Fiche</span>
                    <ChevronRight className="w-4 h-4 text-[#FAD592]" />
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
                    <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-full bg-gradient-to-br from-[#FAD592] to-[#D9A34E] text-[#1a1230] font-extrabold text-sm flex items-center justify-center">
                      {(l.full_name || "?").split(/\s+/).filter(Boolean).slice(0,2).map((w: string) => w[0]?.toUpperCase()).join("")}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold leading-tight truncate">{l.full_name}</h3>
                      {l.company?.name && <p className="text-xs text-muted-foreground truncate mt-0.5">{l.company.name}</p>}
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
                  {l.pipeline_stages?.name && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-white/5 border-white/15 text-foreground/80">{l.pipeline_stages.name}</span>
                  )}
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

              <div className="px-5 pb-3 text-[13px]">
                {prochaineEcheance(l) ? (
                  <p className="flex items-center gap-2.5 text-muted-foreground"><Target className="w-4 h-4 shrink-0 text-[#F7BC5F]" />
                    <span>Prochaine action : <strong className="text-foreground">{prochaineEcheance(l)!.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</strong>{statusCfg ? ` — ${statusCfg.label.toLowerCase()}` : ""}</span></p>
                ) : (
                  <p className="flex items-center gap-2.5 text-amber-300"><AlertCircle className="w-4 h-4 shrink-0" /> Aucune prochaine action — ce dossier peut refroidir.</p>
                )}
              </div>
              {/* ── Footer : créateur + actions prototype ── */}
              <div className="mt-auto shrink-0 px-5 py-3 bg-background/85 border-t border-border/40 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {getCreatorLabel(l)} <span className="font-semibold text-foreground">{getCreatorName(l)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">Le {formatCreatedDate(l.created_at)}</p>
                </div>
                <span className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button type="button" onClick={() => openContact(l.id)} className="text-[13px] font-bold text-[#F7BC5F] hover:underline cursor-pointer">Ouvrir la fiche ›</button>
                  {l.email && <a href={`mailto:${l.email}`} onClick={clicMailCrm(l.email)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border text-xs font-semibold hover:bg-accent"><MessageSquare className="w-3.5 h-3.5" /> Écrire</a>}
                  <button type="button" onClick={() => openContact(l.id)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border text-xs font-semibold hover:bg-accent cursor-pointer"><Calendar className="w-3.5 h-3.5" /> {prochaineEcheance(l) ? "Rendez-vous" : "Définir une action"}</button>
                </span>
              </div>
            </div>
          );
        })}
      </div>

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

      {filtered.length === 0 && (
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
