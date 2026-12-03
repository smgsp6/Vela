import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const output = process.env.VELA_NOTIFICATION_TEST_OUTPUT ?? 'test-artifacts/notifications';
const browser = await chromium.launch({ executablePath: process.env.VELA_TEST_BROWSER ?? '/usr/bin/google-chrome' });
await mkdir(output, { recursive: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      locale: 'zh-CN', colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    });
    await context.addInitScript(({ mode }) => {
      localStorage.setItem('theme-mode', mode);
      window.TelegramWebviewProxy = { postEvent() {} };
    }, { mode: theme });
    const items = [
      { id: 5, kind: 'node.down', subject: '合成节点', detail: '', read: false },
      { id: 4, kind: 'node.up', subject: '合成节点名称较长，用来检查同宽布局与换行', detail: '120 ms', read: false },
      { id: 3, kind: 'login.success', subject: 'Vela', detail: '192.0.2.*', read: true },
      { id: 2, kind: 'host.restart', subject: '合成主机', detail: '', read: true },
      { id: 1, kind: 'tls.expiry', subject: 'fixture.example.invalid', detail: '2026-12-18 08:30（北京时间）', read: true },
    ].map((item) => ({ ...item, createdAt: '2026-12-03T04:05:06Z' }));
    let settings = { inbox: ['node.down', 'node.up'], telegram: [], cpu: 80, memory: 80, reportAt: '08:30' };
    let configured = true;
    let socket;
    let inboxRequests = 0;
    await context.routeWebSocket('**/ws', (ws) => { socket = ws; });
    let fail = true;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.endsWith('/csrf-token')) return route.fulfill({ json: { success: true, obj: 'synthetic' } });
      const prefix = '/panel/api/vela-notifications';
      if (!url.pathname.startsWith(prefix)) {
        if (url.pathname.includes('/panel/api/')) return route.fulfill({ json: { success: true, obj: {} } });
        return route.continue();
      }
      const path = url.pathname.slice(prefix.length);
      const unread = items.filter((item) => !item.read).length;
      let obj;
      if (path === '/preferences' && request.method() === 'POST') {
        if (fail) {
          fail = false;
          return route.fulfill({ json: { success: false } });
        }
        settings = request.postDataJSON();
        obj = settings;
      } else if (path === '/preferences') {
        obj = { preferences: settings, configured };
      } else if (path === '/inbox' && url.searchParams.get('count') === '1') {
        obj = { unread };
      } else if (path === '/inbox') {
        inboxRequests++;
        obj = { unread, items, hasMore: false };
      } else if (path === '/inbox/read-all') {
        const through = Number(url.searchParams.get('through'));
        items.filter((item) => item.id <= through).forEach((item) => { item.read = true; });
      } else {
        const [, id, action] = /^\/inbox\/(\d+)(?:\/(read))?$/.exec(path) ?? [];
        obj = items.find((item) => item.id === Number(id));
        if (obj && action === 'read') obj.read = true;
      }
      return route.fulfill({ json: { success: true, obj } });
    });

    const page = await context.newPage();
    await page.goto(origin + '/panel/more');
    await page.getByRole('link', { name: /收件箱/ }).click();
    await page.locator('.vela-notice-preview').first().waitFor();
    const geometry = await page.locator('.vela-notice-preview').evaluateAll((cards) =>
      cards.map((card) => ({ x: card.getBoundingClientRect().x, width: card.getBoundingClientRect().width,
        icons: card.querySelectorAll('.vela-notice-icon').length })));
    assert.equal(geometry.length, 5);
    assert.ok(geometry.every((card) => card.x === geometry[0].x && card.width === geometry[0].width && card.icons === 1));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: `${output}/${theme}-inbox.png` });
    assert.ok(socket, 'the notification check needs the existing WebSocket');
    const previousInboxRequests = inboxRequests;
    const liveRefresh = page.waitForResponse((response) => response.url().endsWith('/vela-notifications/inbox'), { timeout: 2500 });
    socket.send(JSON.stringify({ type: 'invalidate', payload: { type: 'vela-notifications' } }));
    await liveRefresh;
    assert.equal(inboxRequests, previousInboxRequests + 1);
    await page.getByRole('link', { name: /节点已离线/ }).click();
    await page.getByRole('heading', { name: '节点已离线' }).waitFor();
    await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
    await page.getByText('未读 1 条', { exact: true }).waitFor();
    await page.getByRole('button', { name: '全部已读' }).click();
    await page.getByText('未读 0 条', { exact: true }).waitFor();
    await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
    await page.getByRole('link', { name: '通知管理' }).click();
    await page.getByText('使用当前小程序机器人').waitFor();
    const push = page.getByRole('switch', { name: '节点已离线 · Telegram' });
    await push.click();
    const save = page.locator('.vela-managed-footer').getByRole('button', { name: '保存' });
    await save.click();
    await page.getByText('保存失败，修改已保留。').waitFor();
    assert.equal(await push.getAttribute('aria-checked'), 'true');
    await save.click();
    await save.waitFor({ state: 'detached' });
    assert.deepEqual(settings.telegram, ['node.down']);
    assert.deepEqual(settings.inbox, ['node.down', 'node.up']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.goto(origin + '/panel/notifications/settings');
    await page.getByText('使用当前小程序机器人').waitFor();
    await page.screenshot({ path: `${output}/${theme}-settings.png` });
    configured = false;
    await page.goto(origin + '/panel/settings#telegram');
    await page.getByText('请在服务器配置小程序机器人').waitFor();
    assert.ok(await page.getByRole('switch', { name: '节点已离线 · Telegram' }).isDisabled());
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await context.close();
    console.log(`${theme}: equal card width, five icons, inbox read state, preferences save and retry, old entry redirect`);
  }
} finally {
  await browser.close();
}
