import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { IconType } from 'react-icons';
import {
  PiBabyCarriageDuotone,
  PiBabyDuotone,
  PiBedDuotone,
  PiBuildingsDuotone,
  PiCheckCircleDuotone,
  PiDoorDuotone,
  PiEyeDuotone,
  PiImagesDuotone,
  PiSparkleDuotone,
  PiTagDuotone,
  PiUserDuotone,
  PiUsersDuotone,
  PiUsersThreeDuotone,
} from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, PageHeader } from '../../components/ui/kit';
import { useParams, useSearchParams } from '../../lib/router';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort, CatalogRoom } from '../../api/pricing.api';
import { PhotoCarousel } from '../../shared/PhotoCarousel';
import { PhotoViewer } from '../../shared/PhotoViewer';
import { PhotosModal } from './PhotosModal';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Double rates of a room, or its base rate when the source gives no full listing. */
const doubleRates = (room: CatalogRoom) =>
  (room.details?.rates.map((r) => r.double) ?? [room.baseRatePerNight]).filter((n) => n > 0);

/** Lowest to highest, e.g. "₹500 – ₹10,000". */
function rateRange(rates: number[]): string {
  if (rates.length === 0) return '—';
  const low = Math.min(...rates);
  const high = Math.max(...rates);
  return low === high ? money(low) : `${money(low)} – ${money(high)}`;
}

/** The property itself: its photos and the totals across its rooms. */
function PropertyCard({ resort, onPhotos }: { resort: CatalogResort; onPhotos: () => void }) {
  const { rooms } = resort;
  const complete = rooms.length > 0 && rooms.every((r) => r.details);
  const facts: [IconType, string, string][] = [
    [PiBedDuotone, 'Room types', String(rooms.length)],
    ...(complete ? [[PiDoorDuotone, 'Total rooms', String(rooms.reduce((sum, r) => sum + r.details!.totalRooms, 0))] as [IconType, string, string]] : []),
    [PiTagDuotone, 'Double, net', rateRange(rooms.flatMap(doubleRates))],
    [PiCheckCircleDuotone, 'Guest limit set', `${rooms.filter((r) => r.maxOccupancy > 0).length} of ${rooms.length}`],
  ];
  return (
    <section aria-label="Property" className="overflow-hidden rounded-[24px] bg-[var(--surface)]">
      <div className="relative flex h-44 items-center justify-center bg-[var(--line)] text-[var(--muted)]">
        {resort.images.length > 0 ? (
          <PhotoCarousel images={resort.images.map((i) => i.url)} alt={resort.name} />
        ) : (
          <PiBuildingsDuotone aria-hidden className="h-14 w-14" />
        )}
      </div>
      <div className="p-5">
        <dl className="space-y-3">
          {facts.map(([Icon, label, value]) => (
            <div key={label} className="flex items-center gap-3">
              <dt className="flex flex-1 items-center gap-3 text-sm text-[var(--muted)]">
                <Icon aria-hidden className="h-5 w-5 shrink-0" />
                {label}
              </dt>
              <dd className="text-sm font-semibold tabular-nums text-[var(--ink)]">{value}</dd>
            </div>
          ))}
        </dl>
        <Button className="mt-5 w-full justify-center" onClick={onPhotos}>
          <PiImagesDuotone aria-hidden className="h-[18px] w-[18px]" />
          {resort.images.length > 0 ? 'Edit property photos' : 'Add property photos'}
        </Button>
      </div>
    </section>
  );
}

