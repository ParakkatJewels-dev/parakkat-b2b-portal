'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { QuickBookingPage } from '@/admin/sections/QuickBookingPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <QuickBookingPage />
    </ProtectedRoute>
  );
}
