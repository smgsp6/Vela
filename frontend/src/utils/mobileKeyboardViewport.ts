import '@/styles/mobile-keyboard.css';

const EDITABLE =
  ':is(textarea, input:not([type]), input:is([type="text"], [type="search"], [type="email"], [type="password"], [type="number"], [type="url"], [type="tel"]), [contenteditable="true"])';
const CONTROL = '.ant-picker, .ant-input-affix-wrapper, .ant-input-number, .ant-select, .vela-native-json-editor';
const OVERLAY = '.ant-drawer, .ant-modal-wrap, .command-palette-backdrop, .vela-mobile-panel-layer';
const REVEAL_DELAY = 120;

export function isMobileKeyboardField(element: Element | null): boolean {
  return element instanceof HTMLElement && element.matches(EDITABLE) && !element.matches(':disabled, [readonly]');
}

export function dismissMobileKeyboard(): boolean {
  const field = document.activeElement;
  if (!document.documentElement.hasAttribute('data-vela-keyboard')) return false;
  if (field instanceof HTMLElement && isMobileKeyboardField(field)) field.blur();
  return true;
}

export function installMobileKeyboardViewport(): void {
  const root = document.documentElement;
  const mobile = window.matchMedia('(max-width: 768px)');
  const visual = window.visualViewport;
  const fixedFrame = document.createElement('div');
  fixedFrame.className = 'vela-fixed-viewport-probe';
  fixedFrame.setAttribute('aria-hidden', 'true');
  document.body.append(fixedFrame);

  let restingHeight = visual?.height ?? window.innerHeight;
  let layoutWidth = root.clientWidth;
  let frame = 0;
  let revealTimer = 0;
  let revealField: HTMLElement | null = null;
  let previousField: HTMLElement | null = null;
  let keyboard = false;
  let viewportTop = -1;
  let viewportHeight = -1;
  let overlayKeyboard = false;
  let panelKeyboardTarget: HTMLElement | null = null;

  function clearReveal() {
    window.clearTimeout(revealTimer);
    revealTimer = 0;
    revealField = null;
  }

  function focusedField() {
    const active = document.activeElement;
    return active instanceof HTMLElement && isMobileKeyboardField(active) ? active : null;
  }

  function reveal(field: HTMLElement) {
    if (!keyboard || focusedField() !== field) return;
    const control = field.closest(CONTROL) ?? field;
    const wrapper = control.getBoundingClientRect();
    const visibleTop = visual?.offsetTop ?? 0;
    const safeTop = Number.parseFloat(root.style.getPropertyValue('--vela-telegram-top')) || 0;
    const visibleBottom = visibleTop + viewportHeight;
    const overlay = field.closest(OVERLAY);
    const scroller = document.scrollingElement;
    for (let parent = control.parentElement; parent; parent = parent.parentElement) {
      if (parent === overlay) return;
      const documentScroll = parent === scroller;
      if (!documentScroll && !/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) continue;
      if (documentScroll && overlay) return;
      if (parent.scrollHeight <= parent.clientHeight) continue;
      const box = parent.getBoundingClientRect();
      const top = Math.max(box.top, visibleTop, safeTop) + 8;
      const bottom = Math.min(box.bottom, visibleBottom) - 8;
      if (bottom <= top) continue;
      const input = wrapper.height <= bottom - top ? wrapper : field.getBoundingClientRect();
      const delta =
        input.height > bottom - top || input.top < top
          ? input.top - top
          : Math.max(0, input.bottom - bottom);
      if (Math.abs(delta) >= 1) parent.scrollTop += delta;
      return;
    }
  }

  function update() {
    frame = 0;
    const height = visual?.height ?? window.innerHeight;
    const scale = visual?.scale ?? 1;
    const field = focusedField();
    const focusChanged = field !== previousField;
    previousField = field;
    if (layoutWidth !== root.clientWidth) {
      layoutWidth = root.clientWidth;
      restingHeight = height;
    }

    // iOS may pan the visual viewport or resize the layout viewport. Retain the
    // unoccluded height until the keyboard closes, including a blur in progress.
    const fixed = fixedFrame.getBoundingClientRect();
    const wasOpen = keyboard;
    keyboard =
      mobile.matches &&
      Math.abs(scale - 1) < 0.01 &&
      (field !== null || wasOpen) &&
      Math.max(restingHeight, fixed.height) - height >= (wasOpen ? 48 : 80);
    if (!keyboard) {
      if (wasOpen) {
        root.removeAttribute('data-vela-keyboard');
        root.removeAttribute('data-vela-keyboard-overlay');
        root.removeAttribute('data-vela-keyboard-anchored');
        overlayKeyboard = false;
        panelKeyboardTarget?.removeAttribute('data-vela-keyboard-target');
        panelKeyboardTarget = null;
      }
      clearReveal();
      if (Math.abs(scale - 1) < 0.01 && (!field || height > restingHeight)) restingHeight = height;
      return;
    }

    const top = Math.round(Math.max(0, (visual?.offsetTop ?? 0) - fixed.top));
    const roundedHeight = Math.round(height);
    const viewportChanged = top !== viewportTop || roundedHeight !== viewportHeight;
    if (field) {
      root.toggleAttribute('data-vela-keyboard-anchored', !!field.closest('[data-vela-search-anchor]'));
      const inOverlay = !!field.closest(OVERLAY);
      if (inOverlay !== overlayKeyboard) {
        overlayKeyboard = inOverlay;
        root.toggleAttribute('data-vela-keyboard-overlay', inOverlay);
      }
      const panel = field.closest<HTMLElement>('.vela-mobile-panel-layer');
      if (panel !== panelKeyboardTarget) {
        panelKeyboardTarget?.removeAttribute('data-vela-keyboard-target');
        panel?.setAttribute('data-vela-keyboard-target', '');
        panelKeyboardTarget = panel;
      }
    }
    if (top !== viewportTop) {
      viewportTop = top;
      root.style.setProperty('--vela-visible-top', `${top}px`);
    }
    if (roundedHeight !== viewportHeight) {
      viewportHeight = roundedHeight;
      root.style.setProperty('--vela-visible-height', `${roundedHeight}px`);
    }
    if (!wasOpen) root.setAttribute('data-vela-keyboard', '');

    // Queue a single reveal per focus or keyboard opening. While queued, wait
    // for the viewport to settle. Later pans and manual scrolling keep their position.
    if (focusChanged || !wasOpen) {
      clearReveal();
      revealField = field;
    }
    if (revealField && (viewportChanged || !revealTimer)) {
      window.clearTimeout(revealTimer);
      revealTimer = window.setTimeout(() => {
        const pending = revealField;
        revealTimer = 0;
        revealField = null;
        if (pending) reveal(pending);
      }, REVEAL_DELAY);
    }
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function onManualScroll() {
    if (!keyboard) return;
    clearReveal();
  }
  visual?.addEventListener('resize', schedule);
  visual?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  document.addEventListener('touchmove', onManualScroll, { passive: true });
  document.addEventListener('wheel', onManualScroll, { passive: true });
  schedule();
}
