import React from 'react';
import { Columns3, Home, Menu, MicOff, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { mobileHomePalette } from './MobileHomeControls';
import { useModaleOuverte } from '@/hooks/useModaleOuverte';

interface MobileBottomNavProps {
  isDarkMode?: boolean;
  currentNav: string;
  menuOpen?: boolean;
  onNavigate: (nav: string) => void;
  onOpenMobileMenu?: () => void;
  onOpenDictation: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  isDarkMode = false, currentNav, menuOpen = false, onNavigate, onOpenMobileMenu, onOpenDictation,
}) => {
  const { activeAgency } = useAuth();
  const palette = mobileHomePalette(activeAgency?.name, (activeAgency as { slug?: string } | null)?.slug, isDarkMode);
  const modaleOuverte = useModaleOuverte();
  const buttons = [
    { label: 'Accueil', Icon: Home, iconColor: palette.icons.blue, action: () => onNavigate('accueil'), current: currentNav === 'accueil' },
    { label: 'Clients', Icon: Users, iconColor: palette.icons.teal, action: () => onNavigate('clients'), current: currentNav === 'clients' },
    { label: 'Dicter à Nova', Icon: MicOff, iconColor: palette.icons.mic, action: onOpenDictation, voice: true },
    { label: 'Pipeline', Icon: Columns3, iconColor: palette.icons.purple, action: () => onNavigate('pipeline'), current: currentNav === 'pipeline' },
    { label: 'Menu', Icon: Menu, iconColor: palette.icons.neutral, action: onOpenMobileMenu || (() => onNavigate('parametres')), menu: Boolean(onOpenMobileMenu) },
  ];
  return <nav data-barre-bas aria-label="Navigation principale" className={`${modaleOuverte ? 'invisible opacity-0 ' : ''}md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t px-1 pt-1.5 pb-[calc(.35rem+env(safe-area-inset-bottom,0px))]`}
    style={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.ink, paddingLeft: 'max(.25rem, env(safe-area-inset-left, 0px))', paddingRight: 'max(.25rem, env(safe-area-inset-right, 0px))' }}>
    {buttons.map(({ label, Icon, action, current, voice, iconColor, menu }) => {
      const active = current || (menu && menuOpen);
      return <button key={label} type="button" onClick={action} aria-label={label} aria-current={current ? 'page' : undefined}
        aria-expanded={menu ? menuOpen : undefined} aria-haspopup={menu ? 'dialog' : undefined}
        className="mx-auto flex h-12 w-full max-w-[74px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold focus-visible:outline focus-visible:outline-2 active:scale-95"
        style={{ color: palette.ink, outlineColor: palette.accent }}>
        {voice ? <span className="grid size-9 place-items-center rounded-xl" style={{ backgroundColor: palette.fill ?? palette.ink, color: palette.onFill ?? '#fff' }}><Icon className="size-5" aria-hidden="true" style={{ color: iconColor }} /></span> :
          <><span className="grid h-6 w-9 place-items-center rounded-lg" style={{ backgroundColor: active ? palette.active : 'transparent' }}><Icon aria-hidden="true" className="size-[18px]" strokeWidth={active ? 2.4 : 2} style={{ color: iconColor }} /></span><span>{label}</span></>}
      </button>;
    })}
  </nav>;
};

export default MobileBottomNav;
