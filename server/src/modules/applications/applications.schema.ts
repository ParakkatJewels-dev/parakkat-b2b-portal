import { z } from 'zod';
import { pageQueryShape, searchQuery } from '../../utils/paging';

export const listApplicationsQuerySchema = z.object({
  lifecycleState: z
    .enum([
      'DRAFT',
      'VERIFICATION',
      'REVIEW',
      'APPROVED',
      'COMMERCIAL_CONFIGURATION',
      'ACTIVE',
      'REJECTED',
      'SUSPENDED',
    ])
    .optional(),
  ...pageQueryShape,
  search: searchQuery,
});

export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;

export const applicationIdParamSchema = z.object({ id: z.string().uuid() });
