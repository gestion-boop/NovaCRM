import React from 'react';
import { useAppUpdateStatus } from '@/lib/updateStatus';
import { useModaleOuverte } from '@/hooks/useModaleOuverte';
import { Bell, Home, Menu, Plus, Search, Settings } from 'lucide-react';

interface DesktopBottomDockProps {
  currentNav: string;
  onNavigate: (nav: string) => void;
  onToggleMenu: () => void;
  onOpenNouveauLead: () => void;
  onOpenSearch: () => void;
  onOpenNova: () => void;
  onOpenNotifications: () => void;
  unreadCount: number;
  // Test : sur les fenêtres de travail, la barre se replie en un bouton burger
  // en bas à gauche qui la déplie à la demande.
  repliable?: boolean;
  /** Conservé pour compatibilité : le voile couvre désormais tout l'écran (App.tsx, couche nv-veil). */
  teinte?: number;
  actifs?: Partial<Record<'menu' | 'plus' | 'nova' | 'search' | 'bell', boolean>>;
}

// Test (branche test uniquement) : barre du bas tablette/ordinateur, même
// style que la barre mobile. Sur les fenêtres de travail (Pipeline...), elle
// remplace la barre du haut pour libérer la place en hauteur.
const btn = 'relative flex items-center justify-center w-[52px] h-[52px] rounded-full text-white hover:text-[#F7BC5F] transition-all cursor-pointer active:scale-95';
const actif = 'bg-white/[0.14] !text-[#e8c87a]';

export const DesktopBottomDock: React.FC<DesktopBottomDockProps> = ({
  currentNav, onNavigate, onToggleMenu, onOpenNouveauLead, onOpenSearch, onOpenNova, onOpenNotifications, unreadCount, repliable = false, teinte = 0, actifs = {},
}) => {
  const { isUpdatePending } = useAppUpdateStatus();
  const modaleOuverte = useModaleOuverte();
  const rouge = isUpdatePending || unreadCount > 0;
  // Un choix dans la barre dépliée la referme.
  const ap = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { f(...a); };
  const pilule = (
    <div className="pointer-events-auto flex items-center justify-between w-full rounded-full bg-[rgba(13,24,21,0.94)] backdrop-blur-[14px] border border-[rgba(216,178,106,0.42)] shadow-[0_24px_54px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.07)] px-[clamp(14px,2.4vw,30px)] py-2.5">

      <button onClick={ap(() => onNavigate('accueil'))} title="Accueil" aria-label="Accueil" className={`${btn} ${currentNav === 'accueil' ? actif : ''}`}>
        <Home className="w-[27px] h-[27px]" strokeWidth={1.8} />
      </button>
      <button onClick={ap(onToggleMenu)} title="Menu" aria-label="Menu" className={`${btn} ${actifs.menu ? actif : ''}`}>
        <Menu className="w-[27px] h-[27px]" strokeWidth={1.8} />
      </button>
      <button onClick={ap(onOpenNouveauLead)} title="Créer un lead" aria-label="Créer un lead" className={`${btn} ${actifs.plus ? actif : ''}`}>
        <Plus className="w-[27px] h-[27px]" strokeWidth={1.8} />
      </button>
      <button onClick={ap(onOpenNova)} title="Nova" aria-label="Nova" className="relative flex items-center justify-center w-[62px] h-[62px] active:scale-90 transition-transform cursor-pointer group">
        <span className={`flex items-center justify-center w-13 h-13 rounded-full bg-[#0a2528]/95 border-2 border-[#F7BC5F] ring-2 ring-[#F7BC5F]/30 shadow-[0_0_14px_rgba(247,188,95,0.4)] group-hover:scale-105 transition-transform ${actifs.nova ? 'bg-[#F7BC5F]/35' : ''}`} style={{ width: 62, height: 62 }}>
          <svg viewBox="0 0 48 48" fill="none" stroke="#e8c87a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9" aria-hidden="true"><path d="M24 6v6"/><circle cx="24" cy="5" r="2.4" fill="#e8c87a"/><rect x="9" y="13" width="30" height="24" rx="8"/><circle cx="18" cy="24" r="2.2" fill="#fff7e0" stroke="none"/><circle cx="30" cy="24" r="2.2" fill="#fff7e0" stroke="none"/><path d="M18 31c2 2 10 2 12 0"/></svg>
        </span>
      </button>
      <button onClick={ap(onOpenSearch)} title="Rechercher" aria-label="Rechercher" className={`${btn} ${actifs.search ? actif : ''}`}>
        <Search className="w-[27px] h-[27px]" strokeWidth={1.8} />
      </button>
      <button onClick={ap(onOpenNotifications)} title="Notifications" aria-label="Notifications" className={`${btn} ${actifs.bell ? actif : ''}`}>
        <Bell className={`w-6 h-6 ${rouge ? 'text-rose-400 animate-pulse' : 'text-emerald-400'} hover:text-[#F7BC5F]`} strokeWidth={1.8} />
        {rouge && (
          <span className="absolute -top-0.5 -right-1 min-w-[26px] h-[26px] px-1 rounded-full bg-rose-500 text-white text-[12.5px] font-bold flex items-center justify-center border-2 border-[#0d1815]">
            {unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : '!'}
          </span>
        )}
      </button>
      <button onClick={ap(() => onNavigate('parametres'))} title="Paramètres" aria-label="Paramètres" className={`${btn} ${currentNav === 'parametres' ? actif : ''}`}>
        <Settings className="w-[27px] h-[27px]" strokeWidth={1.8} />
      </button>
    </div>
  );
  const masque = modaleOuverte ? 'opacity-0 translate-y-6 invisible' : '';
  // Fenêtres de travail : le bouton Retour est dans la barre du haut.
  if (repliable) return null;
  return (
    <nav data-barre-bas className={`hidden md:flex fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] w-[min(640px,calc(100vw-24px))] justify-center pointer-events-none select-none transition-all duration-200 ${masque}`} >
      {pilule}
    </nav>
  );
};

export default DesktopBottomDock;
