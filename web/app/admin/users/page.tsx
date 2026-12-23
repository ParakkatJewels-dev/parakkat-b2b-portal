'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { UsersPage } from '@/admin/sections/UsersPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <UsersPage />
    </ProtectedRoute>
  );
}
