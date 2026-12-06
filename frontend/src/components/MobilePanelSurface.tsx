import { createContext, useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard, isMobileKeyboardField } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction, requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import './MobilePanelSurface.css';
import './ManagementMobile.css';

const focusable = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
const portalStacks = new WeakMap<HTMLElement, { initialInert: boolean; layers: HTMLElement[] }>();
export const MobilePanelScope = createContext(false);
export const MobilePanelPageContext = createContext(false);
export const MobilePanelPageHost = createContext<HTMLElement | null>(null);

interface MobilePanelSurfaceProps {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  navigation?: ReactNode;
  className?: string;
  mode: 'screen' | 'sheet' | 'confirm';
  onClose?: () => void;
  closeDisabled?: boolean;
  zIndex?: number;
  scrollKey?: string;
  id?: string;
  backPriority?: number;
  backLabel?: string;
  nestedPage?: boolean;
  telegramBack?: boolean;
  bottomBack?: boolean;
  visible?: boolean;
}

export default function MobilePanelSurface({
  title,
  children,
  footer,
  navigation,
  className,
  mode,
  onClose,
  closeDisabled = false,
  zIndex,
  scrollKey,
  id,
  backPriority = mode === 'screen' ? 1 : 2,
  backLabel,
  nestedPage = false,
  telegramBack = true,
  bottomBack = false,
  visible = true,
}: MobilePanelSurfaceProps) {
  const { t } = useTranslation();
  const inlinePage = useContext(MobilePanelPageContext);
  const pageHost = useContext(MobilePanelPageHost);
  const confirmation = mode === 'confirm';
  const nestedHost = !confirmation && nestedPage && !inlinePage ? pageHost : null;
  const page = !confirmation && (inlinePage || !!nestedHost);
  const panelChrome = mode === 'screen' && bottomBack && !page;
  const headingId = useId();
  const descriptionId = confirmation && children != null ? `${headingId}-description` : undefined;
  const pane = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef(new Map<string, number>());

  function dismissKeyboard() {
    if (!dismissMobileKeyboard()) return false;
    requestTelegramHideKeyboard();
    return true;
  }

  function close() {
    if (dismissKeyboard()) return;
    if (!closeDisabled) onClose?.();
  }

  const closeFromTelegram = useEffectEvent(() => {
    if (mode === 'screen' && document.querySelector(
      '.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open',
    )) return;
    if (!closeDisabled) onClose?.();
  });

  useEffect(() => {
    if (!visible) return;
    if (page) {
      const previous = document.activeElement;
      const previousScroll = nestedHost && previous instanceof HTMLElement
        ? previous.closest<HTMLElement>('.vela-mobile-panel-scroll, .vela-inbound-settings-scroll, .content-area')
        : null;
      const scrollTop = previousScroll?.scrollTop;
      pane.current?.focus({ preventScroll: true });
      return () => {
        if (nestedHost && previous instanceof HTMLElement && previous.isConnected) {
          requestAnimationFrame(() => {
            if (previousScroll?.isConnected && scrollTop !== undefined) previousScroll.scrollTop = scrollTop;
            if (document.activeElement === document.body &&
                !isMobileKeyboardField(previous)) {
              previous.focus({ preventScroll: true });
            }
          });
        }
      };
    }
    const panel = document.querySelector<HTMLElement>('.vela-panel-surface');
    const previous = document.activeElement;
    const layer = pane.current?.closest<HTMLElement>('.vela-mobile-panel-layer');
    const stack = panel && layer ? portalStacks.get(panel) ?? { initialInert: panel.inert, layers: [] } : null;
    if (panel && layer && stack) {
      portalStacks.set(panel, stack);
      const underlying = stack.layers.at(-1);
      if (underlying) underlying.inert = true;
      stack.layers.push(layer);
      panel.inert = true;
    }
    pane.current?.focus({ preventScroll: true });
    return () => {
      const wasTop = !stack || stack.layers.at(-1) === layer;
      if (panel && layer && stack) {
        stack.layers = stack.layers.filter((item) => item !== layer);
        const top = stack.layers.at(-1);
        if (top) top.inert = false;
        else {
          panel.inert = stack.initialInert;
          portalStacks.delete(panel);
        }
      }
      if (wasTop && previous instanceof HTMLElement && previous.isConnected &&
          !previous.closest('[inert]') && !isMobileKeyboardField(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [page, nestedHost, visible]);

  const isClosable = Boolean(onClose);
  const showFooterBack = (page && isClosable) || bottomBack;
  useEffect(() => {
    if (!visible || !isClosable || page || !telegramBack) return;
    return registerTelegramBackAction(() => closeFromTelegram(), backPriority);
  }, [visible, isClosable, backPriority, page, telegramBack]);

  useLayoutEffect(() => {
    const scroller = scroll.current;
    if (!scroller || !scrollKey || !visible) return;
    const positions = scrollPositions.current;
    scroller.scrollTop = positions.get(scrollKey) ?? 0;
    const remember = () => positions.set(scrollKey, scroller.scrollTop);
    scroller.addEventListener('scroll', remember, { passive: true });
    return () => scroller.removeEventListener('scroll', remember);
  }, [scrollKey, visible]);

  const surface = (
    <MobilePanelPageContext value={false}>
      <MobilePanelScope value>
        <div
          className={[page ? 'vela-mobile-panel-page' : 'vela-mobile-panel-layer', className].filter(Boolean).join(' ')}
          data-mode={page ? 'page' : mode}
          data-bottom-back={showFooterBack || undefined}
          data-panel-chrome={panelChrome || undefined}
          data-panel-navigation={Boolean(navigation) || undefined}
          hidden={!visible}
          style={{ zIndex }}
        >
          <section
            className="vela-mobile-panel-pane"
            id={id}
            ref={pane}
            tabIndex={-1}
            role={page ? undefined : 'dialog'}
            aria-modal={page ? undefined : true}
            aria-labelledby={headingId}
            aria-describedby={descriptionId}
            onKeyDown={(event) => {
              if (!event.currentTarget.contains(event.target as Node)) return;
              if (event.key === 'Escape') {
                event.preventDefault();
                close();
              } else if (!page && event.key === 'Tab') {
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
            <header className={panelChrome ? 'vela-mobile-panel-heading vela-panel-title-chrome' : 'vela-mobile-panel-heading'}>
              {onClose && !page && !confirmation && !bottomBack && (
                <button
                  type="button"
                  className="vela-mobile-panel-back"
                  aria-label={backLabel ?? t('close')}
                  disabled={closeDisabled}
                  onMouseDown={(event) => {
                    if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
                  }}
                  onClick={close}
                >
                  <LeftOutlined aria-hidden />
                  {backLabel}
                </button>
              )}
              <h1 id={headingId}>{title}</h1>
              {!confirmation && (
                <button
                  type="button"
                  className="vela-mobile-panel-keyboard-done"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={dismissKeyboard}
                >
                  {t('done')}
                </button>
              )}
            </header>
            {navigation}
            {mode === 'screen' && <div className="vela-panel-pull-slot" />}
            <div id={descriptionId} ref={scroll} className="vela-mobile-panel-scroll">
              {children}
            </div>
            {(footer || showFooterBack) && (
              <footer className={['vela-mobile-panel-footer', (page || panelChrome) && 'vela-mobile-bottom-bar',
                bottomBack && 'vela-management-footer-bar'].filter(Boolean).join(' ')}
                onPointerDown={(event) => {
                  if (document.documentElement.hasAttribute('data-vela-keyboard') &&
                      event.target instanceof Element && event.target.closest('button')) event.preventDefault();
                }}>
                {showFooterBack && (
                  <button type="button" className="vela-mobile-panel-back" disabled={!isClosable || closeDisabled}
                    onMouseDown={(event) => {
                      if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
                    }}
                    onClick={close}>
                    <LeftOutlined aria-hidden />
                    {t('appearance.back', { defaultValue: 'Back' })}
                  </button>
                )}
                {footer}
              </footer>
            )}
          </section>
        </div>
      </MobilePanelScope>
    </MobilePanelPageContext>
  );
  if (nestedHost) return createPortal(surface, nestedHost);
  return page ? surface : createPortal(surface, document.body);
}
