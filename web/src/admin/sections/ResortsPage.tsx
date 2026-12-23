import { useQuery } from '@tanstack/react-query';
import { PiPencilSimpleDuotone } from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { Button, PageHeader } from '../../components/ui/kit';
import { Icons } from '../../components/layout/icons';
import { useNavigate, usePrefetch } from '../../lib/router';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort } from '../../api/pricing.api';
import { PropertyCardsSkeleton } from '../../components/ui/PageSkeletons';
import { MapLink } from '../../shared/MapLink';
import { Photo } from '../../shared/Photo';
import { propertyPhotos } from '../property';

function PropertyCard({ resort, onOpen, onEdit }: { resort: CatalogResort; onOpen: () => void; onEdit: () => void }) {
  const { name, location, map, description, features = [], rooms } = resort;
  const [photo] = propertyPhotos(resort);
  const total = rooms.every((r) => r.totalRooms != null) ? rooms.reduce((sum, r) => sum + r.totalRooms!, 0) : null;
  const stats: [string, number][] = [['Categories', rooms.length], ...(total != null ? [['Rooms', total] as [string, number]] : [])];
  return (
    <section aria-label={name} className="flex w-full max-w-[600px] flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)]">
      <div className="flex h-56 shrink-0 items-center justify-center bg-[var(--line)] text-[var(--muted)] sm:h-[270px]">
        {photo ? <Photo src={photo} alt={name} sizes="(min-width: 640px) 600px, 95vw" className="h-full w-full object-cover" /> : <Icons.resorts className="h-14 w-14" />}
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h2 className="text-[28px] font-bold leading-tight">{name}</h2>
        <div className="mt-1"><MapLink map={map} location={location || `Property code ${resort.id}`} /></div>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
          {stats.map(([label, value]) => (
            <div key={label} className="flex flex-row-reverse items-baseline gap-2">
              <dt className="text-lg text-[var(--muted)]">{label}</dt>
              <dd className="text-[34px] font-bold leading-none tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {description ? (
          <p className="mt-4 whitespace-pre-line text-base leading-relaxed">{description}</p>
        ) : (
          <p className="mt-4 text-base text-[var(--muted)]">No description yet. Add one with Edit property.</p>
        )}
        {features.length > 0 && (
          <ul aria-label="Features" className="mt-4 flex flex-wrap gap-2">
            {features.map((f) => (
              <li key={f} className="flex min-h-11 items-center rounded-full bg-[var(--inner)] px-4 text-sm">{f}</li>
            ))}
          </ul>
        )}
        <div className="mt-auto grid gap-3 pt-6 sm:grid-cols-2">
          <Button variant="primary" className="min-h-11 justify-center !text-base !font-bold" aria-label={`${rooms.length === 0 ? 'View' : 'View categories at'} ${name}`} onClick={onOpen}>
            {rooms.length === 0 ? 'View property' : 'View categories'}
          </Button>
          <Button className="min-h-11 justify-center !text-base !font-bold" aria-label={`Edit property, ${name}`} onClick={onEdit}>
            <PiPencilSimpleDuotone aria-hidden className="h-5 w-5" />
            Edit property
          </Button>
        </div>
      </div>
    </section>
  );
}

export function ResortsPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const resorts = data?.resorts ?? [];
  const pathOf = (id: string) => `/admin/resorts/${encodeURIComponent(id)}`;
  usePrefetch(resorts.flatMap((r) => [pathOf(r.id), `${pathOf(r.id)}/edit`]));

  return (
    <AppShell>
      <PageHeader
        title="Property Management"
        subtitle="Your properties, their details, categories and rooms."
        actions={
          <Button variant="primary" onClick={() => navigate('/admin/quick-booking')}>
            <Icons.bookings className="h-4 w-4" />
            Quick booking
          </Button>
        }
      />
      {isError && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          The properties could not be loaded. Please try again shortly.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {isLoading && <PropertyCardsSkeleton />}
        {resorts.map((r) => (
          <PropertyCard key={r.id} resort={r} onOpen={() => navigate(pathOf(r.id))} onEdit={() => navigate(`${pathOf(r.id)}/edit`)} />
        ))}
        {!isLoading && !isError && resorts.length === 0 && (
          <p className="col-span-full rounded-[24px] bg-[var(--surface)] p-12 text-center text-sm text-[var(--muted)]">No properties to show yet.</p>
        )}
      </div>
    </AppShell>
  );
}
