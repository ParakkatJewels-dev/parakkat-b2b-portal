import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { IconType } from 'react-icons';
import { PiBabyDuotone, PiBedDuotone, PiBuildingsDuotone, PiDoorDuotone, PiKeyDuotone, PiUsersThreeDuotone } from 'react-icons/pi';
import { ALL_TYPES, groupBySegment, roomsOfType } from '../admin/roomSegments';
import * as bookingApi from '../api/booking.api';
import type { BrowseRoom, CategoryRoom } from '../api/booking.api';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader, inr } from '../components/ui/kit';
import { CategorySkeleton, PhotoCardsSkeleton, PropertySkeleton } from '../components/ui/PageSkeletons';
import { Link, useSearchParams } from '../lib/router';
import { RoomTags, RoomView, withoutAcNote } from '../shared/AcBadge';
import { FOUND_ROOM, showFoundRoom } from '../shared/roomSearch';
import { Photo } from '../shared/Photo';
import { PhotoButton } from '../shared/PhotoButton';
import { RoomTypeFilter } from '../shared/RoomTypeFilter';
import { PropertyOverview } from '../shared/PropertyOverview';
import { ShareButton } from '../shared/ShareRoom';
import { DownloadButton } from '../shared/DownloadAssets';
import { RoomDatesButton, type RoomAnswer, type Stay } from '../shared/RoomDates';
import { count, roomKey, roomName } from '../shared/stay';

const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4';
const CARD = 'relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)]';
const BUTTON = 'flex min-h-12 items-center justify-center rounded-full bg-[var(--primary)] px-6 text-sm font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]';

interface Property {
  id: string;
  name: string;
  location: string;
  rooms: BrowseRoom[];
}

