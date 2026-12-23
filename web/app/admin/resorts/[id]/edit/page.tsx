'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { EditPropertyPage } from '@/admin/sections/EditPropertyPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <EditPropertyPage />
    </ProtectedRoute>
  );
}
