'use client';

import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { RoleHome } from '@/routes/RoleHome';
import { LandingPage } from '@/landing/LandingPage';
import { useAuth } from '@/hooks/useAuth';

/** Signed in: your dashboard. Signed out: the public page about the portal, with a way to sign in. */
export default function Page() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || !user) return <LandingPage />;
  return (
    <ProtectedRoute>
      <RoleHome />
    </ProtectedRoute>
  );
}
