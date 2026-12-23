'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { PropertiesPage } from '@/agent/PropertiesPage';

export default function Page() {
  return (
    <ProtectedRoute allowedRoles={['AGENT', 'AGENCY']}>
      <PropertiesPage />
    </ProtectedRoute>
  );
}
