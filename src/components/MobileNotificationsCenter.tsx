import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bell, Calendar, ChevronRight, ClipboardList, Download, MessageSquare, Settings, X } from 'lucide-react';
import type { Task } from '@/types';
import { localReminderDay, reminderDate, reminderStatus } from '@/lib/rappelsNavigation';
import { fetchGoogleCalendarEvents, getCachedAccessToken, hydrateAccessTokenFromSession, type GoogleCalendarEvent } from '@/lib/workspace';

export type NotificationAgendaFocus = { id?: string; date: string };
export type CenterNotice = { id: string; title: string; description: string; isMessage: boolean; open: () => void };
type Tab = 'actions' | 'messages' | 'agenda';
const TABS: { id: Tab; label: string }[] = [
  { id: 'actions', label: 'À traiter' }, { id: 'messages', label: 'Messages' }, { id: 'agenda', label: 'Agenda' },
];
const dateLabel = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const hourLabel = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087468]';

export interface MobileCenterActions {
  tasks: Task[];
  tasksLoading: boolean;
  tasksError: boolean;
  onClose: () => void;
  onOpenTask: (task: Task) => void;
  onOpenCalendar: (target: NotificationAgendaFocus) => void;
}

export function groupCenterTasks(tasks: Task[]) {
  const groups = { overdue: [] as Task[], today: [] as Task[] };
  for (const task of tasks) {
    const status = reminderStatus(task);
    if (status === 'overdue' || status === 'today') groups[status].push(task);
  }
  for (const rows of Object.values(groups)) {
    rows.sort((a, b) => (reminderDate(a.dueDate)?.getTime() ?? 0) - (reminderDate(b.dueDate)?.getTime() ?? 0));
  }
  return groups;
}

export function upcomingNotificationEvents(events: GoogleCalendarEvent[], now: Date) {
  const today = localReminderDay(now);
  return events.flatMap((event) => {
    const timed = event.start?.dateTime;
    const day = event.start?.date;
    if (!timed && !day) return [];
    const start = timed ? new Date(timed) : new Date(day + 'T00:00:00');
    if (!Number.isFinite(start.getTime())) return [];
    const date = timed ? localReminderDay(start) : day!;
    if (timed ? start < now : date < today) return [];
    return [{ event, start, date, allDay: !timed }];
  }).sort((a,b) => a.start.getTime() - b.start.getTime()).slice(0, 8);
}

function Row({ title, subtitle, icon, overdue, onClick }: { title: string; subtitle?: string; icon: ReactNode; overdue?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`grid w-full min-w-0 grid-cols-[2rem_minmax(0,1fr)_1rem] items-center gap-2.5 rounded-2xl border px-3 py-3 text-left ${overdue ? 'border-[#f2a9b5] bg-[#fff0f2] text-[#881d36] hover:border-[#bd3958]' : 'border-[#d1dee4] bg-white text-[#122a3a] hover:border-[#79b5b1]'} ${focus}`}>
    <span aria-hidden="true" className={`grid size-8 place-items-center rounded-lg border ${overdue ? 'border-[#f3b4be] bg-[#ffe0e6] text-[#9f2040]' : 'border-[#d6e8ed] bg-[#edf6f8] text-[#185d69]'}`}>{icon}</span>
    <span className="min-w-0 break-words">
      <span className="block text-[15px] font-bold leading-snug">{title}</span>
      {subtitle && <span className={`mt-0.5 block whitespace-pre-line text-sm leading-snug ${overdue ? 'font-semibold text-[#a51f40]' : 'text-[#425a68]'}`}>{subtitle}</span>}
    </span>
    <ChevronRight className="size-4 text-[#425a68]" aria-hidden="true" />
  </button>;
}

const Empty = ({ children }: { children: ReactNode }) => <p role="status" className="rounded-2xl border border-[#d1dee4] bg-white p-4 text-sm leading-relaxed text-[#425a68]">{children}</p>;
const LinkButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" className={`min-h-11 w-full rounded-xl border border-[#88a9ad] px-3 text-sm font-bold text-[#124f59] hover:bg-[#e1eff0] ${focus}`} onClick={onClick}>{children}</button>
);

