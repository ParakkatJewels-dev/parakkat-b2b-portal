import { PageLoading } from '@/components/layout/PageLoading';
import { EditPropertySkeleton } from '@/components/ui/PageSkeletons';

export default function Loading() {
  return <PageLoading><EditPropertySkeleton /></PageLoading>;
}
