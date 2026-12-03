import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Card } from 'antd';
import TrafficAmount from '@/components/utility/TrafficAmount';

import { SizeFormatter } from '@/utils';
import { Sparkline } from '@/components/viz';
import type { Status } from '@/models/status';
import { mean, peak } from './useOverviewHistory';
import OverviewRangeSelect from './OverviewRangeSelect';
import type { OverviewRange } from './OverviewRangeSelect';

interface ThroughputCardProps {
  status: Status;
  up: number[];
  down: number[];
  labels: string[];
  isMobile: boolean;
  range: OverviewRange;
  onRangeChange: (range: OverviewRange) => void;
}

const DOWNLOAD_COLOR = 'var(--vi-download)';
const UPLOAD_COLOR = 'var(--vi-upload)';

export default function ThroughputCard({
  status,
  up,
  down,
  labels,
  isMobile,
  range,
  onRangeChange,
}: ThroughputCardProps) {
  const { t } = useTranslation();
  const available = status.metricAvailable('netTraffic');

  const referenceLines = useMemo(
    () => [
      { y: status.netIO.down, color: DOWNLOAD_COLOR, dash: '2 4' },
      { y: status.netIO.up, color: UPLOAD_COLOR, dash: '2 4' },
    ],
    [status.netIO.up, status.netIO.down],
  );

  return (
    <Card
      hoverable
      className={`ov-wide-card ov-throughput${isMobile ? ' ov-phone-network' : ''}`}
      styles={{ body: { padding: 0 } }}
    >
      {!available && (
        <Alert
          type="warning"
          showIcon
          title={t('pages.settings.networkTrafficUnavailable')}
          description={status.networkInterface?.error}
        />
      )}
      {!isMobile && status.networkInterface?.name && available && (
        <div className="ov-sub" style={{ padding: '8px 16px 0' }}>
          {status.networkInterface.name}
        </div>
      )}
      <div className="ov-wide-head">
        <div>
          <div className="ov-kicker">{t('pages.index.overallSpeed')}</div>
          <div className="ov-sub">
            {isMobile
              ? available
                ? status.networkInterface?.name
                : ''
              : `${t('pages.index.throughputSub')} · ${t('pages.index.peak')} ${SizeFormatter.speedFormat(peak(down))}`}
          </div>
        </div>
        <div className="ov-wide-legend">
          <div className="ov-legend-label" data-direction="download">
            {t('pages.index.download')}
            <span className="ov-legend-num">
              <TrafficAmount direction="download">{available ? SizeFormatter.speedFormat(status.netIO.down) : '—'}</TrafficAmount>
            </span>
          </div>
          <div className="ov-legend-label" data-direction="upload">
            {t('pages.index.upload')}
            <span className="ov-legend-num">
              <TrafficAmount direction="upload">{available ? SizeFormatter.speedFormat(status.netIO.up) : '—'}</TrafficAmount>
            </span>
          </div>
        </div>
      </div>

      <div className="ov-range-toolbar">
        <OverviewRangeSelect value={range} onChange={onRangeChange} />
      </div>
      <div className="ov-wide-chart">
        <Sparkline
          data={available ? down : []}
          data2={available ? up : []}
          labels={labels}
          height={isMobile ? 140 : 186}
          strokeWidth={1.75}
          fillOpacity={0.24}
          showTooltip
          showLegend={false}
          valueMax={null}
          stroke={DOWNLOAD_COLOR}
          stroke2={UPLOAD_COLOR}
          name1={t('pages.index.download')}
          name2={t('pages.index.upload')}
          yFormatter={SizeFormatter.speedFormat}
          referenceLines={referenceLines}
        />
      </div>

      <div className="ov-wide-foot">
        <div>
          <div className="ov-kicker">{t('pages.index.received')}</div>
          <div className="ov-foot-value">
            <TrafficAmount direction="download">{available ? SizeFormatter.sizeFormat(status.netTraffic.recv) : '—'}</TrafficAmount>
          </div>
        </div>
        <span className="ov-foot-sep" />
        <div>
          <div className="ov-kicker">{t('pages.index.sent')}</div>
          <div className="ov-foot-value">
            <TrafficAmount direction="upload">{available ? SizeFormatter.sizeFormat(status.netTraffic.sent) : '—'}</TrafficAmount>
          </div>
        </div>
        <span className="ov-foot-sep" />
        <div>
          <div className="ov-kicker">{t('pages.index.avgWindow')}</div>
          <div className="ov-foot-value">
            <span className="ov-foot-part">
              <TrafficAmount direction="download">{SizeFormatter.speedFormat(mean(down))}</TrafficAmount>
            </span>{' '}
            <span className="ov-foot-part">
              <TrafficAmount direction="upload">{SizeFormatter.speedFormat(mean(up))}</TrafficAmount>
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
