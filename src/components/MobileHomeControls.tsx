import { Bell, Calendar, Mail, MessageSquare } from 'lucide-react';
import { classeArrondiTuile, type FormeIcones } from '@/lib/formeIconesAccueil';

type Palette = { ink: string; accent: string; wash: string; active: string; border: string; surface: string; fill?: string; onFill?: string };
const GOLD: Palette = { ink: '#6b4309', accent: '#a16b20', wash: '#fffaf0', active: '#f9e9c2', border: '#e8d1a2', surface: '#fffdf8' };
const THEMES: Record<string, Palette> = {
  novavisio: { ink: '#174d6c', accent: '#168aad', wash: '#f2fbff', active: '#ddf1f8', border: '#b8dce9', surface: '#f9fdff' },
  novatour: { ink: '#244c8a', accent: '#315fbd', wash: '#f2f6ff', active: '#e4edff', border: '#c4d5f3', surface: '#fbfdff' },
  immosphera: { ink: '#684d0b', accent: '#99720d', wash: '#fffbe8', active: '#faedb5', border: '#e8d695', surface: '#fffdf6' },
  conseilsfinances: { ...GOLD, accent: '#a27424', border: '#e6cea0' },
};

export function mobileHomeBrand(name?: string, slug?: string) {
  const match = [name, slug].map((value) => (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, ''));
  const id = Object.keys(THEMES).find((key) => match.some((value) => value === key || value.startsWith(key)));
  return id ?? 'conseilsfinances';
}

const DARK_GOLD: Palette = { ink: '#f6d58a', accent: '#e8b95a', wash: '#221c12', active: '#44341e', border: '#775b32', surface: '#292216', fill: '#e7bb67', onFill: '#251907' };
const DARK_THEMES: Record<string, Palette> = {
  novavisio: { ink: '#70e4f2', accent: '#22b8cf', wash: '#0a2432', active: '#174153', border: '#2c6175', surface: '#102d3e', fill: '#64d8eb', onFill: '#092834' },
  novatour: { ink: '#b8d3ff', accent: '#87b4ff', wash: '#0d1d39', active: '#233e67', border: '#486592', surface: '#172c4e', fill: '#98c1ff', onFill: '#102342' },
  immosphera: { ink: '#f8df84', accent: '#e4c254', wash: '#201c10', active: '#423719', border: '#796630', surface: '#2b2616', fill: '#e6c658', onFill: '#292108' },
  conseilsfinances: DARK_GOLD,
};

// Les couleurs de repérage restent stables d'une entité à l'autre.
const HOME_ICON_INK = {
  light: { blue: '#1d4ed8', purple: '#6d28a3', teal: '#0f6c59', neutral: '#536174', alert: '#b91c3c', update: '#9a4500', mic: '#b2fff3' },
  dark: { blue: '#93c5fd', purple: '#d5b6ff', teal: '#72e3c3', neutral: '#becddd', alert: '#ff9cab', update: '#ffb368', mic: '#003a32' },
} as const;

// Couleurs d'avant (demandé : « comme c'était avant ») : turquoise sombre
// commun à toutes les sociétés, sans teinte propre à l'entité.
const CLASSIC_DARK: Palette = { ink: '#e2f4f1', accent: '#F7BC5F', wash: '#071317', active: '#12383c', border: '#1d5559', surface: '#0b2226', fill: '#F7BC5F', onFill: '#251907' };
const CLASSIC_ICONS = {
  light: HOME_ICON_INK.light,
  dark: { blue: '#7dd3fc', purple: '#c4b5fd', teal: '#5eead4', neutral: '#cbd5e1', alert: '#fb7185', update: '#fb923c', mic: '#003a32' },
} as const;

export function mobileHomePalette(_name?: string, _slug?: string, dark = false) {
  const surfaces = dark ? CLASSIC_DARK : GOLD;
  return { ...surfaces, icons: CLASSIC_ICONS[dark ? 'dark' : 'light'] };
}

// Déclinaison statique de l'iris NovaVisio Studio : lumière diffuse et
// trois teintes en diagonale, sans animation ni ressource supplémentaire.
const HOME_IRIS = {
  novavisio: { light: ['#f4f9ff', '#dceff5', '#e3f3f1', '#fffefe'], dark: ['#16294c', '#164054', '#0b2e36', '#2a5571'] },
  novatour: { light: ['#f5f8ff', '#e0edfb', '#e7ebff', '#ffffff'], dark: ['#182345', '#1d3d5f', '#132e48', '#335383'] },
  immosphera: { light: ['#fffdf3', '#f7ebc7', '#f1eadc', '#fffef9'], dark: ['#2b231a', '#41381f', '#282319', '#55482b'] },
  conseilsfinances: { light: ['#fffaf0', '#f7ecd5', '#f2e7dc', '#fffefd'], dark: ['#2b211b', '#443321', '#2e2119', '#584129'] },
} as const;

