import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiCheckBold, PiChecksBold, PiClockBold, PiPlayFill, PiShareNetworkBold, PiWarningCircleFill, PiWhatsappLogoFill } from 'react-icons/pi';
import { getSharedRoom } from '../api/sharedRoom.api';
import type { ShareItem } from '../api/whatsapp.api';
import { Button, Modal } from '../components/ui/kit';
import { Photo } from './Photo';
import { PhoneInput } from './PhoneInput';
import { photoSheet } from './photoSheet';
import { phoneProblem } from './phone';
import { mediaText, shareMessage, sharedRoomPath, whatsAppLink, whatsAppNumber, type SharedRoom, type ShareTarget } from './sharedRoom';
import { useWhatsAppShare } from './useWhatsAppShare';

const INPUT = 'h-12 w-full rounded-xl border-0 bg-[var(--inner)] px-3.5 text-base text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent placeholder:text-[var(--muted)] focus:ring-[var(--accent)]';
const WRONG = 'text-sm text-[#c4262c] dark:text-[#ff9a9d]';
const NO_PHOTOS: string[] = [];
export const CARD_OUTLINE_BUTTON = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--field-border)] transition-colors hover:bg-[var(--inner)]';

const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** The photos as one picture, made ahead: a browser only copies right after a click. Null when there is nothing to copy. */
function usePicture(images: string[] | undefined): Blob | 'loading' | null {
  const [made, setMade] = useState<{ images: string[]; picture: Blob | null }>();
  useEffect(() => {
    if (!images) return;
    let current = true;
    const canCopy = images.length > 0 && !onPhone() && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard;
    (canCopy ? photoSheet(images) : Promise.resolve(null)).then(
      (picture) => current && setMade({ images, picture }),
      () => current && setMade({ images, picture: null }),
    );
    return () => {
      current = false;
    };
  }, [images]);
  return made && made.images === images ? made.picture : 'loading';
}

/** The server's name for a file: its address without the part that expires. */
const idOf = (url: string) => new URL(url).pathname;

const STATE = {
  waiting: { Icon: PiClockBold, text: 'Waiting' },
  sent: { Icon: PiCheckBold, text: 'Sent' },
  delivered: { Icon: PiChecksBold, text: 'Delivered' },
  read: { Icon: PiChecksBold, text: 'Read' },
  failed: { Icon: PiWarningCircleFill, text: 'Failed' },
} as const;

