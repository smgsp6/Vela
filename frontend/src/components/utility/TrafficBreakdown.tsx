import { useTranslation } from 'react-i18next';
import { SizeFormatter } from '@/utils';
import TrafficAmount from './TrafficAmount';
import './TrafficBreakdown.css';

interface TrafficBreakdownProps {
  download: number;
  upload: number;
  speed?: { down: number; up: number };
}

export default function TrafficBreakdown({ download, upload, speed }: TrafficBreakdownProps) {
  const { t } = useTranslation();
  const columns = [
    { direction: 'download', total: download, rate: speed?.down },
    { direction: 'upload', total: upload, rate: speed?.up },
  ] as const;

  return (
    <dl className="vela-traffic-breakdown">
      {columns.map(({ direction, total, rate }) => (
        <div key={direction} data-traffic-direction={direction}>
          <dt>{t(`pages.clients.${direction}`)}</dt>
          <dd><TrafficAmount direction={direction}>{SizeFormatter.sizeFormat(total)}</TrafficAmount></dd>
          {rate !== undefined && (
            <dd className="vela-traffic-live">
              <small>{t('pages.clients.liveSpeed')}</small>
              <TrafficAmount direction={direction}>{SizeFormatter.speedFormat(rate)}</TrafficAmount>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