export function mobileHomeIris(name?: string, slug?: string, dark = false, hasWallpaper = false) {
  const tones = HOME_IRIS[mobileHomeBrand(name, slug) as keyof typeof HOME_IRIS] ?? HOME_IRIS.conseilsfinances;
  const [start, middle, end, glow] = tones[dark ? 'dark' : 'light'];
  // Si une photo est configurée, l'iris la teinte sans la masquer ni
  // remplacer son réglage d'opacité.
  const tone = (color: string) => hasWallpaper ? color + '29' : color;
  return {
    backgroundColor: hasWallpaper ? 'transparent' : start,
    backgroundImage: `radial-gradient(ellipse 104% 62% at 46% 0%, ${glow}${hasWallpaper ? '24' : 'dc'} 0%, ${glow}00 80%), linear-gradient(145deg, ${tone(start)} 0%, ${tone(middle)} 55%, ${tone(end)} 100%)`,
  };
}

type Props = {
  palette: ReturnType<typeof mobileHomePalette>;
  unreadChat: number;
  unreadMail: number;
  agendaSignal: string;
  unreadAlerts: number;
  updatePending: boolean;
  onNavigate: (nav: string) => void;
  onOpenNotifications?: () => void;
  // Skin personnel de l'utilisateur (Paramètres → Skin) : forme des
  // pastilles de cette rangée. Absent = rectangulaire (aspect actuel).
  formeIcones?: FormeIcones;
};

const GRADIENTS: Record<string, string> = {
  chat: 'from-[#00B4DB] via-[#0083B0] to-[#005C8A]',
  'mail-unread': 'from-[#1E3A8A] via-[#1E293B] to-[#0F172A]',
  agenda: 'from-[#059669] via-[#047857] to-[#064E3B]',
  notifications: 'from-[#8B1E3F] via-[#63142A] to-[#3B0A18]',
};

export function MobileHomeShortcutBar({ palette, unreadChat, unreadMail, agendaSignal, unreadAlerts, updatePending, onNavigate, onOpenNotifications, formeIcones = 'square' }: Props) {
  const rond = formeIcones === 'round';
  const items = [
    { id: 'chat', tone: 'blue' as const, label: 'Chat', Icon: MessageSquare, count: unreadChat, detail: unreadChat ? `${unreadChat} non lu(s)` : '' },
    { id: 'mail-unread', tone: 'purple' as const, label: 'Mails', Icon: Mail, count: unreadMail, detail: unreadMail ? `${unreadMail} non lu(s)` : '' },
    { id: 'agenda', tone: 'teal' as const, label: 'Agenda', Icon: Calendar, count: 0, detail: agendaSignal },
    { id: 'notifications', tone: 'neutral' as const, label: 'Notifications', Icon: Bell, count: unreadAlerts, detail: [unreadAlerts > 0 ? `${unreadAlerts} alerte(s) non lue(s)` : '', updatePending ? 'Mise à jour disponible' : ''].filter(Boolean).join(' · ') },
  ];
  return <div role="group" aria-label="Raccourcis de l’accueil" className="grid grid-cols-4 gap-1.5 min-[360px]:gap-2">
    {items.map(({ id, label, Icon, count, detail, tone }) => {
      const bell = id === 'notifications';
      const iconColor = count > 0 || (id === 'agenda' && agendaSignal)
        ? palette.icons.alert : bell && updatePending ? palette.icons.update : palette.icons[tone];
      const accessibleLabel = [label, detail].filter(Boolean).join(' · ');
      return <button key={id} type="button" aria-label={accessibleLabel} title={accessibleLabel}
        onClick={() => bell ? (onOpenNotifications ? onOpenNotifications() : onNavigate('rappels')) : onNavigate(id)}
        className={`relative grid h-14 min-w-0 place-items-center ${classeArrondiTuile(formeIcones, 'rounded-2xl')} transition active:scale-[.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
        style={{ color: palette.ink, outlineColor: palette.accent }}>
        {/* Pastilles colorées d'avant (dégradé + reflet), tout le bloc reste tactile.
            Skin « Icônes rondes » : la pastille devient un cercle parfait
            (largeur = hauteur de 52 px), même dégradé, même pictogramme. */}
        <span aria-hidden="true" className={`pointer-events-none relative grid h-[52px] place-items-center overflow-hidden ${classeArrondiTuile(formeIcones, 'rounded-2xl')} border border-white/10 bg-gradient-to-br ${GRADIENTS[id]} shadow-[0_6px_16px_-4px_rgba(0,0,0,0.5)]`}
          style={{ width: rond ? '52px' : 'min(calc(100% - 8px), 4.25rem)' }}>
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
          <span className="relative grid size-8 place-items-center"><Icon aria-hidden="true" className="size-[23px]" strokeWidth={2} style={{ color: '#fff' }} />
            {count > 0 && <span aria-hidden="true" className="absolute -right-2 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-0.5 text-[10px] font-black"
              style={{ color: '#fff', backgroundColor: '#e11d48', boxShadow: '0 0 0 2px #071317' }}>{count > 9 ? '9+' : count}</span>}
            {id === 'agenda' && agendaSignal && <span aria-hidden="true" className="absolute -right-1 -top-0.5 size-2.5 rounded-full" style={{ backgroundColor: '#fb7185', boxShadow: '0 0 0 2px #071317' }} />}
            {bell && updatePending && <span aria-hidden="true" className="absolute -left-2 -top-1 size-2.5 rounded-full" style={{ backgroundColor: '#fb923c', boxShadow: '0 0 0 2px #071317' }} />}
          </span>
        </span>
      </button>;
    })}
  </div>;
}
