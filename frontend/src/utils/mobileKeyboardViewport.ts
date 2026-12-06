import '@/styles/mobile-keyboard.css';

const EDITABLE =
  ':is(textarea, input:not([type]), input:is([type="text"], [type="search"], [type="email"], [type="password"], [type="number"], [type="url"], [type="tel"]), [contenteditable="true"])';
const CONTROL = '.ant-picker, .ant-input-affix-wrapper, .ant-input-number, .ant-select, .vela-native-json-editor';
const OVERLAY = '.ant-drawer, .ant-modal-wrap, .command-palette-backdrop, .vela-mobile-panel-layer';
const STABLE_EDITOR = '.vela-keyboard-stable-editor';
const SURFACE_SCROLL =
  '.vela-mobile-panel-scroll, .vela-inbound-settings-scroll, .vela-mobile-editor-scroll, .content-area, .ant-modal-body, .ant-drawer-body, .command-palette-body, .login-app';

export function isMobileKeyboardField(element: Element | null): boolean {
  return element instanceof HTMLElement && element.matches(EDITABLE) && !element.matches(':disabled, [readonly]');
}

export function findMobileFormScroll(element: Element | null) {
  return element?.closest<HTMLElement>(SURFACE_SCROLL) ?? null;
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
  let previousField: HTMLElement | null = null;
  let keyboard = false;
  let viewportTop = -1;
  let viewportHeight = -1;
  let measuredHeight = -1;
  let overlayKeyboard = false;
  let panelKeyboardTarget: HTMLElement | null = null;
  let restingScroll: { element: HTMLElement; top: number } | null = null;
  let manuallyScrolled = false;

  function focusedField() {
    const active = document.activeElement;
    return active instanceof HTMLElement && isMobileKeyboardField(active) ? active : null;
  }

  function reveal(field: HTMLElement) {
    if (!keyboard || focusedField() !== field) return;
    const control = field.closest(CONTROL) ?? field;
    const wrapper = control.getBoundingClientRect();
    const pickerResults = field.closest('.vela-form-picker')
      ?.querySelector<HTMLElement>('.vela-form-picker-options');
    const firstResult = pickerResults?.firstElementChild;
    let resultBottom = 0;
    if (pickerResults && firstResult) {
      const results = pickerResults.getBoundingClientRect();
      resultBottom = Math.min(
        results.bottom,
        results.top + pickerResults.clientTop + firstResult.getBoundingClientRect().height,
      );
    }
    const visibleTop = field.closest(STABLE_EDITOR)
      ? viewportTop + fixedFrame.getBoundingClientRect().top
      : visual?.offsetTop ?? 0;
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
      const withResult = Math.max(input.bottom, resultBottom);
      const targetBottom = withResult - input.top <= bottom - top ? withResult : input.bottom;
      const delta =
        input.height > bottom - top || input.top < top
          ? input.top - top
          : Math.max(0, targetBottom - bottom);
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
        const preserveEditorScroll = panelKeyboardTarget?.matches(STABLE_EDITOR);
        panelKeyboardTarget?.removeAttribute('data-vela-keyboard-target');
        panelKeyboardTarget = null;
        if (!preserveEditorScroll && restingScroll?.element.isConnected) {
          restingScroll.element.scrollTop = restingScroll.top;
        }
        restingScroll = null;
        manuallyScrolled = false;
      }
      if (Math.abs(scale - 1) < 0.01 && (!field || height > restingHeight)) restingHeight = height;
      return;
    }

    const panel = field?.closest<HTMLElement>('.vela-mobile-panel-layer') ?? panelKeyboardTarget;
    const roundedHeight = Math.round(height);
    // Keep the editor anchored while iOS pans to its caret or changes the candidate bar.
    // Move its bottom edge only when a keyboard resize changes the visible bottom.
    const keepAnchor = panel?.matches(STABLE_EDITOR) && panel === panelKeyboardTarget && wasOpen && !focusChanged;
    const measuredTop = Math.round(Math.max(0, (visual?.offsetTop ?? 0) - fixed.top));
    const top = keepAnchor ? viewportTop : measuredTop;
    const visibleHeight = keepAnchor && roundedHeight === measuredHeight
      ? viewportHeight
      : Math.max(0, measuredTop + roundedHeight - top);
    measuredHeight = roundedHeight;
    const viewportChanged = top !== viewportTop || visibleHeight !== viewportHeight;
    if (field) {
      const inOverlay = !!field.closest(OVERLAY);
      root.toggleAttribute('data-vela-keyboard-anchored', !inOverlay && !!field.closest('.vela-panel-surface'));
      if (inOverlay !== overlayKeyboard) {
        overlayKeyboard = inOverlay;
        root.toggleAttribute('data-vela-keyboard-overlay', inOverlay);
      }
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
    if (visibleHeight !== viewportHeight) {
      viewportHeight = visibleHeight;
      root.style.setProperty('--vela-visible-height', `${visibleHeight}px`);
    }
    if (!wasOpen) root.setAttribute('data-vela-keyboard', '');

    // Apply the minimum scroll with the new viewport bounds, before the same paint.
    if (focusChanged || !wasOpen) manuallyScrolled = false;
    if (field && !manuallyScrolled && (viewportChanged || focusChanged || !wasOpen)) reveal(field);
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function onFocus() {
    if (!keyboard) {
      const element = findMobileFormScroll(focusedField());
      restingScroll = element ? { element, top: element.scrollTop } : null;
    }
    schedule();
  }
  function onManualScroll() {
    if (!keyboard) return;
    manuallyScrolled = true;
    restingScroll = null;
  }
  visual?.addEventListener('resize', schedule);
  visual?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  document.addEventListener('focusin', onFocus);
  document.addEventListener('focusout', schedule);
  document.addEventListener('touchmove', onManualScroll, { passive: true });
  document.addEventListener('wheel', onManualScroll, { passive: true });
  schedule();
}
