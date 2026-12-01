import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/styles/mobile-keyboard.css') {
      return { url: 'data:text/javascript,export {}', shortCircuit: true };
    }
    if (specifier === './mobileKeyboardViewport') {
      return nextResolve('./mobileKeyboardViewport.ts', context);
    }
    return nextResolve(specifier, context);
  },
});

async function fixture(id, withBridge = true) {
  const events = [];
  const frames = new Map();
  let nextFrame = 1;
  const props = new Map();
  const attributes = new Set();
  class Input {
    matches() { return true; }
    blur() { document.activeElement = null; }
  }

  globalThis.HTMLElement = Input;
  globalThis.document = {
    documentElement: {
      hasAttribute(name) { return attributes.has(name); },
      toggleAttribute(name, value) {
        if (value) attributes.add(name);
        else attributes.delete(name);
      },
      style: { setProperty: (name, value) => props.set(name, value) },
    },
    activeElement: null,
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'iPhone' },
    configurable: true,
  });
  globalThis.window = {
    requestAnimationFrame(callback) {
      const frame = nextFrame++;
      frames.set(frame, callback);
      return frame;
    },
  };
  if (withBridge) {
    window.TelegramWebviewProxy = {
      postEvent: (event, payload) => events.push([event, JSON.parse(payload)]),
    };
  }

  const bridge = await import(`../../frontend/src/utils/telegramViewport.ts?${id}`);
  return {
    bridge,
    events,
    props,
    attributes,
    Input,
    flushInsets() {
      for (const callback of frames.values()) callback();
      frames.clear();
    },
    native(event, data) { window.TelegramGameProxy.receiveEvent(event, data); },
  };
}

test('initializes once using the reviewed native events and no user data', async () => {
  const { bridge, events } = await fixture('startup');
  bridge.keepTelegramExpanded('9.9');
  bridge.keepTelegramExpanded('9.9');
  bridge.markTelegramReady();
  bridge.markTelegramReady();
  bridge.signalTelegramSlideComplete();
  assert.deepEqual(events, [
    ['web_app_expand', {}],
    ['web_app_setup_swipe_behavior', { allow_vertical_swipe: false }],
    ['web_app_request_viewport', {}],
    ['web_app_request_safe_area', {}],
    ['web_app_request_content_safe_area', {}],
    ['web_app_request_fullscreen', {}],
    ['web_app_ready', {}],
    ['web_app_trigger_haptic_feedback', { type: 'impact', impact_style: 'medium' }],
  ]);
});

test('uses stable height and combines the native inset updates in one frame', async () => {
  const { bridge, props, attributes, native, flushInsets } = await fixture('viewport');
  bridge.keepTelegramExpanded('9.9');
  native('fullscreen_changed', { is_fullscreen: true });
  native('safe_area_changed', { top: 47, bottom: 34, left: 0, right: 0 });
  native('content_safe_area_changed', { top: 53, bottom: 0, left: 0, right: 0 });
  native('viewport_changed', { height: 584, is_state_stable: false });
  flushInsets();
  assert.equal(props.get('--vela-telegram-top'), '100px');
  assert.equal(props.get('--vela-telegram-bottom'), '34px');
  assert.equal(attributes.has('data-vela-telegram-title'), true);
  assert.equal(props.has('--vela-telegram-stable-height'), false);
  native('viewport_changed', { height: 790, is_state_stable: true });
  native('viewport_changed', { height: Infinity, is_state_stable: true });
  flushInsets();
  assert.equal(props.get('--vela-telegram-stable-height'), '790px');
});

test('native Back first dismisses the keyboard and then closes the innermost layer', async () => {
  const { bridge, events, attributes, native, Input } = await fixture('back');
  bridge.keepTelegramExpanded('9.9');
  const closed = [];
  const unusePage = bridge.registerTelegramBackAction(() => closed.push('page'));
  const unuseEditor = bridge.registerTelegramBackAction(() => closed.push('editor'), 1);
  await Promise.resolve();
  assert.deepEqual(events.at(-1), ['web_app_setup_back_button', { is_visible: true }]);

  document.activeElement = new Input();
  attributes.add('data-vela-keyboard');
  native('back_button_pressed');
  assert.equal(document.activeElement, null);
  assert.deepEqual(closed, []);
  assert.deepEqual(events.at(-1), ['web_app_hide_keyboard', {}]);

  native('back_button_pressed');
  assert.deepEqual(closed, []);

  attributes.delete('data-vela-keyboard');
  native('back_button_pressed');
  unuseEditor();
  native('back_button_pressed');
  unusePage();
  await Promise.resolve();
  assert.deepEqual(closed, ['editor', 'page']);
  assert.deepEqual(events.at(-1), ['web_app_setup_back_button', { is_visible: false }]);
});

test('keeps Back available before Telegram added fullscreen and optional outside Telegram', async () => {
  const older = await fixture('older');
  older.bridge.keepTelegramExpanded('6.1');
  let calls = 0;
  older.bridge.registerTelegramBackAction(() => calls++);
  await Promise.resolve();
  older.native('back_button_pressed');
  assert.equal(calls, 1);
  assert.deepEqual(older.events, [
    ['web_app_expand', {}],
    ['web_app_setup_back_button', { is_visible: true }],
  ]);

  const browser = await fixture('browser', false);
  browser.bridge.keepTelegramExpanded();
  browser.bridge.markTelegramReady();
  assert.equal(browser.bridge.isTelegramWebView(), false);
  assert.deepEqual(browser.events, []);
});

test('native Main sends button presentation only and ignores presses while busy or hidden', async () => {
  const { bridge, events, native } = await fixture('main');
  bridge.keepTelegramExpanded('9.9');
  let calls = 0;
  const action = {
    text: '保存更改', color: '#fff1e0', textColor: '#51473d', busy: false, onPress: () => calls++,
  };
  bridge.setTelegramMainAction(action);
  assert.deepEqual(events.at(-1), ['web_app_setup_main_button', {
    is_visible: true,
    is_active: true,
    is_progress_visible: false,
    text: action.text,
    color: action.color,
    text_color: action.textColor,
  }]);
  native('main_button_pressed');
  bridge.setTelegramMainAction({ ...action, busy: true });
  native('main_button_pressed');
  assert.equal(events.at(-1)[1].is_progress_visible, true);
  bridge.setTelegramMainAction();
  native('main_button_pressed');
  assert.equal(calls, 1);
  assert.deepEqual(events.at(-1), ['web_app_setup_main_button', { is_visible: false }]);
});
