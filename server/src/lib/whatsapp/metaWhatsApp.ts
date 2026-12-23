import crypto from 'node:crypto';
import { env } from '../../config/env';
import { logger } from '../logger';
import type { WhatsAppProvider } from './whatsapp.types';

/** A message Meta refused. `code` is Meta's error code; absent when Meta did not answer. */
export class WhatsAppError extends Error {
  constructor(
    message: string,
    public readonly code?: number,
  ) {
    super(message);
    this.name = 'WhatsAppError';
  }
}

/** Hands one message to the Cloud API and returns its id. Accepted is not delivered. Throws a WhatsAppError. */
export async function postMessage(to: string, message: Record<string, unknown>): Promise<string> {
  if (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN) {
    throw new WhatsAppError('WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN missing');
  }
  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new WhatsAppError(`Graph API did not answer: ${(err as Error).message}`);
  }
  const body = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } };
  const id = body.messages?.[0]?.id;
  if (!res.ok || !id) throw new WhatsAppError(`Graph API returned ${res.status}: ${body.error?.message ?? 'no message id'}`, body.error?.code);
  return id;
}

/** Whether a webhook really comes from Meta: X-Hub-Signature-256 is an HMAC of the raw body with the app secret. */
export function verifyMetaSignature(rawBody: Buffer | undefined, header: string | undefined, secret = env.WHATSAPP_APP_SECRET): boolean {
  if (!rawBody || !header || !secret) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/**
 * Plain-text notifications. Outside the 24 hours after a person's last message Meta accepts only approved
 * templates, so these are refused for cold outreach. Failures THROW (callers catch per-channel).
 */
export class MetaWhatsApp implements WhatsAppProvider {
  async send(to: string, message: string): Promise<void> {
    await postMessage(to, { type: 'text', text: { body: message } });
    logger.info('[MetaWhatsApp] message accepted', { to });
  }
}
