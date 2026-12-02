import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const output = process.env.VELA_CLIENT_TEST_OUTPUT ?? 'test-artifacts/clients';
const records = [
  { id: 1, email: 'fixture-alex', enable: true, subId: 'fixture-sub', comment: '合成备注', inboundIds: [1], totalGB: 10 ** 9, traffic: { up: 1000, down: 2000 } },
  { id: 2, email: 'fixture-bao', enable: false, inboundIds: [], totalGB: 0 },
];
const inbound = { id: 1, tag: 'fixture-in', remark: '合成入站', protocol: 'vless', port: 4101, enable: true };
const summary = {
  total: records.length, active: 1, onlineCount: 0, deactiveCount: 1, online: [],
  depleted: [], expiring: [], deactive: [records[1].email],
};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.VELA_TEST_BROWSER ?? '/usr/bin/google-chrome' });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-CN',
      timezoneId: 'Asia/Hong_Kong', colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    });
    const queries = [];
    const posts = [];
    let createAttempts = 0;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      const key = url.pathname.split('/panel/api/')[1];
      if (url.pathname.endsWith('/csrf-token')) return route.fulfill({ json: { token: 'synthetic-qa' } });
      if (!key) return route.continue();
      if (request.method() === 'POST') posts.push(key);
      let obj = [];
      let success = true;
      if (key === 'clients/list/paged') {
        const search = url.searchParams.get('search') ?? '';
        const filter = url.searchParams.get('filter');
        queries.push(Object.fromEntries(url.searchParams));
        const items = records.filter(({ email, enable }) =>
          email.includes(search) && (!filter || (filter === 'deactive' && !enable)));
        obj = { items, total: records.length, filtered: items.length, page: 1, pageSize: 25, summary, groups: ['合成分组'] };
      } else if (key === 'inbounds/options') {
        obj = [inbound];
      } else if (key === 'setting/defaultSettings') {
        obj = { pageSize: 25, subEnable: true, subURI: 'https://subscription.example.invalid/' };
      } else if (key.startsWith('clients/get/')) {
        const client = records.find(({ email }) => email === decodeURIComponent(key.split('/').at(-1)));
        obj = { client, inboundIds: client?.inboundIds ?? [] };
      } else if (key === 'clients/onlines') {
        obj = summary.online;
      } else if (key === 'clients/import') {
        obj = { created: 1, skipped: [] };
      } else if (key === 'clients/export') {
        obj = records;
      } else if (key === 'clients/add') {
        assert.equal(request.postDataJSON().client.email, 'fixture-created');
        assert.deepEqual(request.postDataJSON().inboundIds, [1]);
        success = ++createAttempts > 1;
        obj = { id: 3 };
      }
      return route.fulfill({ json: { success, msg: success ? '' : '合成保存失败', obj } });
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.addCookies([{ name: 'lang', value: 'zh-CN', url: origin }]);
    await context.addInitScript((mode) => {
      localStorage.setItem('theme-mode', mode);
      const viewport = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.setPreviewViewport = (height) => {
        viewport.height = height;
        viewport.dispatchEvent(new Event('resize'));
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
    }, theme);

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const layout = page.locator('.vela-client-list');
    const rows = layout.locator('.vela-client-record');
    const actions = layout.locator('.vela-client-toolbar-actions');
    const route = async (task = '') => {
      await page.waitForURL((url) => url.pathname === '/panel/clients' + (task ? '/actions/' + task : ''));
      console.log(theme, task || 'list');
    };
    const surface = page.locator('.vela-client-subpage .vela-mobile-panel-page:visible');
    const back = () => surface.getByRole('button', { name: '返回', exact: true }).click();
    const touch = await context.newCDPSession(page);
    const swipe = async (target) => {
      const box = await target.boundingBox();
      assert.ok(box);
      const y = Math.round(box.y + 215);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 16, y }] });
      for (const x of [60, 110, 205]) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const capture = (name) => page.screenshot({ path: output + '/' + theme + '-' + name + '.png', animations: 'disabled' });
    const openOperations = async () => {
      await actions.click();
      await route('operations');
      await surface.waitFor();
      const panelHeading = await surface.locator('h1').boundingBox();
      assert.ok(panelHeading && panelHeading.y > 60 && panelHeading.y < 160);
    };

    await page.goto(origin + '/panel/clients', { waitUntil: 'domcontentloaded' });
    await rows.last().waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await rows.count(), 2);
    const enabledRow = rows.filter({ hasText: 'fixture-alex' });
    const disabledRow = rows.filter({ hasText: 'fixture-bao' });
    assert.equal(await enabledRow.locator('.vela-client-state').textContent(), '离线');
    assert.equal(await disabledRow.locator('.vela-client-state').textContent(), '关闭');
    const enabledDot = enabledRow.locator('.vela-client-name-dot');
    const disabledDot = disabledRow.locator('.vela-client-name-dot');
    const dotColor = (dot) => dot.evaluate((node) => getComputedStyle(node).backgroundColor);
    const stats = page.locator('.vela-client-summary');
    assert.equal(await dotColor(enabledDot), await dotColor(stats.locator('.dot-green')));
    assert.equal(await dotColor(disabledDot), await dotColor(stats.locator('.dot-gray')));
    assert.notEqual(await dotColor(enabledDot), await dotColor(disabledDot));
    const animation = (dot) => dot.evaluate((node) => {
      const { animationName, animationDuration } = getComputedStyle(node, '::after');
      return [animationName, animationDuration];
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.deepEqual(await animation(enabledDot), ['vela-status-pulse', '1.6s']);
    assert.deepEqual(await animation(disabledDot), ['none', '0s']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.deepEqual(await animation(enabledDot), ['none', '0s']);
    assert.equal(await layout.locator('.vela-client-pagination').count(), 0);
    const statRows = await page.locator('.vela-client-summary .vela-directory-stats > .ant-col')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    assert.equal(statRows.length, 6);
    assert.deepEqual(statRows.slice(0, 3), Array(3).fill(statRows[0]));
    assert.deepEqual(statRows.slice(3), Array(3).fill(statRows[3]));
    assert.ok(statRows[3] > statRows[0]);
    const sizes = await layout.locator('.vela-client-tools').evaluate((node) => {
      const [left, right] = Array.from(node.children, (child) => child.getBoundingClientRect());
      return { width: left.width, rightWidth: right.width, gap: right.left - left.right,
        height: left.height, rightHeight: right.height,
        nextGap: node.nextElementSibling.getBoundingClientRect().top - left.bottom };
    });
    assert.deepEqual(sizes, { width: 177, rightWidth: 177, gap: 12, height: 52, rightHeight: 52, nextGap: 12 });
    await capture('clients');
    const searchToggle = layout.locator('.vela-client-search-toggle');
    await searchToggle.click();
    const input = layout.locator('.vela-client-search input');
    await input.fill('bao');
    await rows.getByText('fixture-alex').waitFor({ state: 'hidden' });
    await rows.getByText('fixture-bao').waitFor();
    assert.equal(await rows.count(), 1);
    assert.ok(queries.some(({ search }) => search === 'bao'));
    await searchToggle.click();
    await rows.getByText('fixture-alex').waitFor();
    assert.equal(await rows.count(), 2);

    await openOperations();
    await capture('operations');
    await surface.getByRole('button', { name: '筛选', exact: true }).click();
    await route('filter');
    await surface.getByRole('checkbox').first().waitFor();
    await capture('filters');
    await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).searchParams.get('filter') === 'deactive'),
      surface.getByRole('checkbox', { name: '关闭', exact: true }).check(),
    ]);
    await back();
    await route('operations');
    await surface.getByRole('button', { name: '筛选 (1)', exact: true }).click();
    await route('filter');
    await surface.getByRole('button', { name: '清除全部', exact: true }).click();
    await back();
    await route('operations');
    await surface.getByRole('button', { name: '排序', exact: true }).click();
    await route('sort');
    await surface.locator('.vela-client-action').nth(1).click();
    await route('operations');
    await surface.getByRole('button', { name: '批量添加', exact: true }).click();
    await route('bulk-add');
    await surface.locator('form').waitFor();
    await capture('bulk-add');
    await back();
    await route('operations');
    await surface.getByRole('button', { name: '导出用户', exact: true }).click();
    await route('export');
    await surface.waitFor();
    await back();
    await route('operations');
    await surface.getByRole('button', { name: '导入用户', exact: true }).click();
    await route('import');
    await surface.locator('textarea').fill('[{"email":"fixture-import"}]');
    await surface.locator('textarea').blur();
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/clients/import')),
      surface.getByRole('button', { name: '导入', exact: true }).click(),
    ]);
    await route('operations');
    const operationsKey = await page.evaluate(() => window.history.state.key);
    await surface.getByRole('button', { name: '批量管理', exact: true }).click();
    await route('batch');
    await layout.getByRole('checkbox', { name: 'fixture-alex' }).check();
    await capture('batch');
    await layout.locator('.vela-client-batch-bar').getByRole('button', { name: '操作', exact: true }).click();
    await route('bulk-actions');
    for (const [name, task] of [['附加', 'bulk-attach'], ['分离', 'bulk-detach'], ['添加到分组', 'bulk-group'],
      ['调整', 'bulk-adjust'], ['订阅链接', 'bulk-links']]) {
      await surface.getByRole('button', { name, exact: true }).click();
      await route(task);
      await surface.getByRole('heading').waitFor();
      await back();
      await route('bulk-actions');
    }
    await surface.getByRole('button', { name: '删除', exact: true }).click();
    const confirmation = page.getByRole('dialog');
    await confirmation.waitFor();
    await capture('confirm');
    await confirmation.getByRole('button', { name: '取消', exact: true }).click();
    assert.ok(!posts.includes('clients/bulkDel'));
    await back();
    await route('batch');
    assert.equal(await layout.getByRole('checkbox', { name: 'fixture-alex' }).isChecked(), true);
    await swipe(page.locator('.clients-page .content-area'));
    await route('operations');
    assert.equal(await page.evaluate(() => window.history.state.key), operationsKey);
    await back();
    await route();

    await rows.getByText('fixture-alex').click();
    await route('record');
    await capture('record');
    await surface.getByRole('button', { name: '编辑', exact: true }).click();
    await route('edit');
    const categories = surface.locator('[data-client-section]');
    await categories.first().waitFor();
    await capture('edit-directory');
    await categories.filter({ hasText: '基本' }).click();
    const email = surface.locator('input[id$="-email"]');
    await email.fill('fixture-draft');
    await page.evaluate(() => window.setPreviewViewport(435));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await back();
    assert.equal(new URL(page.url()).searchParams.get('section'), 'basic');
    assert.notEqual(await email.evaluate((input) => input === document.activeElement), true);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await back();
    await categories.filter({ hasText: '基本' }).click();
    assert.equal(await email.inputValue(), 'fixture-draft');
    await capture('edit-basics');
    await back();
    for (const item of await categories.all()) {
      await item.click();
      await page.waitForURL((url) => url.searchParams.has('section'));
      await surface.locator('form').waitFor();
      await back();
      await page.waitForURL((url) => !url.searchParams.has('section'));
    }
    await surface.getByRole('button', { name: '用量与变更记录', exact: true }).click();
    await surface.getByRole('heading', { name: /用量与变更记录/ }).waitFor();
    await back();
    await categories.first().waitFor();
    await back();
    await route('record');
    await surface.locator('.vela-client-action').first().click();
    await route('info');
    await surface.locator('.info-table').first().waitFor();
    await capture('detail');
    for (const name of ['IP 日志', 'HWID 设备']) {
      await surface.getByRole('button', { name, exact: true }).click();
      await surface.getByRole('heading', { name: new RegExp(name) }).waitFor();
      await capture(name.startsWith('IP') ? 'ip-log' : 'devices');
      await back();
      await surface.locator('.info-table').first().waitFor();
    }
    await back();
    await route('record');
    await surface.locator('.vela-client-action').nth(2).click();
    await route('qr');
    await surface.waitFor();
    await capture('qr');
    await back();
    await route('record');
    await back();
    await route();

    const slider = page.locator('.vela-slide-add[data-variant="user"]');
    await slider.focus();
    await slider.press('Enter');
    await route('new');
    await categories.first().waitFor();
    await capture('new-directory');
    await categories.filter({ hasText: '基本' }).click();
    await email.fill('fixture-created');
    await email.blur();
    const inboundChoice = surface.locator('input[id$="-inbounds"]');
    await inboundChoice.click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成入站' }).click();
    const create = surface.getByRole('button', { name: '创建', exact: true });
    for (let attempt = 1; attempt <= 2; attempt++) {
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/clients/add')),
        create.click(),
      ]);
      if (attempt === 1) {
        assert.equal(await email.inputValue(), 'fixture-created');
        assert.equal(new URL(page.url()).searchParams.get('section'), 'basic');
      }
    }
    await route();
    assert.equal(createAttempts, 2);
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
