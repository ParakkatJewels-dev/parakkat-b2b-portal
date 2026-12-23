import { httpClient } from './httpClient';
import type { Paged } from './admin.api';

export type UserRole = 'ADMIN' | 'SALES_MANAGER' | 'SALES_EXECUTIVE' | 'VERIFIER' | 'AGENCY' | 'AGENT';

export interface PortalUser {
  id: string;
  name: string | null;
  email: string;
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
export async function updateUser(id: string, input: { name?: string; role?: 'ADMIN' | 'SALES_MANAGER' | 'SALES_EXECUTIVE' }): Promise<PortalUser> {
  return (await httpClient.patch(`/users/${id}`, input)).data;
}

/** Inactive users are signed out and cannot sign in. */
export async function setUserStatus(id: string, status: 'ACTIVE' | 'SUSPENDED'): Promise<PortalUser> {
  return (await httpClient.post(`/users/${id}/status`, { status })).data;
}

export async function deleteUser(id: string): Promise<void> {
  await httpClient.delete(`/users/${id}`);
}
