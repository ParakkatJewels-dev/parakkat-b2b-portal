import type { ShareTarget, SharedRoom } from '../shared/sharedRoom';
import { httpClient } from './httpClient';

/** What the guest will see of a room. */
export async function getSharedRoom(target: ShareTarget): Promise<SharedRoom> {
  return (await httpClient.get('/catalog/shared-room', { params: target })).data;
}
