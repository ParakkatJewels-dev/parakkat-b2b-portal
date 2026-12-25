import { z } from 'zod';
import { pageQueryShape, searchQuery } from '../../utils/paging';

export const listApplicationsQuerySchema = z.object({
  /** One state, or several joined by commas (e.g. "VERIFICATION,REVIEW"). */
  lifecycleState: z.preprocess(
    (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.enum(['DRAFT','VERIFICATION','REVIEW','APPROVED','COMMERCIAL_CONFIGURATION','ACTIVE','REJECTED','SUSPENDED'] as const)).min(1).optional(),
  ),
  ...pageQueryShape,
  search: searchQuery,
  /** true: independent agents only; false: agencies only. */
  independent: z.enum(['true', 'false']).optional(),
});

export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;

export const applicationIdParamSchema = z.object({ id: z.string().uuid() });
