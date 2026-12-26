'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { WishlistsPage } from '@/agent/WishlistsPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['AGENT', 'AGENCY']}>
      <WishlistsPage />
    </ProtectedRoute>
  );
}
