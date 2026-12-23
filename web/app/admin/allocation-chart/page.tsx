'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { AllocationChartPage } from '@/admin/sections/AllocationChartPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <AllocationChartPage />
    </ProtectedRoute>
  );
}
