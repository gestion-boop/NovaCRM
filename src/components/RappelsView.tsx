import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Bell, Calendar, Check, ChevronLeft, ChevronRight, Clock, GripVertical, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import { toast } from 'sonner';
import type { Task } from '@/types';
import { useTasks } from '@/hooks/useTasks';
import { useContacts } from '@/hooks/useContacts';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { getTaskDateStatus } from '@/lib/taskUtils';
import { CLIENT_TASKS_TAB } from '@/lib/clientProfileNavigation';
import { localReminderDay, pickReminders, reminderDate, reminderStatus, rescheduledDueDate, type ReminderFilter, type ReminderOrder, type ReminderStatus } from '@/lib/rappelsNavigation';
import { cn } from '@/lib/utils';
import TaskModal from './TaskModal';
import './RappelsView.css';

const TABS: Array<{ key: ReminderStatus; label: string; color: string; width: string }> = [
  { key: 'overdue', label: 'En retard', color: 'border-[#a75660] bg-[#50272d] text-[#ffb9b8]', width: 'xl:w-[155px]' },
  { key: 'today', label: 'Aujourd’hui', color: 'border-[#655243] bg-[#292c28] text-[#f8ca7c]', width: 'xl:w-[162px]' },
  { key: 'upcoming', label: 'À venir', color: 'border-[#2d6459] bg-[#133635] text-[#a9e3ce]', width: 'xl:w-[134px]' },
  { key: 'completed', label: 'Terminées', color: 'border-[#30494e] bg-[#142d32] text-[#c6d9d9]', width: 'xl:w-[160px]' },
];
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F7BC5F]';
const SOFT = `min-h-10 rounded-xl border border-[#425d61] bg-[#213a3d] px-3 text-sm font-semibold text-slate-100 transition-colors hover:border-[#F7BC5F]/55 hover:bg-[#F7BC5F]/10 hover:text-[#FAD592] ${FOCUS}`;
const GOLD = `min-h-11 rounded-xl bg-[#f6c56a] px-4 text-sm font-extrabold text-[#142528] transition-colors hover:bg-[#FAD592] disabled:opacity-50 ${FOCUS}`;
const ROW_GRID = 'md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)_minmax(7.5rem,10.75rem)_5.25rem] md:gap-x-5';
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const PAGE_SIZE = 5;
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
  onSelectContact: (contactId: string, view: RappelsReturnState, tab: typeof CLIENT_TASKS_TAB) => void;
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
  // En grand écran, ouvrir le premier rappel en lecture reproduit l’état
  // montré dans la maquette. null permet de fermer explicitement ce volet.
  const [selectedId, setSelectedId] = useState<string | null | undefined>(initialView?.selectedId);
  const [modal, setModal] = useState<{ task?: Task; contactId?: string; nextAction?: boolean; agencyId?: string } | null>(null);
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
  const selected = selectedId === undefined && isWide ? filtered[0] : filtered.find(task => task.id === selectedId);
  const countLabel = status === 'overdue' ? `${filtered.length} tâche${filtered.length === 1 ? '' : 's'} en retard`
    : status === 'today' ? `${filtered.length} tâche${filtered.length === 1 ? '' : 's'} aujourd’hui`
    : status === 'upcoming' ? `${filtered.length} tâche${filtered.length === 1 ? '' : 's'} à venir`
    : status === 'completed' ? `${filtered.length} tâche${filtered.length === 1 ? ' terminée' : 's terminées'}`
    : `Toutes les tâches · ${filtered.length}`;
  const activeFilters = Number(status === 'all') + Number(priority !== 'all') + Number(order !== 'due');

  function resetDetails() {
    setReschedule(false);
    setDeleteConfirm(false);
    setActionError('');
  }
  function changeStatus(value: ReminderFilter) {
    // Une opération qui vide la file ne doit pas changer l’onglet sans clic.
    setPickedStatus(value);
    setSelectedId(undefined);
    resetDetails();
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
    onSelectContact(task.contactId, { status, search, priority, order, manualIds, limit, selectedId: task.id }, CLIENT_TASKS_TAB);
  }
  function planNextAction(task: Task) {
    setModal({ contactId: task.contactId, nextAction: true, agencyId: task.agencyId });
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
    setSelectedId(task.id);
    void runAction(() => updateTask.mutateAsync({ id: task.id, updates: { completed: !task.completed } }), () => {
      closeDetails();
      if (task.completed) toast.success('Tâche rouverte.');
      else toast.success('Tâche terminée.', { action: { label: 'Planifier la suite', onClick: () => planNextAction(task) } });
    });
  }
  function postpone(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault();
    const dueDate = rescheduledDueDate(newDate, task.dueDate);
    if (!dueDate || newDate < localReminderDay()) {
      setActionError('Choisis une échéance à partir d’aujourd’hui.');
      return;
    }
    setPickedStatus(status);
    setSelectedId(task.id);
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
    <div className="space-y-4 sm:space-y-5">
      <div className="pr-20">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Autres actions de la tâche" disabled={busy} className={cn('absolute right-[60px] top-3 grid size-11 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 lg:right-[52px] lg:size-8', FOCUS)}><MoreHorizontal className="size-4" aria-hidden="true" /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[70]">
            <DropdownMenuItem onSelect={() => setModal({ task: selected })}>Modifier</DropdownMenuItem>
            {selected.completed && <DropdownMenuItem onSelect={() => planNextAction(selected)}>Planifier la suite</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => { setDeleteConfirm(true); setReschedule(false); setActionError(''); }}>Supprimer</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tâche sélectionnée</p>
        <h2 className="mt-1 break-words text-xl font-extrabold text-white sm:text-2xl">{selected.title}</h2>
        <p className="mt-1 break-words text-sm font-semibold text-[#FAD592]">{nameOf(selected.contactId)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {reminderStatus(selected) === 'overdue' ? (
          <span title={deadline(selected).dateLabel} data-rappels-tab="overdue" className="inline-flex min-h-8 items-center rounded-xl border border-[#a75660] bg-[#50272d] px-3 text-xs font-extrabold text-[#ffb9b8]">
            En retard · {-getTaskDateStatus(selected.dueDate).diffDays} j
          </span>
        ) : (
          <span className={cn('inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-bold', deadline(selected).className)}>
            <Clock className="size-4" aria-hidden="true" />{deadline(selected).label}
          </span>
        )}
      </div>
      <div className="space-y-1.5 border-t border-[#2b464c] pt-3">
        <p className="text-sm font-bold text-slate-200">{selected.completed ? 'Terminée' : 'À faire'}</p>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-300">{selected.description || 'Aucune description.'}</p>
        {selected.priority && selected.priority !== 'Moyenne' && <p className="text-xs text-slate-400">Priorité : {selected.priority}</p>}
      </div>
      <div className="grid gap-2 sm:pt-1">
        <button type="button" className={cn(GOLD, 'flex items-center justify-center gap-2 sm:min-h-[46px]')} onClick={() => finishTask(selected)} disabled={busy}>
          <Check className="size-4" aria-hidden="true" />{selected.completed ? 'Rouvrir la tâche' : 'Marquer terminée'}
        </button>
        <div className="flex flex-wrap gap-2">
          {!selected.completed && <button type="button" onClick={() => {setReschedule(value => !value); setDeleteConfirm(false); setNewDate(''); setActionError('');}} className={cn(SOFT, 'grow')} disabled={busy} data-rappels-surface="button" aria-expanded={reschedule}>Reporter</button>}
          {selected.contactId && <button type="button" onClick={() => openClient(selected)} data-rappels-surface="button" className={cn(SOFT, 'grow')}>Ouvrir la fiche client</button>}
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
    <div className="mx-auto max-w-[87.5rem] px-2.5 pb-6 pt-3 sm:px-[22px] sm:pt-5">
      <div data-rappels-surface="frame" className="rounded-[18px] border border-[#294249] bg-[#0c2226] px-2.5 pb-5 pt-3 sm:px-4 sm:pb-6 sm:pt-4">
        <div className="flex min-h-12 items-center gap-2.5 rounded-xl border border-[#254145] bg-[#112a2e] px-2.5 py-1.5 sm:gap-3" data-rappels-surface="brand" aria-label="Suivi commercial NovaCRM">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#f6c56a] text-base font-extrabold text-[#112124]">N</span>
          <span className="text-lg font-extrabold text-white">NovaCRM</span>
          <span className="text-xs text-slate-300 sm:text-sm">Suivi commercial</span>
          {onBack && <button type="button" aria-label="Retour" onClick={onBack} className={cn('ml-auto flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10', FOCUS)}><ChevronLeft className="size-4" aria-hidden="true" /><span className="hidden sm:inline">Retour</span></button>}
        </div>
        <div className="space-y-4 px-0.5 pt-4 sm:space-y-6 sm:px-[20px] sm:pt-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">Rappels &amp; Alertes</h1>
              <p className="mt-1.5 text-sm text-slate-300 sm:text-base">Retrouver les actions à traiter et avancer sans quitter la liste.</p>
            </div>
            <button type="button" onClick={() => setModal({})} className={cn(GOLD, 'inline-flex shrink-0 items-center justify-center gap-2 sm:min-w-[170px]')}><Plus className="size-4" aria-hidden="true" />Nouvelle tâche</button>
          </header>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Échéances des rappels" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
              {TABS.map(tab => (
                <button type="button" key={tab.key} data-rappels-tab={tab.key} aria-pressed={status === tab.key} onClick={() => changeStatus(tab.key)}
                  className={cn('min-h-[43px] rounded-xl border px-3 text-sm font-bold tracking-wide transition-colors hover:brightness-125', FOCUS, tab.color, tab.width, status === tab.key && 'border-current')}>
                  {tab.label}{tab.key !== 'completed' && <span className="ml-1 tabular-nums">· {counts[tab.key]}</span>}
                </button>
              ))}
            </nav>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:min-w-[17rem]">
              <div className="relative min-w-0 flex-1 xl:max-w-[390px]">
                <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" aria-hidden="true" />
                <input type="search" data-rappels-surface="search" aria-label="Rechercher un client ou une tâche" placeholder="Rechercher un client ou une tâche"
                  value={search} onChange={event => { setSearch(event.target.value); setLimit(PAGE_SIZE); }}
                  className={cn('h-[43px] w-full rounded-xl border border-[#2a444b] bg-[#11292e] pl-9 pr-2 text-sm text-white placeholder:text-slate-400', FOCUS)} />
              </div>
              <button type="button" className={cn(SOFT, 'inline-flex min-h-[43px] shrink-0 items-center justify-center gap-2 border-[#30494e] bg-[#142d32] xl:w-[137px]')} data-rappels-surface="button" aria-expanded={filtersOpen}
                aria-controls="rappels-filtres" onClick={() => setFiltersOpen(value => !value)}>
                Filtres <Plus className={cn('size-4', filtersOpen && 'rotate-45')} aria-hidden="true" />{activeFilters > 0 && <span className="text-[#FAD592]">{activeFilters}</span>}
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

      <div className={cn('grid min-w-0 items-stretch gap-4 xl:gap-5', selected && isWide && 'grid-cols-[minmax(0,1fr)_minmax(270px,19rem)] xl:grid-cols-[minmax(0,1fr)_360px]')}>
        <section data-rappels-surface="list" className="min-w-0 rounded-2xl border border-[#2b464c] bg-[#10282c]" aria-labelledby="rappels-list-title">
          <div className="mx-3 flex min-h-[55px] flex-wrap items-center justify-between gap-2 border-b border-[#2b464c] px-1">
            <h2 id="rappels-list-title" ref={taskListHeading} tabIndex={-1} className="text-base font-bold text-white sm:text-lg">{countLabel}</h2>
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
                <div aria-hidden="true" className={cn("hidden px-6 py-3 text-[10px] font-bold uppercase tracking-widest text-slate-400 md:grid", ROW_GRID)}>
                  <span className="pl-5">Action</span><span>Client</span><span>Échéance</span><span>Détail</span>
                </div>
                <DragDropContext onDragEnd={onDragEnd}>
                  <Droppable droppableId="rappels-tasks">
                    {provided => (
                      <ul ref={provided.innerRef} {...provided.droppableProps} className="px-2 pb-1 sm:px-3">
                        {filtered.slice(0, limit).map((task, index) => {
                          const date = deadline(task);
                          const current = task.id === selected?.id;
                          return (
                            <Draggable key={task.id} draggableId={task.id} index={index} isDragDisabled={order !== 'manual'}>
                              {(drag, snapshot) => (
                                <li ref={drag.innerRef} {...drag.draggableProps} data-rappels-selected={current ? 'true' : undefined} className={cn('relative rounded-lg border border-transparent',
                                  current ? 'border-[#624751] bg-[#1b3337] before:pointer-events-none before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-[#f77c7c]' : 'border-b-[#274045]', snapshot.isDragging && 'bg-[#184146] shadow-lg')}>
                                  {order === 'manual' && <span {...drag.dragHandleProps} aria-label={`Déplacer ${task.title}`} className={cn('absolute left-1 top-2 z-10 rounded p-1 text-slate-400 sm:top-3', FOCUS)}><GripVertical className="size-4" /></span>}
                                  <button type="button" title="Planifier la prochaine action"
                                    aria-label={`Planifier la prochaine action : ${task.title} · ${nameOf(task.contactId)}`}
                                    onClick={() => planNextAction(task)}
                                    className={cn('absolute top-0.5 z-10 grid size-11 cursor-pointer place-items-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-[#FAD592] md:top-1/2 md:-translate-y-1/2', FOCUS, order === 'manual' ? 'left-7' : 'left-0')}>
                                    {task.completed ? <Check className="size-4 text-emerald-300" aria-hidden="true" />
                                      : <span aria-hidden="true" className="size-4 rounded-full border border-current" />}
                                  </button>
                                  <div className={cn('grid min-h-[52px] w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-1 sm:px-3', ROW_GRID)}>
                                    <button type="button" className={cn('col-start-1 row-start-1 grid min-h-11 min-w-0 grid-cols-1 items-center gap-y-1 rounded-lg py-1 text-left transition-colors hover:bg-white/5 md:col-span-3 md:grid-cols-subgrid md:gap-x-5', FOCUS)}
                                      onClick={event => openTask(task, event.currentTarget)}
                                      aria-label={`Ouvrir la tâche : ${task.title} · ${nameOf(task.contactId)}`} aria-expanded={current}>
                                      <span className={cn('col-start-1 row-start-1 min-w-0 break-words text-sm font-bold text-white', order === 'manual' ? 'pl-16' : 'pl-9')}>
                                        {task.title}
                                      </span>
                                      <span className="col-start-1 row-start-2 min-w-0 break-words pl-9 text-xs font-semibold text-[#FAD592] md:col-start-2 md:row-start-1 md:pl-0 md:text-sm">{nameOf(task.contactId)}</span>
                                      <span title={date.dateLabel} className={cn('col-start-1 row-start-3 flex items-center gap-1.5 pl-9 text-xs font-semibold md:col-start-3 md:row-start-1 md:pl-0 md:text-sm', date.className)}>
                                        {reminderStatus(task) === 'overdue' ? <Clock className="size-3.5 shrink-0" aria-hidden="true" /> : <Calendar className="size-3.5 shrink-0" aria-hidden="true" />}{date.label}
                                      </span>
                                    </button>
                                    <button type="button" data-rappels-surface="button"
                                      aria-label={task.contactId ? `Ouvrir les tâches de ${nameOf(task.contactId)} : ${task.title}` : `Ouvrir le détail : ${task.title}`}
                                      onClick={event => task.contactId ? openClient(task) : openTask(task, event.currentTarget)}
                                      className={cn(SOFT, 'col-start-2 row-start-1 inline-flex min-h-11 items-center justify-center whitespace-nowrap px-2.5 text-xs md:col-start-4 lg:min-h-8')}>
                                      Ouvrir<ChevronRight className="ml-0.5 size-3.5" aria-hidden="true" />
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
                  <div className="mx-3 flex min-h-12 items-center justify-between gap-2 px-1 py-2 text-xs text-slate-300">
                    <span>{limit} tâches affichées sur {filtered.length}</span>
                    <button type="button" className={cn("flex min-h-9 items-center gap-1 rounded px-1 font-bold text-[#FAD592] hover:text-white", FOCUS)} onClick={() => setLimit(value => value + PAGE_SIZE)}>Voir la suite <ChevronRight className="size-3.5" aria-hidden="true" /></button>
                  </div>
                )}
              </>
            )}
        </section>

        {selected && isWide && (
          <aside data-rappels-surface="detail" aria-label="Détail de la tâche" className="relative rounded-2xl border border-[#3b5358] bg-[#132d32] p-4 xl:p-5">
            <button type="button" aria-label="Fermer le détail" onClick={closeDetails} className={cn('absolute right-3 top-3 grid size-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-200', FOCUS)}><X className="size-4" aria-hidden="true" /></button>
            <div className="pr-1">{details}</div>
          </aside>
        )}
      </div>

        </div>
      </div>

      {!isWide && (
        <Sheet open={!!selected && !modal} onOpenChange={open => { if (!open && !modal) closeDetails(); }}>
          <SheetContent side="bottom" data-rappels-surface="detail" hideClose className="max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-2xl border-white/15 bg-[#132d32] pb-[max(1.25rem,env(safe-area-inset-bottom))]" onCloseAutoFocus={event => event.preventDefault()}>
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
          defaultContactId={modal.contactId} allTasks={tasks} initialTask={modal.task}
          nextAction={modal.nextAction} nextActionAgencyId={modal.agencyId} />
      )}
    </div>
  );
}

export default RappelsView;
