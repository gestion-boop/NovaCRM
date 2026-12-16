import React, { useEffect } from 'react';
import { Bell, UserPlus, X } from 'lucide-react';

interface PlusMenuSheetProps {
  open: boolean;
  onClose: () => void;
  onAddContact: () => void;
  onAddReminder: () => void;
}

// Feuille de choix ouverte par les boutons « + » globaux (barre du bas
// mobile, dock bureau et en-tête bureau) : au lieu d'ouvrir directement le
// formulaire de lead, l'utilisateur choisit ce qu'il veut créer —
// un contact (formulaire NouveauLeadModal existant) ou une alerte / rappel
// (TaskModal existante : une tâche avec échéance, listée dans
// « Rappels & Alertes »). Même langage visuel que les barres du bas :
// fond sombre pétrole, liseré et accents dorés #F7BC5F.
export const PlusMenuSheet: React.FC<PlusMenuSheetProps> = ({ open, onClose, onAddContact, onAddReminder }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const entree = 'flex w-full min-h-[64px] items-center gap-3.5 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left transition-all hover:border-[#F7BC5F]/50 hover:bg-[#F7BC5F]/10 active:scale-[0.98] cursor-pointer';
  const pastille = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#F7BC5F]/30 bg-[#F7BC5F]/15 text-[#F9C977]';

  return (
    <div
      className="fixed inset-0 z-[900] flex items-end justify-center bg-black/75 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ajouter un contact ou une alerte"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-t-3xl border border-[#F7BC5F]/30 bg-gradient-to-b from-[#16262b] via-[#0d181c] to-[#070e11] shadow-2xl animate-in fade-in slide-in-from-bottom-6 duration-200 sm:rounded-3xl sm:slide-in-from-bottom-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Liseré supérieur doré */}
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#F7BC5F]/80 to-transparent pointer-events-none" />

        <div className="flex items-center justify-between px-5 pt-5 pb-1">
          <h2 className="text-base font-extrabold tracking-tight text-white">Que voulez-vous ajouter ?</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition-all hover:text-white active:scale-95 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-3 px-5 pt-3 pb-6">
          <button type="button" onClick={onAddContact} className={entree}>
            <span className={pastille}>
              <UserPlus className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-white">Ajouter un contact</span>
              <span className="block text-xs text-slate-400">Nouveau lead / contact dans le CRM</span>
            </span>
          </button>

          <button type="button" onClick={onAddReminder} className={entree}>
            <span className={pastille}>
              <Bell className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-white">Ajouter une alerte / rappel</span>
              <span className="block text-xs text-slate-400">Une tâche avec échéance, visible dans Rappels &amp; Alertes</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default PlusMenuSheet;
