import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router';

import { MOBILE_PANEL_TABS, preloadMobileTab } from '@/routes/panelRoutes';

const gestureLocks =
  'a, button, input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], ' +
  '[role="slider"], .ant-table-content, .ant-tabs-nav, .vela-slide-add';
const refreshDistance = 110;

type Gesture = {
  target: HTMLElement;
  x: number;
  y: number;
  atTop: boolean;
  axis?: 'horizontal' | 'pull';
  distance: number;
};

export function useMobilePanelGestures(pathname: string, navigate: NavigateFunction): string {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState({ pathname, label: '' });
  const ignoreClickUntil = useRef(0);

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 768px)');
    let gesture: Gesture | undefined;
    let feedbackTimer = 0;
    let refreshing = false;
    let active = true;
    let opening = false;

    function show(label: string) {
      setFeedback((previous) =>
        previous.pathname === pathname && previous.label === label ? previous : { pathname, label },
      );
    }

    function adjacentTab(distance: number) {
      const tab = MOBILE_PANEL_TABS.indexOf(pathname);
      if (tab < 0) return distance > 0 ? '/more' : undefined;
      return MOBILE_PANEL_TABS[tab + (distance > 0 ? -1 : 1)];
    }

    function start(event: TouchEvent) {
      if (gesture) finish(true);
      const target = event.target;
      if (!mobile.matches || opening || event.touches.length !== 1 ||
          !(target instanceof Element) || target.closest(gestureLocks) ||
          document.documentElement.hasAttribute('data-vela-keyboard') ||
          document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open')) return;

      const content = target.closest<HTMLElement>('.vela-panel-surface .content-area');
      if (!content) return;
      const touch = event.touches[0];
      gesture = {
        target: content,
        x: touch.clientX,
        y: touch.clientY,
        atTop: content.scrollTop <= 1,
        distance: 0,
      };
    }

    function move(event: TouchEvent) {
      if (!gesture || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.axis) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          gesture.axis = adjacentTab(dx) ? 'horizontal' : undefined;
        } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.3) {
          gesture.axis = dy > 0 && gesture.atTop && !refreshing ? 'pull' : undefined;
        } else {
          return;
        }
      }
      if (!gesture.axis || !event.cancelable) {
        finish(true);
        return;
      }

      event.preventDefault();
      ignoreClickUntil.current = Date.now() + 400;
      gesture.distance = gesture.axis === 'horizontal' ? dx : dy;
      if (gesture.axis === 'pull') show(dy >= refreshDistance ? '松开刷新' : '下拉刷新');
    }

    function finish(cancelled: boolean) {
      const ended = gesture;
      gesture = undefined;
      if (!ended?.axis) return;
      const { distance, target } = ended;
      if (ended.axis === 'horizontal') {
        const minimum = Math.min(90, Math.max(42, target.clientWidth * 0.22));
        const destination = !cancelled && Math.abs(distance) >= minimum
          ? adjacentTab(distance)
          : undefined;
        if (!destination) return;
        opening = true;
        void preloadMobileTab(destination).then((ready) => {
          if (!active) return;
          opening = false;
          if (ready) void navigate(destination, { flushSync: true });
        });
        return;
      }

      if (cancelled || distance < refreshDistance) {
        show('');
        return;
      }
      refreshing = true;
      show('正在刷新…');
      const complete = (label: string) => {
        if (!active) return;
        show(label);
        feedbackTimer = window.setTimeout(() => {
          refreshing = false;
          show('');
        }, 550);
      };
      void queryClient.refetchQueries({ type: 'active' }, { throwOnError: true }).then(
        () => complete('已更新'),
        () => complete('刷新失败'),
      );
    }

    const end = () => finish(false);
    const cancel = () => finish(true);
    const blockClick = (event: MouseEvent) => {
      if (Date.now() < ignoreClickUntil.current && event.target instanceof Element &&
          event.target.closest('.vela-panel-surface .content-area')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('click', blockClick, true);
    window.addEventListener('touchend', end, true);
    window.addEventListener('touchcancel', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      active = false;
      window.clearTimeout(feedbackTimer);
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('click', blockClick, true);
      window.removeEventListener('touchend', end, true);
      window.removeEventListener('touchcancel', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [pathname, navigate, queryClient]);

  return feedback.pathname === pathname ? feedback.label : '';
}
