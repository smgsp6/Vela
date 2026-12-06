import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { auditKeyboardFields } from './keyboard-audit.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const output = process.env.VELA_TEST_OUTPUT ?? 'test-artifacts/servers';
const inbound = (id, remark, nodeId) => ({
  id, remark, nodeId, protocol: 'trojan', port: 4100 + id, enable: true,
  tag: 'preview-' + id, up: 25000 * id, down: 127000 * id, expiryTime: 0, total: 0, listen: '',
  settings: '{"clients":[]}', streamSettings: '{"network":"tcp","security":"none"}',
  sniffing: '{"enabled":false}',
});
const records = [inbound(11, '法国测试入站', null), inbound(22, '韩国测试入站', 7), inbound(33, '备用测试入站', 8)];
const node = { id: 7, name: '韩国测试机', enable: true, status: 'online', cpuPct: 24.5, memPct: 37, cpuCores: 2, diskPct: 31, netUp: 16600, netDown: 33300,
  latencyMs: 28, xrayState: 'running', xrayVersion: 'v26.11.9', inboundCount: 1, clientCount: 3,
  scheme: 'https', tlsVerifyMode: 'verify', hasApiToken: true, address: 'kr-test.example.invalid', port: 2053 };
const others = [
  { id: 8, name: '备用测试机', enable: true, status: 'offline', cpuPct: 90, memPct: 99 },
  { id: 0, name: '下游测试机', guid: 'synthetic-subnode', transitive: true, status: 'online' },
];

async function mobileEditorChrome(dialog) {
  return dialog.evaluate((pane) => {
    const heading = pane.querySelector('.vela-mobile-panel-heading h1');
    const footer = pane.querySelector('.vela-mobile-panel-footer');
    const bar = footer;
    const [back, action] = bar.querySelectorAll('button');
    const position = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height];
    };
    const headingStyle = getComputedStyle(heading);
    const footerStyle = getComputedStyle(footer);
    const barStyle = getComputedStyle(bar);
    return {
      title: position(heading), titleFont: headingStyle.font, titleColor: headingStyle.color,
      footer: position(footer), backdrop: footerStyle.backdropFilter, gradient: footerStyle.backgroundImage,
      bar: position(bar), barBackground: barStyle.backgroundColor, barRadius: barStyle.borderRadius,
      paneBackground: getComputedStyle(pane).backgroundColor,
      back: position(back), actionHeight: position(action)[3],
    };
  });
}

function bottomBarStyle(bar) {
  return bar.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const { backgroundColor, backgroundImage, backdropFilter, borderRadius, boxShadow } = getComputedStyle(element);
    return { x, y, width, height, backgroundColor, backgroundImage, backdropFilter, borderRadius, boxShadow };
  });
}

async function checkMobileFooterActions(dialog) {
  const buttons = dialog.locator('.vela-management-footer-bar button');
  assert.equal(await buttons.count(), 2);
  const styles = await buttons.evaluateAll((controls) => controls.map((control) => {
    const { backgroundColor, backgroundImage, borderTopWidth, color } = getComputedStyle(control);
    return { backgroundColor, backgroundImage, borderTopWidth, color };
  }));
  assert.deepEqual(styles[1], styles[0]);
  assert.equal(styles[1].backgroundColor, 'rgba(0, 0, 0, 0)');
  assert.equal(styles[1].backgroundImage, 'none');
  assert.equal(styles[1].borderTopWidth, '0px');
}

async function checkPull(page, heading = page.locator('.vela-panel-surface .content-area')
  .locator('.vela-management-content, .vela-managed-body').first()) {
  const pull = page.locator('.vela-panel-pull-feedback .vela-pull-indicator');
  const initial = await heading.boundingBox();
  const dispatch = (event, y) => heading.evaluate((target, { event, y }) => {
    const touch = new Touch({ identifier: 1, target, clientX: 20, clientY: y });
    target.dispatchEvent(new TouchEvent(event, {
      bubbles: true, cancelable: true, changedTouches: [touch], touches: event === 'touchend' ? [] : [touch],
    }));
  }, { event, y });
  const y = initial.y + 12;
  await dispatch('touchstart', y);
  await dispatch('touchmove', y + 56);
  await pull.waitFor();
  assert.equal(await pull.getAttribute('data-status'), 'pull');
  const offset = (await heading.boundingBox()).y - initial.y;
  assert.ok(Math.abs(offset - 40.45) < 1, `Unexpected pull offset ${offset}`);
  await dispatch('touchmove', y + 110);
  assert.equal(await pull.getAttribute('data-status'), 'pull');
  await dispatch('touchend', y + 110);
  await pull.waitFor({ state: 'hidden' });
  await heading.evaluate(async (element) => {
    const animated = element.closest('.vela-managed-body, .vela-management-content, .vela-mobile-panel-scroll > *');
    await Promise.all((animated?.getAnimations() ?? []).map((animation) => animation.finished));
  });
  assert.ok(Math.abs((await heading.boundingBox()).y - initial.y) < 1);
  await dispatch('touchstart', y);
  await dispatch('touchmove', y + 125);
  await page.locator('.vela-pull-indicator[data-status="release"]').waitFor();
  await dispatch('touchend', y + 125);
  await page.locator('.vela-pull-indicator[data-status="updated"]').waitFor();
  await pull.waitFor({ state: 'hidden' });
  assert.ok(Math.abs((await heading.boundingBox()).y - initial.y) < 1);
}

async function swipeServerScreen(page, screen, distance) {
  const touch = await page.context().newCDPSession(page);
  const { y, height } = await screen.locator('.vela-mobile-panel-scroll').boundingBox();
  const x = distance > 0 ? 40 : 310;
  const top = Math.round(y + Math.min(height / 2, 160));
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: top }] });
  for (const percent of [0.25, 0.5, 0.75, 1]) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: Math.round(x + distance * percent), y: top }],
    });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
}

