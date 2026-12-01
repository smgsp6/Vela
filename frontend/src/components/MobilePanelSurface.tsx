import { createContext, useEffect, useEffectEvent, useId, useRef, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { LeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction, requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import './MobilePanelSurface.css';

const focusable = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
export const MobilePanelScope = createContext(false);

interface MobilePanelSurfaceProps {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  navigation?: ReactNode;
  className?: string;
  mode: 'screen' | 'sheet';
  onClose?: () => void;
  zIndex?: number;
  scrollKey?: string;
  id?: string;
  backPriority?: number;
  nativeNavigation?: boolean;
  layerRef?: Ref<HTMLDivElement>;
}

export default function MobilePanelSurface({
  title,
  children,
  footer,
  navigation,
  className,
  mode,
  onClose,
  zIndex,
  scrollKey,
  id,
  backPriority = mode === 'sheet' ? 2 : 1,
  nativeNavigation = false,
  layerRef,
}: MobilePanelSurfaceProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const pane = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  function dismissKeyboard() {
    if (!dismissMobileKeyboard()) return false;
    requestTelegramHideKeyboard();
    return true;
  }

  function close() {
    if (dismissKeyboard()) return;
    onClose?.();
  }

  const closeFromTelegram = useEffectEvent(() => {
    if (mode === 'screen' && document.querySelector(
      '.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open',
    )) return;
    onClose?.();
  });

  useEffect(() => {
    const panel = document.querySelector<HTMLElement>('.vela-panel-surface');
    const previous = document.activeElement;
    const layer = pane.current?.closest<HTMLElement>('.vela-mobile-panel-layer');
    const underlying = Array.from(document.querySelectorAll<HTMLElement>('.vela-mobile-panel-layer'))
      .filter((element) => element !== layer && !element.inert).at(-1);
    const previousInert = panel?.inert ?? false;
    if (panel) panel.inert = true;
    if (underlying) underlying.inert = true;
    pane.current?.focus({ preventScroll: true });
    return () => {
      if (panel) panel.inert = previousInert;
      if (underlying) underlying.inert = false;
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  const isClosable = Boolean(onClose);
  useEffect(() => {
    if (!isClosable) return;
    return registerTelegramBackAction(() => closeFromTelegram(), backPriority);
  }, [isClosable, backPriority]);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [scrollKey]);

  return createPortal(
    <MobilePanelScope value>
      <div
        ref={layerRef}
        className={['vela-mobile-panel-layer', className].filter(Boolean).join(' ')}
        data-mode={mode}
        style={{ zIndex }}
      >
        <section
          className="vela-mobile-panel-pane"
          id={id}
          ref={pane}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          onKeyDown={(event) => {
            if (!event.currentTarget.contains(event.target as Node)) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            } else if (event.key === 'Tab') {
              const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(focusable))
                .filter((element) => !element.matches(':disabled') && element.getClientRects().length > 0);
              const first = controls[0];
              const last = controls.at(-1);
              if (event.shiftKey && (document.activeElement === first || document.activeElement === pane.current)) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }
          }}
        >
          <header className="vela-mobile-panel-heading">
            {onClose && !nativeNavigation && (
              <button
                type="button"
                className="vela-mobile-panel-back"
                aria-label={t('close')}
                onMouseDown={(event) => {
                  if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
                }}
                onClick={close}
              >
                <LeftOutlined aria-hidden />
              </button>
            )}
            <h1 id={headingId}>{title}</h1>
            {!nativeNavigation && (
              <button
                type="button"
                className="vela-mobile-panel-keyboard-done"
                onMouseDown={(event) => event.preventDefault()}
                onClick={dismissKeyboard}
              >
                {t('done')}
              </button>
            )}
          </header>
          {navigation}
          <div ref={scroll} className="vela-mobile-panel-scroll">
            {children}
          </div>
          {footer && <footer className="vela-mobile-panel-footer">{footer}</footer>}
        </section>
      </div>
    </MobilePanelScope>,
    document.body,
  );
}
