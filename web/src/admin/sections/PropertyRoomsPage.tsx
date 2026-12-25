import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { IconType } from 'react-icons';
import {
  PiBabyCarriageDuotone,
  PiBabyDuotone,
  PiBedDuotone,
  PiCalendarDotsDuotone,
  PiDoorDuotone,
  PiImagesDuotone,
  PiPlusBold,
  PiSparkleDuotone,
  PiUserDuotone,
  PiUsersDuotone,
  PiUsersThreeDuotone,
} from 'react-icons/pi';
import { HiPencil } from 'react-icons/hi2';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, PageHeader } from '../../components/ui/kit';
import { CategorySkeleton, HeaderSkeleton, PhotoCardsSkeleton, PropertySkeleton, SeasonsSkeleton } from '../../components/ui/PageSkeletons';
import { Skeleton } from '../../components/ui/Skeleton';
import { Photo } from '../../shared/Photo';
import { useNavigate, useParams, useSearchParams } from '../../lib/router';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort, CatalogRoom } from '../../api/pricing.api';
import { PhotoButton } from '../../shared/PhotoButton';
import { RoomTypeFilter } from '../../shared/RoomTypeFilter';
import { PropertyOverview } from '../../shared/PropertyOverview';
import { RoomTags, RoomView, withoutAcNote } from '../../shared/AcBadge';
import { ShareButton } from '../../shared/ShareRoom';
import { DownloadButton } from '../../shared/DownloadAssets';
import { RoomDatesButton, type RoomAnswer, type Stay } from '../../shared/RoomDates';
import { roomName, shortDate, stayInLink } from '../../shared/stay';
import { filterInLink, filterText, hasWanted, isFiltering } from '../../shared/roomFacts';
import { FOUND_ROOM, showFoundRoom } from '../../shared/roomSearch';
import { doubleRates, propertyPhotos } from '../property';
import { ALL_TYPES, groupBySegment, roomsOfType } from '../roomSegments';
import { STATUS_LOOK, addDays, ymd } from '../roomStatus';
import { AddCategoryModal, AddRoomsModal, useRemove } from './AddRoomModals';
import { PhotosModal } from './PhotosModal';
import { RoomFactsModal } from './RoomFactsModal';
import { SeasonPrices } from './SeasonPrices';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const roomCount = (n: number) => `${n} room${n === 1 ? '' : 's'}`;

/** The property itself: its photos and the totals across its rooms. */
function PropertyCard({ resort, onPhotos, onSeasons }: { resort: CatalogResort; onPhotos: () => void; onSeasons?: () => void }) {
  const { rooms } = resort;
  const navigate = useNavigate();
  const unlimited = rooms.filter((r) => r.maxOccupancy < 1).length;
  return (
    <PropertyOverview
      name={resort.name}
      description={resort.description}
      noDescription="No description yet. Add one with Edit property."
      features={resort.features}
      images={propertyPhotos(resort)}
      videos={resort.videos}
      map={resort.map}
      rooms={rooms}
      pricesOf={doubleRates}
      note={unlimited > 0 ? `Guest limit not set for ${unlimited} of ${rooms.length} categories` : undefined}
    >
      {onSeasons && (
        <Button variant="primary" className="min-h-11 w-full justify-center sm:w-auto" onClick={onSeasons}>
          <PiCalendarDotsDuotone aria-hidden className="h-[18px] w-[18px]" />
          Season and price management
        </Button>
      )}
      <Button className="min-h-11 w-full justify-center sm:w-auto" onClick={onPhotos}>
        <PiImagesDuotone aria-hidden className="h-[18px] w-[18px]" />
        {resort.images.length > 0 ? 'Edit property photos' : 'Add property photos'}
      </Button>
      <Button className="min-h-11 w-full justify-center sm:w-auto" onClick={() => navigate(`/admin/resorts/${encodeURIComponent(resort.id)}/edit`)}>
        <HiPencil aria-hidden className="h-[18px] w-[18px]" />
        Edit property
      </Button>
    </PropertyOverview>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="primary" className="min-h-11" onClick={onClick}>
      <PiPlusBold aria-hidden className="h-3.5 w-3.5" />
      {children}
    </Button>
  );
}

