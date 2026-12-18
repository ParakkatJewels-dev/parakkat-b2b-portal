import { useQuery } from '@tanstack/react-query';
import { SkeletonLines } from '../components/ui/Skeleton';
import { Link } from '../lib/router';
import { inr } from '../components/dashboard/StatCard';
import * as agentsApi from '../api/agents.api';

/**
 * Agency dashboard: credit per property. The agency's own limit covers all properties together;
 * per-property limits are the caps set on its agents (Agent Management → ⋮ → Credit limits).
 */
export function CreditByPropertyCard() {
  const { data, isLoading } = useQuery({ queryKey: ['agency-credit-by-property'], queryFn: agentsApi.getAgencyCreditByProperty });

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Credit by Property</h2>
        <Link to="/agency/agents" className="text-xs text-[var(--muted)] hover:text-[var(--ink)]">
          Set agent limits →
        </Link>
      </div>

      {isLoading && <SkeletonLines rows={4} />}

      {data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-[var(--muted)]">
                <th className="px-3 py-2.5 font-normal">Property</th>
                <th className="px-3 py-2.5 text-right font-normal">Owed now</th>
                <th className="px-3 py-2.5 font-normal">Agent credit limits</th>
              </tr>
            </thead>
            <tbody>
              {data.resorts.map((r) => (
                <tr key={r.resortId}>
                  <td className="px-3 py-3 align-top">
                    <div className="text-[var(--ink)]">{r.resortName}</div>
                    <div className="text-xs text-[var(--muted)]">{r.location}</div>
                  </td>
                  <td className="px-3 py-3 text-right align-top tabular-nums text-[var(--ink)]">{inr(r.owed)}</td>
                  <td className="px-3 py-3 align-top">
                    {r.agents.length === 0 ? (
                      <span className="text-xs text-[var(--muted)]">No agent limits · agency limit applies</span>
                    ) : (
                      <ul className="space-y-1.5">
                        {r.agents.map((a) => {
                          const pct = a.limit > 0 ? Math.min(100, Math.round((a.owed / a.limit) * 100)) : 0;
                          return (
                            <li key={a.agentId}>
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                                <span className="text-[var(--ink)]">{a.label}</span>
                                <span className="tabular-nums text-[var(--muted)]">
                                  {inr(a.owed)} used of <span className="text-[var(--ink)]">{inr(a.limit)}</span>
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--inner)]">
                                <div className="h-full rounded-full bg-[var(--ink)]" style={{ width: `${pct}%` }} />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.paymentMode !== 'CREDIT' && (
            <p className="mt-3 text-xs text-[var(--muted)]">This agency pays before booking, so no credit is available.</p>
          )}
        </div>
      )}
    </div>
  );
}
