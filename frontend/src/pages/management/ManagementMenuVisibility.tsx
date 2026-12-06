import { DownOutlined, EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { OPTIONAL_MENU_PATHS, useMenuVisibility } from '@/hooks/useMenuVisibility';
import { PANEL_ROUTES } from '@/routes/panelRoutes';

const optionalRoutes = PANEL_ROUTES.filter(({ path }) => OPTIONAL_MENU_PATHS.has(path));

export default function ManagementMenuVisibility() {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const { preference, updatePreference } = useMenuVisibility();
  const visibleRoutes = optionalRoutes.filter(({ desktopOnly }) => !(isMobile && desktopOnly));

  function toggleEntry(path: string) {
    const selected = preference.selected.includes(path)
      ? preference.selected.filter((item) => item !== path)
      : [...preference.selected, path];
    updatePreference({ enabled: preference.enabled && selected.length > 0, selected });
  }

  return (
    <section id="menu-visibility" className="vela-management-card vela-menu-visibility"
      aria-label={t('appearance.menuVisibility')}>
      <button type="button" role="switch" aria-checked={preference.enabled}
        className="vela-management-row vela-menu-visibility-switch"
        disabled={preference.selected.length === 0}
        onClick={() => updatePreference({ ...preference, enabled: !preference.enabled })}>
        <EyeInvisibleOutlined className="vela-management-icon" aria-hidden />
        <span>{t('appearance.hideSelectedMenuEntries')}</span>
        <span className="vela-preference-switch" aria-hidden />
      </button>
      <details className="vela-menu-visibility-choices">
        <summary className="vela-management-row">
          <EyeOutlined className="vela-management-icon" aria-hidden />
          <span>{t('appearance.chooseHiddenMenuEntries')}</span>
          <DownOutlined className="vela-management-chevron" aria-hidden />
        </summary>
        <p>{t('appearance.menuVisibilityDeviceHint')}</p>
        {visibleRoutes.map(({ path, titleKey }) => (
          <label className="vela-menu-visibility-choice" key={path}>
            <span>{t(titleKey)}</span>
            <input type="checkbox" checked={preference.selected.includes(path)}
              onChange={() => toggleEntry(path)} />
          </label>
        ))}
      </details>
    </section>
  );
}
