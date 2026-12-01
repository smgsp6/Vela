export const ambientColors = ['warm', 'amber', 'ice', 'orchid', 'rose', 'tangerine'] as const;
export type AmbientColor = (typeof ambientColors)[number];

export interface AmbientPreference {
  enabled: boolean;
  color: AmbientColor;
  motion: 'steady' | 'breath';
}

const storageKey = 'vela:ambient-light';
let preference: AmbientPreference = { enabled: false, color: 'warm', motion: 'steady' };
let scrollTimeout: number | undefined;

function updateMotionPause() {
  document.documentElement.toggleAttribute(
    'data-vela-ambient-paused',
    document.hidden || scrollTimeout !== undefined,
  );
}

function pauseWhileScrolling() {
  window.clearTimeout(scrollTimeout);
  scrollTimeout = window.setTimeout(() => {
    scrollTimeout = undefined;
    updateMotionPause();
  }, 160);
  updateMotionPause();
}

export function getAmbientPreference() {
  return preference;
}

function applyPreference() {
  const root = document.documentElement;
  root.toggleAttribute('data-vela-ambient', preference.enabled);
  root.dataset.velaAmbientColor = preference.color;
  root.dataset.velaAmbientMotion = preference.motion;
  if (preference.enabled && preference.motion === 'breath') {
    document.addEventListener('visibilitychange', updateMotionPause);
    document.addEventListener('scroll', pauseWhileScrolling, { capture: true, passive: true });
    updateMotionPause();
  } else {
    document.removeEventListener('visibilitychange', updateMotionPause);
    document.removeEventListener('scroll', pauseWhileScrolling, true);
    window.clearTimeout(scrollTimeout);
    scrollTimeout = undefined;
    root.removeAttribute('data-vela-ambient-paused');
  }
}

export function initAmbientPreference() {
  try {
    const saved: Partial<AmbientPreference> | null = JSON.parse(
      localStorage.getItem(storageKey) ?? 'null',
    );
    if (saved) {
      preference = {
        enabled: saved.enabled === true,
        color: ambientColors.find((color) => color === saved.color) ?? 'warm',
        motion: saved.motion === 'breath' ? 'breath' : 'steady',
      };
    }
  } catch {
    // Storage can be inaccessible in a private webview.
  }
  applyPreference();
}

export function setAmbientPreference(next: AmbientPreference) {
  preference = next;
  applyPreference();
  try {
    localStorage.setItem(storageKey, JSON.stringify(preference));
  } catch {
    // The current panel session still retains the selection.
  }
}
