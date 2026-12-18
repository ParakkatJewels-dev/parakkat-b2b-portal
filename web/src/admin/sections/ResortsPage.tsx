import { useQuery } from '@tanstack/react-query';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, PageHeader } from '../../components/ui/kit';
import { Icons } from '../../components/layout/icons';
import { useNavigate } from '../../lib/router';
import * as pricingApi from '../../api/pricing.api';

export function ResortsPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const resorts = data?.resorts ?? [];

  return (
    <AppShell>
      <PageHeader
        title="Resort Management"
        subtitle="Resorts and room inventory — sourced from CRS (read-only)."
      />
      {isError && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Resorts could not be loaded from the property system. Please try again shortly.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {isLoading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />)}
        {resorts.map((r) => (
          <div key={r.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {r.images.length > 0 ? (
              <img loading="lazy" src={r.images[0].url} alt={r.name} className="h-36 w-full object-cover" />
            ) : (
              <div className="flex h-36 items-center justify-center bg-gradient-to-br from-sky-100 to-blue-100 text-blue-500">
                <Icons.resorts className="h-10 w-10" />
              </div>
            )}
            <div className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">{r.name}</div>
                  <div className="text-xs text-slate-400">{r.location || `Property code ${r.id}`}</div>
                </div>
                <Badge tone="sky">CRS</Badge>
              </div>
              <div className="mt-3 text-xs text-slate-500">{r.roomCount} room type{r.roomCount === 1 ? '' : 's'}</div>
              <Button
                className="mt-3 w-full justify-center"
                aria-label={`${r.rooms.length === 0 ? 'View' : 'View room types at'} ${r.name}`}
                onClick={() => navigate(`/admin/resorts/${encodeURIComponent(r.id)}`)}
              >
                {r.rooms.length === 0 ? 'View property' : 'View room types'}
              </Button>
            </div>
          </div>
        ))}
        {!isLoading && !isError && resorts.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No resorts returned from CRS.
          </div>
        )}
      </div>

      <p className="mt-3 text-xs text-slate-400">
        Resorts, room types and inventory are managed in CRS and shown here read-only. Portal-side rates (net + markup) are in{' '}
        <a href="/admin/pricing" className="text-blue-600 hover:underline">Pricing</a>.
      </p>
    </AppShell>
  );
}
