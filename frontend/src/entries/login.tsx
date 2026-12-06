import { createRoot } from 'react-dom/client';
import 'antd/dist/reset.css';
import '@/styles/utils.css';
import '@/styles/telegram-entry.css';

import { installMobileKeyboardViewport } from '@/utils/mobileKeyboardViewport';
import { keepTelegramExpanded } from '@/utils/telegramViewport';
import { applyDocumentTitle } from '@/utils';
import { ThemeProvider } from '@/hooks/useTheme';
import VelaBrandMark from '@/components/VelaBrandMark';
import { noticeLaunchPath, rememberLoginNotice } from '@/pages/notifications/notificationApi';
import VelaBrandHeader from '@/components/VelaBrandHeader';

installMobileKeyboardViewport();
applyDocumentTitle();

async function start() {
  const host = document.getElementById('app');
  if (!host) return;
  const root = createRoot(host);

  function renderTelegramEntry(text: string) {
    document.documentElement.lang = 'zh-CN';
    root.render(
      <ThemeProvider>
        <main className="vela-telegram-entry">
          <VelaBrandHeader />
          <section>
            <VelaBrandMark className="vela-entry-brand" size={68} />
            <h1>Vela</h1>
            <p role="status">{text}</p>
          </section>
        </main>
      </ThemeProvider>,
    );
  }

  const launch = new URLSearchParams(window.location.hash.slice(1));
  const initData = launch.get('tgWebAppData');
  if (initData) {
    keepTelegramExpanded(launch.get('tgWebAppVersion'));
    renderTelegramEntry('正在验证 Telegram 管理员身份…');
    history.replaceState(history.state, '', window.location.pathname + window.location.search);
    const base = window.X_UI_BASE_PATH || '/';
    try {
      const response = await fetch(base + 'telegram-login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token':
            document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || '',
        },
        body: JSON.stringify({ initData }),
      });
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'));
        const wait = Number.isInteger(seconds) && seconds > 0 ? `${seconds} 秒后` : '稍后';
        renderTelegramEntry(`登录尝试过于频繁，请${wait}从机器人重新打开小程序。`);
        return;
      }
      if (response.ok) {
        const result = await response.json() as { success?: boolean; loginNoticeId?: unknown };
        if (result.success === true) {
          const destination = noticeLaunchPath(initData, window.location.search);
          rememberLoginNotice(destination ? undefined : result.loginNoticeId);
          window.location.replace(base + 'panel/' + destination);
          return;
        }
      }
    } catch {
      // The same retry instructions apply when the connection drops mid-login.
    }
    renderTelegramEntry('Telegram 身份验证失败，请关闭小程序后从机器人重新打开。');
    return;
  }

  renderTelegramEntry('请从 Telegram 机器人打开小程序。');
}

void start();
