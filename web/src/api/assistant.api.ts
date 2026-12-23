import { httpClient } from './httpClient';

export interface AssistantMessage {
  role: 'user' | 'assistant';
  text: string;
}

/** The server takes this many messages; older ones are left out. */
const MAX_MESSAGES = 20;

/** Whether an AI service answers. Otherwise the portal's own built-in assistant does. */
export async function usesAi(): Promise<boolean> {
  return (await httpClient.get('/assistant')).data.ai;
}

/** Answers the last message. Read-only: the assistant can't change anything in the portal. */
export async function askAssistant(conversation: AssistantMessage[]): Promise<string> {
  const recent = conversation.slice(-MAX_MESSAGES);
  // The server wants a question first.
  const messages = recent.slice(recent.findIndex((m) => m.role === 'user')).map(({ role, text }) => ({ role, text: text.slice(0, 8000) }));
  return (await httpClient.post('/assistant/chat', { messages })).data.reply;
}
