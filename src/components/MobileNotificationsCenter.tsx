import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bell, Camera, ChevronRight, CircleAlert, ClipboardList, Clock, Download, MessageSquare, Settings, X } from 'lucide-react';
import type { Task } from '@/types';
import { localReminderDay, reminderDate, reminderStatus } from '@/lib/rappelsNavigation';
import type { GoogleCalendarEvent } from '@/lib/workspace';
import './NotificationDrawer.css';
import './MobileNotificationPanels.css';

export type NotificationAgendaFocus = { id?: string; date: string };
export type CenterNotice = { id: string; rawType?: string; title: string; description: string; open: () => void };
type Tab = 'alerts' | 'actions';
const TABS: { id: Tab; label: string }[] = [
  { id: 'alerts', label: 'Alertes CRM' }, { id: 'actions', label: 'Rappels' },
];
const dateLabel = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const hourLabel = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const focus = 'nv-notice-focus';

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

const NOTICE_GROUPS = [
  { id: 'camera', label: 'Réservations de caméra', Icon: Camera },
  { id: 'feedback', label: 'Retours NovaTour', Icon: MessageSquare },
  { id: 'other', label: 'Autres alertes', Icon: Bell },
] as const;

function Panel({ label, tone, icon, count, children }: { label: string; tone: string; icon: ReactNode; count: number; children: ReactNode }) {
  return <section className="nv-mnotice-panel" data-tone={tone} aria-label={label}>
    <div className="nv-mnotice-panel-head">
      <span className="nv-mnotice-symbol" aria-hidden="true">{icon}</span>
      <h3>{label}</h3>
      <span className="nv-mnotice-count">{count}</span>
    </div>
    {children}
  </section>;
}

function Row({ title, subtitle, overdue, onClick }: { title: string; subtitle?: string; overdue?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`nv-mnotice-entry ${focus}`}>
    <span className="min-w-0 break-words">
      <span className="block text-[15px] font-bold leading-snug">{title}</span>
      {subtitle && <span className={`mt-1 block whitespace-pre-line text-[13px] leading-snug ${overdue ? 'font-semibold nv-mnotice-late-caption' : 'nv-notice-muted'}`}>{subtitle}</span>}
    </span>
    <ChevronRight className="size-4 shrink-0 nv-notice-muted" aria-hidden="true" />
  </button>;
}

const Empty = ({ children }: { children: ReactNode }) => <p role="status" className="rounded-2xl border nv-notice-card p-4 text-sm leading-relaxed">{children}</p>;
const LinkButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" className={`min-h-11 w-full rounded-xl border nv-notice-action px-3 text-sm font-bold ${focus}`} onClick={onClick}>{children}</button>
);

