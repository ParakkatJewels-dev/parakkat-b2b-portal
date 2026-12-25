import type { Request, Response } from 'express';
import { ApiError } from '../../utils/apiError';
import { businessDateString } from '../../utils/businessDate';
import * as catalogService from './catalog.service';
import * as catalogImages from './catalogImages.service';
import * as roomAdditions from './roomAdditions.service';
import * as seasonPlan from './seasonPlan.service';
import * as propertyDetails from './propertyDetails.service';
import { addRoomPhoto as savePhoto, addRoomVideo as saveRoomVideo, getRoomMedia, startRoomVideo as startUpload } from './roomPhotos.service';
import type { VideoType } from './videoFiles';
import { getAllocationChart } from './allocationChart.service';
import { getRoomStatus } from './roomStatus.service';
import { getSharedRoom } from './sharedRoom.service';

export async function resorts(_req: Request, res: Response): Promise<void> {
  res.status(200).json({ resorts: await catalogService.listResorts() });
}

/** Dateless room-catalog browse (room-first flow). */
export async function browse(req: Request, res: Response): Promise<void> {
  if (!req.user!.agencyId) throw ApiError.forbidden('Only agency users can browse');
  res.status(200).json({ rooms: await catalogService.browseRooms(req.user!.agencyId) });
}

/** Every room number by room type, for the search box. */
export async function roomNumbers(req: Request, res: Response): Promise<void> {
  res.status(200).json({ types: await catalogService.listRoomNumbers({ pricedOnly: req.user!.role !== 'ADMIN' }) });
}

/** The rooms of one type by number, with photos and whether each is free tonight. */
export async function categoryRooms(req: Request, res: Response): Promise<void> {
  if (!req.user!.agencyId) throw ApiError.forbidden('Only agency users can browse');
  const { resortId, roomTypeId } = req.query as unknown as { resortId: string; roomTypeId: string };
  res.status(200).json({ rooms: await catalogService.listCategoryRooms(resortId, roomTypeId) });
}

/** A room as its guest sees it, for the link that agents send. Needs no sign-in. */
export async function sharedRoom(req: Request, res: Response): Promise<void> {
  const { resortId, roomTypeId, room } = req.query as unknown as { resortId: string; roomTypeId: string; room?: string };
  res.status(200).json(await getSharedRoom(resortId, roomTypeId, room));
}

export async function availability(req: Request, res: Response): Promise<void> {
  if (!req.user!.agencyId) throw ApiError.forbidden('Only agency users can search');
  const q = req.query as unknown as {
    resortId: string;
    checkIn: string;
    checkOut: string;
    guests: number;
    adults?: number;
    children?: number;
    childAges?: number[];
    extraBeds?: number;
  };
  res.status(200).json(await catalogService.searchStay(q, req.user!.agencyId));
}

/** Admin: every tier's prices for a stay. */
export async function adminQuote(req: Request, res: Response): Promise<void> {
  res.status(200).json({ roomTypes: await catalogService.quoteByTier(req.query as unknown as Parameters<typeof catalogService.quoteByTier>[0]) });
}

/** Admin: free and taken rooms per night, from the reservation team's sheet. */
export async function roomStatus(req: Request, res: Response): Promise<void> {
  const { checkIn, checkOut } = req.query as { checkIn: string; checkOut: string };
  res.status(200).json(await getRoomStatus(checkIn, checkOut));
}

/** Admin: a tab of the allocation sheet as it looks there. */
export async function allocationChart(req: Request, res: Response): Promise<void> {
  res.status(200).json(await getAllocationChart(req.query.tab as string | undefined, businessDateString()));
}

/** Admin: photos and videos of single rooms, by room number. */
export async function roomPhotos(req: Request, res: Response): Promise<void> {
  const { rooms } = req.query as unknown as { rooms: string[] };
  res.status(200).json(await getRoomMedia(rooms));
}

/** Live availability and price of one room type. */
export async function roomCheck(req: Request, res: Response): Promise<void> {
  if (!req.user!.agencyId) throw ApiError.forbidden('Only agency users can search');
  const q = req.query as unknown as Parameters<typeof catalogService.checkRoom>[0];
  res.status(200).json(await catalogService.checkRoom(q, req.user!.agencyId));
}

/** Admin read-through of CRS rates/restrictions for a resort + date range. */
export async function axisRates(req: Request, res: Response): Promise<void> {
  const { resortId, checkIn, checkOut } = req.query as { resortId?: string; checkIn: string; checkOut: string };
  res.status(200).json(await catalogService.getAxisRatesOverview(resortId, checkIn, checkOut));
}

/** Admin: the rate card, with every season's prices. */
export async function rateCard(req: Request, res: Response): Promise<void> {
  const { resortId, date } = req.query as { resortId?: string; date: string };
  res.status(200).json(await catalogService.getRateCard(resortId, date));
}

const actorOf = (req: Request) => ({ actorId: req.user!.id, actorRole: req.user!.role });

