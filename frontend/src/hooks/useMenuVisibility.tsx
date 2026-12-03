import { createContext, useContext, useState, type ReactNode } from 'react';

export const OPTIONAL_MENU_PATHS = new Set([
  '/groups', '/nodes', '/certificates', '/hosts', '/outbound', '/routing', '/xray', '/api-docs',
]);
export const MENU_VISIBILITY_PATH = '/more#menu-visibility';

interface MenuVisibility {
  enabled: boolean;
  selected: string[];
}

const defaults: MenuVisibility = { enabled: false, selected: ['/api-docs'] };
const aliases: Record<string, string> = {
  '/xray#outbound': '/outbound',
  '/xray#routing': '/routing',
};

function preferenceKey() {
  return `vela-menu-visibility:${window.X_UI_BASE_PATH || '/'}`;
}

function readPreference(): MenuVisibility {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey()) ?? 'null');
    if (Array.isArray(saved?.selected)) {
      const selected = [...new Set<string>(saved.selected.filter((path: unknown) =>
        typeof path === 'string' && OPTIONAL_MENU_PATHS.has(path)))];
      return { enabled: saved.enabled === true && selected.length > 0, selected };
    }
  } catch {
    // Use the default menu when browser storage is unavailable.
  }
  return defaults;
}

const MenuVisibilityContext = createContext({
  preference: defaults,
  updatePreference: (_next: MenuVisibility) => {},
  isEntryVisible: (_path: string): boolean => true,
});

export function MenuVisibilityProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(readPreference);

  function updatePreference(next: MenuVisibility) {
    setPreference(next);
    try {
      localStorage.setItem(preferenceKey(), JSON.stringify(next));
    } catch {
      // The current page session can still use the setting.
    }
  }

  function isEntryVisible(path: string) {
    if (!preference.enabled) return true;
    const [root] = path.split('#', 1);
    return !preference.selected.includes(root) && !preference.selected.includes(aliases[path]);
  }

  return (
    <MenuVisibilityContext value={{ preference, updatePreference, isEntryVisible }}>
      {children}
    </MenuVisibilityContext>
  );
}

export function useMenuVisibility() {
  return useContext(MenuVisibilityContext);
}
