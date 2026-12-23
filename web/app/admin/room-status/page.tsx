'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { RoomStatusPage } from '@/admin/sections/RoomStatusPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <RoomStatusPage />
    </ProtectedRoute>
  );
}
