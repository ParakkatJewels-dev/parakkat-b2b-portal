import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MdSupportAgent } from 'react-icons/md';
import { PiArrowUpBold, PiTrash, PiX } from 'react-icons/pi';
import { usesAi } from '../../api/assistant.api';
import { useAssistantStore } from '../../store/assistantStore';
import { useAuthStore } from '../../store/authStore';

const STAY_EXAMPLES = ['Which rooms are free tonight?', 'Is room 4002 free tomorrow?', 'Rooms for 4 adults this Saturday, up to ₹15,000', 'Price of Tree House', 'How were bookings this month?'];
/** What each role can ask about, with questions to start from. */
const ROLES: Record<string, { about: string; examples: string[] }> = {
  ADMIN: { about: 'Ask about rooms, prices, bookings and agencies.', examples: [...STAY_EXAMPLES, 'Which agencies owe money?'] },
  AGENCY: { about: 'Ask about rooms, your price, bookings and credit.', examples: [...STAY_EXAMPLES, 'How much credit is left?'] },
  AGENT: { about: 'Ask about rooms, your price and your bookings.', examples: STAY_EXAMPLES },
};
const roundButton = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:bg-[var(--inner)]';

/** Opens the assistant; sits above the account capsule in the sidebar. */
export function AssistantButton({ onOpen }: { onOpen?: () => void }) {
  const { open, setOpen } = useAssistantStore();
  return (
    <div className="mx-3 mt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          onOpen?.();
        }}
        className="flex w-full items-center gap-2.5 rounded-full border border-[var(--field-border)] bg-[var(--inner)] p-1.5 pr-4 text-left text-[var(--ink)] transition-colors hover:bg-[var(--line)]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)]">
          <MdSupportAgent aria-hidden className="h-6 w-6" />
        </span>
        <span className="truncate text-sm font-semibold">Ask Parakkat</span>
      </button>
    </div>
  );
}

/** The same for the top bar, as an icon. */
export function AssistantIconButton({ className }: { className: string }) {
  const { open, setOpen } = useAssistantStore();
  return (
    <button type="button" aria-label="Ask Parakkat" title="Ask Parakkat" aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
      <MdSupportAgent aria-hidden className="h-6 w-6" />
    </button>
  );
}

/** The conversation with the assistant, beside the page. The page stays usable. */
export function AssistantPanel() {
  const { open, setOpen, messages, waiting, problem, ask, retry, clear } = useAssistantStore();
  const { about, examples } = ROLES[useAuthStore((s) => s.user?.role) ?? ''] ?? ROLES.AGENT;
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const aiQ = useQuery({ queryKey: ['assistant-ai'], queryFn: usesAi, enabled: open, staleTime: 30_000 });

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: 'end' });
  }, [open, messages, waiting, problem]);

  if (!open) return null;

  const send = (text: string) => {
    if (waiting || !text.trim()) return;
    setDraft('');
    void ask(text);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  return (
    <section
      role="dialog"
      aria-label="Ask Parakkat"
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      className="fixed inset-2 z-50 flex flex-col overflow-hidden rounded-[24px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-xl sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[400px]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--line)] py-3 pl-5 pr-3">
        <h2 className="flex-1 text-lg font-bold">Ask Parakkat</h2>
        {messages.length > 0 && (
          <button type="button" aria-label="Clear the conversation" title="Clear the conversation" onClick={clear} className={roundButton}>
            <PiTrash aria-hidden className="h-5 w-5" />
          </button>
        )}
        <button type="button" aria-label="Close the assistant" title="Close" onClick={() => setOpen(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#d93036] font-bold text-[#fff] transition-colors hover:bg-[#b9262c]">
          <PiX aria-hidden className="h-5 w-5" />
        </button>
      </header>

      <div className="custom-scrollbar flex-1 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div>
            <p className="text-base font-semibold">{about}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">It only reads. It cannot book or change anything.</p>
            <ul className="mt-5 space-y-2">
              {examples.map((text) => (
                <li key={text}>
                  <button type="button" onClick={() => send(text)} className="w-full rounded-2xl bg-[var(--inner)] px-4 py-3 text-left text-sm transition-colors hover:bg-[var(--line)]">
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div role="log" aria-live="polite" className="space-y-3">
          {messages.map((m, i) => (
            <p key={i} className={`w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-[18px] px-4 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'ml-auto bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--inner)]'}`}>
              {m.text}
            </p>
          ))}
          {waiting && <p className="text-sm text-[var(--muted)]">Looking it up...</p>}
        </div>
        {problem && (
          <div role="alert" className="mt-3 rounded-2xl bg-amber-100 px-4 py-3 text-sm text-amber-900">
            {problem}{' '}
            <button type="button" onClick={() => void retry()} className="font-semibold underline">Try again</button>
          </div>
        )}
        <div ref={end} />
      </div>

      <form onSubmit={submit} className="border-t border-[var(--line)] p-3">
        <div className="flex items-end gap-2 rounded-[22px] border border-[var(--field-border)] p-1.5 pl-4 focus-within:border-[var(--ink)]">
          <textarea
            ref={input}
            rows={1}
            maxLength={2000}
            aria-label="Your question"
            placeholder="Type your question"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              send(draft);
            }}
            className="max-h-32 min-h-10 flex-1 resize-none border-0 !bg-transparent py-2 text-sm text-[var(--ink)] outline-none [field-sizing:content] placeholder:text-[var(--muted)]"
          />
          <button type="submit" aria-label="Send" disabled={waiting || !draft.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] transition-opacity disabled:opacity-40">
            <PiArrowUpBold aria-hidden className="h-[18px] w-[18px]" />
          </button>
        </div>
        <p className="mt-2 px-2 text-xs text-[var(--muted)]">{aiQ.data ? 'AI can make mistakes.' : 'Use short questions.'} Check prices and rooms before you confirm them.</p>
      </form>
    </section>
  );
}
