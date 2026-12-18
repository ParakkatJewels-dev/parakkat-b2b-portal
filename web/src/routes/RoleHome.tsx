'use client';

import dynamic from 'next/dynamic';
import { Navigate } from '../lib/router';
import { AppSkeleton } from '../components/layout/AppSkeleton';
import { useAuth } from '../hooks/useAuth';

// Each role downloads only its own dashboard.
const AdminDashboard = dynamic(() => import('../admin/AdminDashboard').then((m) => m.AdminDashboard), { ssr: false, loading: AppSkeleton });
const AgencyDashboard = dynamic(() => import('../agency/AgencyDashboard').then((m) => m.AgencyDashboard), { ssr: false, loading: AppSkeleton });
const AgentDashboard = dynamic(() => import('../agent/AgentDashboard').then((m) => m.AgentDashboard), { ssr: false, loading: AppSkeleton });

/** `/` — each role's own dashboard. */
export function RoleHome() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;

  switch (user.role) {
    case 'ADMIN':
    case 'VERIFIER':
      return <AdminDashboard />;
    case 'AGENCY':
      return <AgencyDashboard />;
    case 'AGENT':
      return <AgentDashboard />;
  }
}
