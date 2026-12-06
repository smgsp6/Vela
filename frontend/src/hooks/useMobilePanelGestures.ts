import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router';

import { MOBILE_PANEL_TABS, preloadMobileTab } from '@/routes/panelRoutes';

const gestureLocks =
  '.vela-brand-header, .vela-mobile-nav, input, textarea, select, [contenteditable], [role="menu"], ' +
  '[role="combobox"], .vela-mobile-bottom-bar, .vela-notice-banner';
const horizontalLocks = '[role="slider"], [role="switch"], .ant-table-content, .ant-tabs-nav, .vela-slide-add';
const gestureSurfaces = '.vela-panel-surface :is(.content-area, .vela-inbound-settings-scroll, .vela-mobile-panel-scroll)';
const nestedPage = '.vela-inbound-settings, .vela-mobile-panel-page, .vela-mobile-panel-layer';
const inboundBack = '.vela-inbound-settings-back, .vela-mobile-panel-back';
const refreshOffset = 76;
const edgeReturnDuration = 220;

type Gesture = {
  target: HTMLElement;
  moving: HTMLElement[];
  x: number;
  y: number;
  top: boolean;
  bottom: boolean;
  canRefresh: boolean;
  canSwipe: boolean;
  canAdvance: boolean;
  refreshSlot?: HTMLElement;
  scroll: number;
  startedAt: number;
  back?: () => void;
  axis?: 'horizontal' | 'top' | 'bottom';
  distance: number;
  offset: number;
};

type PullFeedback = '' | 'pull' | 'release' | 'loading' | 'updated' | 'failed';

type Feedback = {
  pathname: string;
  status: PullFeedback;
  slot?: HTMLElement;
};

function gestureContent(surface: HTMLElement) {
  const managedPage = surface.matches('.content-area') ? surface.querySelector('.vela-managed-page') : null;
  const container = managedPage ?? surface;
  return Array.from(container.children).filter((child): child is HTMLElement => {
    if (!(child instanceof HTMLElement) || child.matches('.vela-mobile-bottom-bar, .vela-managed-header')) return false;
    const position = getComputedStyle(child).position;
    return position !== 'fixed' && position !== 'sticky';
  });
}

function resistedOffset(distance: number) {
  return 180 * (1 - Math.exp(-distance / 220));
}

