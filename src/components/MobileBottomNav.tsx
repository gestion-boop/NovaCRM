import React, { useEffect, useRef, useState } from 'react';
import { Columns3, Home, Menu, MicOff, Plus, Search, Settings, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { mobileHomePalette } from './MobileHomeControls';
import { useModaleOuverte } from '@/hooks/useModaleOuverte';

interface MobileBottomNavProps {
  isDarkMode?: boolean;
  currentNav: string;
  onNavigate: (nav: string) => void;
  onOpenMobileMenu?: () => void;
  onOpenNouveauLead?: () => void;
  onOpenSearch?: () => void;
  // Éléments « ouverts » (recherche, +, Nova) : icône jaune tant qu'ils le sont.
  actifs?: Partial<Record<'plus' | 'nova' | 'search', boolean>>;
  onOpenNotifications: () => void;
  // Ouvre Nova et démarre la dictée dans la zone de saisie.
  onOpenDictation: () => void;
  unreadMessagesCount?: number;
  unreadNotificationsCount?: number;
  unreadRemindersCount?: number;
}

// Barre du bas : Accueil, +, micro Nova, Recherche, Paramètres.
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  isDarkMode = false,
  currentNav,
  onNavigate,
  onOpenMobileMenu,
  onOpenNouveauLead,
  onOpenSearch,
  actifs = {},
  onOpenDictation,
}) => {
  // Demande explicite (24 octobre) : « quand on scroll vers le bas, la
  // barre du bas disparaît et dès qu'on scroll vers le haut elle
  // réapparaît de suite ». Le défilement de toute l'appli se fait dans
  // <main> (voir le commentaire au-dessus de <main> dans App.tsx), jamais
  // sur `window` — d'où un écouteur posé directement sur cet élément
  // plutôt que sur `window`, qui ne verrait jamais défiler quoi que ce
  // soit. Petit seuil (6px) avant de réagir : sans lui, le léger rebond
  // élastique iOS en haut/bas de liste faisait clignoter la barre pour
  // rien ; toujours visible tant qu'on est près du tout-haut (24px).
  const { activeAgency } = useAuth();
  const palette = mobileHomePalette(activeAgency?.name, (activeAgency as { slug?: string } | null)?.slug, isDarkMode);
  const [visible, setVisible] = useState(true);
  const modaleOuverte = useModaleOuverte();
  const lastScrollTopRef = useRef(0);

  useEffect(() => {
    setVisible(true);
  }, [currentNav]);

  useEffect(() => {
    if (currentNav === 'accueil') {
      setVisible(true);
      return;
    }
    const scrollEl = document.querySelector('main');
    if (!scrollEl) return;
    lastScrollTopRef.current = scrollEl.scrollTop;
    let autoShowTimer: ReturnType<typeof setTimeout> | null = null;

    const handleScroll = () => {
      const top = scrollEl.scrollTop;
      const delta = top - lastScrollTopRef.current;
      const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
      const isNearBottom = maxScroll - top < 80;

      // Signalé en revue (25 octobre) : `lastScrollTopRef` était réassigné à
      // CHAQUE événement scroll, même quand aucun des seuils n'était
      // franchi — un défilement lent (un événement par image, donc par ex.
      // ~2-3px à 60Hz) ne faisait alors jamais franchir le seuil, les petits
      // écarts ne s'additionnant jamais. On ne déplace maintenant l'ancre
      // que lorsqu'un seuil est vraiment franchi (ou tout en haut/bas), pour
      // que les écarts dans le même sens se cumulent entre deux mises à jour.
      if (top <= 32 || isNearBottom) {
        setVisible(true);
        lastScrollTopRef.current = top;
      } else if (delta > 15) {
        setVisible(false);
        lastScrollTopRef.current = top;
      } else if (delta < -8) {
        setVisible(true);
        lastScrollTopRef.current = top;
      }

      if (autoShowTimer) clearTimeout(autoShowTimer);
      autoShowTimer = setTimeout(() => {
        setVisible(true);
      }, 1400);
    };
    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', handleScroll);
      if (autoShowTimer) clearTimeout(autoShowTimer);
    };
  }, [currentNav]);

  // Ce nouveau dock ne change ni les raccourcis des sous-vues ni les gestes iOS.
  if (currentNav === 'accueil') {
    const buttons = [
      { label: 'Accueil', Icon: Home, iconColor: palette.icons.blue, action: () => onNavigate('accueil'), current: true },
      { label: 'Clients', Icon: Users, iconColor: palette.icons.teal, action: () => onNavigate('clients') },
      { label: 'Dicter à Nova', Icon: MicOff, iconColor: palette.icons.mic, action: onOpenDictation, voice: true },
      { label: 'Pipeline', Icon: Columns3, iconColor: palette.icons.purple, action: () => onNavigate('pipeline') },
      { label: 'Menu', Icon: Menu, iconColor: palette.icons.neutral, action: onOpenMobileMenu || (() => onNavigate('parametres')) },
    ];
    return <nav data-barre-bas aria-label="Navigation principale" className={`${modaleOuverte ? 'invisible opacity-0 ' : ''}md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t px-1 pt-1.5 pb-[calc(.35rem+env(safe-area-inset-bottom,0px))]`}
      style={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.ink }}>
      {buttons.map(({ label, Icon, action, current, voice, iconColor }) => <button key={label} type="button" onClick={action} aria-label={label} aria-current={current ? 'page' : undefined}
        className="mx-auto flex h-12 w-full max-w-[74px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold focus-visible:outline focus-visible:outline-2 active:scale-95"
        style={{ color: palette.ink, outlineColor: palette.accent }}>
        {voice ? <span className="grid size-9 place-items-center rounded-xl" style={{ backgroundColor: palette.fill ?? palette.ink, color: palette.onFill ?? '#fff' }}><Icon className="size-5" aria-hidden="true" style={{ color: iconColor }} /></span> :
          <><span className="grid h-6 w-9 place-items-center rounded-lg" style={{ backgroundColor: current ? palette.active : 'transparent' }}><Icon aria-hidden="true" className="size-[18px]" strokeWidth={current ? 2.4 : 2} style={{ color: iconColor }} /></span><span>{label}</span></>}
      </button>)}
    </nav>;
  }

  return (
    <nav
      data-barre-bas
      className={`${modaleOuverte ? 'invisible opacity-0 ' : ''}md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pt-0 pb-[calc(0.45rem+env(safe-area-inset-bottom,0px))] select-none pointer-events-none transition-transform duration-300 ease-out ${
        visible ? 'translate-y-0' : 'translate-y-[calc(100%+2.5rem+env(safe-area-inset-bottom,0px))]'
      }`}
    >
      <div className="relative mx-auto max-w-[360px] flex flex-col items-center">
        {/* Barre façon Instagram (demande du 2 novembre) : Accueil · + lead ·
            Nova · Recherche · Paramètres, icônes seules. */}
        <div className="pointer-events-auto w-full rounded-full bg-gradient-to-b from-[#16262b]/95 via-[#0d181c]/95 to-[#070e11]/95 backdrop-blur-2xl border border-[#F7BC5F]/45 shadow-[0_14px_30px_-6px_rgba(0,0,0,0.95),0_3px_0_0_rgba(247,188,95,0.12),inset_0_2px_3px_rgba(255,255,255,0.22),inset_0_-3px_5px_rgba(0,0,0,0.55),0_0_10px_rgba(247,188,95,0.1)] px-2 py-1.5 flex items-center justify-between">
          <button
            onClick={() => onNavigate('accueil')}
            title="Accueil"
            aria-label="Accueil"
            className={`flex items-center justify-center h-12 w-14 rounded-full transition-all cursor-pointer active:scale-95 ${
              currentNav === 'accueil' ? 'bg-white/15 text-[#F7BC5F] shadow-[inset_0_1px_2px_rgba(255,255,255,0.25),0_2px_4px_rgba(0,0,0,0.5)]' : 'text-slate-300 hover:text-[#F7BC5F]'
            }`}
          >
            <Home className="w-7 h-7" strokeWidth={currentNav === 'accueil' ? 2.6 : 2} />
          </button>

          <button
            onClick={onOpenNouveauLead}
            title="Créer un lead"
            aria-label="Créer un lead"
            className={`flex items-center justify-center h-12 w-14 rounded-full transition-all cursor-pointer active:scale-95 ${actifs.plus ? 'bg-white/15 text-[#F7BC5F] shadow-[inset_0_1px_2px_rgba(255,255,255,0.25),0_2px_4px_rgba(0,0,0,0.5)]' : 'text-slate-300 hover:text-[#F7BC5F]'}`}
          >
            <Plus className="w-7 h-7" strokeWidth={2.4} />
          </button>

          <button
            type="button"
            onClick={onOpenDictation}
            title="Dicter à Nova"
            aria-label="Dicter à Nova"
            className={`flex items-center justify-center h-12 w-14 rounded-full border border-rose-400/40 active:scale-90 transition-all cursor-pointer ${actifs.nova ? 'bg-rose-600 text-white' : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'}`}
          >
            <MicOff aria-hidden="true" className="w-6 h-6" strokeWidth={2.2} />
          </button>

          <button
            onClick={onOpenSearch}
            title="Rechercher"
            aria-label="Rechercher"
            className={`flex items-center justify-center h-12 w-14 rounded-full transition-all cursor-pointer active:scale-95 ${actifs.search ? 'bg-white/15 text-[#F7BC5F] shadow-[inset_0_1px_2px_rgba(255,255,255,0.25),0_2px_4px_rgba(0,0,0,0.5)]' : 'text-slate-300 hover:text-[#F7BC5F]'}`}
          >
            <Search className="w-7 h-7" strokeWidth={2} />
          </button>

          <button
            onClick={() => onNavigate('parametres')}
            title="Paramètres"
            aria-label="Paramètres"
            className={`flex items-center justify-center h-12 w-14 rounded-full transition-all cursor-pointer active:scale-95 ${
              currentNav === 'parametres' ? 'bg-white/15 text-[#F7BC5F] shadow-[inset_0_1px_2px_rgba(255,255,255,0.25),0_2px_4px_rgba(0,0,0,0.5)]' : 'text-slate-300 hover:text-[#F7BC5F]'
            }`}
          >
            <Settings className="w-7 h-7" strokeWidth={currentNav === 'parametres' ? 2.6 : 2} />
          </button>
        </div>
      </div>
    </nav>
  );
};

// Le « + » (lead, message ou rendez-vous selon l'écran) reste atteignable
// sans rallonger la barre du bas. Sur l'accueil il est dans l'en-tête, pas ici.
export const MobileTopPlus: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className="md:hidden fixed z-40 top-[calc(0.55rem+env(safe-area-inset-top,0px))] right-3 w-10 h-10 rounded-full bg-[#F7BC5F] text-[#061719] flex items-center justify-center shadow-md active:scale-95"
  >
    <Plus className="w-5 h-5" strokeWidth={3} />
  </button>
);

export default MobileBottomNav;
