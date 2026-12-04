import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const secureOrigin = 'https://vela-fixture.example.invalid';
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
      window.noticeTestChimes = [];
      const startAudio = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.noticeTestChimes.push({
          state: this.context.state,
          duration: this.buffer?.duration,
          sampleRate: this.buffer?.sampleRate,
          samples: this.buffer?.getChannelData(0),
        });
        return startAudio.apply(this, args);
      };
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
    const panelData = {
      'clients/list/paged': { items: [], total: 0, filtered: 0, page: 1, pageSize: 25,
        summary: { total: 0, active: 0, onlineCount: 0, deactiveCount: 0, online: [], depleted: [], expiring: [], deactive: [] }, groups: [] },
      'inbounds/list/slim': [],
      'clients/activeInbounds': {},
      'clients/onlinesByGuid': {},
      'clients/lastOnline': {},
      'setting/all': {},
      'server/overviewResources': {},
      'server/status': { cpu: 23, cpuCores: 2, logicalPro: 4, loads: [0.7, 0.6, 0.4],
        mem: { current: 2040e6, total: 4000e6 }, disk: { current: 23e9, total: 60e9 },
        xray: { state: 'stop', version: 'preview' } },
      'setting/defaultSettings': { pageSize: 25 },
    };
    await context.routeWebSocket('**/ws', (ws) => { socket = ws; });
    let fail = true;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin && url.origin !== secureOrigin) return route.abort();
      if (url.pathname.endsWith('/csrf-token')) return route.fulfill({ json: { success: true, obj: 'synthetic' } });
      const prefix = '/panel/api/vela-notifications';
      if (!url.pathname.startsWith(prefix)) {
        const key = url.pathname.split('/panel/api/')[1];
        if (key) return route.fulfill({ json: { success: true, obj: panelData[key] ?? [] } });
        if (url.origin === secureOrigin) {
          const response = await route.fetch({ url: origin + url.pathname + url.search });
          return route.fulfill({ response });
        }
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
    async function drag(x, y, dx, dy, beforeEnd) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const fraction of [0.2, 0.4, 0.6, 0.8, 1]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: Math.round(x + dx * fraction), y: Math.round(y + dy * fraction) }],
        });
      }
      try {
        await beforeEnd?.();
      } finally {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    }
    async function goBackBySwipe() {
      const footer = await page.locator('.vela-managed-footer').boundingBox();
      await drag(30, Math.round(footer.y - 85), 190, 0);
    }
    async function assertBelowTop(feedback) {
      assert.equal(await page.locator('html').getAttribute('data-vela-telegram-title'), '');
      const brand = await page.locator('.vela-brand-header[data-panel]').boundingBox();
      const box = await feedback.boundingBox();
      assert.ok(brand.y + brand.height >= 96, `the native title must include the iPhone 14 safe area: ${JSON.stringify(brand)}`);
      assert.ok(box.y >= brand.y + brand.height && box.y + box.height < 230);
      assert.ok(box.x >= 12 && box.x + box.width <= 378);
    }
    const banner = page.locator('.vela-notice-banner');
    const pull = page.locator('.vela-pull-indicator');
    const baseline = page.waitForResponse((response) => response.url().endsWith('/vela-notifications/inbox'));
    await page.goto(origin + '/panel/more');
    await baseline;
    assert.equal(await banner.count(), 0, 'existing unread notifications must not announce on launch');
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
    socket.send(JSON.stringify({ type: 'invalidate', payload: { type: 'vela-notifications' } }));
    for (let attempt = 0; inboxRequests < previousInboxRequests + 2 && attempt < 20; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(inboxRequests, previousInboxRequests + 2);
    assert.equal(await banner.count(), 0, 'an unchanged inbox must not announce again');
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
    const dashboardFooterTop = (await footer.boundingBox()).y;
    await drag(130, 176, 0, 140, async () => {
      await page.getByText('松开刷新', { exact: true }).waitFor({ timeout: 2500 });
      await assertBelowTop(pull);
      assert.equal((await footer.boundingBox()).y, dashboardFooterTop);
    });
    await pull.waitFor({ state: 'detached' });
    await page.screenshot({ path: `${output}/${theme}-settings.png` });

    for (const [path, target, endpoint] of [
      ['/', '.index-page .content-area', 'server/status'],
      ['/inbounds', '.inbounds-page .vela-slide-add', 'inbounds/list/slim'],
      ['/clients', '.clients-page .vela-slide-add', 'clients/list/paged'],
      ['/more', '.vela-management-page .vela-slide-add', 'vela-notifications/inbox?count=1'],
    ]) {
      await page.goto(origin + '/panel' + path);
      await page.locator(target).waitFor({ timeout: 8000 });
      const box = await page.locator(target).boundingBox();
      const x = Math.round(box.x + Math.min(box.width * 0.5, 190));
      const y = Math.max(160, Math.round(box.y + Math.min(40, box.height / 2)));
      const request = page.waitForRequest((request) => request.url().includes(`/panel/api/${endpoint}`));
      await drag(x, y, 0, 140, async () => {
        await page.getByText('松开刷新', { exact: true }).waitFor({ timeout: 2500 });
        await assertBelowTop(pull);
        if (path === '/inbounds' || path === '/clients') {
          const indicator = await pull.boundingBox();
          const card = await page.locator(target).boundingBox();
          assert.ok(indicator.y + indicator.height <= card.y, 'pull feedback must not cover the add card');
          await page.screenshot({ path: `${output}/${theme}-pull-${path.slice(1)}.png` });
        }
      });
      await request;
      await pull.waitFor({ state: 'detached' });
      assert.equal(new URL(page.url()).pathname.replace(/\/$/, ''), '/panel' + (path === '/' ? '' : path));
    }

    function addNotice(kind, realtime = true) {
      const item = { id: items[0].id + 1, kind, subject: '合成消息', detail: '192.0.2.*', read: false,
        createdAt: items[0].createdAt };
      items.unshift(item);
      if (realtime) socket.send(JSON.stringify({ type: 'invalidate', payload: { type: 'vela-notifications' } }));
      return item;
    }
    const homeInboxReady = page.waitForResponse((response) => response.url().endsWith('/vela-notifications/inbox'));
    await page.goto(origin + '/panel/');
    await homeInboxReady;
    const home = page.locator('.index-page .content-area');
    await home.locator('.ov-resource-summary').waitFor();
    await page.touchscreen.tap(386, 300);
    await home.evaluate((panel) => { panel.scrollTop = 64; });
    const homeLayout = () => home.evaluate((panel) => ({
      top: panel.getBoundingClientRect().top,
      scrollTop: panel.scrollTop,
      scrollHeight: panel.scrollHeight,
      cardTop: panel.querySelector('.ov-resource-summary').getBoundingClientRect().top,
    }));
    const beforeNotice = await homeLayout();
    assert.ok(beforeNotice.scrollTop > 0);
    assert.deepEqual(await page.evaluate(() => window.noticeTestChimes), []);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const edge = page.locator('.vela-notice-screen-edge');
    assert.equal(await edge.evaluate((element) => getComputedStyle(element).opacity), '0');
    const first = addNotice('node.down');
    await page.waitForFunction(() => {
      const [animation] = document.querySelector('.vela-notice-screen-edge')?.getAnimations() ?? [];
      if (!animation) return false;
      animation.pause();
      return true;
    });
    await banner.getByText('节点已离线').waitFor();
    assert.equal(await banner.evaluate((element) => getComputedStyle(element).animationName), 'vela-panel-feedback-in');
    await banner.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    await assertBelowTop(banner);
    assert.deepEqual(await homeLayout(), beforeNotice, 'showing a notice must leave the home page in place');
    await page.waitForFunction(() => window.noticeTestChimes.length === 1);
    const chime = await page.evaluate(() => {
      const [{ state, duration, sampleRate, samples }] = window.noticeTestChimes;
      const frequency = (from, until) => {
        let crossings = 0;
        for (let i = Math.ceil(from * sampleRate); i < Math.floor(until * sampleRate); i++) {
          if (samples[i - 1] <= 0 && samples[i] > 0) crossings++;
        }
        return crossings / (until - from);
      };
      const secondBeat = samples.findIndex((sample, i) => i > 0.12 * sampleRate && Math.abs(sample) > 0.0001);
      return { state, duration, firstFrequency: frequency(0.01, 0.07), secondFrequency: frequency(0.24, 0.3), secondBeatMs: 1000 * secondBeat / sampleRate };
    });
    assert.equal(chime.state, 'running');
    assert.ok(chime.duration >= 0.318 && chime.duration < 0.319, 'the new two-note alert plays once');
    assert.ok(chime.firstFrequency > 1000 && chime.firstFrequency < 1100);
    assert.ok(chime.secondFrequency > 740 && chime.secondFrequency < 830);
    const edgePulse = await edge.evaluate(async (element) => {
      const [animation] = element.getAnimations();
      await animation.ready;
      const opacity = [40, 180, 310, 560].map((time) => {
        animation.currentTime = time;
        return Number(getComputedStyle(element).opacity);
      });
      const { x, y, width, height } = element.getBoundingClientRect();
      const { boxShadow, pointerEvents } = getComputedStyle(element);
      const effect = animation.effect;
      const secondFlashMs = effect.getKeyframes()[3].computedOffset * effect.getComputedTiming().duration;
      animation.currentTime = 310;
      return { opacity, x, y, width, height, boxShadow, pointerEvents, secondFlashMs };
    });
    assert.deepEqual(edgePulse.opacity, [1, 0, 1, 0], 'the edge lights up exactly twice');
    assert.ok(Math.abs(chime.secondBeatMs - edgePulse.secondFlashMs) < 2, 'the second note starts with the second flash');
    assert.deepEqual([edgePulse.x, edgePulse.y, edgePulse.width, edgePulse.height], [0, 0, 390, 844]);
    assert.match(edgePulse.boxShadow, /rgb\(245, 82, 125\)/, 'the screen edge uses the Vela red');
    assert.equal(edgePulse.pointerEvents, 'none');
    await home.evaluate((panel) => { panel.scrollTop = 0; });
    await page.screenshot({ path: `${output}/${theme}-notification-flash.png` });
    await edge.evaluate((element) => element.getAnimations()[0].finish());
    await page.screenshot({ path: `${output}/${theme}-notification-banner.png` });
    await home.evaluate((panel, scrollTop) => { panel.scrollTop = scrollTop; }, beforeNotice.scrollTop);
    await banner.getByRole('button', { name: '关闭' }).tap();
    await banner.waitFor({ state: 'detached' });
    assert.deepEqual(await homeLayout(), beforeNotice, 'closing a notice must leave the home page in place');
    assert.equal(first.read, false, 'dismissal must leave the item unread');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => document.documentElement.setAttribute('data-vela-keyboard', ''));
    const arrivedWhileTyping = page.waitForResponse((response) => response.url().endsWith('/vela-notifications/inbox'));
    const second = addNotice('login.success', false);
    await arrivedWhileTyping;
    assert.equal(await banner.count(), 0, 'new notifications must not move the page while the keyboard is up');
    assert.equal(await page.evaluate(() => window.noticeTestChimes.length), 1);
    await page.evaluate(() => document.documentElement.removeAttribute('data-vela-keyboard'));
    await banner.getByRole('link', { name: /Vela 登录成功/ }).waitFor();
    assert.equal(await banner.evaluate((element) => getComputedStyle(element).animationName), 'none');
    assert.equal(await edge.evaluate((element) => element.getAnimations().length), 0);
    await page.waitForFunction(() => window.noticeTestChimes.length === 2);
    assert.doesNotMatch(await banner.innerText(), /192\.0\.2/);
    const read = page.waitForResponse((response) => response.url().endsWith(`/inbox/${second.id}/read`));
    await banner.getByRole('link', { name: /Vela 登录成功/ }).tap();
    await page.waitForURL(origin + `/panel/notifications/${second.id}`);
    await page.getByText('登录 IP 192.0.2.42').waitFor();
    await read;
    assert.equal(second.read, true);
    await goBackBySwipe();
    await page.waitForURL(origin + '/panel/notifications');

    configured = false;
    await page.goto(origin + '/panel/settings#telegram');
    await page.getByText('请在服务器配置小程序机器人').waitFor();
    assert.ok(await page.getByRole('switch', { name: '节点已离线 · Telegram' }).isDisabled());
    assert.equal(await page.locator('input[type=password]').count(), 0);

    panelData['setting/all'] = {
      webListen: '127.0.0.1', webPort: 2053, webBasePath: '/', subEnable: false, subJsonEnable: false,
    };
    const securityWarning = page.locator('.conf-alert');
    const openPanelSettings = async (appOrigin) => {
      await page.goto(appOrigin + '/panel/settings');
      await page.getByRole('heading', { name: '面板设置', exact: true }).waitFor();
      await page.getByRole('link', { name: '系统设置', exact: true }).waitFor();
    };
    await openPanelSettings(secureOrigin);
    assert.equal(await securityWarning.count(), 0, 'HTTPS to a loopback origin may use port 2053 and /');
    await page.screenshot({ path: `${output}/${theme}-panel-loopback.png` });

    panelData['setting/all'].webListen = '0.0.0.0';
    panelData['setting/all'].webPort = 19443;
    await openPanelSettings(secureOrigin);
    await securityWarning.getByText('安全提示', { exact: true }).waitFor();
    await securityWarning.getByText(/监听非本机回环地址/).waitFor();
    await page.screenshot({ path: `${output}/${theme}-panel-listen-warning.png` });

    panelData['setting/all'].webListen = '0:0:0:0:0:0:0:1';
    await openPanelSettings(origin);
    await securityWarning.getByText('安全警告', { exact: true }).waitFor();
    await securityWarning.getByText(/明文 HTTP/).waitFor();
    assert.equal(await securityWarning.getByText(/监听非本机回环地址/).count(), 0);
    assert.ok(await securityWarning.locator('.anticon-warning').isVisible());
    assert.notEqual(await securityWarning.evaluate((card) => getComputedStyle(card).borderTopColor),
      await page.locator('.vela-management-section-links .vela-client-mobile-card')
        .evaluate((card) => getComputedStyle(card).borderTopColor));
    const warningClose = await securityWarning.getByRole('button').boundingBox();
    assert.ok(warningClose.width >= 44 && warningClose.height >= 44);
    await page.screenshot({ path: `${output}/${theme}-panel-http-warning.png` });
    await context.close();
    console.log(`${theme}: homepage notification plays one chime and flashes the full screen edge twice; layout, keyboard, reduced motion, inbox, and pull-to-refresh passed`);
    console.log(`${theme}: HTTPS loopback, direct listener and plain HTTP panel warnings passed`);
  }
} finally {
  await browser.close();
}
