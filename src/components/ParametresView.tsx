import { CONSEILS_FINANCES_AGENCY_ID, DEFAULT_TASK_TITLES, DEFAULT_APPOINTMENT_TITLES, defaultTaskTitlesFor, taskTitlesKey, lireTitresAgence } from '@/lib/taskTitlePresets';
import { basculerDiagnosticEcran } from '@/lib/diagnosticEcran';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import {
  Settings, HardDrive, UserCog, Users, Megaphone, Bell, Mail, Sparkles, Download,
  KeyRound, ListChecks, LayoutGrid, ContactRound, Palette, ChevronDown, ChevronUp,
  GripVertical, Save, Plus, Trash2, ArrowUp, ArrowDown, RotateCcw, Camera,
  Image as ImageIcon, Code2, Volume2, Smartphone, CalendarClock, LogOut, CheckCircle2,
  Loader2, Building2, RefreshCw, X, Eye, EyeOff, Copy, ExternalLink, Link, Check,
  Sliders, Upload, Layers, Send, Power, PowerOff, Clock, Ban, UserPlus, MailCheck, Zap, Search,
  Menu as MenuIcon, Mic, Smile, Shapes, MessageSquare, Calendar
} from 'lucide-react';
import { creerAccumulateurDictee } from '@/lib/dictee';
import { AGENCIES, Agency } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { getAgencyLogo, sortByAgencyOrder, agencesDisponibles } from '@/lib/agency-logos';
import AgencyLogoSwitcher from './AgencyLogoSwitcher';
import { agencesCibleAnnonce, agenceUniqueAnnonce } from '@/lib/agencesAnnonce';
import { AgencesAnnonce, NiveauxAnnonce, type NiveauAnnonce } from '@/components/annonces/ChoixAnnonce';
import { reafficherTuile, lireMasquees, definirAgenceMasquees } from '@/lib/tuilesMasquees';
import { useFormeIconesAccueil, type FormeIcones } from '@/lib/formeIconesAccueil';
import { ecrireHorodatageLocal } from '@/lib/dispositionAccueil';
import { matchesAgency } from '@/hooks/useContacts';
import { toast } from 'sonner';
import { requestWorkspaceAccessToken, getCachedAccessToken, reconnectGoogleWorkspace } from '@/lib/workspace';
import { updateCssAccentVars, updateCssCalendarAccentVars } from '@/utils/theme';
import { supabase } from '@/lib/supabase';
import { useIsMobile } from '@/hooks/use-mobile';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { NAV_ITEMS } from './Sidebar';
import { familleMenu, ordonnerParFamille, titreFamille } from '@/lib/famillesMenu';

interface ParametresViewProps {
  openProfileRequested?: boolean;
  onProfileRequested?: () => void;
  // Test (2 novembre) : actions de la barre du haut, supprimée sur la branche
  // test, regroupées ici. Absent en production.
  actionsRapides?: {
    isDarkMode: boolean;
    onToggleTheme: () => void;
    onOpenTutorial: () => void;
    onOpenCameraReservation: () => void;
    onOpenClientDictation: () => void;
    onOpenSqlImport: () => void;
  };
  selectedAgency: Agency;
  onSelectAgency: (agency: Agency) => void;
  onClose?: () => void;
  onNavigate?: (nav: string) => void;
}

// Ticket "Paramètres/Nova/Utilisateurs/Annonces" (10/16) : 'users' retiré —
// la gestion des utilisateurs est désormais centralisée dans Équipe (onglet
// "Gestion des utilisateurs", EquipeView.tsx), suite logique du ticket #153
// qui avait déjà retiré les boutons de création d'ici.
type SectionId = 'quick-actions' | 'drive' | 'profile' | 'announcements' | 'notifications' | 'mail' | 'export' | 'event-titles' | 'sidebar-order' | 'contact-types' | 'appearance' | 'skin' | 'home-tiles' | 'automations' | 'pipeline-automations' | 'corbeille-clients' | 'journal-clients';
type SectionConfig = { id: SectionId; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean };

type UserRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  role: string;
  agency_ids: string[];
  is_active?: boolean;
  is_validated?: boolean;
};

// Ticket #8 (nouvelle base) : ordre aligné sur celui de la barre latérale
// (Accueil → Rappels → Mail → ... ) pour les sections qui s'y rattachent,
// suivi des réglages d'interface puis des sections réservées aux admins.
const DEFAULT_SECTIONS: SectionConfig[] = [
  { id: 'profile', label: 'Mon profil', icon: UserCog },
  { id: 'home-tiles', label: 'Raccourcis masqués (Accueil)', icon: EyeOff },
  // 3 septembre : deux fiches perdues chez Natacha. Corbeille et journal des
  // fiches clients (migration 20260903120000_leads_corbeille_et_journal.sql).
  { id: 'corbeille-clients', label: 'Corbeille des clients', icon: Trash2 },
  { id: 'journal-clients', label: 'Journal des contacts', icon: ListChecks },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'automations', label: 'Automatisations', icon: Zap },
  // Ticket "Paramètres/Nova/Utilisateurs/Annonces" (14/16) : distinct de
  // "Automatisations" ci-dessus (rappels personnels) — configuration, PAR
  // SOCIÉTÉ, des e-mails proposés automatiquement quand un client change
  // d'étape de pipeline.
  { id: 'pipeline-automations', label: 'Automatisations pipeline', icon: Zap, adminOnly: true },
  { id: 'mail', label: 'Mail', icon: Mail },
  { id: 'appearance', label: 'Apparence', icon: Palette },
  { id: 'skin', label: 'Skin', icon: Shapes },
  { id: 'sidebar-order', label: 'Ordre des onglets', icon: LayoutGrid },
  { id: 'contact-types', label: 'Types de contact', icon: ContactRound },
  { id: 'event-titles', label: 'Titres des tâches et rendez-vous', icon: ListChecks },
  { id: 'export', label: 'Exporter mes données', icon: Download },
  { id: 'drive', label: 'Stockage Google Drive par agence', icon: HardDrive, adminOnly: true },
  { id: 'announcements', label: 'Annonces', icon: Megaphone, adminOnly: true },
];

const DEFAULT_CONTACT_TYPES = ['Particulier','Professionnel','Téléphone','Email','Rendez-vous','Salon / Événement','Recommandation','Site web','Autre'];
const DEFAULT_TABS: Array<[string, string]> = [
  ['Accueil', 'accueil'],
  ['Tableau de bord', 'tableau-de-bord'],
  ['Clients', 'clients'],
  ['Pipeline', 'pipeline'],
  ['Projets internes', 'projets-internes'],
  ['Agenda', 'agenda'],
  ['Rappels', 'rappels'],
  ['Chat', 'chat'],
  ['Mail', 'mail'],
  ['Équipe', 'equipe'],
  ['Documents', 'documents'],
  ['Notes', 'notes'],
  ['Support', 'support'],
  ['Paramètres', 'parametres'],
  ['Nova', 'assistant-ia'],
  ['Réserver caméra', 'reserver-camera'],
  // Onglet manquant (signalé) : présent dans la barre latérale (Sidebar.tsx)
  // mais absent de cette liste, donc invisible dans "Ordre des onglets".
  ['Immosphera360', 'immosphera360'],
  ['Carte', 'carte-novavisio'],
];

// Ticket #8 (nouvelle base, correctif) : le premier essai figeait un ordre
// codé en dur, mais l'ordre des sections Paramètres était déjà mis en cache
// par utilisateur (clé localStorage) — donc invisible pour qui avait déjà
// ouvert Paramètres avant. On calcule maintenant l'ordre par défaut à partir
// de l'ordre RÉEL et actuel de la barre latérale (novasphere_sidebar_order,
// que l'utilisateur ait pu la personnaliser ou non) pour les sections qui
// correspondent à une page de la barre latérale, et on change la clé de
// stockage (v3 → v4) pour que ce nouvel ordre par défaut s'applique même
// chez ceux qui avaient déjà un ordre enregistré.
const SECTION_TO_SIDEBAR_ID: Partial<Record<SectionId, string>> = {
  'home-tiles': 'accueil',
  'notifications': 'rappels',
  'mail': 'mail',
};

function computeDefaultSectionOrder(sections: SectionConfig[]): SectionId[] {
  let sidebarIds: string[] = DEFAULT_TABS.map(t => t[1]);
  try {
    const saved = localStorage.getItem('novasphere_sidebar_order');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length) sidebarIds = parsed;
    }
  } catch {
    // ignore, on garde l'ordre par défaut de la barre latérale
  }

  const mapped = sections.filter(s => SECTION_TO_SIDEBAR_ID[s.id]);
  const unmapped = sections.filter(s => !SECTION_TO_SIDEBAR_ID[s.id]);

  mapped.sort((a, b) => {
    const aIndex = sidebarIds.indexOf(SECTION_TO_SIDEBAR_ID[a.id]!);
    const bIndex = sidebarIds.indexOf(SECTION_TO_SIDEBAR_ID[b.id]!);
    return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
  });

  return [...mapped, ...unmapped].map(s => s.id);
}

export const INTERFACE_COLORS = [
  { id: 'gold', name: 'Or Élégance', hex: '#F7BC5F' },
  { id: 'sapphire', name: 'Bleu Saphir', hex: '#3B82F6' },
  { id: 'emerald', name: 'Vert Émeraude', hex: '#10B981' },
  { id: 'amethyst', name: 'Violet Améthyste', hex: '#8B5CF6' },
  { id: 'ruby', name: 'Rouge Rubis', hex: '#EF4444' },
  { id: 'cyan', name: 'Cyan Lagon', hex: '#06B6D4' },
  { id: 'rose', name: 'Rose Fuchsia', hex: '#EC4899' },
  { id: 'coral', name: 'Orange Corail', hex: '#F97316' },
  { id: 'amber', name: 'Ambre Chaud', hex: '#F59E0B' },
  { id: 'lime', name: 'Citron Lime', hex: '#84CC16' },
  { id: 'teal', name: 'Turquoise Pacifique', hex: '#14B8A6' },
  { id: 'slate', name: 'Gris Platine', hex: '#94A3B8' },
];

