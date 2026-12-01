import { useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import purpleHead from '@/assets/vela-slider-purple-head.webp';
import captain from '@/assets/vela-slider-captain.svg';
import spider from '@/assets/vela-slider-spider.svg';
import { signalTelegramSlideComplete } from '@/utils/telegramViewport';

const slideAvatars = { xray: purpleHead, inbound: captain, user: spider };

interface Drag {
  id: number;
  x: number;
  y: number;
  travel: number;
  horizontal: boolean;
  distance: number;
}

interface MobileSlideAddProps {
  label: string;
  variant: 'inbound' | 'user' | 'xray' | 'management';
  caption?: string;
  detail?: ReactNode;
  editorOpen?: boolean;
  reversed?: boolean;
  onPrepare?: () => void;
  onAdd?: () => void;
}

export default function MobileSlideAdd({
  label, variant, caption: customCaption, detail, editorOpen = false, reversed = false, onPrepare, onAdd,
}: MobileSlideAddProps) {
  const { t } = useTranslation();
  const faceGradientId = useId();
  const caption = customCaption ?? t('appearance.slideToAdd', { action: label, defaultValue: 'Slide to add' });
  const drag = useRef<Drag | null>(null);
  const track = useRef<HTMLButtonElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const direction = reversed ? -1 : 1;

  useLayoutEffect(() => {
    const button = track.current;
    if (!button?.hasAttribute('data-completed') || (editorOpen && button.dataset.completed === String(reversed))) return;
    const resetWithoutMotion = button.dataset.completed !== String(reversed)
      || variant === 'inbound' || variant === 'user';
    if (!resetWithoutMotion) delete button.dataset.completed;
    button.style.removeProperty('--vela-slide-offset');
    button.style.removeProperty('--vela-slide-progress');
    if (resetWithoutMotion) {
      // Resolve the cleared transform before turning its transition back on.
      void thumb.current?.offsetWidth;
      delete button.dataset.completed;
    }
  }, [editorOpen, reversed, variant]);

  function reset(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    event.currentTarget.style.removeProperty('--vela-slide-offset');
    event.currentTarget.style.removeProperty('--vela-slide-progress');
  }

  return (
    <button
      ref={track}
      type="button"
      className="vela-slide-add vela-mobile-action-card"
      data-variant={variant}
      data-reversed={reversed || undefined}
      aria-label={variant === 'xray' ? label : caption}
      aria-description={variant === 'xray' ? caption : undefined}
      role={variant === 'xray' ? 'switch' : undefined}
      aria-checked={variant === 'xray' ? reversed : undefined}
      disabled={!onAdd || editorOpen}
      onClick={(event) => {
        if (event.detail === 0) onAdd?.();
      }}
      onPointerDown={(event) => {
        if (!onAdd || !event.isPrimary || event.button !== 0 || !thumb.current) return;
        if (variant === 'xray' && !thumb.current.contains(event.target as Node)) return;
        const button = event.currentTarget;
        const style = getComputedStyle(button);
        const travel =
          button.clientWidth -
          thumb.current.offsetWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight);
        if (travel <= 0) return;
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          travel,
          horizontal: false,
          distance: 0,
        };
        button.setPointerCapture(event.pointerId);
        onPrepare?.();
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        const dx = event.clientX - active.x;
        const dy = Math.abs(event.clientY - active.y);
        if (!active.horizontal) {
          if (dy > 8 && dy >= Math.abs(dx) * 1.15) {
            reset(event);
            return;
          }
          if (Math.abs(dx) <= 8 || Math.abs(dx) <= dy * 1.15) return;
          active.horizontal = true;
          event.currentTarget.dataset.dragging = '';
        }
        const distance = Math.max(0, Math.min(dx * direction, active.travel));
        active.distance = distance;
        event.currentTarget.style.setProperty('--vela-slide-offset', `${distance * direction}px`);
        event.currentTarget.style.setProperty('--vela-slide-progress', String(distance / active.travel));
      }}
      onPointerUp={(event) => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        const releaseDistance = (event.clientX - active.x) * direction;
        const threshold = active.travel * (variant === 'xray' ? 0.9 : 0.78);
        // Allow a small slip on release after the last drag sample reached the end zone.
        const reachedEnd = variant === 'xray' && active.distance >= threshold
          && releaseDistance >= active.distance - 10;
        const complete = active.horizontal && (releaseDistance >= threshold || reachedEnd);
        reset(event);
        if (complete && onAdd) {
          const button = event.currentTarget;
          button.dataset.completed = String(reversed);
          button.style.setProperty('--vela-slide-offset', `${active.travel * direction}px`);
          button.style.setProperty('--vela-slide-progress', '1');
          signalTelegramSlideComplete();
          onAdd();
        }
      }}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
    >
      <span ref={thumb} className="vela-slide-add-thumb">
        {variant === 'management' ? (
          <svg className="vela-slide-add-face" viewBox="0 0 54 44" aria-hidden="true">
            <defs>
              <radialGradient id={faceGradientId} cx=".42" cy=".28" r=".78">
                <stop stopColor="#FFFDF9" />
                <stop offset=".62" stopColor="#F5F2ED" />
                <stop offset="1" stopColor="#D1CBC5" />
              </radialGradient>
            </defs>
            <path
              d="M1 22C1 11 11 5 27 5S53 11 53 22 43 39 27 39 1 34 1 22Z"
              fill={`url(#${faceGradientId})`}
              stroke="#C8C2BC"
              strokeWidth=".6"
            />
            <path d="M16.5 21.5h21" stroke="#171719" strokeWidth="1.1" />
            <circle cx="16.5" cy="21.5" r="3.2" fill="#171719" />
            <circle cx="37.5" cy="21.5" r="3.2" fill="#171719" />
          </svg>
        ) : (
          <img className="vela-slide-add-avatar" src={slideAvatars[variant]} alt="" draggable={false} />
        )}
      </span>
      <span className="vela-slide-add-copy" aria-hidden="true">
        {detail}
        <span key={variant === 'xray' ? caption : undefined} className="vela-slide-add-label">{caption}</span>
      </span>
    </button>
  );
}
