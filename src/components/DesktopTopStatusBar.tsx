import React, { useEffect, useState } from 'react';
import { ArrowLeft, BarChart2, Bell, Calendar, Mail } from 'lucide-react';
// Icône Chat exacte du prototype : bulle ronde à 3 points.
const ChatDotsIcon: React.FC<{ className?: string }> = ({ className }) => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/><circle cx="8" cy="11.5" r="0.6" fill="currentColor"/><circle cx="12" cy="11.5" r="0.6" fill="currentColor"/><circle cx="16" cy="11.5" r="0.6" fill="currentColor"/></svg>);
import { useModaleOuverte } from '@/hooks/useModaleOuverte';
import { getCachedAccessToken, requestWorkspaceAccessToken, fetchGoogleCalendarEvents } from '@/lib/workspace';

interface Props {
  currentNav: string;
  onNavigate: (nav: string) => void;
  rappels: number;
  chat: number;
  mail: number;
  // Test : bouton Retour en haut à gauche sur les fenêtres de travail.
  onRetour?: () => void;
  // Même voile que la zone principale : sans lui, la photo de fond apparaissait
  // plus claire en bande derrière la barre.
  /** Conservé pour compatibilité : le voile couvre désormais tout l'écran (App.tsx, couche nv-veil). */
  teinte?: number;
}

// Test (branche test, tablette/ordinateur) : la rangée de tuiles de l'accueil
// (Tableau de bord, Rappels, Chat, Agenda, Mail) devient la barre du haut,
// visible sur tous les écrans.
export const DesktopTopStatusBar: React.FC<Props> = ({ currentNav, onNavigate, rappels, chat, mail, onRetour, teinte = 0 }) => {
  const [agenda, setAgenda] = useState(0);
  const modaleOuverte = useModaleOuverte();
  useEffect(() => {
    let annule = false;
    (async () => {
      try {
        let token = getCachedAccessToken();
        if (!token) token = await requestWorkspaceAccessToken().catch(() => null);
        if (!token) return;
        const events = await fetchGoogleCalendarEvents(token);
        const debut = new Date(); debut.setHours(0, 0, 0, 0);
        const fin = new Date(debut); fin.setDate(fin.getDate() + 1);
        const n = events.filter((e) => {
          const brut = e.start?.dateTime || e.start?.date;
          if (!brut) return false;
          const d = new Date(brut);
          return d >= debut && d < fin;
        }).length;
        if (!annule) setAgenda(n);
      } catch { /* silencieux : le compteur reste à 0 */ }
    })();
    return () => { annule = true; };
  }, []);

  const items: Array<{ nav: string; label: string; statut: string; alerte: boolean; Icon: React.ElementType; gradient: string }> = [
    { nav: 'tableau-de-bord', label: 'Tableau de bord', statut: "Vue d'ensemble", alerte: false, Icon: BarChart2, gradient: 'from-[#0D9488] via-[#0F766E] to-[#042F2E]' },
    { nav: 'rappels', label: 'Rappels & Alertes', statut: rappels > 0 ? `${rappels} en attente` : 'À jour', alerte: rappels > 0, Icon: Bell, gradient: 'from-[#8B1E3F] via-[#63142A] to-[#3B0A18]' },
    { nav: 'chat', label: 'Chat Équipe', statut: chat > 0 ? `${chat} non lu${chat > 1 ? 's' : ''}` : 'À jour', alerte: chat > 0, Icon: ChatDotsIcon, gradient: 'from-[#00B4DB] via-[#0083B0] to-[#005C8A]' },
    { nav: 'agenda', label: 'Agenda & RDV', statut: agenda > 0 ? `${agenda} aujourd'hui` : 'À jour', alerte: agenda > 0, Icon: Calendar, gradient: 'from-[#059669] via-[#047857] to-[#064E3B]' },
    { nav: 'mail', label: 'Mail', statut: mail > 0 ? `${mail} nouveau${mail > 1 ? 'x' : ''}` : 'À jour', alerte: mail > 0, Icon: Mail, gradient: 'from-[#1E3A8A] via-[#1E293B] to-[#0F172A]' },
  ];

  return (
    <div className={`${modaleOuverte ? 'invisible ' : ''}hidden md:block shrink-0 z-40 px-[clamp(16px,4.5vw,84px)] pt-[calc(clamp(18px,3.2vh,34px)+env(safe-area-inset-top,0px))] pb-0`} >
      <div className="flex items-center gap-3 max-w-[1740px] mx-auto">
        {onRetour && (
          <button
            type="button"
            onClick={onRetour}
            title="Retour"
            aria-label="Retour"
            className="shrink-0 flex items-center justify-center w-12 h-12 rounded-full bg-gradient-to-b from-[#16262b]/95 via-[#0d181c]/95 to-[#070e11]/95 border border-[#F7BC5F]/55 text-slate-200 hover:text-[#F7BC5F] shadow-[0_10px_22px_-6px_rgba(0,0,0,0.9),inset_0_2px_3px_rgba(255,255,255,0.2)] cursor-pointer active:scale-95 transition-all"
          >
            <ArrowLeft className="w-6 h-6" strokeWidth={2.4} />
          </button>
        )}
      <div className="grid grid-cols-2 min-[761px]:grid-cols-3 min-[1181px]:grid-cols-5 gap-[clamp(10px,1.1vw,18px)] flex-1 min-w-0 p-[clamp(10px,1vw,14px)] rounded-[24px] bg-[rgba(10,22,19,0.72)] border border-[rgba(216,178,106,0.34)] shadow-[0_18px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.05)]">
        {items.map(({ nav, label, statut, alerte, Icon, gradient }) => (
          <button
            key={nav}
            type="button"
            onClick={() => onNavigate(nav)}
            title={label}
            className={`group min-h-[74px] px-4 py-3 gap-[13px] rounded-[18px] bg-[linear-gradient(180deg,rgba(38,52,49,0.92),rgba(22,34,32,0.94))] border transition-all cursor-pointer flex items-center justify-between hover:brightness-[1.12] hover:border-[rgba(216,178,106,0.45)] ${
              currentNav === nav ? 'border-[#F7BC5F]/80' : 'border-white/[0.07]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className={`w-[47px] h-[47px] rounded-[14px] bg-gradient-to-br ${gradient} border border-white/25 flex items-center justify-center shrink-0 shadow-md`}>
                <Icon className="w-[23px] h-[23px] text-white" />
              </div>
              <div className="truncate text-left min-w-0">
                <p className="text-[12.5px] text-[#cfdbd6] font-medium truncate">{label}</p>
                <p className="text-[13.5px] font-extrabold text-white truncate">{statut}</p>
              </div>
            </div>
            <span className={`w-[9px] h-[9px] rounded-full shrink-0 ml-1.5 ${alerte ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-white/20'}`} />
          </button>
        ))}
      </div>
      </div>
    </div>
  );
};

export default DesktopTopStatusBar;
