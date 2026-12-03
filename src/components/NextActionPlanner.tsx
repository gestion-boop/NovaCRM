import { useId, useRef, useState, type FormEventHandler } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, UserRound, X } from 'lucide-react';
import type { Contact, Task } from '@/types';
import { localReminderDay } from '@/lib/rappelsNavigation';
import './NextActionPlanner.css';

type Priority = 'Urgent' | 'Haute' | 'Moyenne' | 'Basse';

interface Props {
  onClose: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  saving: boolean;
  error: string | null;
  contacts: Contact[];
  contactId: string;
  setContactId: (id: string) => void;
  allTasks: Task[];
  types: { id: Task['type']; label: string }[];
  type: Task['type'];
  setType: (type: Task['type']) => void;
  title: string;
  setTitle: (value: string) => void;
  presets: string[];
  presetCount: number;
  date: string;
  setDate: (value: string) => void;
  time: string;
  setTime: (value: string) => void;
  quickTimes: string[];
  priorities: { id: Priority; label: string }[];
  priority: Priority;
  setPriority: (value: Priority) => void;
  description: string;
  setDescription: (value: string) => void;
  origins: string[];
  origin: string;
  setOrigin: (value: string) => void;
}

const DATE_SHORTCUTS = ['Aujourd’hui', 'Demain', '+ 2 jours'];
const WEEKDAYS = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
const SHORT_DATE = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const FULL_DATE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const asLocalDate = (date: string) => new Date(date + 'T12:00:00');
const taskTime = (task: Task) => task.dueDate.split('T')[1]?.slice(0, 5) || '09:00';

