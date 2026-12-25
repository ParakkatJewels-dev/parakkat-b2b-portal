'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { ActivityLogPage } from '@/admin/sections/ActivityLogPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <ActivityLogPage />
    </ProtectedRoute>
  );
}
