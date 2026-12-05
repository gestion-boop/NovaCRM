/** Notifications déjà représentées par un raccourci ou une action dédiée. */
export const MOBILE_HOME_OTHER_CHANNELS = [
  'app_update', 'message', 'chat_message', 'mention', 'shared_message', 'reaction', 'shared_chat_message',
  'task_assigned', 'shared_task', 'task_message', 'email_received', 'mail_received',
  'calendar_event', 'calendar_event_updated', 'agenda_event',
] as const;

export function showInMobileHomeBell(type: string) {
  return !(MOBILE_HOME_OTHER_CHANNELS as readonly string[]).includes(type);
}

type AgendaEvent = { start?: { dateTime?: string }; status?: string; created?: string; updated?: string };

export function mobileAgendaSignal(events: AgendaEvent[], now: number, lastAgendaView: number) {
  let upcoming = false, changed = false;
  for (const event of events) {
    if (event.status === 'cancelled' || !event.start?.dateTime) continue;
    const start = Date.parse(event.start.dateTime);
    if (!Number.isFinite(start) || start < now) continue;
    if (start - now <= 60 * 60_000) upcoming = true;
    const created = Date.parse(event.created || '');
    const updated = Date.parse(event.updated || '');
    // Google peut toucher updated à la création. Une nouvelle invitation ou
    // un événement réellement mis à jour depuis la dernière visite reste ici.
    if (start - now <= 7 * 86_400_000 &&
      ((created > lastAgendaView && created <= now) ||
       (updated > lastAgendaView && updated <= now && updated - created > 60_000))) changed = true;
  }
  return upcoming ? 'Rendez-vous dans l’heure' : changed ? 'Rendez-vous nouveau ou modifié' : '';
}
