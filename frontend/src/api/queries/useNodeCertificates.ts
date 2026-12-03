import { useQuery } from '@tanstack/react-query';
import { HttpUtil } from '@/utils';

interface NodeCertificate {
  domain: string;
  path?: string;
  expiresAt?: string;
  state: string;
  method?: 'http-01' | 'dns-01';
  issuer?: string;
  updatedAt?: string;
}

export function nodeCertificatesEndpoint(nodeId?: number | null) {
  const path = '/panel/api/server/nodeCertificates';
  return nodeId ? `${path}?nodeId=${nodeId}` : path;
}

export function useNodeCertificates(nodeId?: number | null, enabled = true) {
  return useQuery({
    queryKey: ['server', 'nodeCertificates', nodeId || 0],
    enabled,
    refetchInterval: (query) =>
      query.state.data?.some((entry) => entry.state === 'issuing') ? 4000 : false,
    queryFn: async () => {
      const msg = await HttpUtil.get<NodeCertificate[]>(
        nodeCertificatesEndpoint(nodeId),
        undefined,
        {
          silent: true,
        },
      );
      if (!msg?.success || !Array.isArray(msg.obj)) {
        throw new Error(msg?.msg || 'Could not load node certificates');
      }
      return msg.obj;
    },
    retry: false,
  });
}
