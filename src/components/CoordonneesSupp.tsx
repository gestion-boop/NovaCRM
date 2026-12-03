import React, { useState } from 'react';
import { Mail, Phone, Plus, Trash2, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import type { CoordonneeSupp } from '@/types';

// Numéros et e-mails supplémentaires du contact principal : un même contact
// peut avoir plusieurs téléphones et plusieurs boîtes mail, chacun avec son
// étiquette (« Mobile », « Pro », « Perso »…).

const ETIQUETTES = ['Mobile', 'Domicile', 'Bureau', 'Pro', 'Perso', 'Autre'];

interface Props {
  coordonnees: CoordonneeSupp[];
  readOnly?: boolean;
  canCall?: boolean;
  onDraftOpen?: (open: boolean) => void;
  onChange?: (liste: CoordonneeSupp[]) => Promise<void> | void;
  onMail?: (email: string) => (e: React.MouseEvent) => void;
}

export const CoordonneesSupp: React.FC<Props> = ({ coordonnees, onChange, onMail, readOnly = false, canCall = true, onDraftOpen }) => {
  const [ajout, setAjout] = useState<CoordonneeSupp | null>(null);
  const [enCours, setEnCours] = useState(false);
  const champ = 'bg-[#030d0f] border border-[#153c3f] rounded-lg px-2 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F7BC5F]';

  const fermer = () => {
    setAjout(null);
    onDraftOpen?.(false);
  };

  const enregistrer = async () => {
    if (!ajout || !onChange) return;
    const valeur = ajout.value.trim();
    if (!valeur) { toast.error(ajout.type === 'phone' ? 'Saisissez un numéro.' : 'Saisissez une adresse e-mail.'); return; }
    if (ajout.type === 'email' && !/^\S+@\S+\.\S+$/.test(valeur)) { toast.error('Adresse e-mail invalide.'); return; }
    setEnCours(true);
    try {
      await onChange([...coordonnees, { ...ajout, value: valeur, label: ajout.label.trim(), id: `cs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }]);
      fermer();
    } catch (e: any) {
      toast.error(e?.message || "Impossible d'enregistrer.");
    } finally {
      setEnCours(false);
    }
  };

  const supprimer = async (c: CoordonneeSupp) => {
    if (!onChange) return;
    try { await onChange(coordonnees.filter((x) => x.id !== c.id)); }
    catch (e: any) { toast.error(e?.message || 'Impossible de supprimer.'); }
  };

  return (
    <div className="space-y-1.5">
      {coordonnees.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
          {coordonnees.map((c) => (
            <div key={c.id} className="flex items-center gap-2 min-w-0 p-2 rounded-xl bg-black/40 border border-[#F7BC5F]/15">
              {c.type === 'phone' ? <Phone className="w-3.5 h-3.5 text-[#c68e36] shrink-0" /> : <Mail className="w-3.5 h-3.5 text-[#c68e36] shrink-0" />}
              <div className="min-w-0 flex-1">
                {c.label && <span className="block text-[9px] uppercase font-bold text-[#e0b263] tracking-wide leading-none mb-0.5">{c.label}</span>}
                {c.type === 'phone' ? (
                  canCall ? <a href={`tel:${c.value.replace(/[^+\d]/g, '')}`} className="text-slate-200 hover:text-white underline underline-offset-2 truncate block font-semibold">{c.value}</a> : <span className="select-text break-all font-semibold text-slate-200">{c.value}</span>
                ) : (
                  <a href={`mailto:${c.value}`} onClick={onMail ? onMail(c.value) : undefined} title={c.value} className="text-slate-200 hover:text-white underline underline-offset-2 truncate block font-semibold">{c.value}</a>
                )}
              </div>
              {!readOnly && <button type="button" onClick={() => void supprimer(c)} className="p-1 text-rose-400 hover:text-rose-300 shrink-0" title="Supprimer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>}
            </div>
          ))}
        </div>
      )}

      {!readOnly && (ajout ? (
        <div className="rounded-xl bg-black/50 border border-[#F7BC5F]/30 p-2.5 space-y-2">
          <div className="flex gap-1.5">
            {(['phone', 'email'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAjout({ ...ajout, type: t })}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${ajout.type === t ? 'bg-[#F7BC5F] text-slate-950 border-[#F7BC5F]' : 'bg-black/40 text-slate-300 border-[#153c3f] hover:border-[#F7BC5F]/50'}`}
              >
                {t === 'phone' ? <Phone className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
                {t === 'phone' ? 'Téléphone' : 'E-mail'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              aria-label="Étiquette du numéro ou de l’e-mail"
              list="coordonnees-supp-etiquettes"
              value={ajout.label}
              onChange={(e) => setAjout({ ...ajout, label: e.target.value })}
              placeholder="Étiquette"
              className={`${champ} col-span-1`}
            />
            <input
              value={ajout.value}
              onChange={(e) => setAjout({ ...ajout, value: e.target.value })}
              aria-label={ajout.type === 'phone' ? 'Numéro supplémentaire' : 'E-mail supplémentaire'}
              placeholder={ajout.type === 'phone' ? 'Numéro' : 'Adresse e-mail'}
              inputMode={ajout.type === 'phone' ? 'tel' : 'email'}
              className={`${champ} col-span-2`}
              autoFocus
            />
            <datalist id="coordonnees-supp-etiquettes">{ETIQUETTES.map((e) => <option key={e} value={e} />)}</datalist>
          </div>
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={fermer} disabled={enCours} className="px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/10 flex items-center gap-1">
              <X className="w-3.5 h-3.5" /> Annuler
            </button>
            <button type="button" onClick={() => void enregistrer()} disabled={enCours} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F7BC5F] text-slate-950 hover:bg-[#F9C977] disabled:opacity-50 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {enCours ? 'Validation…' : 'Valider'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => { setAjout({ id: '', type: 'phone', label: '', value: '' }); onDraftOpen?.(true); }}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl border border-dashed border-[#F7BC5F]/30 text-[11px] font-semibold text-[#e0b263] hover:bg-[#F7BC5F]/10 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Ajouter un autre numéro ou e-mail à ce contact
        </button>
      ))}
    </div>
  );
};

export default CoordonneesSupp;
