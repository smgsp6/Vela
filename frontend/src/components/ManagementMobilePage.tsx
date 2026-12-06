import { createContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { LeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import type { PanelBackState } from '@/routes/PanelBackState';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import './ManagementMobilePage.css';

export const ManagementPageActions = createContext<ReactNode>(null);

export default function ManagementMobilePage({
  title, heading = title, backTo = '/more', actions, initialScrollTop = 0, children,
}: {
  title: string;
  heading?: ReactNode;
  backTo?: string;
  actions?: ReactNode;
  initialScrollTop?: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const page = useRef<HTMLElement>(null);
  const scrollOnOpen = useRef(initialScrollTop);

  useLayoutEffect(() => {
    page.current?.closest('.content-area')?.scrollTo(0, scrollOnOpen.current);
  }, [location.hash]);

  function back() {
    if (dismissMobileKeyboard()) {
      requestTelegramHideKeyboard();
      return;
    }
    if ((location.state as PanelBackState | null)?.panelBackTo === backTo) {
      void navigate(-1);
    } else {
      void navigate(backTo, { replace: true });
    }
  }

  return (
    <ManagementPageActions value={actions}>
      <section className="vela-managed-page" ref={page} aria-label={title}>
        <header className="vela-managed-header"><h1>{heading}</h1></header>
        <div className="vela-managed-body">{children}</div>
        <footer className="vela-mobile-bottom-bar vela-managed-footer">
          <button type="button" className="vela-mobile-panel-back"
            onPointerDown={(event) => {
              if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
            }} onClick={back}>
            <LeftOutlined aria-hidden />
            {t('appearance.back')}
          </button>
          {actions}
        </footer>
      </section>
    </ManagementPageActions>
  );
}

export function ManagementSectionLink({ to, children }: { to: string; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <Link className="vela-managed-section-link" to={to}
      state={{ panelBackTo: pathname } satisfies PanelBackState}>
      {children}
    </Link>
  );
}