async function checkKeyboard(page, dialog, input, text) {
  const pane = dialog.locator('.vela-mobile-panel-scroll');
  const footer = dialog.locator('.vela-mobile-panel-footer');
  const activeKeyboard = page.locator('html[data-vela-keyboard]');
  const measure = () => input.evaluate((field) => {
    const scroll = field.closest('.vela-mobile-panel-scroll');
    return [scroll.scrollTop, Math.round(scroll.getBoundingClientRect().top), Math.round(field.getBoundingClientRect().top)];
  });
  const viewport = (height, top) => page.evaluate(async ({ height, top }) => {
    window.setPreviewViewport(height, top);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { height, top });
  await input.focus();
  await viewport(480, 0);
  await activeKeyboard.waitFor();
  await footer.waitFor({ state: 'hidden' });
  const first = await measure();
  assert.ok((await input.boundingBox()).y >= (await pane.boundingBox()).y - 1);
  for (const [index, character] of [...text].entries()) {
    await page.keyboard.insertText(character);
    await viewport(480, [5, 30, 12][index]);
    assert.deepEqual(await measure(), first);
  }
  await viewport(456, 24);
  assert.deepEqual(await measure(), first);
  await dialog.getByRole('button', { name: '完成', exact: true }).click();
  await viewport(844, 0);
  await activeKeyboard.waitFor({ state: 'detached' });
  await footer.waitFor();
  assert.equal(await input.inputValue(), text);
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.VELA_TEST_BROWSER ?? '/usr/bin/google-chrome' });
try {
  for (const theme of (process.env.VELA_TEST_THEMES ?? 'dark,light,desktop').split(',')) {
    const desktop = theme === 'desktop';
    const context = await browser.newContext({ viewport: desktop ? { width: 1366, height: 900 } : { width: 390, height: 844 },
      isMobile: !desktop, hasTouch: !desktop, locale: 'zh-CN', colorScheme: theme === 'dark' ? 'dark' : 'light',
      reducedMotion: theme === 'light' ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
    await context.addInitScript((mode) => {
      localStorage.setItem('theme-mode', mode === 'desktop' ? 'light' : mode);
      if (mode === 'desktop') return;
      const viewport = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.setPreviewViewport = (height, offsetTop = 0) => {
        const event = height === viewport.height ? 'scroll' : 'resize';
        Object.assign(viewport, { height, offsetTop });
        viewport.dispatchEvent(new Event(event));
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
    let showNodes = true;
    const certificateScopes = [];
    const certificateRequests = [];
    let emptyCertificates = false;
    let remoteTraffic = { netUp: node.netUp, netDown: node.netDown };
    const quotaSettings = { enabled: false, limit: 0, resetDay: 0, resetTime: '' };
    const remoteQuota = { ...quotaSettings, paused: false, available: true, sent: 6.43e9, recv: 6.47e9,
      interface: 'eth-remote-fixture', startedAt: '2026-12-04T00:00:00Z' };
    const localQuota = { ...remoteQuota, interface: 'eth-local-fixture', sent: 23456, recv: 34567 };
    const quotaWrites = [];
    let remoteQuotaAvailable = true;
    let remoteResources = {};
    let socket;
    await context.routeWebSocket('**/ws', (connection) => { socket = connection; });
    let historyReads = 0;
    const inboundTargets = [];
    const outbound = [];
    let cpu = 21.5;
    let toggled = false;
    let probeOk = false;
    let probeCount = 0;
    let saves = 0;
    let savedAddress = null;
    let localTraffic = { up: 12000, down: 19000 };
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) {
        outbound.push(url.hostname);
        return route.abort();
      }
      if (url.pathname.endsWith('/csrf-token')) return route.fulfill({ json: { token: 'synthetic-qa' } });
      const key = url.pathname.split('/panel/api/')[1];
      if (!key) return route.continue();
      if (key === 'nodes/test' || key === 'nodes/add') {
        const payload = request.postDataJSON();
        assert.equal(payload.name, '测试接入');
        assert.equal(payload.address, 'preview.example.invalid');
        assert.equal(Number(payload.port), 64321);
        assert.equal(payload.scheme, 'https');
        assert.equal(payload.basePath, '/test/');
        assert.equal(payload.apiToken, 'synthetic-only-input');
        if (key === 'nodes/test') {
          probeCount++;
          return route.fulfill({ json: { success: true, obj: probeOk
            ? { status: 'online', latencyMs: 25 }
            : { status: 'offline', error: 'Get "https://preview.example.invalid:64321/test/panel/api/server/status": context deadline exceeded' } } });
        }
        assert.ok(probeOk);
        saves++;
        return route.fulfill({ json: { success: true, obj: null } });
      }
      if (key === 'hosts/bulk/add') {
        const payload = request.postDataJSON();
        assert.deepEqual(payload.inboundIds, [22]);
        assert.deepEqual(payload.hosts, ['relay.example.invalid']);
        assert.equal(payload.port, 0);
        assert.equal(payload.remark, '韩国备用地址');
        savedAddress = { ...payload, id: 19, groupId: 'synthetic-address' };
        return route.fulfill({ json: { success: true, obj: null } });
      }
      if (key.startsWith('inbounds/setEnable/')) {
        assert.equal(key, 'inbounds/setEnable/22');
        assert.match(request.postData(), /false/);
        toggled = true;
      }
      if (key === 'inbounds/add') {
        const payload = new URLSearchParams(request.postData());
        inboundTargets.push(Number(payload.get('nodeId')));
        return route.fulfill({ json: { success: true, obj: { id: 44 } } });
      }
      if (key === 'server/nodeCertificates' && request.method() === 'POST') {
        certificateRequests.push({ nodeId: url.searchParams.get('nodeId'), ...request.postDataJSON() });
        return route.fulfill({ json: { success: certificateRequests.length > 1, msg: '合成证书未签发' } });
      }
      if (key === 'server/nodeCertificates') certificateScopes.push(url.searchParams.get('nodeId'));
      if (key === 'server/velaNetworkQuota') {
        const nodeId = url.searchParams.get('nodeId');
        assert.ok(nodeId === null || nodeId === '7');
        const quota = nodeId === '7' ? remoteQuota : localQuota;
        if (nodeId && !remoteQuotaAvailable) {
          return route.fulfill({ status: 502, json: { success: false, msg: '测试节点暂时无法读取总流量' } });
        }
        if (request.method() === 'POST') {
          const action = request.postDataJSON();
          quotaWrites.push({ nodeId, ...action });
          if (action.action === 'configure') Object.assign(quota, action.settings);
          if (action.action === 'reset') Object.assign(quota, { sent: 0, recv: 0 });
        }
        return route.fulfill({ json: { success: true, obj: quota } });
      }
      if (key.startsWith('nodes/history/7/')) {
        historyReads++;
        const t = 1796400000;
        const samples = key.includes('/mem/') ? [] : [{ t, v: 12 }, { t: t + 30, v: 24 }];
        return route.fulfill({ json: { success: true, obj: samples } });
      }
      const fixtures = {
        'nodes/list': showNodes ? [{ ...node, ...remoteTraffic, ...remoteResources }, ...others] : [],
        'hosts/list': savedAddress ? [savedAddress] : [],
        'inbounds/options': records,
        'server/status': { cpu, cpuCores: 1, logicalPro: 2, disk: { current: 24, total: 100 }, netIO: localTraffic,
          mem: { current: 1024, total: 4096 }, xray: { state: 'running', version: 'v26.11.9' } },
        'server/nodeCertificates': emptyCertificates ? [] : url.searchParams.get('nodeId') === '7'
          ? [{ domain: 'kr-cert.example.invalid', state: 'ready' },
            { domain: '203.0.113.15', ip: true, method: 'http-01', state: 'ready',
              inbounds: [{ id: 22, name: '韩国测试入站', enabled: true }] }]
          : [{ domain: 'fr-cert.example.invalid', state: 'ready' }],
        'setting/defaultSettings': {},
        'inbounds/list/slim': records, 'inbounds/get/22': records[1],
        'inbounds/allLinks': url.searchParams.get('server') === '7'
          ? ['trojan://fixture@kr-inbound.example.invalid:443']
          : ['trojan://fixture@fr-inbound.example.invalid:443', 'trojan://fixture@kr-inbound.example.invalid:443'],
        'clients/onlinesByGuid': {}, 'clients/activeInbounds': {}, 'clients/lastOnline': {},
      };
      if (request.method() === 'POST' && key === 'nodes/restartXray/7') throw new Error('Unexpected restart');
      return route.fulfill({ json: { success: true, obj: fixtures[key] ?? [] } });
    });

    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let homeBar;
    if (!desktop) {
      await page.goto(origin + '/panel/');
      const home = page.locator('.vela-mobile-nav');
      await home.waitFor();
      homeBar = await bottomBarStyle(home);
      assert.match(homeBar.backdropFilter, /blur/);
      assert.match(homeBar.backgroundImage, /linear-gradient/);
      const indicator = home.locator('.vela-mobile-nav-indicator');
      const checkIndicator = () => page.waitForFunction(() => {
        const nav = document.querySelector('.vela-mobile-nav');
        const pill = nav?.querySelector('.vela-mobile-nav-indicator')?.getBoundingClientRect();
        const active = nav?.querySelector('[aria-current]')?.getBoundingClientRect();
        return pill && active && ['x', 'y', 'width', 'height'].every((key) => Math.abs(pill[key] - active[key]) < 1);
      });
      await checkIndicator();
      await indicator.evaluate((element) => element.addEventListener('transitionrun', () => {
        element.dataset.sliding = 'true';
      }, { once: true }));
      await home.getByRole('button', { name: '用户', exact: true }).click();
      await page.waitForURL('**/panel/clients');
      await checkIndicator();
      assert.equal(await indicator.getAttribute('data-sliding'), theme === 'dark' ? 'true' : null);
      assert.deepEqual(await bottomBarStyle(home), homeBar);
    }
    await page.goto(origin + '/panel/more');
    const directory = page.locator('.vela-management-directory');
    const servers = directory.getByRole('link', { name: '服务器', exact: true });
    await servers.waitFor();
    if (!desktop) {
      await directory.getByRole('link', { name: '主机', exact: true }).waitFor();
      assert.equal(await directory.getByRole('link', { name: '服务器批量操作', exact: true }).count(), 0);
      assert.equal(await page.getByRole('checkbox', { name: '服务器批量操作', includeHidden: true }).count(), 0);
      await checkPull(page);
      await page.screenshot({ path: `${output}/management-${theme}.png` });
    }
    await servers.click();
    await page.waitForURL('**/panel/servers');
    const cards = page.locator('.vela-server-card');
    await cards.nth(3).waitFor();
    assert.equal(await page.locator('.vela-server-summary, .vela-server-advanced').count(), 0);
    assert.equal(await page.locator('.vela-managed-body').getByRole('link', { name: '主机', exact: true }).count(), 0);
    if (!desktop) await checkPull(page);
    assert.equal(await cards.count(), 4);
    assert.match(await cards.nth(2).innerText(), /离线/);
    assert.doesNotMatch(await cards.nth(2).innerText(), /90%|99%/);
    const ring = cards.nth(1).locator('.vela-server-health-dot');
    assert.equal(await ring.evaluate((dot) => getComputedStyle(dot, '::after').borderTopStyle), 'solid');
    assert.equal(await ring.evaluate((dot) => getComputedStyle(dot, '::after').animationName),
      theme === 'light' ? 'none' : 'vela-status-pulse');
    assert.equal(await cards.nth(2).locator('[data-status-pulse]').count(), 0);
    assert.doesNotMatch(await page.locator('.vela-managed-body').innerText(), /kr-test\.example/);
    await cards.first().getByText('22%').waitFor();
    assert.deepEqual(await cards.first().locator('.vela-server-identity > :is(strong, small)').allTextContents(),
      ['法国', '管理机', '2 核']);
    assert.deepEqual(await cards.nth(1).locator('.vela-server-identity > :is(strong, small)').allTextContents(),
      ['韩国测试机', '2 核']);
    for (const [index, country] of ['FR', 'KR'].entries()) {
      const flag = cards.nth(index).locator('svg.vela-server-flag');
      assert.equal(await flag.getAttribute('data-country'), country);
      const { width, height } = await flag.boundingBox();
      assert.deepEqual([width, height], [22.5, 15]);
      assert.equal(await flag.evaluate((icon) => getComputedStyle(icon).borderRadius), '0px');
    }
    assert.match(await cards.nth(1).innerText(), /2 核.*硬盘.*31%.*吞吐.*48\.7 KB\/s/s);
    assert.equal(await cards.nth(2).locator('.vela-server-card-strip [data-metric]').count(), 0);
    const throughputCell = cards.nth(1).locator('.vela-server-card-strip [data-metric=throughput]').first();
    assert.equal(await throughputCell.evaluate((cell) => getComputedStyle(cell).backgroundColor),
      theme === 'dark' ? 'rgb(86, 169, 191)' : 'rgb(0, 131, 167)');
    assert.equal(await throughputCell.evaluate((cell) => getComputedStyle(cell).boxShadow), 'none');
    assert.equal(await cards.nth(1).locator('.vela-server-card-strip [data-metric=cpu]').first()
      .evaluate((cell) => getComputedStyle(cell).backgroundColor), 'rgb(22, 119, 255)');
    assert.ok(await cards.evaluateAll((list) => list.every((card) => card.scrollWidth <= card.clientWidth)));
    const addHost = page.getByRole('button', { name: desktop ? '接入服务器' : '滑动接入服务器', exact: true });
    if (desktop) {
      await addHost.click();
    } else {
      const bounds = await addHost.boundingBox();
      await page.mouse.move(bounds.x + 28, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width - 14, bounds.y + bounds.height / 2, { steps: 12 });
      await page.mouse.up();
    }
    const addDialog = page.getByRole('dialog', { name: '接入服务器', exact: true });
    await addDialog.waitFor();
    const port = addDialog.getByLabel('端口', { exact: true });
    const advanced = addDialog.locator('summary').filter({ hasText: /^高级配置$/ });
    const endpointOptions = addDialog.locator('.vela-node-connect-parameters > summary');
    const save = desktop
      ? addDialog.locator('.ant-modal-footer .ant-btn-primary')
      : addDialog.getByRole('button', { name: '接入服务器', exact: true });
    const connectChrome = desktop ? null : await mobileEditorChrome(addDialog);
    if (!desktop) {
      const bar = addDialog.locator('.vela-management-footer-bar');
      assert.equal(await bar.getByRole('button', { name: '返回', exact: true }).count(), 1);
      assert.equal(await bar.getByRole('button', { name: '接入服务器', exact: true }).count(), 1);
      assert.equal(await addDialog.locator('header').getByRole('button', { name: '返回', exact: true }).count(), 0);
      await checkMobileFooterActions(addDialog);
      assert.ok(connectChrome.back[3] >= 44 && connectChrome.actionHeight >= 44);
      assert.deepEqual(await bottomBarStyle(bar), homeBar);
      assert.equal(await addDialog.locator('.vela-mobile-editor-card').count(), 3);
      const geometry = await addDialog.locator('.vela-mobile-editor-card').evaluateAll((items) =>
        items.map((item) => {
          const { top, bottom } = item.getBoundingClientRect();
          return { top, bottom };
        }));
      assert.ok(geometry.slice(1).every((card, index) => Math.round(card.top - geometry[index].bottom) === 12));
      for (const field of [addDialog.getByLabel('地址', { exact: true }), addDialog.getByRole('combobox', { name: /TLS 校验/ })]) {
        assert.equal(Math.round((await field.boundingBox()).height), 44);
      }
      assert.equal(await addDialog.getByRole('heading', { name: '连接状态', exact: true }).count(), 0);
      assert.equal(await addDialog.getByRole('button', { name: '测试连接', exact: true }).isVisible(), true);
      assert.equal(await addDialog.getByRole('switch', { name: /允许私有地址/ }).getAttribute('aria-checked'), 'false');
      assert.equal(await port.isVisible(), false);
      await page.screenshot({ path: `${output}/server-connect-${theme}.png` });
      await endpointOptions.click();
      await port.waitFor();
      assert.equal(await port.inputValue(), '');
      assert.ok(await auditKeyboardFields(addDialog, 'server/connect') >= 5);
      await endpointOptions.click();
      const tlsPicker = addDialog.getByRole('combobox', { name: /TLS 校验/ });
      await tlsPicker.click();
      const choiceSheet = page.getByRole('dialog', { name: 'TLS 校验', exact: true });
      await choiceSheet.waitFor();
      await choiceSheet.getByRole('button', { name: '跳过校验' }).click();
      await addDialog.getByText(/跳过校验会失去/).waitFor();
      assert.equal(await addDialog.locator('.ant-alert').count(), 0);
      await tlsPicker.click();
      await choiceSheet.getByRole('button', { name: /固定证书/ }).click();
      await addDialog.getByText('固定证书的 SHA-256', { exact: true }).waitFor();
      await tlsPicker.click();
      await choiceSheet.getByRole('button', { name: /默认 CA/ }).click();
      assert.equal(await addDialog.getByText(/跳过校验会失去/).count(), 0);
      assert.equal(await addDialog.getByText('连接出站', { exact: true }).isVisible(), false);
      await advanced.click();
      assert.equal(await addDialog.getByText('连接出站', { exact: true }).isVisible(), true);
      await addDialog.getByRole('button', { name: '测试连接', exact: true }).waitFor();
      await advanced.click();
    } else {
      assert.equal(await port.inputValue(), '');
    }
    const address = addDialog.getByLabel('地址', { exact: true });
    if (!desktop) await checkKeyboard(page, addDialog, address, 'tes');
    await addDialog.getByLabel('名称', { exact: true }).fill('测试接入');
    if (!desktop) {
      await address.fill('preview.example.invalid');
      await save.click();
      await port.waitFor();
      assert.equal(probeCount, 0);
      await endpointOptions.click();
    }
    await address.evaluate((input) => {
      const data = new DataTransfer();
      data.setData('text/plain', 'https://preview.example.invalid:64321/test/');
      input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    });
    assert.equal(await address.inputValue(), 'preview.example.invalid');
    if (!desktop) assert.match(await endpointOptions.innerText(), /64321.*\/test\//s);
    assert.equal(await port.inputValue(), '64321');
    assert.equal(await addDialog.getByLabel('基础路径', { exact: true }).inputValue(), '/test/');
    await save.click();
    assert.equal(probeCount, 0);
    const token = addDialog.getByPlaceholder('粘贴远端节点的 API 令牌');
    await token.fill('synthetic-only-input');
    assert.equal(await token.getAttribute('type'), 'password');
    if (!desktop) {
      await address.fill('http://preview.example.invalid:64321/test/');
      await save.click();
      await addDialog.getByText(/HTTP 会明文传输/).waitFor();
      assert.equal(probeCount, 0);
      await address.fill('https://preview.example.invalid:64321/test/');
    }
    await save.click();
    await addDialog.getByText(/远端面板响应超时/).waitFor();
    assert.doesNotMatch(await addDialog.innerText(), /context deadline exceeded/);
    assert.equal(saves, 0);
    assert.equal(await address.inputValue(), 'preview.example.invalid');
    if (!desktop) await page.screenshot({ path: `${output}/server-connect-failure-${theme}.png` });
    probeOk = true;
    if (!desktop) {
      await advanced.click();
      await addDialog.getByRole('button', { name: '测试连接', exact: true }).click();
      await addDialog.getByRole('status').filter({ hasText: /连接正常/ }).waitFor();
      assert.equal(saves, 0);
    }
    await save.click();
    await addDialog.waitFor({ state: 'hidden' });
    assert.equal(saves, 1);
    assert.equal(probeCount, desktop ? 2 : 3);
    const localSegments = cards.first().locator('.vela-server-card-strip [data-metric=throughput]');
    assert.equal(await localSegments.count(), 3);
    for (const [metric, count] of [['cpu', 2], ['memory', 4], ['disk', 3], ['throughput', 3]]) {
      assert.equal(await cards.nth(1).locator(`.vela-server-card-strip [data-metric=${metric}]`).count(), count);
    }
    if (!desktop) {
      assert.equal(await addHost.getAttribute('data-completed'), null);
      const spacing = await cards.evaluateAll(([a, b]) => b.getBoundingClientRect().top - a.getBoundingClientRect().bottom);
      assert.equal(spacing, 12);
      const slider = await addHost.boundingBox();
      const firstCard = await cards.first().boundingBox();
      const thumb = await addHost.locator('.vela-slide-add-thumb').boundingBox();
      assert.equal(firstCard.y - slider.y - slider.height, 12);
      assert.equal(Math.round(firstCard.height), 83);
      assert.equal(Math.round(firstCard.width), 366);
      assert.equal(Math.round(slider.height), 83);
      assert.equal(Math.round(thumb.width), 60);
      await page.locator('.vela-managed-footer').getByRole('button', { name: '返回', exact: true }).click();
      await page.waitForURL('**/panel/more');
      await directory.getByRole('link', { name: '主机', exact: true }).click();
      await page.getByRole('heading', { name: '主机', exact: true }).waitFor();
      const addAddress = page.getByRole('button', { name: /滑动.*添加线路地址/ });
      await addAddress.focus();
      await page.keyboard.press('Enter');
      const addressDialog = page.getByRole('dialog', { name: '添加线路地址' });
      await addressDialog.waitFor();
      assert.deepEqual(await mobileEditorChrome(addressDialog), connectChrome);
      assert.equal(await addressDialog.getByRole('tablist').count(), 0);
      assert.equal(await addressDialog.getByLabel('端口', { exact: true }).inputValue(), '');
      assert.equal(await addressDialog.getByText('描述', { exact: true }).isVisible(), false);
      await addressDialog.getByRole('combobox', { name: '入站', exact: true }).click();
      const chooseInbound = page.getByRole('dialog', { name: '入站', exact: true });
      await chooseInbound.getByRole('button', { name: '韩国测试入站', exact: true }).click();
      await chooseInbound.getByRole('button', { name: '完成', exact: true }).click();
      const override = addressDialog.getByPlaceholder('留空沿用入站地址');
      await override.fill('relay.example.invalid');
      await override.press('Enter');
      const remark = addressDialog.getByLabel('地址备注', { exact: true });
      await checkKeyboard(page, addressDialog, remark, '韩备机');
      await remark.fill('韩国备用地址');
      await addressDialog.locator('summary').filter({ hasText: /^常规$/ }).first().click();
      assert.equal(await addressDialog.getByText('描述', { exact: true }).isVisible(), true);
      await addressDialog.locator('summary').filter({ hasText: /^常规$/ }).first().click();
      const advanced = addressDialog.locator('.vela-host-address-options > details > summary').filter({ hasText: /^高级$/ });
      await advanced.click();
      assert.equal(await addressDialog.getByRole('tablist').count(), 0);
      await advanced.click();
      await addressDialog.locator('.vela-mobile-panel-scroll').evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: `${output}/host-address-${theme}.png` });
      await addressDialog.getByRole('button', { name: '保存', exact: true }).click();
      await addressDialog.waitFor({ state: 'hidden' });
      assert.ok(savedAddress);
      await page.locator('.vela-managed-footer').getByRole('button', { name: '返回', exact: true }).click();
      await page.waitForURL('**/panel/more');
      await servers.click();
      await page.waitForURL('**/panel/servers');
    }
    localTraffic = { up: 100, down: 700 };
    cpu = 44.5;
    await cards.first().getByText('45%').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.vela-server-card:first-of-type .vela-server-card-strip [data-metric=throughput]').length === 1);
    await page.getByRole('link', { name: /韩国测试机/ }).click();
    await page.getByRole('heading', { name: '韩国测试机', exact: true }).waitFor();
    const detail = page.locator('.vela-servers-page .vela-managed-page');
    assert.equal(await detail.getByRole('heading', { name: '本机', exact: true }).count(), 0);
    assert.equal(await detail.getByRole('link', { name: 'VPS 总流量' }).getAttribute('href'), '/panel/network-quota?server=7');
    if (!desktop) {
      const back = detail.getByRole('button', { name: '返回', exact: true });
      const rect = await back.boundingBox();
      assert.ok(rect.height >= 44);
      assert.ok(rect.y + rect.height <= 844);
      await page.screenshot({ path: `${output}/server-detail-${theme}.png` });
    }
    await detail.getByRole('link', { name: '入站', exact: true }).click();
    await page.waitForURL('**/inbounds?server=7');
    await page.getByText('韩国测试入站', { exact: true }).first().waitFor();
    assert.equal(await page.getByText('法国测试入站', { exact: true }).count(), 0);
    assert.equal(await page.getByText('备用测试入站', { exact: true }).count(), 0);
    if (!desktop) {
      const actions = page.getByRole('button', { name: '入站操作', exact: true });
      await actions.waitFor();
      await page.screenshot({ path: `${output}/scoped-inbounds-${theme}.png` });
      await actions.click();
      await page.waitForURL('**/inbounds/actions/operations?server=7');
      const operations = page.locator('.vela-inbound-operations');
      await operations.getByRole('button', { name: '批量管理', exact: true }).waitFor();
      assert.equal(await operations.getByRole('button', { name: '导入入站', exact: true }).count(), 0);
      assert.equal(await operations.getByRole('button', { name: '重置所有入站流量', exact: true }).count(), 0);
      await operations.getByRole('button', { name: '连接链接', exact: true }).click();
      await page.waitForURL('**/inbounds/actions/export?server=7');
      const exported = page.locator('textarea:visible');
      await exported.waitFor();
      assert.equal(await exported.inputValue(), 'trojan://fixture@kr-inbound.example.invalid:443');
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await page.waitForURL('**/inbounds/actions/operations?server=7');
      await operations.getByRole('button', { name: '批量管理', exact: true }).click();
      await page.waitForURL('**/inbounds/actions/batch?server=7');
      assert.equal(await page.locator('.vela-inbound-phone-name').count(), 1);
      await page.locator('.vela-inbound-batch-back').click();
      await page.waitForURL('**/inbounds/actions/operations?server=7');
      await operations.getByRole('button', { name: '返回', exact: true }).click();
      await page.waitForURL('**/inbounds?server=7');
      await page.locator('.vela-inbound-phone-row .vela-inbound-phone-name').click();
      const toggle = page.locator('.vela-inbound-row-enable').getByRole('switch');
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/inbounds/setEnable/22')),
        toggle.click(),
      ]);
      await page.waitForFunction(() => document.querySelector('.vela-inbound-row-enable [role=switch]')?.getAttribute('aria-checked') === 'false');
      assert.ok(toggled);
      await page.locator('.vela-inbound-row-actions .vela-mobile-panel-back').click();
      await page.waitForURL('**/inbounds?server=7');
      await page.locator('.vela-slide-add[data-variant="inbound"]').press('Enter');
      await page.waitForURL('**/inbounds/new?server=7');
      const editor = page.locator('.vela-inbound-settings');
      await editor.getByRole('button', { name: '基础配置', exact: true }).click();
      await page.waitForURL('**/inbounds/new/basic?server=7');
      await editor.getByText('韩国测试机', { exact: true }).waitFor();
      await editor.locator('.vela-inbound-settings-save').click();
      await page.waitForURL('**/inbounds?server=7');
    } else {
      await page.getByRole('button', { name: '添加入站', exact: true }).click();
      const editor = page.getByRole('dialog', { name: '添加入站', exact: true });
      await editor.getByText('韩国测试机', { exact: true }).waitFor();
      await editor.locator('.ant-modal-footer .ant-btn-primary').click();
      await editor.waitFor({ state: 'hidden' });
    }
    assert.deepEqual(inboundTargets, [7]);
    await page.locator('.vela-server-scope').getByRole('link', { name: '返回' }).click();
    await detail.getByRole('link', { name: '域名与证书' }).click();
    await page.waitForURL('**/certificates?server=7');
    await page.getByText('kr-cert.example.invalid', { exact: true }).first().waitFor();
    assert.deepEqual(certificateScopes, ['7']);
    assert.equal(await page.getByText('fr-cert.example.invalid', { exact: true }).count(), 0);
    if (!desktop) {
      await page.locator('.vela-management-resource .vela-slide-add').press('Enter');
      const request = page.getByRole('dialog', { name: '申请证书', exact: true });
      const dns = request.getByRole('radio', { name: 'Cloudflare DNS', exact: true });
      const http = request.getByRole('radio', { name: /ACME/ });
      const domain = request.getByLabel('入站域名', { exact: true });
      const zone = request.getByLabel('Cloudflare 区域 ID', { exact: true });
      const token = request.getByLabel('Cloudflare DNS API Token', { exact: true });
      assert.equal(await dns.isChecked(), true);
      await domain.fill('kr-inbound.example.invalid');
      await http.tap();
      assert.equal(await http.isChecked(), true);
      assert.equal(await zone.count(), 0);
      await dns.tap();
      assert.equal(await dns.isChecked(), true);
      assert.equal(await domain.inputValue(), 'kr-inbound.example.invalid');
      const fields = request.locator('.vela-certificate-method-options, input.ant-input:not(.ant-input-affix-wrapper input), .ant-input-affix-wrapper');
      const dimensions = await fields.evaluateAll((list) => list.map((item) => {
        const { x, width, height } = item.getBoundingClientRect();
        return [x, width, height];
      }));
      assert.equal(dimensions.length, 4);
      assert.ok(dimensions.every((size) => size.join(',') === dimensions[0].join(',')), JSON.stringify(dimensions));
      assert.equal(dimensions[0][2], 44);
      assert.deepEqual(await mobileEditorChrome(request), connectChrome);
      await checkMobileFooterActions(request);
      await page.screenshot({ path: `${output}/certificate-request-${theme}.png` });
      assert.equal(await auditKeyboardFields(request.locator('form'), 'certificates/dns-01'), 3);
      await zone.fill('synthetic-dns-zone');
      await token.fill('synthetic-dns-token');
      const apply = request.locator('footer').getByRole('button', { name: '申请证书', exact: true });
      await apply.click();
      await request.getByRole('alert').waitFor();
      assert.equal(await zone.inputValue(), 'synthetic-dns-zone');
      assert.equal(await token.inputValue(), '');
      await token.fill('synthetic-dns-token');
      await apply.click();
      await request.getByRole('status').waitFor();
      assert.deepEqual(certificateRequests, Array(2).fill({ nodeId: '7', domain: 'kr-inbound.example.invalid',
        zoneId: 'synthetic-dns-zone', token: 'synthetic-dns-token', method: 'dns-01' }));
      await request.locator('footer').getByRole('button', { name: '返回', exact: true }).click();
      await request.waitFor({ state: 'hidden' });
    }
    if (desktop) await page.locator('.vela-server-scope').getByRole('link', { name: '返回' }).click();
    else await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
    await detail.getByRole('link', { name: '连接与控制' }).click();
    await page.waitForURL('**/nodes?server=7');
    if (desktop) {
      await page.locator('.vela-server-scope').getByText('韩国测试机', { exact: true }).waitFor();
      assert.equal(await page.getByText('备用测试机', { exact: true }).count(), 0);
    } else {
      const dialog = page.getByRole('dialog', { name: '韩国测试机', exact: true });
      await dialog.getByRole('button', { name: '重启 Xray', exact: true }).waitFor();
      assert.deepEqual(await bottomBarStyle(dialog.locator('footer')), homeBar);
      assert.equal(await dialog.locator('h1 svg').getAttribute('data-country'), 'KR');
      await page.screenshot({ path: `${output}/server-control-${theme}.png` });
      await checkPull(page, dialog.locator('.vela-mobile-panel-scroll .vela-management-switch-row'));
      await swipeServerScreen(page, dialog, 24);
      await dialog.getByRole('button', { name: '系统历史', exact: true }).click();
      const history = page.getByRole('dialog', { name: '系统历史', exact: true });
      await history.waitFor();
      assert.deepEqual(await bottomBarStyle(history.locator('footer')), homeBar);
      const firstSeries = history.locator('.vela-node-history-series').first();
      await firstSeries.getByText('CPU', { exact: true }).waitFor();
      assert.equal(await history.locator('.vela-node-history-series').count(), 3);
      const readsBeforePull = historyReads;
      await checkPull(page, firstSeries.locator('h2'));
      assert.ok(historyReads >= readsBeforePull + 4);
      await page.screenshot({ path: `${output}/server-history-${theme}.png` });
      await history.getByRole('button', { name: '返回', exact: true }).click();
      assert.equal(await dialog.getByText('CPU', { exact: true }).count(), 0);
      assert.equal(await dialog.getByRole('button', { name: '更新面板', exact: true }).count(), 0);
      await dialog.getByRole('button', { name: '编辑', exact: true }).click();
      const editor = page.getByRole('dialog', { name: '编辑连接', exact: true });
      await editor.waitFor();
      assert.deepEqual(await mobileEditorChrome(editor), connectChrome);
      await checkMobileFooterActions(editor);
      await page.screenshot({ path: `${output}/server-edit-${theme}.png` });
      const editAddress = editor.getByLabel('地址', { exact: true });
      assert.equal(await editAddress.inputValue(), 'kr-test.example.invalid');
      await editAddress.clear();
      await checkKeyboard(page, editor, editAddress, 'tes');
      await editor.getByRole('button', { name: '返回', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      await swipeServerScreen(page, dialog, -170);
      await dialog.waitFor();
      await swipeServerScreen(page, dialog, 170);
      await page.waitForURL('**/servers/7');
    }
    await page.goto(origin + '/panel/nodes');
    await page.getByText('韩国测试机', { exact: true }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: /添加节点/ }).count(), 0);
    if (!desktop) {
      await page.goto(origin + '/panel/servers/7');
      await page.getByRole('link', { name: 'VPS 总流量' }).click();
      await page.waitForURL('**/network-quota?server=7');
      await page.getByText('eth-remote-fixture', { exact: true }).waitFor();
      await page.getByText('韩国测试机', { exact: true }).waitFor();
      await page.getByText('12.9 GB', { exact: true }).waitFor();
      const saveQuota = page.getByRole('button', { name: '保存', exact: true });
      const limit = page.getByRole('spinbutton', { name: '流量上限（GB）' });
      assert.equal(await limit.inputValue(), '');
      assert.equal(await limit.getAttribute('placeholder'), '填写上限');
      assert.ok(await saveQuota.isDisabled());
      await page.getByRole('switch', { name: '达到上限时暂停入站' }).click();
      await page.getByRole('switch', { name: '每月自动重置并恢复' }).click();
      await page.getByText('开启暂停入站前，请填写流量上限。', { exact: true }).waitFor();
      await saveQuota.click();
      assert.ok(await limit.evaluate((input) => input === document.activeElement));
      assert.deepEqual(quotaWrites, []);
      await limit.fill('1000');
      await limit.blur();
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/velaNetworkQuota?nodeId=7') &&
          response.request().method() === 'POST'),
        saveQuota.click(),
      ]);
      assert.deepEqual(quotaWrites, [{ nodeId: '7', action: 'configure',
        settings: { enabled: true, limit: 1_000_000_000_000, resetDay: 1, resetTime: '00:00' } }]);
      await page.reload();
      await page.getByText('eth-remote-fixture', { exact: true }).waitFor();
      assert.equal(await limit.inputValue(), '1000');
      await page.screenshot({ path: `${output}/remote-network-quota-${theme}.png` });
      const resetQuota = page.getByRole('button', { name: '重置用量', exact: true });
      const resetDialog = page.locator('.vela-mobile-panel-layer[data-mode="confirm"]:visible');
      await resetQuota.tap();
      await resetDialog.getByRole('heading', { name: '重置用量', exact: true }).waitFor();
      assert.equal(await quotaWrites.length, 1);
      assert.equal(await page.locator('.ant-popconfirm:visible').count(), 0);
      await resetDialog.getByRole('button', { name: '取消', exact: true }).tap();
      await resetDialog.waitFor({ state: 'hidden' });
      assert.equal(await quotaWrites.length, 1);
      await resetQuota.tap();
      await resetDialog.getByRole('button', { name: /确\s*定/ }).tap();
      await page.getByText('0 B / 1,000 GB', { exact: true }).waitFor();
      assert.deepEqual(quotaWrites[1], { nodeId: '7', action: 'reset' });
      await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
      await page.waitForURL('**/servers/7');
      remoteQuotaAvailable = false;
      await page.getByRole('link', { name: 'VPS 总流量' }).click();
      await page.getByText('测试节点暂时无法读取总流量', { exact: true }).waitFor();
      assert.ok(await saveQuota.count() === 0 || await saveQuota.isDisabled());
      remoteQuotaAvailable = true;
      await page.getByRole('button', { name: '重新读取' }).click();
      await page.getByText('eth-remote-fixture', { exact: true }).waitFor();
    }
    await page.goto(origin + '/panel/servers/via-synthetic-subnode');
    await page.getByRole('heading', { name: '下游测试机' }).waitFor();
    assert.equal(await page.getByRole('link', { name: '连接与控制', exact: true }).count(), 0);
    await page.goto(origin + '/panel/servers/0');
    await detail.getByRole('button', { name: '服务器名称' }).click();
    const rename = page.getByRole('dialog', { name: '服务器名称', exact: true });
    const name = rename.getByPlaceholder('例如：法国');
    if (desktop) {
      await name.fill('法国云');
      await rename.locator('.ant-modal-footer .ant-btn-primary').click();
    } else {
      await checkKeyboard(page, rename, name, '法国云');
      await rename.getByRole('button', { name: '保存', exact: true }).click();
    }
    await rename.waitFor({ state: 'hidden' });
    await detail.getByRole('heading', { name: '法国云', exact: true }).waitFor();
    await page.locator('.vela-managed-body').getByRole('link', { name: 'VPS 总流量' }).click();
    await page.waitForURL('**/network-quota?server=0');
    await page.getByText('eth-local-fixture', { exact: true }).waitFor();
    assert.equal(await page.getByRole('spinbutton', { name: '流量上限（GB）' }).inputValue(), '');
    if (!desktop) {
      await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
      await page.waitForURL('**/servers/0');
      await page.goto(origin + '/panel/more');
      await page.locator('main').getByRole('link', { name: 'VPS 总流量', exact: true }).click();
      await page.waitForURL('**/network-quota');
      const directory = page.locator('.vela-managed-body');
      const korea = directory.getByRole('link', { name: /韩国测试机.*在线/ });
      await korea.waitFor();
      await directory.getByRole('link', { name: /备用测试机.*离线/ }).waitFor();
      await directory.getByText('由上级节点管理', { exact: true }).waitFor();
      assert.equal(await directory.getByRole('link', { name: /下游测试机/ }).count(), 0);
      await page.screenshot({ path: `${output}/network-quota-directory-${theme}.png` });
      await korea.click();
      await page.getByText('eth-remote-fixture', { exact: true }).waitFor();
      await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
      await page.waitForURL('**/network-quota');
      await directory.getByRole('link', { name: /法国云/ }).click();
      await page.getByText('eth-local-fixture', { exact: true }).waitFor();
    }
    await page.goto(origin + '/panel/servers/999');
    await page.getByText('找不到这台已直连的服务器', { exact: true }).waitFor();
    await page.goto(origin + '/panel/servers');
    await cards.nth(3).waitFor();
    assert.deepEqual(await cards.first().locator('.vela-server-identity > :is(strong, small)').allTextContents(),
      ['法国云', '管理机', '2 核']);
    assert.equal(await cards.first().locator('svg.vela-server-flag').getAttribute('data-country'), 'FR');
    if (!desktop) await page.screenshot({ path: `${output}/servers-${theme}.png` });

    const beforeUnavailable = certificateScopes.length;
    await page.goto(origin + '/panel/certificates?server=8');
    await page.getByRole('status').getByText(/通过 HTTPS 身份校验/).waitFor();
    assert.equal(await page.getByRole('button', { name: '申请证书', exact: true }).count(), 0);
    assert.equal(certificateScopes.length, beforeUnavailable);

    await page.goto(origin + '/panel/certificates?server=0');
    await page.getByText('fr-cert.example.invalid', { exact: true }).first().waitFor();
    assert.equal(certificateScopes.at(-1), null);
    assert.equal(await page.getByText('下游测试机', { exact: true }).count(), 0);

    if (!desktop) {
      await page.goto(origin + '/panel/certificates');
      await page.getByText('fr-cert.example.invalid', { exact: true }).waitFor();
      await page.getByText('kr-cert.example.invalid', { exact: true }).waitFor();
      await page.getByRole('button', { name: /203\.0\.113\.15.*韩国测试机.*公网 IP 证书/ }).click();
      const certificate = page.getByRole('dialog', { name: '证书详情' });
      await certificate.getByText('韩国测试入站', { exact: true }).waitFor();
      await certificate.getByRole('button', { name: '返回' }).click();
      await certificate.waitFor({ state: 'hidden' });
      await page.goto(origin + '/panel/certificates?server=7');
      await page.locator('.vela-management-resource .vela-slide-add').press('Enter');
      const ipRequest = page.getByRole('dialog', { name: '申请证书', exact: true });
      await ipRequest.getByRole('radio', { name: '公网 IP 证书', exact: true }).tap();
      await ipRequest.getByLabel('公网 IP', { exact: true }).fill('203.0.113.15');
      assert.equal(await ipRequest.getByLabel('Cloudflare DNS API Token', { exact: true }).count(), 0);
      await ipRequest.getByRole('button', { name: '申请证书', exact: true }).click();
      await page.getByText('已提交申请，可在上面查看进度。', { exact: true }).waitFor();
      assert.deepEqual(certificateRequests.at(-1), { nodeId: '7', domain: '203.0.113.15', method: 'http-01' });
      emptyCertificates = true;
      await page.goto(origin + '/panel/certificates?server=7');
      const emptyRow = page.getByText('暂无托管证书', { exact: true });
      await emptyRow.waitFor();
      const serverRow = page.getByText('证书所在服务器', { exact: true });
      const measure = (row) => row.evaluate((label) => {
        const { x, width, height } = label.closest('.vela-client-mobile-card').getBoundingClientRect();
        const { fontSize, lineHeight } = getComputedStyle(label);
        return { x, width, height, fontSize, lineHeight };
      });
      const dimensions = await measure(emptyRow);
      assert.deepEqual(dimensions, await measure(serverRow));
      assert.equal(dimensions.height, 54);
      assert.equal(dimensions.fontSize, '17px');
      await page.screenshot({ path: `${output}/certificate-empty-${theme}.png` });
    }

    localTraffic = { up: 130000, down: 167165 };
    remoteTraffic = { netUp: 1000, netDown: 2686 };
    await page.goto(origin + '/panel/servers');
    await cards.first().getByText('290.2 KB/s', { exact: true }).waitFor();
    await cards.nth(1).getByText('3.6 KB/s', { exact: true }).waitFor();
    const remoteSegments = cards.nth(1).locator('.vela-server-card-strip [data-metric=throughput]');
    assert.equal(await localSegments.count(), 5);
    assert.equal(await remoteSegments.count(), 1);
    assert.equal(await remoteSegments.first().evaluate((cell) => getComputedStyle(cell).animationName), 'none');
    assert.ok(socket, 'expected the panel to connect to the live metrics stream');
    const publishRemoteMetrics = () => socket.send(JSON.stringify({ type: 'nodes',
      payload: [{ ...node, ...remoteTraffic, ...remoteResources }, ...others] }));
    remoteTraffic = { netUp: 12 * 1024, netDown: 28 * 1024 };
    publishRemoteMetrics();
    await cards.nth(1).getByText('40.0 KB/s', { exact: true }).waitFor();
    assert.equal(await remoteSegments.count(), 3);
    assert.equal(await localSegments.count(), 5);
    if (!desktop) {
      await page.screenshot({ path: `${output}/throughput-bands-${theme}.png`, animations: 'disabled' });
    }
    for (const [rate, display, cells] of [
      [0, '0 B/s', 0], [9, '9.0 KB/s', 1], [10, '10.0 KB/s', 2],
      [24, '24.0 KB/s', 2], [25, '25.0 KB/s', 3], [24, '24.0 KB/s', 2],
      [49, '49.0 KB/s', 3], [50, '50.0 KB/s', 4], [49, '49.0 KB/s', 3],
      [99, '99.0 KB/s', 4], [100, '100.0 KB/s', 5], [299, '299.0 KB/s', 5], [300, '300.0 KB/s', 6],
      [639, '639.0 KB/s', 6], [640, '640.0 KB/s', 7], [1023, '1023.0 KB/s', 7], [1024, '1.0 MB/s', 8],
      [30 * 1024, '30.0 MB/s', 8], [0, '0 B/s', 0],
    ]) {
      remoteTraffic = { netUp: rate * 1024, netDown: 0 };
      publishRemoteMetrics();
      await cards.nth(1).getByText(display, { exact: true }).waitFor();
      assert.equal(await remoteSegments.count(), cells);
      assert.equal(await localSegments.count(), 5);
    }
    remoteResources = { cpuPct: 100, memPct: 100, diskPct: 100 };
    remoteTraffic = { netUp: 30 * 1024 ** 2, netDown: 0 };
    publishRemoteMetrics();
    await cards.nth(1).getByText('30.0 MB/s', { exact: true }).waitFor();
    const saturated = cards.nth(1).locator('.vela-server-card-strip');
    assert.equal(await saturated.locator('i').count(), 38);
    assert.equal(await remoteSegments.count(), 8);
    for (const metric of ['cpu', 'memory', 'disk']) {
      assert.equal(await saturated.locator(`i[data-metric=${metric}]`).count(), 10);
    }

    showNodes = false;
    await page.goto(origin + '/panel/servers');
    await cards.first().getByText('45%').waitFor();
    assert.equal(await cards.count(), 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(outbound, []);
    console.log(`${theme} passed navigation, server metrics, scoped actions, address editing, and responsive layout`);
    await context.close();
  }
} finally {
  await browser.close();
}
