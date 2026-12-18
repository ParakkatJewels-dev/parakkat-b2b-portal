import { afterEach, describe, expect, it, vi } from 'vitest';
import { HotsoftInventoryClient } from '../../../src/lib/inventory/hotsoftInventory';
import { pricePlansFromAxis } from '../../../src/modules/pricing/pricing.service';

// Shapes copied from the HotSoft API guide's sample responses.
const properties = { success: true, count: 1, data: [{ PropertyCode: '101', PropertyName: 'Grand Horizon Hotel' }] };
const roomTypes = {
  success: true,
  count: 2,
  data: [
    {
      PropertyCode: 101, RoomTypeCode: 1, RoomTypeName: 'Deluxe Room', Facility: 'Wi-Fi', MaxLimit: 3,
      MaxChildPax: 1, MaxExtraBed: 1, MaxInfant: 1, TotalRooms: 20,
      Rates: [{ SerialNo: 1, SingleRate: 3500, DoubleRate: 4500, ExtraBed: 1200, Child: 500, ExtraBedChild: 800, Infant: 0 }],
    },
    { PropertyCode: 101, RoomTypeCode: 2, RoomTypeName: 'No tariff', MaxLimit: 2, MaxChildPax: 0, TotalRooms: 3, Rates: [] },
    {
      PropertyCode: 101, RoomTypeCode: 3, RoomTypeName: 'No guest limit', MaxLimit: 0, MaxChildPax: 0, TotalRooms: 5,
      Rates: [{ SerialNo: 1, SingleRate: 500, DoubleRate: 500 }, { SerialNo: 1, SingleRate: 1000, DoubleRate: 1000 }],
    },
  ],
};

const client = () => new HotsoftInventoryClient({ baseUrl: 'https://hotsoft.test/', apiKey: 'k', timeoutMs: 1000, cacheTtlMs: 1000 });
const live = (count: unknown) => ({ Hotsoft: { availability: { RoomAailability: count }, Response: { ResponseId: 0, ResponseMsg: 'Success.' } } });
const stub = (availability: unknown = live(7)) => {
  const fn = vi.fn(async (url: string, _init?: RequestInit) =>
    new Response(JSON.stringify(url.includes('getLiveAvailability') ? availability : url.includes('getroomtypes') ? roomTypes : properties)),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
};

afterEach(() => vi.unstubAllGlobals());

describe('HotsoftInventoryClient', () => {
  it('lists properties, sending the key in a header', async () => {
    const fn = stub();
    expect(await client().listResorts()).toEqual([{ id: '101', name: 'Grand Horizon Hotel', location: '' }]);
    expect(fn.mock.calls[0][0]).toBe('https://hotsoft.test/GetProperty.aspx/api/getproperty');
    expect(fn.mock.calls[0][1]?.headers).toMatchObject({ 'X-API-Key': 'k' });
  });

  it('lists every room with all its source fields', async () => {
    stub();
    const rooms = await client().listRoomTypes('101');
    expect(rooms.map((r) => r.roomTypeName)).toEqual(['Deluxe Room', 'No tariff', 'No guest limit']);
    expect(rooms[0]).toMatchObject({ roomTypeId: '1', baseRatePerNight: 4500, maxOccupancy: 3, availableCount: 20 });
    expect(rooms[0].sourceDetails).toEqual({
      facility: 'Wi-Fi', totalRooms: 20, maxGuests: 3, maxChildren: 1, maxExtraBeds: 1, maxInfants: 1,
      rates: [{ serialNo: 1, single: 3500, double: 4500, extraBed: 1200, child: 500, extraBedChild: 800, infant: 0 }],
    });
    expect(rooms[2].sourceDetails?.rates).toHaveLength(2);
  });

  it('never prices or offers a room with no tariff or no guest limit', async () => {
    stub();
    const c = client();
    const dates = { resortId: '101', checkIn: '2027-01-10', checkOut: '2027-01-12' };
    expect((await c.searchAvailability({ ...dates, guests: 1 })).map((r) => r.roomTypeName)).toEqual(['Deluxe Room']);
    expect(await c.getRoomTypeRates({ ...dates, roomTypeId: '2' })).toBeNull();
    const noLimit = await c.getRoomTypeRates({ ...dates, roomTypeId: '3' });
    expect(pricePlansFromAxis(noLimit!, { adults: 1, children: 0, extraBeds: 0 }, 0)).toEqual([]);
  });

  it('prices one adult at the single rate and two at the double rate', async () => {
    stub();
    const rates = await client().getRoomTypeRates({ resortId: '101', roomTypeId: '1', checkIn: '2027-01-10', checkOut: '2027-01-12' });
    const price = (adults: number) => pricePlansFromAxis(rates!, { adults, children: 0, extraBeds: 0 }, 0)[0].agencyPrice;
    expect(price(1)).toBe(7000);
    expect(price(2)).toBe(9000);
    expect(price(3)).toBe(11400);
  });

  it('asks HotSoft how many rooms are free for the stay', async () => {
    const fn = stub();
    const c = client();
    const [room] = await c.searchAvailability({ resortId: '101', checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 2 });
    expect(room.availableCount).toBe(7); // not the 20 the hotel has in total
    const [url, init] = fn.mock.calls.find(([u]) => u.includes('getLiveAvailability'))!;
    expect(url).toBe('https://hotsoft.test/GetLiveAvailabilityapi.aspx/api/getLiveAvailability');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      Hotsoft: { Login: { AppKey: 'k' }, HOTEL_DET: { HotelId: '101', RoomType: '1', DtFrom: '10/01/2027', DtTo: '12/01/2027', AvailType: '4' } },
    });
    expect((await c.getRoomType('101', '1', { checkIn: '2027-01-10', checkOut: '2027-01-12' }))?.availableCount).toBe(7);
    expect((await c.getRoomType('101', '1'))?.availableCount).toBe(20);
  });

  it('hides rooms that are full for the stay', async () => {
    stub(live(0));
    expect(await client().searchAvailability({ resortId: '101', checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 2 })).toEqual([]);
  });

  it.each([
    ['an error sent with HTTP 200', { Hotsoft: { Response: { ResponseId: -1, ResponseMsg: 'Invalid Authentication Key' } } }],
    ['a missing count', live(null)],
    ['an unknown reply', { ok: true }],
  ])('fails the search on %s instead of guessing', async (_name, reply) => {
    stub(reply);
    const search = client().searchAvailability({ resortId: '101', checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 2 });
    await expect(search).rejects.toThrow(/unavailable/);
  });

  it('blocks booking', async () => {
    expect(await client().healthCheck()).toBe(false);
    await expect(client().createReservation()).rejects.toThrow(/not available/);
  });

  it('reports a rejected key as unavailable and does not cache the failure', async () => {
    const fn = vi.fn(async () => new Response(JSON.stringify({ success: false, message: 'Unauthorized' }), { status: 401 }));
    vi.stubGlobal('fetch', fn);
    const c = client();
    await expect(c.listResorts()).rejects.toThrow(/unavailable/);
    await expect(c.listResorts()).rejects.toThrow(/unavailable/);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
