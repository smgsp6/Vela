import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface TrafficAmountProps {
  direction: 'download' | 'upload';
  children: ReactNode;
}

export default function TrafficAmount({ direction, children }: TrafficAmountProps) {
  const { t } = useTranslation();

  return (
    <bdi className="traffic-amount" data-direction={direction}>
      <span role="img" aria-label={t(`pages.clients.${direction}`)}>
        {direction === 'download' ? '↓' : '↑'}
      </span>{' '}
      {children}
    </bdi>
  );
}

export function TrafficInlinePair({ download, upload }: { download: ReactNode; upload: ReactNode }) {
  return (
    <span className="traffic-inline-pair">
      <TrafficAmount direction="download">{download}</TrafficAmount>
      <span aria-hidden>/</span>
      <TrafficAmount direction="upload">{upload}</TrafficAmount>
    </span>
  );
}
