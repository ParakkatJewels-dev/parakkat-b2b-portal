import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SkeletonLines } from '../components/ui/Skeleton';
import { Button, Modal, inr } from '../components/ui/kit';
import * as agentsApi from '../api/agents.api';
import { AlertMessage } from '../components/ui/AlertMessage';

/**
 * Per-property credit limits for one agent. Used by admin (any agent) and by an agency (its own
 * agents). Each limit must stay within the agency's tier credit limit; a blank limit means the agent
 * has no cap at that property and only the agency's limit applies.
 */
export function AgentCreditLimitsModal({ agentId, agentLabel, onClose }: { agentId: string; agentLabel: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['agent-credit-limits', agentId],
    queryFn: () => agentsApi.getAgentCreditLimits(agentId),
  });

  // Typed values per resort, as text so a field can be left blank.
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!data) return;
    setDraft(Object.fromEntries(data.resorts.map((r) => [r.resortId, r.creditLimit === null ? '' : String(r.creditLimit)])));
  }, [data]);

  const tierLimit = data?.tierLimit ?? 0;
  const isCredit = data?.paymentMode === 'CREDIT';

  const problems = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [resortId, raw] of Object.entries(draft)) {
      const text = raw.replace(/,/g, '').trim();
      if (text === '') continue;
      const value = Number(text);
      if (!Number.isFinite(value) || value < 0) out[resortId] = 'Enter an amount in rupees';
      else if (value > tierLimit) out[resortId] = `Above the agency limit of ${inr(tierLimit)}`;
    }
    return out;
  }, [draft, tierLimit]);

  const changes = useMemo(() => {
    if (!data) return [];
    return data.resorts
      .map((r) => {
        const text = (draft[r.resortId] ?? '').replace(/,/g, '').trim();
        const next = text === '' ? null : Number(text);
        return { resortId: r.resortId, creditLimit: next, changed: next !== r.creditLimit };
      })
      .filter((c) => c.changed)
      .map(({ resortId, creditLimit }) => ({ resortId, creditLimit }));
  }, [data, draft]);

  const save = useMutation({
    mutationFn: () => agentsApi.setAgentCreditLimits(agentId, changes),
    onSuccess: (next) => {
      qc.setQueryData(['agent-credit-limits', agentId], next);
      onClose();
    },
  });

  const saveError = (save.error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;
  const canSave = isCredit && changes.length > 0 && Object.keys(problems).length === 0 && !save.isPending;

  return (
    <Modal
      wide
      title={`Credit limits · ${agentLabel}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!canSave} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : 'Save limits'}
          </Button>
        </>
      }
    >
      {isLoading && <SkeletonLines rows={4} />}
      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Could not load credit limits.</p>}

      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--field-border)] bg-[var(--inner)] px-4 py-3 text-sm">
            <span className="text-[var(--muted)]">Agency tier credit limit</span>
            <span className="tabular-nums text-[var(--ink)]">{isCredit ? inr(tierLimit) : 'Prepay (no credit)'}</span>
          </div>

          {!isCredit ? (
            <p className="text-sm text-[var(--muted)]">
              This agency pays before booking, so its agents cannot be given credit. Move the agency to a credit tier first.
            </p>
          ) : (
            <>
              <p className="text-xs text-[var(--muted)]">
                Set how much this agent can owe on credit at each property. Leave a property blank to let the agent use the full agency
                limit there. A booking that would go over the limit has to be paid first.
              </p>
              <div className="overflow-hidden rounded-xl border border-[var(--field-border)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wider text-[var(--muted)]">
                      <th className="px-3 py-2.5 font-normal">Property</th>
                      <th className="px-3 py-2.5 text-right font-normal">Owed now</th>
                      <th className="w-48 px-3 py-2.5 font-normal">Credit limit (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.resorts.map((r) => (
                      <tr key={r.resortId}>
                        <td className="px-3 py-2.5">
                          <div className="text-[var(--ink)]">{r.resortName}</div>
                          <div className="text-xs text-[var(--muted)]">{r.location}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[var(--ink)]">{inr(r.used)}</td>
                        <td className="px-3 py-2.5">
                          <input
                            inputMode="decimal"
                            value={draft[r.resortId] ?? ''}
                            onChange={(e) => setDraft((d) => ({ ...d, [r.resortId]: e.target.value }))}
                            placeholder="No limit"
                            aria-label={`Credit limit for ${r.resortName}`}
                            className="h-9 w-full rounded-lg bg-[var(--surface)] px-2.5 text-sm tabular-nums text-[var(--ink)]"
                          />
                          {problems[r.resortId] && <div className="mt-1 text-xs text-red-600">{problems[r.resortId]}</div>}
                        </td>
                      </tr>
                    ))}
                    {data.resorts.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-[var(--muted)]">No properties found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <AlertMessage message={saveError} onClose={() => save.reset()} />
        </div>
      )}
    </Modal>
  );
}
