'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { IncentivesPage } from '@/admin/sections/IncentivesPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <IncentivesPage view="incentives" />
    </ProtectedRoute>
  );
}