export default function MobileNotificationsCenter({
  tasks, tasksLoading, tasksError, notices, alertCards, loadingNotices, onClose, onOpenTask, onNavigate, onSettings, updatePending, onApplyUpdate,
}: MobileCenterActions & {
  notices: CenterNotice[]; /** Cartes colorées d'avant (une par alerte) : remplacent les blocs groupés. */ alertCards?: ReactNode[]; loadingNotices: boolean; onNavigate: (nav: string) => void; onSettings: () => void; updatePending: boolean; onApplyUpdate: () => void;
}) {
  const [tab, setTab] = useState<Tab>('alerts');
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const groups = useMemo(() => groupCenterTasks(tasks), [tasks]);
  const groupedNotices = useMemo(() => {
    const grouped: Record<(typeof NOTICE_GROUPS)[number]['id'], CenterNotice[]> = { camera: [], feedback: [], other: [] };
    for (const notice of notices) {
      const type = notice.rawType ?? '';
      const group = type.startsWith('camera_reservation') ? 'camera' : type === 'novatour_satisfaction' ? 'feedback' : 'other';
      grouped[group].push(notice);
    }
    return grouped;
  }, [notices]);

  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  }, []);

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
    return <Row key={task.id} title={task.title || 'Rappel'} subtitle={subtitle} overdue={late} onClick={() => onOpenTask(task)} />;
  };
  const noticeRow = (notice: CenterNotice) => <Row key={notice.id} title={notice.title} subtitle={notice.description} onClick={notice.open} />;

  return <div className="nv-mnotice flex h-full flex-col overflow-hidden">
    <div className="nv-mnotice-head shrink-0 border-b px-4 pb-3.5 pt-2.5">
      <div className="nv-notice-close-row mb-2">
        <button ref={closeRef} type="button" aria-label="Fermer les notifications" className={`nv-notice-close grid place-items-center rounded-[15px] ${focus}`} onClick={onClose}><X aria-hidden="true" className="size-5" strokeWidth={2.2} /></button>
      </div>
      <h2 id="mobile-notifications-title" className="text-[27px] font-extrabold leading-tight tracking-tight">Notifications</h2>
      <p className="nv-notice-muted mt-0.5 text-[13px] leading-snug">{tab === 'alerts' ? 'Les nouveautés de ton espace de travail.' : 'Tes actions à traiter, par ordre de priorité.'}</p>
      <div role="tablist" aria-label="Catégories de notifications" className="nv-mnotice-tabs mt-3 grid grid-cols-2 gap-1">
        {TABS.map(({ id, label }, i) => {
          const Icon = id === 'alerts' ? Bell : ClipboardList;
          const count = id === 'alerts' ? (loadingNotices ? 0 : notices.length) : (tasksLoading || tasksError ? 0 : groups.overdue.length);
          return <button key={id} ref={(el) => { tabsRef.current[i] = el; }} type="button" id={`mobile-notice-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`mobile-notice-panel-${id}`} tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)} onKeyDown={(e) => onTabKeys(e, i)}
            className={`nv-mnotice-tab ${focus}`}>
            <Icon className="size-4 shrink-0" aria-hidden="true" /><span>{label}</span>
            {count > 0 && <span aria-hidden="true" data-priority={id === 'actions' ? 'late' : undefined} className="nv-mnotice-tab-count">{count > 99 ? '99+' : count}</span>}
          </button>;
        })}
      </div>
    </div>

    <div key={tab} role="tabpanel" tabIndex={0} id={`mobile-notice-panel-${tab}`} aria-labelledby={`mobile-notice-tab-${tab}`} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {tab === 'alerts' && <>
        {updatePending && <div className="nv-mnotice-update">
          <span className="nv-mnotice-symbol" aria-hidden="true"><Download className="size-[18px]" /></span>
          <strong className="min-w-0 flex-1 text-[13px] leading-snug">Mise à jour disponible</strong>
          <button type="button" aria-label="Appliquer la mise à jour" onClick={onApplyUpdate} className={`nv-mnotice-update-button ${focus}`}>Appliquer</button>
        </div>}
        {loadingNotices ? <Empty>Chargement des alertes…</Empty> : alertCards && notices.length
          ? <div className="space-y-3">{alertCards}</div>
          : notices.length
          ? NOTICE_GROUPS.map(({ id, label, Icon }) => groupedNotices[id].length > 0 &&
            <Panel key={id} label={label} tone={id} count={groupedNotices[id].length} icon={<Icon className="size-[18px]" />}>
              {groupedNotices[id].map(noticeRow)}
            </Panel>)
          : <Empty>Aucune alerte CRM non lue.</Empty>}
      </>}
      {tab === 'actions' && <>
        {tasksLoading ? <Empty>Chargement des rappels…</Empty> : tasksError ? <Empty>Les rappels n’ont pas pu être chargés.</Empty> : <>
          {!groups.overdue.length && !groups.today.length && <Empty>Aucun rappel en retard ni à traiter aujourd’hui.</Empty>}
          {groups.overdue.length > 0 && <Panel label="En retard" tone="late" count={groups.overdue.length} icon={<CircleAlert className="size-[18px]" />}>
            {groups.overdue.slice(0, 12).map((task) => taskRow(task, true))}
          </Panel>}
          {groups.today.length > 0 && <Panel label="Aujourd’hui" tone="today" count={groups.today.length} icon={<Clock className="size-[18px]" />}>
            {groups.today.slice(0, 12).map((task) => taskRow(task, false))}
          </Panel>}
        </>}
        <LinkButton onClick={() => onNavigate('rappels')}>Voir tous les rappels</LinkButton>
      </>}
      <div className="nv-mnotice-footer">
        <button type="button" className={`flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-sm font-semibold nv-notice-muted ${focus}`} onClick={onSettings}>
          <Settings aria-hidden="true" className="size-4 shrink-0" /><span className="flex-1">Réglages et liste complète</span><ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </button>
      </div>
    </div>
  </div>;
}
