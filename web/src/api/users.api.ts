import { httpClient } from './httpClient';
import type { Paged } from './admin.api';

export type UserRole = 'ADMIN' | 'SALES_MANAGER' | 'SALES_EXECUTIVE' | 'VERIFIER' | 'AGENCY' | 'AGENT';

export interface PortalUser {
  id: string;
  name: string | null;
  email: string;
  phone?: string | null;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
  mfaEnabled: boolean;
  createdAt: string;
  agencyId: string | null;
  agencyName: string | null;
}

export interface UserList extends Paged<PortalUser> {
  /** How many logins each role has, whatever the search and filters. */
  byRole: Partial<Record<UserRole, number>>;
}

export interface UserListQuery {
  page: number;
  search?: string;
  role?: UserRole;
  status?: 'ACTIVE' | 'SUSPENDED';
}

export async function listUsers(query: UserListQuery): Promise<UserList> {
  return (await httpClient.get('/users', { params: query })).data;
}

export interface NewUser {
  name: string;
  email: string;
  /** The company phone number. */
  phone: string;
  role: UserRole;
  agencyId?: string;
  /** Left out, the portal makes one and returns it once. */
  password: string;
}

/** The answer carries the user's first password, to be shown once. */
export async function createUser(input: NewUser): Promise<{ user: PortalUser; tempPassword?: string }> {
  return (await httpClient.post('/users', input)).data;
}

/** Name, and for admins and sales staff the role. */
export async function updateUser(id: string, input: { name?: string; phone?: string; role?: 'ADMIN' | 'SALES_MANAGER' | 'SALES_EXECUTIVE' }): Promise<PortalUser> {
  return (await httpClient.patch(`/users/${id}`, input)).data;
}

/** Inactive users are signed out and cannot sign in. */
export async function setUserStatus(id: string, status: 'ACTIVE' | 'SUSPENDED'): Promise<PortalUser> {
  return (await httpClient.post(`/users/${id}/status`, { status })).data;
}

export async function deleteUser(id: string): Promise<void> {
  await httpClient.delete(`/users/${id}`);
}

export type ActivityCategory = 'SIGN_IN' | 'USERS' | 'AGENCIES' | 'REGISTRATIONS' | 'BOOKINGS' | 'FINANCE' | 'PROPERTIES' | 'SETTINGS' | 'SYSTEM';
export type ActivityRole = UserRole | 'APPLICANT' | 'SYSTEM';
/** A role filter: every role, plus SALES for both sales roles together. */
export type ActivityRoleFilter = ActivityRole | 'SALES';

/** One line of the Activity Log, already in plain words. */
export interface ActivityEntry {
  id: string;
  at: string;
  event: string;
  label: string;
  /** What exactly was done: which check, which tier, which file, the reason. */
  detail: string | null;
  category: ActivityCategory;
  tone: 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'violet' | 'sky';
  actor: { id: string; name: string | null; email: string } | null;
  role: ActivityRole;
  /** What it was done to; null when it is about the person themselves, like signing in. */
  target: { type: string; name: string | null; ref: string } | null;
}

export interface ActivityList extends Paged<ActivityEntry> {
  summary: { today: number; signInsToday: number; failedToday: number; salesToday: number };
}

export interface ActivityQuery {
  page: number;
  search?: string;
  userId?: string;
  role?: ActivityRoleFilter;
  category?: ActivityCategory;
  from?: string;
  to?: string;
}

export async function listActivity(query: ActivityQuery): Promise<ActivityList> {
  return (await httpClient.get('/users/activity', { params: query })).data;
}
