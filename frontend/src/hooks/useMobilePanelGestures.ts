import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router';

import { MOBILE_PANEL_TABS, preloadMobileTab } from '@/routes/panelRoutes';

const gestureLocks =
  '.vela-brand-header, .vela-mobile-nav, input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], ' +
  '[role="combobox"], .vela-notice-banner';
const horizontalLocks = '[role="slider"], .ant-table-content, .ant-tabs-nav, .vela-slide-add';
const gestureSurfaces = '.vela-panel-surface :is(.content-area, .vela-inbound-settings-scroll, .vela-mobile-panel-scroll)';
const inboundBack = '.vela-inbound-settings-back, .vela-mobile-panel-back';
const refreshDistance = 110;

type Gesture = {
  target: HTMLElement;
  x: number;
  y: number;
  canPull: boolean;
  canSwipe: boolean;
  scroll: number;
  back?: () => void;
  axis?: 'horizontal' | 'pull';
  distance: number;
};

type PullFeedback = '' | 'pull' | 'release' | 'loading' | 'updated' | 'failed';

export function useMobilePanelGestures(pathname: string, navigate: NavigateFunction, goBack: () => void) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ pathname: string; status: PullFeedback }>({ pathname, status: '' });

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 768px)');
    let gesture: Gesture | undefined;
    let feedbackTimer = 0;
    let refreshing = false;
    let active = true;
    let opening = false;
    let swipeTimer = 0;
    let swipeAnimation: Animation | undefined;
    let lastDrag: { surface: HTMLElement; until: number } | undefined;

    function show(status: PullFeedback) {
      setFeedback((previous) =>
        previous.pathname === pathname && previous.status === status ? previous : { pathname, status },
      );
    }

    function adjacentTab(distance: number) {
      const tab = MOBILE_PANEL_TABS.indexOf(pathname);
      return MOBILE_PANEL_TABS[tab + (distance > 0 ? -1 : 1)];
    }

    function destination(drag: Gesture, distance: number) {
      return drag.back ? (distance > 0 ? drag.back : undefined) : adjacentTab(distance);
    }

    function start(event: TouchEvent) {
      if (gesture) finish(true);
      const target = event.target;
      if (!mobile.matches || opening || event.touches.length !== 1 ||
          !(target instanceof Element) || document.documentElement.hasAttribute('data-vela-keyboard') ||
          document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open, .vela-mobile-panel-layer:is([data-mode="sheet"], [data-mode="confirm"])')) return;

      const screen = target.closest<HTMLElement>('.vela-mobile-panel-layer[data-mode="screen"]:not([inert])');
      const lock = target.closest(gestureLocks);
      if (lock && lock !== screen?.querySelector(':scope > [role="dialog"]')) return;
      const content = screen
        ? target.closest<HTMLElement>('.vela-mobile-panel-scroll')
        : target.closest<HTMLElement>(gestureSurfaces);
      if (!content) return;
      let nestedScrollY = false;
      for (let node: Element | null = target; node && node !== content; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.scrollWidth > node.clientWidth && /auto|scroll/.test(style.overflowX)) return;
        if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(style.overflowY)) nestedScrollY = true;
      }
      const page = screen ?? content.closest('.vela-inbound-settings, .vela-mobile-panel-page');
      const button = (page ?? content).querySelector<HTMLButtonElement>(
        page ? inboundBack : '.vela-inbound-batch-back, .vela-client-batch-back',
      );
      if ((page && !button) || button?.disabled) return;
      const touch = event.touches[0];
      gesture = {
        target: content,
        x: touch.clientX,
        y: touch.clientY,
        // Draft screens keep their own data and native scroll behavior.
        canPull: !page && !nestedScrollY && content.scrollTop <= 1 && !target.closest('[role="slider"]'),
        canSwipe: !target.closest(horizontalLocks),
        scroll: content.scrollTop,
        back: button ? () => button.click() : MOBILE_PANEL_TABS.includes(pathname) ? undefined : goBack,
        distance: 0,
      };
    }

    function move(event: TouchEvent) {
      if (!gesture || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.axis) {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          gesture.axis = dy > 0 && gesture.canPull && !refreshing ? 'pull' : undefined;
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
      if (gesture.axis === 'horizontal') {
        const limit = window.innerWidth * 0.45;
        gesture.distance = Math.max(-limit, Math.min(limit, dx));
        gesture.target.scrollTop = gesture.scroll;
        gesture.target.style.translate = `${gesture.distance}px 0`;
      } else {
        gesture.distance = dy;
        show(dy >= refreshDistance ? 'release' : 'pull');
      }
    }

    function finish(cancelled: boolean) {
      const ended = gesture;
      gesture = undefined;
      if (!ended?.axis) return;
      const { distance, target } = ended;
      if (ended.axis === 'horizontal') {
        const minimum = Math.min(90, window.innerWidth * 0.22);
        const next = !cancelled && Math.abs(distance) >= minimum
          ? destination(ended, distance)
          : undefined;
        const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150;
        opening = true;
        target.style.removeProperty('translate');
        swipeAnimation = target.animate([
          { translate: `${distance}px 0` },
          { translate: `${next ? Math.sign(distance) * window.innerWidth : 0}px 0` },
        ], { duration, easing: 'ease', fill: 'forwards' });
        const ready = typeof next === 'string' ? preloadMobileTab(next) : Promise.resolve(true);
        swipeTimer = window.setTimeout(async () => {
          const canOpen = await ready;
          if (!active) return;
          opening = false;
          swipeAnimation?.cancel();
          swipeAnimation = undefined;
          if (!canOpen) return;
          if (typeof next === 'string') void navigate(next, { flushSync: true });
          else next?.();
        }, duration);
        return;
      }

      if (cancelled || distance < refreshDistance) {
        show('');
        return;
      }
      refreshing = true;
      show('loading');
      const complete = (status: PullFeedback) => {
        if (!active) return;
        show(status);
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
      swipeAnimation?.cancel();
      gesture?.target.style.removeProperty('translate');
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('pointerdown', startNewPointer, true);
      document.removeEventListener('click', blockClick, true);
      window.removeEventListener('touchend', end, true);
      window.removeEventListener('touchcancel', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [pathname, navigate, queryClient, goBack]);

  return feedback.pathname === pathname ? feedback.status : '';
}
