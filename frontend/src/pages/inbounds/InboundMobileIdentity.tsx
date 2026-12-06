import { COUNTRY_FLAG_RE } from '@/lib/inbounds/label';

export default function InboundMobileIdentity({ name, protocol, port }: {
  name: string;
  protocol: string;
  port: number;
}) {
  const match = name.match(COUNTRY_FLAG_RE);
  const flag = match?.index === 0 ? match[0] : '';
  const title = name.slice(flag.length).trimStart();

  return (
    <span className="vela-inbound-phone-name-copy" data-has-flag={Boolean(flag) || undefined}>
      {flag && <span className="vela-inbound-phone-flag">{flag}</span>}
      <strong title={name}>{title}</strong>
      <small>
        <span className="vela-inbound-phone-protocol" title={protocol}>{protocol.toUpperCase()}</span>
        <span className="vela-inline-divider" aria-hidden>·</span>
        <span>{port}</span>
      </small>
    </span>
  );
}
