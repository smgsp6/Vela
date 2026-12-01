import { dismissMobileKeyboard } from './mobileKeyboardViewport';

type TelegramEvent = (event: string, data: unknown) => void;

interface TelegramWindow extends Window {
  TelegramWebviewProxy?: { postEvent(event: string, data: string): void };
  Telegram?: { WebView?: { receiveEvent?: TelegramEvent } };
  TelegramGameProxy?: { receiveEvent?: TelegramEvent };
  TelegramGameProxy_receiveEvent?: TelegramEvent;
}

const backActions = new Map<() => void, number>();
let backSyncQueued = false;
let backVisible = false;
let initialized = false;
let ready = false;
let mainButtonPress: (() => void) | undefined;

interface TelegramMainAction {
  text: string;
  color: string;
  textColor: string;
  busy: boolean;
  onPress: () => void;
}

// Telegram-iOS WebUI dispatches these events within the native WebView.
// https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cfdfcbf10ed5d98d5f07914797e7c19f/submodules/WebUI/Sources
type ViewportRequest =
  | 'web_app_ready'
  | 'web_app_expand'
  | 'web_app_hide_keyboard'
  | 'web_app_request_viewport'
  | 'web_app_request_safe_area'
  | 'web_app_request_content_safe_area'
  | 'web_app_request_fullscreen'
  | 'web_app_setup_back_button'
  | 'web_app_setup_main_button'
  | 'web_app_setup_swipe_behavior';

function postViewportRequest(event: ViewportRequest, data: string = '{}'): boolean {
  if (!isTelegramWebView()) return false;
  try {
    (window as TelegramWindow).TelegramWebviewProxy?.postEvent(event, data);
    return true;
  } catch {
    return false;
  }
}

function syncBackButton() {
  if (backSyncQueued) return;
  backSyncQueued = true;
  queueMicrotask(() => {
    backSyncQueued = false;
    const visible = backActions.size > 0;
    if (backVisible !== visible && postViewportRequest(
      'web_app_setup_back_button',
      visible ? '{"is_visible":true}' : '{"is_visible":false}',
    )) {
      backVisible = visible;
    }
  });
}

export function registerTelegramBackAction(action: () => void, priority = 0): () => void {
  if (!isTelegramWebView()) return () => {};
  backActions.set(action, priority);
  syncBackButton();
  return () => {
    backActions.delete(action);
    syncBackButton();
  };
}

export function markTelegramReady(): void {
  if (!ready) ready = postViewportRequest('web_app_ready');
}

export function requestTelegramHideKeyboard(): void {
  postViewportRequest('web_app_hide_keyboard');
}

export function setTelegramMainAction(action?: TelegramMainAction): void {
  mainButtonPress = action?.busy ? undefined : action?.onPress;
  postViewportRequest('web_app_setup_main_button', JSON.stringify(action ? {
    is_visible: true,
    is_active: !action.busy,
    is_progress_visible: action.busy,
    text: action.text,
    color: action.color,
    text_color: action.textColor,
  } : { is_visible: false }));
}

function inset(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(200, Math.max(0, value))
    : 0;
}

export function isTelegramWebView(): boolean {
  return typeof (window as TelegramWindow).TelegramWebviewProxy?.postEvent === 'function';
}

export function signalTelegramSlideComplete(): void {
  try {
    (window as TelegramWindow).TelegramWebviewProxy?.postEvent(
      'web_app_trigger_haptic_feedback',
      '{"type":"impact","impact_style":"medium"}',
    );
  } catch {
    // The slide still completes when haptics are unavailable.
  }
}

