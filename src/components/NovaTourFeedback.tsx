import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export const NOVATOUR_FEEDBACK_PIPELINE = '0b728b68-0f13-4880-b70e-88bc1865442a';
export const NOVATOUR_FEEDBACK_AGENCY = '0cd9362c-316e-4b57-af0b-b6cea092961b';
export const NOVATOUR_FEEDBACK_OWNER = '4f6eea64-ce42-40ff-b0cd-bbd68cb5ca29';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function novaTourFeedbackUrl(id: string | null | undefined) {
  return id && uuid.test(id) ? '/pipeline?pipeline=' + NOVATOUR_FEEDBACK_PIPELINE + '&feedback=' + id : undefined;
}

const stages = ['Très satisfait', 'Satisfait', 'Moyennement satisfait', 'Peu satisfait'] as const;
type Stage = typeof stages[number];
type Feedback = { id: string; score: number; stage: Stage; respondent_name: string; response_text: string; created_at: string; linked_lead_id: string | null };
const limit = 60;
const fields = 'id,score,stage,respondent_name,response_text,created_at,linked_lead_id';
const format = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const stageClass = ['text-emerald-300', 'text-teal-200', 'text-amber-200', 'text-rose-300'];

export function NovaTourFeedback({ focusedId, canRead, onOpenLead }: { focusedId?: string; canRead: boolean; onOpenLead?: (id: string) => void }) {
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState(false);
  const [rows, setRows] = useState<Feedback[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState<string | undefined>(focusedId);

  useEffect(() => {
    if (!canRead) return;
    let stopped = false;
    const signal = new AbortController();
    setLoading(true);
    setProblem(false);
    const query = () => supabase.from('novatour_feedback_responses').select(fields, { count: 'exact' })
      .eq('agency_id', NOVATOUR_FEEDBACK_AGENCY).eq('pipeline_id', NOVATOUR_FEEDBACK_PIPELINE);
    const load = async () => {
      try {
        const { data, error, count } = await query().order('created_at', { ascending: false })
          .order('id', { ascending: false }).range(page * limit, (page + 1) * limit - 1).abortSignal(signal.signal);
        if (error) throw error;
        const list = (data || []) as Feedback[];
        if (page === 0 && focusedId && uuid.test(focusedId) && !list.some(row => row.id === focusedId)) {
          const single = await query().eq('id', focusedId).abortSignal(signal.signal).maybeSingle();
          if (single.error) throw single.error;
          if (single.data) list.unshift(single.data as Feedback);
        }
        if (!stopped) { setRows(list); setTotal(count ?? 0); }
      } catch {
        if (!stopped) { setRows([]); setProblem(true); }
      } finally {
        if (!stopped) setLoading(false);
      }
    };
    void load();
    return () => { stopped = true; signal.abort(); };
  }, [canRead, focusedId, page, refresh]);

  if (!canRead) return <p className="p-6 rounded-xl border border-white/10 text-slate-300">Les réponses NovaTour sont réservées au responsable de ce questionnaire.</p>;
  return <section aria-label="Retours clients satisfaction" className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3 items-center">
      <div><h2 className="text-xl font-bold">Retours clients satisfaction</h2>
        <p className="text-sm text-slate-400">Les réponses sont enregistrées ici, sans créer de fiche client.</p></div>
      <button type="button" className="px-4 py-2 rounded-xl border border-white/15" onClick={() => setRefresh(n => n + 1)}>Actualiser</button>
    </div>
    {loading ? <p role="status">Chargement des réponses…</p> : problem ? <p role="alert">Impossible de charger les réponses. Sélectionnez « Actualiser » pour réessayer.</p> : <>
      {!total && <p role="status" className="p-5 rounded-xl border border-dashed border-white/15">Aucun avis reçu pour le moment.</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map((stage, index) => {
          const group = rows.filter(row => row.stage === stage);
          return <section key={stage} className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-3">
            <h3 className={'text-sm font-bold mb-3 ' + stageClass[index]}>{stage}</h3>
            {!group.length && <p className="text-sm text-slate-400">Aucun retour sur cette page.</p>}
            {group.map(row => <article key={row.id} className="rounded-xl border border-white/10 mb-2 last:mb-0 bg-black/20 overflow-hidden">
              <button type="button" aria-expanded={open === row.id} aria-controls={'feedback-' + row.id} onClick={() => setOpen(open === row.id ? undefined : row.id)} className="block p-3 text-left w-full">
                <span className="flex gap-2 justify-between text-sm font-bold"><span className="break-all">{row.respondent_name}</span><span className="shrink-0">{percent.format(Number(row.score))} %</span></span>
                <span className="text-xs text-slate-400">{format.format(new Date(row.created_at))} · {open === row.id ? 'Masquer' : 'Lire les réponses'}</span>
              </button>
              <div id={'feedback-' + row.id} hidden={open !== row.id} className="px-3 pb-3 text-sm text-slate-200">
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.response_text}</p>
                {open === row.id && <FeedbackLink feedback={row} onOpenLead={onOpenLead} />}
              </div>
            </article>)}
          </section>;
        })}
      </div>
      {total > limit && <div className="flex justify-end gap-3 items-center text-sm">
        <button type="button" disabled={!page} onClick={() => setPage(n => n - 1)}>Précédent</button><span>Page {page + 1} sur {Math.ceil(total / limit)}</span><button type="button" disabled={(page + 1) * limit >= total} onClick={() => setPage(n => n + 1)}>Suivant</button>
      </div>}
    </>}
  </section>;
}

