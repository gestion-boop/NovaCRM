import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { cibleDepuisLien, type CibleMessage } from '@/lib/lienNotification';

type Alert = {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  entity_id: string | null;
  entity_type: string | null;
  is_read: boolean;
};

const path = '/messagerie?';

function directTarget(alert: Alert): CibleMessage | null {
  if (!alert.link?.startsWith(path)) return null;
  const parsed = cibleDepuisLien(alert.link);
  if (parsed.channelId) return null;
  if (parsed.conversationId) return parsed;
  if (alert.entity_type !== 'conversation' || !parsed.messageId || !alert.entity_id) return null;
  const conversationId = cibleDepuisLien(path + new URLSearchParams({ conversation: alert.entity_id })).conversationId;
  return conversationId ? { messageId: parsed.messageId, conversationId } : null;
}

export default function StagiaireMessageBell({ userId, onOpenMessage }: {
  userId: string;
  onOpenMessage: (target: CibleMessage) => void;
}) {
  const [alerts, setAlerts] = useState<(Alert & { target: CibleMessage })[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const sequence = useRef(0);
  const button = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(async () => {
    const n = ++sequence.current;
    try {
      const { data, error } = await supabase.from('notifications')
        .select('id,title,body,link,entity_id,entity_type,is_read')
        .eq('user_id', userId).eq('type', 'message').is('dismissed_at', null)
        .or('and(entity_type.eq.conversation,link.like./messagerie?highlight=*),link.like./messagerie?conversation=*')
        .order('is_read', { ascending: true })
        .order('created_at', { ascending: false }).limit(50);
      if (n !== sequence.current) return;
      if (error) throw error;
      setAlerts((data || []).flatMap((alert) => {
        const target = directTarget(alert);
        return target ? [{ ...alert, target }] : [];
      }));
      setStatus('ready');
    } catch {
      if (n === sequence.current) setStatus('error');
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
    const sub = supabase.channel(`intern_message_alerts_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => void refresh())
      .subscribe((state) => { if (state === 'SUBSCRIBED') void refresh(); });
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      sequence.current++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      void supabase.removeChannel(sub);
    };
  }, [refresh, userId]);

  const unread = alerts.filter((alert) => !alert.is_read).length;
  const close = () => { setOpen(false); button.current?.focus(); };
  const select = (alert: Alert & { target: CibleMessage }) => {
    setOpen(false);
    onOpenMessage(alert.target);
    if (!alert.is_read) {
      void (async () => {
        await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('id', alert.id);
        await refresh();
      })().catch(() => undefined);
    }
  };
  return (
    <div className="relative" onKeyDown={(event) => { if (open && event.key === 'Escape') close(); }}>
      <button ref={button} type="button" onClick={() => { setOpen(!open); if (!open) void refresh(); }}
        className="relative p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200"
        title="Notifications de la messagerie" aria-expanded={open} aria-controls={open ? 'intern-message-alerts' : undefined}
        aria-label={`Notifications de la messagerie : ${unread} non lu(s)`}>
        <Bell className="w-4 h-4" />
        {unread > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 min-w-4 rounded-full bg-[#F7BC5F] px-1 text-[10px] font-bold text-slate-950">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <section id="intern-message-alerts" aria-label="Notifications des conversations"
          className="absolute right-[-44px] sm:right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-white/15 bg-[#07191b] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
            <h2 className="text-sm font-bold">Notifications</h2>
            <button type="button" onClick={close} className="p-2" aria-label="Fermer les notifications"><X className="h-4 w-4" /></button>
          </div>
          <div className="max-h-[55dvh] overflow-y-auto p-2">
            {status === 'loading' && <p className="px-2 py-3 text-sm text-gray-300" role="status">Chargement des notifications…</p>}
            {status === 'error' && <button type="button" onClick={() => void refresh()} className="px-2 py-3 text-sm underline">Notifications indisponibles. Réessayer</button>}
            {status === 'ready' && !alerts.length && <p className="px-2 py-3 text-sm text-gray-300">Aucune notification de message pour l’instant.</p>}
            {alerts.map((alert) => (
              <button key={alert.id} type="button" onClick={() => select(alert)}
                className="block w-full rounded-lg px-3 py-2 text-left hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#F7BC5F]">
                <span className="block break-words text-sm font-semibold">
                  {!alert.is_read && <span className="mr-2 text-[#F7BC5F]" aria-label="Non lue">●</span>}{alert.title}
                </span>
                {alert.body && <span className="block break-words text-xs text-gray-300">{alert.body}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