function propertiesOf(rooms: BrowseRoom[]): Property[] {
  const properties = new Map<string, Property>();
  for (const room of rooms) {
    const property = properties.get(room.resortId) ?? { id: room.resortId, name: room.resortName, location: room.location, rooms: [] };
    property.rooms.push(room);
    properties.set(room.resortId, property);
  }
  return [...properties.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The first photo of each category. */
const coversOf = (rooms: BrowseRoom[]) => [...new Set(rooms.flatMap((r) => r.images.slice(0, 1)))].slice(0, 8);

function Line({ icon: Icon, children }: { icon: IconType; children: ReactNode }) {
  return (
    <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
      <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
      {children}
    </p>
  );
}

function PropertyCard({ property, photo, onOpen }: { property: Property; photo?: string; onOpen: () => void }) {
  const cover = photo ?? coversOf(property.rooms)[0];
  return (
    <li className={CARD}>
      <div className="flex h-44 shrink-0 items-center justify-center bg-[var(--line)] text-[var(--muted)]">
        {cover ? <Photo src={cover} alt="" className="h-full w-full object-cover" /> : <PiBuildingsDuotone aria-hidden className="h-12 w-12" />}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h2 className="text-lg font-semibold leading-snug">{property.name}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{property.location}</p>
        <Line icon={PiBedDuotone}>{count(property.rooms.length, 'category', 'categories')}</Line>
        <div className="mt-auto pt-4">
          <button type="button" onClick={onOpen} aria-label={`View property, ${property.name}`} className={`w-full after:absolute after:inset-0 ${BUTTON}`}>View property</button>
        </div>
      </div>
    </li>
  );
}

function CategoryCard({ room, onOpen }: { room: BrowseRoom; onOpen: () => void }) {
  return (
    <li className={CARD}>
      <div className="flex h-44 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
        {room.images.length > 0 ? <Photo src={room.images[0]} alt="" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-10 w-10" />}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h4 className="text-lg font-semibold leading-snug">{room.roomTypeName}</h4>
        {room.maxOccupancy > 0 && <Line icon={PiUsersThreeDuotone}>{room.guestsText ?? `Up to ${count(room.maxOccupancy, 'guest')}`}</Line>}
        {room.totalRooms != null && <Line icon={PiDoorDuotone}>{count(room.totalRooms, 'room')}</Line>}
        {/* The button's hit area covers the whole card, so clicking the photo works too. */}
        <div className="mt-auto pt-4">
          <button type="button" onClick={onOpen} aria-label={`View rooms, ${room.roomTypeName}`} className={`w-full after:absolute after:inset-0 ${BUTTON}`}>View rooms</button>
        </div>
      </div>
    </li>
  );
}

function Limit({ icon: Icon, label, value }: { icon: IconType; label: string; value: string | number }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[var(--inner)] p-3.5">
      <Icon aria-hidden className="h-7 w-7 shrink-0 text-[var(--ink)]" />
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-sm leading-snug text-[var(--muted)]">{label}</dt>
        <dd className="text-2xl font-bold leading-tight tabular-nums text-[var(--ink)]">{value}</dd>
      </div>
    </div>
  );
}

/** Whether the agency can book this room for a stay, with the price for two adults, or one where no more fit. */
async function checkDates(room: BrowseRoom, unit: CategoryRoom, stay: Stay): Promise<RoomAnswer> {
  const adults = Math.min(2, Math.max(1, room.maxAdults || room.maxOccupancy));
  const found = await bookingApi.checkRoom({ resortId: room.resortId, roomTypeId: room.roomTypeId, ...stay, guests: adults, adults, children: 0 });
  if (found.availableCount === 0) return { state: 'taken', note: 'The other rooms of this category are taken too.' };
  if (found.availabilityUnknown) return { state: 'unknown', note: 'Ask the resort if it is free on these dates.' };
  if (!found.room) return { state: 'taken', note: 'This category is not sold for this stay. Try other dates.' };
  const free = found.room.freeRooms ?? [];
  if (free.some((r) => r.key === unit.key)) {
    return { state: 'free', note: `${inr(found.room.agencyPriceTotal)} for ${count(adults, 'adult')}, your agency price with GST.` };
  }
  // A room the resort's sheet does not list is neither free nor taken.
  return unit.free == null ? { state: 'unknown', note: 'Ask the resort if it is free on these dates.', others: free.length } : { state: 'taken', others: free.length };
}

const bookPath = (room: BrowseRoom, stay: Stay, no?: string) =>
  `/book?${new URLSearchParams({ category: roomKey(room.resortId, room.roomTypeId), ...stay, ...(no && { no }) })}`;

function UnitCard({ unit, room, shared, searched }: { unit: CategoryRoom; room: BrowseRoom; shared: string[]; searched: boolean }) {
  const own = unit.features.filter((f) => !shared.includes(f));
  const number = withoutAcNote(unit.code);
  const name = roomName(number);
  return (
    <li ref={searched ? showFoundRoom : undefined} className={`${CARD} ${searched ? FOUND_ROOM : ''}`}>
      <div className="flex h-44 shrink-0 items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
        {unit.images.length > 0 || unit.videos?.length ? (
          <PhotoButton name={name} images={unit.images} videos={unit.videos} cover={room.images[0]} className="h-full w-full" />
        ) : room.images.length > 0 ? (
          <Photo src={room.images[0]} alt="" className="h-full w-full object-cover" />
        ) : (
          <PiDoorDuotone aria-hidden className="h-10 w-10" />
        )}
      </div>
      {unit.free != null && (
        <span className={`pointer-events-none absolute right-3 top-3 rounded-full px-3 py-1 text-xs ${unit.free ? 'bg-green-100 text-green-900' : 'bg-slate-200 text-slate-700'}`}>{unit.free ? 'Free' : 'Not free'}</span>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 aria-label={name} className="flex items-center gap-2 text-3xl font-bold leading-tight tabular-nums">
            <PiKeyDuotone aria-hidden className="h-7 w-7 shrink-0" />
            {number}
          </h4>
          <RoomTags ac={unit.ac} pets={unit.pets} />
        </div>
        {room.guestsText && <Line icon={PiUsersThreeDuotone}>{room.guestsText}</Line>}
        <RoomView view={unit.view} />
        {own.length > 0 && <p className="mt-2 text-sm text-[var(--muted)]">{own.join(', ')}</p>}
        <div className="mt-auto space-y-2 pt-4">
          <RoomDatesButton
            name={name}
            check={(stay) => checkDates(room, unit, stay)}
            next={{ label: 'Book this room', to: (stay) => bookPath(room, stay, unit.key) }}
            othersTo={(stay) => bookPath(room, stay)}
          />
          <DownloadButton resortId={room.resortId} roomTypeId={room.roomTypeId} room={unit.key} number={number} name={name} hasPhotos={unit.images.length > 0} />
          <ShareButton resortId={room.resortId} roomTypeId={room.roomTypeId} room={unit.key} name={name} />
        </div>
      </div>
    </li>
  );
}

function CategoryDetail({ room }: { room: BrowseRoom }) {
  const searched = useSearchParams()[0].get('no');
  const { data: units = [], isLoading, isError } = useQuery({
    queryKey: ['category-rooms', room.resortId, room.roomTypeId],
    queryFn: () => bookingApi.getCategoryRooms(room.resortId, room.roomTypeId),
    refetchInterval: 60_000,
  });
  // What every room has is said once, above the rooms.
  const shared = units.length > 0 ? units[0].features.filter((f) => units.every((u) => u.features.includes(f))) : [];
  const known = units.some((u) => u.free != null);
  return (
    <>
      <section aria-label={room.roomTypeName} className="rounded-[24px] bg-[var(--surface)] p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          {room.images.length > 0 && <PhotoButton name={room.roomTypeName} images={room.images} className="h-44 w-full shrink-0 rounded-[18px] sm:h-32 sm:w-48" />}
          <div className="min-w-0 flex-1">
            <h2 className="text-[26px] leading-tight text-[var(--ink)]">{room.roomTypeName}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              From <span className="text-2xl font-bold tabular-nums text-[var(--ink)]">{inr(room.indicativePricePerNight)}</span> per night, your agency price with GST
            </p>
          </div>
          <Link to={`/book?category=${encodeURIComponent(roomKey(room.resortId, room.roomTypeId))}`} className={BUTTON}>Check dates and book</Link>
        </div>
        <dl className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {room.maxOccupancy > 0 && <Limit icon={PiUsersThreeDuotone} label={room.guestsText ?? 'Max guests in a room'} value={room.maxOccupancy} />}
          {!room.guestsText && room.maxChildren != null && <Limit icon={PiBabyDuotone} label="Max children in a room" value={room.maxChildren} />}
        </dl>
        {shared.length > 0 && (
          <div className="mt-7">
            <h3 className="text-lg text-[var(--ink)]">{units.length > 1 ? 'Every room has' : 'This room has'}</h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {shared.map((f) => <li key={f} className="rounded-full bg-[var(--inner)] px-4 py-2 text-sm text-[var(--ink)]">{f}</li>)}
            </ul>
          </div>
        )}
      </section>
      <section aria-labelledby="category-rooms" className="pt-4">
        <h3 id="category-rooms" className="text-lg text-[var(--ink)]">Rooms</h3>
        {isLoading ? (
          <div className="mt-3"><PhotoCardsSkeleton count={Math.min(room.totalRooms ?? 4, 8)} /></div>
        ) : units.length > 0 ? (
          <>
            <p className="mt-1 text-sm text-[var(--muted)]">{count(units.length, 'room')}{known && `, ${units.filter((u) => u.free).length} free tonight`}</p>
            <ul className={`mt-3 ${GRID}`}>{units.map((u) => <UnitCard key={u.key} unit={u} room={room} shared={shared} searched={u.key === searched} />)}</ul>
          </>
        ) : (
          <p role={isError ? 'alert' : undefined} className="mt-2 text-sm text-[var(--muted)]">
            {isError ? 'The rooms could not be loaded. Please try again shortly.' : 'Room numbers have not been added yet.'}
          </p>
        )}
      </section>
    </>
  );
}

/** Agencies and agents: the properties, their categories and the rooms in each, to look at only. */
export function PropertiesPage() {
  // What is open is in the URL, so a refresh opens the same view and the browser's Back goes one step up.
  const [params, setParams] = useSearchParams();
  const [roomType, setRoomType] = useState(ALL_TYPES);
  const { data: rooms = [], isLoading, isError } = useQuery({ queryKey: ['browse-rooms'], queryFn: bookingApi.browseRooms });
  const { data: resorts } = useQuery({ queryKey: ['properties'], queryFn: bookingApi.listResorts });
  const properties = propertiesOf(rooms);
  // A single property opens by itself: there is nothing to choose.
  const property = properties.length === 1 ? properties[0] : properties.find((p) => p.id === params.get('property'));
  const about = resorts?.find((r) => r.id === property?.id);
  const room = property?.rooms.find((r) => r.roomTypeId === params.get('room'));
  const view = `${property?.id}/${room?.roomTypeId}`;
  const searched = params.get('no'); // its card comes into view by itself
  useEffect(() => {
    if (!searched) window.scrollTo(0, 0);
  }, [view, searched]);

  const onBack = room ? () => setParams({ property: room.resortId }) : property && properties.length > 1 ? () => setParams({}) : undefined;
  return (
    <AppShell onBack={onBack}>
      <PageHeader title={property?.name ?? 'Properties'} subtitle={property ? property.location : 'See the categories and rooms of each property.'} />
      {isLoading ? (
        params.get('room') ? <CategorySkeleton /> : params.get('property') ? <PropertySkeleton /> : <PhotoCardsSkeleton label="Loading properties" count={3} />
      ) : rooms.length === 0 ? (
        <p role={isError ? 'alert' : undefined} className="rounded-[24px] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--muted)]">
          {isError ? 'The properties could not be loaded. Please try again shortly.' : 'No properties to show yet.'}
        </p>
      ) : !property ? (
        <ul className={GRID}>{properties.map((p) => <PropertyCard key={p.id} property={p} photo={resorts?.find((r) => r.id === p.id)?.images?.[0]?.url} onOpen={() => setParams({ property: p.id })} />)}</ul>
      ) : room ? (
        <div className="space-y-3"><CategoryDetail key={view} room={room} /></div>
      ) : (
        <div className="space-y-8">
          <PropertyOverview
            name={property.name}
            description={about?.description}
            features={about?.features}
            images={about?.images?.length ? about.images.map((i) => i.url) : coversOf(property.rooms)}
            videos={about?.videos}
            map={about?.map}
            rooms={property.rooms}
            pricesOf={(r) => [r.indicativePricePerNight]}
          >
            <Link to="/book" className={`w-full sm:w-auto ${BUTTON}`}>Check dates and book</Link>
          </PropertyOverview>
          <div className="empty:hidden"><RoomTypeFilter onPage rooms={property.rooms} value={roomType} onChange={setRoomType} /></div>
          {groupBySegment(roomsOfType(property.rooms, roomType)).map((group) => (
            <section key={group.title} aria-label={group.title || undefined}>
              {group.title && (
                <div className="mb-4">
                  <h3 className="text-2xl text-[var(--ink)]">{group.title}</h3>
                  <p className="text-sm text-[var(--muted)]">{count(group.rooms.length, 'category', 'categories')}</p>
                </div>
              )}
              <ul className={GRID}>
                {group.rooms.map((r) => <CategoryCard key={r.roomTypeId} room={r} onOpen={() => setParams({ property: r.resortId, room: r.roomTypeId })} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </AppShell>
  );
}
