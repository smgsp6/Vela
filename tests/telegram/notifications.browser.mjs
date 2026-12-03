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
      window.TelegramWebviewProxy = {
        postEvent(event) {
          const receive = window.TelegramGameProxy?.receiveEvent;
          if (event === 'web_app_request_fullscreen') receive?.('fullscreen_changed', { is_fullscreen: true });
          if (event === 'web_app_request_safe_area') receive?.('safe_area_changed', { top: 47, bottom: 34, left: 0, right: 0 });
          if (event === 'web_app_request_content_safe_area') receive?.('content_safe_area_changed', { top: 49, bottom: 0, left: 0, right: 0 });
          if (event === 'web_app_request_viewport') receive?.('viewport_changed', { height: 844, is_expanded: true, is_state_stable: true });
        },
      };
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
        if (obj && obj.kind === 'login.success' && !action) obj = { ...obj, detail: '192.0.2.42' };
      }
      return route.fulfill({ json: { success: true, obj } });
    });

    const page = await context.newPage();
    const touch = await context.newCDPSession(page);
    async function drag(x, y, dx, dy) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const fraction of [0.2, 0.4, 0.6, 0.8, 1]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: Math.round(x + dx * fraction), y: Math.round(y + dy * fraction) }],
        });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    async function goBackBySwipe() {
      const footer = await page.locator('.vela-managed-footer').boundingBox();
      await drag(30, Math.round(footer.y - 85), 190, 0);
    }
    await page.goto(origin + '/panel/more');
    await page.getByRole('link', { name: /收件箱/ }).click();
    await page.locator('.vela-notice-preview').first().waitFor();
    const geometry = await page.locator('.vela-notice-preview').evaluateAll((cards) =>
      cards.map((card) => ({ x: card.getBoundingClientRect().x, width: card.getBoundingClientRect().width,
        icons: card.querySelectorAll('.vela-notice-icon').length })));
    assert.equal(geometry.length, 5);
    assert.ok(geometry.every((card) => card.x === geometry[0].x && card.width === geometry[0].width && card.icons === 1));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const unreadDot = page.locator('.vela-notice-next i').first();
    assert.deepEqual(await unreadDot.evaluate((dot) => {
      const styles = getComputedStyle(dot);
      return [styles.backgroundColor, styles.animationName];
    }), [theme === 'dark' ? 'rgb(88, 166, 255)' : 'rgb(36, 94, 148)', 'none']);
    await page.screenshot({ path: `${output}/${theme}-inbox.png` });
    assert.ok(socket, 'the notification check needs the existing WebSocket');
    const previousInboxRequests = inboxRequests;
    const liveRefresh = page.waitForResponse((response) => response.url().endsWith('/vela-notifications/inbox'), { timeout: 2500 });
    socket.send(JSON.stringify({ type: 'invalidate', payload: { type: 'vela-notifications' } }));
    await liveRefresh;
    assert.equal(inboxRequests, previousInboxRequests + 1);
    await page.getByRole('link', { name: /节点已离线/ }).click();
    await page.getByRole('heading', { name: '节点已离线' }).waitFor();
    await goBackBySwipe();
    await page.waitForURL(origin + '/panel/notifications');
    await page.getByText('未读 1 条', { exact: true }).waitFor();
    await page.getByRole('link', { name: /Vela 登录成功/ }).click();
    await page.getByText('登录 IP 192.0.2.42', { exact: true }).waitFor();
    await page.screenshot({ path: `${output}/${theme}-login-detail.png` });
    await goBackBySwipe();
    await page.waitForURL(origin + '/panel/notifications');
    await page.getByRole('button', { name: '全部已读' }).click();
    await page.getByText('未读 0 条', { exact: true }).waitFor();
    await goBackBySwipe();
    await page.getByRole('link', { name: '通知管理' }).click();
    await page.getByText('使用当前小程序机器人').waitFor();
    await page.getByRole('link', { name: '收件箱' }).click();
    await page.getByRole('heading', { name: '收件箱' }).waitFor();
    await goBackBySwipe();
    await page.waitForURL(origin + '/panel/notifications/settings');
    await page.getByText('使用当前小程序机器人').waitFor();
    const content = page.locator('.vela-notifications > .content-area');
    const footer = page.locator('.vela-managed-footer');
    const sizes = await content.evaluate(({ clientHeight, scrollHeight }) => ({ clientHeight, scrollHeight }));
    assert.ok(sizes.scrollHeight > sizes.clientHeight, `notification settings need a bounded scroll area: ${JSON.stringify(sizes)}`);
    const footerTop = (await footer.boundingBox()).y;
    async function swipe(x, from, to) {
      await drag(x, from, 0, to - from);
    }
    const firstSwitch = await page.getByRole('switch', { name: 'Vela 登录成功 · Telegram' }).boundingBox();
    const firstY = Math.round(firstSwitch.y + firstSwitch.height / 2);
    await swipe(Math.round(firstSwitch.x + firstSwitch.width / 2), firstY, firstY - 175);
    await page.waitForFunction(() => document.querySelector('.vela-notifications > .content-area')?.scrollTop > 80);

    const push = page.getByRole('switch', { name: '节点已离线 · Telegram' });
    for (let tries = 0; tries < 4; tries++) {
      const control = await push.boundingBox();
      if (control && control.y + control.height < footerTop - 10) break;
      const previous = await content.evaluate((element) => element.scrollTop);
      await swipe(149, Math.floor(footerTop - 48), 315);
      await page.waitForFunction(
        (top) => document.querySelector('.vela-notifications > .content-area')?.scrollTop > top + 45, previous,
      );
    }
    assert.equal((await footer.boundingBox()).y, footerTop);
    const control = await push.boundingBox();
    assert.ok(control.y > (await content.boundingBox()).y && control.y + control.height < footerTop);
    await push.tap();
    const save = footer.getByRole('button', { name: '保存' });
    await save.click();
    await page.getByText('保存失败，修改已保留。').waitFor();
    assert.equal(await push.getAttribute('aria-checked'), 'true');
    await save.click();
    await save.waitFor({ state: 'detached' });
    assert.deepEqual(settings.telegram, ['node.down']);
    assert.deepEqual(settings.inbox, ['node.down', 'node.up']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const beforeSwipeBack = await content.evaluate((element) => element.scrollTop);
    await swipe(149, 340, Math.floor(footerTop - 48));
    await page.waitForFunction(
      (top) => document.querySelector('.vela-notifications > .content-area')?.scrollTop < top - 45, beforeSwipeBack,
    );
    await page.goto(origin + '/panel/notifications/settings');
    await page.getByText('使用当前小程序机器人').waitFor();
    await page.screenshot({ path: `${output}/${theme}-settings.png` });
    configured = false;
    await page.goto(origin + '/panel/settings#telegram');
    await page.getByText('请在服务器配置小程序机器人').waitFor();
    assert.ok(await page.getByRole('switch', { name: '节点已离线 · Telegram' }).isDisabled());
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await context.close();
    console.log(`${theme}: equal card width, five icons, inbox read state, touch scroll and toggle, preferences save and retry, old entry redirect`);
  }
} finally {
  await browser.close();
}