export const PRESET_BACKGROUNDS = [
  { id: 'none', name: 'Aucune image (Fond sombre)', url: '' },
  { id: 'space', name: 'Aurore Cosmique', url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?q=80&w=1920&auto=format&fit=crop' },
  { id: 'stars', name: 'Nuit Étoilée', url: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1920&auto=format&fit=crop' },
  { id: 'mountains', name: 'Montagnes Sombres', url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?q=80&w=1920&auto=format&fit=crop' },
  { id: 'mesh', name: 'Hexagones Cyber', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1920&auto=format&fit=crop' },
  { id: 'marble', name: 'Marbre Sombre', url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?q=80&w=1920&auto=format&fit=crop' },
  { id: 'abstract', name: 'Géométrie Néon', url: 'https://images.unsplash.com/photo-1550684848-fac1c5b4e853?q=80&w=1920&auto=format&fit=crop' },
  { id: 'ocean', name: 'Vague Océan', url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1920&auto=format&fit=crop' },
];

const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

function readStorage<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
const writeStorage = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const reorder = <T,>(items: T[], from: number, to: number) => { if (to < 0 || to >= items.length) return items; const next=[...items]; const [item]=next.splice(from,1); next.splice(to,0,item); return next; };
const notify = (message: string) => window.alert(message);

// Refonte historique des annonces (31 octobre) : barre colorée + badge par
// niveau dans la liste — mêmes 8 niveaux que NIVEAUX_ANNONCE (ChoixAnnonce.tsx),
// couleurs plus sobres (cette liste n'a pas besoin du style "bouton néon").
const HIST_LEVEL_META: Record<NiveauAnnonce, { label: string; bar: string; badgeBg: string; badgeText: string }> = {
  info: { label: 'Information', bar: 'bg-[#F7BC5F]', badgeBg: 'bg-[#F7BC5F]/15', badgeText: 'text-[#F9C977]' },
  a_verifier: { label: 'À vérifier', bar: 'bg-amber-500', badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-300' },
  important: { label: 'Important', bar: 'bg-rose-500', badgeBg: 'bg-rose-500/15', badgeText: 'text-rose-300' },
  succes: { label: 'Succès', bar: 'bg-emerald-500', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-300' },
  veille: { label: 'Veille', bar: 'bg-sky-500', badgeBg: 'bg-sky-500/15', badgeText: 'text-sky-300' },
  reponse_demandee: { label: 'Réponse demandée', bar: 'bg-pink-500', badgeBg: 'bg-pink-500/15', badgeText: 'text-pink-300' },
  signature_compromis: { label: 'Signature compromis', bar: 'bg-amber-400', badgeBg: 'bg-amber-400/15', badgeText: 'text-[#F9C977]' },
  signature_acte: { label: 'Signature acte', bar: 'bg-[#F7BC5F]', badgeBg: 'bg-[#F7BC5F]/20', badgeText: 'text-[#FAD592]' },
};
const NIVEAUX_IMPORTANTS: NiveauAnnonce[] = ['important', 'reponse_demandee', 'a_verifier'];

const inputClass = 'w-full rounded-xl bg-[#071f21] border border-[#1c4448] px-3 py-2.5 text-sm text-white outline-none focus:border-[#F7BC5F]';
const goldButton = 'px-4 py-2 rounded-xl bg-[#F7BC5F] text-[#07191b] text-xs font-bold flex items-center gap-2 hover:bg-[#f0c557] disabled:opacity-50 disabled:cursor-not-allowed';

const Toggle: React.FC<{ checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }> = ({ checked, onChange, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-all disabled:opacity-50 hover:ring-2 hover:ring-[#F7BC5F]/60 active:ring-[#F7BC5F] ${checked ? 'bg-[#F7BC5F] border-[#F7BC5F]' : 'bg-[#2a4a50] border-slate-400/70'}`}>
    <span className={`absolute top-[1px] h-[18px] w-[18px] rounded-full shadow-md transition-all ${checked ? 'left-[21px] bg-[#07191b]' : 'left-[1px] bg-slate-100'}`} />
  </button>
);

export default function ParametresView({ selectedAgency, onSelectAgency, onClose, onNavigate, actionsRapides, openProfileRequested, onProfileRequested }: ParametresViewProps) {
  const { currentUser, userProfile, logout, activeAgency } = useAuth();
  definirAgenceMasquees(activeAgency?.id);
  const isAdmin = userProfile?.role === 'super_admin';
  const uid = currentUser?.uid;
  // Skin : forme des icônes de l'accueil, choix personnel par société.
  const { formeIcones, choisirFormeIcones } = useFormeIconesAccueil(uid, activeAgency?.id);
  const [openSection, setOpenSection] = useState<SectionId | null>(openProfileRequested ? 'profile' : null);
  useEffect(() => {
    if (!openProfileRequested) return;
    setOpenSection('profile');
    onProfileRequested?.();
  }, [openProfileRequested, onProfileRequested]);
  // Signalé (5 septembre) : « sur mobile, paramètres, peux-tu faire une
  // refonte plus simple ? [...] ne peut-on pas mettre une barre latérale qui
  // apparaît avec les autres onglets ? » — sur téléphone, la liste des
  // sections tenait dans une rangée qui défile horizontalement, tassée en
  // haut de l'écran, contrairement à la vraie barre latérale verticale de
  // l'ordinateur. Elle s'ouvre maintenant en feuille verticale (même liste,
  // mêmes icônes, un tapotement pour choisir puis elle se referme) — sans
  // rien changer à la barre latérale de l'ordinateur/tablette.
  const [mobileSectionsOpen, setMobileSectionsOpen] = useState(false);
  const [driveOAuthError, setDriveOAuthError] = useState<string | null>(null);
  // Signalé (30/08/2026) : depuis la tuile "Annonce" de l'accueil, la barre
  // latérale des réglages (13 sections, sans rapport avec l'annonce qu'on
  // vient rédiger) s'affichait quand même avant le contenu — "il faudrait
  // l'enlever car c'est pas là qu'on gère les paramètres [dans ce
  // contexte]". Distinct de openSection : ce flag dit qu'on est arrivé via
  // un raccourci direct (pas depuis "Paramètres" dans le menu), donc que la
  // barre latérale est superflue ici — masquée dans ce cas, avec un simple
  // lien pour la faire réapparaître si besoin (voir plus bas).
  const [focusedFromTile, setFocusedFromTile] = useState(false);

  // Ticket #255 : la tuile "Annonce" de l'accueil dépose ce flag avant de
  // naviguer ici, pour ouvrir directement la section Annonces plutôt que
  // la première section générique — consommé une seule fois au montage.
  useEffect(() => {
    try {
      const target = sessionStorage.getItem('novaOpenParametresSection');
      if (target) {
        sessionStorage.removeItem('novaOpenParametresSection');
        setOpenSection(target as SectionId);
        setFocusedFromTile(true);
      }
    } catch { /* stockage indisponible, tant pis */ }
    window.scrollTo({ top: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (openSection === 'home-tiles') refreshHiddenHomeTiles();
    if (openSection === 'announcements' && isAdmin) void loadAnnouncementsAdmin();
    if (openSection === 'automations') void loadAutomations();
    if (openSection === 'pipeline-automations' && isAdmin) void loadPipelineAutomations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSection]);

  // Retour de /api/admin/drive/callback (?parametres=drive&drive_error=...)
  // après une tentative de connexion du Drive partagé d'une agence : ouvre
  // directement la section Drive et affiche l'erreur éventuelle, plutôt que
  // de laisser l'utilisateur sur l'accueil sans aucun retour visible.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('parametres') === 'drive') {
      setOpenSection('drive');
      const err = params.get('drive_error');
      if (err) setDriveOAuthError(err);
      params.delete('parametres');
      params.delete('drive_error');
      const rest = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAnnouncementsAdmin = async () => {
    const [{ data: list }, { data: reads }, { data: options }, { data: votes }] = await Promise.all([
      supabase.from('announcements').select('id, message, created_at, is_poll, level, show_in_banner').order('created_at', { ascending: false }).limit(20),
      supabase.from('announcement_reads').select('announcement_id, user_id'),
      supabase.from('announcement_poll_options' as any).select('id, announcement_id, label, sort_order').order('sort_order', { ascending: true }),
      supabase.from('announcement_poll_votes' as any).select('announcement_id, option_id, user_id'),
    ]);
    setPastAnnouncements((list || []) as any);
    const byAnnouncement: Record<string, string[]> = {};
    ((reads || []) as any[]).forEach((r) => {
      (byAnnouncement[r.announcement_id] ||= []).push(r.user_id);
    });
    setAnnouncementReaders(byAnnouncement);

    // Demande explicite : voir les résultats d'un sondage (nombre de votes
    // par choix, et qui a voté quoi) directement dans Paramètres/Annonces.
    const optionsByAnnouncement: Record<string, Array<{ id: string; label: string }>> = {};
    ((options || []) as any[]).forEach((o) => {
      (optionsByAnnouncement[o.announcement_id] ||= []).push({ id: o.id, label: o.label });
    });
    const votesByOption: Record<string, string[]> = {};
    ((votes || []) as any[]).forEach((v) => {
      (votesByOption[v.option_id] ||= []).push(v.user_id);
    });
    setAnnouncementPollOptions(optionsByAnnouncement);
    setAnnouncementPollVotes(votesByOption);

    // Filet de sécurité : les identifiants que la liste des comptes ne
    // connaît pas encore (ou pas du tout) sont relus directement dans
    // `profiles`, en une seule requête. Ça couvre le cas où la liste n'est
    // pas encore arrivée, et celui d'un compte absent de cette liste.
    const identifiants = Array.from(
      new Set([
        ...((reads || []) as any[]).map((r) => r.user_id),
        ...((votes || []) as any[]).map((v) => v.user_id),
      ].filter(Boolean) as string[]),
    );
    if (identifiants.length > 0) {
      const { data: profils } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', identifiants);
      const noms: Record<string, string> = {};
      ((profils as any[]) || []).forEach((profil) => {
        const nom = (profil.full_name || profil.email || '').trim();
        if (nom) noms[profil.id] = nom;
      });
      setNomsLecteursHorsListe(noms);
    }
  };

  /**
   * Identifiant d'un lecteur ou d'un votant → nom lisible, résolu au moment de
   * l'affichage (voir le commentaire sur announcementReaders).
   *
   * Ordre : la liste des comptes chargée par Paramètres, puis les profils relus
   * pour l'occasion, puis un repli explicite. On n'affiche JAMAIS l'identifiant
   * technique : il ne dit rien à personne. Un compte réellement introuvable
   * (supprimé depuis, identifiant orphelin) devient « Compte supprimé », avec
   * l'identifiant en infobulle pour que je puisse le retrouver si besoin.
   */
  const nomDuLecteur = (identifiant: string) => {
    const compte = users.find((u) => u.id === identifiant);
    const nom = (compte?.full_name || compte?.email || nomsLecteursHorsListe[identifiant] || '').trim();
    return nom || 'Compte supprimé';
  };
  const isMobile = useIsMobile();
  const visibleSections = useMemo(
    () => [
      ...(actionsRapides ? [{ id: 'quick-actions', label: 'Actions rapides', icon: Zap } as SectionConfig] : []),
      ...DEFAULT_SECTIONS.filter(s => !s.adminOnly || isAdmin),
    ],
    [isAdmin, !!actionsRapides],
  );
  const [sectionOrder, setSectionOrder] = useState<SectionId[]>(() => readStorage('novasphere:settings-order-v4', computeDefaultSectionOrder(DEFAULT_SECTIONS)));
  const [busy, setBusy] = useState<string | null>(null);

  // ── Corbeille et journal des fiches clients (3 septembre) ────────────
  type FicheCorbeille = { id: string; full_name?: string | null; email?: string | null; phone?: string | null; agency_id?: string | null; deleted_at: string; deleted_by?: string | null };
  type LigneJournal = { id: number; lead_id: string; agency_id: string | null; action: string; user_email: string | null; at: string; avant: Record<string, unknown> | null; apres: Record<string, unknown> | null };
  const [corbeille, setCorbeille] = useState<FicheCorbeille[]>([]);
  const [corbeilleErreur, setCorbeilleErreur] = useState<string | null>(null);
  const [journal, setJournal] = useState<LigneJournal[]>([]);
  const [journalErreur, setJournalErreur] = useState<string | null>(null);
  const [journalRecherche, setJournalRecherche] = useState('');
  const dansAgenceActive = (agencyId: string | null | undefined) =>
    !activeAgency || activeAgency.id === 'all' || matchesAgency(agencyId || '', activeAgency.id);
  const messageMigration = (msg: string) =>
    /deleted_at|leads_journal|does not exist|schema cache/i.test(msg)
      ? "La corbeille et le journal ne sont pas encore installés en base : appliquer la migration 20260903120000_leads_corbeille_et_journal.sql dans Supabase → SQL Editor."
      : msg;
  const chargerCorbeille = async () => {
    setCorbeilleErreur(null);
    const { data, error } = await supabase.from('leads').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false });
    if (error) { setCorbeilleErreur(messageMigration(error.message)); setCorbeille([]); return; }
    setCorbeille(((data as any[]) || []).filter((l) => dansAgenceActive(l.agency_id)) as FicheCorbeille[]);
  };
  const chargerJournal = async () => {
    setJournalErreur(null);
    const { data, error } = await (supabase.from('leads_journal' as any) as any).select('*').order('at', { ascending: false }).limit(300);
    if (error) { setJournalErreur(messageMigration(error.message)); setJournal([]); return; }
    setJournal(((data as any[]) || []).filter((l) => dansAgenceActive(l.agency_id)) as LigneJournal[]);
  };
  useEffect(() => {
    if (openSection === 'corbeille-clients') void chargerCorbeille();
    if (openSection === 'journal-clients') void chargerJournal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSection, activeAgency?.id]);
  const restaurerFiche = async (id: string) => {
    const { data, error } = await supabase.from('leads').update({ deleted_at: null, deleted_by: null } as any).eq('id', id).select('id');
    if (error) return toast.error(messageMigration(error.message));
    if (!data || data.length === 0) return toast.error("Restauration refusée par la base : votre compte n'a pas le droit de modifier cette fiche.");
    toast.success('Fiche restaurée : elle est de retour dans Clients et dans le pipeline.');
    void chargerCorbeille();
  };
  const effacerDefinitivement = async (fiche: FicheCorbeille) => {
    if (!window.confirm(`Effacer définitivement « ${fiche.full_name || 'cette fiche'} », avec ses rappels, rendez-vous, documents et commentaires ? Le journal en garde une copie.`)) return;
    await Promise.all([
      supabase.from('client_shares').delete().eq('lead_id', fiche.id),
      supabase.from('reminders').delete().eq('lead_id', fiche.id),
      supabase.from('appointments').delete().eq('lead_id', fiche.id),
      supabase.from('comments').delete().eq('lead_id', fiche.id),
      supabase.from('documents').delete().eq('lead_id', fiche.id),
      supabase.from('revenue_entries').delete().eq('lead_id', fiche.id),
    ]);
    const { data, error } = await supabase.from('leads').delete().eq('id', fiche.id).select('id');
    if (error) return toast.error(error.message);
    if (!data || data.length === 0) return toast.error('Effacement refusé par la base : votre compte n\'a pas le droit de supprimer cette fiche.');
    toast.success('Fiche effacée. Sa dernière version reste dans le journal.');
    void chargerCorbeille();
  };
  // Recréer une fiche effacée depuis sa dernière version connue du journal —
  // même identifiant, donc les rappels et documents qui y pointaient encore
  // la retrouvent.
  const recreerDepuisJournal = async (ligne: LigneJournal) => {
    const source = (ligne.avant || ligne.apres) as Record<string, unknown> | null;
    if (!source) return;
    const { data: existe } = await supabase.from('leads').select('id').eq('id', ligne.lead_id).maybeSingle();
    if (existe) return toast.error('Cette fiche existe toujours en base : regardez dans Clients ou dans la corbeille.');
    const fiche = { ...source, deleted_at: null, deleted_by: null, updated_at: new Date().toISOString() };
    const { error } = await supabase.from('leads').insert(fiche as any);
    if (error) return toast.error(messageMigration(error.message));
    toast.success('Fiche recréée depuis le journal.');
    void chargerJournal();
  };
  const libelleAction: Record<string, string> = { creation: 'Création', modification: 'Modification', corbeille: 'Mise à la corbeille', restauration: 'Restauration', suppression: 'Effacement définitif' };
  const nomFiche = (ligne: LigneJournal) => {
    const f = (ligne.apres || ligne.avant || {}) as Record<string, unknown>;
    return (f.full_name as string) || [f.first_name, f.last_name].filter(Boolean).join(' ') || 'Fiche sans nom';
  };
  const journalFiltre = journal.filter((l) => {
    if (!journalRecherche.trim()) return true;
    const q = journalRecherche.toLowerCase();
    return nomFiche(l).toLowerCase().includes(q) || (l.user_email || '').toLowerCase().includes(q) || (libelleAction[l.action] || l.action).toLowerCase().includes(q);
  });
  const [users, setUsers] = useState<UserRow[]>([]);
  const [driveStatus, setDriveStatus] = useState<Record<string, { google_email?: string | null; updated_at?: string | null }>>({});
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const signatureInputRef = useRef<HTMLInputElement>(null);

  const [profileName, setProfileName] = useState(userProfile?.displayName || '');
  const [profilePhone, setProfilePhone] = useState(userProfile?.phone || '');
  const [profileJob, setProfileJob] = useState(userProfile?.jobTitle || '');
  const [profileAvatar, setProfileAvatar] = useState(userProfile?.photoURL || '');
  const [userDriveConnected, setUserDriveConnected] = useState<boolean>(() => !!getCachedAccessToken());
  // Ticket #267 : kDrive (Infomaniak) — connexion personnelle par
  // utilisateur, même principe que Google Drive personnel ci-dessus.
  const [kdriveConnected, setKdriveConnected] = useState(false);
  const [kdriveDriveId, setKdriveDriveId] = useState<string | null>(null);
  const [kdriveDriveIdInput, setKdriveDriveIdInput] = useState('');
  const [mailSignature, setMailSignature] = useState('');
  const [mailSignatureImage, setMailSignatureImage] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('novasphere:theme') || 'dark');

  const [taskTitles, setTaskTitles] = useState<string[]>(DEFAULT_TASK_TITLES);
  const [appointmentTitles, setAppointmentTitles] = useState(DEFAULT_APPOINTMENT_TITLES);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newAppointmentTitle, setNewAppointmentTitle] = useState('');
  const [contactTypes, setContactTypes] = useState<string[]>(() => readStorage('novasphere:contact-types', DEFAULT_CONTACT_TYPES));
  const [newContactType, setNewContactType] = useState('');
  // Raccourcis de l'accueil supprimés depuis la grille — déplacés ici au
  // lieu d'être perdus définitivement (voir AccueilGrid.handleDeleteTile).
  const [hiddenHomeTiles, setHiddenHomeTiles] = useState<Array<{ id: string; title: string; iconName: string }>>(
    () => lireMasquees() as unknown as Array<{ id: string; title: string; iconName: string }>
  );
  const refreshHiddenHomeTiles = () => setHiddenHomeTiles(lireMasquees() as unknown as Array<{ id: string; title: string; iconName: string }>);
  useEffect(() => { refreshHiddenHomeTiles(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAgency?.id]);
  // Signalé : "Réafficher" ne faisait plus rien depuis les Paramètres.
  // Cause : ça reposait entièrement sur un évènement écouté par l'accueil
  // (AccueilGrid) — qui n'est pas monté tant qu'on est sur la page
  // Paramètres, donc l'évènement partait dans le vide, silencieusement.
  // Corrigé : on manipule directement le même stockage que l'accueil
  // (cloisonné par agence désormais), ce qui fonctionne qu'il soit monté ou
  // non ; un évènement léger de "rafraîchissement" est quand même envoyé en
  // plus, pour qu'un accueil déjà ouvert dans un autre onglet se
  // resynchronise tout de suite sans attendre un rechargement.
  const restoreHomeTile = (id: string) => {
    try {
      const hidden: Array<{ id: string; [k: string]: unknown }> = lireMasquees();
      const tile = hidden.find((t) => t.id === id);
      if (!tile) return;
      // Navigateur ET compte : la liste des tuiles masquées suit désormais
      // l'utilisateur (voir src/lib/tuilesMasquees.ts).
      void reafficherTuile(currentUser?.uid, id);

      const agencyId = activeAgency?.id || 'default';
      // Même clé que l'accueil (AccueilGrid : HOME_TILES_KEY) : uid + agence.
      // Avant, l'uid manquait → la tuile était écrite dans une clé que
      // personne ne lit et ne réapparaissait jamais sur l'accueil.
      const tilesKey = `novasphere_home_tiles_v3_${currentUser?.uid || 'anon'}_${agencyId}`;
      const rawTiles = localStorage.getItem(tilesKey);
      const tiles: Array<{ id: string; [k: string]: unknown }> = rawTiles ? JSON.parse(rawTiles) : [];
      if (!tiles.some((t) => t.id === id)) {
        localStorage.setItem(tilesKey, JSON.stringify([...tiles, tile]));
        // Date fraîche : sans elle, une copie serveur plus récente écraserait
        // ce réaffichage au prochain chargement de l'accueil.
        ecrireHorodatageLocal(tilesKey, Date.now());
      }

      // La case que la tuile occupait avant d'être masquée est conservée :
      // elle revenait donc tout en bas. On la libère pour que l'accueil la
      // replace dans la première case vide, tout en haut.
      const slotsKey = `novasphere_home_slots_v5_${currentUser?.uid || 'anon'}_${agencyId}`;
      const rawSlots = localStorage.getItem(slotsKey);
      if (rawSlots) {
        const slots: Array<string | null> = JSON.parse(rawSlots);
        if (Array.isArray(slots) && slots.includes(id)) {
          localStorage.setItem(slotsKey, JSON.stringify(slots.map((x) => (x === id ? null : x))));
          ecrireHorodatageLocal(slotsKey, Date.now());
        }
      }

      window.dispatchEvent(new Event('novasphere:home-tiles-changed'));
    } catch (err) {
      console.warn('Erreur lors du réaffichage de la tuile :', err);
    }
    refreshHiddenHomeTiles();
  };
  // Réordonne DEFAULT_TABS selon une liste d'ids sauvegardée (localStorage ou
  // serveur), en conservant les onglets manquants/nouveaux à la fin.
  const mergeTabOrder = (ids: string[]): Array<[string, string]> => {
    const normalized = ids.map(id => id === 'messagerie' ? 'chat' : id === 'immosphera' ? 'assistant-ia' : id);
    const map = new Map(DEFAULT_TABS.map(x => [x[1], x]));
    const valid = normalized.map(id => map.get(id)).filter(Boolean) as Array<[string, string]>;
    const missing = DEFAULT_TABS.filter(x => !normalized.some(o => o === x[1]));
    return [...valid, ...missing];
  };
  const [tabs, setTabs] = useState<Array<[string,string]>>(() => {
    const old = readStorage<string[]>('novasphere_sidebar_order', []);
    return old.length ? mergeTabOrder(old) : DEFAULT_TABS;
  });

  const [notificationsEnabled, setNotificationsEnabled] = useState(() => readStorage('novasphere:notifications-enabled', true));
  const [notificationSound, setNotificationSound] = useState(() => readStorage('novasphere:notification-sound', false));
  // Signalé (9 septembre) — audit à la demande de Sylvain (« uniformise les
  // choses pour tous ») : ce bouton ne faisait QUE demander la permission au
  // navigateur et enregistrer un booléen dans le localStorage — sans jamais
  // écrire dans `push_subscriptions` (ni appeler `pushManager.subscribe`).
  // Il pouvait donc afficher « activé » alors qu'aucun abonnement réel
  // n'existait en base, exactement le genre d'état trompeur qui a fait
  // chercher pourquoi Natacha ne recevait rien. Remplacé par le même hook
  // que Rappels & Alertes (`usePushNotifications`, déjà correct et
  // fonctionnel) : une seule vraie source de vérité désormais, ce bouton et
  // celui de la clochette reflètent et pilotent le même abonnement.
  const pushNotif = usePushNotifications();
  const pushEnabled = pushNotif.subscribed;
  const togglePush = async (value: boolean) => {
    if (value) await pushNotif.subscribe();
    else await pushNotif.unsubscribe();
  };
  const [dailyReminder, setDailyReminder] = useState(true);

  const [announcement, setAnnouncement] = useState('');
  const [announcementAgencyIds, setAnnouncementAgencyIds] = useState<string[]>(() => agencesCibleAnnonce(selectedAgency.id));
  // Ticket "Paramètres/Nova/Utilisateurs/Annonces" (16/16) : niveau (3
  // couleurs), lien vers un élément du CRM, expiration automatique, et
  // ciblage étendu à une seule personne (en plus des sociétés ci-dessus).
  // Ticket #241 : 5 niveaux (l'ancien "urgent" est retiré, remappé sur
  // "important" côté base — cf. supabase/migrations/20260827140000_announcements_5_levels.sql).
  const [announcementLevel, setAnnouncementLevel] = useState<NiveauAnnonce>('info');
  useEffect(() => {
    setAnnouncementAgencyIds(agencesCibleAnnonce(selectedAgency.id));
  }, [selectedAgency.id]);
  const [announcementLink, setAnnouncementLink] = useState('');
  const [announcementExpiresAt, setAnnouncementExpiresAt] = useState('');
  const [announcementTargetUserId, setAnnouncementTargetUserId] = useState('');
  // Bandeau défilant (31 octobre, AnnouncementTopBanner.tsx) : en plus du
  // message plein écran habituel, affiche aussi cette annonce dans la barre
  // du haut (tablette/ordinateur) tant qu'elle n'est pas fermée. Ignoré côté
  // serveur si un sondage est activé (voir api/admin/announcements.ts).
  const [announcementShowInBanner, setAnnouncementShowInBanner] = useState(false);
  // Demande explicite : "possibilité de créer un sondage avec possibilité
  // de rajouter des choix (oui/non/peut-être/intéressé/pas intéressé/
  // présent/absent...)" — options libres + quelques suggestions rapides
  // pour éviter de retaper les choix les plus courants à chaque fois.
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>([]);
  const [newPollOption, setNewPollOption] = useState('');
  const POLL_OPTION_PRESETS = ['Oui', 'Non', 'Peut-être', 'Intéressé', 'Pas intéressé', 'Présent', 'Absent'];
  const addPollOption = (label: string) => {
    const trimmed = label.trim();
    if (!trimmed || pollOptions.includes(trimmed)) return;
    setPollOptions((cur) => [...cur, trimmed]);
    setNewPollOption('');
  };

  // ── Dictée vocale & Émoticônes pour les annonces ────────────────────────
  const [isListeningAnnouncement, setIsListeningAnnouncement] = useState(false);
  const [showAnnouncementEmojis, setShowAnnouncementEmojis] = useState(false);
  const announcementDicteeRef = useRef<((results: any) => string) | null>(null);
  const announcementRecognitionRef = useRef<any>(null);

  const ANNOUNCEMENT_EMOJIS = [
    '📢', '🚨', '🎉', '🔥', '💡', '✅', '⚠️', '👏', '💬', '✨',
    '🚀', '🎯', '📌', '👍', '🙏', '❤️', '💼', '🏡', '📅', '☀️',
  ];

  const insertAnnouncementEmoji = (emoji: string) => {
    setAnnouncement((prev) => (prev ? `${prev} ${emoji}` : emoji));
  };

  const toggleAnnouncementDictation = () => {
    const SpeechRecognitionApi = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      toast.error("La reconnaissance vocale n'est pas disponible sur ce navigateur. Veuillez utiliser Google Chrome, Edge ou Safari.");
      return;
    }

    if (isListeningAnnouncement) {
      if (announcementRecognitionRef.current) {
        try { announcementRecognitionRef.current.stop(); } catch (e) { console.warn('Dictation stop error', e); }
      }
      setIsListeningAnnouncement(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionApi();
      recognition.lang = 'fr-FR';
      recognition.continuous = true;
      recognition.interimResults = true;

      const texteDeBase = announcement.trim();
      announcementDicteeRef.current = creerAccumulateurDictee(texteDeBase);

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        if (announcementDicteeRef.current) {
          setAnnouncement(announcementDicteeRef.current(event.results));
        }
      };

      recognition.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        setIsListeningAnnouncement(false);
      };

      recognition.onend = () => {
        setIsListeningAnnouncement(false);
      };

      recognition.start();
      announcementRecognitionRef.current = recognition;
      setIsListeningAnnouncement(true);
      toast.success("Dictée vocale activée : vous pouvez parler.");
    } catch (err) {
      console.error('Dictée error:', err);
      setIsListeningAnnouncement(false);
      toast.error("Impossible d'activer le microphone.");
    }
  };

  useEffect(() => {
    return () => {
      if (announcementRecognitionRef.current) {
        try { announcementRecognitionRef.current.stop(); } catch { /* ignore */ }
      }
    };
  }, []);
  // Ticket #22 (nouvelle base) : le super admin doit pouvoir savoir qui a
  // consulté une annonce — historique + lecteurs par annonce.
  const [pastAnnouncements, setPastAnnouncements] = useState<Array<{ id: string; message: string; created_at: string; is_poll?: boolean; level?: NiveauAnnonce; show_in_banner?: boolean }>>([]);
  // Refonte historique (31 octobre) : filtre rapide + recherche texte, sans
  // toucher au chargement (toujours les 20 dernières, voir loadAnnouncementsAdmin).
  const [announcementHistFilter, setAnnouncementHistFilter] = useState<'toutes' | 'importantes' | 'sondages'>('toutes');
  const [announcementHistQuery, setAnnouncementHistQuery] = useState('');
  // Signalé (5 septembre, capture à l'appui) : dans « Annonces précédentes —
  // qui a lu », le lecteur s'affichait comme « 4f6eea64-ce42-40ff-… », son
  // identifiant technique, au lieu de son nom.
  //
  // La cause n'était pas l'absence du nom mais le MOMENT où il était cherché :
  // il était résolu une seule fois, au chargement de la section, puis rangé
  // dans l'état sous forme de texte. La liste des comptes (`users`) arrive de
  // /api/settings/bootstrap, donc plus tard : si la section était ouverte
  // avant, la résolution retombait sur l'identifiant — et n'était plus jamais
  // refaite, même une fois la liste arrivée.
  //
  // On garde donc les IDENTIFIANTS ici, et le nom est résolu au moment de
  // l'affichage (voir nomDuLecteur plus bas) : il se corrige tout seul dès que
  // la liste est là. Les identifiants absents de la liste (compte supprimé,
  // identifiant orphelin) sont relus directement dans `profiles`.
  const [announcementReaders, setAnnouncementReaders] = useState<Record<string, string[]>>({});
  const [nomsLecteursHorsListe, setNomsLecteursHorsListe] = useState<Record<string, string>>({});
  const [expandedAnnouncementId, setExpandedAnnouncementId] = useState<string | null>(null);
  // Signalé (30/08/2026) : "l'historique... ça crée un scroll" — repliée
  // par défaut plutôt que supprimée (aucune donnée perdue : qui a lu quoi
  // reste consultable en un clic, juste plus affiché par défaut).
  const [showPastAnnouncements, setShowPastAnnouncements] = useState(true);
  // Demandé (30/08/2026) : "ouvrir une fenêtre avec les icônes/profils des
  // utilisateurs pour les sélectionner... filtrer par société... petite
  // barre de recherche" — pour choisir UN destinataire ponctuel sans faire
  // défiler une longue liste plate (pensé pour beaucoup d'utilisateurs).
  const [showUserPicker, setShowUserPicker] = useState(false);
  const [userPickerQuery, setUserPickerQuery] = useState('');
  const [userPickerAgencyFilter, setUserPickerAgencyFilter] = useState('');
  const [announcementPollOptions, setAnnouncementPollOptions] = useState<Record<string, Array<{ id: string; label: string }>>>({});
  const [announcementPollVotes, setAnnouncementPollVotes] = useState<Record<string, string[]>>({});
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);
  const [deletingAllAnnouncements, setDeletingAllAnnouncements] = useState(false);

  // Ticket #25 (nouvelle base) : automatisations Nova IA — récap de journée
  // et récap mails à horaires fixes, exécutés côté serveur (Vercel Cron +
  // fonction Edge Supabase run-automations), donc actifs même app fermée.
  const [automations, setAutomations] = useState<Array<{ id: string; type: string; times: string[]; is_active: boolean }>>([]);
  const [loadingAutomations, setLoadingAutomations] = useState(false);
  const [newAutomationType, setNewAutomationType] = useState<'daily_brief' | 'mail_digest'>('daily_brief');
  const [newAutomationTimes, setNewAutomationTimes] = useState('09:00');

  const loadAutomations = async () => {
    if (!currentUser) return;
    setLoadingAutomations(true);
    const { data } = await supabase.from('automations').select('*').eq('user_id', currentUser.uid).order('created_at', { ascending: true });
    setAutomations((data as any) || []);
    setLoadingAutomations(false);
  };

  const addAutomation = async () => {
    if (!currentUser) return;
    const times = newAutomationTimes.split(',').map((t) => t.trim()).filter((t) => /^\d{1,2}:\d{2}$/.test(t));
    if (times.length === 0) { notify('Format horaire invalide (ex: 09:00 ou 08:00,12:00,15:00,18:00).'); return; }
    await supabase.from('automations').insert({ user_id: currentUser.uid, type: newAutomationType, times, is_active: true });
    setNewAutomationTimes('09:00');
    void loadAutomations();
  };

  const toggleAutomation = async (id: string, active: boolean) => {
    await supabase.from('automations').update({ is_active: active }).eq('id', id);
    void loadAutomations();
  };

  const deleteAutomation = async (id: string) => {
    await supabase.from('automations').delete().eq('id', id);
    void loadAutomations();
  };

  // Ticket "Paramètres/Nova/Utilisateurs/Annonces" (14/16) : automatisations
  // de PIPELINE (par société — table dédiée `pipeline_automations`, migration
  // 20260826211000), distinctes des automatisations personnelles ci-dessus.
  const [pipelineAutomations, setPipelineAutomations] = useState<Array<{ id: string; agency_id: string; stage_name: string; email_subject: string; email_body: string; is_active: boolean }>>([]);
  const [loadingPipelineAutomations, setLoadingPipelineAutomations] = useState(false);
  const [pipelineStagesByAgency, setPipelineStagesByAgency] = useState<Record<string, string[]>>({});
  const [newPipelineAutomation, setNewPipelineAutomation] = useState({
    agencyId: AGENCIES.find((a) => a.id !== 'all')?.id || '',
    stageName: '',
    emailSubject: '',
    emailBody: '',
  });

  const loadPipelineAutomations = async () => {
    setLoadingPipelineAutomations(true);
    const [{ data: autos }, { data: pipes }] = await Promise.all([
      supabase.from('pipeline_automations' as any).select('*').order('created_at', { ascending: true }),
      supabase.from('pipelines' as any).select('agency_id, stages'),
    ]);
    setPipelineAutomations((autos as any) || []);
    const stagesByAgency: Record<string, string[]> = {};
    ((pipes as any[]) || []).forEach((p) => {
      const list = stagesByAgency[p.agency_id] || [];
      (Array.isArray(p.stages) ? p.stages : []).forEach((s: string) => { if (!list.includes(s)) list.push(s); });
      stagesByAgency[p.agency_id] = list;
    });
    setPipelineStagesByAgency(stagesByAgency);
    setLoadingPipelineAutomations(false);
  };

  const addPipelineAutomation = async () => {
    const { agencyId, stageName, emailSubject, emailBody } = newPipelineAutomation;
    if (!agencyId || !stageName.trim() || !emailSubject.trim()) {
      notify('Société, étape et sujet sont obligatoires.');
      return;
    }
    const { error } = await supabase.from('pipeline_automations' as any).insert({
      agency_id: agencyId,
      stage_name: stageName.trim(),
      email_subject: emailSubject.trim(),
      email_body: emailBody.trim(),
      is_active: true,
      created_by: currentUser?.uid || null,
    } as any);
    if (error) { notify(`Erreur : ${error.message}`); return; }
    setNewPipelineAutomation((prev) => ({ ...prev, stageName: '', emailSubject: '', emailBody: '' }));
    void loadPipelineAutomations();
  };

  const togglePipelineAutomation = async (id: string, active: boolean) => {
    await supabase.from('pipeline_automations' as any).update({ is_active: active } as any).eq('id', id);
    void loadPipelineAutomations();
  };

  const deletePipelineAutomation = async (id: string) => {
    await supabase.from('pipeline_automations' as any).delete().eq('id', id);
    void loadPipelineAutomations();
  };

  const [dragTabIndex, setDragTabIndex] = useState<number | null>(null);
  const [dragTabOverIndex, setDragTabOverIndex] = useState<number | null>(null);

  const [accentColor, setAccentColor] = useState(() => localStorage.getItem('novasphere:accent-color') || '#F7BC5F');
  // Ticket #117 : couleur du calendrier (Agenda), réglable indépendamment.
  const [calendarAccentColor, setCalendarAccentColor] = useState(() => localStorage.getItem('novasphere:calendar-accent-color') || '#F7BC5F');
  const [bgImage, setBgImage] = useState(() => localStorage.getItem('novasphere:bg-image') || '');
  const [bgOpacity, setBgOpacity] = useState(() => {
    const raw = localStorage.getItem('novasphere:bg-opacity');
    return raw ? Number(raw) : 30;
  });
  const [customBgInput, setCustomBgInput] = useState('');
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  // Démarre la connexion OAuth Google COMPLÈTE (refresh_token, auto-
  // renouvelée) pour le Drive PARTAGÉ d'une agence — distincte du Drive
  // personnel ci-dessus. Simple navigation de page (pas un fetch), donc le
  // jeton est passé en query, vérifié côté serveur par
  // /api/admin/drive/[agencyId].ts avant la redirection vers Google.
  const connectAgencyDrive = async (agencyId: string) => {
    if (!currentUser) return;
    const token = await currentUser.getIdToken();
    window.location.href = `/api/admin/drive/${agencyId}?token=${encodeURIComponent(token)}`;
  };

  const api = async (url: string, options: RequestInit = {}) => {
    if (!currentUser) throw new Error('Utilisateur non connecté.');
    const token = await currentUser.getIdToken();
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(url, { ...options, headers });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Erreur HTTP ${response.status}`);
    return body;
  };

  const fileToDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });

  useEffect(() => {
    if (userProfile) {
      setProfileName(prev => prev || userProfile.displayName || '');
      setProfilePhone(prev => prev || userProfile.phone || '');
      setProfileJob(prev => prev || userProfile.jobTitle || '');
      setProfileAvatar(prev => prev || userProfile.photoURL || '');
    }
  }, [userProfile]);

  useEffect(() => {
    setSectionOrder(cur => {
      const allowed = new Set(visibleSections.map(s => s.id));
      const kept = cur.filter(id => allowed.has(id));
      return [...kept, ...visibleSections.map(s => s.id).filter(id => !kept.includes(id))];
    });
  }, [visibleSections]);

  useEffect(() => { if (currentUser) void loadBootstrap(); }, [currentUser?.uid]);

  // Ticket #267 : retour de la redirection Infomaniak après consentement
  // (/api/auth/kdrive/callback → redirige ici avec ?kdrive=connected|error)
  // — notifie une seule fois puis nettoie l'URL pour ne pas re-déclencher
  // au prochain montage/rechargement.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('kdrive');
    if (!status) return;
    if (status === 'connected') {
      notify('kDrive connecté !');
      void loadBootstrap();
    } else if (status === 'error') {
      notify(`Connexion kDrive échouée : ${params.get('kdrive_error') || 'erreur inconnue'}`);
    }
    params.delete('kdrive');
    params.delete('kdrive_error');
    const rest = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  }, []);

  // Chargement direct des titres et de l'ordre des onglets depuis Supabase
  // (voir commentaire sur saveTemplates : la route /api/settings/bootstrap
  // ne répond pas en production, donc on ne peut pas compter sur elle ici).
  useEffect(() => {
    if (!currentUser) return;
    (async () => {
      try {
        const [{ data: tpl }, { data: ui }] = await Promise.all([
          supabase.from('user_event_templates').select('task_titles, rdv_titles').eq('user_id', currentUser.uid).maybeSingle(),
          supabase.from('user_ui_settings').select('sidebar_order, mail_signature_html, mail_signature_image_url').eq('user_id', currentUser.uid).maybeSingle(),
        ]);
        const titresAgence = lireTitresAgence(tpl?.task_titles, activeAgency?.id, activeAgency?.name);
        setTaskTitles(titresAgence ?? defaultTaskTitlesFor(activeAgency?.name));
        if (Array.isArray(tpl?.rdv_titles) && tpl.rdv_titles.length) setAppointmentTitles(tpl.rdv_titles);
        if (ui?.mail_signature_html) setMailSignature(ui.mail_signature_html);
        if (ui?.mail_signature_image_url) setMailSignatureImage(ui.mail_signature_image_url);
        if (Array.isArray(ui?.sidebar_order) && ui.sidebar_order.length) {
          const merged = mergeTabOrder(ui.sidebar_order);
          setTabs(merged);
          localStorage.setItem('novasphere_sidebar_order', JSON.stringify(merged.map(x => x[1])));
          window.dispatchEvent(new Event('novasphere_sidebar_order_changed'));
        }
      } catch (err) {
        console.warn('Erreur chargement titres / ordre onglets depuis Supabase :', err);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid]);

  // Synchronisation en direct de l'ordre des onglets entre appareils —
  // demande explicite : "l'ordinateur pourra mettre l'ordre des onglets,
  // ça sera synchronisé en instantané avec la partie mobile sans faire de
  // mises à jour". Sans ça, un autre appareil ne voyait le nouvel ordre
  // qu'au prochain chargement de la page (via le useEffect ci-dessus) —
  // ici, un changement enregistré depuis l'ordinateur pousse immédiatement
  // la mise à jour sur le mobile déjà ouvert (et vice-versa), sans recharger.
  useEffect(() => {
    if (!currentUser) return;
    const channel = supabase
      .channel(`user_ui_settings_sidebar_${currentUser.uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_ui_settings', filter: `user_id=eq.${currentUser.uid}` },
        (payload) => {
          const order = (payload.new as { sidebar_order?: string[] } | null)?.sidebar_order;
          if (!Array.isArray(order) || !order.length) return;
          const merged = mergeTabOrder(order);
          setTabs(merged);
          localStorage.setItem('novasphere_sidebar_order', JSON.stringify(merged.map((x) => x[1])));
          window.dispatchEvent(new Event('novasphere_sidebar_order_changed'));
        }
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid]);

  // Une section ajoutée après coup (corbeille, journal…) n'est pas dans
  // l'ordre déjà enregistré chez chacun : elle est ajoutée à la fin plutôt
  // que perdue.
  const orderedSections = [
    ...visibleSections.filter((s) => s.id === 'quick-actions'),
    ...(sectionOrder.filter((id) => id !== 'quick-actions').map(id => visibleSections.find(s => s.id === id)).filter(Boolean) as SectionConfig[]),
    ...visibleSections.filter(s => !sectionOrder.includes(s.id)),
  ];

  const handleConnectUserDrive = async () => {
    setBusy('connect-drive');
    try {
      const token = await requestWorkspaceAccessToken();
      if (token) {
        setUserDriveConnected(true);
        notify('Compte Google Drive connecté ! Vos fichiers utiliseront votre espace Drive personnel.');
      }
      setBusy(null);
    } catch (e: any) {
      // Ticket #108 (suivi) : ce bouton ne faisait que relire la session
      // Supabase existante — une fois le jeton Google expiré (~1h), il
      // échouait toujours pareil sans jamais rien "reconnecter" pour de
      // vrai. On retombe ici sur un véritable nouvel échange OAuth Google
      // (redirection, retour automatique sur cette page une fois validé —
      // `busy` reste donc affiché jusque-là, la page quitte de toute façon).
      try {
        await reconnectGoogleWorkspace();
      } catch (reconnectError: any) {
        notify(`Erreur de connexion Drive : ${reconnectError?.message || e?.message || e}`);
        setBusy(null);
      }
    }
  };

  async function loadBootstrap() {
    if (!currentUser) return;
    try {
      const data = await api('/api/settings/bootstrap');
      const ui = data.ui;
      const tpl = data.templates;
      const profile = data.profile;
      if (ui) {
        setMailSignature(ui.mail_signature_html || '');
        setMailSignatureImage(ui.mail_signature_image_url || '');
        if (ui.theme_id) setTheme(ui.theme_id);
        if (Array.isArray(ui.sidebar_order) && ui.sidebar_order.length) {
          const merged = mergeTabOrder(ui.sidebar_order);
          setTabs(merged);
          localStorage.setItem('novasphere_sidebar_order', JSON.stringify(merged.map(x => x[1])));
          window.dispatchEvent(new Event('novasphere_sidebar_order_changed'));
        }
      }
      if (tpl) {
        const titresAgence2 = lireTitresAgence(tpl.task_titles, activeAgency?.id, activeAgency?.name);
        setTaskTitles(titresAgence2 ?? defaultTaskTitlesFor(activeAgency?.name));
        if (Array.isArray(tpl.rdv_titles) && tpl.rdv_titles.length) setAppointmentTitles(tpl.rdv_titles);
      }
      if (profile) {
        setDailyReminder(profile.push_daily_reminders !== false);
        setProfileName(profile.full_name || profileName || '');
        setProfilePhone(profile.phone || '');
        setProfileJob(profile.job_title || '');
        setProfileAvatar(profile.avatar_url || '');
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
      const next: Record<string, { agency_id: string; google_email?: string }> = {};
      (data.drives || []).forEach((x: { agency_id: string; google_email?: string }) => { next[x.agency_id] = x; });
      setDriveStatus(next);
      setKdriveConnected(!!data.kdrive?.connected);
      setKdriveDriveId(data.kdrive?.driveId || null);
    } catch (error) {
      const err = error as Error;
      console.error('[Paramètres] bootstrap:', error);
      notify(`Impossible de charger les paramètres Supabase : ${err.message}`);
    }
  }

  async function saveProfile() {
    if (!currentUser) return;
    setBusy('profile');
    try {
      const result = await api('/api/settings/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profileName, phone: profilePhone, jobTitle: profileJob }),
      });
      if (result?.profile) {
        if (result.profile.full_name !== undefined) setProfileName(result.profile.full_name || '');
        if (result.profile.phone !== undefined) setProfilePhone(result.profile.phone || '');
        if (result.profile.job_title !== undefined) setProfileJob(result.profile.job_title || '');
        if (result.profile.avatar_url) setProfileAvatar(result.profile.avatar_url);
      }
      if (userProfile) {
        const updatedCache = {
          ...userProfile,
          displayName: profileName || userProfile.displayName,
          phone: profilePhone,
          jobTitle: profileJob,
          photoURL: profileAvatar || userProfile.photoURL,
        };
        localStorage.setItem('novasphere:cached-user-profile', JSON.stringify(updatedCache));
      }
      notify('Profil enregistré et synchronisé dans Supabase.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  async function uploadAvatar(file: File) {
    if (!currentUser) return;
    setBusy('avatar');
    try {
      const dataUrl = await fileToDataUrl(file);
      const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const result = await api('/api/settings/avatar', { method: 'POST', body: JSON.stringify({ dataUrl, extension, contentType: file.type }) });
      setProfileAvatar(result.publicUrl || '');
      notify('Photo mise à jour.');
    } catch (e) { const err = e as Error; notify(`Erreur : ${err.message}`); } finally { setBusy(null); }
  }

  async function removeAvatar() {
    if (!currentUser) return;
    setBusy('avatar');
    try {
      await api('/api/settings/avatar', { method: 'DELETE' });
      setProfileAvatar('');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  // Bypass de la route /api/settings/ui, qui ne répond pas en production
  // (voir saveTemplates/saveTabOrder plus haut) : upsert direct dans
  // user_ui_settings, ne touche que les colonnes fournies ici.
  async function saveMail() {
    if (!currentUser) return;
    setBusy('mail');
    try {
      const { error } = await supabase
        .from('user_ui_settings')
        .upsert(
          {
            user_id: currentUser.uid,
            mail_signature_html: mailSignature,
            mail_signature_image_url: mailSignatureImage || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      if (error) throw error;
      notify('Signature enregistrée.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  // Upload direct vers Supabase Storage (bucket public "mail-signatures"),
  // même contournement que saveMail : /api/settings/signature-image ne
  // répond pas en production.
  async function uploadSignatureImage(file: File) {
    if (!currentUser) return;
    setBusy('mail-image');
    try {
      const extension = file.name.split('.').pop()?.toLowerCase() || 'png';
      const path = `${currentUser.uid}/signature-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('mail-signatures')
        .upload(path, file, { contentType: file.type, upsert: true });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('mail-signatures').getPublicUrl(path);
      setMailSignatureImage(data.publicUrl || '');
      notify('Image de signature importée.');
    } catch (e) { const err = e as Error; notify(`Erreur : ${err.message}`); } finally { setBusy(null); }
  }

  // Écrit directement dans Supabase (user_event_templates) : l'ancienne route
  // /api/settings/templates ne répond jamais en production sur Vercel (405),
  // le serveur Express qui la porte n'y tourne pas. Le reste de l'app passe
  // déjà systématiquement par le client Supabase — on aligne ce point-là.
  async function saveTemplates() {
    if (!currentUser) return;
    setBusy('templates');
    try {
      // Cloisonnement par agence : on relit la colonne avant d'écrire, pour
      // ajouter l'agence courante SANS effacer les listes des autres. Un
      // ancien format (tableau nu) est converti en entrée Conseils Finances.
      const agencyId = activeAgency?.id || 'default';
      const { data: existant } = await supabase
        .from('user_event_templates')
        .select('task_titles')
        .eq('user_id', currentUser.uid)
        .maybeSingle();
      const actuel = existant?.task_titles;
      const parAgence: Record<string, string[]> =
        actuel && !Array.isArray(actuel) && typeof actuel === 'object'
          ? { ...(actuel as Record<string, string[]>) }
          : Array.isArray(actuel) && actuel.length
            ? { [CONSEILS_FINANCES_AGENCY_ID]: actuel as string[] }
            : {};
      parAgence[agencyId] = taskTitles;

      const { error } = await supabase.from('user_event_templates').upsert(
        {
          user_id: currentUser.uid,
          task_titles: parAgence,
          rdv_titles: appointmentTitles,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      writeStorage(taskTitlesKey(agencyId), taskTitles);
      writeStorage('novasphere:appointment-titles', appointmentTitles);
      window.dispatchEvent(new Event('novasphere:event-templates-changed'));
    } catch (error) {
      const err = error as Error;
      notify(`Erreur de sauvegarde des titres : ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  // Sauvegarde automatique : dès que les listes changent (ajout, édition,
  // réordonnancement, suppression), on enregistre après une courte pause —
  // plus besoin de cliquer sur un bouton "Sauvegarder".
  const templatesHydrated = useRef(false);
  useEffect(() => {
    if (!currentUser) return;
    if (!templatesHydrated.current) {
      // Ignore le tout premier passage (hydratation depuis le serveur/localStorage).
      templatesHydrated.current = true;
      return;
    }
    const timeout = setTimeout(() => { void saveTemplates(); }, 900);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskTitles, appointmentTitles]);

  async function setDailyPush(value: boolean) {
    if (!currentUser) return;
    const previous = dailyReminder;
    setDailyReminder(value);
    try { await api('/api/settings/daily-reminders', { method: 'PATCH', body: JSON.stringify({ enabled: value }) }); }
    catch (error) { const err = error as Error; setDailyReminder(previous); notify(`Erreur : ${err.message}`); }
  }

  async function publishAnnouncement() {
    if (!announcement.trim()) return;
    const agenceOuverte = agenceUniqueAnnonce(selectedAgency.id);
    const agencyIds = announcementTargetUserId
      ? []
      : agenceOuverte
        ? [agenceOuverte.id]
        : announcementAgencyIds;
    if (!announcementTargetUserId && agencyIds.length === 0) {
      notify('Choisissez au moins une société.');
      return;
    }
    setBusy('announcement');
    try {
      await api('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          message: announcement.trim(),
          agencyIds,
          level: announcementLevel,
          link: announcementLink.trim() || null,
          expiresAt: announcementExpiresAt || null,
          targetUserId: announcementTargetUserId || null,
          pollOptions: pollEnabled ? pollOptions : [],
          showInBanner: announcementShowInBanner,
        }),
      });
      setAnnouncement('');
      setAnnouncementLink('');
      setAnnouncementExpiresAt('');
      setAnnouncementTargetUserId('');
      setAnnouncementLevel('info');
      setAnnouncementAgencyIds(agencesCibleAnnonce(selectedAgency.id));
      setAnnouncementShowInBanner(false);
      setPollEnabled(false);
      setPollOptions([]);
      setNewPollOption('');
      notify('Annonce publiée.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  // Demande explicite : "possibilité de supprimer les annonces aussi pour
  // ne pas accumuler" — suppression directe (déjà couverte par la policy
  // RLS existante "super_admins_manage_announcements", aucune route
  // serveur nécessaire) ; les options/votes de sondage liés partent avec
  // (contrainte on delete cascade, migration 20260827100000).
  async function deleteAnnouncement(id: string) {
    if (!confirm('Supprimer définitivement cette annonce ? Cette action est irréversible.')) return;
    setDeletingAnnouncementId(id);
    try {
      const { error } = await supabase.from('announcements').delete().eq('id', id);
      if (error) throw error;
      await loadAnnouncementsAdmin();
      notify('Annonce supprimée.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setDeletingAnnouncementId(null); }
  }

  // Demandé (30/08/2026) : "supprime les anciennes annonces... ça fait du
  // scrolling" — plutôt que de les supprimer moi-même (jamais de
  // suppression permanente de données décidée unilatéralement), ce bouton
  // permet à un super admin de le faire lui-même en un clic avec
  // confirmation, au lieu d'une par une. Supprime TOUTES les annonces (pas
  // seulement les 20 chargées à l'écran, voir la limite dans
  // loadAnnouncementsAdmin) — même mécanisme que deleteAnnouncement
  // ci-dessus (cascade sur les options/votes de sondage liés).
  async function deleteAllAnnouncements() {
    if (pastAnnouncements.length === 0) return;
    const label = pastAnnouncements.length >= 20 ? '20 dernières (ou plus)' : String(pastAnnouncements.length);
    if (!confirm(`Supprimer définitivement TOUTES les annonces passées (${label}) ? Cette action est irréversible.`)) return;
    setDeletingAllAnnouncements(true);
    try {
      const { error } = await supabase.from('announcements').delete().not('id', 'is', null);
      if (error) throw error;
      await loadAnnouncementsAdmin();
      notify('Toutes les annonces passées ont été supprimées.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setDeletingAllAnnouncements(false); }
  }

  async function disconnectDrive(agencyId: string) {
    if (!confirm('Déconnecter Google Drive pour cette société ?')) return;
    try { await api(`/api/admin/drive/${agencyId}`, { method: 'DELETE' }); await loadBootstrap(); }
    catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
  }

  // Ticket #267 : "Connecter kDrive" — redirige vers Infomaniak, qui
  // ramènera l'utilisateur ici via /api/auth/kdrive/callback (voir
  // handleKdriveOAuthReturn ci-dessous pour la réception du retour).
  async function handleConnectKdrive() {
    setBusy('connect-kdrive');
    try {
      const { authorizeUrl } = await api('/api/settings/bootstrap?kdrive_authorize=1');
      window.location.href = authorizeUrl;
    } catch (error) {
      const err = error as Error;
      notify(`Erreur : ${err.message}`);
      setBusy(null);
    }
  }

  async function handleDisconnectKdrive() {
    if (!confirm('Déconnecter kDrive ?')) return;
    setBusy('kdrive');
    try {
      await api('/api/settings/bootstrap?kdrive_disconnect=1');
      setKdriveConnected(false);
      setKdriveDriveId(null);
      notify('kDrive déconnecté.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  async function handleSaveKdriveDriveId() {
    const value = kdriveDriveIdInput.trim();
    if (!value) return;
    setBusy('kdrive');
    try {
      await api(`/api/settings/bootstrap?kdrive_set_drive_id=${encodeURIComponent(value)}`);
      setKdriveDriveId(value);
      setKdriveDriveIdInput('');
      notify('Identifiant kDrive enregistré.');
    } catch (error) { const err = error as Error; notify(`Erreur : ${err.message}`); }
    finally { setBusy(null); }
  }

  async function exportMyData() {
    if (!currentUser) return;
    setBusy('export');
    try {
      const payload = await api('/api/settings/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;
      a.download=`novasphere-export-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { const err = e as Error; notify(`Export impossible : ${err.message}`); }
    finally { setBusy(null); }
  }

  // Signalé (30/08/2026, capture d'écran) : "Thème appliqué localement mais
  // synchronisation impossible : Erreur HTTP 404" à chaque changement de
  // thème sur mobile. Même cause déjà rencontrée et déjà contournée pour
  // saveMail/saveTabOrder/saveTemplates ci-dessus : la route
  // /api/settings/ui n'existe pas côté Vercel (aucune fonction sous
  // /api/settings/ui, seul server.ts — jamais déployé tel quel — la
  // définit). Même contournement ici : upsert direct dans user_ui_settings.
  async function applyTheme(next: string) {
    setTheme(next);
    localStorage.setItem('novasphere:theme', next);
    const shouldLight = next === 'light' || (next === 'system' && window.matchMedia?.('(prefers-color-scheme: light)').matches);
    if (shouldLight) document.documentElement.classList.add('light-mode'); else document.documentElement.classList.remove('light-mode');
    try {
      if (currentUser) {
        const { error } = await supabase
          .from('user_ui_settings')
          .upsert(
            { user_id: currentUser.uid, theme_id: next, updated_at: new Date().toISOString() },
            { onConflict: 'user_id' }
          );
        if (error) throw error;
      }
    } catch (error) { const err = error as Error; notify(`Thème appliqué localement mais synchronisation impossible : ${err.message}`); }
    window.dispatchEvent(new CustomEvent('novasphere:theme-changed', { detail: next }));
  }

  const moveSection = (index: number, direction: -1|1) => { const next=reorder(sectionOrder,index,index+direction); setSectionOrder(next); writeStorage('novasphere:settings-order-v4',next); };
  // Signalé : le glisser-déposer natif (HTML5 draggable + translateY manuel)
  // de la sidebar Paramètres était peu fluide comparé au Kanban (pas
  // d'animation de replacement, pas de retour visuel pendant le survol) —
  // remplacé par @hello-pangea/dnd, la même bibliothèque déjà éprouvée sur
  // Pipeline interne/Tableaux (ProjetsInternes.tsx, KanbanBoardsView.tsx).
  const handleSectionDragEnd = (result: DropResult) => {
    const { source, destination } = result;
    if (!destination || destination.index === source.index) return;
    const next = reorder(sectionOrder, source.index, destination.index);
    setSectionOrder(next);
    writeStorage('novasphere:settings-order-v4', next);
  };
  const saveTabOrder = (next: Array<[string,string]>) => {
    setTabs(next);
    const ids = next.map(x => x[1]);
    localStorage.setItem('novasphere_sidebar_order', JSON.stringify(ids));
    window.dispatchEvent(new Event('novasphere_sidebar_order_changed'));
    // Persistance directe en base (voir saveTemplates) : la route
    // /api/settings/ui ne répond pas en production.
    if (!currentUser) return;
    supabase
      .from('user_ui_settings')
      .upsert({ user_id: currentUser.uid, sidebar_order: ids, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      .then(({ error }) => {
        if (error) console.warn('Erreur sauvegarde ordre sidebar côté serveur :', error);
      });
  };
  const saveContactTypes = (next: string[]) => { setContactTypes(next); writeStorage('novasphere:contact-types', next); window.dispatchEvent(new Event('novasphere:contact-types-changed')); };

  const saveAppearance = (nextColor: string, nextBg: string, nextOpacity: number) => {
    setAccentColor(nextColor);
    setBgImage(nextBg);
    setBgOpacity(nextOpacity);

    localStorage.setItem('novasphere:accent-color', nextColor);
    localStorage.setItem('novasphere:bg-image', nextBg);
    localStorage.setItem('novasphere:bg-opacity', String(nextOpacity));

    updateCssAccentVars(nextColor);

    window.dispatchEvent(
      new CustomEvent('novasphere:appearance-changed', {
        detail: { accentColor: nextColor, bgImage: nextBg, bgOpacity: nextOpacity },
      })
    );
  };

  // Ticket #117 : couleur du calendrier — même mécanisme que saveAppearance
  // mais séparé, pour ne jamais affecter la couleur d'accent générale.
  const saveCalendarColor = (nextColor: string) => {
    setCalendarAccentColor(nextColor);
    localStorage.setItem('novasphere:calendar-accent-color', nextColor);
    updateCssCalendarAccentVars(nextColor);
    window.dispatchEvent(
      new CustomEvent('novasphere:calendar-color-changed', {
        detail: { calendarAccentColor: nextColor },
      })
    );
  };

  const handleUploadBgImage = async (file: File) => {
    try {
      const dataUrl = await fileToDataUrl(file);
      saveAppearance(accentColor, dataUrl, bgOpacity);
      notify('Image de fond personnalisée appliquée avec succès !');
    } catch {
      notify("Erreur lors de l'importation de l'image de fond.");
    }
  };

  const dropTabAt = (toIndex: number) => {
    if (dragTabIndex === null) return;
    if (dragTabIndex !== toIndex) {
      saveTabOrder(reorder(tabs, dragTabIndex, toIndex));
    }
    setDragTabIndex(null);
    setDragTabOverIndex(null);
  };

  const sectionBody = (id: SectionId) => {
    switch (id) {
      case 'drive': return <div className="space-y-4">
        {driveOAuthError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200 flex items-start justify-between gap-3">
            <span>Connexion Google Drive échouée : {driveOAuthError}</span>
            <button onClick={() => setDriveOAuthError(null)} className="text-red-300/70 hover:text-red-200 shrink-0">✕</button>
          </div>
        )}
        <div className="rounded-xl border border-[#1c4448] bg-[#071f21] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-white flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-[#F7BC5F]"/> Stockage Google Drive Personnel & Forfait Utilisateur
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Chaque utilisateur connecté utilise son propre espace de stockage Google Drive personnel ou son forfait Google Workspace d'entreprise.
              </p>
            </div>
            <button onClick={handleConnectUserDrive} disabled={busy === 'connect-drive'} className={goldButton}>
              {busy === 'connect-drive' ? <Loader2 className="w-4 h-4 animate-spin"/> : <Link className="w-4 h-4"/>}
              {userDriveConnected ? 'Drive Personnel Connecté' : 'Connecter mon Google Drive'}
            </button>
          </div>
        </div>
        <div>
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Google Drive par agence / société</p>
          <div className="space-y-2">
            {/* Ticket #228 : logo de la société + ordre imposé (NovaSphere,
                Conseils Finances, ImmoSphera, NovaVisio) — "all" (NovaSphere)
                exclu ici car cette liste concerne les Drive PAR société. */}
            {sortByAgencyOrder(AGENCIES.filter(a=>a.id!=='all')).map(a => <div key={a.id} className="flex items-center gap-3 rounded-xl border border-[#1c4448] bg-[#071f21] p-4"><div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 overflow-hidden p-1"><img src={getAgencyLogo(a.name)} alt="" className="w-full h-full object-contain" /></div><div className="flex-1"><p className="font-semibold text-white">{a.name}</p><p className="text-xs text-slate-400">{driveStatus[a.id]?.google_email ? `Connecté : ${driveStatus[a.id].google_email}` : 'Non connecté'}</p></div><button onClick={()=>onSelectAgency(a)} className="px-3 py-2 rounded-lg bg-white/5 text-xs text-white">Sélectionner</button><button onClick={()=>void connectAgencyDrive(a.id)} className={`px-3 py-2 rounded-lg text-xs font-semibold ${driveStatus[a.id] ? 'bg-white/5 text-slate-300' : 'bg-[#F7BC5F] text-[#061719]'}`}>{driveStatus[a.id] ? 'Reconnecter' : 'Connecter'}</button>{driveStatus[a.id] && <button onClick={()=>disconnectDrive(a.id)} className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300">Déconnecter</button>}</div>)}
          </div>
        </div>

        {/* Ticket #267 : "serais-tu capable de chercher des documents ou
            autres dans kDrive aussi ?" — connexion personnelle kDrive
            (Infomaniak), même principe que le Drive personnel ci-dessus,
            pour que Nova IA puisse y chercher des documents. */}
        <div className="rounded-xl border border-[#1c4448] bg-[#071f21] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-white flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-[#F7BC5F]"/> kDrive (Infomaniak)
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Connectez votre kDrive personnel pour que Nova IA puisse y rechercher des documents ("cherche le contrat Dupont dans kDrive").
              </p>
            </div>
            {kdriveConnected ? (
              <button onClick={handleDisconnectKdrive} disabled={busy === 'kdrive'} className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-300 flex items-center gap-2">
                {busy === 'kdrive' ? <Loader2 className="w-4 h-4 animate-spin"/> : <Link className="w-4 h-4"/>}
                kDrive connecté — Déconnecter
              </button>
            ) : (
              <button onClick={handleConnectKdrive} disabled={busy === 'connect-kdrive'} className={goldButton}>
                {busy === 'connect-kdrive' ? <Loader2 className="w-4 h-4 animate-spin"/> : <Link className="w-4 h-4"/>}
                Connecter kDrive
              </button>
            )}
          </div>
          {kdriveConnected && !kdriveDriveId && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <p className="text-xs text-amber-200">
                L'identifiant de votre kDrive n'a pas pu être détecté automatiquement. Trouvez-le dans l'URL de votre kDrive (le nombre après "/drive/", ex. .../drive/<b>12345</b>/files) et renseignez-le ici :
              </p>
              <div className="flex gap-2">
                <input
                  value={kdriveDriveIdInput}
                  onChange={e => setKdriveDriveIdInput(e.target.value)}
                  placeholder="Identifiant kDrive (ex: 12345)"
                  className={inputClass}
                />
                <button onClick={handleSaveKdriveDriveId} disabled={busy === 'kdrive' || !kdriveDriveIdInput.trim()} className="px-4 py-2 rounded-lg bg-[#F7BC5F] text-[#061719] text-xs font-bold shrink-0 disabled:opacity-50">
                  Enregistrer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>;

      case 'profile': return <div className="space-y-5"><input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={e=>{const f=e.target.files?.[0]; if(f) void uploadAvatar(f); e.currentTarget.value='';}}/><div className="flex flex-col sm:flex-row sm:items-center gap-5"><div className="w-16 h-16 rounded-full bg-[#F7BC5F] overflow-hidden text-[#061719] flex items-center justify-center text-xl font-black border-2 border-[#F7BC5F]/50">{profileAvatar ? <img src={profileAvatar} className="w-full h-full object-cover"/> : (profileName || userProfile?.displayName || currentUser?.email || 'U').charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="text-lg font-bold text-white">{profileName || userProfile?.displayName || 'Mon profil'}</p><p className="text-sm text-slate-400 truncate">{currentUser?.email}</p></div><div className="flex gap-2"><button onClick={()=>avatarInputRef.current?.click()} disabled={busy==='avatar'} className={goldButton}><Camera className="w-4 h-4"/>Changer la photo</button><button onClick={removeAvatar} className="px-4 py-2 rounded-xl bg-[#142f32] text-white text-xs font-semibold">Retirer</button></div></div><div className="grid grid-cols-1 md:grid-cols-2 gap-3"><label className="space-y-2"><span className="text-xs text-slate-400 font-semibold">Nom complet</span><input value={profileName} onChange={e=>setProfileName(e.target.value)} placeholder="Votre nom complet" className={inputClass}/></label><label className="space-y-2"><span className="text-xs text-slate-400 font-semibold">Poste / fonction</span><input value={profileJob} onChange={e=>setProfileJob(e.target.value)} placeholder="Ex: Conseiller en financements" className={inputClass}/></label><label className="space-y-2"><span className="text-xs text-slate-400 font-semibold">Téléphone professionnel</span><input value={profilePhone} onChange={e=>setProfilePhone(e.target.value)} placeholder="06 00 00 00 00" className={inputClass}/></label><label className="space-y-2"><span className="text-xs text-slate-400 font-semibold">Adresse e-mail (immuable)</span><input value={currentUser?.email || ''} disabled className={`${inputClass} opacity-60 cursor-not-allowed`}/></label></div><div className="flex justify-end"><button onClick={saveProfile} disabled={busy==='profile'} className={goldButton}>{busy==='profile'?<Loader2 className="w-4 h-4 animate-spin"/>:<Save className="w-4 h-4"/>}Enregistrer le profil</button></div></div>;

      case 'announcements': return (
        // Refonte (30/08/2026, signalé "plus rectangle plus grand et moins
        // de scrolling") : compose à gauche / historique à droite sur écran
        // large plutôt qu'empilés — l'historique (potentiellement long,
        // toutes les annonces passées) n'allonge plus la page, il défile
        // dans son propre panneau borné en hauteur (voir plus bas).
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start min-w-0 w-full">
        <div className="space-y-5 min-w-0 w-full">
          {/* Formulaire de composition d'annonce */}
          <div className="rounded-2xl nv-activity-shell p-4 sm:p-6 space-y-4 shadow-xl relative overflow-hidden min-w-0 w-full backdrop-blur-xl">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F7BC5F] to-transparent opacity-85" />

            {/* Choix du type (31 octobre) : demandé tout en haut, avant même
                le message — remplace l'interrupteur discret qui vivait plus
                bas dans « 3 Diffusion ». Un sondage ne peut jamais être un
                bandeau (voir plus bas et api/admin/announcements.ts côté
                serveur) : le bouton Bandeau se désactive alors. */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl border border-white/10 bg-black/30 w-full min-w-0">
              <button
                type="button"
                onClick={() => setAnnouncementShowInBanner(false)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wide transition-all cursor-pointer ${
                  !announcementShowInBanner
                    ? 'bg-[#F7BC5F] text-[#061719] shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Bell className="w-4 h-4 shrink-0" /> Annonce
              </button>
              <button
                type="button"
                onClick={() => setAnnouncementShowInBanner(true)}
                disabled={pollEnabled}
                title={pollEnabled ? "Un sondage ne peut pas s'afficher en bandeau" : undefined}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wide transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                  announcementShowInBanner && !pollEnabled
                    ? 'bg-sky-500 text-sky-950 shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Megaphone className="w-4 h-4 shrink-0" /> Bandeau
              </button>
            </div>
            {announcementShowInBanner && !pollEnabled && (
              <p className="text-[11px] text-sky-300/80 px-1 -mt-1">
                Remplace la barre du haut (tablette/ordinateur) jusqu'au clic sur « OK ». Jamais affiché sur mobile, ni pour un sondage.
              </p>
            )}

            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08] min-w-0 gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                {/* Refonte (31 octobre) : numéros d'étape (1 message, 2
                    niveau, 3 diffusion) pour rendre le parcours de
                    composition plus lisible, sans retirer aucun contrôle
                    existant — seulement un regroupement visuel plus clair. */}
                <span className="w-5 h-5 rounded-full bg-[#F7BC5F] text-[#061719] text-[10px] font-black flex items-center justify-center shrink-0">1</span>
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider truncate">Votre message</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Bouton exact de la capture utilisateur — 100% interactif */}
                <button
                  type="button"
                  onClick={() => {
                    toggleAnnouncementDictation();
                    setShowAnnouncementEmojis(true);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] border px-2.5 py-1 rounded-full font-medium transition-all cursor-pointer active:scale-95 shadow-sm ${
                    isListeningAnnouncement
                      ? 'bg-rose-500/25 text-rose-200 border-rose-500/60 ring-2 ring-rose-500/40 animate-pulse'
                      : 'text-amber-300/90 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25 hover:border-amber-500/40'
                  }`}
                  title={isListeningAnnouncement ? 'Arrêter la dictée vocale' : 'Démarrer la dictée vocale et afficher les émoticônes'}
                >
                  {isListeningAnnouncement ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                      <Mic className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="font-bold">Dictée en cours… (cliquer pour arrêter)</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#F7BC5F] shrink-0" />
                      <span>Dictée vocale & émoticônes</span>
                    </>
                  )}
                </button>

                {/* Bouton pour afficher / masquer les émoticônes indépendamment */}
                <button
                  type="button"
                  onClick={() => setShowAnnouncementEmojis((v) => !v)}
                  className={`inline-flex shrink-0 items-center gap-1 text-[11px] border px-2 py-1 rounded-full font-medium transition-all cursor-pointer active:scale-95 shadow-sm ${
                    showAnnouncementEmojis
                      ? 'bg-[#F7BC5F]/25 text-[#F9C977] border-[#F7BC5F]/60'
                      : 'text-slate-300 bg-white/5 hover:bg-white/10 border-white/10'
                  }`}
                  title="Afficher / masquer les émoticônes"
                >
                  <Smile className="w-3.5 h-3.5 text-[#F7BC5F] shrink-0" />
                  <span>Émoticônes</span>
                </button>
              </div>
            </div>

            {/* Bannière active de dictée vocale */}
            {isListeningAnnouncement && (
              <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs animate-pulse shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                  <Mic className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="font-semibold">Microphone actif : parlez naturellement, le texte s'écrit en direct...</span>
                </div>
                <button
                  type="button"
                  onClick={toggleAnnouncementDictation}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/50 text-rose-100 text-xs font-bold transition-colors cursor-pointer"
                >
                  Terminer
                </button>
              </div>
            )}

            {/* Barre rapide d'émoticônes */}
            {showAnnouncementEmojis && (
              <div className="flex items-center gap-1 overflow-x-auto p-2 rounded-xl bg-black/60 border border-white/10 backdrop-blur-md custom-scrollbar animate-fade-in shadow-inner">
                <span className="text-[11px] text-slate-400 font-semibold px-1 shrink-0">Insérer :</span>
                {ANNOUNCEMENT_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => insertAnnouncementEmoji(emoji)}
                    className="w-7 h-7 text-base rounded-lg hover:bg-white/15 active:scale-125 transition-all flex items-center justify-center shrink-0 cursor-pointer"
                    title={`Insérer ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowAnnouncementEmojis(false)}
                  className="ml-auto p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0 transition-colors"
                  title="Fermer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="relative rounded-2xl border border-white/10 bg-black/40 focus-within:border-[#F7BC5F]/70 focus-within:ring-2 focus-within:ring-[#F7BC5F]/20 transition-all overflow-hidden shadow-inner w-full min-w-0">
              <textarea
                rows={3}
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                placeholder="Votre annonce… Vous pouvez dicter à la voix ou insérer des émoticônes."
                className="w-full bg-transparent px-3.5 py-3 text-sm sm:text-base text-white placeholder-slate-500 outline-none resize-y min-h-[90px]"
              />
              <div className="px-3.5 pb-2 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleAnnouncementDictation}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isListeningAnnouncement ? 'text-rose-400 bg-rose-500/20' : 'text-slate-400 hover:text-[#F7BC5F] hover:bg-white/5'
                    }`}
                    title={isListeningAnnouncement ? 'Arrêter la dictée' : 'Dictée vocale'}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAnnouncementEmojis((v) => !v)}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      showAnnouncementEmojis ? 'text-[#F7BC5F] bg-[#F7BC5F]/15' : 'text-slate-400 hover:text-[#F7BC5F] hover:bg-white/5'
                    }`}
                    title="Émoticônes"
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                </div>
                {announcement.trim().length > 0 && (
                  <div className="text-[10px] text-slate-500 font-mono">
                    {announcement.length} caractères
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <span className="w-5 h-5 rounded-full bg-[#F7BC5F] text-[#061719] text-[10px] font-black flex items-center justify-center shrink-0">2</span>
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">Niveau</span>
            </div>
            <NiveauxAnnonce value={announcementLevel} onChange={setAnnouncementLevel} />

            <div className="flex items-center gap-2 pt-1">
              <span className="w-5 h-5 rounded-full bg-[#F7BC5F] text-[#061719] text-[10px] font-black flex items-center justify-center shrink-0">3</span>
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">Diffusion</span>
            </div>
            <div className="space-y-4 rounded-2xl border border-white/10 bg-black/20 p-3.5 sm:p-4 w-full min-w-0">
            <div className="space-y-1.5 w-full min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Lien ou document joint (facultatif)</span>
              <div className="relative rounded-xl border border-white/10 bg-black/40 focus-within:border-[#F7BC5F]/70 focus-within:ring-2 focus-within:ring-[#F7BC5F]/20 transition-all w-full min-w-0">
                <Link className="w-4 h-4 text-[#F7BC5F]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={announcementLink}
                  onChange={(e) => setAnnouncementLink(e.target.value)}
                  placeholder="Lien facultatif — https://… ou un chemin interne"
                  className="w-full bg-transparent pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none truncate"
                />
              </div>
            </div>

            {/* L'agence ouverte est le destinataire. « Une personne » ouvre
                le sélecteur (avatars, filtre, recherche) et la liste démarre
                sur cette agence. */}
            <div className="space-y-1.5 w-full min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Destinataires</span>
              <div className="flex flex-wrap items-center gap-2">
                {!announcementTargetUserId && (
                  <AgencesAnnonce
                    agencyId={selectedAgency.id}
                    selectedIds={announcementAgencyIds}
                    onToggle={(id) => setAnnouncementAgencyIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])}
                  />
                )}
              {(() => {
                const picked = announcementTargetUserId ? users.find((u) => u.id === announcementTargetUserId) : null;
                if (picked) {
                  return (
                    <div className="flex items-center gap-2 rounded-xl border border-[#F7BC5F] bg-[#F7BC5F]/10 ring-2 ring-[#F7BC5F]/40 pl-1.5 pr-2 py-1.5">
                      <div className="w-6 h-6 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center text-[9px] font-bold text-slate-300">
                        {picked.avatar_url ? <img src={picked.avatar_url} alt="" className="w-full h-full object-cover" /> : (picked.full_name || picked.email || '?').slice(0, 2).toUpperCase()}
                      </div>
                      <span className="text-xs font-semibold text-white">{picked.full_name || picked.email}</span>
                      <button type="button" onClick={() => { setUserPickerAgencyFilter(selectedAgency.id !== 'all' ? selectedAgency.id : ''); setShowUserPicker(true); }} className="text-[10px] text-slate-400 hover:text-[#F7BC5F] underline underline-offset-2">changer</button>
                      <button type="button" onClick={() => setAnnouncementTargetUserId('')} className="text-slate-400 hover:text-rose-300">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setUserPickerAgencyFilter(selectedAgency.id !== 'all' ? selectedAgency.id : '');
                      setShowUserPicker(true);
                    }}
                    className="px-3 py-1.5 rounded-full border border-[#1c4448] bg-[#071f21] text-xs font-semibold text-slate-300 hover:border-white/20 flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Une personne
                  </button>
                );
              })()}
            </div>
            </div>
            </div>

          {showUserPicker && (() => {
            const agenceOuverte = agenceUniqueAnnonce(selectedAgency.id);
            const filtreAgence = agenceOuverte?.id || userPickerAgencyFilter;
            const q = userPickerQuery.trim().toLowerCase();
            const filtered = users.filter((u) => {
              if (filtreAgence && !(u.agency_ids || []).includes(filtreAgence)) return false;
              if (!q) return true;
              return (u.full_name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q);
            });
            return (
              <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowUserPicker(false)}>
                <div className="bg-[#0b292b] border border-[#173d40] rounded-2xl w-full max-w-sm max-h-[80vh] flex flex-col overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,.4)]" onClick={(e) => e.stopPropagation()}>
                  <div className="p-4 border-b border-[#173d40] space-y-3 shrink-0">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-white text-sm">Choisir un destinataire</h3>
                      <button type="button" onClick={() => setShowUserPicker(false)} className="text-slate-400 hover:text-white">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        value={userPickerQuery}
                        onChange={(e) => setUserPickerQuery(e.target.value)}
                        placeholder="Rechercher un nom, un email..."
                        autoFocus
                        className="w-full bg-[#071f21] border border-[#1c4448] rounded-lg pl-8 pr-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#F7BC5F]"
                      />
                    </div>
                    {!agenceOuverte && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setUserPickerAgencyFilter('')}
                          className={`flex flex-col items-center gap-1 w-16 px-1.5 py-2 rounded-xl border text-[10px] font-semibold transition-colors ${
                            !userPickerAgencyFilter ? 'border-[#F7BC5F] bg-[#F7BC5F]/10 text-[#F9C977] ring-2 ring-[#F7BC5F]/40' : 'border-[#1c4448] text-slate-400 hover:border-white/20'
                          }`}
                        >
                          <Users className="w-6 h-6" />
                          Toutes
                        </button>
                        {sortByAgencyOrder(AGENCIES.filter((a) => a.id !== 'all')).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setUserPickerAgencyFilter(a.id)}
                            className={`flex flex-col items-center gap-1 w-16 px-1.5 py-2 rounded-xl border text-[10px] font-semibold transition-colors ${
                              userPickerAgencyFilter === a.id ? 'border-[#F7BC5F] bg-[#F7BC5F]/10 text-[#F9C977] ring-2 ring-[#F7BC5F]/40' : 'border-[#1c4448] text-slate-400 hover:border-white/20'
                            }`}
                          >
                            <img src={getAgencyLogo(a.name)} alt="" className="w-6 h-6 object-contain" />
                            <span className="truncate max-w-full">{a.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-0.5">
                    {filtered.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">Aucun utilisateur trouvé.</p>
                    ) : (
                      filtered.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => { setAnnouncementTargetUserId(u.id); setShowUserPicker(false); setUserPickerQuery(''); }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/5 text-left transition-colors"
                        >
                          <div className="w-8 h-8 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-300">
                            {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : (u.full_name || u.email || '?').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">{u.full_name || u.email}</p>
                            {u.full_name && u.email && <p className="text-[10px] text-slate-500 truncate">{u.email}</p>}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

            {/* Sondage */}
            <div className="space-y-3 pt-3 border-t border-white/[0.08]">
              <label className="flex items-center gap-3 text-sm text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pollEnabled}
                  onChange={(e) => {
                    setPollEnabled(e.target.checked);
                    if (e.target.checked) setAnnouncementShowInBanner(false);
                  }}
                  className="w-4 h-4 accent-[#F7BC5F] rounded cursor-pointer"
                />
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white">Ajouter un sondage interactif</span>
                  <span className="text-xs text-slate-400">· les destinataires votent en 1 clic</span>
                </div>
              </label>
              {pollEnabled && (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-black/40 p-4 shadow-inner">
                  {pollOptions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {pollOptions.map((opt, i) => (
                        <span key={i} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-white font-medium shadow-sm">
                          {opt}
                          <button type="button" onClick={() => setPollOptions((cur) => cur.filter((_, idx) => idx !== i))} className="text-slate-400 hover:text-rose-300 ml-1">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={newPollOption}
                      onChange={(e) => setNewPollOption(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPollOption(newPollOption); } }}
                      placeholder="Ajouter un choix de réponse..."
                      className={inputClass}
                    />
                    <button type="button" onClick={() => addPollOption(newPollOption)} disabled={!newPollOption.trim()} className="px-3.5 rounded-xl bg-[#F7BC5F]/20 hover:bg-[#F7BC5F]/30 text-[#F9C977] border border-[#F7BC5F]/40 disabled:opacity-40 transition-colors">
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-400 self-center font-medium">Suggestions :</span>
                    {POLL_OPTION_PRESETS.filter((p) => !pollOptions.includes(p)).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => addPollOption(preset)}
                        className="text-[11px] px-2.5 py-1 rounded-full border border-[#F7BC5F]/30 text-[#F9C977] bg-[#F7BC5F]/5 hover:bg-[#F7BC5F]/15 transition-colors cursor-pointer"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                  {pollOptions.length < 2 && (
                    <p className="text-[11px] text-amber-300 font-medium">Ajoutez au moins 2 choix pour activer le sondage.</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 w-full min-w-0">
              <button
                onClick={publishAnnouncement}
                disabled={!announcement.trim() || busy === 'announcement' || (!announcementTargetUserId && announcementAgencyIds.length === 0)}
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#F7BC5F] via-[#FAD592] to-[#E5A73E] text-slate-950 text-sm font-black flex items-center gap-2.5 shadow-[0_10px_25px_-5px_rgba(247,188,95,0.45)] hover:shadow-[0_12px_30px_-5px_rgba(247,188,95,0.65)] hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 shrink-0"
              >
                {busy === 'announcement' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                ) : (
                  <Megaphone className="w-4 h-4 stroke-[2.5]" />
                )}
                Publier l'annonce
              </button>
            </div>
          </div>
        </div>

        {/* Panneau historique des annonces */}
        <div className={`rounded-2xl nv-bento-dark p-4 sm:p-5 space-y-3.5 shadow-xl min-w-0 w-full relative overflow-hidden backdrop-blur-xl ${showPastAnnouncements ? 'lg:max-h-[calc(100vh-220px)] lg:overflow-y-auto custom-scrollbar' : ''}`}>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F7BC5F]/50 to-transparent" />
            <button
              type="button"
              onClick={() => setShowPastAnnouncements((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left group cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[#F7BC5F]" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 group-hover:text-white transition-colors">
                  Annonces précédentes
                </span>
                {pastAnnouncements.length > 0 && (
                  <span className="text-[10px] font-bold text-[#F7BC5F] bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 px-2 py-0.5 rounded-full">
                    {pastAnnouncements.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 group-hover:text-white">
                <span className="text-[11px] text-slate-500">Lectures</span>
                <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${showPastAnnouncements ? 'rotate-180' : ''}`} />
              </div>
            </button>
            {showPastAnnouncements && (
              <>
            {pastAnnouncements.length > 0 && (
              <div className="flex items-center justify-between gap-2 -mt-1">
                {/* Refonte (31 octobre) : filtre rapide + recherche, pour
                    retrouver une annonce sans dérouler toute la liste. */}
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {([
                    ['toutes', 'Toutes'],
                    ['importantes', 'Importantes'],
                    ['sondages', 'Sondages'],
                  ] as const).map(([valeur, libelle]) => (
                    <button
                      key={valeur}
                      type="button"
                      onClick={() => setAnnouncementHistFilter(valeur)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                        announcementHistFilter === valeur
                          ? 'bg-white/15 text-white'
                          : 'border border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                      }`}
                    >
                      {libelle}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void deleteAllAnnouncements()}
                  disabled={deletingAllAnnouncements}
                  className="shrink-0 flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300 disabled:opacity-50"
                  title="Supprimer toutes les annonces passées"
                >
                  {deletingAllAnnouncements ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                  Tout supprimer
                </button>
              </div>
            )}
            {pastAnnouncements.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  value={announcementHistQuery}
                  onChange={(e) => setAnnouncementHistQuery(e.target.value)}
                  placeholder="Rechercher dans l'historique…"
                  className="w-full bg-black/30 border border-white/10 rounded-full pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-[#F7BC5F]/50"
                />
              </div>
            )}
            {pastAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">Aucune annonce publiée pour l'instant.</p>
            ) : (() => {
              const q = announcementHistQuery.trim().toLowerCase();
              const filtered = pastAnnouncements.filter((a) => {
                if (announcementHistFilter === 'sondages' && !a.is_poll) return false;
                if (announcementHistFilter === 'importantes' && !NIVEAUX_IMPORTANTS.includes((a.level || 'info') as NiveauAnnonce)) return false;
                if (q && !a.message.toLowerCase().includes(q)) return false;
                return true;
              });
              if (filtered.length === 0) {
                return <p className="text-xs text-slate-500 py-4 text-center">Aucune annonce ne correspond à ce filtre.</p>;
              }
              return (
              <div className="space-y-2">
                {filtered.map((a) => {
                  const readers = announcementReaders[a.id] || [];
                  const isOpen = expandedAnnouncementId === a.id;
                  const meta = HIST_LEVEL_META[(a.level || 'info') as NiveauAnnonce] || HIST_LEVEL_META.info;
                  return (
                    <div key={a.id} className="group/item relative rounded-xl border border-white/10 bg-black/50 hover:border-[#F7BC5F]/40 transition-all overflow-hidden shadow-sm flex">
                      <span className={`w-1 shrink-0 ${meta.bar}`} />
                      <div className="flex-1 min-w-0">
                      <div className="w-full flex items-center gap-2 pl-2.5 pr-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => setExpandedAnnouncementId(isOpen ? null : a.id)}
                          className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 mb-1">
                              {/* Demandé (31 octobre) : différencier dès le
                                  premier coup d'œil une annonce plein écran
                                  d'une annonce en bandeau — ce badge de TYPE
                                  est toujours affiché en premier (pas
                                  seulement quand c'est un bandeau), avant le
                                  badge de NIVEAU juste à côté. */}
                              <span className={`text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded flex items-center gap-0.5 ${
                                a.show_in_banner && !a.is_poll ? 'bg-sky-500/15 text-sky-300' : 'bg-white/10 text-slate-300'
                              }`}>
                                {a.show_in_banner && !a.is_poll ? (<><Megaphone className="w-2.5 h-2.5" /> Bandeau</>) : 'Annonce'}
                              </span>
                              <span className={`text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded ${meta.badgeBg} ${meta.badgeText}`}>
                                {a.is_poll ? 'Sondage' : meta.label}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-white truncate">{a.message}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] text-slate-400">{new Date(a.created_at).toLocaleString('fr-FR')}</span>
                              <span className="text-slate-600">·</span>
                              <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                                {readers.length} lecture{readers.length > 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>
                          <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteAnnouncement(a.id)}
                          disabled={deletingAnnouncementId === a.id}
                          title="Supprimer cette annonce"
                          className="w-8 h-8 shrink-0 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 hover:bg-rose-500/20 flex items-center justify-center disabled:opacity-50 cursor-pointer"
                        >
                          {deletingAnnouncementId === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="px-4 pb-3 border-t border-[#1c4448]/60 pt-2 space-y-3">
                          {a.is_poll && (announcementPollOptions[a.id]?.length ?? 0) > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#F9C977]">Résultats du sondage</span>
                              {announcementPollOptions[a.id].map((opt) => {
                                const voters = announcementPollVotes[opt.id] || [];
                                return (
                                  <div key={opt.id} className="text-xs">
                                    <div className="flex items-center justify-between text-slate-300">
                                      <span>{opt.label}</span>
                                      <span className="font-bold text-white">{voters.length}</span>
                                    </div>
                                    {voters.length > 0 && (
                                      <p className="text-[10px] text-slate-500 truncate" title={voters.join(', ')}>{voters.map(nomDuLecteur).join(', ')}</p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">A lu</span>
                            {readers.length === 0 ? (
                              <p className="text-xs text-slate-500">Personne ne l'a encore lue.</p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {readers.map((identifiant, i) => (
                                  <span key={i} title={identifiant} className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">{nomDuLecteur(identifiant)}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      </div>
                    </div>
                  );
                })}
              </div>
              );
            })()}
              </>
            )}
        </div>
        </div>
      );

      case 'notifications': {
        const rows: Array<[string, string, boolean, (v: boolean) => void, React.ComponentType<{ className?: string }>]> = [['Activer les notifications','Affiche le badge sur la cloche.',notificationsEnabled,(v:boolean)=>{setNotificationsEnabled(v);writeStorage('novasphere:notifications-enabled',v);},Bell],['Son à la réception','Joue un son pour les nouvelles notifications.',notificationSound,(v:boolean)=>{setNotificationSound(v);writeStorage('novasphere:notification-sound',v);},Volume2],['Notifications push (mobile / bureau)','Sur CET appareil précis — à activer séparément sur chaque téléphone/ordinateur.',pushEnabled,togglePush,Smartphone],['Rappel quotidien des tâches & RDV','Synchronisé dans profiles.push_daily_reminders.',dailyReminder,setDailyPush,CalendarClock]];
        return (
          <div>
            <div className="divide-y divide-[#173d40]">{rows.map(([title,desc,checked,setter,Icon])=><div key={title} className="py-4 flex items-center gap-4"><Icon className="w-5 h-5 text-slate-400"/><div className="flex-1"><p className="text-sm font-semibold text-white">{title}</p><p className="text-xs text-slate-400 mt-0.5">{desc}</p></div><Toggle checked={checked} onChange={setter}/></div>)}</div>
            {/* Signalé (10 septembre, Pauline) : "permission refusée" sur un
                raccourci Chrome Android, sans savoir où corriger — la
                permission de notification, une fois refusée, ne peut plus
                être redemandée par l'appli (voir même correctif détaillé
                dans NotificationsView.tsx, panneau de la cloche). */}
            {pushNotif.permission === 'denied' && (
              <p className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
                Notifications bloquées pour Nova CRM sur cet appareil : le bouton ci-dessus ne suffira pas tant que ce n'est pas réautorisé manuellement. Sur Android Chrome, touche l'icône 🔒/ⓘ à côté de l'adresse du site → Autorisations → Notifications → Autoriser, puis recharge la page. Détail complet dans « Rappels & Alertes » (icône cloche).
              </p>
            )}
          </div>
        );
      }

      case 'automations': return (
        <div className="space-y-5">
          <div>
            <p className="font-semibold text-white">Nouvelle automatisation</p>
            <p className="text-xs text-slate-400 mt-1">
              Fonctionne même quand l'app est fermée — s'exécute côté serveur, vérifié toutes les 15 minutes.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={newAutomationType}
              onChange={(e) => setNewAutomationType(e.target.value as any)}
              className={inputClass}
            >
              <option value="daily_brief">Récap de ma journée (tâches & rappels)</option>
              <option value="mail_digest">Récap de mes mails non lus</option>
            </select>
            <input
              value={newAutomationTimes}
              onChange={(e) => setNewAutomationTimes(e.target.value)}
              placeholder="09:00 ou 08:00,12:00,15:00,18:00"
              className={inputClass}
            />
            <button onClick={addAutomation} className={goldButton}>
              <Plus className="w-4 h-4" /> Ajouter
            </button>
          </div>

          <div className="space-y-2">
            {loadingAutomations ? (
              <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Chargement...</p>
            ) : automations.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune automatisation configurée.</p>
            ) : (
              automations.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#071f21] border border-[#1c4448]">
                  <div className="flex items-center gap-3 min-w-0">
                    <Clock className="w-4 h-4 text-[#F7BC5F] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {a.type === 'daily_brief' ? 'Récap de ma journée' : 'Récap de mes mails'}
                      </p>
                      <p className="text-xs text-slate-400">{a.times.join(', ')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Toggle checked={a.is_active} onChange={(v) => void toggleAutomation(a.id, v)} />
                    <button onClick={() => void deleteAutomation(a.id)} className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {newAutomationType === 'mail_digest' && (
            <p className="text-[11px] text-slate-500">
              Nécessite d'être connecté à Google Workspace (Gmail) — sinon aucun récap ne sera envoyé pour ce créneau.
            </p>
          )}
        </div>
      );

      case 'pipeline-automations': {
        const stages = pipelineStagesByAgency[newPipelineAutomation.agencyId] || [];
        return (
          <div className="space-y-5">
            <div>
              <p className="font-semibold text-white">Nouvelle automatisation de pipeline</p>
              <p className="text-xs text-slate-400 mt-1">
                Quand un client atteint cette étape, Nova proposera de préparer cet e-mail — jamais d'envoi automatique/silencieux, toujours une confirmation puis un brouillon modifiable.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={newPipelineAutomation.agencyId}
                onChange={(e) => setNewPipelineAutomation((p) => ({ ...p, agencyId: e.target.value, stageName: '' }))}
                className={inputClass}
              >
                {AGENCIES.filter((a) => a.id !== 'all').map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <input
                list="pipeline-automation-stages"
                value={newPipelineAutomation.stageName}
                onChange={(e) => setNewPipelineAutomation((p) => ({ ...p, stageName: e.target.value }))}
                placeholder="Nom de l'étape (ex: Offre de prêt)"
                className={inputClass}
              />
              <datalist id="pipeline-automation-stages">
                {stages.map((s) => <option key={s} value={s} />)}
              </datalist>
              <input
                value={newPipelineAutomation.emailSubject}
                onChange={(e) => setNewPipelineAutomation((p) => ({ ...p, emailSubject: e.target.value }))}
                placeholder="Sujet de l'e-mail"
                className={`${inputClass} sm:col-span-2`}
              />
              <textarea
                value={newPipelineAutomation.emailBody}
                onChange={(e) => setNewPipelineAutomation((p) => ({ ...p, emailBody: e.target.value }))}
                placeholder="Corps de l'e-mail (peut contenir {{prenom}}, {{nom}}...)"
                rows={4}
                className={`${inputClass} sm:col-span-2 resize-y`}
              />
            </div>
            <div className="flex justify-end">
              <button onClick={addPipelineAutomation} className={goldButton}>
                <Plus className="w-4 h-4" /> Créer l'automatisation
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#1c4448]">
              {loadingPipelineAutomations ? (
                <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Chargement...</p>
              ) : pipelineAutomations.length === 0 ? (
                <p className="text-xs text-slate-500">Aucune automatisation de pipeline configurée.</p>
              ) : (
                pipelineAutomations.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#071f21] border border-[#1c4448]">
                    <div className="flex items-center gap-3 min-w-0">
                      <Zap className="w-4 h-4 text-[#F7BC5F] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {AGENCIES.find((ag) => ag.id === a.agency_id)?.name || a.agency_id} — {a.stage_name}
                        </p>
                        <p className="text-xs text-slate-400 truncate">{a.email_subject}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Toggle checked={a.is_active} onChange={(v) => void togglePipelineAutomation(a.id, v)} />
                      <button onClick={() => void deletePipelineAutomation(a.id)} className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      }

      case 'mail': return <div className="space-y-4"><input ref={signatureInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void uploadSignatureImage(f);e.currentTarget.value='';}}/><div className="grid grid-cols-1 lg:grid-cols-2 gap-4"><label className="space-y-2"><span className="text-xs font-semibold text-white flex items-center gap-2"><Code2 className="w-4 h-4 text-[#F7BC5F]"/>Signature HTML</span><textarea value={mailSignature} onChange={e=>setMailSignature(e.target.value)} rows={7} className={`${inputClass} font-mono text-xs`}/></label><div className="space-y-2"><span className="text-xs font-semibold text-white flex items-center gap-2"><ImageIcon className="w-4 h-4 text-[#F7BC5F]"/>Image de signature</span><button onClick={()=>signatureInputRef.current?.click()} className="w-full min-h-[170px] rounded-xl border border-dashed border-[#285057] bg-[#071f21] flex flex-col items-center justify-center text-slate-400 hover:border-[#F7BC5F]/60 overflow-hidden">{mailSignatureImage?<img src={mailSignatureImage} className="max-h-40 object-contain"/>:<><ImageIcon className="w-8 h-8 mb-2"/><span className="text-sm">Importer une image PNG/JPG</span></>}</button></div></div><div className="flex justify-end"><button onClick={saveMail} disabled={busy==='mail'} className={goldButton}><Save className="w-4 h-4"/>Sauvegarder</button></div></div>;


      case 'export': return <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"><div><p className="font-semibold text-white">Exporter mes données</p><p className="text-xs text-slate-400 mt-1">Génère réellement une archive ZIP JSON de vos données accessibles.</p></div><button onClick={exportMyData} disabled={busy==='export'} className={goldButton}><Download className="w-4 h-4"/>Exporter mes données</button></div>;

      case 'event-titles': return <div className="space-y-5"><div className="flex items-center justify-between"><div><p className="font-semibold text-white">Titres des tâches et rendez-vous</p><p className="text-xs text-slate-400 mt-1">Synchronisés sur votre compte, sauvegarde automatique.</p></div><span className="flex items-center gap-1.5 text-xs text-slate-400">{busy==='templates' ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Enregistrement...</> : <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400"/>Enregistré</>}</span></div><div className="grid grid-cols-1 lg:grid-cols-2 gap-6">{([['Tâches',taskTitles,setTaskTitles,newTaskTitle,setNewTaskTitle],['Rendez-vous',appointmentTitles,setAppointmentTitles,newAppointmentTitle,setNewAppointmentTitle]] as const).map(([label,list,setter,newValue,setNewValue])=><div key={label} className="space-y-2"><p className="text-sm font-bold text-white">{label} <span className="text-slate-500">({list.length})</span></p>{list.map((item,index)=><div key={`${item}-${index}`} className="flex items-center gap-2"><span className="text-xs text-slate-500 w-5 text-right">{index+1}</span><input value={item} onChange={e=>{const n=[...list];n[index]=e.target.value;setter(n);}} className={`${inputClass} flex-1 py-2`}/><button onClick={()=>setter(reorder(list,index,index-1))} className="p-2 text-slate-400"><ArrowUp className="w-4 h-4"/></button><button onClick={()=>setter(reorder(list,index,index+1))} className="p-2 text-slate-400"><ArrowDown className="w-4 h-4"/></button><button onClick={()=>setter(list.filter((_,i)=>i!==index))} className="p-2 text-red-500"><Trash2 className="w-4 h-4"/></button></div>)}<div className="flex gap-2 pt-2"><input value={newValue} onChange={e=>setNewValue(e.target.value)} placeholder="Ajouter un titre..." className={inputClass}/><button onClick={()=>{if(!newValue.trim())return;setter([...list,newValue.trim()]);setNewValue('');}} className={goldButton}><Plus className="w-4 h-4"/>Ajouter</button></div></div>)}</div></div>;

      case 'sidebar-order': {
        // Demande explicite (28/08/2026) : "supprime carte pour immosphera
        // dans paramètre et pour conseils finances aussi" — même filtrage
        // que Sidebar.tsx (visibleNavItems) : l'onglet "Carte" (prospection
        // Novavisio, déjà bloquée côté contenu pour les autres agences) ne
        // doit apparaître ici que pour l'agence Novavisio. Sa position
        // d'origine dans `tabs` est conservée (réinsérée telle quelle) pour
        // que réordonner les onglets visibles ne perde jamais sa place.
        const isNovavisioActive = /novavisio/i.test(activeAgency?.name ?? '');
        const carteIndexInTabs = tabs.findIndex(([, path]) => path === 'carte-novavisio');
        const carteEntry = carteIndexInTabs >= 0 ? tabs[carteIndexInTabs] : null;
        const visibleTabs = isNovavisioActive || !carteEntry
          ? tabs
          : tabs.filter(([, path]) => path !== 'carte-novavisio');
        const tabsMenu = ordonnerParFamille(visibleTabs, ([, path]) => path);
        const peutDeplacer = (index: number, sens: -1 | 1) => {
          const voisin = tabsMenu[index + sens];
          if (!voisin) return false;
          const id = tabsMenu[index][1];
          const famille = familleMenu(id);
          return famille !== null && famille === familleMenu(voisin[1]);
        };
        const rebuildFullTabs = (newVisible: Array<[string, string]>): Array<[string, string]> => {
          if (isNovavisioActive || !carteEntry) return newVisible;
          const result = [...newVisible];
          result.splice(Math.min(carteIndexInTabs, result.length), 0, carteEntry);
          return result;
        };
        return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-white">Ordre des onglets dans la barre latérale</p>
              <p className="text-xs text-slate-400 mt-1">
                {isMobile
                  ? 'Le menu est rangé en Activité, Échanges et Agence. L’ordre à l’intérieur d’une famille se règle depuis l’ordinateur et se synchronise ici.'
                  : 'Le menu est rangé en Activité, Échanges et Agence. Glissez une entrée : elle reste dans sa famille. L’ordre est appliqué immédiatement, y compris sur mobile.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                saveTabOrder(DEFAULT_TABS);
                setDragTabIndex(null);
                setDragTabOverIndex(null);
              }}
              className="px-3 py-2 rounded-xl bg-[#102f32] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#184448] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Réinitialiser
            </button>
          </div>

          {/* Signalé : "le glisser-déposer dans Paramètres n'est pas fluide"
              — cette liste utilisait encore l'ancien glisser-déposer HTML5
              natif (translateY calculé à la main), remplacé ici par
              @hello-pangea/dnd, déjà utilisée juste plus bas pour les
              sections (même bibliothèque, même fluidité, cohérent dans tout
              ce fichier). */}
          <DragDropContext
            onDragEnd={(result: DropResult) => {
              const { source, destination } = result;
              if (!destination || destination.index === source.index) return;
              const idSource = tabsMenu[source.index]?.[1];
              const idDestination = tabsMenu[destination.index]?.[1];
              if (!idSource || !idDestination) return;
              const famille = familleMenu(idSource);
              if (famille === null || famille !== familleMenu(idDestination)) return;
              saveTabOrder(rebuildFullTabs(reorder(tabsMenu, source.index, destination.index)));
            }}
          >
            <Droppable droppableId="settings-tabs" isDropDisabled={isMobile}>
              {(dropProvided) => (
                <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="space-y-2 relative">
                  {tabsMenu.map(([label, path], index) => {
                    const NavIcon = NAV_ITEMS.find((n) => n.id === path)?.icon;
                    // Sur mobile, l'ordre des onglets ne se modifie que
                    // depuis la version ordinateur : glisser désactivé.
                    return (
                      <Draggable draggableId={path} index={index} key={path} isDragDisabled={isMobile}>
                        {(dragProvided, dragSnapshot) => (
                          <div
                            ref={dragProvided.innerRef}
                            {...dragProvided.draggableProps}
                            className={`flex items-center gap-3 rounded-xl border px-3 py-3.5 sm:py-2.5 select-none ${
                              dragSnapshot.isDragging
                                ? 'border-[#F7BC5F] bg-[#F7BC5F]/20 shadow-xl ring-2 ring-[#F7BC5F]/40'
                                : 'border-[#1c4448] bg-[#071f21] hover:border-slate-500 transition-colors'
                            }`}
                            style={{ ...dragProvided.draggableProps.style }}
                          >
                            {!isMobile && (
                              <span {...dragProvided.dragHandleProps} className="cursor-grab active:cursor-grabbing shrink-0">
                                <GripVertical className={`w-4 h-4 ${dragSnapshot.isDragging ? 'text-[#F7BC5F]' : 'text-slate-500'}`} />
                              </span>
                            )}
                            {/* Ticket #42 (nouvelle base) : icônes ajoutées (surtout
                                utiles sur mobile, où la liste n'était qu'une colonne
                                de texte nue) — même icône que la barre latérale. */}
                            {NavIcon && (
                              <div className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg bg-white/5 text-[#F9C977] flex items-center justify-center shrink-0">
                                <NavIcon className="w-5 h-5 sm:w-4 sm:h-4" />
                              </div>
                            )}
                            <span className="font-semibold text-base sm:text-sm text-white flex-1 truncate">{label}</span>
                            {titreFamille(path) && (
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">{titreFamille(path)}</span>
                            )}
                            {!isMobile && dragSnapshot.isDragging && (
                              <span className="text-[10px] font-bold text-[#F7BC5F] uppercase tracking-wider bg-[#F7BC5F]/20 px-2 py-0.5 rounded-full border border-[#F7BC5F]/40">
                                Déplacement...
                              </span>
                            )}
                            {/* Signalé : sur mobile, l'ordre ne se règle plus qu'depuis
                                l'ordinateur (glisser-déposer), qui se synchronise ici
                                en direct — ces flèches n'ont donc plus lieu d'être sur
                                mobile (retirées, comme demandé). */}
                            {!isMobile && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={!peutDeplacer(index, -1)}
                                  onClick={() => saveTabOrder(rebuildFullTabs(reorder(tabsMenu, index, index - 1)))}
                                  className="p-1.5 text-slate-400 hover:text-[#F7BC5F] rounded-lg hover:bg-white/5 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                                  title="Monter"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!peutDeplacer(index, 1)}
                                  onClick={() => saveTabOrder(rebuildFullTabs(reorder(tabsMenu, index, index + 1)))}
                                  className="p-1.5 text-slate-400 hover:text-[#F7BC5F] rounded-lg hover:bg-white/5 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                                  title="Descendre"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </Draggable>
                    );
                  })}
                  {dropProvided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        </div>
      );
      }

      case 'home-tiles': return <div className="space-y-4">
        <div>
          <p className="font-semibold text-white">Raccourcis masqués de l'accueil</p>
          <p className="text-xs text-slate-400 mt-1">Un raccourci supprimé depuis la grille d'accueil atterrit ici au lieu d'être perdu. Réaffichez-le quand vous voulez.</p>
        </div>
        {hiddenHomeTiles.length === 0 ? (
          <div className="rounded-xl bg-[#071f21] border border-[#1c4448] px-4 py-6 text-center text-sm text-slate-400">
            Aucun raccourci masqué pour le moment.
          </div>
        ) : (
          <div className="space-y-2">
            {hiddenHomeTiles.map((tile) => (
              <div key={tile.id} className="flex items-center gap-3 rounded-xl bg-[#071f21] border border-[#1c4448] px-3 py-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-[#F7BC5F] shrink-0">
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <span className="flex-1 text-sm text-white font-semibold truncate">{tile.title}</span>
                <button onClick={() => restoreHomeTile(tile.id)} className={goldButton}>
                  <Eye className="w-4 h-4" />Réafficher
                </button>
              </div>
            ))}
          </div>
        )}
      </div>;

      case 'corbeille-clients': return <div className="space-y-4">
        <div>
          <p className="font-semibold text-white">Corbeille des clients</p>
          <p className="text-xs text-slate-400 mt-1">Depuis le 3 septembre, supprimer une fiche client — depuis Clients ou depuis le pipeline — la met ici au lieu de l'effacer. Ses rappels, rendez-vous et documents restent attachés. Restaurez-la quand vous voulez.</p>
        </div>
        {corbeilleErreur ? (
          <div className="rounded-xl bg-red-900/20 border border-red-500/30 px-4 py-3 text-sm text-red-200">{corbeilleErreur}</div>
        ) : corbeille.length === 0 ? (
          <div className="rounded-xl bg-[#071f21] border border-[#1c4448] px-4 py-6 text-center text-sm text-slate-400">La corbeille est vide.</div>
        ) : (
          <div className="space-y-2">
            {corbeille.map((fiche) => (
              <div key={fiche.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl bg-[#071f21] border border-[#1c4448] px-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white font-semibold truncate">{fiche.full_name || 'Fiche sans nom'}</p>
                  <p className="text-xs text-slate-400 truncate">
                    {[fiche.email, fiche.phone].filter(Boolean).join(' · ') || 'Sans coordonnées'} · mise à la corbeille le {new Date(fiche.deleted_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{AGENCIES.find((a) => matchesAgency(fiche.agency_id || '', a.id))?.name || 'société inconnue'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => restaurerFiche(fiche.id)} className={goldButton}><RotateCcw className="w-4 h-4" />Restaurer</button>
                  {isAdmin && (
                    <button onClick={() => effacerDefinitivement(fiche)} className="px-3 py-2 rounded-xl bg-red-900/30 border border-red-500/30 text-red-300 text-xs font-bold flex items-center gap-2 hover:bg-red-900/50" title="Réservé au super admin">
                      <Trash2 className="w-4 h-4" />Effacer
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>;

      case 'journal-clients': return <div className="space-y-4">
        <div>
          <p className="font-semibold text-white">Journal des contacts</p>
          <p className="text-xs text-slate-400 mt-1">Chaque création, modification, mise à la corbeille, restauration ou effacement d'une fiche client est inscrit ici, avec qui, quand, et la fiche complète avant et après. Une fiche effacée se recrée depuis sa dernière version, sans toucher au reste de la base.</p>
        </div>
        <input value={journalRecherche} onChange={(e) => setJournalRecherche(e.target.value)} placeholder="Rechercher un nom, une personne, une action…" className={inputClass} />
        {journalErreur ? (
          <div className="rounded-xl bg-red-900/20 border border-red-500/30 px-4 py-3 text-sm text-red-200">{journalErreur}</div>
        ) : journalFiltre.length === 0 ? (
          <div className="rounded-xl bg-[#071f21] border border-[#1c4448] px-4 py-6 text-center text-sm text-slate-400">Aucune ligne pour le moment.</div>
        ) : (
          <div className="space-y-2">
            {journalFiltre.map((ligne) => (
              <div key={ligne.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl bg-[#071f21] border border-[#1c4448] px-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white font-semibold truncate">
                    <span className={`inline-block mr-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${ligne.action === 'suppression' ? 'bg-red-900/40 text-red-200' : ligne.action === 'corbeille' ? 'bg-amber-900/40 text-amber-200' : ligne.action === 'creation' || ligne.action === 'restauration' ? 'bg-emerald-900/40 text-emerald-200' : 'bg-white/10 text-slate-300'}`}>{libelleAction[ligne.action] || ligne.action}</span>
                    {nomFiche(ligne)}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {new Date(ligne.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {ligne.user_email || 'utilisateur inconnu'}
                    {' · '}{AGENCIES.find((a) => matchesAgency(ligne.agency_id || '', a.id))?.name || 'société inconnue'}
                  </p>
                </div>
                {ligne.action === 'suppression' && (
                  <button onClick={() => recreerDepuisJournal(ligne)} className={goldButton}><RotateCcw className="w-4 h-4" />Recréer la fiche</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>;

      case 'contact-types': return <div className="space-y-4"><div className="flex items-center justify-between"><div><p className="font-semibold text-white">Types de contact</p><p className="text-xs text-slate-400 mt-1">La liste est utilisée par la création d'un client.</p></div><button onClick={()=>saveContactTypes(DEFAULT_CONTACT_TYPES)} className="px-3 py-2 rounded-xl bg-[#102f32] text-white text-xs font-semibold flex items-center gap-2"><RotateCcw className="w-4 h-4"/>Réinitialiser</button></div><div className="space-y-2">{contactTypes.map((item,index)=><div key={`${item}-${index}`} className="flex items-center gap-2"><div className="flex-1 rounded-xl bg-[#071f21] border border-[#1c4448] px-3 py-2 text-sm text-white">{item}</div><button onClick={()=>saveContactTypes(reorder(contactTypes,index,index-1))} className="p-2 text-slate-400"><ArrowUp className="w-4 h-4"/></button><button onClick={()=>saveContactTypes(reorder(contactTypes,index,index+1))} className="p-2 text-slate-400"><ArrowDown className="w-4 h-4"/></button><button onClick={()=>saveContactTypes(contactTypes.filter((_,i)=>i!==index))} className="p-2 text-red-500"><Trash2 className="w-4 h-4"/></button></div>)}</div><div className="flex gap-2"><input value={newContactType} onChange={e=>setNewContactType(e.target.value)} placeholder="Nouveau type de contact" className={inputClass}/><button onClick={()=>{if(!newContactType.trim())return;saveContactTypes([...contactTypes,newContactType.trim()]);setNewContactType('');}} className={goldButton}><Plus className="w-4 h-4"/>Ajouter</button></div></div>;

      case 'quick-actions': {
        if (!actionsRapides) return null;
        // Maquette validée par Sylvain le 17/12/2026 : panneau rangé en
        // SOCIÉTÉ (cartes logo + nom) → APPARENCE (Mode jour/nuit, Skin)
        // → AIDE ; icônes de ligne dans des pastilles dorées.
        const enteteSection = (titre: string) => (
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{titre}</p>
        );
        const pastilleIcone = (Icone: React.ComponentType<{ className?: string }>) => (
          <span className="w-10 h-10 rounded-full border border-[#F7BC5F]/40 bg-[#F7BC5F]/10 flex items-center justify-center shrink-0">
            <Icone className="w-5 h-5 text-[#F7BC5F]" />
          </span>
        );
        const ligne = (Icone: React.ComponentType<{ className?: string }>, titre: string, desc: string, action: () => void, label: string) => (
          <div key={titre} className="py-4 flex items-center gap-4">
            {pastilleIcone(Icone)}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">{titre}</p>
              <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
            </div>
            <button type="button" onClick={action} className="px-3.5 py-2 rounded-xl bg-white/10 nv-effet-jaune border border-[#F7BC5F]/50 text-xs font-bold text-[#F9C977] cursor-pointer shrink-0">{label}</button>
          </div>
        );
        return (
          <div className="space-y-7">
            <div>
              {enteteSection('Société')}
              <AgencyLogoSwitcher
                variant="cartes"
                agencies={agencesDisponibles(AGENCIES, userProfile)}
                selectedId={selectedAgency.id}
                onSelect={(agency) => onSelectAgency(agency)}
              />
            </div>
            <div>
              {enteteSection('Apparence')}
              <div className="divide-y divide-[#173d40]">
                <div className="py-4 flex items-center gap-4">
                  {pastilleIcone(Palette)}
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-white">Mode jour / nuit</p>
                    <p className="text-xs text-slate-400 mt-0.5">{actionsRapides.isDarkMode ? 'Mode nuit actif' : 'Mode jour actif'}</p>
                  </div>
                  <Toggle checked={!actionsRapides.isDarkMode} onChange={() => actionsRapides.onToggleTheme()} />
                </div>
                <div className="py-4 flex items-center gap-4 flex-wrap">
                  {pastilleIcone(Shapes)}
                  <div className="flex-1 min-w-[150px]">
                    <p className="text-sm font-semibold text-white">Skin — Forme des icônes</p>
                    <p className="text-xs text-slate-400 mt-0.5">Tuiles de l'accueil, pour la société active.</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0" role="group" aria-label="Forme des icônes de l'accueil">
                    {([['round', 'Rondes'], ['square', 'Rectangulaires']] as Array<[FormeIcones, string]>).map(([valeur, libelle]) => {
                      const actif = formeIcones === valeur;
                      return (
                        <button
                          key={valeur}
                          type="button"
                          aria-pressed={actif}
                          onClick={() => choisirFormeIcones(valeur)}
                          className={`px-3.5 py-1.5 rounded-full border text-xs font-bold transition-all cursor-pointer ${
                            actif
                              ? 'bg-[#F7BC5F] text-slate-950 border-[#F7BC5F]'
                              : 'bg-white/[0.04] text-slate-300 border-white/15 hover:border-white/30'
                          }`}
                        >
                          {libelle}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div>
              {enteteSection('Aide')}
              <div className="divide-y divide-[#173d40]">
                {ligne(Sparkles, 'Tutoriel', 'Revoir la visite guidée de NovaCRM.', actionsRapides.onOpenTutorial, 'Ouvrir')}
                {ligne(Camera, 'Réserver la caméra', 'Réserver la caméra 360.', actionsRapides.onOpenCameraReservation, 'Ouvrir')}
                {ligne(Mic, 'Dictée vocale client', 'Dicter une note vers une fiche client.', actionsRapides.onOpenClientDictation, 'Ouvrir')}
                {currentUser?.uid === '4f6eea64-ce42-40ff-b0cd-bbd68cb5ca29' && ligne(Zap, "Diagnostic d'écran", "Affiche les dimensions réelles de la page (plein écran, Safari, appareil pliable).", () => { basculerDiagnosticEcran(); }, 'Afficher / masquer')}
                {isAdmin && ligne(Upload, 'Import SQL', 'Importer des fiches depuis un fichier SQL.', actionsRapides.onOpenSqlImport, 'Ouvrir')}
              </div>
            </div>
          </div>
        );
      }

      case 'skin': {
        // Aperçu fidèle à l'accueil : mêmes dégradés que les vraies tuiles
        // (rangée de raccourcis mobile), pictogrammes blancs, libellé dessous.
        const apercuSkin: Array<{ Icon: React.ComponentType<{ className?: string }>; gradient: string; label: string }> = [
          { Icon: MessageSquare, gradient: 'from-[#00B4DB] via-[#0083B0] to-[#005C8A]', label: 'Chat' },
          { Icon: Mail, gradient: 'from-[#1E3A8A] via-[#1E293B] to-[#0F172A]', label: 'Mail' },
          { Icon: Calendar, gradient: 'from-[#059669] via-[#047857] to-[#064E3B]', label: 'Agenda' },
          { Icon: Bell, gradient: 'from-[#8B1E3F] via-[#63142A] to-[#3B0A18]', label: 'Rappels' },
        ];
        const optionsSkin: Array<{ value: FormeIcones; label: string; desc: string }> = [
          { value: 'round', label: 'Icônes rondes', desc: 'Les tuiles de votre accueil deviennent des cercles.' },
          { value: 'square', label: 'Icônes rectangulaires', desc: 'L’aspect actuel de votre accueil, inchangé.' },
        ];
        return (
          <div className="space-y-5">
            <div className="space-y-3">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Shapes className="w-4 h-4 text-[#F7BC5F]" /> Forme des icônes de l'accueil
              </label>
              <p className="text-xs text-slate-400 leading-relaxed">
                Choisissez la forme des tuiles de votre accueil. L'effet est immédiat.
                Ce choix est personnel : il s'applique à votre accueil pour la société
                active{activeAgency?.name ? ` (${activeAgency.name})` : ''} et ne change rien pour les autres utilisateurs.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {optionsSkin.map(({ value, label, desc }) => {
                  const selectionne = formeIcones === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => choisirFormeIcones(value)}
                      aria-pressed={selectionne}
                      className={`p-4 rounded-xl border text-left transition-all ${
                        selectionne
                          ? 'border-[#F7BC5F] bg-[#F7BC5F]/10 shadow-md ring-1 ring-[#F7BC5F]/30'
                          : 'border-[#1c4448] bg-[#071f21] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex gap-2.5">
                          {apercuSkin.map(({ Icon, gradient, label: libelle }) => (
                            <div key={libelle} className="flex flex-col items-center gap-1">
                              <span className={`w-11 h-11 ${value === 'round' ? 'rounded-full' : 'rounded-xl'} bg-gradient-to-br ${gradient} border border-white/10 shadow-md flex items-center justify-center relative overflow-hidden`}>
                                <span className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <Icon className="w-5 h-5 text-white relative" />
                              </span>
                              <span className="text-[9px] font-semibold text-slate-300">{libelle}</span>
                            </div>
                          ))}
                        </div>
                        {selectionne && (
                          <span className="w-5 h-5 shrink-0 rounded-full bg-[#F7BC5F] text-[#07191b] flex items-center justify-center font-bold text-xs">
                            ✓
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-white">{label}</p>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      }

      case 'appearance': return (
        <div className="space-y-8">
          {/* Theme mode */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#F7BC5F]" /> Mode de thème
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                ['dark', 'Sombre Nova CRM', 'Thème par défaut recommandé pour le confort visuel.'],
                ['light', 'Clair', 'Thème lumineux à fort contraste.'],
                ['system', 'Système', 'S\'adapte automatiquement aux préférences de votre appareil.'],
              ].map(([value, label, desc]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => void applyTheme(value)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    theme === value
                      ? 'border-[#F7BC5F] bg-[#F7BC5F]/10 shadow-md ring-1 ring-[#F7BC5F]/30'
                      : 'border-[#1c4448] bg-[#071f21] hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Palette className={`w-5 h-5 ${theme === value ? 'text-[#F7BC5F]' : 'text-slate-400'}`} />
                    {theme === value && (
                      <span className="w-5 h-5 rounded-full bg-[#F7BC5F] text-[#07191b] flex items-center justify-center font-bold text-xs">
                        ✓
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-white">{label}</p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Interface colors */}
          <div className="space-y-3 pt-2 border-t border-[#173d40]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F7BC5F]" /> Couleurs d'interface (12 variations)
              </label>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
                Couleur active : {INTERFACE_COLORS.find(c => c.hex.toLowerCase() === accentColor.toLowerCase())?.name || 'Or Élégance'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Personnalisez la couleur d'accentuation des boutons, boutons d'action et surbrillances de l'interface.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {INTERFACE_COLORS.map((color) => {
                const isSelected = accentColor.toLowerCase() === color.hex.toLowerCase();
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => saveAppearance(color.hex, bgImage, bgOpacity)}
                    className={`p-3 rounded-2xl border text-left transition-all flex flex-col items-start gap-2 relative overflow-hidden group ${
                      isSelected
                        ? 'border-white bg-white/10 ring-2 ring-white/30 shadow-lg scale-[1.02]'
                        : 'border-[#1c4448] bg-[#071f21] hover:border-slate-500 hover:bg-[#0c2e32]'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className="w-7 h-7 rounded-full shadow-inner border border-white/30 shrink-0 transition-transform group-hover:scale-110"
                        style={{ backgroundColor: color.hex }}
                      />
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs shadow-md">
                          ✓
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-white truncate w-full">{color.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{color.hex}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ticket #117 : couleur du calendrier (Agenda), indépendante de
              la couleur d'accent générale ci-dessus. */}
          <div className="space-y-3 pt-2 border-t border-[#173d40]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#F7BC5F]" /> Couleur du calendrier
              </label>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-300">
                Couleur active : {INTERFACE_COLORS.find(c => c.hex.toLowerCase() === calendarAccentColor.toLowerCase())?.name || 'Or Élégance'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Choisissez la couleur de l'Agenda (jour en cours, rendez-vous, boutons) indépendamment du reste de l'interface.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {INTERFACE_COLORS.map((color) => {
                const isSelected = calendarAccentColor.toLowerCase() === color.hex.toLowerCase();
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => saveCalendarColor(color.hex)}
                    className={`p-3 rounded-2xl border text-left transition-all flex flex-col items-start gap-2 relative overflow-hidden group ${
                      isSelected
                        ? 'border-white bg-white/10 ring-2 ring-white/30 shadow-lg scale-[1.02]'
                        : 'border-[#1c4448] bg-[#071f21] hover:border-slate-500 hover:bg-[#0c2e32]'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className="w-7 h-7 rounded-full shadow-inner border border-white/30 shrink-0 transition-transform group-hover:scale-110"
                        style={{ backgroundColor: color.hex }}
                      />
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs shadow-md">
                          ✓
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-white truncate w-full">{color.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{color.hex}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background image selection */}
          <div className="space-y-4 pt-2 border-t border-[#173d40]">
            <input
              ref={bgFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadBgImage(file);
                e.currentTarget.value = '';
              }}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#F7BC5F]" /> Image de fond d'écran au choix
                </label>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choisissez une image prédéfinie, téléchargez une image personnelle ou collez un lien d'image.
                </p>
              </div>
              <button
                type="button"
                onClick={() => bgFileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-[#0e3034] border border-[#1f4f55] hover:border-[#F7BC5F] text-white text-xs font-bold flex items-center gap-2 shrink-0 transition-colors"
              >
                <Upload className="w-4 h-4 text-[#F7BC5F]" />
                Importer mon image
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PRESET_BACKGROUNDS.map((preset) => {
                const isSelected = bgImage === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => saveAppearance(accentColor, preset.url, bgOpacity)}
                    className={`h-24 rounded-2xl border relative overflow-hidden text-left transition-all group ${
                      isSelected
                        ? 'border-[#F7BC5F] ring-2 ring-[#F7BC5F]/50 shadow-xl scale-[1.02]'
                        : 'border-[#1c4448] hover:border-slate-400'
                    }`}
                  >
                    {preset.url ? (
                      <img
                        src={preset.url}
                        alt={preset.name}
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#061719] flex items-center justify-center">
                        <X className="w-6 h-6 text-slate-500" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-2.5 flex flex-col justify-between">
                      <div className="flex justify-end">
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#F7BC5F] text-[#07191b] flex items-center justify-center font-bold text-xs shadow-md">
                            ✓
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-white drop-shadow-md truncate">{preset.name}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2">
              <input
                type="url"
                value={customBgInput}
                onChange={(e) => setCustomBgInput(e.target.value)}
                placeholder="Ou coller une URL d'image (ex: https://images.unsplash.com/...)"
                className={`${inputClass} text-xs flex-1`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!customBgInput.trim()) return;
                  saveAppearance(accentColor, customBgInput.trim(), bgOpacity);
                  setCustomBgInput('');
                  notify("URL d'image de fond appliquée.");
                }}
                disabled={!customBgInput.trim()}
                className={goldButton}
              >
                <Check className="w-4 h-4" /> Appliquer URL
              </button>
              {bgImage && (
                <button
                  type="button"
                  onClick={() => saveAppearance(accentColor, '', bgOpacity)}
                  className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs font-semibold hover:bg-red-500/20 shrink-0"
                >
                  Effacer le fond
                </button>
              )}
            </div>
          </div>

          {/* Opacity slider */}
          <div className="space-y-3 pt-2 border-t border-[#173d40]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#F7BC5F]" /> Intensité de l'opacité de l'image de fond
              </label>
              <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#F7BC5F]/20 border border-[#F7BC5F]/30 text-[#F7BC5F]">
                {bgOpacity}%
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Ajustez l'intensité de l'image de fond pour maintenir une parfaite lisibilité de votre espace de travail.
            </p>

            <div className="flex items-center gap-4 bg-[#071f21] border border-[#1c4448] p-4 rounded-2xl">
              <span className="text-xs text-slate-400 font-bold shrink-0">5% (Discret)</span>
              <input
                type="range"
                min="5"
                max="100"
                step="5"
                value={bgOpacity}
                // La section entière est "draggable" (réorganisation des
                // blocs de Paramètres) — sans ceci, cliquer sur la réglette
                // déclenchait le drag HTML5 du bloc au lieu de déplacer le
                // curseur.
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onMouseDown={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const newOpacity = Number(e.target.value);
                  setBgOpacity(newOpacity);
                  saveAppearance(accentColor, bgImage, newOpacity);
                }}
                className="flex-1 accent-[#F7BC5F] cursor-pointer h-2 bg-[#173d40] rounded-lg"
              />
              <span className="text-xs text-slate-400 font-bold shrink-0">100% (Intense)</span>
            </div>
          </div>
        </div>
      );
      default: return null;
    }
  };

  // Ticket "Paramètres/Nova/Utilisateurs/Annonces" (9/16) : la section
  // affichée à droite est toujours celle sélectionnée dans la barre
  // latérale — si `openSection` ne correspond à aucune section visible
  // pour ce compte (ex. rôle changé en cours de session, ou état initial
  // `null`), on retombe simplement sur la première section disponible
  // plutôt que d'afficher un volet de contenu vide.
  const activeSection = (openSection && orderedSections.find((s) => s.id === openSection)) || orderedSections[0] || null;
  const ActiveIcon = activeSection?.icon;

  return (
    <div className="nv-parametres px-4 sm:px-6 lg:px-8 pt-1 sm:pt-2 pb-16 max-w-7xl mx-auto space-y-6 text-white min-h-full">
      {/* Signalé (30/08/2026) : "en haut il y a du texte transparent... la
          tuile ne prend pas de suite le plein écran" — cet en-tête générique
          (titre "Paramètres" + Déconnexion) posé à même la photo de fond
          était à peine lisible et retardait l'affichage du contenu réel en
          arrivant par un raccourci direct (tuile Annonce). La carte
          "Annonces" a déjà son propre titre — en-tête générique masqué
          dans ce contexte, contenu affiché dès le haut de l'écran.
          Déconnexion reste accessible via le menu du profil, en haut à
          droite de l'appli. */}
      {/* Revu (30/08/2026, capture à l'appui) : "rajoute un fond sur les
          textes en haut" — la remarque au-dessus disait déjà "à peine
          lisible" mais n'avait été traitée qu'en le masquant dans UN
          contexte précis (tuile Annonce) ; le problème de fond restait
          entier partout ailleurs. Fond opaque ajouté pour de bon ici. */}
      {!focusedFromTile && (
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-2 bg-[#0a1e20]/95 border border-white/10 rounded-2xl p-4">
        <div className="w-11 h-11 rounded-xl bg-[#F7BC5F]/10 border border-[#F7BC5F]/25 text-[#F7BC5F] flex items-center justify-center">
          <Settings className="w-6 h-6"/>
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-white">Paramètres</h1>
          <p className="text-sm text-slate-400">
            {isAdmin ? 'Gestion des utilisateurs et des agences' : 'Vos préférences personnelles'}
          </p>
        </div>
        <button onClick={logout} className="px-4 py-2 rounded-xl border border-red-500/30 bg-red-500/5 text-red-400 text-sm font-semibold flex items-center gap-2">
          <LogOut className="w-4 h-4"/>Déconnexion
        </button>
      </div>
      )}

      {/* Refonte en deux volets — barre latérale (tous les onglets, jamais
          perdus) + contenu complet à droite, sans rechargement de page.
          `overscroll-contain` : empêche l'effet "tirer pour actualiser" du
          navigateur mobile de se déclencher en bas de page (il rechargeait
          l'appli et faisait retomber sur Accueil). */}
      <div className="flex flex-col md:flex-row gap-5 md:gap-6 items-start">
        {!focusedFromTile && (
        // Demande explicite (30/08/2026) : "prend pour de largeur sur
        // l'écran pour le panneau de gauche" — w-64 (256px) coupait la
        // plupart des libellés ("Raccourcis masq...", "Titres des
        // tâches...", capture à l'appui). Élargi à w-80 (320px).
        <nav className="w-full md:w-80 md:shrink-0 md:sticky md:top-4">
          {/* Mobile : un bouton qui ouvre la liste des sections en feuille
              verticale (comme la barre latérale de l'ordinateur), plutôt
              qu'une rangée tassée qui défile horizontalement. */}
          <button
            type="button"
            onClick={() => setMobileSectionsOpen(true)}
            className="flex md:hidden w-full items-center gap-3 px-4 py-3 rounded-2xl bg-[#0b292b]/90 border border-[#173d40] text-left"
          >
            <MenuIcon className="w-4 h-4 text-[#F7BC5F] shrink-0" />
            <span className="flex-1 min-w-0 flex items-center gap-2 text-sm font-bold text-white">
              {ActiveIcon && <ActiveIcon className="w-4 h-4 text-[#F7BC5F] shrink-0" />}
              <span className="truncate">{activeSection?.label || 'Choisir une section'}</span>
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {mobileSectionsOpen && createPortal(
            <div className="md:hidden fixed inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true">
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setMobileSectionsOpen(false)}
                className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
              />
              <div className="relative bg-[#0b292b] border-t border-[#1c4448] rounded-t-3xl max-h-[75vh] flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,.4)] animate-in slide-in-from-bottom-full duration-300">
                <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-[#173d40] shrink-0">
                  <span className="w-10 h-1 rounded-full bg-white/20 absolute left-1/2 -translate-x-1/2 top-2" />
                  <h3 className="font-bold text-white text-sm">Paramètres</h3>
                  <button type="button" onClick={() => setMobileSectionsOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="overflow-y-auto custom-scrollbar p-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                  {orderedSections.map((section) => {
                    const Icon = section.icon;
                    const active = activeSection?.id === section.id;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => { setOpenSection(section.id); setMobileSectionsOpen(false); }}
                        className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-semibold text-left transition-colors ${
                          active ? 'bg-[#F7BC5F] text-slate-950' : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="flex-1 min-w-0 truncate">{section.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>,
            document.body
          )}

          {/* Ordinateur/tablette : panneau avec fond visible, liste
              verticale réordonnable par glisser-déposer fluide (même
              bibliothèque que le Kanban) ou par les flèches. */}
          <div className="hidden md:block rounded-2xl border border-[#173d40] bg-[#0b292b]/90 shadow-[0_10px_30px_rgba(0,0,0,.12)] p-2">
            <DragDropContext onDragEnd={handleSectionDragEnd}>
              <Droppable droppableId="settings-sections">
                {(dropProvided) => (
                  <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="flex flex-col gap-1">
                    {orderedSections.map((section, index) => {
                      const Icon = section.icon;
                      const active = activeSection?.id === section.id;
                      return (
                        <Draggable draggableId={section.id} index={index} key={section.id}>
                          {(dragProvided, dragSnapshot) => (
                            <div
                              ref={dragProvided.innerRef}
                              {...dragProvided.draggableProps}
                              id={`settings-section-${section.id}`}
                              // Demande explicite (30/08/2026) : "sépare
                              // chaque élément par un liseret entre les
                              // onglets de gauche" — bordure fine entre
                              // chaque ligne (jamais avant la première, pour
                              // ne pas doubler le cadre du panneau).
                              className={`group/row flex items-center gap-0.5 rounded-xl ${index > 0 ? 'border-t border-white/10 pt-1' : ''} ${dragSnapshot.isDragging ? 'bg-[#0e3336] shadow-xl' : 'transition-colors'}`}
                              style={{ ...dragProvided.draggableProps.style }}
                            >
                              <span
                                {...dragProvided.dragHandleProps}
                                className="cursor-grab active:cursor-grabbing p-1.5 shrink-0 text-slate-600 opacity-0 group-hover/row:opacity-100 transition-opacity"
                              >
                                <GripVertical className="w-3.5 h-3.5 hover:text-[#F7BC5F]" />
                              </span>
                              <button
                                type="button"
                                onClick={() => setOpenSection(section.id)}
                                className={`flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-left transition-all ${
                                  active
                                    ? 'bg-[#F7BC5F] text-slate-950'
                                    : 'text-slate-300 hover:text-white nv-effet-jaune'
                                }`}
                              >
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="flex-1 min-w-0 truncate">{section.label}</span>
                              </button>
                              <div className="flex flex-col shrink-0 opacity-0 group-hover/row:opacity-100 transition-opacity pr-0.5">
                                <button type="button" onClick={() => moveSection(index, -1)} className="p-0.5 text-slate-600 hover:text-[#F7BC5F]">
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button type="button" onClick={() => moveSection(index, 1)} className="p-0.5 text-slate-600 hover:text-[#F7BC5F]">
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {dropProvided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          </div>
        </nav>
        )}

        {/* Signalé (5 septembre) : « on ne peut pas scroller tout en bas » —
            marge de respiration ajoutée en bas SUR TÉLÉPHONE seulement
            (pb-24 au lieu de p-5 partout) : la fin du contenu (ex. le texte
            sous la réglette d'opacité de l'image de fond) se retrouvait
            juste au ras de la barre de navigation du bas, sans marge de
            sécurité. Rien ne change à partir du format tablette (sm:p-6,
            comme avant). */}
        <div className="flex-1 min-w-0 w-full rounded-3xl border border-t-white/20 border-l-white/15 border-r-white/5 border-b-black/50 bg-[#07191c]/90 backdrop-blur-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7),inset_0_1px_2px_rgba(255,255,255,0.18)] p-6 sm:p-8 pb-24 relative">
          <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#F7BC5F]/50 to-transparent" />
            <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#F7BC5F]/10 blur-3xl" />
          </div>
          {activeSection && ActiveIcon ? (
            <>
              {/* En-tête enrichi de section */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b border-white/10 relative z-10 min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#F7BC5F]/25 via-amber-500/15 to-[#F7BC5F]/5 border border-[#F7BC5F]/50 flex items-center justify-center text-[#F7BC5F] shadow-[0_0_20px_rgba(247,188,95,0.3)] shrink-0">
                    <ActiveIcon className="w-6 h-6 drop-shadow" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-black text-white text-xl sm:text-2xl tracking-tight flex items-center gap-2">
                      {activeSection.label}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                      {activeSection.id === 'announcements'
                        ? "Diffusez des alertes d'agence, actualités prioritaires et sondages interactifs à vos équipes"
                        : "Gestion et personnalisation"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 self-end sm:self-auto shrink-0">
                  {/* Pilule « société active » retirée le 17/12/2026
                      (maquette validée par Sylvain) : elle doublait le
                      sélecteur Société du panneau Actions rapides. Le ×
                      de fermeture, lui, est conservé seul. */}
                  {onClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      title="Fermer et retourner à l'accueil"
                      className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer shadow-sm active:scale-95"
                    >
                      <X className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  )}
                </div>
              </div>
              {sectionBody(activeSection.id)}
            </>
          ) : (
            <p className="text-sm text-slate-400">Aucune section disponible.</p>
          )}
        </div>
      </div>
    </div>
  );
}