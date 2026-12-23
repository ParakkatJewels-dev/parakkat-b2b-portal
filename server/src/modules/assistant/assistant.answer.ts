import { z } from 'zod/v4';
import { logger } from '../../lib/logger';
import { ApiError } from '../../utils/apiError';
import { calendarDay } from '../../utils/businessDate';

/** A day as the tools take it. */
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => calendarDay(d) !== null, 'Not a real date');

/** A tool's answer as JSON. A problem is told to the model in words, so that it can tell the user. */
export async function answer(work: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await work());
  } catch (err) {
    if (err instanceof ApiError) return JSON.stringify({ problem: err.message });
    logger.error('[assistant] a lookup failed', { err: (err as Error).message });
    return JSON.stringify({ problem: 'This information could not be read just now.' });
  }
}
