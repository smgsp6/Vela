import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RightOutlined } from '@ant-design/icons';
import {
  ambientColors,
  getAmbientPreference,
  setAmbientPreference,
  type AmbientPreference,
} from './ambientPreference';
import './PanelAppearance.css';

interface PanelAppearanceProps {
  theme: string;
  onThemeChange: () => void;
}

export default function PanelAppearance({ theme, onThemeChange }: PanelAppearanceProps) {
  const { t } = useTranslation();
  const [preference, setPreference] = useState(getAmbientPreference);

  function change(patch: Partial<AmbientPreference>) {
    const next = { ...preference, ...patch };
    setAmbientPreference(next);
    setPreference(next);
  }

  return (
    <section className="vela-appearance" aria-label={t('appearance.title')}>
      <button type="button" className="vela-appearance-row" onClick={onThemeChange}>
        <span>{t('menu.theme')}</span>
        <span className="vela-appearance-mode">
          {theme}
          <RightOutlined aria-hidden />
        </span>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={preference.enabled}
        aria-label={t('appearance.ambient')}
        className="vela-appearance-row vela-ambient-toggle"
        onClick={() => change({ enabled: !preference.enabled })}
      >
        <span>{t('appearance.ambient')}</span>
        <span className="vela-ambient-rail" aria-hidden />
      </button>
      <div role="group" aria-label={t('appearance.color')} className="vela-ambient-colors">
        {ambientColors.map((color) => (
          <button
            key={color}
            type="button"
            className="vela-ambient-swatch"
            data-color={color}
            aria-pressed={color === preference.color}
            onClick={() => change({ color })}
          >
            <span aria-hidden />
            {t(`appearance.colors.${color}`)}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t('appearance.motion')} className="vela-ambient-motion">
        {(['steady', 'breath'] as const).map((motion) => (
          <button
            key={motion}
            type="button"
            aria-pressed={motion === preference.motion}
            onClick={() => change({ motion })}
          >
            {t(`appearance.${motion}`)}
          </button>
        ))}
      </div>
    </section>
  );
}