/** Photos are kept in this portal only; nothing is sent to the inventory source. */
export async function addImage(req: Request, res: Response): Promise<void> {
  if (!req.file) throw ApiError.badRequest('Choose a photo to upload');
  const { resortId, roomTypeId } = req.body as { resortId: string; roomTypeId?: string };
  res.status(201).json(await catalogImages.addImage({ resortId, roomTypeId, buffer: req.file.buffer }, actorOf(req)));
}

export async function makeCover(req: Request, res: Response): Promise<void> {
  await catalogImages.makeCover(req.params.id, actorOf(req));
  res.status(204).end();
}

export async function deleteImage(req: Request, res: Response): Promise<void> {
  await catalogImages.deleteImage(req.params.id, actorOf(req));
  res.status(204).end();
}

/** Room types and rooms added in this portal; nothing is sent to the sheet or the inventory source. */
export async function addRoomType(req: Request, res: Response): Promise<void> {
  await roomAdditions.addRoomType(req.body as roomAdditions.NewRoomType, actorOf(req));
  res.status(201).end();
}

export async function removeRoomType(req: Request, res: Response): Promise<void> {
  await roomAdditions.removeRoomType(req.params.id, actorOf(req));
  await seasonPlan.forgetRoomType(req.params.id, actorOf(req));
  res.status(204).end();
}

export async function addRooms(req: Request, res: Response): Promise<void> {
  await roomAdditions.addRooms(req.body as roomAdditions.NewRooms, actorOf(req));
  res.status(201).end();
}

export async function addRoomPhoto(req: Request, res: Response): Promise<void> {
  if (!req.file) throw ApiError.badRequest('Choose a photo to upload');
  const { roomTypeId, codes } = req.body as { roomTypeId: string; codes: string[] };
  await savePhoto({ roomTypeId, codes, buffer: req.file.buffer }, actorOf(req));
  res.status(201).end();
}

export async function startRoomVideo(req: Request, res: Response): Promise<void> {
  res.status(201).json(await startUpload(req.body as Parameters<typeof startUpload>[0]));
}

export async function addRoomVideo(req: Request, res: Response): Promise<void> {
  await saveRoomVideo(req.body as Parameters<typeof saveRoomVideo>[0], actorOf(req));
  res.status(201).end();
}

export async function setRoomFacts(req: Request, res: Response): Promise<void> {
  await roomAdditions.setRoomFacts((req.body as { rooms: Parameters<typeof roomAdditions.setRoomFacts>[0] }).rooms, actorOf(req));
  res.status(204).end();
}

export async function removeRoom(req: Request, res: Response): Promise<void> {
  await roomAdditions.removeRoom(req.params.id, actorOf(req));
  res.status(204).end();
}

/** Season dates and prices, kept in this portal only. */
export async function addSeasonDates(req: Request, res: Response): Promise<void> {
  const { resortId, ...input } = req.body as seasonPlan.NewSeasonDates & { resortId: string };
  await seasonPlan.addSeasonDates(resortId, input, actorOf(req));
  res.status(201).end();
}

export async function editSeason(req: Request, res: Response): Promise<void> {
  const { resortId, ...input } = req.body as seasonPlan.SeasonEdit & { resortId: string };
  await seasonPlan.editSeason(resortId, req.params.id, input, actorOf(req));
  res.status(204).end();
}

export async function removeSeason(req: Request, res: Response): Promise<void> {
  await seasonPlan.removeSeason(req.query.resortId as string, req.params.id, actorOf(req));
  res.status(204).end();
}

export async function setSeasonPrices(req: Request, res: Response): Promise<void> {
  await seasonPlan.setSeasonPrices(req.body as seasonPlan.SeasonPrices, actorOf(req));
  res.status(204).end();
}

/** The texts and map link of a property, kept in this portal only. */
export async function editProperty(req: Request, res: Response): Promise<void> {
  await propertyDetails.setPropertyDetails(req.params.id, req.body as propertyDetails.PropertyTexts, actorOf(req));
  res.status(204).end();
}

/** Videos go from the browser straight to storage: they are too big for a request to this API. */
export async function startVideo(req: Request, res: Response): Promise<void> {
  const { contentType } = req.body as { contentType: VideoType };
  res.status(201).json(await propertyDetails.startVideo(req.params.id, contentType));
}

export async function addVideo(req: Request, res: Response): Promise<void> {
  await propertyDetails.addVideo(req.params.id, (req.body as { video: string }).video, actorOf(req));
  res.status(201).end();
}

export async function deleteVideo(req: Request, res: Response): Promise<void> {
  await propertyDetails.deleteVideo(req.params.id, req.params.video, actorOf(req));
  res.status(204).end();
}

/** Admin read-only catalog of CRS resorts + room types. */
export async function adminCatalog(_req: Request, res: Response): Promise<void> {
  res.status(200).json(await catalogService.getAdminCatalog());
}

/** The properties for the public landing page. Needs no sign-in and carries no prices. */
export async function showcase(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'public, max-age=300');
  res.status(200).json({ properties: await catalogService.getShowcase() });
}
