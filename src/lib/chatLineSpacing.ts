import type { ClipboardEvent } from 'react';

/** Keep line breaks and paragraph gaps, but collapse runs of blank lines from copied mail. */
export function compactChatLineSpacing(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\n(?:[^\S\n\u2028\u2029]*\n){2,}/g, '\n\n');
}

/** Intercept only text that needs compacting; leave normal paste and attachment handling alone. */
export function pasteCompactChatText(event: ClipboardEvent<HTMLTextAreaElement>, setText: (text: string) => void): void {
  if (event.defaultPrevented || !event.clipboardData) return;
  if (Array.from(event.clipboardData.items || []).some((item) => item.kind === 'file')) return;

  const original = event.clipboardData.getData('text/plain');
  const compact = compactChatLineSpacing(original);
  if (!original || original === compact) return;

  const field = event.currentTarget;
  event.preventDefault();
  const start = field.selectionStart;
  field.setRangeText(compact, start, field.selectionEnd, 'end');
  const next = field.value;
  setText(next);
  // A controlled textarea may reset selection while committing its value.
  const cursor = start + compact.length;
  queueMicrotask(() => {
    if (field.isConnected && field.value === next) field.setSelectionRange(cursor, cursor);
  });
}