export function useMobilePanelGestures(pathname: string, navigate: NavigateFunction, goBack: () => void): Feedback {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback>({ pathname, status: '' });

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 768px)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let gesture: Gesture | undefined;
    let feedbackTimer = 0;
    let refreshing = false;
    let active = true;
    let opening = false;
    let swipeTimer = 0;
    let motion: Animation[] = [];
    let lastDrag: { surface: HTMLElement; until: number } | undefined;

    function show(status: PullFeedback, slot?: HTMLElement) {
      setFeedback((previous) =>
        previous.pathname === pathname && previous.status === status && previous.slot === slot
          ? previous : { pathname, status, slot },
      );
    }

    function destination(drag: Gesture, distance: number) {
      if (distance > 0) return drag.back;
      return drag.canAdvance ? MOBILE_PANEL_TABS[MOBILE_PANEL_TABS.indexOf(pathname) + 1] : undefined;
    }

    function cancelMotion() {
      motion.forEach((animation) => animation.cancel());
      motion = [];
    }

    function start(event: TouchEvent) {
      if (gesture) finish(true);
      const target = event.target;
      if (!mobile.matches || opening || event.touches.length !== 1 ||
          !(target instanceof Element) || document.documentElement.hasAttribute('data-vela-keyboard') ||
          document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open, .vela-mobile-panel-layer[data-mode="confirm"]:not([hidden], [inert])')) return;

      if (target.closest(gestureLocks) || target.closest('[role="slider"]')) return;
      const dialog = target.closest('[role="dialog"]');
      if (dialog && !dialog.matches('.vela-mobile-panel-pane')) return;
      const overlay = target.closest('.vela-mobile-panel-layer');
      const content = overlay
        ? target.closest<HTMLElement>('.vela-mobile-panel-scroll')
        : target.closest<HTMLElement>(gestureSurfaces);
      if (!content || content.closest('[hidden], [inert]')) return;
      let nestedScrollX = false;
      let nestedScrollY = false;
      for (let node: Element | null = target; node && node !== content; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.scrollWidth > node.clientWidth && /auto|scroll/.test(style.overflowX)) nestedScrollX = true;
        if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(style.overflowY)) nestedScrollY = true;
      }
      const page = content.closest(nestedPage);
      const button = page
        ? Array.from(page.querySelectorAll<HTMLButtonElement>(inboundBack)).find((item) => item.closest(nestedPage) === page)
        : content.querySelector<HTMLButtonElement>('.vela-inbound-batch-back, .vela-client-batch-back');
      const tab = MOBILE_PANEL_TABS.includes(pathname);
      const canReturn = !tab || (window.history.state?.idx ?? 0) > 0;
      const slot = content.previousElementSibling;
      cancelMotion();
      const touch = event.touches[0];
      const scroll = content.scrollTop;
      const scrollEnd = content.scrollHeight - content.clientHeight;
      gesture = {
        target: content,
        moving: [],
        x: touch.clientX,
        y: touch.clientY,
        top: !nestedScrollY && scroll <= 16,
        bottom: !nestedScrollY && scroll >= scrollEnd - 1,
        canRefresh: page?.getAttribute('data-mode') !== 'sheet',
        canSwipe: !nestedScrollX && !target.closest(horizontalLocks),
        canAdvance: tab && !page && !button,
        refreshSlot: slot instanceof HTMLElement && slot.classList.contains('vela-panel-pull-slot') ? slot : undefined,
        scroll,
        startedAt: performance.now(),
        back: button ? (!button.disabled ? () => button.click() : undefined) : !page && canReturn ? goBack : undefined,
        distance: 0,
        offset: 0,
      };
    }

    function move(event: TouchEvent) {
      if (!gesture || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.axis) {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          if (dy > 0 && gesture.top) gesture.axis = 'top';
          if (dy < 0 && gesture.bottom) gesture.axis = 'bottom';
        } else if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          gesture.axis = gesture.canSwipe && destination(gesture, dx) ? 'horizontal' : undefined;
        } else {
          return;
        }
      }
      if (!gesture.axis || !event.cancelable) {
        finish(true);
        return;
      }

      event.preventDefault();
      lastDrag = { surface: gesture.target, until: Date.now() + 500 };
      if (!gesture.moving.length && (gesture.axis !== 'horizontal' || !reducedMotion.matches)) {
        gesture.moving = gestureContent(gesture.target);
      }
      if (gesture.axis === 'horizontal') {
        const limit = window.innerWidth * 0.5;
        gesture.distance = destination(gesture, dx) ? Math.max(-limit, Math.min(limit, dx)) : 0;
        gesture.target.scrollTop = gesture.scroll;
        const distance = gesture.distance;
        gesture.moving.forEach((element) => { element.style.translate = `${distance}px 0`; });
      } else {
        const direction = gesture.axis === 'top' ? 1 : -1;
        gesture.distance = Math.max(0, dy * direction);
        // The first part of the drag follows closely, then resistance increases toward the edge.
        gesture.offset = direction * resistedOffset(gesture.distance);
        const offset = gesture.offset;
        gesture.moving.forEach((element) => { element.style.translate = `0 ${offset}px`; });
        if (gesture.axis === 'top' && gesture.canRefresh && !refreshing) {
          document.documentElement.style.setProperty('--vela-pull-progress', String(Math.min(1, offset / refreshOffset)));
          show(offset >= refreshOffset ? 'release' : 'pull', gesture.refreshSlot);
        }
      }
    }

    function finish(cancelled: boolean) {
      const ended = gesture;
      gesture = undefined;
      if (!ended?.axis) return;
      const { distance, moving } = ended;
      moving.forEach((element) => element.style.removeProperty('translate'));
      if (ended.axis === 'horizontal') {
        const dragDistance = Math.abs(distance);
        const deliberate = dragDistance >= Math.min(86, window.innerWidth * 0.22);
        const flick = dragDistance >= 55 && dragDistance / Math.max(1, performance.now() - ended.startedAt) >= 0.75;
        const next = !cancelled && (deliberate || flick)
          ? destination(ended, distance)
          : undefined;
        const duration = reducedMotion.matches ? 0 : next ? 160 : 180;
        opening = true;
        motion = duration ? moving.map((element) => element.animate([
          { translate: `${distance}px 0` },
          { translate: `${next ? Math.sign(distance) * window.innerWidth : 0}px 0` },
        ], { duration, easing: 'cubic-bezier(.22,.7,.3,1)', fill: 'forwards' })) : [];
        const ready = typeof next === 'string' ? preloadMobileTab(next) : Promise.resolve(true);
        swipeTimer = window.setTimeout(async () => {
          const canOpen = await ready;
          if (!active) return;
          opening = false;
          cancelMotion();
          if (!canOpen) return;
          if (typeof next === 'string') void navigate(next, { flushSync: true });
          else next?.();
        }, duration);
        return;
      }

      motion = ended.offset && !reducedMotion.matches ? moving.map((element) => element.animate([
        { translate: `0 ${ended.offset}px` }, { translate: '0 0' },
      ], { duration: edgeReturnDuration, easing: 'ease' })) : [];
      if (ended.axis === 'bottom' || !ended.canRefresh || refreshing) return;
      document.documentElement.style.removeProperty('--vela-pull-progress');
      if (cancelled || ended.offset < refreshOffset) {
        show('');
        return;
      }
      refreshing = true;
      show('loading', ended.refreshSlot);
      const complete = (status: PullFeedback) => {
        if (!active) return;
        show(status, ended.refreshSlot);
        feedbackTimer = window.setTimeout(() => {
          refreshing = false;
          show('');
        }, 550);
      };
      void queryClient.refetchQueries({ type: 'active' }, { throwOnError: true }).then(
        () => complete('updated'),
        () => complete('failed'),
      );
    }

    const end = () => finish(false);
    const cancel = () => finish(true);
    const startNewPointer = (event: PointerEvent) => {
      if (event.isTrusted) lastDrag = undefined;
    };
    const blockClick = (event: MouseEvent) => {
      // Suppress the tap left by the touch sequence, while allowing the swipe's back button click.
      if (event.isTrusted && lastDrag && Date.now() < lastDrag.until &&
          event.target instanceof Element && lastDrag.surface.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('pointerdown', startNewPointer, true);
    document.addEventListener('click', blockClick, true);
    window.addEventListener('touchend', end, true);
    window.addEventListener('touchcancel', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      active = false;
      window.clearTimeout(feedbackTimer);
      window.clearTimeout(swipeTimer);
      cancelMotion();
      gesture?.moving.forEach((element) => element.style.removeProperty('translate'));
      document.documentElement.style.removeProperty('--vela-pull-progress');
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('pointerdown', startNewPointer, true);
      document.removeEventListener('click', blockClick, true);
      window.removeEventListener('touchend', end, true);
      window.removeEventListener('touchcancel', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [pathname, navigate, queryClient, goBack]);

  return feedback.pathname === pathname && (!feedback.slot || feedback.slot.isConnected)
    ? feedback : { pathname, status: '' };
}
