import { z } from 'zod';

import { ActiveInboundsByNodeSchema, OnlineByNodeSchema } from '@/schemas/client';
import { HttpUtil } from '@/utils';
import { parseMsg } from '@/utils/zodValidate';

export async function fetchOnlineClientsByGuid(): Promise<Record<string, string[]>> {
  const msg = await HttpUtil.post('/panel/api/clients/onlinesByGuid', undefined, { silent: true });
  if (!msg?.success) throw new Error(msg?.msg || 'Failed to fetch onlinesByGuid');
  return parseMsg(msg, OnlineByNodeSchema, 'clients/onlinesByGuid').obj ?? {};
}

export async function fetchActiveInboundsByNode(): Promise<Record<string, string[]>> {
  const msg = await HttpUtil.post('/panel/api/clients/activeInbounds', undefined, { silent: true });
  if (!msg?.success) throw new Error(msg?.msg || 'Failed to fetch activeInbounds');
  return parseMsg(msg, ActiveInboundsByNodeSchema, 'clients/activeInbounds').obj ?? {};
}

const liveNodesSchema = z.object({
  nodes: z.record(z.string(), z.object({
    reachable: z.boolean(),
    online: z.array(z.string()).optional(),
    active: z.array(z.string()).nullish(),
  })),
  speeds: z.array(z.object({
    email: z.string(), up: z.number().nonnegative(), down: z.number().nonnegative(),
  })),
});

export async function fetchLiveNodes(signal: AbortSignal) {
  const msg = await HttpUtil.get('/panel/api/clients/liveNodes', undefined, { signal, silent: true });
  if (!msg.success) throw new Error(msg.msg || 'Failed to fetch live nodes');
  return liveNodesSchema.safeParse(msg.obj).data ?? null;
}
