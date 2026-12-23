import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiCheckBold, PiPlusBold } from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Field, Input, PageHeader } from '../../components/ui/kit';
import { EditPropertySkeleton } from '../../components/ui/PageSkeletons';
import * as pricingApi from '../../api/pricing.api';
import type { CatalogResort } from '../../api/pricing.api';
import { confirmDanger, showToast } from '../../lib/alerts';
import { useBack, useParams } from '../../lib/router';
import { AddFeature, MAX_FEATURES } from './AddFeature';
import { errorText, useRefreshRooms } from './AddRoomModals';
import { PropertyMedia } from './PropertyMedia';

/** Offered to choose from; none is chosen until an admin does. */
const COMMON = ['Swimming pool', 'Restaurant', 'Free Wi-Fi', 'Free parking', 'Mountain view', 'Tea garden view', 'Room service', 'Campfire', 'Children’s play area', 'Spa', 'Travel desk', 'Power backup'];
const MAX_DESCRIPTION = 1000;

/** The server checks this again. */
function isGoogleMapsUrl(link: string): boolean {
  return /^https:\/\/(maps\.app\.goo\.gl\/.|goo\.gl\/maps\/|maps\.google\.[a-z.]+(\/|$)|(www\.)?google\.[a-z.]+\/maps([/?]|$))/i.test(link);
}

const CARD = 'min-w-0 rounded-[24px] bg-[var(--surface)] p-5 text-[var(--ink)] sm:p-7';

function DetailsForm({ resort, onDirty }: { resort: CatalogResort; onDirty: (dirty: boolean) => void }) {
  const refresh = useRefreshRooms();
  const [description, setDescription] = useState(resort.description ?? '');
  const [features, setFeatures] = useState(resort.features ?? []);
  const [mapLabel, setMapLabel] = useState(resort.map?.label ?? '');
  const [mapUrl, setMapUrl] = useState(resort.map?.url ?? '');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = [...new Set([...(resort.features ?? []), ...COMMON, ...features])];
  const toggle = (f: string) => setFeatures((now) => (now.includes(f) ? now.filter((x) => x !== f) : [...now, f]));

  const entered = JSON.stringify([description, features, mapLabel, mapUrl]);
  const saved = JSON.stringify([resort.description ?? '', resort.features ?? [], resort.map?.label ?? '', resort.map?.url ?? '']);
  const dirty = entered !== saved || typed.trim() !== '';
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    // What is typed in but not added yet counts too.
    const all = typed.trim() ? [...features, typed.trim()] : features;
    if (all.length > MAX_FEATURES) return setError(`Choose up to ${MAX_FEATURES} features.`);
    const copied = mapUrl.trim();
    // Links are often copied without the https:// in front.
    const link = copied && !/^[a-z]+:/i.test(copied) ? `https://${copied}` : copied;
    const label = mapLabel.trim();
    if (!link && label) return setError('Add the Google Maps link for the location, or clear its name.');
    if (link && !isGoogleMapsUrl(link)) return setError('The location link is not a Google Maps link. In Google Maps, open the property, press Share and copy the link.');
    setError(null);
    setSaving(true);
    try {
      await pricingApi.setPropertyDetails(resort.id, { description: description.trim(), features: all, map: link ? { label, url: link } : null });
      await refresh();
    } catch (err) {
      return setError(errorText(err));
    } finally {
      setSaving(false);
    }
    // As they were saved.
    setDescription(description.trim());
    setFeatures(all);
    setMapLabel(label);
    setMapUrl(link);
    setTyped('');
    void showToast('success', 'Property saved');
  }

  return (
    <form aria-label="Details" onSubmit={save} noValidate className={CARD}>
      <h2 className="text-[22px] leading-tight">Details</h2>
      <fieldset disabled={saving} className="mt-5 min-w-0 space-y-5">
        <Field label="Description" hint={`${description.length} of ${MAX_DESCRIPTION} letters used.`}>
          <textarea
            rows={5}
            maxLength={MAX_DESCRIPTION}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Where the property is and what makes it special"
            className="w-full resize-y rounded-xl border-0 bg-[var(--inner)] px-3.5 py-3 text-sm text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent placeholder:text-[var(--muted)] focus:ring-[var(--accent)]"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Location name" hint="Agents see this name as the link.">
            <Input maxLength={80} value={mapLabel} onChange={(e) => setMapLabel(e.target.value)} placeholder="Parakkat Nature Resort, Munnar" />
          </Field>
          <Field label="Google Maps link" hint="In Google Maps, press Share and copy the link.">
            <Input inputMode="url" maxLength={1000} value={mapUrl} onChange={(e) => setMapUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..." />
          </Field>
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm text-[var(--ink)]">Features</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((f) => {
              const on = features.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(f)}
                  className={`flex min-h-11 items-center gap-2 rounded-full px-4 text-sm transition-colors ${on ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'bg-[var(--inner)] text-[var(--ink)] hover:bg-[var(--line)]'}`}
                >
                  {on ? <PiCheckBold aria-hidden className="h-3.5 w-3.5" /> : <PiPlusBold aria-hidden className="h-3.5 w-3.5" />}
                  {f}
                </button>
              );
            })}
            <AddFeature
              text={typed}
              onText={setTyped}
              existing={features}
              onAdd={(feature) => {
                // One of the choices, however it is typed.
                toggle(options.find((o) => o.toLowerCase() === feature.toLowerCase()) ?? feature);
                setTyped('');
              }}
            />
          </div>
        </fieldset>
      </fieldset>
      {error && <p role="alert" className="mt-5 text-sm text-[#d93036]">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button variant="primary" type="submit" disabled={saving || !dirty} className="min-h-11 !px-8 !text-base !font-bold">{saving ? 'Saving...' : 'Save details'}</Button>
        {dirty && !saving && <p className="text-sm text-[var(--muted)]">You have changes that are not saved.</p>}
      </div>
    </form>
  );
}

/** Admin: what agents and agencies see of a property. */
export function EditPropertyPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useQuery({ queryKey: ['admin-catalog'], queryFn: pricingApi.getAdminCatalog });
  const resort = data?.resorts.find((r) => r.id === id);
  const back = useBack('/admin/resorts');
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const unfinished = dirty || uploading;
  useEffect(() => {
    if (!unfinished) return;
    // The browser asks before it closes or reloads the page.
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unfinished]);

  async function leave() {
    if (!dirty || (await confirmDanger('Leave without saving?', 'The changes in Details are not saved yet.', 'Leave'))) back?.();
  }

  return (
    <AppShell onBack={leave}>
      <PageHeader title={resort ? `Edit ${resort.name}` : 'Edit property'} subtitle="Agents and agencies see all of this on their Properties page." />
      {isLoading ? (
        <EditPropertySkeleton />
      ) : !resort ? (
        <p role="alert" className="rounded-[24px] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--muted)]">
          {data ? 'There is no property with this code.' : 'The property could not be loaded. Please try again shortly.'}
        </p>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <DetailsForm resort={resort} onDirty={setDirty} />
          <section aria-labelledby="property-media" className={CARD}>
            <h2 id="property-media" className="mb-5 text-[22px] leading-tight">Photos and videos</h2>
            <PropertyMedia resort={resort} onBusy={setUploading} />
          </section>
        </div>
      )}
    </AppShell>
  );
}
