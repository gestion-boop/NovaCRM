import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import BuildStamp from './BuildStamp';
import {
  Home, LayoutDashboard, Users, GitFork, FolderKanban, Calendar,
  Bell, MessageSquare, Mail, UserPlus, FileText, FileEdit,
  LifeBuoy, Settings, ChevronDown, ChevronRight, LogOut, Menu, UserRound,
  Building2, Calculator,
  GraduationCap, Sparkles, Camera as CameraIcon, X, Map as MapIcon, Sun, Moon,
  ExternalLink, Search,
} from 'lucide-react';
import { AGENCIES, Agency } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { getAgencyLogo, agencesDisponibles } from '@/lib/agency-logos';
import { grouperMenu } from '@/lib/famillesMenu';
import './Sidebar.css';

export interface SidebarProps {
  currentNav: string;
  onSelectNav: (nav: string) => void;
  selectedAgency: Agency;
  onSelectAgency: (agency: Agency) => void;
  onSignOut: () => void;
  userEmail?: string | null;
  onOpenProfile?: () => void;
  tourOpen?: boolean;
  unreadRemindersCount?: number;
  unreadNotificationsCount?: number;
  unreadMessagesCount?: number;
  unreadMailCount?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSearchMobile?: () => void;
  onNewClientMobile?: () => void;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
  // Onglets (7 octobre, web et app installée, pas mobile — voir App.tsx,
  // `canUseTabs`) : présent seulement quand la fonctionnalité est
  // disponible, undefined sinon pour masquer le bouton "nouvel onglet"
  // partout ailleurs (mobile).
  onOpenInNewTab?: (navId: string) => void;
}