/** Picks which room is shown beside it. */
function RoomList({ rooms, selectedId, onSelect }: { rooms: CatalogRoom[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <nav aria-label="Room types" className="rounded-[24px] bg-[var(--surface)] p-2.5">
      <ul className="space-y-1">
        {rooms.map((room) => {
          const on = room.roomTypeId === selectedId;
          const rates = doubleRates(room);
          const note = on ? 'text-[#151515]/75' : 'text-[var(--muted)]';
          return (
            <li key={room.roomTypeId}>
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                onClick={() => onSelect(room.roomTypeId)}
                className={`flex w-full items-center gap-3 rounded-[16px] p-2.5 text-left transition-colors ${
                  on ? 'bg-[var(--accent-fill)] text-[#151515]' : 'text-[var(--ink)] hover:bg-[var(--inner)]'
                }`}
              >
                {room.images.length > 0 ? (
                  <img loading="lazy" src={room.images[0].url} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-[#151515]/10' : 'bg-[var(--inner)] text-[var(--muted)]'}`}>
                    <PiBedDuotone aria-hidden className="h-6 w-6" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{room.roomTypeName}</span>
                  <span className={`mt-0.5 block text-xs ${note}`}>
                    {room.maxOccupancy < 1 ? 'Guest limit not set' : `Up to ${room.maxOccupancy} guest${room.maxOccupancy === 1 ? '' : 's'}`}
                  </span>
                </span>
                {rates.length > 0 && (
                  <span className="shrink-0 text-right">
                    <span className={`block text-xs ${note}`}>From</span>
                    <span className="block text-sm font-semibold tabular-nums">{money(Math.min(...rates))}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type Rate = NonNullable<CatalogRoom['details']>['rates'][number];

const CHARGES: [IconType, string, Exclude<keyof Rate, 'serialNo'>][] = [
  [PiUserDuotone, 'Single', 'single'],
  [PiUsersDuotone, 'Double', 'double'],
  [PiBedDuotone, 'Extra bed', 'extraBed'],
  [PiBabyDuotone, 'Child', 'child'],
  [PiBedDuotone, 'Child + extra bed', 'extraBedChild'],
  [PiBabyCarriageDuotone, 'Infant', 'infant'],
];

/** Every charge on its own line, with the room's rates side by side so they can be compared. */
function RateTable({ rates }: { rates: Rate[] }) {
  return (
    <div className="custom-scrollbar overflow-x-auto">
      <table className="rate-table w-full text-sm" style={{ minWidth: 100 + rates.length * 74 }}>
        <thead>
          <tr>
            <th scope="col" className="py-3 text-left text-sm font-semibold sm:pl-4 text-[var(--ink)]">Per night</th>
            {rates.map((rate, i) => (
              <th key={i} scope="col" className="py-3 pl-2 text-right text-sm font-semibold text-[var(--ink)] sm:px-4">
                Rate {i + 1}
                <span className="block text-xs font-normal text-[var(--muted)]">
                  <span className="hidden sm:inline">Serial </span>no. {rate.serialNo}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CHARGES.map(([Icon, label, key]) => {
            const main = key === 'single' || key === 'double';
            return (
              <tr key={key}>
                <th scope="row" className="py-3 text-left font-normal text-[var(--ink)] sm:pl-4">
                  <span className="flex items-center gap-3">
                    <Icon aria-hidden className="hidden h-5 w-5 shrink-0 text-[var(--muted)] sm:block" />
                    {label}
                  </span>
                </th>
                {rates.map((rate, i) => (
                  <td
                    key={i}
                    className={`whitespace-nowrap py-3 pl-2 text-right tabular-nums sm:px-4 ${main ? 'text-[15px] font-bold sm:text-lg' : 'text-sm sm:text-[15px]'} ${
                      rate[key] > 0 ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {money(rate[key])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Limit({ icon: Icon, label, value }: { icon: IconType; label: string; value: number }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[var(--inner)] p-3.5">
      <Icon aria-hidden className="h-7 w-7 shrink-0 text-[var(--ink)]" />
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-xs text-[var(--muted)]">{label}</dt>
        <dd className="text-lg font-bold leading-tight tabular-nums text-[var(--ink)]">{value}</dd>
      </div>
    </div>
  );
}

/** The room's cover, small. Opens all its photos at full size. */
function RoomPhoto({ room }: { room: CatalogRoom }) {
  const [viewing, setViewing] = useState(false);
  const count = room.images.length;
  return (
    <>
      <button
        type="button"
        onClick={() => setViewing(true)}
        aria-label={`View ${count === 1 ? 'photo' : `${count} photos`} of ${room.roomTypeName}`}
        className="group relative h-40 w-full shrink-0 overflow-hidden rounded-[18px] sm:h-32 sm:w-48"
      >
        <img loading="lazy" src={room.images[0].url} alt="" className="h-full w-full object-cover" />
        {/* Shown on hover and keyboard focus; always on touch screens, which have no hover. */}
        <span className="absolute inset-0 flex items-center justify-center bg-[#151515]/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#fff] text-[#151515]">
            <PiEyeDuotone aria-hidden className="h-6 w-6" />
          </span>
        </span>
        {count > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs tabular-nums text-[#fff]">{count} photos</span>
        )}
      </button>
      {viewing && (
        <PhotoViewer name={room.roomTypeName} images={room.images.map((i) => i.url)} onClose={() => setViewing(false)} />
      )}
    </>
  );
}

function RoomDetail({ room, onPhotos }: { room: CatalogRoom; onPhotos: () => void }) {
  const d = room.details;
  return (
    <article className="rounded-[24px] bg-[var(--surface)] p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
        {room.images.length > 0 && <RoomPhoto key={room.roomTypeId} room={room} />}
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[26px] leading-tight text-[var(--ink)]">{room.roomTypeName}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Room code {room.roomTypeId}</p>
            {room.maxOccupancy < 1 && <div className="mt-3"><Badge tone="amber">Guest limit not set</Badge></div>}
            {d && (
              <p className="mt-4 flex items-center gap-3 text-sm text-[var(--muted)]">
                <PiSparkleDuotone aria-hidden className="h-5 w-5 shrink-0" />
                {d.facility || 'No facilities listed'}
              </p>
            )}
          </div>
          <Button onClick={onPhotos} aria-label={`${room.images.length > 0 ? 'Edit' : 'Add'} photos of ${room.roomTypeName}`}>
            <PiImagesDuotone aria-hidden className="h-[18px] w-[18px]" />
            {room.images.length > 0 ? 'Edit photos' : 'Add photos'}
          </Button>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 min-[1400px]:grid-cols-5">
        {d && <Limit icon={PiDoorDuotone} label="Total rooms" value={d.totalRooms} />}
        <Limit icon={PiUsersThreeDuotone} label="Max guests" value={d?.maxGuests ?? room.maxOccupancy} />
        {d && (
          <>
            <Limit icon={PiBabyDuotone} label="Max children" value={d.maxChildren} />
            <Limit icon={PiBedDuotone} label="Max extra beds" value={d.maxExtraBeds} />
            <Limit icon={PiBabyCarriageDuotone} label="Max infants" value={d.maxInfants} />
          </>
        )}
      </dl>

      <div className="mt-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg text-[var(--ink)]">Rates</h3>
        <p className="text-sm text-[var(--muted)]">Net, before agency markup</p>
      </div>
      <div className="mt-3">
        {d && d.rates.length > 0 ? (
          <RateTable rates={d.rates} />
        ) : d || room.baseRatePerNight <= 0 ? (
          <p className="text-sm text-[var(--muted)]">The property system lists no rates for this room.</p>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            <span className="text-2xl font-bold tabular-nums text-[var(--ink)]">{money(room.baseRatePerNight)}</span> per night
            {room.dayUseRate != null && ` · ${money(room.dayUseRate)} day use`}
          </p>
        )}
      </div>
    </article>
  );
}

function Message({ children, alert }: { children: ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className="rounded-[24px] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--muted)]">
      {children}
    </p>
  );
}

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[320px_minmax(0,1fr)]';

/** Admin: one property, with a list of its room types beside the full details of the one picked. */
export function PropertyRoomsPage() {
  const { id } = useParams<{ id: string }>();
  // The picked room is in the URL, so a refresh or shared link opens the same one.
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const resort = data?.resorts.find((r) => r.id === id);
  const room = resort?.rooms.find((r) => r.roomTypeId === params.get('room')) ?? resort?.rooms[0];
  // Whose photos are being edited: a room type's code, or null for the property itself.
  const [editing, setEditing] = useState<{ roomTypeId: string | null } | null>(null);
  const editedRoom = resort?.rooms.find((r) => r.roomTypeId === editing?.roomTypeId);

  return (
    <AppShell>
      {isLoading ? (
        <div className={COLUMNS} role="status" aria-label="Loading property">
          <div className="h-96 animate-pulse rounded-[24px] bg-[var(--surface)]" />
          <div className="h-[600px] animate-pulse rounded-[24px] bg-[var(--surface)]" />
        </div>
      ) : !data ? (
        <Message alert>Room types could not be loaded from the property system. Please try again shortly.</Message>
      ) : !resort ? (
        <Message>The property system has no property with this code.</Message>
      ) : (
        <>
          <PageHeader
            title={resort.name}
            subtitle={[resort.location, `Property code ${resort.id}`].filter(Boolean).join(' · ')}
          />
          <div className={COLUMNS}>
            <div className="space-y-3">
              <PropertyCard resort={resort} onPhotos={() => setEditing({ roomTypeId: null })} />
              {room && <RoomList rooms={resort.rooms} selectedId={room.roomTypeId} onSelect={(roomId) => setParams({ room: roomId }, { replace: true })} />}
            </div>
            {room ? (
              <RoomDetail room={room} onPhotos={() => setEditing({ roomTypeId: room.roomTypeId })} />
            ) : (
              <Message>The property system lists no room types for this property.</Message>
            )}
          </div>
          {editing && (
            <PhotosModal
              name={editedRoom?.roomTypeName ?? resort.name}
              target={{ resortId: resort.id, roomTypeId: editing.roomTypeId ?? undefined }}
              images={editing.roomTypeId === null ? resort.images : (editedRoom?.images ?? [])}
              onClose={() => setEditing(null)}
            />
          )}
        </>
      )}
    </AppShell>
  );
}
