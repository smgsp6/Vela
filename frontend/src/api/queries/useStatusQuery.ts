import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { HttpUtil } from '@/utils';
import { parseMsg } from '@/utils/zodValidate';
import { Status } from '@/models/status';
import { OverviewResourcesSchema, StatusSchema } from '@/schemas/status';
import { keys } from '@/api/queryKeys';

const POLL_INTERVAL_MS = 2000;

async function fetchStatus(): Promise<Status> {
  const msg = await HttpUtil.get('/panel/api/server/status', undefined, { silent: true });
  if (!msg?.success) throw new Error(msg?.msg || 'Failed to fetch status');
  const validated = parseMsg(msg, StatusSchema, 'server/status');
  return new Status(validated.obj);
}

export function useStatusQuery() {
  const query = useQuery({
    queryKey: keys.server.status(),
    queryFn: fetchStatus,
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });

  const status = useMemo(() => query.data ?? new Status(), [query.data]);
  const refresh = async () => {
    await query.refetch();
  };

  return {
    status,
    sampledAt: query.dataUpdatedAt,
    fetched: query.data !== undefined || query.isError,
    fetchError: query.isLoadingError ? query.error.message : '',
    refresh,
  };
}

export function useOverviewResourcesQuery(enabled: boolean) {
  return useQuery({
    queryKey: keys.server.overviewResources(),
    queryFn: async () => {
      const msg = await HttpUtil.get('/panel/api/server/overviewResources', undefined, {
        silent: true,
      });
      if (!msg?.success) throw new Error(msg?.msg || 'Failed to fetch overview resources');
      const { obj } = parseMsg(msg, OverviewResourcesSchema, 'server/overviewResources');
      return new Status(obj);
    },
    enabled,
    refetchInterval: 1000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}
