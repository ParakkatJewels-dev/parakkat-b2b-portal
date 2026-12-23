import { Photo } from './Photo';
import { sharedRoomTitle, type SharedRoom } from './sharedRoom';

/** The page a guest opens from WhatsApp: the room's videos and photos, without prices or sign-in. */
export function SharedRoomPage({ room }: { room: SharedRoom }) {
  const title = sharedRoomTitle(room);
  const facts = [...(room.maxGuests > 0 ? [room.guestsText ?? `Up to ${room.maxGuests} guest${room.maxGuests === 1 ? '' : 's'}`] : []), ...room.features];
  return (
    <div className="portal min-h-screen">
      <main className="mx-auto max-w-5xl px-4 py-8 text-[var(--ink)] sm:py-12">
        <p className="text-base text-[var(--muted)]">{[room.resortName, room.location].filter(Boolean).join(', ')}</p>
        <h1 className="mt-1 text-3xl leading-tight sm:text-4xl">{title}</h1>
        {facts.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2">
            {facts.map((f) => <li key={f} className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm">{f}</li>)}
          </ul>
        )}
        {room.images.length + room.videos.length === 0 && <p className="mt-8 text-base text-[var(--muted)]">Photos of this room have not been added yet.</p>}
        <div className="mt-6 space-y-3">
          {room.videos.map((url) => <video key={url} src={url} controls playsInline preload="metadata" className="max-h-[80vh] w-full rounded-[24px] bg-[#151515]" />)}
          <div className="gap-3 space-y-3 sm:columns-2">
            {room.images.map((url, i) => (
              <Photo key={url} src={url} alt={`${title}, photo ${i + 1}`} eager={i < 2} sizes="(min-width: 1024px) 490px, (min-width: 640px) 48vw, 95vw" className="w-full break-inside-avoid rounded-[24px] data-[loading]:aspect-[3/2]" />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
