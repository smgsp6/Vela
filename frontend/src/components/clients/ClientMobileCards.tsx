import type { ReactNode } from 'react';
import { CopyOutlined, RightOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import TrafficAmount from '@/components/utility/TrafficAmount';
import { COUNTRY_FLAG_RE } from '@/lib/inbounds/label';
import { SizeFormatter } from '@/utils';
import './ClientMobileCards.css';

export function ClientMobileGroup({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="vela-client-mobile-group">
      {title && <h2>{title}</h2>}
      <div className="vela-client-mobile-card">{children}</div>
    </section>
  );
}

export function ClientMobileValue({
  label,
  children,
  onCopy,
}: {
  label: string;
  children: ReactNode;
  onCopy?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="vela-client-mobile-value">
      <span>{label}</span>
      <div>{children}</div>
      {onCopy && (
        <button type="button" aria-label={`${t('copy')} ${label}`} onClick={onCopy}>
          <CopyOutlined aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ClientMobileEntry({
  children,
  detail,
  icon,
  endIcon,
  pressed,
  onClick,
  disabled,
  danger = false,
  section,
  next = true,
}: {
  children: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  endIcon?: ReactNode;
  pressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  section?: string;
  next?: boolean;
}) {
  const flagMatch = !icon && typeof children === 'string' ? children.match(COUNTRY_FLAG_RE) : null;
  const flag = flagMatch?.index === 0 ? flagMatch[0] : '';
  const label = flag && typeof children === 'string' ? children.slice(flag.length).trimStart() : children;
  return (
    <button
      type="button"
      className="vela-client-mobile-entry"
      data-danger={danger || undefined}
      data-client-section={section}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {icon && (
        <span className="vela-client-mobile-entry-icon" aria-hidden>
          {icon}
        </span>
      )}
      {flag && <span className="vela-client-mobile-entry-icon">{flag}</span>}
      <span className="vela-client-mobile-entry-label">
        <span>{label}</span>
        {detail && <small>{detail}</small>}
      </span>
      {next && <RightOutlined aria-hidden className="vela-client-mobile-chevron" />}
      {endIcon && <span className="vela-client-mobile-entry-icon" aria-hidden>{endIcon}</span>}
    </button>
  );
}

export function ClientMobileTraffic({
  download, upload, speed,
}: { download: number; upload: number; speed?: { down: number; up: number } }) {
  const { t } = useTranslation();
  return (
    <dl className="vela-client-mobile-traffic">
      <div>
        <dt>{t('pages.clients.download')}</dt>
        <dd>
          <TrafficAmount direction="download">{SizeFormatter.sizeFormat(download)}</TrafficAmount>
        </dd>
        {speed && <dd className="vela-client-mobile-rate">
          <small>{t('pages.clients.liveSpeed')}</small>
          <TrafficAmount direction="download">{SizeFormatter.speedFormat(speed.down)}</TrafficAmount>
        </dd>}
      </div>
      <div>
        <dt>{t('pages.clients.upload')}</dt>
        <dd>
          <TrafficAmount direction="upload">{SizeFormatter.sizeFormat(upload)}</TrafficAmount>
        </dd>
        {speed && <dd className="vela-client-mobile-rate">
          <small>{t('pages.clients.liveSpeed')}</small>
          <TrafficAmount direction="upload">{SizeFormatter.speedFormat(speed.up)}</TrafficAmount>
        </dd>}
      </div>
    </dl>
  );
}
