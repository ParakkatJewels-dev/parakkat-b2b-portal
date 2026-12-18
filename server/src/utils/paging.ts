import { z } from 'zod';

/** Query fields shared by every list that is served a page at a time. */
export const pageQueryShape = {
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
};

/** An optional search box value: trimmed, and treated as absent when blank. */
export const searchQuery = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((text) => text || undefined);

export interface PageParams {
  page: number;
  pageSize: number;
}

export const pageSlice = ({ page, pageSize }: PageParams) => ({ skip: (page - 1) * pageSize, take: pageSize });

/** Case-insensitive "contains", for Prisma string filters. */
export const containsText = (text: string) => ({ contains: text, mode: 'insensitive' as const });