export function keepTelegramExpanded(launchVersion?: string | null): void {
  if (initialized || !isTelegramWebView()) return;
  initialized = true;
  const native = window as TelegramWindow;

  const [major = Infinity, minor = 0] = launchVersion?.split('.').map(Number) ?? [];
  const supportsFullscreen = major >= 8;
  const supportsSwipeBehavior = major > 7 || (major === 7 && minor >= 7);

  // Telegram can keep its native fullscreen frame while the page navigates.
  // Reserve space immediately, including when the fullscreen callback is late.
  let fullscreen = true;
  let fullscreenConfirmed = false;
  let safeTop = 0;
  let contentTop = 0;
  let safeBottom = 0;
  let contentBottom = 0;
  let sideInset = 0;
  let contentSideInset = 0;
  let stableViewportHeight = 0;
  let frame = 0;
  const isIPhone = /\biPhone\b/.test(navigator.userAgent);
  const webview = ((native.Telegram ??= {}).WebView ??= {});
  const previous = webview.receiveEvent;

  function updateInsets() {
    const root = document.documentElement;
    const { style } = root;
    style.setProperty(
      '--vela-telegram-top',
      fullscreen ? `${Math.max(96, safeTop + contentTop)}px` : '0px',
    );
    style.setProperty(
      '--vela-telegram-bottom',
      fullscreen ? `${Math.max(safeBottom, contentBottom)}px` : '0px',
    );
    // The title fits between the iPhone controls in portrait fullscreen.
    // Leave it in the page until the client has reported both top insets.
    root.toggleAttribute(
      'data-vela-telegram-title',
      isIPhone && fullscreenConfirmed && fullscreen && safeTop > 0 && contentTop >= 40 &&
        sideInset === 0 && contentSideInset === 0,
    );
    style.setProperty('--vela-telegram-title-row-top', `${safeTop}px`);
    style.setProperty('--vela-telegram-title-row-height', `${contentTop}px`);
    if (stableViewportHeight) {
      style.setProperty('--vela-telegram-stable-height', `${stableViewportHeight}px`);
    }
  }

  function scheduleInsets() {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      if (supportsFullscreen) updateInsets();
    });
  }

  function receiveEvent(event: string, data: unknown) {
    if (event === 'main_button_pressed') {
      mainButtonPress?.();
      return;
    }
    if (event === 'back_button_pressed') {
      if (dismissMobileKeyboard()) {
        requestTelegramHideKeyboard();
        return;
      }
      let highestPriority = -Infinity;
      let back: (() => void) | undefined;
      for (const [action, priority] of backActions) {
        if (priority < highestPriority) continue;
        highestPriority = priority;
        back = action;
      }
      back?.();
      return;
    }
    if (!supportsFullscreen || !data || typeof data !== 'object') return;
    const payload = data as {
      is_fullscreen?: unknown;
      error?: unknown;
      top?: unknown;
      bottom?: unknown;
      left?: unknown;
      right?: unknown;
      height?: unknown;
      is_state_stable?: unknown;
    };
    if (event === 'viewport_changed') {
      if (payload.is_state_stable !== true || typeof payload.height !== 'number' ||
          !Number.isFinite(payload.height) || payload.height <= 0) return;
      stableViewportHeight = Math.round(payload.height);
    } else if (event === 'fullscreen_changed') {
      fullscreenConfirmed = true;
      fullscreen = payload.is_fullscreen === true;
    } else if (event === 'fullscreen_failed') {
      fullscreenConfirmed = true;
      fullscreen = payload.error === 'ALREADY_FULLSCREEN';
    } else if (event === 'safe_area_changed') {
      safeTop = inset(payload.top);
      safeBottom = inset(payload.bottom);
      sideInset = Math.max(inset(payload.left), inset(payload.right));
    } else if (event === 'content_safe_area_changed') {
      contentTop = inset(payload.top);
      contentBottom = inset(payload.bottom);
      contentSideInset = Math.max(inset(payload.left), inset(payload.right));
    } else {
      return;
    }
    scheduleInsets();
  }

  function withPrevious(existing?: TelegramEvent, owner?: object): TelegramEvent {
    return (event, data) => {
      receiveEvent(event, data);
      existing?.call(owner, event, data);
    };
  }
  webview.receiveEvent = withPrevious(previous, webview);
  const legacyProxy = (native.TelegramGameProxy ??= {});
  legacyProxy.receiveEvent = withPrevious(legacyProxy.receiveEvent, legacyProxy);
  native.TelegramGameProxy_receiveEvent = withPrevious(
    native.TelegramGameProxy_receiveEvent,
    native,
  );

  postViewportRequest('web_app_expand');
  if (supportsSwipeBehavior) {
    postViewportRequest('web_app_setup_swipe_behavior', '{"allow_vertical_swipe":false}');
  }
  if (!supportsFullscreen) return;
  updateInsets();
  postViewportRequest('web_app_request_viewport');
  postViewportRequest('web_app_request_safe_area');
  postViewportRequest('web_app_request_content_safe_area');
  postViewportRequest('web_app_request_fullscreen');
}
