import React, { useState } from 'react';
import { Mail, Phone, Plus, Pencil, Trash2, Check, X, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import type { AutreContact } from '@/types';

// Personnes supplémentaires d'une fiche client : plusieurs numéros et e-mails,
// chacun rattaché à « qui c'est » (conjoint, mère, notaire…), en plus du
// téléphone et de l'e-mail principaux.

const RELATIONS = ['Conjoint(e)', 'Co-emprunteur', 'Père', 'Mère', 'Enfant', 'Notaire', 'Comptable', 'Autre'];

const vide = (): AutreContact => ({ id: '', relation: '', firstName: '', lastName: '', phone: '', email: '' });

const nomComplet = (c: AutreContact) => [c.firstName, c.lastName].filter(Boolean).join(' ').trim();

interface Props {
  contacts: AutreContact[];
  readOnly?: boolean;
  canCall?: boolean;
  onDraftOpen?: (open: boolean) => void;
  onChange?: (liste: AutreContact[]) => Promise<void> | void;
  /** Ouvre le client de messagerie du CRM (comme l'e-mail principal). */
  onMail?: (email: string) => (e: React.MouseEvent) => void;
}

export const AutresContacts: React.FC<Props> = ({ contacts, onChange, onMail, readOnly = false, canCall = true, onDraftOpen }) => {
  const [edition, setEdition] = useState<AutreContact | null>(null);
  const [enregistrement, setEnregistrement] = useState(false);

  const champ = 'w-full bg-[#030d0f] border border-[#153c3f] rounded-lg px-2 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F7BC5F]';

  const fermer = () => {
    setEdition(null);
    onDraftOpen?.(false);
  };

  const enregistrer = async () => {
    if (!edition || !onChange) return;
    const nettoye: AutreContact = {
      ...edition,
      relation: edition.relation.trim(),
      firstName: edition.firstName?.trim() || undefined,
      lastName: edition.lastName?.trim() || undefined,
      phone: edition.phone?.trim() || undefined,
      email: edition.email?.trim() || undefined,
    };
    if (!nettoye.relation && !nomComplet(nettoye) && !nettoye.phone && !nettoye.email) {
      toast.error('Renseignez au moins un champ.');
      return;
    }
    if (nettoye.email && !/^\S+@\S+\.\S+$/.test(nettoye.email)) { toast.error('Adresse e-mail invalide.'); return; }
    const existe = nettoye.id && contacts.some((c) => c.id === nettoye.id);
    const liste = existe
      ? contacts.map((c) => (c.id === nettoye.id ? nettoye : c))
      : [...contacts, { ...nettoye, id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }];
    setEnregistrement(true);
    try {
      await onChange(liste);
      fermer();
    } catch (e: any) {
      toast.error(e?.message || "Impossible d'enregistrer ce contact.");
    } finally {
      setEnregistrement(false);
    }
  };

  const supprimer = async (c: AutreContact) => {
    if (!onChange) return;
    if (!window.confirm(`Supprimer ce contact (${c.relation || nomComplet(c) || 'sans nom'}) ?`)) return;
    try {
      await onChange(contacts.filter((x) => x.id !== c.id));
    } catch (e: any) {
      toast.error(e?.message || 'Impossible de supprimer ce contact.');
    }
  };

  return (
    <div className="space-y-1.5">
      {contacts.map((c) => (
        <div key={c.id} className="rounded-xl bg-black/40 border border-[#F7BC5F]/15 p-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              {c.relation && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#F7BC5F]/15 border border-[#F7BC5F]/30 text-[#e0b263] text-[10px] font-bold uppercase tracking-wide">
                  {c.relation}
                </span>
              )}
              {nomComplet(c) && <span className="font-semibold text-white truncate">{nomComplet(c)}</span>}
            </div>
            {!readOnly && <div className="flex items-center gap-0.5 shrink-0">
              <button type="button" onClick={() => { setEdition(c); onDraftOpen?.(true); }} className="p-1 text-slate-400 hover:text-white rounded" title="Modifier">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => void supprimer(c)} className="p-1 text-rose-400 hover:text-rose-300 rounded" title="Supprimer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>}
          </div>
          {(c.phone || c.email) && (
            <div className="mt-1 flex flex-col gap-0.5">
              {c.phone && (
                canCall ? <a href={`tel:${c.phone.replace(/[^+\d]/g, '')}`} className="flex items-center gap-1.5 text-slate-200 hover:text-white underline underline-offset-2 truncate">
                  <Phone className="w-3 h-3 text-[#c68e36] shrink-0" /> {c.phone}
                </a> : <span className="flex items-center gap-1.5 select-text break-all text-slate-200"><Phone className="size-3 shrink-0 text-[#c68e36]" />{c.phone}</span>
              )}
              {c.email && (
                <a
                  href={`mailto:${c.email}`}
                  onClick={onMail ? onMail(c.email) : undefined}
                  className="flex items-center gap-1.5 text-slate-200 hover:text-white underline underline-offset-2 truncate"
                >
                  <Mail className="w-3 h-3 text-[#c68e36] shrink-0" /> {c.email}
                </a>
              )}
            </div>
          )}
        </div>
      ))}

      {!readOnly && (edition ? (
        <div className="rounded-xl bg-black/50 border border-[#F7BC5F]/30 p-2.5 space-y-2">
          <div>
            <label className="block text-[9px] uppercase font-bold text-slate-400 mb-1">À qui est ce contact ?</label>
            <input
              aria-label="Lien avec le client"
              list="autres-contacts-relations"
              value={edition.relation}
              onChange={(e) => setEdition({ ...edition, relation: e.target.value })}
              placeholder="Conjoint(e), mère, notaire…"
              className={champ}
              autoFocus
            />
            <datalist id="autres-contacts-relations">
              {RELATIONS.map((r) => <option key={r} value={r} />)}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input aria-label="Prénom du contact ajouté" value={edition.firstName || ''} onChange={(e) => setEdition({ ...edition, firstName: e.target.value })} placeholder="Prénom" className={champ} />
            <input aria-label="Nom du contact ajouté" value={edition.lastName || ''} onChange={(e) => setEdition({ ...edition, lastName: e.target.value })} placeholder="Nom" className={champ} />
            <input aria-label="Téléphone du contact ajouté" value={edition.phone || ''} onChange={(e) => setEdition({ ...edition, phone: e.target.value })} placeholder="Téléphone" inputMode="tel" className={champ} />
            <input aria-label="E-mail du contact ajouté" value={edition.email || ''} onChange={(e) => setEdition({ ...edition, email: e.target.value })} placeholder="E-mail" inputMode="email" className={champ} />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button type="button" onClick={fermer} disabled={enregistrement} className="px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/10 flex items-center gap-1">
              <X className="w-3.5 h-3.5" /> Annuler
            </button>
            <button type="button" onClick={() => void enregistrer()} disabled={enregistrement} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F7BC5F] text-slate-950 hover:bg-[#F9C977] disabled:opacity-50 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {enregistrement ? 'Validation…' : 'Valider'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => { setEdition(vide()); onDraftOpen?.(true); }}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl border border-dashed border-[#F7BC5F]/30 text-[11px] font-semibold text-[#e0b263] hover:bg-[#F7BC5F]/10 transition-colors"
        >
          {contacts.length === 0 ? <UserPlus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          Ajouter un contact (nom, téléphone, e-mail)
        </button>
      ))}
    </div>
  );
};

export default AutresContacts;
