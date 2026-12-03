import { useId, useState, type FormEvent } from 'react';
import { ArrowUpRight, Calendar, ClipboardList, FileEdit, ListTodo, Mail, Sparkles, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

type NovaOptions = { prefill?: string; initialPrompt?: string };

type ClientNovaToolsProps = {
  clientName: string;
  mobile: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenNova: (options?: NovaOptions) => void;
  onReport?: () => void;
};

export function ClientNovaTools({ clientName, mobile, open, onOpenChange, onOpenNova, onReport }: ClientNovaToolsProps) {
  const requestId = useId();
  const [request, setRequest] = useState('');
  const context = `Concernant le dossier de ${clientName} : `;
  const launch = (options?: NovaOptions) => {
    onOpenChange(false);
    onOpenNova(options);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = request.trim();
    if (!text) return;
    launch({ prefill: context + text });
    setRequest('');
  };
  const shortcuts = [
    { label: 'Synthèse du dossier', icon: ClipboardList, action: () => launch({ initialPrompt: `Fais-moi une synthèse du dossier de ${clientName} et indique les prochaines actions possibles, sans rien modifier.` }) },
    ...(onReport ? [{ label: 'Compte rendu', icon: FileEdit, action: () => { onOpenChange(false); onReport(); } }] : []),
    { label: 'Préparer une tâche', icon: ListTodo, action: () => launch({ prefill: context + 'Aide-moi à préparer une tâche de suivi : ' }) },
    { label: 'Préparer un RDV', icon: Calendar, action: () => launch({ prefill: context + 'Aide-moi à préparer un rendez-vous : ' }) },
    { label: 'Rédiger un e-mail', icon: Mail, action: () => launch({ prefill: context + 'Rédige un brouillon d’e-mail, sans l’envoyer. Voici le sujet : ' }) },
  ];

  const trigger = (
    <button type="button" aria-label="Nova" data-profile-action="nova"
      className="flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[#F7BC5F]/45 bg-[#F7BC5F]/10 px-1.5 text-[#FAD592] transition-colors hover:border-[#F7BC5F] hover:bg-[#F7BC5F]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F7BC5F] data-[state=open]:bg-[#F7BC5F]/20 sm:flex-row sm:gap-1.5 sm:px-2.5">
      <Sparkles className="size-4 shrink-0" aria-hidden="true" />
      <span className="text-[10px] font-extrabold leading-tight sm:text-sm">Nova</span>
    </button>
  );

  const body = (
    <>
      <div className="grid grid-cols-2 gap-2">
        {shortcuts.map(({ label, icon: Icon, action }) => (
          <button key={label} type="button" onClick={action}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-left text-xs font-semibold text-slate-100 transition-colors hover:border-[#F7BC5F]/60 hover:bg-[#F7BC5F]/10 hover:text-[#FAD592] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F7BC5F]">
            <Icon className="size-4 shrink-0 text-[#F7BC5F]" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <form className="space-y-2 border-t border-white/15 pt-3" onSubmit={submit}>
        <label htmlFor={requestId} className="block text-xs font-bold text-white">Demander à Nova</label>
        <textarea id={requestId} value={request} onChange={(event) => setRequest(event.target.value)} rows={2} maxLength={2000}
          placeholder="Ex. Prépare la prochaine relance"
          className="block w-full resize-y rounded-xl border border-white/20 bg-black/25 px-3 py-2 text-base text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F7BC5F] sm:text-sm" />
        <p className="text-xs leading-relaxed text-slate-300">La demande s’ouvre dans Nova. Tu peux la relire avant de l’envoyer.</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => launch({ prefill: context })}
            className="min-h-11 rounded-md px-1 text-xs font-semibold text-[#FAD592] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F7BC5F]">
            Ouvrir l’assistant
          </button>
          <button type="submit" disabled={!request.trim()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#F7BC5F] px-3 text-xs font-bold text-slate-950 hover:bg-[#FAD592] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F7BC5F] disabled:opacity-45">
            Continuer dans Nova <ArrowUpRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </>
  );

  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-[80dvh] space-y-3 overflow-y-auto rounded-t-2xl border-white/15 bg-[#0b2427] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-100">
          <div className="pr-10">
            <SheetTitle>Outils Nova</SheetTitle>
            <SheetDescription className="break-words text-slate-300">Dossier de {clientName}</SheetDescription>
          </div>
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} aria-label="Outils Nova"
        className="max-h-[var(--radix-popover-content-available-height)] w-[min(23rem,calc(100vw_-_1.5rem))] space-y-3 overflow-y-auto rounded-2xl border-[#F7BC5F]/35 bg-[#0b2427] text-slate-100 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-white">Outils Nova</h2>
            <p className="break-words text-xs text-slate-300">Dossier de {clientName}</p>
          </div>
          <button type="button" aria-label="Fermer les outils Nova" onClick={() => onOpenChange(false)}
            className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F7BC5F]">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {body}
      </PopoverContent>
    </Popover>
  );
}