const viewRoomsId = (roomTypeId: string) => `view-rooms-${roomTypeId}`;

/** The room types under a heading for each group, or in one list when the source has no groups. */
function RoomGroups({ rooms, onSelect }: { rooms: CatalogRoom[]; onSelect: (id: string) => void }) {
  const groups = groupBySegment(rooms);
  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title || undefined}>
          {group.title && (
            <div className="mb-4">
              <h3 className="text-lg text-[var(--ink)]">{group.title}</h3>
              <p className="text-sm text-[var(--muted)]">{group.rooms.length === 1 ? '1 category' : `${group.rooms.length} categories`}</p>
            </div>
          )}
          <RoomCards rooms={group.rooms} onSelect={onSelect} />
        </section>
      ))}
    </div>
  );
}

/** Every room type as a card; "View rooms" opens its rooms and details. */
function RoomCards({ rooms, onSelect }: { rooms: CatalogRoom[]; onSelect: (id: string) => void }) {
  return (
    <ul aria-label="Room types" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
      {rooms.map((room) => {
        const cover = room.images[0]?.url ?? room.roomCoverUrl;
        return (
          <li key={room.roomTypeId} className="relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)]">
            <div className="flex h-40 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
              {cover ? (
                <Photo src={cover} alt="" className="h-full w-full object-cover" />
              ) : (
                <PiBedDuotone aria-hidden className="h-10 w-10" />
              )}
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h4 className="text-lg font-semibold leading-snug">{room.roomTypeName}</h4>
              <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
                <PiUsersThreeDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
                {room.maxOccupancy < 1 ? 'Guest limit not set' : room.guestsText ?? `Up to ${room.maxOccupancy} guest${room.maxOccupancy === 1 ? '' : 's'}`}
              </p>
              {room.totalRooms != null && (
                <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
                  <PiDoorDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
                  {roomCount(room.totalRooms)}
                </p>
              )}
              {/* The button's hit area covers the whole card, so clicking the photo works too. */}
              <div className="mt-auto pt-4">
                <Button
                  variant="primary"
                  id={viewRoomsId(room.roomTypeId)}
                  aria-label={`View rooms, ${room.roomTypeName}`}
                  onClick={() => onSelect(room.roomTypeId)}
                  className="min-h-12 w-full justify-center after:absolute after:inset-0"
                >
                  View rooms
                </Button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type Unit = NonNullable<CatalogRoom['units']>[number] & { status?: { label: string; className: string }; /** Free on every night. Not known when the sheet does not say. */ free?: boolean };

/** The physical rooms of a type, with their status for a stay (tonight when there is none) from the row of the reservation sheet that has the same number. */
function useUnits(room: CatalogRoom, stay: Stay | null): { units: Unit[]; loading: boolean } {
  const tonight = ymd(new Date());
  const { checkIn, checkOut } = stay ?? { checkIn: tonight, checkOut: addDays(tonight, 1) };
  const sheetQ = useQuery({
    queryKey: ['room-status', checkIn, checkOut],
    queryFn: () => pricingApi.getRoomStatus({ checkIn, checkOut }),
    refetchInterval: 60_000,
    retry: false,
  });
  const inSheet = new Map((sheetQ.data?.categories ?? []).flatMap((c) => c.rooms).map((r) => [r.key, r]));
  const units = (room.units ?? []).map((unit) => {
    const found = inSheet.get(unit.key);
    // A status that could not be refreshed may be out of date, so it is not shown.
    const status = !sheetQ.isSuccess ? undefined : found ? STATUS_LOOK[found.nights.find((n) => n !== 'free') ?? 'free'] : NOT_IN_SHEET;
    const free = sheetQ.isSuccess && found ? found.nights.every((n) => n === 'free') : undefined;
    return { ...unit, code: withoutAcNote(found?.code ?? unit.code), ac: found?.ac ?? unit.ac, status, free };
  });
  return { units, loading: sheetQ.isLoading };
}

const NOT_IN_SHEET = { label: 'Not in the sheet', className: 'bg-[var(--inner)] text-[var(--muted)]' };

const hasAll = (unit: Unit, features: string[]) => features.every((f) => unit.features.includes(f));

/** Features that more than half of the rooms have together; empty when no such set exists. */
function sharedFeatures(units: Unit[]): string[] {
  const half = units.length / 2;
  const shared = [...new Set(units.flatMap((u) => u.features))].filter((f) => units.filter((u) => u.features.includes(f)).length > half);
  return units.filter((u) => hasAll(u, shared)).length > half ? shared : [];
}

const quickBookingPath = (property: string, category: string, stay: Stay) => `/admin/quick-booking?${new URLSearchParams({ property, category, ...stay })}`;

/** Whether a room is free on every night of a stay, by the reservation sheet. */
async function checkDates(roomTypeId: string, key: string, stay: Stay): Promise<RoomAnswer> {
  const { nights, categories } = await pricingApi.getRoomStatus(stay);
  const rooms = categories.flatMap((c) => c.rooms);
  const others = rooms.filter((r) => r.roomTypeId === roomTypeId && r.key !== key && r.nights.every((n) => n === 'free')).length;
  const room = rooms.find((r) => r.key === key);
  if (!room) return { state: 'unknown', note: 'This room is not in the allocation sheet for these dates.', others };
  if (room.nights.every((n) => n === 'free')) return { state: 'free' };
  const datesOf = (status: pricingApi.NightStatus) => nights.filter((_, i) => room.nights[i] === status).map(shortDate).join(', ');
  const booked = datesOf('named');
  return booked
    ? { state: 'taken', note: `Booked on the night of ${booked}.`, others }
    : { state: 'unknown', note: `The sheet is coloured or unclear on ${datesOf('marked')}. Check the allocation chart.`, others };
}

/** The stay in a link from Quick Booking; a link with dates that have passed counts as one without. */
function linkedStay(params: URLSearchParams): Stay | null {
  const stay = stayInLink(params);
  return stay && stay.checkIn >= ymd(new Date()) ? stay : null;
}

/** A card for each room, with only what is not already said for the whole type above. */
function UnitCards({ resortId, room, units: all, loading, shared, onAdd }: { resortId: string; room: CatalogRoom; units: Unit[]; loading: boolean; shared: string[]; onAdd?: () => void }) {
  const remove = useRemove();
  const [editingFacts, setEditingFacts] = useState(false);
  const [params, setParams] = useSearchParams();
  const searched = params.get('no');
  // From Quick Booking: only the rooms that were found there.
  const stay = linkedStay(params);
  const filter = filterInLink(params);
  const limited = !!stay || isFiltering(filter);
  const wanted = all.filter((u) => hasWanted(u, filter));
  // Rooms that the sheet does not list are left out only when it has others to offer.
  const units = !stay ? wanted : wanted.some((u) => u.free) ? wanted.filter((u) => u.free) : wanted.filter((u) => u.free === undefined);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!limited) return;
    // After the page itself has gone to its top.
    const frame = requestAnimationFrame(() => section.current?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [limited]);
  const keys = units.map((u) => u.key);
  const { data: { photos, videos } = {}, isLoading: findingPhotos } = useQuery({
    queryKey: ['room-media', keys],
    queryFn: () => pricingApi.getRoomMedia(keys),
    enabled: keys.length > 0,
    staleTime: 30 * 60_000, // the links last two hours
    placeholderData: (previous) => previous,
  });
  return (
    <section ref={section} aria-labelledby="room-units" className="scroll-mt-24 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h3 id="room-units" className="text-lg text-[var(--ink)]">Rooms</h3>
          {limited && !loading ? (
            <p className="mt-1 text-sm text-[var(--muted)]">
              {[`${units.length} of ${roomCount(all.length)}`, stay && `${shortDate(stay.checkIn)} to ${shortDate(stay.checkOut)}`, filterText(filter)].filter(Boolean).join(' · ')}
            </p>
          ) : units.length > 0 && (
            <p className="mt-1 text-sm text-[var(--muted)]">
              {roomCount(units.length)}
              {units.some((u) => u.status) && ' · status for tonight'}
            </p>
          )}
        </div>
        {(onAdd || limited) && (
          <div className="flex flex-wrap gap-2">
            {limited && <Button className="min-h-11" onClick={() => setParams({ room: room.roomTypeId }, { replace: true })}>Show all rooms</Button>}
            {onAdd && all.length > 0 && (
              <Button className="min-h-11" onClick={() => setEditingFacts(true)}>
                <HiPencil aria-hidden className="h-[18px] w-[18px]" />
                AC, view and pets
              </Button>
            )}
            {onAdd && <AddButton onClick={onAdd}>Add rooms</AddButton>}
          </div>
        )}
        {editingFacts && <RoomFactsModal name={room.roomTypeName} units={all} onClose={() => setEditingFacts(false)} />}
      </div>
      {limited && loading ? (
        <div className="mt-3"><PhotoCardsSkeleton count={3} /></div>
      ) : units.length > 0 ? (
        <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
          {units.map((unit) => {
            // A room without the shared features lists all of its own, so the text above is not read as its own.
            const usual = hasAll(unit, shared);
            const own = usual ? unit.features.filter((f) => !shared.includes(f)) : unit.features;
            return (
              <li
                key={unit.key}
                ref={unit.key === searched ? showFoundRoom : undefined}
                className={`relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)] ${unit.key === searched ? FOUND_ROOM : ''}`}
              >
                <div className="flex h-44 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
                  {findingPhotos ? (
                    <Skeleton className="h-full w-full !rounded-none" />
                  ) : photos?.[unit.key]?.length || videos?.[unit.key]?.length ? (
                    <PhotoButton name={`Room ${unit.code}`} images={photos?.[unit.key] ?? []} videos={videos?.[unit.key]} cover={room.images[0]?.url ?? room.roomCoverUrl} className="h-full w-full" />
                  ) : room.images[0] || room.roomCoverUrl ? (
                    <Photo src={room.images[0]?.url ?? room.roomCoverUrl!} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <PiDoorDuotone aria-hidden className="h-10 w-10" />
                  )}
                </div>
                {unit.status && <span className={`pointer-events-none absolute right-3 top-3 rounded-full px-3 py-1 text-xs ${unit.status.className}`}>{unit.status.label}</span>}
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-lg font-semibold leading-snug">Room {unit.code}</h4>
                    <RoomTags ac={unit.ac} pets={unit.pets} onSetAc={onAdd && (() => setEditingFacts(true))} />
                  </div>
                  {room.guestsText && (
                    <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
                      <PiUsersThreeDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
                      {room.guestsText}
                    </p>
                  )}
                  <RoomView view={unit.view} />
                  {own.length > 0 ? (
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {usual ? (shared.length > 0 ? 'Also: ' : '') : 'This room has: '}
                      {own.join(', ')}
                    </p>
                  ) : (
                    !usual && <p className="mt-1 text-sm text-[var(--muted)]">Details not added yet</p>
                  )}
                  <div className="mt-auto space-y-2 pt-4">
                    <RoomDatesButton
                      name={roomName(unit.code)}
                      check={(stay) => checkDates(room.roomTypeId, unit.key, stay)}
                      next={{ label: 'See prices for these dates', to: (stay) => quickBookingPath(resortId, room.roomTypeId, stay) }}
                      othersTo={(stay) => quickBookingPath(resortId, room.roomTypeId, stay)}
                    />
                    <DownloadButton resortId={resortId} roomTypeId={room.roomTypeId} room={unit.key} number={unit.code} name={roomName(unit.code)} hasPhotos={!!photos?.[unit.key]?.length} />
                    <ShareButton resortId={resortId} roomTypeId={room.roomTypeId} room={unit.key} name={roomName(unit.code)} />
                  </div>
                  {unit.added && (
                    <Button variant="danger" className="mt-4" aria-label={`Remove room ${unit.code}`} onClick={() => void remove(`Room ${unit.code}`, () => pricingApi.removeRoom(unit.key))}>
                      Remove
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : all.length > 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">No room of this category fits the search any more. Show all rooms, or go back and search again.</p>
      ) : (
        <p className="mt-3 text-sm text-[var(--muted)]">
          {room.totalRooms != null && `${roomCount(room.totalRooms)} of this type. `}Room numbers have not been added yet.
        </p>
      )}
    </section>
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
        <dt className="text-base leading-snug text-[var(--muted)]">{label}</dt>
        <dd className="text-2xl font-bold leading-tight tabular-nums text-[var(--ink)]">{value}</dd>
      </div>
    </div>
  );
}

function RoomDetail({ resortId, room, onPhotos, onAddRooms, onRemove }: { resortId: string; room: CatalogRoom; onPhotos: () => void; onAddRooms?: () => void; onRemove?: () => void }) {
  const d = room.details;
  const { units, loading } = useUnits(room, linkedStay(useSearchParams()[0]));
  const shared = sharedFeatures(units);
  return (
    <>
      <article className="rounded-[24px] bg-[var(--surface)] p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
          {room.images.length > 0 && (
          <PhotoButton
            key={room.roomTypeId}
            name={room.roomTypeName}
            images={room.images.map((i) => i.url)}
            className="h-40 w-full shrink-0 rounded-[18px] sm:h-32 sm:w-48"
          />
        )}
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
            <div className="flex flex-wrap gap-2">
              {onRemove && <Button variant="danger" className="min-h-11" onClick={onRemove}>Remove category</Button>}
              <Button variant="primary" className="min-h-11" onClick={onPhotos} aria-label={`${room.images.length > 0 ? 'Edit' : 'Add'} photos of ${room.roomTypeName}`}>
                <PiImagesDuotone aria-hidden className="h-[18px] w-[18px]" />
                {room.images.length > 0 ? 'Edit photos' : 'Add photos'}
              </Button>
            </div>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 min-[1400px]:grid-cols-5">
          {room.totalRooms != null && <Limit icon={PiDoorDuotone} label="Total rooms" value={room.totalRooms} />}
          <Limit icon={PiUsersThreeDuotone} label={room.guestsText ?? 'Max guests'} value={d?.maxGuests ?? room.maxOccupancy} />
          {d && (
            <>
              <Limit icon={PiBabyDuotone} label="Max children" value={d.maxChildren} />
              <Limit icon={PiBedDuotone} label="Max extra beds" value={d.maxExtraBeds} />
              <Limit icon={PiBabyCarriageDuotone} label="Max infants" value={d.maxInfants} />
            </>
          )}
        </dl>

        {shared.length > 0 && (
          <div className="mt-7">
            <h3 className="text-lg text-[var(--ink)]">{units.every((u) => hasAll(u, shared)) ? 'Every room has' : 'Most rooms have'}</h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {shared.map((feature) => (
                <li key={feature} className="rounded-full bg-[var(--inner)] px-4 py-2 text-sm text-[var(--ink)]">{feature}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-lg text-[var(--ink)]">Rates</h3>
          <p className="text-sm text-[var(--muted)]">{room.tierRates ? 'Agency price by tier for this season, weekday' : 'Net, before agency markup'}</p>
        </div>
        <div className="mt-3">
          {room.tierRates ? (
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {Object.entries(room.tierRates).map(([tier, rate]) => (
                <div key={tier} className="rounded-[16px] bg-[var(--inner)] p-4">
                  <dt className="text-sm text-[var(--muted)]">Tier {tier}</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink)]">{money(rate)}</dd>
                </div>
              ))}
            </dl>
          ) : d && d.rates.length > 0 ? (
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
      <UnitCards resortId={resortId} room={room} units={units} loading={loading} shared={shared} onAdd={onAddRooms} />
    </>
  );
}

function Message({ children, alert }: { children: ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className="rounded-[24px] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--muted)]">
      {children}
    </p>
  );
}

/** Admin: one property with a card for each room type, or the full details of the one picked. */
export function PropertyRoomsPage() {
  const { id } = useParams<{ id: string }>();
  // The picked room is in the URL, so a refresh or shared link opens the same one, and the browser's Back returns
  // to the cards.
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const resort = data?.resorts.find((r) => r.id === id);
  const room = resort?.rooms.find((r) => r.roomTypeId === params.get('room'));
  const roomId = room?.roomTypeId;
  const seasons = params.get('view') === 'seasons';
  const searched = params.get('no'); // its card comes into view by itself
  const lastRoomId = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Back on the cards: return to the one that was open.
    if (!roomId && lastRoomId.current) document.getElementById(viewRoomsId(lastRoomId.current))?.focus();
    else if (roomId && !searched) window.scrollTo(0, 0);
    lastRoomId.current = roomId;
  }, [roomId, searched]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [seasons]);
  const [roomType, setRoomType] = useState(ALL_TYPES);
  const [adding, setAdding] = useState<'category' | 'rooms' | null>(null);
  const remove = useRemove();
  // Whose photos are being edited: a room type's code, or null for the property itself.
  const [editing, setEditing] = useState<{ roomTypeId: string | null } | null>(null);
  const editedRoom = resort?.rooms.find((r) => r.roomTypeId === editing?.roomTypeId);

  return (
    // Back from a room type or the seasons returns to the cards, not to the list of properties.
    <AppShell onBack={room || seasons ? () => setParams({}) : undefined}>
      {isLoading ? (
        <>
          <HeaderSkeleton />
          {seasons ? <SeasonsSkeleton /> : params.get('room') ? <CategorySkeleton photo={false} /> : <PropertySkeleton />}
        </>
      ) : !data ? (
        <Message alert>Room types could not be loaded from the property system. Please try again shortly.</Message>
      ) : !resort ? (
        <Message>The property system has no property with this code.</Message>
      ) : seasons && data.canAddRooms ? (
        <SeasonPrices resortId={resort.id} resortName={resort.name} />
      ) : (
        <>
          <PageHeader
            title={resort.name}
            subtitle={[resort.location, `Property code ${resort.id}`].filter(Boolean).join(' · ')}
          />
          {room ? (
            <div className="space-y-3">
              <RoomDetail resortId={resort.id} room={room} onPhotos={() => setEditing({ roomTypeId: room.roomTypeId })}
                onAddRooms={data.canAddRooms ? () => setAdding('rooms') : undefined}
                onRemove={
                  room.added
                    ? async () => {
                        if (await remove(room.roomTypeName, () => pricingApi.removeRoomType(room.roomTypeId))) setParams({}, { replace: true });
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              <PropertyCard resort={resort} onPhotos={() => setEditing({ roomTypeId: null })} onSeasons={data.canAddRooms ? () => setParams({ view: 'seasons' }) : undefined} />
              {/* Equal side columns keep the heading in the centre whether or not the button is there. */}
              <div className="flex items-center justify-between gap-3 pt-4 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:justify-items-center">
                <h2 className="text-2xl font-bold leading-tight text-[var(--ink)] sm:col-start-2 sm:text-[34px] sm:font-normal">Categories</h2>
                {data.canAddRooms && (
                  <div className="sm:justify-self-end">
                    <AddButton onClick={() => setAdding('category')}>Add category</AddButton>
                  </div>
                )}
              </div>
              {resort.rooms.length > 0 ? (
                <>
                  <div className="pb-3 empty:hidden"><RoomTypeFilter onPage rooms={resort.rooms} value={roomType} onChange={setRoomType} /></div>
                  <RoomGroups rooms={roomsOfType(resort.rooms, roomType)} onSelect={(picked) => setParams({ room: picked })} />
                </>
              ) : (
                <Message>The property system lists no room types for this property.</Message>
              )}
            </div>
          )}
          {adding === 'category' && <AddCategoryModal resortId={resort.id} onClose={() => setAdding(null)} />}
          {adding === 'rooms' && room && <AddRoomsModal roomTypeId={room.roomTypeId} name={room.roomTypeName} onClose={() => setAdding(null)} />}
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
