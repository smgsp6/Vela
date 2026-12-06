import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { keys } from '@/api/queryKeys';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import { Sparkline } from '@/components/viz';
import { HttpUtil } from '@/utils';
import './NodeHistoryPanel.css';

const metrics = [
  { key: 'cpu', color: 'var(--vi-info)', rate: false },
  { key: 'mem', color: 'var(--vi-icon-security)', rate: false },
  { key: 'netDown', color: 'var(--vi-download)', rate: true },
  { key: 'netUp', color: 'var(--vi-upload)', rate: true },
] as const;

interface SeriesPoint {
  t: number;
  v: number;
}

async function fetchHistory(nodeId: number, metric: typeof metrics[number], bucket: number, signal: AbortSignal) {
  const result = await HttpUtil.get<SeriesPoint[]>(
    `/panel/api/nodes/history/${nodeId}/${metric.key}/${bucket}`, undefined, { signal, silent: true },
  );
  if (!result?.success || !Array.isArray(result.obj)) throw new Error('Failed to load node history');
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: bucket < 60 ? '2-digit' : undefined,
  });
  const data: number[] = [];
  const labels: string[] = [];
  for (const point of result.obj) {
    if (!Number.isFinite(point?.v) || !Number.isFinite(point.t) || point.t <= 0 || point.t > 8.64e12) continue;
    data.push(metric.rate ? Math.max(0, point.v / 1024) : Math.min(100, Math.max(0, point.v)));
    labels.push(clock.format(point.t * 1000));
  }
  return { data, labels };
}

const formatKbps = (value: number) => value.toLocaleString(undefined, {
  maximumFractionDigits: value > 0 && value < 0.1 ? 3 : 1,
});

export default function NodeHistoryPanel({ node, bucket = 30 }: { node: { id: number }; bucket?: number }) {
  const { t } = useTranslation();
  const results = useQueries({
    queries: metrics.map((metric) => ({
      queryKey: keys.nodes.history(node.id, metric.key, bucket),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchHistory(node.id, metric, bucket, signal),
      refetchInterval: 15_000,
      retry: false,
    })),
  });

  if (results.every((result) => result.isPending)) return <PanelLoading />;

  return (
    <div className="node-history-panel">
      {metrics.map((metric, index) => {
        const { data: series, isError, isPending, refetch } = results[index];
        const title = t(`pages.nodes.${metric.key}`);
        return (
          <ClientMobileGroup key={metric.key}>
            {series?.data.length ? (
              <div className="vela-node-history-series">
                <h2>{title}</h2>
                <Sparkline
                  data={series.data}
                  labels={series.labels}
                  height={120}
                  stroke={metric.color}
                  showGrid
                  showAxes
                  tickCountX={Math.min(series.data.length, 4)}
                  xAxisEndPadding={24}
                  maxPoints={series.data.length}
                  fillOpacity={0.18}
                  markerRadius={2.6}
                  showTooltip
                  valueMax={metric.rate ? null : undefined}
                  yFormatter={metric.rate ? formatKbps : undefined}
                />
              </div>
            ) : (
              <ClientMobileValue label={title}>
                {t(isError ? 'somethingWentWrong' : isPending ? 'loading' : 'noData')}
              </ClientMobileValue>
            )}
            {isError && <ClientMobileEntry next={false} onClick={() => void refetch()}>{t('refresh')}</ClientMobileEntry>}
          </ClientMobileGroup>
        );
      })}
    </div>
  );
}
