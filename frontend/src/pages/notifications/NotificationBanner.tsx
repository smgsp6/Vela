import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BellOutlined, CloseOutlined, RightOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import type { PanelBackState } from '@/routes/PanelBackState';
import { noticeSecondBeatMs, playNoticeChime, preparePanelChime } from '@/utils/panelChime';
import { getNoticeData, noticeKey, takeLoginNotice, type Notice, type NoticePage } from './notificationApi';

const bannerDuration = 7000;
const edgeFlashDuration = 560;
const keyboardAttribute = 'data-vela-keyboard';
type BannerNotice = Pick<Notice, 'id' | 'kind'>;

function keyboardVisible() {
  return document.documentElement.hasAttribute(keyboardAttribute);
}

function subscribeKeyboard(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributeFilter: [keyboardAttribute] });
  return () => observer.disconnect();
}

function pageIsVisible() {
  return !document.hidden;
}

function subscribePageVisibility(callback: () => void) {
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}

export default function NotificationBanner() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const lastSeenId = useRef<number | null>(null);
  const lastAnnouncedId = useRef<number>(0);
  const screenEdge = useRef<HTMLDivElement>(null);
  const pending = useRef<BannerNotice>(undefined);
  const [notice, setNotice] = useState<BannerNotice>();
  const keyboardOpen = useSyncExternalStore(subscribeKeyboard, keyboardVisible);
  const pageVisible = useSyncExternalStore(subscribePageVisibility, pageIsVisible);
  const latest = useQuery({
    queryKey: [...noticeKey, 'banner'],
    queryFn: () => getNoticeData<NoticePage>('/inbox'),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 10_000,
    retry: false,
  });
  useEffect(() => {
    const gestures = ['click', 'touchend', 'keydown'];
    for (const gesture of gestures) document.addEventListener(gesture, preparePanelChime, true);
    return () => {
      for (const gesture of gestures) document.removeEventListener(gesture, preparePanelChime, true);
    };
  }, []);

  useEffect(() => {
    if (!pageVisible || !latest.isFetchedAfterMount || !latest.data) return;
    const previous = lastSeenId.current;
    const { items } = latest.data;
    if (!Array.isArray(items)) return;
    lastSeenId.current = Math.max(previous ?? 0, items[0]?.id ?? 0);
    const loginNoticeId = previous === null ? takeLoginNotice() : undefined;
    const next = items.find((item) => !item.read && (previous === null
      ? item.id === loginNoticeId && item.kind === 'login.success'
      : item.id > previous));
    if (!next) return;
    const value = { id: next.id, kind: next.kind };
    if (keyboardVisible()) {
      pending.current = value;
    } else {
      pending.current = undefined;
      setNotice(value);
    }
  }, [latest.data, latest.isFetchedAfterMount, pageVisible]);

  useEffect(() => {
    if (keyboardOpen || !pageVisible || !pending.current) return;
    setNotice(pending.current);
    pending.current = undefined;
  }, [keyboardOpen, pageVisible]);

  useEffect(() => {
    if (!notice || keyboardOpen) return;
    const timer = window.setTimeout(() => setNotice(undefined), bannerDuration);
    return () => window.clearTimeout(timer);
  }, [notice, keyboardOpen]);

  const visible = !keyboardOpen && notice && pathname !== `/notifications/${notice.id}` ? notice : undefined;
  const visibleId = visible?.id;
  useEffect(() => {
    if (!visibleId || visibleId <= lastAnnouncedId.current || document.hidden) return;
    lastAnnouncedId.current = visibleId;
    const edge = screenEdge.current;
    if (edge && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const animation of edge.getAnimations()) animation.cancel();
      edge.animate([
        { opacity: 1, offset: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 0, offset: 0.28 },
        { opacity: 0, offset: noticeSecondBeatMs / edgeFlashDuration },
        { opacity: 1, offset: 0.5 },
        { opacity: 1, offset: 0.64 },
        { opacity: 0, offset: 1 },
      ], edgeFlashDuration);
    }
    playNoticeChime();
  }, [visibleId]);

  const title = visible
    ? t(`velaNotifications.events.${visible.kind.replace('.', '_')}`, { defaultValue: t('velaNotifications.detail') })
    : '';
  return (
    <>
      {createPortal(<div ref={screenEdge} className="vela-notice-screen-edge" aria-hidden="true" />, document.body)}
      <span className="vela-notice-announcement" role="status" aria-atomic="true">{title}</span>
      {visible && (
        <div className="vela-notice-banner" key={visible.id}>
          <Link to={`/notifications/${visible.id}`} aria-label={title}
            state={pathname === '/notifications' ? { panelBackTo: pathname } satisfies PanelBackState : undefined}
            onClick={() => setNotice(undefined)}>
            <BellOutlined aria-hidden="true" />
            <span className="vela-notice-banner-copy">
              <span>{t('velaNotifications.inbox')}</span>
              <strong>{title}</strong>
            </span>
            <RightOutlined aria-hidden="true" />
          </Link>
          <button type="button" aria-label={t('close')} onClick={() => setNotice(undefined)}>
            <CloseOutlined aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