type Candidate = { id: string; full_name: string };
function FeedbackLink({ feedback, onOpenLead }: { feedback: Feedback; onOpenLead?: (id: string) => void }) {
  const [linked, setLinked] = useState(feedback.linked_lead_id);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const term = search.replace(/[%_\\*]/g, ' ').trim();
    setCandidates([]);
    if (!open || term.length < 2) return;
    let stopped = false;
    const signal = new AbortController();
    const timer = setTimeout(async () => {
      const result = await supabase.from('leads').select('id,full_name').eq('agency_id', NOVATOUR_FEEDBACK_AGENCY)
        .is('archived_at', null).is('deleted_at', null).or('source.is.null,source.neq.novatour_questionnaire')
        .ilike('full_name', '%' + term + '%').order('full_name').limit(12).abortSignal(signal.signal);
      if (!stopped) {
        setCandidates((result.data || []) as Candidate[]);
        if (result.error) setNotice('Impossible de rechercher un client.');
      }
    }, 250);
    return () => { stopped = true; clearTimeout(timer); signal.abort(); };
  }, [open, search]);

  async function associate(leadId: string | null) {
    setPending(true);
    setNotice('');
    try {
      const { data, error } = await supabase.from('novatour_feedback_responses').update({ linked_lead_id: leadId })
        .eq('id', feedback.id).eq('agency_id', NOVATOUR_FEEDBACK_AGENCY).select('linked_lead_id').maybeSingle();
      if (error || !data || data.linked_lead_id !== leadId) throw error || new Error('not linked');
      setLinked(leadId);
      setOpen(false);
      setNotice(leadId ? 'Préférences visibles dans les Notes de la fiche existante.' : 'Lien retiré. Le retour reste dans ce tableau.');
    } catch {
      setNotice('Impossible de modifier le lien avec cette fiche.');
    } finally { setPending(false); }
  }
  return <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
    {linked ? <div className="flex flex-wrap gap-2">{onOpenLead && <button type="button" className="underline" onClick={() => onOpenLead(linked)}>Voir la fiche associée</button>}
      <button type="button" className="underline text-slate-400" disabled={pending} onClick={() => void associate(null)}>Retirer le lien</button></div>
      : <button type="button" className="underline" onClick={() => setOpen(!open)}>{open ? 'Annuler' : 'Associer à un client existant'}</button>}
    {open && !linked && <div className="space-y-2">
      <label className="block">Rechercher un client NovaVisio<input className="block w-full mt-1 rounded bg-black/30 border border-white/20 p-2" value={search}
        onChange={event => { setSearch(event.currentTarget.value); setSelected(''); setNotice(''); }} placeholder="Au moins deux caractères" /></label>
      {candidates.length > 0 && <label className="block">Fiche à associer<select className="block w-full mt-1 rounded bg-[#0b1719] p-2" value={selected} onChange={event => setSelected(event.currentTarget.value)}><option value="">Choisir la fiche</option>{candidates.map(c => <option key={c.id} value={c.id}>{c.full_name} · {c.id.slice(-6)}</option>)}</select></label>}
      <button type="button" className="px-2 py-1 rounded border border-white/20 disabled:opacity-40" disabled={!selected || pending}
        onClick={() => void associate(selected)}>Associer ce retour</button>
    </div>}
    {notice && <p role="status" className="text-xs text-slate-300">{notice}</p>}
  </div>;
}

export function NovaTourClientPreferences({ leadId }: { leadId: string }) {
  const [rows, setRows] = useState<Feedback[]>([]);
  useEffect(() => {
    const signal = new AbortController();
    let stopped = false;
    void (async () => {
      const { data } = await supabase.from('novatour_feedback_responses').select(fields)
        .eq('agency_id', NOVATOUR_FEEDBACK_AGENCY).eq('linked_lead_id', leadId).order('created_at', { ascending: false }).limit(25)
        .abortSignal(signal.signal);
      if (!stopped) setRows((data || []) as Feedback[]);
    })();
    return () => { stopped = true; signal.abort(); };
  }, [leadId]);
  if (!rows.length) return null;
  return <section aria-label="Préférences NovaTour" className="p-4 rounded-2xl border border-white/10 bg-white/5 space-y-3">
    <h3 className="font-bold">Préférences NovaTour</h3>
    {rows.map(row => {
      const places = /(?:^|\n)Lieux à découvrir : ([^\n]+)/.exec(row.response_text)?.[1];
      return <div key={row.id} className="text-sm space-y-1">
        <p><strong>Lieux à découvrir :</strong> {places || 'Non renseignés'}</p>
        <p className="text-xs text-slate-400">Questionnaire du {format.format(new Date(row.created_at))}</p>
        {novaTourFeedbackUrl(row.id) && <a className="underline text-teal-300" href={novaTourFeedbackUrl(row.id)}>Voir le retour complet</a>}
      </div>;
    })}
  </section>;
}
