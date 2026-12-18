import type { Request, Response } from 'express';
import { ApiError } from '../../utils/apiError';
import * as catalogService from './catalog.service';
import * as catalogImages from './catalogImages.service';

export async function resorts(_req: Request, res: Response): Promise<void> {
  res.status(200).json({ resorts: await catalogService.listResorts() });
}

/** Dateless room-catalog browse (room-first flow). */
export async function browse(req: Request, res: Response): Promise<void> {
  if (!req.user!.agencyId) throw ApiError.forbidden('Only agency users can browse');
  res.status(200).json({ rooms: await catalogService.browseRooms(req.user!.agencyId) });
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
  const roomTypes = await catalogService.searchAvailability(q, req.user!.agencyId);
  res.status(200).json({ roomTypes });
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

/** Admin read-only catalog of CRS resorts + room types. */
export async function adminCatalog(_req: Request, res: Response): Promise<void> {
  res.status(200).json(await catalogService.getAdminCatalog());
}
