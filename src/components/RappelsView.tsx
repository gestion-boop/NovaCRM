import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Bell, Calendar, Check, ChevronLeft, ChevronRight, Clock, GripVertical, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import { toast } from 'sonner';
import type { Task } from '@/types';
import { useTasks } from '@/hooks/useTasks';
import { useContacts } from '@/hooks/useContacts';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { getTaskDateStatus } from '@/lib/taskUtils';
import { localReminderDay, pickReminders, reminderDate, reminderStatus, rescheduledDueDate, type ReminderFilter, type ReminderOrder, type ReminderStatus } from '@/lib/rappelsNavigation';
import { cn } from '@/lib/utils';
import TaskModal from './TaskModal';

const TABS: Array<{ key: ReminderStatus; label: string; color: string }> = [
  { key: 'overdue', label: 'En retard', color: 'border-rose-400/45 bg-rose-500/15 text-rose-200' },
  { key: 'today', label: 'Aujourd’hui', color: 'border-amber-400/40 bg-amber-500/15 text-amber-200' },
  { key: 'upcoming', label: 'À venir', color: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' },
  { key: 'completed', label: 'Terminées', color: 'border-white/30 bg-white/10 text-slate-200' },
];
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F7BC5F]';
const SOFT = `min-h-10 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-semibold text-slate-100 transition-colors hover:border-[#F7BC5F]/55 hover:bg-[#F7BC5F]/10 hover:text-[#FAD592] ${FOCUS}`;
const GOLD = `min-h-11 rounded-xl bg-[#F7BC5F] px-4 text-sm font-extrabold text-slate-950 transition-colors hover:bg-[#FAD592] disabled:opacity-50 ${FOCUS}`;
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const PAGE_SIZE = 12;
const WIDE_QUERY = '(min-width: 1024px)';
function subscribeWide(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
function getWideSnapshot() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches;
}

function deadline(task: Task) {
  const date = reminderDate(task.dueDate);
  const dateLabel = date ? dateFormatter.format(date) : 'Sans date';
  const section = reminderStatus(task);
  if (section === 'completed') return { label: dateLabel, dateLabel, className: 'text-slate-300' };
  const diff = getTaskDateStatus(task.dueDate).diffDays;
  if (section === 'overdue') return { label: `Il y a ${-diff} jour${diff === -1 ? '' : 's'}`, dateLabel, className: 'text-rose-300' };
  if (section === 'today') return { label: 'Aujourd’hui', dateLabel, className: 'text-amber-200' };
  return { label: date && diff === 1 ? 'Demain' : dateLabel, dateLabel, className: date ? 'text-emerald-200' : 'text-slate-400' };
}

export interface RappelsReturnState {
  status: ReminderFilter;
  search: string;
  priority: string;
  order: ReminderOrder;
  manualIds: string[];
  limit: number;
  selectedId: string;
}