export default function NextActionPlanner(p: Props) {
  const sectionId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const dateToggleRef = useRef<HTMLButtonElement>(null);
  const timeToggleRef = useRef<HTMLButtonElement>(null);
  const [month, setMonth] = useState(() => asLocalDate(p.date));
  const [customDate, setCustomDate] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [changingContact, setChangingContact] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);

  const contact = p.contacts.find(item => item.id === p.contactId);
  const initials = contact?.name.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('');
  const typeLabel = p.types.find(item => item.id === p.type)?.label;
  const selectedDate = asLocalDate(p.date);
  const today = localReminderDay();
  const shortDates = DATE_SHORTCUTS.map((label, offset) => {
    const day = asLocalDate(today);
    day.setDate(day.getDate() + offset);
    return { label, date: localReminderDay(day) };
  });
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const monthStart = new Date(year, monthIndex, 1, 12);
  const offset = (monthStart.getDay() + 6) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const pending = p.allTasks.filter(task => !task.completed && task.dueDate);
  const taskDays = new Set(pending.map(task => task.dueDate.slice(0, 10)));
  const dayTasks = pending.filter(task => task.dueDate.slice(0, 10) === p.date);
  const occupiedTimes = new Set(dayTasks.map(taskTime));
  const conflicts = dayTasks.filter(task => taskTime(task) === p.time);
  const visibleTimes = Array.from(new Set(['09:00', '14:30', '16:00', p.time].filter(Boolean))).sort();
  const extraPresets = p.presets.slice(p.presetCount);

  function chooseDate(date: string, custom: boolean) {
    p.setDate(date);
    setMonth(asLocalDate(date));
    setCustomDate(custom);
    setCalendarOpen(false);
  }

  function chooseTime(time: string) {
    p.setTime(time);
    setTimeOpen(false);
    if (timeToggleRef.current?.getClientRects().length) timeToggleRef.current.focus();
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !p.saving) p.onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="next-action-overlay" />
        <Dialog.Content className="next-action"
          onOpenAutoFocus={event => { event.preventDefault(); closeRef.current?.focus(); }}
          onCloseAutoFocus={event => {
            if (returnFocus.current instanceof HTMLElement && returnFocus.current.isConnected) {
              event.preventDefault();
              returnFocus.current.focus();
            }
          }}
          onInteractOutside={event => event.preventDefault()}
        >
          <div className="na-brand"><span aria-hidden="true">N</span><strong>NovaCRM</strong><small>Rappels &amp; Alertes</small></div>
          <header className="na-header">
            <div>
              <Dialog.Title className="na-title">
                <span className="na-desktop">Planifier la prochaine action</span><span className="na-mobile">Prochaine action</span>
              </Dialog.Title>
              <Dialog.Description className="na-muted">Le client, l’action, puis le créneau.</Dialog.Description>
            </div>
            <Dialog.Close ref={closeRef} type="button" className="na-button na-close" disabled={p.saving} aria-label="Fermer"><X size={20} /></Dialog.Close>
          </header>

          <form id="task-modal-form" className="na-form" onSubmit={p.onSubmit}>
            <div className="na-body">
              <div className="na-client">
                <span className="na-avatar" aria-hidden="true">{initials || <UserRound size={18} />}</span>
                {changingContact ? (
                  <label className="na-client-info">
                    <span className="na-eyebrow">Client</span>
                    <select className="na-input" value={p.contactId} onChange={event => p.setContactId(event.target.value)} autoFocus>
                      <option value="">Aucun client spécifique</option>
                      {p.contacts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                ) : (
                  <div className="na-client-info"><span className="na-eyebrow">Client rattaché</span><strong>{contact?.name || 'Aucun client spécifique'}</strong></div>
                )}
                {!!p.contacts.length && <button type="button" className="na-button" onClick={() => setChangingContact(!changingContact)}>{changingContact ? 'OK' : contact ? 'Changer' : 'Choisir'}</button>}
              </div>

              <div className="na-columns">
                <section className="na-card na-action" aria-labelledby={sectionId + '-action'}>
                  <h3 id={sectionId + '-action'}><b>1</b> Quelle action ?</h3>
                  <span className="na-eyebrow na-type-caption">Type d’action</span>
                  <div className="na-chips" role="group" aria-label="Type d’action">
                    {p.types.map(item => <button type="button" className="na-button" key={item.id} aria-pressed={p.type === item.id} onClick={() => p.setType(item.id)}>{item.label}</button>)}
                  </div>
                  <label className="na-field"><strong>Titre de l’action</strong>
                    <input className="na-input" type="text" required value={p.title} onChange={event => p.setTitle(event.target.value)}
                      placeholder={p.type === 'Rendez-vous' ? 'Ex. Premier rendez-vous' : 'Ex. Relancer la banque'} />
                  </label>
                  {!!p.presets.length && <>
                    <button className="na-button na-mobile na-toggle" type="button" aria-expanded={presetsOpen} onClick={() => setPresetsOpen(!presetsOpen)}>Titres rapides <ChevronDown size={14} /></button>
                    <div className="na-presets" data-expanded={presetsOpen}>
                      <div className="na-muted na-desktop">Titres rapides</div>
                      <div className="na-chips">
                        {p.presets.slice(0, p.presetCount).map(preset => <button type="button" className="na-button" key={preset} onClick={() => p.setTitle(preset)}>{preset}</button>)}
                        {extraPresets.length > 0 && <select className="na-input na-preset-select" aria-label="Autres titres" value={extraPresets.includes(p.title) ? p.title : ''} onChange={event => { if (event.target.value) p.setTitle(event.target.value); }}>
                          <option value="">Autres titres</option>{extraPresets.map(preset => <option key={preset}>{preset}</option>)}
                        </select>}
                      </div>
                    </div>
                  </>}
                </section>

                <section className="na-card na-when" aria-labelledby={sectionId + '-when'}>
                  <h3 id={sectionId + '-when'}><b>2</b> Quand ?</h3>
                  <div className="na-chips" role="group" aria-label="Dates rapides">
                    {shortDates.map(({ label, date }) => <button type="button" className="na-button" key={date} aria-pressed={!customDate && p.date === date} onClick={() => chooseDate(date, false)}>{label}</button>)}
                    <button type="button" className="na-button" aria-pressed={customDate} onClick={() => { setCustomDate(true); setMonth(selectedDate); setCalendarOpen(true); }}>Autre date</button>
                  </div>
                  <div className="na-schedule">
                    <button type="button" ref={dateToggleRef} className="na-button na-mobile na-date-toggle" aria-expanded={calendarOpen} onClick={() => { if (!calendarOpen) setMonth(selectedDate); setCalendarOpen(!calendarOpen); }}>
                      <CalendarDays size={18} /><strong>{FULL_DATE.format(selectedDate)}</strong><ChevronDown size={14} />
                    </button>
                    <div className="na-calendar" data-expanded={calendarOpen}>
                      <div className="na-month">
                        <button className="na-button" type="button" aria-label="Mois précédent" onClick={() => setMonth(new Date(year, monthIndex - 1, 1, 12))}><ChevronLeft size={16} /></button>
                        <strong aria-live="polite">{MONTH.format(month)}</strong>
                        <button className="na-button" type="button" aria-label="Mois suivant" onClick={() => setMonth(new Date(year, monthIndex + 1, 1, 12))}><ChevronRight size={16} /></button>
                      </div>
                      <div className="na-days">
                        {WEEKDAYS.map(day => <span className="na-weekday" key={day} aria-hidden="true">{day}</span>)}
                        {Array.from({ length: offset }, (_, i) => <span key={-i - 1} aria-hidden="true" />)}
                        {Array.from({ length: days }, (_, i) => {
                          const day = new Date(year, monthIndex, i + 1, 12);
                          const value = localReminderDay(day);
                          const busy = taskDays.has(value);
                          return <button type="button" className="na-day" key={value} aria-pressed={value === p.date}
                            aria-label={FULL_DATE.format(day) + (busy ? ', des actions sont prévues' : '')}
                            aria-current={value === today ? 'date' : undefined} data-busy={busy}
                            onClick={() => {
                              chooseDate(value, !shortDates.some(short => short.date === value));
                              if (dateToggleRef.current?.getClientRects().length) dateToggleRef.current.focus();
                            }}>{i + 1}</button>;
                        })}
                      </div>
                    </div>
                    <div className="na-time">
                      <strong className="na-desktop">Heure</strong>
                      <button type="button" ref={timeToggleRef} className="na-mobile na-time-toggle" aria-expanded={timeOpen || !p.time} onClick={() => setTimeOpen(!timeOpen)}>
                        <Clock size={18} /><strong>Heure</strong><span>{p.time || 'Choisir'} <ChevronDown size={14} /></span>
                      </button>
                      <div className="na-time-options" data-expanded={timeOpen || !p.time}>
                        <div className="na-slots">
                          {visibleTimes.map(time => <button type="button" key={time} className="na-button" aria-pressed={p.time === time} onClick={() => chooseTime(time)}>
                            {time}{occupiedTimes.has(time) && <small> · occupé</small>}
                          </button>)}
                        </div>
                        <label className="na-field na-time-field"><span className="na-muted">Autre heure</span>
                          <input className="na-input" type="time" value={p.time} onChange={event => p.setTime(event.target.value)} onInvalid={() => setTimeOpen(true)} required />
                        </label>
                        <details className="na-extra-times"><summary>Plus de créneaux</summary>
                          <div className="na-chips">
                            {p.quickTimes.filter(time => !visibleTimes.includes(time)).map(time => <button type="button" key={time} className="na-button" onClick={() => chooseTime(time)}>{time}{occupiedTimes.has(time) && <small> · occupé</small>}</button>)}
                          </div>
                        </details>
                      </div>
                    </div>
                  </div>
                  <p className="na-selected na-desktop"><CalendarDays size={19} /><strong>{FULL_DATE.format(selectedDate)}{p.time && ' · ' + p.time}</strong></p>
                  {conflicts.length > 0 && <p className="na-warning"><AlertCircle size={16} /><span>Créneau déjà occupé : {conflicts.map(task => task.title).join(', ')}</span></p>}
                </section>

                <section className="na-options">
                  <button className="na-option-toggle" type="button" aria-expanded={optionsOpen} aria-controls={sectionId + '-options'} onClick={() => setOptionsOpen(!optionsOpen)}>
                    <span><strong>Priorité et note</strong><small>{p.priority} · {p.description.trim() ? 'Note renseignée' : 'Aucune note'}</small></span>
                    <span className="na-option-affordance"><span className="na-desktop">{optionsOpen ? 'Masquer les options' : 'Ouvrir les options'}</span><ChevronRight size={16} /></span>
                  </button>
                  <div id={sectionId + '-options'} hidden={!optionsOpen} className="na-option-fields">
                    <div className="na-chips" role="group" aria-label="Priorité">{p.priorities.map(item => <button type="button" className="na-button" key={item.id} aria-pressed={p.priority === item.id} onClick={() => p.setPriority(item.id)}>{item.label}</button>)}</div>
                    <label className="na-field">Note <textarea className="na-input" rows={3} value={p.description} onChange={event => p.setDescription(event.target.value)} placeholder="Détails, pièces à demander, points à aborder…" /></label>
                    <label className="na-field">Canal d’acquisition <select className="na-input" value={p.origin} onChange={event => p.setOrigin(event.target.value)}>{p.origins.map(origin => <option key={origin}>{origin}</option>)}</select></label>
                  </div>
                </section>
              </div>
            </div>

            <footer className="na-footer">
              <div className="na-recap">
                <span className="na-eyebrow">Récapitulatif</span>
                <strong>{p.title.trim() || typeLabel}{contact && <span className="na-recap-client"> · {contact.name}</span>} · <span className="na-date-summary">{SHORT_DATE.format(selectedDate)}{p.time && ' à ' + p.time}</span></strong>
                {p.error && <p className="na-error" role="alert">{p.error}</p>}
              </div>
              <div className="na-footer-actions">
                <Dialog.Close type="button" className="na-button" disabled={p.saving}>Annuler</Dialog.Close>
                <button type="submit" className="na-button na-primary" disabled={p.saving}>{p.saving ? 'Enregistrement…' : 'Créer l’action'}</button>
              </div>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
