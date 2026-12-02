import '@/styles/vi.css';
import '@/styles/form-controls.css';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { theme as antdTheme } from 'antd';
import type { ThemeConfig } from 'antd';

export type ThemeMode = 'light' | 'dark';

const STORAGE_MODE = 'theme-mode';
// Written alongside `theme-mode` because older panel builds and third-party
// scripts still read the boolean.
const STORAGE_DARK = 'dark-mode';
const STORAGE_ULTRA = 'isUltraDarkThemeEnabled';
const SCHEME_QUERY = '(prefers-color-scheme: dark)';

function readBool(key: string, fallback: boolean): boolean {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  return raw === 'true';
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia(SCHEME_QUERY).matches;
  } catch {
    return false;
  }
}

function readMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_MODE);
    if (raw === 'light' || raw === 'dark') return raw;
    const dark = raw === 'system' ? systemPrefersDark() : readBool(STORAGE_DARK, true);
    return dark ? 'dark' : 'light';
  } catch {
    return 'dark';
  }
}

/** i18n key naming the current theme. */
export function themeModeKey(mode: ThemeMode): string {
  return mode === 'light' ? 'menu.themeLight' : 'menu.themeDark';
}

function applyDom(isDark: boolean) {
  const mode = isDark ? 'dark' : 'light';
  document.body.classList.remove('dark', 'light');
  document.body.classList.add(mode);
  document.documentElement.style.colorScheme = mode;
  document.documentElement.dataset.viTheme = mode;
  document.documentElement.removeAttribute('data-theme');
  const msg = document.getElementById('message');
  if (msg) {
    msg.classList.remove('dark', 'light');
    msg.classList.add(isDark ? 'dark' : 'light');
  }
}

// Set the document theme before React mounts.
applyDom(readMode() === 'dark');

const DARK_TOKENS = {
  colorText: '#f5f2ed',
  colorTextSecondary: '#b8b7bc',
  colorBorder: '#424247',
  colorBgBase: '#1e1e20',
  colorBgLayout: '#1e1e20',
  colorBgContainer: '#303032',
  colorBgElevated: '#373739',
};
const DARK_LAYOUT_TOKENS = {
  bodyBg: '#1e1e20',
  headerBg: '#1e1e20',
  headerColor: '#ffffff',
  footerBg: '#1e1e20',
  siderBg: '#1e1e20',
  triggerBg: '#303032',
  triggerColor: '#ffffff',
};
const DARK_MENU_TOKENS = {
  darkItemBg: '#1e1e20',
  darkSubMenuItemBg: '#1e1e20',
  darkPopupBg: '#303032',
};
const DARK_CARD_TOKENS = {
  colorBorderSecondary: 'rgba(255, 255, 255, 0.06)',
};
const STATISTIC_TOKENS = {
  contentFontSize: 17,
  titleFontSize: 11,
};
const LIGHT_CONTRAST_TOKENS = {
  colorBgBase: '#f5f2ec',
  colorBgLayout: '#f5f2ec',
  colorBgContainer: '#fffdf9',
  colorBgElevated: '#fffdf9',
  colorText: '#332d2c',
  colorTextSecondary: '#73665f',
  colorBorder: '#dad4cd',
  colorTextDescription: 'rgba(0, 0, 0, 0.58)',
  colorTextTertiary: 'rgba(0, 0, 0, 0.58)',
  colorTextPlaceholder: '#767676',
  colorSuccessText: '#237804',
};
// hashed:false drops the `:where(.css-<hash>)` wrapper antd puts around every
// rule. It costs nothing in specificity — `:where()` contributes zero, so the
// panel's own `.ant-*` overrides still win — and it removes roughly 5,700
// wrappers, 16% of the generated stylesheet, from what the browser has to parse.
//
// cssVar.key pins the CSS-variable scope. Every panel page mounts its own
// ConfigProvider (there is no root one), and without a fixed key each mints a
// fresh useId-derived scope, so navigating re-serialises and re-injects the whole
// token block under a new class instead of reusing the one already in the head.
const SHARED_STYLE_CONFIG = {
  hashed: false,
  cssVar: { key: 'xui' },
} as const;