function MediaPicker({ room, skipped, onToggle, locked, items }: { room: SharedRoom; skipped: Set<string>; onToggle: (id: string) => void; locked: boolean; items: ShareItem[] }) {
  const files = [...room.videos.map((url) => ({ url, name: 'Video' })), ...room.images.map((url, i) => ({ url, name: `Photo ${i + 1}` }))];
  return (
    <ul className="grid grid-cols-5 gap-2">
      {files.map(({ url, name }) => {
        const id = idOf(url);
        const picked = !skipped.has(id);
        const state = STATE[items.find((i) => i.id === id)?.state ?? 'waiting'];
        return (
          <li key={id}>
            <button
              type="button"
              aria-pressed={picked}
              aria-label={name}
              disabled={locked}
              onClick={() => onToggle(id)}
              className={`relative block aspect-square w-full overflow-hidden rounded-xl bg-[var(--inner)] outline-none ring-inset focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${picked ? '' : 'opacity-40'}`}
            >
              {name === 'Video' ? <video src={url} muted preload="metadata" className="h-full w-full object-cover" /> : <Photo src={url} alt="" sizes="96px" className="h-full w-full object-cover" />}
              {name === 'Video' && <PiPlayFill aria-hidden className="absolute inset-0 m-auto h-6 w-6 text-[#fff]" />}
              {!locked && (
                <span aria-hidden className={`absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-[#fff] ${picked ? 'bg-[#1f8f4e] text-[#fff]' : 'bg-[#000]/30'}`}>
                  {picked && <PiCheckBold className="h-3 w-3" />}
                </span>
              )}
            </button>
            {locked && picked && (
              <p className={`mt-1 flex items-center justify-center gap-1 text-xs ${state === STATE.failed ? 'text-[#c4262c] dark:text-[#ff9a9d]' : 'text-[var(--muted)]'}`}>
                <state.Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
                {state.text}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** How the sending went, as one line, and why messages failed. */
function ShareResult({ items, sending }: { items: ShareItem[]; sending: boolean }) {
  const count = (...states: ShareItem['state'][]) => items.filter((i) => states.includes(i.state)).length;
  const failed = count('failed');
  const arrived = count('delivered', 'read');
  const done = items.length - count('waiting');
  const text = sending
    ? items.length ? `Sending ${Math.min(done + 1, items.length)} of ${items.length}...` : 'Starting...'
    : failed === items.length
      ? 'Nothing was sent'
      : `${items.length - failed} of ${items.length} messages sent${arrived ? `, ${arrived} delivered` : ''}`;
  if (!sending && items.length === 0) return null;
  return (
    <div role="status" className="space-y-1.5">
      <p className="text-base font-bold text-[var(--ink)]">{text}</p>
      {sending && <progress aria-label="Messages sent" value={done} max={items.length || 1} className="h-2 w-full accent-[#1f8f4e]" />}
      {[...new Set(items.flatMap((i) => i.error ?? []))].map((error) => <p key={error} className={WRONG}>{error}</p>)}
    </div>
  );
}

function ShareModal({ target, name, onClose }: { target: ShareTarget; name: string; onClose: () => void }) {
  const { data: room, isError } = useQuery({
    queryKey: ['shared-room', target.resortId, target.roomTypeId, target.room],
    queryFn: () => getSharedRoom(target),
    staleTime: 30 * 60_000, // the photo links last longer
  });
  const [skipped, setSkipped] = useState(new Set<string>());
  const picked = useMemo(
    () => room && { images: room.images.filter((url) => !skipped.has(idOf(url))), videos: room.videos.filter((url) => !skipped.has(idOf(url))) },
    [room, skipped],
  );
  const [phone, setPhone] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const api = useWhatsAppShare(target);
  const { ready, checking } = api;
  const picture = usePicture(checking ? undefined : ready ? NO_PHOTOS : picked?.images);
  const [copied, setCopied] = useState<boolean | null>(null);
  // A link to this computer is of no use to a guest, so a test copy sends none.
  const link = window.location.hostname === 'localhost' ? undefined : window.location.origin + sharedRoomPath(target);
  const nothing = !!room && room.images.length + room.videos.length === 0;
  const pickedText = picked && mediaText(picked);
  const failedIds = api.sending ? [] : api.items.filter((i) => i.state === 'failed' && i.id !== 'details').map((i) => i.id);

  function toggle(id: string) {
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    setSkipped(next);
    setCopied(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const wrong = phone === '' ? 'Enter the WhatsApp number' : phoneProblem(phone);
    setProblem(wrong);
    if (wrong || !room || !picked || picture === 'loading') return;
    if (ready) {
      if (!api.started) api.send(whatsAppNumber(phone), [...picked.images, ...picked.videos].map(idOf));
      return;
    }
    if (picture) {
      // Before the chat opens: a page in the background may not copy.
      setCopied(await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]).then(() => true, () => false));
    }
    window.open(whatsAppLink(phone, shareMessage(room, link), onPhone()), '_blank', 'noopener');
  }

  function sendFailedAgain() {
    const again = new Set(failedIds);
    setSkipped(new Set([...room!.images, ...room!.videos].map(idOf).filter((id) => !again.has(id))));
    api.send(whatsAppNumber(phone), failedIds);
  }

  return (
    <Modal title={`Share ${name}`} onClose={onClose} closeOutside={false}>
      {isError ? (
        <p role="alert" className="pb-4 text-sm text-[var(--ink)]">The photos could not be loaded. Please try again shortly.</p>
      ) : nothing ? (
        <p className="pb-4 text-sm text-[var(--ink)]">This room has no photos or videos to share yet.</p>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5 pb-3">
          <div>
            <p role="status" className="mb-2 text-sm text-[var(--muted)]">
              {!room ? 'Loading the photos...' : pickedText ? `${pickedText} selected` : 'Select at least one photo or video'}
            </p>
            {room ? (
              <MediaPicker room={room} skipped={skipped} onToggle={toggle} locked={api.started} items={api.items} />
            ) : (
              <ul className="grid grid-cols-5 gap-2">{[0, 1, 2, 3, 4].map((i) => <li key={i} className="aspect-square animate-pulse rounded-xl bg-[var(--inner)]" />)}</ul>
            )}
          </div>
          {/* Once sending has started the number stays as it was. */}
          <fieldset disabled={api.started} className="min-w-0 space-y-4 disabled:opacity-60">
            <div>
              <label htmlFor="share-phone" className="mb-1.5 block text-sm text-[var(--ink)]">WhatsApp number</label>
              <PhoneInput
                id="share-phone"
                value={phone}
                onChange={(v) => {
                  setPhone(v);
                  setProblem(null);
                  setAgreed(false);
                }}
                onBlur={() => phone && setProblem(phoneProblem(phone))}
                aria-invalid={!!problem}
                aria-describedby={problem ? 'share-phone-problem' : undefined}
                className={INPUT}
              />
              {problem && <p id="share-phone-problem" role="alert" className={`mt-1.5 ${WRONG}`}>{problem}</p>}
            </div>
            {ready && (
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--ink)]">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="h-5 w-5 shrink-0 accent-[#1f8f4e]" />
                The client agreed to WhatsApp messages
              </label>
            )}
          </fieldset>
          {api.started && <ShareResult items={api.items} sending={api.sending} />}
          {api.problem && <p role="alert" className={WRONG}>{api.problem}</p>}
          {api.started && !api.sending ? (
            <div className="flex flex-wrap gap-2">
              {failedIds.length > 0 && <Button type="button" variant="primary" onClick={sendFailedAgain} className="min-h-11 flex-1 justify-center text-base">Send failed again</Button>}
              <Button type="button" onClick={onClose} className="min-h-11 flex-1 justify-center text-base">Close</Button>
            </div>
          ) : (
            <div className="space-y-2">
              {api.isAdmin && (
                <Button variant="primary" type={ready ? 'submit' : 'button'} disabled={!ready || !pickedText || !agreed || api.sending} className="min-h-11 w-full justify-center text-base">
                  <PiWhatsappLogoFill aria-hidden className="h-5 w-5" />
                  {api.sending ? 'Sending...' : 'Share on WhatsApp'}
                </Button>
              )}
              {!ready && !checking && (
                <>
                  {api.isAdmin && <p className="text-sm text-[var(--muted)]">WhatsApp Business is not connected yet. Until then, open the chat and send from there.</p>}
                  <Button variant={api.isAdmin ? 'secondary' : 'primary'} type="submit" disabled={!pickedText || picture === 'loading'} className="min-h-11 w-full justify-center text-base">
                    {!api.isAdmin && <PiWhatsappLogoFill aria-hidden className="h-5 w-5" />}
                    {room && picture === 'loading' ? 'Getting the photos ready...' : 'Open chat'}
                  </Button>
                  <p role="status" className="text-sm text-[var(--muted)]">
                    {copied === false
                      ? 'The photos could not be copied. Click Open chat again.'
                      : picture
                        ? `${copied ? 'Photos copied. ' : ''}In the chat, press Ctrl + V to add the photos, then press send.`
                        : link
                          ? 'Opens the chat with the message and a link to the photos. Press send there.'
                          : 'Opens the chat with the message. Press send there.'}
                  </p>
                </>
              )}
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}

/** Sends the photos and videos of a room, or of a room type, to a guest on WhatsApp. */
export function ShareButton({ name, className = '', ...target }: ShareTarget & { name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Share assets, ${name}`}
        className={`${CARD_OUTLINE_BUTTON} ${className}`}
      >
        <PiShareNetworkBold aria-hidden className="h-[18px] w-[18px]" />
        Share assets
      </button>
      {open && <ShareModal target={target} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
