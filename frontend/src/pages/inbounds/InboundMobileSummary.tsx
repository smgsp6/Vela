import { useTranslation } from 'react-i18next';
import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import { SizeFormatter } from '@/utils';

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
      <TrafficBreakdown download={down} upload={up} />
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
