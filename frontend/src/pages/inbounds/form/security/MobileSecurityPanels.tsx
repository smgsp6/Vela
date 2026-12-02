import { ControlOutlined, KeyOutlined, RightOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const form = 'pages.inbounds.form';
const mobile = 'pages.inbounds.form.mobileSecurity';

const pages = {
  tls: [
    { key: 'certificates', label: 'certificate', hint: 'certificateHint', icon: SafetyCertificateOutlined },
    { key: 'handshake', label: `${mobile}.handshake`, hint: 'handshakeHint', icon: ControlOutlined },
    { key: 'peer', label: `${mobile}.peer`, hint: 'peerHint', icon: SafetyCertificateOutlined },
    { key: 'ech', label: 'ECH', hint: 'echHint', icon: KeyOutlined },
  ],
  reality: [
    { key: 'keys', label: `${mobile}.keys`, hint: 'keysHint', icon: KeyOutlined },
    { key: 'reality-options', label: `${mobile}.realityOptions`, hint: 'realityOptionsHint', icon: ControlOutlined },
    { key: 'fallback-limits', label: `${form}.limitFallback`, hint: 'limitsHint', icon: ControlOutlined },
    { key: 'watch', label: 'pages.inbounds.realityWatch.title', hint: 'watchHint', icon: SafetyCertificateOutlined },
  ],
};

export type SecurityNavigation = {
  active?: string;
  onOpen: (key: string) => void;
};

export function securityPageLabel(mode: string, key?: string) {
  if (mode === 'tls' || mode === 'reality') return pages[mode].find((page) => page.key === key)?.label;
}

export default function MobileSecurityPanels({
  mode, navigation, primary, panels, saving,
}: {
  mode: keyof typeof pages;
  navigation: SecurityNavigation;
  primary: ReactNode;
  panels: Record<string, ReactNode>;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const { active, onOpen } = navigation;
  return (
    <>
      <div hidden={Boolean(active)}>{primary}</div>
      {!active && <div className="vela-protocol-directory">
        {pages[mode].map(({ key, label, hint, icon: Icon }) => (
          <button key={key} type="button" data-security-link={key} disabled={saving} onClick={() => onOpen(key)}>
            <span className="vela-basic-setting-icon" aria-hidden><Icon /></span>
            <span className="vela-basic-setting-label">
              <span>{t(label)}</span>
              <span className="vela-basic-setting-value">{t(`${mobile}.${hint}`)}</span>
            </span>
            <RightOutlined aria-hidden />
          </button>
        ))}
      </div>}
      {pages[mode].map(({ key }) => (
        <div key={key} data-security-detail={key} hidden={active !== key}>{panels[key]}</div>
      ))}
    </>
  );
}
