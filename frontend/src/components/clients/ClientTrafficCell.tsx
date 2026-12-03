import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import TrafficAmount from '@/components/utility/TrafficAmount';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, Progress } from 'antd';

import InfinityIcon from '@/components/ui/InfinityIcon';
import { useTheme } from '@/hooks/useTheme';
import { computeTrafficDisplay } from '@/lib/clients/traffic-display';
import { SizeFormatter } from '@/utils';
import './ClientTrafficCell.css';

export interface ClientTrafficCellProps {
  up?: number;
  down?: number;
  total?: number;
  enabled?: boolean;
  trafficDiff?: number;
  compact?: boolean;
  speed?: { up: number; down: number };
}

// Traffic counters update independently of the rest of the client record.
const ClientTrafficCell = memo(function ClientTrafficCell({
  up = 0,
  down = 0,
  total = 0,
  enabled = true,
  trafficDiff = 0,
  compact = false,
  speed,
}: ClientTrafficCellProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();

  const display = useMemo(
    () => computeTrafficDisplay({ up, down, total, enabled, trafficDiff }, isDark),
    [up, down, total, enabled, trafficDiff, isDark],
  );
  const used = SizeFormatter.sizeFormat(display.used);
  const limit = SizeFormatter.sizeFormat(total);

  if (compact) {
    return (
      <div className="vela-client-usage-card">
        <div className="vela-client-usage-summary">
          <span>{t('pages.clients.trafficUsed')} {used}{display.isUnlimited ? '' : ` / ${limit}`}</span>
          <span>{display.isUnlimited ? t('subscription.unlimited')
            : `${t('remained')} ${SizeFormatter.sizeFormat(display.remaining)}`}</span>
        </div>
        {!display.isUnlimited && (
          <Progress className="client-traffic-cell-bar" aria-label={`${used} / ${limit}`}
            percent={display.percent} showInfo={false} strokeColor={display.strokeColor}
            status={display.status} size={[-1, 3]} />
        )}
        <TrafficBreakdown download={down} upload={up} speed={speed} />
      </div>
    );
  }

  const popover = (
    <table className="client-traffic-popover">
      <tbody>
        <tr>
          <td><TrafficAmount direction="download">{SizeFormatter.sizeFormat(down)}</TrafficAmount></td>
          <td><TrafficAmount direction="upload">{SizeFormatter.sizeFormat(up)}</TrafficAmount></td>
        </tr>
        {!display.isUnlimited && (
          <tr>
            <td>{t('remained')}</td>
            <td>{SizeFormatter.sizeFormat(display.remaining)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );

  const rootClass = [
    'client-traffic-cell',
    display.isUnlimited ? 'is-unlimited' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const progress = (
    <>
      <span className="client-traffic-cell-used">{used}</span>
      <Progress
        className="client-traffic-cell-bar"
        aria-label={`${used} / ${display.isUnlimited ? t('subscription.unlimited') : limit}`}
        percent={display.percent}
        showInfo={false}
        strokeColor={display.strokeColor}
        status={display.status}
        size={display.isUnlimited ? [-1, 2] : 'medium'}
      />
      <span className="client-traffic-cell-limit">
        {display.isUnlimited ? (
          <span
            className="client-traffic-cell-infinity"
            role="img"
            aria-label={t('subscription.unlimited')}
          >
            <InfinityIcon />
          </span>
        ) : (
          limit
        )}
      </span>
    </>
  );
  return (
    <Popover content={popover} trigger={['hover', 'click']} placement="top">
      <div className={rootClass}>{progress}</div>
    </Popover>
  );
});

export default ClientTrafficCell;