export function RappelsView({ onSelectContact, onBack, initialView }: {
  onSelectContact: (contactId: string, view: RappelsReturnState) => void;
  onBack?: () => void;
  initialView?: RappelsReturnState;
}) {
  const { tasks, addTask, updateTask, deleteTask, isLoading, error } = useTasks();
  const { contacts, allContacts } = useContacts();
  const isWide = useSyncExternalStore(subscribeWide, getWideSnapshot, () => false);
  const [pickedStatus, setPickedStatus] = useState<ReminderFilter | null>(initialView?.status ?? null);
  const [search, setSearch] = useState(initialView?.search ?? '');
  const [priority, setPriority] = useState(initialView?.priority ?? 'all');
  const [order, setOrder] = useState<ReminderOrder>(initialView?.order ?? 'due');
  const [manualIds, setManualIds] = useState<string[]>(initialView?.manualIds ?? []);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [limit, setLimit] = useState(initialView?.limit ?? PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(initialView?.selectedId ?? null);
  const [modal, setModal] = useState<{ task?: Task; contactId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [actionError, setActionError] = useState('');
  const [reschedule, setReschedule] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const openButton = useRef<HTMLButtonElement | null>(null);
  const taskListHeading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const signal = () => setModal({});
    window.addEventListener('nova-open-new-task', signal);
    return () => window.removeEventListener('nova-open-new-task', signal);
  }, []);

  const contactNames = useMemo(() => new Map([...(allContacts ?? []), ...(contacts ?? [])].map(contact => [contact.id, contact.name])), [allContacts, contacts]);
  const nameOf = (id?: string) => id ? contactNames.get(id) ?? 'Client inconnu' : 'Aucun client';
  const counts = { overdue: 0, today: 0, upcoming: 0, completed: 0 };
  for (const task of tasks) counts[reminderStatus(task)]++;
  const status = pickedStatus ?? (counts.overdue > 0 ? 'overdue' : 'today');
  const manualOrder = new Map(manualIds.map((id, index) => [id, index]));
  const source = order === 'manual' ? [...tasks].sort((a, b) => (manualOrder.get(a.id) ?? manualIds.length) - (manualOrder.get(b.id) ?? manualIds.length)) : tasks;
  const filtered = pickReminders(source, { status, priority, search, order, contactName: nameOf });
  const selected = filtered.find(task => task.id === selectedId);
  const activeFilters = Number(status === 'all') + Number(priority !== 'all') + Number(order !== 'due');

  function resetDetails() {
    setReschedule(false);
    setDeleteConfirm(false);
    setActionError('');
  }
  function changeStatus(value: ReminderFilter) {
    // Une opération qui vide la file ne doit pas changer l’onglet sans clic.
    setPickedStatus(value);
    setSelectedId(null);
    setLimit(PAGE_SIZE);
  }
  function openTask(task: Task, opener?: HTMLButtonElement) {
    setPickedStatus(status);
    if (opener) openButton.current = opener;
    setSelectedId(task.id);
    resetDetails();
  }
  function closeDetails() {
    setSelectedId(null);
    resetDetails();
    requestAnimationFrame(() => (openButton.current?.isConnected ? openButton.current : taskListHeading.current)?.focus());
  }
  function openClient(task: Task) {
    if (!task.contactId) return;
    onSelectContact(task.contactId, { status, search, priority, order, manualIds, limit, selectedId: task.id });
  }
  async function runAction(action: () => Promise<unknown>, success: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setActionError('');
    try {
      await action();
      success();
    } catch {
      setActionError('La modification n’a pas été enregistrée. Réessaie.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  function finishTask(task: Task) {
    setPickedStatus(status);
    void runAction(() => updateTask.mutateAsync({ id: task.id, updates: { completed: !task.completed } }), () => {
      closeDetails();
      if (task.completed) toast.success('Tâche rouverte.');
      else toast.success('Tâche terminée.', { action: { label: 'Planifier la suite', onClick: () => setModal({ contactId: task.contactId }) } });
    });
  }
  function postpone(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault();
    const dueDate = rescheduledDueDate(newDate, task.dueDate);
    if (!dueDate || newDate < localReminderDay()) {
      setActionError('Choisis une échéance à partir d’aujourd’hui.');
      return;
    }
    void runAction(() => updateTask.mutateAsync({ id: task.id, updates: { dueDate } }), () => {
      closeDetails();
      toast.success('Échéance reportée.');
    });
  }
  function onDragEnd(result: DropResult) {
    if (order !== 'manual' || !result.destination || result.source.index === result.destination.index) return;
    const ordered = filtered.map(task => task.id);
    const [moved] = ordered.splice(result.source.index, 1);
    if (!moved) return;
    ordered.splice(result.destination.index, 0, moved);
    const visible = new Set(ordered);
    let next = 0;
    setManualIds(source.map(task => visible.has(task.id) ? ordered[next++] : task.id));
  }

  const details = selected && (
    <div className="space-y-4">
      <div className="pr-10">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tâche sélectionnée</p>
        <h2 className="mt-1 break-words text-xl font-extrabold text-white">{selected.title}</h2>
        <p className="mt-1 break-words text-sm font-semibold text-[#FAD592]">{nameOf(selected.contactId)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={cn('inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-bold', deadline(selected).className)}>
          <Clock className="size-4" aria-hidden="true" />{deadline(selected).label}
        </span>
        {selected.dueDate && deadline(selected).label !== deadline(selected).dateLabel && <span className="text-xs text-slate-300">{deadline(selected).dateLabel}</span>}
      </div>
      {(selected.description || selected.priority) && (
        <div className="space-y-1.5 border-t border-white/15 pt-3">
          {selected.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{selected.description}</p>}
          {selected.priority && <p className="text-xs text-slate-400">Priorité : {selected.priority}</p>}
        </div>
      )}
      <div className="grid gap-2">
        <button type="button" className={cn(GOLD, 'flex items-center justify-center gap-2')} onClick={() => finishTask(selected)} disabled={busy}>
          <Check className="size-4" aria-hidden="true" />{selected.completed ? 'Rouvrir la tâche' : 'Marquer terminée'}
        </button>
        <div className="flex flex-wrap gap-2">
          {!selected.completed && <button type="button" onClick={() => {setReschedule(value => !value); setDeleteConfirm(false); setNewDate(''); setActionError('');}} className={SOFT} disabled={busy} aria-expanded={reschedule}>Reporter</button>}
          {selected.contactId && <button type="button" onClick={() => openClient(selected)} className={SOFT}>Ouvrir la fiche client</button>}
        </div>
        {reschedule && (
          <form onSubmit={event => postpone(event, selected)} className="rounded-xl border border-white/15 bg-black/10 p-3">
            <label htmlFor="rappels-new-date" className="text-xs font-bold text-slate-200">Nouvelle échéance</label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input id="rappels-new-date" required type="date" min={localReminderDay()} value={newDate} onChange={event => setNewDate(event.target.value)} className={cn('min-w-0 flex-1 rounded-lg border border-white/20 bg-[#10282b] p-2 text-white', FOCUS)} />
              <button type="submit" className={SOFT} disabled={busy}>Valider le report</button>
            </div>
          </form>
        )}
        <div className="flex flex-wrap items-center gap-x-4 border-t border-white/15 pt-1.5 text-xs">
          <button type="button" onClick={() => { setModal({ task: selected }); }} className={cn('min-h-10 rounded text-slate-200 underline underline-offset-4', FOCUS)} disabled={busy}>Modifier</button>
          {selected.completed && <button type="button" onClick={() => setModal({ contactId: selected.contactId })} className={cn('min-h-10 rounded text-slate-200 underline underline-offset-4', FOCUS)}>Planifier la suite</button>}
          <button type="button" onClick={() => { setDeleteConfirm(value => !value); setReschedule(false); setActionError(''); }} className={cn('min-h-10 rounded text-rose-300 underline underline-offset-4', FOCUS)} disabled={busy} aria-expanded={deleteConfirm}>Supprimer</button>
        </div>
        {deleteConfirm && (
          <div className="space-y-2 rounded-xl border border-rose-400/45 bg-rose-500/10 p-3">
            <p className="text-sm text-slate-100">Supprimer définitivement cette tâche ?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={SOFT} disabled={busy} onClick={() => setDeleteConfirm(false)}>Annuler</button>
              <button type="button" className={cn(SOFT, 'border-rose-400/45 text-rose-200')} disabled={busy}
                onClick={() => void runAction(() => deleteTask.mutateAsync(selected.id), () => { closeDetails(); toast.success('Tâche supprimée.'); })}>Confirmer la suppression</button>
            </div>
          </div>
        )}
        {actionError && <p role="alert" className="text-sm font-bold text-rose-300">{actionError}</p>}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[88rem] space-y-4 px-3 pb-6 pt-3 sm:px-6 sm:pt-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && <button type="button" title="Retour" aria-label="Retour" onClick={onBack} className={cn(SOFT, 'grid size-11 shrink-0 place-items-center px-0')}><ChevronLeft className="size-5" aria-hidden="true" /></button>}
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-3xl">Rappels &amp; Alertes</h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">Retrouve les actions à traiter sans quitter la liste.</p>
          </div>
        </div>
        <button type="button" onClick={() => setModal({})} className={cn(GOLD, 'inline-flex shrink-0 items-center gap-2')}><Plus className="size-4" aria-hidden="true" />Nouvelle tâche</button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Échéances des rappels" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {TABS.map(tab => (
            <button type="button" key={tab.key} aria-pressed={status === tab.key} onClick={() => changeStatus(tab.key)}
              className={cn('min-h-11 rounded-xl border px-3 text-sm font-bold transition-colors hover:ring-1 hover:ring-current', FOCUS,
                tab.color, status === tab.key && 'ring-1 ring-current')}>
              {tab.label} <span className="ml-1 tabular-nums">· {counts[tab.key]}</span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:min-w-[17rem]">
          <div className="relative min-w-0 flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Rechercher un client ou une tâche" placeholder="Rechercher un client ou une tâche"
              value={search} onChange={event => { setSearch(event.target.value); setLimit(PAGE_SIZE); }}
              className={cn('h-11 w-full rounded-xl border border-white/15 bg-black/15 pl-9 pr-2 text-sm text-white placeholder:text-slate-400', FOCUS)} />
          </div>
          <button type="button" className={cn(SOFT, 'inline-flex min-h-11 shrink-0 items-center gap-1.5')} aria-expanded={filtersOpen}
            aria-controls="rappels-filtres" onClick={() => setFiltersOpen(value => !value)}>
            <SlidersHorizontal className="size-4" aria-hidden="true" />Filtres{activeFilters > 0 && <span className="text-[#FAD592]">{activeFilters}</span>}
          </button>
        </div>
      </div>

      {filtersOpen && (
        <div id="rappels-filtres" className="grid grid-cols-2 gap-3 rounded-xl border border-white/15 bg-[#10282b] p-3 sm:grid-cols-3">
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-300">Statut
            <select value={status} onChange={event => changeStatus(event.target.value as ReminderFilter)} className={cn('min-h-10 min-w-0 rounded-lg border border-white/15 bg-[#0b2427] px-2 text-sm text-white', FOCUS)}>
              {TABS.map(tab => <option key={tab.key} value={tab.key}>{tab.label}</option>)}
              <option value="all">Toutes les tâches</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-300">Priorité
            <select value={priority} onChange={event => { setPriority(event.target.value); setLimit(PAGE_SIZE); }} className={cn('min-h-10 min-w-0 rounded-lg border border-white/15 bg-[#0b2427] px-2 text-sm text-white', FOCUS)}>
              <option value="all">Toutes les priorités</option>
              {['Urgent', 'Haute', 'Moyenne', 'Basse'].map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-300">Tri
            <select value={order} onChange={event => { setOrder(event.target.value as ReminderOrder); setLimit(PAGE_SIZE); }} className={cn('min-h-10 min-w-0 rounded-lg border border-white/15 bg-[#0b2427] px-2 text-sm text-white', FOCUS)}>
              <option value="due">Échéance la plus ancienne</option>
              <option value="recent">Création la plus récente</option>
              <option value="manual">Ordre manuel (sur cette page)</option>
            </select>
          </label>
        </div>
      )}

      <div className={cn('grid min-w-0 items-start gap-4', selected && isWide && 'grid-cols-[minmax(0,1fr)_minmax(270px,21rem)]')}>
        <section className="min-w-0 rounded-2xl border border-white/15 bg-[#10282b]" aria-labelledby="rappels-list-title">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <h2 id="rappels-list-title" ref={taskListHeading} tabIndex={-1} className="font-bold text-white">{TABS.find(tab => tab.key === status)?.label ?? 'Toutes les tâches'} <span className="ml-1 text-sm text-slate-300">· {filtered.length}</span></h2>
            <p className="text-xs text-slate-400">{order === 'due' ? 'Échéance la plus ancienne' : order === 'recent' ? 'Création la plus récente' : 'Ordre manuel'}</p>
          </div>

          {isLoading ? <p role="status" className="p-6 text-sm text-slate-300">Chargement des rappels…</p>
            : error ? <p role="alert" className="p-6 text-sm text-rose-300">Impossible de charger les rappels. Réessaie en actualisant la page.</p>
            : filtered.length === 0 ? (
              <div className="space-y-2 p-6 text-sm text-slate-300">
                <Bell className="size-5 text-[#F7BC5F]" aria-hidden="true" />
                <p>{search.trim() || priority !== 'all' ? 'Aucune tâche ne correspond à la recherche ou aux filtres.' : status === 'overdue' ? 'Aucune tâche en retard.' : status === 'today' ? 'Aucune tâche prévue aujourd’hui.' : 'Aucune tâche dans cette vue.'}</p>
              </div>
            ) : (
              <>
                <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(7.5rem,10rem)_5.25rem] gap-3 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 md:grid">
                  <span>Action</span><span>Client</span><span>Échéance</span><span>Détail</span>
                </div>
                <DragDropContext onDragEnd={onDragEnd}>
                  <Droppable droppableId="rappels-tasks">
                    {provided => (
                      <ul ref={provided.innerRef} {...provided.droppableProps} className="space-y-1 px-2 pb-2 sm:px-3">
                        {filtered.slice(0, limit).map((task, index) => {
                          const date = deadline(task);
                          const current = task.id === selectedId;
                          return (
                            <Draggable key={task.id} draggableId={task.id} index={index} isDragDisabled={order !== 'manual'}>
                              {(drag, snapshot) => (
                                <li ref={drag.innerRef} {...drag.draggableProps} className={cn('rounded-xl border border-transparent',
                                  current ? 'border-[#F7BC5F]/45 bg-[#F7BC5F]/5' : 'border-b-white/10', snapshot.isDragging && 'bg-[#184146] shadow-lg')}>
                                  <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-2 py-2 sm:px-3 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(7.5rem,10rem)_5.25rem] md:gap-x-3')}>
                                    <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 sm:gap-2">
                                      {order === 'manual' && <span {...drag.dragHandleProps} aria-label={`Déplacer ${task.title}`} className={cn('shrink-0 rounded p-1 text-slate-400', FOCUS)}><GripVertical className="size-4" /></span>}
                                      {task.completed && <Check className="size-4 shrink-0 text-emerald-300" aria-hidden="true" />}
                                      <span className="min-w-0 break-words text-sm font-bold text-white">{task.title}</span>
                                    </div>
                                    <span className="col-start-1 row-start-2 min-w-0 break-words text-xs font-semibold text-[#FAD592] md:col-start-2 md:row-start-1 md:text-sm">{nameOf(task.contactId)}</span>
                                    <span title={date.dateLabel} className={cn('col-start-1 row-start-3 flex items-center gap-1.5 text-xs font-semibold md:col-start-3 md:row-start-1 md:text-sm', date.className)}>
                                      <Calendar className="size-3.5 shrink-0" aria-hidden="true" />{date.label}
                                    </span>
                                    <button type="button" className={cn(SOFT, 'col-start-2 row-start-1 row-span-3 min-h-11 px-2.5 text-xs md:col-start-4 md:row-span-1')}
                                      onClick={event => openTask(task, event.currentTarget)} aria-label={`Ouvrir la tâche : ${task.title}`} aria-expanded={current}>
                                      {current ? 'Ouvert' : 'Ouvrir'}<ChevronRight className="ml-0.5 inline size-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </li>
                              )}
                            </Draggable>
                          );
                        })}
                        {provided.placeholder}
                      </ul>
                    )}
                  </Droppable>
                </DragDropContext>
                {limit < filtered.length && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-2 text-xs text-slate-300">
                    <span>{limit} tâches affichées sur {filtered.length}</span>
                    <button type="button" className={SOFT} onClick={() => setLimit(value => value + PAGE_SIZE)}>Voir la suite</button>
                  </div>
                )}
              </>
            )}
        </section>

        {selected && isWide && (
          <aside aria-label="Détail de la tâche" className="relative rounded-2xl border border-white/15 bg-[#132d32] p-4">
            <button type="button" aria-label="Fermer le détail" onClick={closeDetails} className={cn('absolute right-2 top-2 grid size-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-200', FOCUS)}><X className="size-4" aria-hidden="true" /></button>
            <div className="pr-1">{details}</div>
          </aside>
        )}
      </div>

      {!isWide && (
        <Sheet open={!!selected && !modal} onOpenChange={open => { if (!open && !modal) closeDetails(); }}>
          <SheetContent side="bottom" hideClose className="max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-2xl border-white/15 bg-[#132d32] pb-[max(1.25rem,env(safe-area-inset-bottom))]" onCloseAutoFocus={event => event.preventDefault()}>
            <SheetTitle className="sr-only">Détail de la tâche</SheetTitle>
            <SheetDescription className="sr-only">Actions et échéance du rappel sélectionné.</SheetDescription>
            <button type="button" aria-label="Fermer le détail" onClick={closeDetails} className={cn('absolute right-3 top-3 grid size-11 place-items-center rounded-lg border border-white/15 bg-[#132d32] text-slate-200', FOCUS)}><X className="size-4" aria-hidden="true" /></button>
            {details}
          </SheetContent>
        </Sheet>
      )}

      {modal && (
        <TaskModal onClose={() => setModal(null)} onAddTask={task => addTask.mutateAsync(task)}
          onUpdateTask={(id, updates) => updateTask.mutateAsync({ id, updates })} contacts={contacts ?? []}
          defaultContactId={modal.contactId} allTasks={tasks} initialTask={modal.task} />
      )}
    </div>
  );
}

export default RappelsView;
