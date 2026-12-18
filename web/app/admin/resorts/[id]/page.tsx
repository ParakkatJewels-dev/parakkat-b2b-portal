'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { PropertyRoomsPage } from '@/admin/sections/PropertyRoomsPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <PropertyRoomsPage />
    </ProtectedRoute>
  );
}
