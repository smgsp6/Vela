import type { ReactNode } from 'react';
import { RightOutlined } from '@ant-design/icons';

export function MobileInboundOperationGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="vela-inbound-operation-group">
      {title && <h2>{title}</h2>}
      <div className="vela-inbound-operation-links">{children}</div>
    </section>
  );
}

export function MobileInboundOperationRow({
  label,
  detail,
  icon,
  onClick,
  opensPage = true,
  danger = false,
}: {
  label: ReactNode;
  detail?: ReactNode;
  icon: ReactNode;
  onClick: () => void;
  opensPage?: boolean;
  danger?: boolean;
}) {
  return (
    <button type="button" data-danger={danger || undefined} onClick={onClick}>
      <span className="vela-inbound-operation-icon" aria-hidden>{icon}</span>
      <span className="vela-inbound-operation-copy">
        <span>{label}</span>
        {detail && <small>{detail}</small>}
      </span>
      {opensPage && <RightOutlined aria-hidden />}
    </button>
  );
}
