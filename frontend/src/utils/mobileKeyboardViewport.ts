import '@/styles/mobile-keyboard.css';

const EDITABLE =
  ':is(textarea, input:not([type]):not([readonly]), input:is([type="text"], [type="search"], [type="email"], [type="password"], [type="number"], [type="url"], [type="tel"]), [contenteditable="true"])';
const CONTROL = '.ant-picker, .ant-input-affix-wrapper, .ant-input-number, .ant-select';
const OVERLAY = '.ant-drawer, .ant-modal-wrap, .command-palette-backdrop';
const REVEAL_DELAY = 90;

export function dismissMobileKeyboard(): boolean {
  const field = document.activeElement;
  if (
    !document.documentElement.hasAttribute('data-vela-keyboard') ||
    !(field instanceof HTMLElement) ||
    !field.matches(EDITABLE)
  ) return false;
  field.blur();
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
  let revealRequested = false;
  let keyboard = false;
  let viewportTop = -1;
  let viewportHeight = -1;
  let overlayKeyboard = false;

  function focusedField() {
    const active = document.activeElement;
    return active instanceof HTMLElement &&
      active.matches(EDITABLE) &&
      !active.matches(':disabled, [readonly]')
      ? active
      : null;
  }

  function reveal(field: HTMLElement) {
    if (!keyboard || focusedField() !== field) return;
    const control = field.closest(CONTROL) ?? field;
    const input = control.getBoundingClientRect();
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
        overlayKeyboard = false;
      }
      window.clearTimeout(revealTimer);
      revealRequested = false;
      if (Math.abs(scale - 1) < 0.01 && (!field || height > restingHeight)) restingHeight = height;
      return;
    }

    const top = Math.round(Math.max(0, (visual?.offsetTop ?? 0) - fixed.top));
    const roundedHeight = Math.round(height);
    const shrank = viewportHeight >= 0 && roundedHeight < viewportHeight - 1;
    if (field) {
      const inOverlay = !!field.closest(OVERLAY);
      if (inOverlay !== overlayKeyboard) {
        overlayKeyboard = inOverlay;
        root.toggleAttribute('data-vela-keyboard-overlay', inOverlay);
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

    // Let the native keyboard finish positioning first. Viewport pans and
    // changes to form content do not pull the editor back to the focused field.
    if (revealRequested || !wasOpen || shrank) {
      revealRequested = false;
      window.clearTimeout(revealTimer);
      if (field) revealTimer = window.setTimeout(() => reveal(field), REVEAL_DELAY);
    }
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function scheduleReveal() {
    revealRequested = true;
    schedule();
  }
  visual?.addEventListener('resize', schedule);
  visual?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  document.addEventListener('focusin', scheduleReveal);
  document.addEventListener('focusout', scheduleReveal);
  schedule();
}