export function readInteractionBlue(isDark: boolean): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(isDark ? '--vi-link-dark' : '--vi-link-light').trim();
}

export function buildAntdThemeConfig(isDark: boolean, scope: 'panel' | 'api-docs' = 'panel'): ThemeConfig {
  const style = getComputedStyle(document.documentElement);
  const isApiDocs = scope === 'api-docs';
  const colorPrimary = style.getPropertyValue('--vi-action').trim();
  const colorError = style.getPropertyValue('--vi-danger').trim();
  const colorWarning = style.getPropertyValue('--vi-warning').trim();
  const colorLink = readInteractionBlue(isDark);
  const colorInfo = style.getPropertyValue(isDark ? '--vi-info-dark' : '--vi-info-light').trim();
  const panelColors = {
    colorError,
    colorErrorText: colorError,
    colorWarning,
    colorWarningText: colorWarning,
    colorLink,
    colorLinkHover: colorLink,
    colorLinkActive: colorLink,
    colorInfo,
    colorInfoText: colorInfo,
  };
  const themeStyle = isApiDocs ? { ...SHARED_STYLE_CONFIG, cssVar: { key: 'xui-api-docs' } } : SHARED_STYLE_CONFIG;
  const buttonStyle = isApiDocs ? {} : { Button: { dangerColor: style.getPropertyValue('--vi-danger-ink').trim() } };
  const brandTokens = colorPrimary
    ? {
        colorPrimary,
        colorPrimaryHover: style.getPropertyValue('--vi-action-hover').trim(),
        colorPrimaryActive: style.getPropertyValue('--vi-action-pressed').trim(),
        colorTextLightSolid: style.getPropertyValue('--vi-action-ink').trim(),
      }
    : {};

  if (!isDark) {
    return {
      ...themeStyle,
      algorithm: antdTheme.defaultAlgorithm,
      token: {
        ...LIGHT_CONTRAST_TOKENS,
        ...brandTokens,
        ...(isApiDocs ? { colorError: '#cf1322', colorErrorText: '#cf1322' } : panelColors),
      },
      components: {
        ...buttonStyle,
        Statistic: STATISTIC_TOKENS,
      },
    };
  }
  return {
    ...themeStyle,
    algorithm: isApiDocs ? antdTheme.darkAlgorithm : (seed) => ({
      ...antdTheme.darkAlgorithm(seed),
      colorError: seed.colorError,
      colorWarning: seed.colorWarning,
      colorInfo: seed.colorInfo,
      colorLink: seed.colorLink,
    }),
    token: { ...DARK_TOKENS, ...brandTokens, ...(!isApiDocs && panelColors) },
    components: {
      ...buttonStyle,
      Layout: DARK_LAYOUT_TOKENS,
      Menu: DARK_MENU_TOKENS,
      Card: DARK_CARD_TOKENS,
      Statistic: STATISTIC_TOKENS,
    },
  };
}

export function pauseAnimationsUntilLeave(elementId: string): void {
  document.documentElement.setAttribute('data-theme-animations', 'off');
  const el = document.getElementById(elementId);
  if (!el) return;
  const restore = () => {
    document.documentElement.removeAttribute('data-theme-animations');
    el.removeEventListener('mouseleave', restore);
    el.removeEventListener('touchend', restore);
  };
  el.addEventListener('mouseleave', restore);
  el.addEventListener('touchend', restore);
}

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  /** Retained while shared components phase out the legacy ultra-dark styles. */
  isUltra: boolean;
  cycleTheme: () => void;
  antdThemeConfig: ThemeConfig;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Read at mount so a preference written by another tab or a test is honoured.
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const isDark = mode === 'dark';

  useLayoutEffect(() => {
    applyDom(isDark);
    localStorage.setItem(STORAGE_MODE, mode);
    localStorage.setItem(STORAGE_DARK, String(isDark));
    localStorage.removeItem(STORAGE_ULTRA);
  }, [mode, isDark]);

  const cycleTheme = useCallback(() => {
    setModeState((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  const antdThemeConfig = useMemo(() => buildAntdThemeConfig(isDark), [isDark]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark,
      isUltra: false,
      cycleTheme,
      antdThemeConfig,
    }),
    [mode, isDark, cycleTheme, antdThemeConfig],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
