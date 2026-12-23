import { create } from 'zustand';
import { askAssistant, type AssistantMessage } from '../api/assistant.api';
import { useAuthStore } from './authStore';

interface AssistantState {
  open: boolean;
  messages: AssistantMessage[];
  waiting: boolean;
  /** Why the last question has no answer. */
  problem: string;
  setOpen: (open: boolean) => void;
  ask: (text: string) => Promise<void>;
  retry: () => Promise<void>;
  clear: () => void;
}

const EMPTY = { messages: [], waiting: false, problem: '' };

/** Kept in memory only, so that a conversation lasts while moving between pages, and ends with the sign-in. */
export const useAssistantStore = create<AssistantState>((set, get) => {
  // An answer to a conversation that was cleared meanwhile is dropped.
  let current = 0;
  const send = async (messages: AssistantMessage[]) => {
    const mine = ++current;
    set({ messages, waiting: true, problem: '' });
    try {
      const reply = await askAssistant(messages);
      if (mine === current) set({ messages: [...messages, { role: 'assistant', text: reply }], waiting: false });
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      if (mine === current) set({ waiting: false, problem: message ?? 'The assistant could not be reached. Please try again.' });
    }
  };
  return {
    open: false,
    ...EMPTY,
    setOpen: (open) => set({ open }),
    ask: async (text) => {
      const { waiting, messages } = get();
      if (waiting || !text.trim()) return;
      // A question that got no answer is replaced, not stacked.
      const answered = messages[messages.length - 1]?.role === 'user' ? messages.slice(0, -1) : messages;
      await send([...answered, { role: 'user', text: text.trim() }]);
    },
    retry: async () => {
      if (!get().waiting) await send(get().messages);
    },
    clear: () => {
      current++;
      set(EMPTY);
    },
  };
});

useAuthStore.subscribe((now, before) => {
  if (now.user?.id === before.user?.id) return;
  useAssistantStore.getState().clear();
  useAssistantStore.getState().setOpen(false);
});
