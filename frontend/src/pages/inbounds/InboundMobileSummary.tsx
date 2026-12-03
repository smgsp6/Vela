import { useTranslation } from 'react-i18next';
import TrafficAmount from '@/components/utility/TrafficAmount';
import { SizeFormatter } from '@/utils';

export function InboundTrafficPair({
  down, up, speed,
}: { down: number; up: number; speed?: { down: number; up: number } }) {
  const { t } = useTranslation();
  return (
    <dl className="vela-inbound-summary-pair">
      <div className="vela-inbound-summary-metric">
        <dt>{t('appearance.download')}</dt>
        <dd><TrafficAmount direction="download">{SizeFormatter.sizeFormat(down)}</TrafficAmount></dd>
        {speed && <dd className="vela-inbound-summary-rate">
          <TrafficAmount direction="download">{SizeFormatter.speedFormat(speed.down)}</TrafficAmount>
        </dd>}
      </div>
      <div className="vela-inbound-summary-metric">
        <dt>{t('appearance.upload')}</dt>
        <dd><TrafficAmount direction="upload">{SizeFormatter.sizeFormat(up)}</TrafficAmount></dd>
        {speed && <dd className="vela-inbound-summary-rate">
          <TrafficAmount direction="upload">{SizeFormatter.speedFormat(speed.up)}</TrafficAmount>
        </dd>}
      </div>
    </dl>
  );
}

export default function InboundMobileSummary({
  count,
  down,
  up,
}: {
  count: number;
  down: number;
  up: number;
}) {
  const { t } = useTranslation();
  return (
    <div className="vela-inbound-summary">
      <InboundTrafficPair down={down} up={up} />
      <dl className="vela-inbound-summary-meta">
        <div>
          <dt>{t('pages.inbounds.inboundCount')}</dt>
          <dd>{count}</dd>
        </div>
        <div>
          <dt>{t('pages.inbounds.totalUsage')}</dt>
          <dd>{SizeFormatter.sizeFormat(down + up)}</dd>
        </div>
      </dl>
    </div>
  );
}
