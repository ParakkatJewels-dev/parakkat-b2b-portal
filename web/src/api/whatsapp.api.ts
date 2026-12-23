import type { ShareTarget } from '../shared/sharedRoom';
import { httpClient } from './httpClient';

/** One message of a share: "details" for the text, or the path of a photo or video. */
export interface ShareItem {
  id: string;
  state: 'waiting' | 'sent' | 'delivered' | 'read' | 'failed';
  error?: string;
}

/** Whether the resort's WhatsApp Business number is connected. */
export async function getWhatsAppStatus(): Promise<{ ready: boolean; missing: string[]; reportsDelivery: boolean }> {
  return (await httpClient.get('/whatsapp/status')).data;
}

/** Sends the files one by one. Answers when WhatsApp has taken or refused each of them. */
export async function shareOnWhatsApp(body: ShareTarget & { shareId: string; to: string; mediaIds: string[]; clientAgreed: true }): Promise<ShareItem[]> {
  return (await httpClient.post('/whatsapp/shares', body)).data.items;
}

export async function getWhatsAppShare(shareId: string): Promise<ShareItem[]> {
  return (await httpClient.get(`/whatsapp/shares/${shareId}`)).data.items;
}
