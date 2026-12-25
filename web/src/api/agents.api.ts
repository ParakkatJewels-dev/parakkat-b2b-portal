import { httpClient } from './httpClient';

export interface Agent {
  id: string;
  name: string | null;
  email: string;
  phone?: string | null;
  whatsappNumber?: string | null;
  designation?: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  canBook: boolean;
  canCancel: boolean;
  canModify: boolean;
  canViewReports: boolean;
  agencyId: string | null;
  bookings: number;
  createdAt: string;
  agencyName?: string; // present only on the admin (all-agents) list
}

export interface Permissions {
  canBook: boolean;
  canCancel: boolean;
  canModify: boolean;
  canViewReports: boolean;
}

export async function listAgents(): Promise<Agent[]> {
  return (await httpClient.get('/agents')).data.items;
}

export async function listAllAgents(): Promise<Agent[]> {
  return (await httpClient.get('/agents/all')).data.items;
}

export interface AgentBookingSummary {
  id: string;
  resortName: string;
  checkIn: string;
  checkOut: string;
  agencyPrice: number;
  state: string;
  createdAt: string;
}

export interface AgentActivityEntry {
  event: string;
  actorRole: string;
  createdAt: string;
}

export interface AgentDetail extends Agent {
  agencyName: string;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  createdBy: { name: string | null; email: string } | null;
  stats: { totalBookings: number; confirmedBookings: number; cancelledBookings: number; totalRevenue: number };
  recentBookings: AgentBookingSummary[];
  recentActivity: AgentActivityEntry[];
}

export async function getAgentDetail(id: string): Promise<AgentDetail> {
  return (await httpClient.get(`/agents/${id}`)).data;
}

export interface CreateAgentInput {
  name: string;
  email: string;
  password?: string;
  agencyId?: string;
  permissions?: Partial<Permissions>;
  phone?: string;
  whatsappNumber?: string;
  designation?: string;
  profile?: Record<string, string>;
}

export async function createAgent(input: CreateAgentInput): Promise<{ agent: Agent; tempPassword?: string; emailSent?: boolean }> {
  return (await httpClient.post('/agents', input)).data;
}

export async function updateAgent(id: string, input: { name?: string; permissions?: Partial<Permissions> }): Promise<Agent> {
  return (await httpClient.patch(`/agents/${id}`, input)).data;
}

export async function setAgentStatus(id: string, status: 'ACTIVE' | 'SUSPENDED'): Promise<Agent> {
  return (await httpClient.post(`/agents/${id}/status`, { status })).data;
}

/** A new password (the one given, or a generated one), emailed to the agent. */
export async function resetAgentPassword(id: string, password?: string): Promise<{ tempPassword: string; emailSent?: boolean }> {
  return (await httpClient.post(`/agents/${id}/reset-password`, password ? { password } : {})).data;
}

export async function forceLogoutAgent(id: string): Promise<{ ok: boolean }> {
  return (await httpClient.post(`/agents/${id}/force-logout`)).data;
}

export async function deleteAgent(id: string): Promise<{ deleted: boolean }> {
  return (await httpClient.delete(`/agents/${id}`)).data;
}

/** An agent's per-property credit caps, bounded by the agency's tier credit limit. */
export interface AgentCreditOverview {
  agentId: string;
  agencyId: string;
  paymentMode: 'CREDIT' | 'PREPAY' | null;
  tierLimit: number;
  resorts: {
    resortId: string;
    resortName: string;
    location: string;
    /** null = no cap for this property; only the agency's limit applies. */
    creditLimit: number | null;
    /** What the agent currently owes on credit at this property. */
    used: number;
  }[];
}

export async function getAgentCreditLimits(id: string): Promise<AgentCreditOverview> {
  return (await httpClient.get(`/agents/${id}/credit-limits`)).data;
}

export async function setAgentCreditLimits(
  id: string,
  limits: { resortId: string; creditLimit: number | null }[],
): Promise<AgentCreditOverview> {
  return (await httpClient.put(`/agents/${id}/credit-limits`, { limits })).data;
}

/** Agency dashboard: per property, what the agency owes and each agent's cap and usage there. */
export interface AgencyCreditByProperty {
  paymentMode: 'CREDIT' | 'PREPAY' | null;
  tierLimit: number;
  resorts: {
    resortId: string;
    resortName: string;
    location: string;
    owed: number;
    agents: { agentId: string; label: string; limit: number; owed: number }[];
  }[];
}

export async function getAgencyCreditByProperty(): Promise<AgencyCreditByProperty> {
  return (await httpClient.get('/agents/credit-by-property')).data;
}
