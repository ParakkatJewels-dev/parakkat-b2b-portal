import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getWhatsAppShare, getWhatsAppStatus, shareOnWhatsApp, type ShareItem } from '../api/whatsapp.api';
import { showToast } from '../lib/alerts';
import { useAuthStore } from '../store/authStore';
import type { ShareTarget } from './sharedRoom';

/** How long to wait for delivery reports. A phone that is off can take days. */
const FOLLOW_MS = 2 * 60_000;

/** Sends a room from the resort's own WhatsApp Business number, and follows each message. Admins only. */
export function useWhatsAppShare(target: ShareTarget) {
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((s) => s.user?.role) === 'ADMIN';
  const status = useQuery({ queryKey: ['whatsapp-status'], queryFn: getWhatsAppStatus, enabled: isAdmin, staleTime: 60_000 });
  const [share, setShare] = useState<{ id: string; startedAt: number } | null>(null);

  // Two clicks in the same moment both come before the button is switched off.
  const busy = useRef(false);

  const sending = useMutation({
    mutationFn: ({ id, to, mediaIds }: { id: string; to: string; mediaIds: string[] }) =>
      shareOnWhatsApp({ ...target, shareId: id, to, mediaIds, clientAgreed: true }),
    // These also run when the window was closed in the meantime.
    onSuccess: async (items, { id }) => {
      await queryClient.cancelQueries({ queryKey: ['whatsapp-share', id] });
      queryClient.setQueryData(['whatsapp-share', id], items);
      const failed = items.filter((i) => i.state === 'failed').length;
      void (failed ? showToast('warning', `${failed} of ${items.length} WhatsApp messages were not sent`) : showToast('success', 'Sent on WhatsApp'));
    },
    onError: (err, { id }) => {
      // With an answer from the server nothing was sent. Without one the sending may still be going on.
      if ((err as { response?: unknown }).response) setShare((s) => (s?.id === id ? null : s));
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  const progress = useQuery({
    queryKey: ['whatsapp-share', share?.id],
    queryFn: () => getWhatsAppShare(share!.id),
    enabled: !!share,
    retry: false, // not there yet in the first moment; asked again below
    refetchOnWindowFocus: false,
    refetchInterval: ({ state: { data } }) => {
      if (sending.isPending) return 1500;
      if (!share || Date.now() - share.startedAt > FOLLOW_MS) return false;
      const open = (i: ShareItem) => i.state === 'waiting' || (i.state === 'sent' && !!status.data?.reportsDelivery);
      return !data || data.some(open) ? 3000 : false;
    },
  });

  const response = (sending.error as { response?: { status?: number; data?: { message?: string } } } | null)?.response;
  return {
    isAdmin,
    checking: isAdmin && status.isPending,
    ready: !!status.data?.ready,
    send: (to: string, mediaIds: string[]) => {
      if (busy.current) return;
      busy.current = true;
      const id = crypto.randomUUID();
      setShare({ id, startedAt: Date.now() });
      sending.mutate({ id, to, mediaIds });
    },
    started: !!share,
    sending: sending.isPending,
    items: share ? (progress.data ?? []) : [],
    problem: !sending.isError
      ? null
      : response
        ? ((response.status === 500 ? undefined : response.data?.message) ?? 'Nothing was sent. Please try again.')
        : 'The connection was lost. Check the chat before sending again.',
  };
}
