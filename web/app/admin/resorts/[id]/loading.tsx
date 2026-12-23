import { PageLoading } from '@/components/layout/PageLoading';
import { PropertySkeleton } from '@/components/ui/PageSkeletons';

export default function Loading() {
  return <PageLoading><PropertySkeleton /></PageLoading>;
}