export const NAV_ITEMS = [
  { id: 'accueil', label: 'Accueil', icon: Home },
  { id: 'tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'pipeline', label: 'Pipeline', icon: GitFork },
  { id: 'projets-internes', label: 'Projets internes', icon: FolderKanban },
  { id: 'agenda', label: 'Agenda', icon: Calendar },
  { id: 'rappels', label: 'Rappels', icon: Bell },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'mail', label: 'Mail', icon: Mail },
  { id: 'equipe', label: 'Équipe', icon: UserPlus },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'notes', label: 'Notes', icon: FileEdit },
  { id: 'support', label: 'Support', icon: LifeBuoy },
  { id: 'parametres', label: 'Paramètres', icon: Settings },
  { id: 'assistant-ia', label: 'Nova', icon: Sparkles },
  { id: 'reserver-camera', label: 'Réserver caméra', icon: CameraIcon },
  { id: 'immosphera360', label: 'Immosphera360', icon: Building2 },
  // Académy : bibliothèque de procédures de l'agence. Réservée à ImmoSphera
  // (filtrée juste en dessous, comme la carte Novavisio). Elle figure dans le
  // menu ET dans les tuiles : une entrée de menu se trouve toujours, une
  // tuile dépend de la grille enregistrée de chacun.
  { id: 'academy', label: 'Académy', icon: GraduationCap },
  // Carte de prospection Novavisio (accès aussi filtré côté composant, voir
  // CarteProspectionView.tsx) — même principe que Immosphera360 ci-dessus.
  { id: 'carte-novavisio', label: 'Carte', icon: MapIcon },
  // Comptabilité (6 septembre, Conseils Finances) : prévisionnel de
  // trésorerie sur 12 mois. « Que par les super admins, Mélanie et Sylvain,
  // c'est tout » — filtrée juste en dessous comme carte-novavisio/academy,
  // et re-vérifiée côté contenu dans ComptabiliteView.tsx.
  { id: 'comptabilite', label: 'Comptabilité', icon: Calculator },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentNav,
  onSelectNav,
  selectedAgency,
  onSelectAgency,
  onSignOut,
  userEmail,
  onOpenProfile,
  tourOpen = false,
  unreadRemindersCount = 0,
  unreadNotificationsCount = 0,
  unreadMessagesCount = 0,
  unreadMailCount = 0,
  mobileOpen = false,
  onCloseMobile,
  onSearchMobile,
  onNewClientMobile,
  isDarkMode,
  onToggleTheme,
  onOpenInNewTab,
}) => {
  const { userProfile, currentUser, activeAgency } = useAuth();
  const [showAgencyMenu, setShowAgencyMenu] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [expanded, setExpanded] = useState({ echanges: false, agence: false });
  const closeRef = useRef<HTMLButtonElement>(null);
  const launchRef = useRef<HTMLElement | null>(null);
  const mobileActionRef = useRef<(() => void) | null>(null);
  const launchMobileAction = (action: () => void) => {
    mobileActionRef.current = action;
    onCloseMobile?.();
  };

  // Demande explicite (28/08/2026) : "supprime carte pour immosphera dans
  // paramètre et pour conseils finances aussi" — l'onglet "Carte" (carte de
  // prospection Novavisio) était déjà bloqué CÔTÉ CONTENU pour les autres
  // agences (voir CarteProspectionView.tsx, "Cette carte est réservée aux
  // membres de l'agence Novavisio"), mais l'entrée restait visible dans le
  // menu quelle que soit l'agence active, y compris ImmoSphera et Conseils
  // Finances — même principe que canSeeNovavisio dans AccueilGrid.tsx.
  const isNovavisioActive = /novavisio/i.test(activeAgency?.name ?? '');
  const isImmospheraActive = /immosphera/i.test(activeAgency?.name ?? '');
  // 3 septembre : « Réserver caméra pour Conseils Finances ne doit jamais
  // apparaître » — même règle que la tuile (AccueilGrid, tuileVisible).
  const isConseilsFinancesActive = /conseil|finance/i.test(activeAgency?.name ?? '');
  // Comptabilité (6 septembre) : « que par les super admins, Mélanie et
  // Sylvain » — même identification que estDirectionCF dans Dashboard.tsx
  // (nom/email plutôt que le rôle, Mélanie n'étant pas super admin).
  const identiteUtilisateur = `${userProfile?.displayName || currentUser?.displayName || ''} ${userProfile?.email || currentUser?.email || ''}`;
  const estDirectionCF = /grazia|melanie|gestion@immosphera\.fr/i.test(identiteUtilisateur);
  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) =>
          (item.id !== 'carte-novavisio' || isNovavisioActive) &&
          (item.id !== 'academy' || isImmospheraActive) &&
          (item.id !== 'reserver-camera' || !isConseilsFinancesActive) &&
          (item.id !== 'comptabilite' || (isConseilsFinancesActive && estDirectionCF))
      ),
    [isNovavisioActive, isImmospheraActive, isConseilsFinancesActive, estDirectionCF]
  );

  // Filter available agencies according to user rights/profile
  // Règle partagée avec la rangée de logos de l'en-tête (ordre du ticket #228).
  const availableAgencies = useMemo(() => agencesDisponibles(AGENCIES, userProfile), [userProfile]);

  // Read sidebar order & visibility from localStorage
  const [navOrder, setNavOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('novasphere_sidebar_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((id: string) => id === 'messagerie' ? 'chat' : id === 'immosphera' ? 'assistant-ia' : id);
        }
      }
    } catch (err) {
      console.warn('Erreur lecture ordre sidebar:', err);
    }
    return NAV_ITEMS.map((item) => item.id);
  });

  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const saved = localStorage.getItem('novasphere_sidebar_order');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setNavOrder(parsed.map((id: string) => id === 'messagerie' ? 'chat' : id === 'immosphera' ? 'assistant-ia' : id));
          }
        }
      } catch (err) {
        console.warn('Erreur stockage sidebar:', err);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('novasphere_sidebar_order_changed', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('novasphere_sidebar_order_changed', handleStorageChange);
    };
  }, []);

  // L'ordre des onglets est désormais sauvegardé côté serveur (page
  // Paramètres). On le récupère ici aussi, au démarrage, pour que l'ordre
  // suive l'utilisateur d'un appareil/navigateur à l'autre — même s'il n'a
  // jamais ouvert Paramètres sur cet appareil-là (le localStorage seul ne
  // suffisait pas, il ne persistait que dans le navigateur courant).
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/settings/bootstrap', { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const order = data?.ui?.sidebar_order;
        if (Array.isArray(order) && order.length) {
          const normalized = order.map((id: string) => (id === 'messagerie' ? 'chat' : id === 'immosphera' ? 'assistant-ia' : id));
          localStorage.setItem('novasphere_sidebar_order', JSON.stringify(normalized));
          if (!cancelled) setNavOrder(normalized);
        }
      } catch (err) {
        console.warn('Erreur synchronisation ordre sidebar depuis le serveur :', err);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser?.uid]);

  const orderedNavItems = useMemo(() => {
    const navMap = new Map(visibleNavItems.map((item) => [item.id, item]));
    const result: typeof NAV_ITEMS = [];

    navOrder.forEach((id) => {
      const found = navMap.get(id);
      if (found) {
        result.push(found);
        navMap.delete(id);
      }
    });

    // append any missing items
    navMap.forEach((item) => result.push(item));
    return result;
  }, [navOrder, visibleNavItems]);

  const handleNavClick = (navId: string) => {
    onSelectNav(navId);
    if (onCloseMobile) onCloseMobile();
  };

  const quickIds = ['clients', 'pipeline', 'rappels', 'agenda'];
  const quickItems = quickIds.map(id => orderedNavItems.find(item => item.id === id)).filter(item => item !== undefined);
  const { accueil, familles } = grouperMenu(orderedNavItems.filter(item => !quickIds.includes(item.id)));
  const settings = orderedNavItems.find(item => item.id === 'parametres');
  const displayName = userProfile?.displayName || currentUser?.displayName || 'Utilisateur';
  const displayEmail = userProfile?.email || currentUser?.email || userEmail || '';
  // Le suffixe d'un profil peut désigner une autre entité que la société active.
  const nomMenu = displayName.replace(/\s*\([^)]+\)\s*$/, '').trim() || displayName;
  const initial = nomMenu.charAt(0).toUpperCase();
  const canChangeAgency = availableAgencies.length > 1;

  useEffect(() => {
    if (mobileOpen) return;
    setShowAgencyMenu(false);
    setShowAccount(false);
    setExpanded({ echanges: false, agence: false });
  }, [mobileOpen]);

  function countFor(id: string) {
    switch (id) {
      case 'notifications': return unreadNotificationsCount;
      case 'rappels': return unreadRemindersCount;
      case 'chat': return unreadMessagesCount;
      case 'mail': return unreadMailCount;
      default: return 0;
    }
  }

  function renderItem(item: (typeof NAV_ITEMS)[number], quick = false) {
    const Icon = item.icon;
    const count = countFor(item.id);
    const label = item.id === 'chat' ? 'Chat Équipe' : item.label;
    return (
      <div key={item.id} className={quick ? 'nv-menu-item nv-menu-tile' : 'nv-menu-item'}>
        <button type="button" className="nv-menu-destination"
          aria-current={currentNav === item.id ? 'page' : undefined}
          data-tour={`nav-${item.id}`} onClick={() => handleNavClick(item.id)}>
          <span className="nv-menu-icon"><Icon size={17} aria-hidden="true" /></span>
          <span className="nv-menu-item-label">{label}</span>
          {count > 0 && <span className="nv-menu-badge">{count > 99 ? '99+' : count}</span>}
          {!quick && item.id === 'parametres' && <ChevronRight className="nv-menu-chevron" size={16} aria-hidden="true" />}
        </button>
        {onOpenInNewTab && item.id !== 'assistant-ia' && (
          <button type="button" className="nv-menu-new-tab" aria-label={`Ouvrir « ${label} » dans un nouvel onglet`}
            title="Ouvrir dans un nouvel onglet"
            onClick={() => { onOpenInNewTab(item.id); onCloseMobile?.(); }}>
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <Dialog.Root open={mobileOpen} modal={!tourOpen} onOpenChange={open => { if (!open) onCloseMobile?.(); }}>
      <Dialog.Portal>
        {tourOpen ? <div className="nv-menu-backdrop" aria-hidden="true" onClick={onCloseMobile} /> : <Dialog.Overlay className="nv-menu-backdrop" />}
        <Dialog.Content id="novasphere-nav-menu" className="nv-menu-panel"
          aria-modal={tourOpen ? undefined : true}
          onOpenAutoFocus={event => {
            if (document.activeElement instanceof HTMLElement) launchRef.current = document.activeElement;
            event.preventDefault();
            if (!tourOpen) closeRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            const action = mobileActionRef.current;
            mobileActionRef.current = null;
            if (action) action();
            else if (!tourOpen && launchRef.current?.isConnected) launchRef.current.focus({ preventScroll: true });
          }}>
          <div className="nv-menu-handle" aria-hidden="true" />
          <header className="nv-menu-heading">
            <span className="nv-menu-emblem"><Menu size={19} aria-hidden="true" /></span>
            <div className="nv-menu-heading-copy">
              <Dialog.Title className="nv-menu-title">Menu</Dialog.Title>
              <Dialog.Description className="nv-menu-muted">Navigation et paramètres</Dialog.Description>
            </div>
            <Dialog.Close ref={closeRef} type="button" className="nv-menu-close" aria-label="Fermer le menu"><X size={20} /></Dialog.Close>
          </header>

          <div className="nv-menu-scroll">
            <section className="nv-menu-agency-section" aria-label="Agence active">
              <p className="nv-menu-caption">Agence active</p>
              {canChangeAgency ? (
                <button type="button" id="nv-menu-agency-trigger" className="nv-menu-agency" aria-label={`Changer d’agence : ${selectedAgency.name}`}
                  aria-expanded={showAgencyMenu} aria-controls="nv-menu-agency-list"
                  onClick={() => setShowAgencyMenu(open => !open)}>
                  <span className="nv-menu-agency-logo"><img src={getAgencyLogo(selectedAgency.name)} alt="" /></span>
                  <span className="nv-menu-agency-text"><strong>{selectedAgency.name}</strong><small>Changer d’agence</small></span>
                  <ChevronDown size={17} className="nv-menu-chevron" aria-hidden="true" />
                </button>
              ) : (
                <div className="nv-menu-agency">
                  <span className="nv-menu-agency-logo"><img src={getAgencyLogo(selectedAgency.name)} alt="" /></span>
                  <span className="nv-menu-agency-text"><strong>{selectedAgency.name}</strong><small>Société affectée</small></span>
                </div>
              )}
              {canChangeAgency && (
                <div id="nv-menu-agency-list" className="nv-menu-agency-list" hidden={!showAgencyMenu}>
                  {availableAgencies.map(agency => (
                    <button key={agency.id} type="button" aria-pressed={agency.id === selectedAgency.id}
                      onClick={() => {
                        if (agency.id !== selectedAgency.id) onSelectAgency(agency);
                        setShowAgencyMenu(false);
                        document.getElementById('nv-menu-agency-trigger')?.focus({ preventScroll: true });
                      }}>
                      <img src={getAgencyLogo(agency.name)} alt="" /><span>{agency.name}</span>
                      {agency.id === selectedAgency.id && <small>Active</small>}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <nav aria-label="Navigation principale">
              <p className="nv-menu-caption">Accès rapides</p>
              <div className="nv-menu-quick">{quickItems.map(item => renderItem(item, true))}</div>
              <p className="nv-menu-caption nv-menu-nav-caption">Navigation</p>
              <div className="nv-menu-list">
                {onSearchMobile && <button type="button" className="nv-menu-destination" onClick={() => launchMobileAction(onSearchMobile)}>
                  <span className="nv-menu-icon"><Search size={17} aria-hidden="true" /></span>
                  <span className="nv-menu-item-label">Rechercher dans le CRM</span>
                </button>}
                {onNewClientMobile && <button type="button" className="nv-menu-destination" onClick={() => launchMobileAction(onNewClientMobile)}>
                  <span className="nv-menu-icon"><UserPlus size={17} aria-hidden="true" /></span>
                  <span className="nv-menu-item-label">Nouveau client</span>
                </button>}
                {accueil && renderItem(accueil)}
                {familles.find(groupe => groupe.id === 'activite')?.items.map(item => renderItem(item))}
                {familles.map(groupe => {
                  if (groupe.id === 'activite') return null;
                  const groupId = groupe.id;
                  const items = groupe.items.filter(item => item.id !== 'parametres');
                  if (!items.length) return null;
                  const isOpen = tourOpen || expanded[groupId];
                  const Icon = groupId === 'echanges' ? MessageSquare : Building2;
                  const counts = items.reduce((total, item) => total + countFor(item.id), 0);
                  return (
                    <React.Fragment key={groupId}>
                      <button type="button" className="nv-menu-destination nv-menu-group" aria-expanded={isOpen}
                        aria-controls={`nv-menu-group-${groupId}`} onClick={() => setExpanded(prev => ({ ...prev, [groupId]: !prev[groupId] }))}>
                        <span className="nv-menu-icon"><Icon size={17} aria-hidden="true" /></span>
                        <span className="nv-menu-item-label">{groupId === 'echanges' ? 'Échanges' : 'Outils de l’agence'}</span>
                        {counts > 0 && <span className="nv-menu-badge">{counts > 99 ? '99+' : counts}</span>}
                        <ChevronRight size={16} className="nv-menu-chevron" aria-hidden="true" />
                      </button>
                      <div id={`nv-menu-group-${groupId}`} className="nv-menu-sublist" hidden={!isOpen}>
                        {items.map(item => renderItem(item))}
                      </div>
                    </React.Fragment>
                  );
                })}
                {settings && renderItem(settings)}
              </div>
            </nav>
          </div>

          <footer className="nv-menu-footer">
            <button type="button" className="nv-menu-account" aria-expanded={showAccount} aria-controls="nv-menu-account-panel"
              onClick={() => setShowAccount(open => !open)}>
              <span className="nv-menu-avatar" aria-hidden="true">{initial}</span>
              <span><strong>Mon compte</strong><small>Profil et déconnexion</small></span>
              <ChevronRight size={16} className="nv-menu-chevron" aria-hidden="true" />
            </button>
            <div id="nv-menu-account-panel" className="nv-menu-account-panel" hidden={!showAccount}>
              <div className="nv-menu-account-identity"><strong>{nomMenu}</strong>{displayEmail && <small>{displayEmail}</small>}</div>
              {onOpenProfile && <button type="button" onClick={() => { onOpenProfile(); onCloseMobile?.(); }}><UserRound size={15} /> Mon profil</button>}
              <button type="button" onClick={onSignOut}><LogOut size={15} /> Déconnexion</button>
            </div>
            {onToggleTheme && (
              <button type="button" className="nv-menu-mode" role="switch" aria-label="Mode sombre" aria-checked={!!isDarkMode} onClick={onToggleTheme}>
                {isDarkMode ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
                <strong>Mode {isDarkMode ? 'sombre' : 'clair'}</strong>
                <span className="nv-menu-toggle" aria-hidden="true"><i /></span>
              </button>
            )}
            <div className="nv-menu-build"><BuildStamp /></div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default Sidebar;
