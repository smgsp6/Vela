import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const secureOrigin = 'https://vela-fixture.example.invalid';
const output = process.env.VELA_NOTIFICATION_TEST_OUTPUT ?? 'test-artifacts/notifications';
const focusNew = process.env.VELA_NOTIFICATION_FOCUSED === '1';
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
    let upstreamXrayVersionRequests = 0;
    const linkedInbounds = [
      { id: 21, tag: 'fixture-fr', remark: '法国 AWS', protocol: 'trojan', port: 10443, enable: true, originNodeGuid: 'fixture-fr' },
      { id: 22, tag: 'fixture-kr', remark: '韩国 AWS', protocol: 'trojan', port: 20443, enable: true, nodeId: 7, originNodeGuid: 'fixture-kr' },
    ];
    const panelData = {
      'clients/list/paged': { items: [{ id: 21, email: 'fixture-mobile-gesture', enable: true, inboundIds: [21, 22],
        totalGB: 10 * 1024 ** 3, traffic: { up: 3 * 1024 ** 3, down: 2 * 1024 ** 3 } }],
        total: 1, filtered: 1, page: 1, pageSize: 25,
        summary: { total: 1, active: 1, onlineCount: 1, deactiveCount: 0,
          online: ['fixture-mobile-gesture'], depleted: [], expiring: [], deactive: [] }, groups: [] },
      'clients/onlines': ['fixture-mobile-gesture'],
      'inbounds/options': linkedInbounds,
      'inbounds/list/slim': linkedInbounds,
      'clients/activeInbounds': { 'fixture-fr': ['fixture-fr'], 'fixture-kr': ['fixture-kr'] },
      'clients/onlinesByGuid': { 'fixture-fr': ['fixture-mobile-gesture'], 'fixture-kr': ['fixture-mobile-gesture'] },
      'nodes/list': [{ id: 7, guid: 'fixture-kr', name: '韩国 AWS', status: 'online', enable: true }],
      'clients/lastOnline': {},
      'setting/all': {},
      'server/overviewResources': {},
      'server/getPanelUpdateInfo': { currentVersion: 'dev+velapp49', latestVersion: '', channel: 'manual', updateAvailable: false },
      'server/getConfigJson': { log: { loglevel: 'warning' }, inbounds: [], outbounds: [] },
      'xray/geodata/files': [{ name: 'geoip.dat', size: 10485760 }, { name: 'geosite.dat', size: 3145728 }],
      'server/velaNetworkQuota': { enabled: true, limit: 1_000_000_000_000, resetDay: 1, resetTime: '00:00',
        startedAt: '2026-12-01T00:00:00+08:00', interface: 'eth-fixture', sent: 250_000_000_000,
        recv: 750_000_000_000, available: true, paused: true },
      'server/velaClock': { serverTime: '2026-12-04T08:30:00Z', timezone: 'Etc/UTC',
        available: true, canChange: true, canNtp: true, ntp: false, synchronized: false, velaAutostart: 'enabled' },
      'server/status': { cpu: 23, cpuCores: 2, logicalPro: 4, loads: [0.7, 0.6, 0.4],
        mem: { current: 2040e6, total: 4000e6 }, disk: { current: 23e9, total: 60e9 },
        xray: { state: 'stop', version: 'preview' } },
      'setting/defaultSettings': { pageSize: 25 },
    };
    await context.routeWebSocket('**/ws', (ws) => { socket = ws; });
    let fail = true;
    let rejectClockSave = true;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin && url.origin !== secureOrigin) return route.abort();
      if (url.pathname.endsWith('/csrf-token')) return route.fulfill({ json: { success: true, obj: 'synthetic' } });
      const prefix = '/panel/api/vela-notifications';
      if (!url.pathname.startsWith(prefix)) {
        const key = url.pathname.split('/panel/api/')[1];
        if (key === 'server/getXrayVersion') upstreamXrayVersionRequests++;
        if (key === 'server/velaClock' && request.method() === 'POST') {
          const action = request.postDataJSON();
          if (action.action === 'enable_ntp') panelData[key] = { ...panelData[key], ntp: true, synchronized: true };
          if (action.action === 'set_timezone' && rejectClockSave) {
            rejectClockSave = false;
            return route.fulfill({ status: 409, json: { success: false } });
          }
          if (action.action === 'set_timezone') panelData[key] = { ...panelData[key], timezone: action.timezone };
        }
        if (key === 'server/velaNetworkQuota' && request.method() === 'POST') {
          const action = request.postDataJSON();
          if (action.action === 'reset') panelData[key] = { ...panelData[key], sent: 0, recv: 0 };
          if (action.action === 'resume') panelData[key] = { ...panelData[key], paused: false };
          if (action.action === 'configure') panelData[key] = { ...panelData[key], ...action.settings };
        }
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
      } else if (path === '/inbox/delete-all') {
        const through = Number(url.searchParams.get('through'));
        for (let i = items.length - 1; i >= 0; i--) if (items[i].id <= through) items.splice(i, 1);
      } else {
        const [, id, action] = /^\/inbox\/(\d+)(?:\/(read|delete))?$/.exec(path) ?? [];
        obj = items.find((item) => item.id === Number(id));
        if (obj && action === 'read') obj.read = true;
        if (obj && action === 'delete') items.splice(items.indexOf(obj), 1);
        if (obj && obj.kind === 'login.success' && !action) obj = { ...obj, detail: '192.0.2.42' };
      }
      return route.fulfill({ json: { success: true, obj } });
    });

    const page = await context.newPage();
    if (!focusNew) {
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
    const dot = await unreadDot.boundingBox();
    assert.equal(dot.width, 6);
    assert.equal(dot.height, 6);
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
    assert.ok(inboxRequests >= previousInboxRequests + 2);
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
    assert.equal(await page.locator('.vela-notice-next i').count(), 0);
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
      ['/', '.index-page .ov-resource-summary', 'server/status'],
      ['/inbounds', '.inbounds-page .vela-slide-add', 'inbounds/list/slim'],
      ['/clients', '.clients-page .vela-slide-add', 'clients/list/paged'],
      ['/more', '.vela-management-page .vela-slide-add', 'vela-notifications/inbox?count=1'],
    ]) {
      await page.goto(origin + '/panel' + path);
      await page.locator(target).waitFor({ timeout: 8000 });
      const box = await page.locator(target).boundingBox();
      const x = Math.round(box.x + Math.min(box.width * 0.5, 190));
      const y = Math.max(160, Math.round(box.y + Math.min(40, box.height / 2)));
      const brand = page.locator('.vela-brand-header[data-panel]');
      const nav = page.locator('.vela-mobile-nav');
      const fixed = [await brand.boundingBox(), await nav.boundingBox()];
      const request = page.waitForRequest((request) => request.url().includes(`/panel/api/${endpoint}`));
      await drag(x, y, 0, 140, async () => {
        await page.getByText('松开刷新', { exact: true }).waitFor({ timeout: 2500 });
        await assertBelowTop(pull);
        const offset = (await page.locator(target).boundingBox()).y - box.y;
        assert.ok(Math.abs(offset - 84.74) < 1, `${path}: pull offset ${offset}`);
        assert.deepEqual([await brand.boundingBox(), await nav.boundingBox()], fixed);
        if (path === '/inbounds' || path === '/clients') {
          const indicator = await pull.boundingBox();
          const card = await page.locator(target).boundingBox();
          assert.ok(indicator.y + indicator.height <= card.y, 'pull feedback must not cover the add card');
          await page.screenshot({ path: `${output}/${theme}-pull-${path.slice(1)}.png` });
        }
      });
      await request;
      await pull.waitFor({ state: 'detached' });
      assert.ok(Math.abs((await page.locator(target).boundingBox()).y - box.y) < 1);
      assert.equal(new URL(page.url()).pathname.replace(/\/$/, ''), '/panel' + (path === '/' ? '' : path));
      if (path === '/clients') {
        const body = page.locator('.clients-page .content-area');
        const card = body.locator('.vela-client-card');
        await card.waitFor();
        await card.getByText('韩国 AWS', { exact: true }).waitFor();
        assert.deepEqual(await card.locator('.vela-client-inbound').allTextContents(), ['法国 AWS', '韩国 AWS']);
        assert.deepEqual(await card.locator('.vela-client-state').allTextContents(), ['在线', '在线']);
        assert.deepEqual(await card.locator('.vela-server-flag').evaluateAll((flags) => flags.map((flag) => flag.dataset.country)), ['FR', 'KR']);
        assert.equal(await card.locator('.vela-client-usage-card').count(), 1);
        const rates = card.locator('.vela-traffic-live');
        assert.ok(socket);
        for (const [clientTrafficSource, down, up] of [['xray', 1, 2], ['node', 3, 8]]) {
          socket.send(JSON.stringify({ type: 'traffic', payload: { clientTrafficSource, clientTrafficIntervalMs: 5000,
            clientTraffics: [{ email: 'fixture-mobile-gesture', down: down * 1024 * 5, up: up * 1024 * 5 }] } }));
        }
        await rates.first().filter({ hasText: '4.00 KB/s' }).waitFor();
        await rates.last().filter({ hasText: '10.00 KB/s' }).waitFor();
        const room = await body.evaluate((element) => element.scrollHeight - element.clientHeight);
        assert.equal(room, 0, 'single user fixture fits in the viewport');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const resting = await card.boundingBox();
        const bodyBox = await body.boundingBox();
        const touchY = Math.min(resting.y + resting.height / 2, bodyBox.y + bodyBox.height - 80);
        await body.evaluate((surface) => {
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, timing) {
            if (surface.contains(this) && frames[0]?.translate?.includes('-')) {
              surface.dataset.reboundDuration = String(timing.duration);
              surface.dataset.reboundEasing = timing.easing;
              Element.prototype.animate = animate;
            }
            return animate.call(this, frames, timing);
          };
        });
        await drag(182, Math.round(touchY), 0, -90, async () => {
          const offset = (await card.boundingBox()).y - resting.y;
          assert.ok(Math.abs(offset + 60.43) < 1, `Short client page push offset ${offset}`);
          assert.equal(await pull.count(), 0);
          assert.deepEqual([await brand.boundingBox(), await nav.boundingBox()], fixed);
          await page.screenshot({ path: `${output}/${theme}-short-clients-push.png` });
        });
        assert.equal(await body.getAttribute('data-rebound-duration'), '220');
        assert.equal(await body.getAttribute('data-rebound-easing'), 'ease');
        await page.waitForFunction((top) => Math.abs(document.querySelector('.vela-client-card').getBoundingClientRect().top - top) < 0.1, resting.y);
        assert.equal(await body.evaluate((element) => element.scrollTop), 0);
        assert.equal(await pull.count(), 0);
        await page.screenshot({ path: `${output}/${theme}-multi-inbound-clients.png`, animations: 'disabled' });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const { id, remark, port } of linkedInbounds) {
          await card.getByRole('button', { name: new RegExp(remark) }).tap();
          const clientDetails = page.locator('.vela-client-subpage .vela-mobile-panel-page:visible');
          await clientDetails.getByRole('heading', { name: `${remark} · fixture-mobile-gesture`, exact: true }).waitFor();
          await clientDetails.getByRole('button', { name: '用户信息', exact: true }).waitFor();
          if (id === linkedInbounds[0].id) {
            const scroll = clientDetails.locator('.vela-mobile-panel-scroll');
            const row = clientDetails.getByRole('button', { name: '用户信息', exact: true });
            const rowBox = await row.boundingBox();
            const header = clientDetails.locator('header');
            const panelFooter = clientDetails.locator('footer');
            const fixed = [await header.boundingBox(), await panelFooter.boundingBox()];
            const startY = Math.round(rowBox.y + rowBox.height / 2);
            await drag(180, startY, 0, -90, async () => {
              const shifted = await row.boundingBox();
              assert.ok(Math.abs(shifted.y - rowBox.y + 60.43) < 1);
              assert.deepEqual([await header.boundingBox(), await panelFooter.boundingBox()], fixed);
            });
            assert.equal(await scroll.evaluate((element) => element.scrollTop), 0);
            const refresh = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/clients/list/paged'));
            await drag(180, startY, 0, 140, async () => {
              await clientDetails.getByText('松开刷新', { exact: true }).waitFor();
              assert.deepEqual([await header.boundingBox(), await panelFooter.boundingBox()], fixed);
            });
            await refresh;
            await clientDetails.locator('.vela-pull-indicator').waitFor({ state: 'detached' });
          }
          await clientDetails.getByRole('button', { name: '管理此入站', exact: true }).tap();
          await page.waitForURL((url) => url.pathname === '/panel/inbounds/actions/record-actions' &&
            url.searchParams.get('id') === String(id));
          const inboundDetails = page.locator('.vela-inbound-row-actions:visible');
          const heading = inboundDetails.getByRole('heading');
          await heading.getByText(remark, { exact: true }).waitFor();
          await heading.getByText(String(port), { exact: true }).waitFor();
          for (const details of [inboundDetails, clientDetails]) {
            await details.getByRole('heading', { name: new RegExp(remark) }).waitFor();
            const footer = await details.locator('footer').boundingBox();
            await drag(30, Math.round(footer.y - 80), 190, 0);
          }
          await page.waitForURL((url) => url.pathname === '/panel/clients');
          await card.waitFor();
        }
      }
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
    const homeBody = home.locator('.ov-page');
    const bottom = await home.evaluate((panel) => {
      panel.scrollTop = panel.scrollHeight;
      return panel.scrollTop;
    });
    assert.ok(bottom > 0);
    const bodyTop = (await homeBody.boundingBox()).y;
    await drag(170, 650, 0, -90, async () => {
      const offset = (await homeBody.boundingBox()).y - bodyTop;
      assert.ok(Math.abs(offset + 60.43) < 1, `Unexpected bottom push offset ${offset}`);
      assert.equal(await pull.count(), 0);
    });
    await page.waitForFunction((top) => Math.abs(document.querySelector('.ov-page').getBoundingClientRect().top - top) < 1, bodyTop);
    assert.equal(await home.evaluate((panel) => panel.scrollTop), bottom);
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

    }

    items.unshift({ id: 1000, kind: 'report.daily', subject: 'Vela', read: true, createdAt: '2026-12-04T08:30:00Z',
      detail: JSON.stringify({ sections: [
        { title: '服务器状态', rows: [
          { icon: 'state', label: 'Xray', value: '运行中' },
          { icon: 'cpu', label: 'CPU', value: '23%' },
          { icon: 'memory', label: '内存', value: '2.0 GiB / 4.0 GiB' },
        ] },
        { title: '合成入站', rows: [
          { icon: 'download', label: '累计下载', value: '100 MiB' },
          { icon: 'upload', label: '累计上传', value: '20 MiB' },
        ] },
      ] }),
    });
    await page.goto(origin + '/panel/notifications');
    await page.getByRole('link', { name: /运行日报/ }).click();
    await page.getByText('运行中', { exact: true }).waitFor();
    const rateRows = page.locator('.vela-notice-report-row[data-report-icon="download"], .vela-notice-report-row[data-report-icon="upload"]');
    const ratePositions = await rateRows.evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top));
    assert.equal(ratePositions.length, 2);
    assert.equal(ratePositions[0], ratePositions[1]);
    const reportLayout = await page.locator('.vela-notice-detail').evaluate((detail) => {
      const read = (selector) => detail.querySelector(selector).getBoundingClientRect();
      return { header: read('header').left, time: read('time').bottom, report: read('.vela-notice-report').left,
        reportTop: read('.vela-notice-report').top, cpuLabel: read('[data-report-icon=cpu] dt').right,
        cpuValue: read('[data-report-icon=cpu] dd').left };
    });
    assert.equal(reportLayout.header, reportLayout.report);
    assert.ok(reportLayout.time < reportLayout.reportTop);
    assert.ok(reportLayout.cpuValue - reportLayout.cpuLabel <= 12);
    await page.screenshot({ path: `${output}/${theme}-daily-report.png` });
    await page.goto(origin + '/panel/notifications');
    await page.getByRole('button', { name: '删除运行日报' }).click();
    await page.getByRole('link', { name: /运行日报/ }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '全部删除' }).click();
    await page.getByRole('button', { name: /^删\s*除$/ }).click();
    await page.getByText('暂无消息', { exact: true }).waitFor();

    await page.goto(origin + '/panel/system-clock');
    const enableClock = page.getByRole('button', { name: '开启自动对时' });
    assert.match(await enableClock.getAttribute('class'), /vela-client-mobile-entry/);
    await enableClock.click();
    await page.getByText('已同步', { exact: true }).waitFor();
    await enableClock.waitFor({ state: 'detached' });
    const saveClock = page.locator('.vela-managed-footer').getByRole('button', { name: '保存', exact: true });
    const selectClock = page.getByRole('combobox', { name: '系统时区' });
    assert.ok(await saveClock.isDisabled());
    await selectClock.click();
    await page.getByRole('searchbox').fill('Asia/Shanghai');
    await page.locator('.vela-form-choice-sheet').getByRole('button', { name: '北京时间 · Asia/Shanghai' }).click();
    await saveClock.click();
    await page.getByRole('button', { name: /确\s*定/ }).click();
    await page.locator('.vela-clock-status').waitFor();
    await page.getByRole('button', { name: /确\s*定/ }).waitFor({ state: 'hidden' });
    assert.match(await selectClock.innerText(), /Asia\/Shanghai/);
    await saveClock.click();
    await page.getByRole('button', { name: /确\s*定/ }).click();
    await page.locator('.vela-clock-rows').getByText('Asia/Shanghai', { exact: true }).waitFor();
    await page.getByRole('button', { name: /确\s*定/ }).waitFor({ state: 'hidden' });
    assert.ok(await page.locator('.vela-clock-rows').evaluate((rows) => rows.getBoundingClientRect().left) >= 12);
    await page.screenshot({ path: `${output}/${theme}-system-clock.png` });

    await page.goto(origin + '/panel/more');
    await page.getByRole('link', { name: 'VPS 总流量' }).click();
    await page.getByText('全部暂停', { exact: true }).waitFor();
    const quotaTitle = await page.getByRole('heading', { name: 'VPS 总流量' }).boundingBox();
    assert.ok(quotaTitle && quotaTitle.y >= 96 && quotaTitle.x >= 12);
    for (const name of ['流量上限（GB）', '每月第几天']) {
      const field = page.getByRole('spinbutton', { name });
      const colors = await field.evaluate((input) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--vi-text)';
        input.closest('.vela-quota-row').append(probe);
        const styles = getComputedStyle(input);
        const result = { actual: styles.color, fill: styles.webkitTextFillColor, expected: getComputedStyle(probe).color };
        probe.remove();
        return result;
      });
      assert.equal(colors.actual, colors.expected, `${theme} ${name} input text`);
      assert.equal(colors.fill, colors.expected, `${theme} ${name} text fill`);
    }
    await page.screenshot({ path: `${output}/${theme}-network-quota.png` });
    assert.ok(await page.getByRole('button', { name: /恢复全部入站/ }).isDisabled());
    await page.getByRole('button', { name: '重置用量' }).click();
    await page.getByRole('button', { name: /确\s*定/ }).click();
    const resume = page.getByRole('button', { name: /恢复全部入站/ });
    await resume.click();
    await page.getByText('可用', { exact: true }).waitFor();

    const quota = panelData['server/velaNetworkQuota'];
    Object.assign(quota, { enabled: false, limit: 0, resetDay: 0, sent: 1870, recv: 1_250_000 });
    await page.getByText('1.25 MB', { exact: false }).first().waitFor();
    await page.getByText('1.87 KB', { exact: false }).waitFor();
    const limit = page.getByRole('spinbutton', { name: '流量上限（GB）' });
    await limit.evaluate((input) => {
      const styles = getComputedStyle(input, '::placeholder');
      const probe = document.createElement('span');
      probe.style.color = 'var(--vi-muted)';
      input.parentElement.append(probe);
      const expected = getComputedStyle(probe).color;
      probe.remove();
      if (styles.color !== expected || styles.webkitTextFillColor !== expected) {
        throw new Error(`Placeholder ${styles.color}/${styles.webkitTextFillColor} must use ${expected}`);
      }
    });
    const quotaSave = page.locator('.vela-managed-footer').getByRole('button', { name: '保存' });
    assert.ok(await quotaSave.isDisabled());
    await page.screenshot({ path: `${output}/${theme}-network-quota-tracking.png` });
    await limit.fill('1000');
    await limit.blur();
    const [savedQuota] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith('/velaNetworkQuota') && res.request().method() === 'POST'),
      quotaSave.click(),
    ]);
    assert.equal(panelData['server/velaNetworkQuota'].limit, 1_000_000_000_000, savedQuota.request().postData());
    panelData['server/velaNetworkQuota'].recv = 1_250_000_000;
    await page.getByText('1.25 GB', { exact: false }).first().waitFor();

    panelData['server/status'].xray = { state: 'running', version: '26.11.9' };
    await page.goto(origin + '/panel/');
    const actionsTrigger = page.locator('.ov-mobile-power-actions');
    await actionsTrigger.click();
    assert.equal(await actionsTrigger.getAttribute('aria-expanded'), 'true');
    const actionMenu = page.getByRole('dialog', { name: /Xray · 运行中/ });
    await actionMenu.getByRole('button', { name: '配置', exact: true }).waitFor();
    await page.locator('.ov-system-actions:not([class*="-enter"]):not([class*="-appear"])').waitFor();
    await page.screenshot({ path: `${output}/${theme}-home-action-menu.png`, animations: 'disabled' });
    const bounds = await actionMenu.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y + bounds.height <= 844);
    const menuWidth = await actionMenu.evaluate((dialog) => getComputedStyle(dialog).width);
    for (const item of await actionMenu.locator('.ov-system-action').all()) {
      assert.ok(await item.evaluate((element) => element.offsetHeight >= 52));
    }
    const menuBack = actionMenu.getByRole('button', { name: '返回' });
    assert.ok(await menuBack.evaluate((button) => button.offsetHeight >= 44));
    await menuBack.click();
    await actionMenu.waitFor({ state: 'hidden' });
    assert.equal(await actionsTrigger.getAttribute('aria-expanded'), 'false');
    await actionsTrigger.click();
    await actionMenu.getByRole('button', { name: '系统历史', exact: true }).click();
    await actionMenu.waitFor({ state: 'hidden' });
    const historyDialog = page.getByRole('dialog', { name: /系统历史/ });
    await historyDialog.waitFor();
    assert.equal(await historyDialog.evaluate((dialog) => getComputedStyle(dialog).width), menuWidth,
      'the action menu and system history must use the same width');
    await historyDialog.getByRole('button', { name: '返回' }).click();
    await historyDialog.waitFor({ state: 'hidden' });
    await actionsTrigger.click();
    await actionMenu.getByRole('button', { name: /面板版本|更新面板/ }).click();
    await page.getByText('请使用校验过的 Vela 固定版本升级包。').waitFor();
    assert.equal(await page.getByRole('dialog').getByRole('switch', { name: '开发通道' }).count(), 0);
    assert.equal(await page.getByRole('dialog').getByRole('button', { name: '更新面板' }).count(), 0);
    const assertDialogRail = async (dialog, count) => {
      const result = await dialog.locator('.ov-dialog-rail').evaluate((rail) => ({
        corners: parseFloat(getComputedStyle(rail).borderRadius),
        buttons: [...rail.querySelectorAll('button')].map((button) => ({
          height: button.offsetHeight,
          fill: getComputedStyle(button).backgroundColor,
        })),
      }));
      assert.ok(result.corners >= 24);
      assert.equal(result.buttons.length, count);
      assert.ok(result.buttons.every(({ height, fill }) => height >= 44 && fill === 'rgba(0, 0, 0, 0)'), JSON.stringify(result));
    };
    await assertDialogRail(page.getByRole('dialog'), 1);
    await page.screenshot({ path: `${output}/${theme}-panel-upgrade-guard.png`, animations: 'disabled' });
    await page.getByRole('dialog').getByRole('button', { name: '返回' }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await actionsTrigger.click();
    await actionMenu.getByRole('button', { name: '版本', exact: true }).click();
    await actionMenu.waitFor({ state: 'hidden' });
    const coreVersion = page.getByRole('dialog', { name: 'Xray 与 Geo 规则' });
    await coreVersion.getByText('geosite.dat', { exact: true }).waitFor();
    assert.equal(await coreVersion.getByRole('button', { name: /更新|添加|重启/ }).count(), 0);
    assert.equal(upstreamXrayVersionRequests, 0);
    await assertDialogRail(coreVersion, 1);
    await page.screenshot({ path: `${output}/${theme}-xray-and-geo.png`, animations: 'disabled' });
    await coreVersion.getByRole('button', { name: '返回' }).click();
    await coreVersion.waitFor({ state: 'hidden' });

    async function openAction(label) {
      await actionsTrigger.click();
      await actionMenu.getByRole('button', { name: label, exact: true }).click();
      await actionMenu.waitFor({ state: 'hidden' });
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      return dialog;
    }
    const config = await openAction('配置');
    await config.getByRole('button', { name: '复制' }).waitFor();
    await assertDialogRail(config, 3);
    await page.screenshot({ path: `${output}/${theme}-config-actions.png`, animations: 'disabled' });
    const configDownload = page.waitForEvent('download');
    await config.getByRole('button', { name: '下载' }).click();
    assert.equal((await configDownload).suggestedFilename(), 'config.json');
    await config.getByRole('button', { name: '返回' }).click();
    await config.waitFor({ state: 'hidden' });

    const backup = await openAction('备份和恢复');
    await assertDialogRail(backup, 1);
    const rows = backup.locator('.vela-client-mobile-entry');
    assert.equal(await rows.count(), 2);
    for (const row of await rows.all()) assert.ok(await row.evaluate((element) => element.offsetHeight >= 68));
    const preserveHost = backup.getByRole('switch', { name: '保留本机设置' });
    await preserveHost.click();
    assert.equal(await preserveHost.getAttribute('aria-checked'), 'false');
    await preserveHost.click();
    await page.screenshot({ path: `${output}/${theme}-backup-actions.png`, animations: 'disabled' });
    const restorePicker = page.waitForEvent('filechooser');
    await backup.getByRole('button', { name: /^恢复/ }).click();
    assert.equal(await (await restorePicker).element().getAttribute('accept'), '.dump,.db');
    await backup.getByRole('button', { name: '返回' }).click();
    await backup.waitFor({ state: 'hidden' });

    const logs = await openAction('日志');
    await assertDialogRail(logs, 2);
    await page.screenshot({ path: `${output}/${theme}-log-actions.png`, animations: 'disabled' });
    const logDownload = page.waitForEvent('download');
    await logs.getByRole('button', { name: '下载' }).click();
    assert.equal((await logDownload).suggestedFilename(), 'x-ui.log');
    await logs.getByRole('button', { name: '返回' }).click();
    await logs.waitFor({ state: 'hidden' });

    await page.route('**/telegram-login', (route) => route.fulfill({
      status: 429, headers: { 'Retry-After': '17' }, json: { success: false },
    }));
    await page.goto(`${origin}/login.html#tgWebAppData=synthetic-launch`);
    await page.getByText('登录尝试过于频繁，请17 秒后从机器人重新打开小程序。', { exact: true }).waitFor();
    await page.screenshot({ path: `${output}/${theme}-telegram-login-rate-limit.png` });
    await context.close();
    if (!focusNew) {
      console.log(`${theme}: notification sound, screen flash, pull-to-refresh and listener warnings passed`);
    }
    console.log(`${theme}: report, deletion, clock, quota, fixed-upgrade controls, home dialog action rails and login retry passed`);
  }
} finally {
  await browser.close();
}