export default function MobileNotificationsCenter({
  tasks, tasksLoading, tasksError, notices, loadingNotices, onClose, onOpenTask, onOpenCalendar, onNavigate, onSettings, updatePending, onApplyUpdate,
}: MobileCenterActions & {
  notices: CenterNotice[]; loadingNotices: boolean; onNavigate: (nav: string) => void; onSettings: () => void; updatePending: boolean; onApplyUpdate: () => void;
}) {
  const [tab, setTab] = useState<Tab>('actions');
  const [calendar, setCalendar] = useState<{ status: 'loading' | 'offline' | 'error' | 'ready'; events: GoogleCalendarEvent[] }>({ status: 'loading', events: [] });
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const groups = useMemo(() => groupCenterTasks(tasks), [tasks]);
  const agenda = useMemo(() => upcomingNotificationEvents(calendar.events, new Date()), [calendar.events]);
  const messages = notices.filter((n) => n.isMessage);
  const other = notices.filter((n) => !n.isMessage);

  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    if (tab !== 'agenda') return;
    let cancelled = false;
    setCalendar({ status: 'loading', events: [] });
    (async () => {
      try {
        const token = getCachedAccessToken() || await hydrateAccessTokenFromSession();
        if (!token) { if (!cancelled) setCalendar({ status: 'offline', events: [] }); return; }
        const events = await fetchGoogleCalendarEvents(token);
        if (!cancelled) setCalendar({ status: 'ready', events });
      } catch {
        if (!cancelled) setCalendar({ status: 'error', events: [] });
      }
    })();
    return () => { cancelled = true; };
  }, [tab]);

  const onTabKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next].id);
    tabsRef.current[next]?.focus();
  };
  const taskRow = (task: Task, late: boolean) => {
    const date = reminderDate(task.dueDate);
    const time = task.dueDate.includes('T') ? new Date(task.dueDate) : null;
    const subtitle = late ? (date ? 'Échéance dépassée · ' + dateLabel.format(date) : 'Échéance dépassée')
      : time && Number.isFinite(time.getTime()) ? 'Aujourd’hui à ' + hourLabel.format(time) : 'Aujourd’hui';
    return <Row key={task.id} title={task.title || 'Rappel'} subtitle={subtitle} overdue={late} icon={<ClipboardList className="size-[18px]" />} onClick={() => onOpenTask(task)} />;
  };
  const noticeRow = (notice: CenterNotice) => <Row key={notice.id} title={notice.title} subtitle={notice.description} icon={notice.isMessage ? <MessageSquare className="size-[18px]" /> : <Bell className="size-[18px]" />} onClick={notice.open} />;

  return <div className="flex h-full flex-col overflow-hidden bg-[#eff7fa] text-[#122a3a]">
    <header className="shrink-0 border-b border-[#d1dee4] bg-[#f7fbfd] px-4 pt-2">
      <span aria-hidden="true" className="mx-auto block h-1 w-10 rounded-full bg-[#aabec8]" />
      <div className="my-1 flex items-center justify-between gap-2">
        <h2 id="mobile-notifications-title" className="text-[26px] font-extrabold leading-tight tracking-tight">Notifications</h2>
        <button ref={closeRef} type="button" aria-label="Fermer les notifications" className={`grid size-11 shrink-0 place-items-center rounded-xl text-[#122a3a] hover:bg-[#e7f2f5] ${focus}`} onClick={onClose}><X aria-hidden="true" className="size-5" /></button>
      </div>
      {updatePending && (
        <button type="button" onClick={onApplyUpdate}
          className={`mb-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#b45a05] bg-[#f7a42a] px-3 text-sm font-extrabold text-[#321600] hover:bg-[#ffb84e] ${focus}`}>
          <Download aria-hidden="true" className="size-[18px] shrink-0" />
          Appliquer la mise à jour
        </button>
      )}
      <div role="tablist" aria-label="Catégories de notifications" className="grid grid-cols-3 gap-1">
        {TABS.map(({ id, label }, i) => <button key={id} ref={(el) => { tabsRef.current[i] = el; }} type="button" id={`mobile-notice-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`mobile-notice-panel-${id}`} tabIndex={tab === id ? 0 : -1}
          onClick={() => setTab(id)} onKeyDown={(e) => onTabKeys(e, i)}
          className={`min-h-11 rounded-t-xl border-b-[3px] px-1 text-[14px] font-bold ${tab === id ? 'border-[#087468] bg-[#d6eeee] text-[#104e52]' : 'border-transparent text-[#334f60] hover:bg-[#e6f0f3]'} ${focus}`}>{label}</button>)}
      </div>
    </header>

    <div key={tab} role="tabpanel" tabIndex={0} id={`mobile-notice-panel-${tab}`} aria-labelledby={`mobile-notice-tab-${tab}`} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {tab === 'actions' && <>
        {tasksLoading ? <Empty>Chargement des rappels…</Empty> : tasksError ? <Empty>Les rappels n’ont pas pu être chargés.</Empty> : !groups.overdue.length && !groups.today.length ? <Empty>Aucun rappel en retard ni à traiter aujourd’hui.</Empty> : null}
        {groups.overdue.length > 0 && <section className="space-y-2" aria-label="Rappels en retard">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-[#a51f40]"><span aria-hidden="true" className="size-2 rounded-full bg-[#a51f40]" />En retard <span className="rounded-full bg-[#ffe0e6] px-2 text-sm tabular-nums">{groups.overdue.length}</span></h3>
          {groups.overdue.slice(0, 12).map((task) => taskRow(task, true))}
        </section>}
        {groups.today.length > 0 && <section className="space-y-2" aria-label="Rappels du jour">
          <h3 className="text-base font-extrabold">Aujourd’hui</h3>{groups.today.slice(0, 12).map((task) => taskRow(task, false))}
        </section>}
        <LinkButton onClick={() => onNavigate('rappels')}>Voir tous les rappels</LinkButton>
        {other.length > 0 && <section className="space-y-2" aria-label="Autres alertes">
          <h3 className="text-base font-extrabold">Autres alertes</h3>{other.map(noticeRow)}
        </section>}
      </>}
      {tab === 'messages' && <>
        {loadingNotices ? <Empty>Chargement des messages…</Empty> : messages.length ? <div className="space-y-2">{messages.map(noticeRow)}</div> : <Empty>Aucune alerte de message non lue.</Empty>}
        <LinkButton onClick={() => onNavigate('chat')}>Ouvrir la messagerie</LinkButton>
      </>}
      {tab === 'agenda' && <>
        {calendar.status === 'loading' && <Empty>Chargement des rendez-vous…</Empty>}
        {calendar.status === 'offline' && <Empty>Ouvre l’agenda pour connecter ton calendrier Google.</Empty>}
        {calendar.status === 'error' && <Empty>Le calendrier Google n’est pas disponible pour l’instant.</Empty>}
        {calendar.status === 'ready' && !agenda.length && <Empty>Aucun prochain rendez-vous dans Google Agenda.</Empty>}
        {agenda.length > 0 && <section className="space-y-2" aria-label="Prochains rendez-vous"><h3 className="text-base font-extrabold">À venir</h3>
          {agenda.map(({ event, start, date, allDay }, index) => <Row key={event.id ?? date + ':' + index} title={event.summary || 'Rendez-vous'} subtitle={dateLabel.format(start) + (allDay ? ' · Toute la journée' : ' · ' + hourLabel.format(start))} icon={<Calendar className="size-[18px]" />} onClick={() => onOpenCalendar({ id: event.id, date })} />)}
        </section>}
        <LinkButton onClick={() => onNavigate('agenda')}>Ouvrir l’agenda complet</LinkButton>
      </>}
      <button type="button" className={`flex min-h-10 items-center gap-2 rounded-lg text-sm font-semibold text-[#425a68] ${focus}`} onClick={onSettings}><Settings aria-hidden="true" className="size-4" />Réglages et liste complète</button>
    </div>
  </div>;
}
