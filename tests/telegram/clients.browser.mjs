import assert from 'node:assert/strict';
import { auditKeyboardFields } from './keyboard-audit.mjs';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const output = process.env.VELA_CLIENT_TEST_OUTPUT ?? 'test-artifacts/clients';
const records = [
  { id: 1, email: 'fixture-alex', enable: true, subId: 'fixture-sub', comment: '合成备注', inboundIds: [1, 2, 3, 4],
    privateKey: 'fixture-only', uuid: '01234567-89ab-4cde-8f01-23456789abcd', password: 'fixture-only',
    totalGB: 10 ** 9, traffic: { up: 113050, down: 178852 } },
  { id: 2, email: 'fixture-bao', enable: false, inboundIds: [], totalGB: 0 },
];
const inbound = { id: 1, tag: 'fixture-in', remark: '合成入站', protocol: 'vless', port: 4101, enable: true, originNodeGuid: 'fixture-local' };
const wireguard = { id: 2, tag: 'fixture-wg', remark: '合成 WireGuard', protocol: 'wireguard', port: 51820, enable: true, originNodeGuid: 'fixture-local' };
const amnezia = { id: 3, tag: 'fixture-awg', remark: '合成 AmneziaWG', protocol: 'amneziawg', port: 51821, enable: true, originNodeGuid: 'fixture-local' };
const tuic = { id: 4, tag: 'fixture-tuic', remark: '合成 TUIC', protocol: 'tuic', port: 8443, enable: true, nodeId: 7, originNodeGuid: 'fixture-remote' };
const at = Date.UTC(2026, 10, 20);
const usage = {
  lifetimeDown: 5000, lifetimeUp: 3500, currentDown: 2000, currentUp: 1000,
  nodes: [{ nodeId: 1, nodeName: '合成节点', up: 1000, down: 2000 }],
  windows: [{ id: 1, at, up: 2500, down: 3000, reason: 'reset' }],
  changes: [{ id: 1, at, field: 'name', oldValue: 'fixture-old', newValue: 'fixture-alex', source: 'fixture' }],
};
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
    let bulkCreateAttempts = 0;
    let adjustAttempts = 0;
    let deviceUpdates = 0;
    let deviceName = 'fixture-tablet';
    let happEnabled = false;
    let happAttempts = 0;
    let deferredShareLinks;
    let groupRows = [{ id: 1, name: '合成分组', clientCount: 1, trafficUsed: 8192, up: 2048, down: 6144, hostGroupIds: [] }];
    let groupAddAttempts = 0;
    let certificateAttempts = 0;
    let bbrEnabled = false;
    let bbrPersisted = false;
    let bbrSaveFails = false;
    let dnsSaveAttempts = 0;
    let savedDnsHosts = {};
    let onlineClients = summary.online;
    const remoteNode = { id: 7, guid: 'fixture-remote', name: '合成节点', enable: true, status: 'online', latencyMs: 18,
      scheme: 'https', address: 'fixture.example.invalid', port: 443, tlsVerifyMode: 'verify' };
    const certificateResponse = Promise.withResolvers();
    let apiTokens = [{ id: 21, name: '合成面板令牌', scope: 'monitor', enabled: true, createdAt: at }];
    const inboundResponse = Promise.withResolvers();
    const clientResponse = Promise.withResolvers();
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
        await clientResponse.promise;
        const search = url.searchParams.get('search') ?? '';
        const filter = url.searchParams.get('filter');
        queries.push(Object.fromEntries(url.searchParams));
        const items = records.filter(({ email, enable }) =>
          email.includes(search) && (!filter || (filter === 'deactive' && !enable)));
        obj = { items, total: records.length, filtered: items.length, page: 1, pageSize: 25, summary, groups: ['合成分组'] };
      } else if (key === 'inbounds/list/slim') {
        await inboundResponse.promise;
        obj = [{ ...inbound, down: 2048, up: 1024, total: 0, expiryTime: 0, listen: '' }];
      } else if (key === 'inbounds/options') {
        obj = [inbound, wireguard, amnezia, tuic];
      } else if (key === 'server/fail2banStatus') {
        obj = { installed: false, enabled: true, usable: false, windows: false };
      } else if (key === 'clients/groups') {
        obj = groupRows;
      } else if (key === 'clients/list') {
        obj = records.map((record) => ({ ...record, group: record.id === 1 ? '合成分组' : '' }));
      } else if (key === 'clients/groups/bulkAdd') {
        assert.deepEqual(request.postDataJSON(), { emails: ['fixture-bao'], group: '合成分组' });
        success = ++groupAddAttempts > 1;
        obj = { affected: 1 };
      } else if (key === 'clients/groups/bulkRemove') {
        assert.deepEqual(request.postDataJSON(), { emails: ['fixture-alex'] });
        obj = { affected: 1 };
      } else if (key.startsWith('clients/groups/') && key.endsWith('/hosts')) {
        assert.deepEqual(request.postDataJSON(), { hostGroupIds: ['fixture-host'] });
        obj = {};
      } else if (key === 'clients/groups/resetTraffic') {
        assert.deepEqual(request.postDataJSON(), { name: '合成分组' });
        obj = {};
      } else if (key === 'clients/groups/delete') {
        assert.deepEqual(request.postDataJSON(), { name: '合成分组' });
        groupRows = [];
        obj = { affected: 1 };
      } else if (key === 'nodes/list') {
        obj = [remoteNode];
      } else if (key === 'server/nodeCertificates') {
        if (request.method() === 'POST') {
          const payload = request.postDataJSON();
          if (payload.action === 'verify') {
            assert.deepEqual(payload, { domain: 'edge.example.invalid', action: 'verify' });
            obj = [{ id: 1, name: '合成入站', state: 'loaded' }];
          } else if (payload.action === 'renew') {
            assert.deepEqual(payload, { domain: 'edge.example.invalid', action: 'renew' });
            obj = { state: 'not_due' };
          } else if (payload.method === 'http-01') {
            assert.deepEqual(payload, { domain: 'edge.example.invalid', method: 'http-01' });
            obj = {};
          } else {
            assert.deepEqual(payload, { domain: 'edge.example.invalid', method: 'dns-01', zoneId: 'synthetic-zone', token: 'synthetic-token' });
            success = ++certificateAttempts > 1;
            if (certificateAttempts === 1) await certificateResponse.promise;
            obj = {};
          }
        } else {
          obj = [{ domain: 'edge.example.invalid', state: 'ready', path: '/fixture/tls.pem',
            expiresAt: '2027-02-10T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z',
            method: 'http-01', issuer: 'Synthetic Evidence CA' }];
        }
      } else if (key === 'server/velaBbr') {
        if (request.method() === 'POST') {
          if (bbrSaveFails) {
            return route.fulfill({ json: {
              success: false, msg: ' (Vela 没有保存系统 BBR 配置的权限)',
              obj: { available: true, enabled: true, persisted: false, algorithm: 'bbr' },
            } });
          }
          bbrEnabled = true;
          bbrPersisted = true;
        }
        obj = { available: true, enabled: bbrEnabled, persisted: bbrPersisted, algorithm: bbrEnabled ? 'bbr' : 'cubic' };
      } else if (key === 'hosts/list') {
        obj = [{ groupId: 'fixture-host', remark: '合成主机规则', inboundIds: [1], hosts: ['fixture.example.invalid'] }];
      } else if (key === 'hosts/raw') {
        obj = [{ id: 11, remark: '合成覆盖规则', inboundId: 2, address: 'fixture.example.invalid' }];
      } else if (key === 'vela-notifications/inbox') {
        obj = { unread: 0, items: [], hasMore: false };
      } else if (key === 'vela-notifications/preferences') {
        obj = { configured: true, preferences: { inbox: [], telegram: [], cpu: 80, memory: 80, reportAt: '08:30' } };
      } else if (key === 'setting/all') {
        obj = {
          tgBotEnable: true, smtpEnable: true, discordBotEnable: true, wechatEnable: true,
          wechatReportEnable: true, subJsonEnable: true, subClashEnable: true,
        };
      } else if (key === 'setting/apiTokens') {
        obj = apiTokens;
      } else if (key === 'setting/apiTokens/delete/21') {
        assert.deepEqual(request.postDataJSON(), { expectedScope: 'monitor' });
        apiTokens = [];
      } else if (key === 'xray/routeTest') {
        assert.deepEqual(request.postDataJSON(), {
          domain: 'fixture.example.invalid', ip: '', port: '443',
          network: 'udp', inboundTag: '', protocol: '',
        });
        obj = { matched: true, outboundTag: 'fixture-outbound', groupTags: ['fixture-balancer'] };
      } else if (key === 'xray/update') {
        const hosts = JSON.parse(request.postDataJSON().xraySetting).dns.hosts;
        assert.deepEqual(hosts, { 'fixture.example.invalid': '192.0.2.1' });
        success = ++dnsSaveAttempts === 2;
        if (success) savedDnsHosts = hosts;
      } else if (key === 'xray/' || key === 'xray') {
        obj = JSON.stringify({
          xraySetting: { log: {}, inbounds: [], outbounds: [], routing: { rules: [] }, dns: { servers: [], hosts: savedDnsHosts } },
          inboundTags: [],
        });
      } else if (key === 'openapi.json') {
        return route.fulfill({ json: {
          openapi: '3.0.3', info: { title: 'Synthetic keyboard API', version: '1' },
          paths: {
            '/preview': { get: { summary: 'Synthetic read-only query', parameters: [
              { name: 'keyword', in: 'query', schema: { type: 'string' } },
            ], responses: { 200: { description: 'OK' } } } },
          },
        } });
      } else if (key === 'setting/defaultSettings') {
        obj = { pageSize: 25, subEnable: true, subURI: 'https://subscription.example.invalid/',
          subJsonEnable: true, subJsonURI: 'https://subscription.example.invalid/json/', happLinkEnable: happEnabled };
      } else if (key.startsWith('clients/get/')) {
        const client = records.find(({ email }) => email === decodeURIComponent(key.split('/').at(-1)));
        obj = { client, inboundIds: client?.inboundIds ?? [] };
      } else if (key === 'clients/subLinks/fixture-sub') {
        if (deferredShareLinks) await deferredShareLinks;
        obj = ['vless://01234567-89ab-4cde-8f01-23456789abcd@fixture.example.invalid:443#fixture-link'];
      } else if (key === 'clients/happLink/1') {
        happAttempts += 1;
        success = happAttempts !== 1;
        obj = { encryptedLink: 'happ://crypt5/' + (happAttempts > 2 ? 'x'.repeat(3000) : 'synthetic-only') };
      } else if (key === 'clients/onlines') {
        obj = onlineClients;
      } else if (key === 'clients/onlinesByGuid' || key === 'clients/activeInbounds') {
        obj = {};
      } else if (key === 'clients/usageHistory/fixture-alex') {
        obj = usage;
      } else if (key === 'clients/renewalPreview') {
        const { resetWeekday } = request.postDataJSON();
        assert.equal(resetWeekday, 1);
        obj = {
          canRenew: true, delayedStart: false, renewals: 1, suggestedExpiryTime: at,
          suggestedExpiry: '2026-11-20T08:00:00+08:00', timeZone: 'Asia/Hong_Kong',
          nextExpiry: '2026-12-22T20:30:00+08:00', renewAt: '2026-12-15T00:00:00+08:00',
          validThrough: '2026-12-15T20:30:00+08:00',
        };
      } else if (key === 'clients/ips/fixture-alex') {
        obj = [{ ip: '2001:db8::1', time: '2026-11-20 08:00', node: '合成节点' }];
      } else if (key === 'clients/hwids/fixture-alex') {
        obj = [{ id: 1, blocked: false, firstSeen: at, lastSeen: at, deviceModel: '合成设备',
          deviceOs: 'iOS', osVersion: '18', userAgent: 'Synthetic client', fingerprint: 'fixture-fingerprint' }];
      } else if (key === 'clients/import') {
        obj = { created: 1, skipped: [] };
      } else if (key === 'clients/export') {
        obj = records;
      } else if (key === 'clients/add') {
        assert.equal(request.postDataJSON().client.email, 'fixture-created');
        assert.deepEqual(request.postDataJSON().inboundIds, [1]);
        assert.equal(request.postDataJSON().client.totalGB, 400 * 1024 ** 3);
        success = ++createAttempts > 1;
        obj = { id: 3 };
      } else if (key === 'clients/bulkAdjust') {
        assert.equal(request.postDataJSON().addDays, 5);
        assert.deepEqual(request.postDataJSON().emails, ['fixture-alex']);
        success = ++adjustAttempts > 1;
        obj = { adjusted: 1, skipped: [] };
      } else if (key === 'clients/bulkCreate') {
        const payload = request.postDataJSON();
        assert.equal(payload.length, 2);
        assert.ok(payload.every((entry) => entry.inboundIds.length === 1 && entry.inboundIds[0] === 1));
        assert.ok(payload.every((entry) => entry.client.totalGB === 400 * 1024 ** 3));
        success = ++bulkCreateAttempts > 1;
        obj = { created: success ? 2 : 0, skipped: [] };
      } else if (key === 'clients/wireguardDevices') {
        obj = { limit: 3, inbounds: [{ inboundId: 2, devices: [
          { id: 'fixture-device', name: deviceName, enable: true, privateKey: 'fixture-only',
            publicKey: 'fixture-only', preSharedKey: '', allowedIPs: ['192.0.2.2/32'], createdAt: at },
        ] }] };
      } else if (key === 'clients/wireguardDevices/fixture-device' && request.method() === 'PATCH') {
        const { name } = request.postDataJSON();
        assert.equal(name, 'fixture-renamed');
        success = ++deviceUpdates > 1;
        if (success) deviceName = name;
      }
      return route.fulfill({ json: { success, msg: success ? '' : '合成保存失败', obj } });
    });
    let liveTrafficSocket;
    await context.routeWebSocket('**/*', (socket) => { liveTrafficSocket = socket; });
    await context.addCookies([{ name: 'lang', value: 'zh-CN', url: origin }]);
    await context.addInitScript((mode) => {
      localStorage.setItem('theme-mode', mode);
      const viewport = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.setPreviewViewport = (height, offsetTop = 0) => {
        Object.assign(viewport, { height, offsetTop });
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
    const picker = surface.locator('.vela-form-picker:visible');
    const back = () => surface.getByRole('button', { name: '返回', exact: true }).click();
    const enterQuota = async (field) => {
      await field.tap();
      await field.press('End');
      await field.pressSequentially('400');
      assert.equal(await field.inputValue(), '400');
      await field.blur();
    };
    const touch = await context.newCDPSession(page);
    const swipe = async (target, direction = 1, viewportY) => {
      const box = await target.boundingBox();
      assert.ok(box);
      const y = Math.round(viewportY ?? box.y + 215);
      const start = direction > 0 ? 16 : 385;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
      for (const offset of [44, 94, 189]) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start + direction * offset, y }] });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const capture = (name) => page.screenshot({
      path: output + '/' + theme + '-' + name + '.png',
      animations: 'disabled',
      style: '.ant-message { visibility: hidden !important; }',
    });
    const assertMobilePage = async (target) => {
      await target.waitFor();
      assert.equal(await target.locator('table, .ant-collapse, .ant-tabs, .ant-popover, .ant-segmented').count(), 0);
      assert.ok(await target.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
      for (const entry of await target.locator('.vela-client-mobile-entry').all()) {
        const height = (await entry.boundingBox()).height;
        assert.ok(height >= (await entry.locator('small').count() ? 68 : 52));
      }
    };
    const assertFooterAlignment = async () => {
      const footerAlignment = await surface.locator('.vela-mobile-panel-footer').evaluate((footer) => {
        const bounds = footer.getBoundingClientRect();
        const [backButton, submitButton] = Array.from(footer.querySelectorAll('button'), (button) => ({
          bounds: button.getBoundingClientRect(),
          font: getComputedStyle(button).font,
          color: getComputedStyle(button).color,
        }));
        return { aligned: backButton.bounds.left - bounds.left <= 16 && bounds.right - submitButton.bounds.right <= 16,
          sameType: backButton.font === submitButton.font && backButton.color === submitButton.color };
      });
      assert.deepEqual(footerAlignment, { aligned: true, sameType: true });
    };
    const openOperations = async () => {
      await actions.click();
      await route('operations');
      await surface.waitFor();
      const panelHeading = await surface.locator('h1').boundingBox();
      assert.ok(panelHeading && panelHeading.y > 60 && panelHeading.y < 160);
    };

    await page.goto(origin + '/panel/', { waitUntil: 'domcontentloaded' });
    const home = page.locator('.index-page .content-area');
    await home.waitFor();
    async function checkDirectoryArrival(from, path, directory, summarySelector, rowSelector, release) {
      await swipe(from, -1);
      await page.waitForURL(origin + '/panel/' + path);
      await directory.locator('.vela-panel-loading').waitFor();
      const selectors = ['.vela-slide-add', summarySelector, rowSelector];
      for (const selector of selectors) assert.equal(await directory.locator(selector).count(), 0);
      await directory.evaluate((body, selectors) => {
        const record = () => window.directoryFrames.push(selectors.map((selector) => Boolean(body.querySelector(selector))));
        window.directoryFrames = [];
        new MutationObserver(record).observe(body, { childList: true, subtree: true });
        record();
      }, selectors);
      release();
      for (const selector of selectors) await directory.locator(selector).first().waitFor();
      const frames = await page.evaluate(() => window.directoryFrames);
      assert.ok(frames.some((frame) => frame.every(Boolean)));
      assert.ok(frames.every(([slide, stats, row]) => slide === stats && stats === row));
      await capture(path + '-directory-arrival');
    }
    const inboundDirectory = page.locator('.inbounds-page .content-area');
    await checkDirectoryArrival(home, 'inbounds', inboundDirectory, '.vela-inbound-summary', '.vela-inbound-phone-row', inboundResponse.resolve);
    await checkDirectoryArrival(inboundDirectory, 'clients', page.locator('.clients-page .content-area'),
      '.vela-client-summary', '.vela-client-record', clientResponse.resolve);
    await rows.last().waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await rows.count(), 2);
    const trafficCards = layout.locator('.vela-client-usage-card');
    await trafficCards.last().getByText('无限制', { exact: true }).waitFor();
    assert.equal(await trafficCards.last().getByRole('progressbar').count(), 0);
    assert.equal(await trafficCards.first().getByRole('progressbar').count(), 1);
    const traffic = trafficCards.last().locator('.vela-traffic-breakdown');
    const download = await traffic.getByText('下载', { exact: true }).boundingBox();
    const upload = await traffic.getByText('上传', { exact: true }).boundingBox();
    assert.ok(download.x < upload.x && Math.abs(download.y - upload.y) <= 1);
    const enabledRow = rows.filter({ hasText: 'fixture-alex' });
    const identity = enabledRow.locator('.vela-client-identity');
    assert.deepEqual(await identity.locator('.vela-client-inbound').allTextContents(),
      ['合成入站', '合成 WireGuard', '合成 AmneziaWG', '合成 TUIC']);
    assert.deepEqual(await identity.locator('.vela-client-account').allTextContents(), Array(4).fill('fixture-alex'));
    assert.deepEqual(await identity.locator('.vela-inline-divider').allTextContents(), Array(4).fill('·'));
    assert.equal(await enabledRow.locator('.vela-client-inbound-count').count(), 0);
    assert.ok(await identity.evaluateAll((nodes) => nodes.every((node) => {
      const primary = node.querySelector('.vela-client-inbound').getBoundingClientRect();
      const divider = node.querySelector('.vela-inline-divider').getBoundingClientRect();
      const account = node.querySelector('.vela-client-account').getBoundingClientRect();
      return primary.right < account.left && Math.abs(primary.top - account.top) < 4 &&
        Math.abs(divider.left - primary.right - 2) <= 1 && Math.abs(account.left - divider.right - 2) <= 1;
    })));
    await rows.filter({ hasText: 'fixture-bao' }).getByText('未关联入站', { exact: true }).waitFor();
    assert.ok(liveTrafficSocket);
    const liveTraffic = { email: records[0].email, down: 13077, up: 7219 };
    const liveByGuid = { 'fixture-local': [records[0].email], 'fixture-remote': [records[0].email] };
    const activeInbounds = { 'fixture-local': [inbound.tag], 'fixture-remote': [tuic.tag] };
    liveTrafficSocket.send(JSON.stringify({
      type: 'traffic', payload: { onlineClients: [records[0].email],
        onlineByGuid: liveByGuid, activeInbounds, clientTrafficIntervalMs: 1000, clientTraffics: [liveTraffic] },
    }));
    const localState = enabledRow.locator('.vela-client-state').first();
    const remoteState = enabledRow.locator('.vela-client-state').last();
    await localState.filter({ hasText: /^在线$/ }).waitFor();
    await remoteState.filter({ hasText: /^在线$/ }).waitFor();
    liveTrafficSocket.send(JSON.stringify({ type: 'nodes', payload: [{ ...remoteNode, status: 'offline' }] }));
    await remoteState.filter({ hasText: /^离线$/ }).waitFor();
    assert.equal(await localState.textContent(), '在线');
    await capture('client-remote-offline');
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineByGuid: { 'fixture-local': [records[0].email] } } }));
    liveTrafficSocket.send(JSON.stringify({ type: 'nodes', payload: [remoteNode] }));
    assert.equal(await remoteState.textContent(), '离线');
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineByGuid: liveByGuid, activeInbounds } }));
    await remoteState.filter({ hasText: /^在线$/ }).waitFor();
    const liveCard = trafficCards.first().locator('.vela-traffic-breakdown');
    const rates = liveCard.locator('.vela-traffic-live');
    await rates.first().filter({ hasText: '12.77 KB/s' }).waitFor();
    const headerLayout = (record) => record.locator('.vela-client-inbound-line').evaluateAll((lines) => lines.map((row) => {
      const center = ({ top, height }) => top + height / 2;
      const bounds = row.getBoundingClientRect();
      const title = row.querySelector('.vela-client-name').getBoundingClientRect();
      const status = row.querySelector('.vela-client-state');
      const state = status.getBoundingClientRect();
      const arrow = status.querySelector('svg').getBoundingClientRect();
      return {
        height: bounds.height,
        titleCentered: Math.abs(center(title) - center(bounds)) <= 1,
        stateCentered: Math.abs(center(state) - center(bounds)) <= 1,
        arrowCentered: Math.abs(center(arrow) - center(bounds)) <= 1,
        rightInset: row.closest('.vela-client-record').getBoundingClientRect().right - arrow.right,
      };
    }));
    const centeredHeader = { titleCentered: true, stateCentered: true, arrowCentered: true, rightInset: 14 };
    assert.deepEqual(await enabledRow.locator('.vela-client-state').allTextContents(), ['在线', '离线', '离线', '在线']);
    assert.deepEqual(await headerLayout(enabledRow), [59, 52, 52, 52].map((height) => ({ height, ...centeredHeader })));
    assert.match(await rates.first().locator('bdi').textContent(), /^↓\s*12\.77 KB\/s$/);
    assert.match(await rates.last().locator('bdi').textContent(), /^↑\s*7\.05 KB\/s$/);
    assert.equal(await rates.getByText('实时', { exact: true }).count(), 2);
    assert.ok(await liveCard.evaluate((node) => {
      const [down, up] = node.children;
      const inside = (column) => [...column.querySelectorAll('dd, bdi')].every((part) =>
        part.getBoundingClientRect().right <= column.getBoundingClientRect().right + 1);
      const line = (column, selector) => column.querySelector(selector).getBoundingClientRect().top;
      return inside(down) && inside(up) &&
        Math.abs(down.getBoundingClientRect().width - up.getBoundingClientRect().width) <= 1 &&
        Math.abs(line(down, 'dd') - line(up, 'dd')) <= 1 &&
        Math.abs(line(down, '.vela-traffic-live') - line(up, '.vela-traffic-live')) <= 1 &&
        [down, up].every((column) => {
          const arrows = [...column.querySelectorAll('.traffic-amount > span')]
            .map((arrow) => arrow.getBoundingClientRect().left);
          const cumulative = column.querySelector('dd').getBoundingClientRect();
          const rate = column.querySelector('.vela-traffic-live').getBoundingClientRect();
          return arrows.length === 2 && Math.abs(arrows[0] - arrows[1]) <= 1 && rate.top - cumulative.bottom >= 11;
        });
    }));
    await capture('client-live-traffic');
    const onlineTrafficHeight = (await liveCard.boundingBox()).height;
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { clientTraffics: [] } }));
    await rates.first().filter({ hasText: '0 B/s' }).waitFor();
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { clientTraffics: [], onlineClients: [], onlineByGuid: {} } }));
    await rates.first().waitFor({ state: 'hidden' });
    assert.ok(onlineTrafficHeight - (await liveCard.boundingBox()).height >= 55);
    await capture('client-offline-traffic');
    const disabledRow = rows.filter({ hasText: 'fixture-bao' });
    assert.deepEqual(await enabledRow.locator('.vela-client-state').allTextContents(), Array(4).fill('离线'));
    assert.equal(await disabledRow.locator('.vela-client-state').textContent(), '关闭');
    assert.deepEqual(await headerLayout(enabledRow), [59, 52, 52, 52].map((height) => ({ height, ...centeredHeader })));
    assert.deepEqual(await headerLayout(disabledRow), [{ height: 52, ...centeredHeader }]);
    onlineClients = [records[0].email];
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineClients, onlineByGuid: liveByGuid, activeInbounds } }));
    await enabledRow.locator('.vela-client-state').filter({ hasText: /^在线$/ }).last().waitFor({ timeout: 12000 });
    onlineClients = [];
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineClients, onlineByGuid: {} } }));
    await enabledRow.locator('.vela-client-state').filter({ hasText: /^离线$/ }).last().waitFor({ timeout: 12000 });
    const enabledDot = enabledRow.locator('.vela-client-name-dot').first();
    const disabledDot = disabledRow.locator('.vela-client-name-dot');
    const dotColor = (dot) => dot.evaluate((node) => getComputedStyle(node).backgroundColor);
    const stats = page.locator('.vela-client-summary');
    assert.equal(await dotColor(enabledDot), await dotColor(disabledDot));
    assert.equal(await dotColor(disabledDot), await dotColor(stats.locator('.dot-gray')));
    const animation = (dot) => dot.evaluate((node) => {
      const { animationName, animationDuration } = getComputedStyle(node, '::after');
      return [animationName, animationDuration];
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.deepEqual(await animation(enabledDot), ['none', '0s']);
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineByGuid: liveByGuid, activeInbounds } }));
    await localState.filter({ hasText: /^在线$/ }).waitFor();
    assert.equal(await dotColor(enabledDot), await dotColor(stats.locator('.dot-online')));
    assert.deepEqual(await animation(enabledDot), ['vela-status-pulse', '1.6s']);
    assert.deepEqual(await animation(disabledDot), ['none', '0s']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.deepEqual(await animation(enabledDot), ['none', '0s']);
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineByGuid: {} } }));
    assert.equal(await layout.locator('.vela-client-pagination').count(), 0);
    const statRows = await page.locator('.vela-client-summary > .vela-client-metric')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    assert.equal(statRows.length, 6);
    assert.deepEqual(statRows.slice(0, 3), Array(3).fill(statRows[0]));
    assert.deepEqual(statRows.slice(3), Array(3).fill(statRows[3]));
    assert.ok(statRows[3] > statRows[0]);
    const summaryGap = await stats.evaluate((summary) =>
      summary.nextElementSibling.getBoundingClientRect().top - summary.getBoundingClientRect().bottom);
    assert.equal(summaryGap, 12);
    const sizes = await layout.locator('.vela-client-tools').evaluate((node) => {
      const [left, right] = Array.from(node.children, (child) => child.getBoundingClientRect());
      return { width: left.width, rightWidth: right.width, gap: right.left - left.right,
        height: left.height, rightHeight: right.height,
        nextGap: node.nextElementSibling.getBoundingClientRect().top - left.bottom };
    });
    assert.deepEqual(sizes, { width: 177, rightWidth: 177, gap: 12, height: 52, rightHeight: 52, nextGap: 12 });
    await capture('clients');
    assert.deepEqual(await enabledRow.locator('..').locator('dt').allTextContents(), ['下载', '上传']);
    const searchToggle = layout.locator('.vela-client-search-toggle');
    await searchToggle.click();
    const input = layout.locator('.vela-client-search input');
    await input.fill('bao');
    await rows.getByText('fixture-alex').first().waitFor({ state: 'hidden' });
    await rows.getByText('fixture-bao').waitFor();
    assert.equal(await rows.count(), 1);
    assert.ok(queries.some(({ search }) => search === 'bao'));
    await searchToggle.click();
    await rows.getByText('fixture-alex').first().waitFor();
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
    const dateRange = surface.locator('.vela-client-mobile-date-range input[type="date"]');
    await dateRange.first().fill('2026-11-24');
    await dateRange.last().fill('2026-11-20');
    assert.deepEqual(await dateRange.evaluateAll((inputs) => inputs.map((input) => input.value)), ['2026-11-20', '2026-11-24']);
    await dateRange.last().scrollIntoViewIfNeeded();
    await capture('filter-dates');
    await surface.getByRole('button', { name: '清除全部', exact: true }).click();
    await back();
    await route('operations');
    await surface.getByRole('button', { name: '排序', exact: true }).click();
    await route('sort');
    await surface.locator('.vela-client-action').nth(1).click();
    await route('operations');
    await surface.getByRole('button', { name: '批量添加', exact: true }).click();
    await route('bulk-add');
    const bulkAdd = surface.locator('[data-client-bulk-add="directory"]');
    await assertMobilePage(bulkAdd);
    await assertFooterAlignment();
    await capture('bulk-add');
    await bulkAdd.getByRole('button', { name: '关联入站', exact: true }).click();
    const bulkInbound = surface.locator('[data-client-bulk-add="inbounds"]');
    await bulkInbound.getByRole('button', { name: '合成入站', exact: true }).tap();
    await bulkAdd.getByText('合成入站', { exact: true }).waitFor();
    await bulkAdd.getByRole('button', { name: '基本', exact: true }).click();
    const bulkBasics = surface.locator('[data-client-bulk-add="identity"]');
    await bulkBasics.getByRole('spinbutton').first().fill('2');
    await bulkBasics.getByRole('spinbutton').first().blur();
    await back();
    await bulkAdd.getByRole('button', { name: '限额与设置', exact: true }).click();
    const bulkLimits = surface.locator('[data-client-bulk-add="limits"]');
    const limitIpNotice = '服务器未安装 Fail2ban，暂无法设置 IP 限制。';
    await bulkLimits.getByText(limitIpNotice, { exact: true }).waitFor();
    assert.equal(await bulkLimits.getByRole('spinbutton', { name: 'IP 限制' }).isDisabled(), true);
    await enterQuota(bulkLimits.getByRole('spinbutton', { name: '流量上限 (GB)', exact: true }));
    await bulkLimits.locator('input[type="datetime-local"]').scrollIntoViewIfNeeded();
    await capture('bulk-add-limits');
    await back();
    for (let attempt = 1; attempt <= 2; attempt++) {
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/clients/bulkCreate')),
        surface.getByRole('button', { name: '创建', exact: true }).click(),
      ]);
      if (attempt === 1) await bulkAdd.waitFor();
    }
    assert.equal(bulkCreateAttempts, 2);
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
      await surface.getByRole('heading', { level: 1 }).waitFor();
      if (task === 'bulk-attach' || task === 'bulk-detach') {
        const choices = surface.locator('[data-client-inbound-choices]');
        await assertMobilePage(choices);
        assert.equal(await choices.getByRole('combobox').count(), 0);
        const search = choices.getByRole('searchbox');
        await search.fill('Amnezia');
        await search.blur();
        await choices.getByRole('button', { name: '合成 AmneziaWG' }).click();
        assert.equal(await choices.getByRole('button', { name: '合成 AmneziaWG' }).getAttribute('aria-pressed'), 'true');
        assert.equal(await choices.getByRole('button', { name: '合成 TUIC' }).count(), 0);
        assert.equal(await surface.getByRole('button', { name, exact: true }).isEnabled(), true);
        await capture(task);
      }
      if (task === 'bulk-group') {
        const group = surface.locator('[data-client-bulk-group]');
        await assertMobilePage(group);
        await group.getByRole('button', { name: '合成分组' }).click();
        assert.equal(await group.getByRole('textbox').inputValue(), '合成分组');
        await group.getByRole('textbox').fill('新分组');
        await group.getByRole('textbox').blur();
        await capture(task);
      }
      if (task === 'bulk-links') {
        const links = surface.locator('[data-client-bulk-links]');
        await assertMobilePage(links);
        await links.getByRole('heading', { name: 'fixture-alex', exact: true }).waitFor();
        const copyAll = surface.getByRole('button', { name: '全部复制', exact: true });
        const copyAllSize = await copyAll.boundingBox();
        assert.ok(copyAllSize.height >= 44 && copyAllSize.width >= 75);
        await links.getByRole('button', { name: 'JSON', exact: true }).waitFor();
        const linksFile = page.waitForEvent('download');
        await surface.getByRole('button', { name: '下载', exact: true }).click();
        assert.match((await linksFile).suggestedFilename(), /^sub-links-.*\.txt$/);
        await capture(task);
      }
      if (task === 'bulk-adjust') {
        const directory = surface.locator('[data-client-adjust="directory"]');
        await assertMobilePage(directory);
        await directory.getByRole('button', { name: '限额与设置', exact: true }).click();
        const settings = surface.locator('[data-client-adjust="adjust"]');
        await assertMobilePage(settings);
        const days = settings.getByRole('spinbutton').first();
        await days.fill('5');
        await days.blur();
        await capture('bulk-adjust-settings');
        await back();
        await directory.getByRole('button', { name: '追加外部链接', exact: true }).click();
        const external = surface.locator('[data-client-adjust="links"]');
        await assertMobilePage(external);
        await external.getByRole('button', { name: '添加外部订阅', exact: true }).click();
        await external.locator('input[placeholder="https://provider.example/sub/…"]').fill('https://fixture.example.invalid/sub/preview');
        await external.locator('input[placeholder="https://provider.example/sub/…"]').blur();
        await external.locator('input[type="datetime-local"]').waitFor();
        await assertMobilePage(external);
        await capture('bulk-adjust-links');
        await back();
        await directory.getByRole('button', { name: '限额与设置', exact: true }).click();
        assert.equal(await days.inputValue(), '5');
        await Promise.all([
          page.waitForResponse((response) => response.url().endsWith('/clients/bulkAdjust')),
          surface.getByRole('button', { name: '确定', exact: true }).click(),
        ]);
        await surface.getByRole('button', { name: '返回', exact: true }).waitFor();
        assert.equal(await days.inputValue(), '5');
        await back();
      }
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

    await rows.getByText('fixture-alex').first().click();
    await route('record');
    await capture('record');
    await surface.getByRole('button', { name: '编辑', exact: true }).click();
    await route('edit');
    const categories = surface.locator('[data-client-section]');
    await categories.first().waitFor();
    await assertFooterAlignment();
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
    const editScroll = surface.locator('.vela-mobile-panel-scroll');
    const editBounds = await editScroll.boundingBox();
    const editDragY = Math.round(editBounds.y + 8);
    const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/clients/list/paged'));
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: editDragY }] });
    for (const dy of [28, 56, 90, 125, 140]) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: editDragY + dy }] });
    }
    await surface.getByText('松开刷新', { exact: true }).waitFor();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await refreshed;
    await surface.locator('.vela-pull-indicator').waitFor({ state: 'detached' });
    assert.equal(await email.inputValue(), 'fixture-draft');
    assert.equal(new URL(page.url()).searchParams.get('section'), 'basic');
    const expires = surface.locator('input[type="datetime-local"]');
    const expirySize = await expires.evaluate((input) => input.getBoundingClientRect().width);
    await expires.fill('2026-12-15T20:30');
    await expires.blur();
    assert.equal(await expires.evaluate((input) => input.getBoundingClientRect().width), expirySize);
    await capture('edit-basics');
    await expires.scrollIntoViewIfNeeded();
    await capture('edit-expiry');
    const reverseTag = surface.getByPlaceholder(/Reverse tag/);
    await reverseTag.scrollIntoViewIfNeeded();
    await reverseTag.evaluate((field) => {
      const body = field.closest('.vela-mobile-panel-scroll');
      body.scrollTop += field.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 12;
    });
    const heading = surface.locator('.vela-mobile-panel-heading');
    const formScroll = surface.locator('.vela-mobile-panel-scroll');
    const startY = (await heading.boundingBox()).y;
    const startScroll = await formScroll.evaluate((body) => body.scrollTop);
    await reverseTag.evaluate((field) => field.focus({ preventScroll: true }));
    for (const [height, offset] of [[445, 12], [430, 27], [414, 43]]) {
      const visibleOnFrame = await page.evaluate(async ([height, offset]) => {
        window.setPreviewViewport(height, offset);
        await new Promise(requestAnimationFrame);
        const field = document.activeElement;
        const body = field?.closest('.vela-mobile-panel-scroll')?.getBoundingClientRect();
        if (!body || !document.documentElement.hasAttribute('data-vela-keyboard')) return false;
        const box = field.getBoundingClientRect();
        return box.top >= body.top && box.bottom <= body.bottom;
      }, [height, offset]);
      assert.equal(visibleOnFrame, true, 'reverse tag clears the keyboard on the viewport update frame');
      assert.ok(Math.abs((await heading.boundingBox()).y - startY) <= 1);
    }
    await reverseTag.fill('fixture-reverse-draft');
    await capture('edit-reverse-tag-keyboard');
    await back();
    assert.equal(new URL(page.url()).searchParams.get('section'), 'basic');
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    assert.equal(await reverseTag.inputValue(), 'fixture-reverse-draft');
    assert.ok(Math.abs(await formScroll.evaluate((body) => body.scrollTop) - startScroll) <= 1);
    const override = surface.locator('button[id$="-host-rule-override"]');
    await override.tap();
    const hostChoice = picker.getByRole('button', { name: /合成覆盖规则/ });
    await hostChoice.tap();
    await picker.getByRole('button', { name: '完成', exact: true }).tap();
    assert.match(await override.innerText(), /合成覆盖规则/);

    async function openChoiceAtBottom(trigger) {
      const startingScroll = await trigger.evaluate((button) => {
        const scroll = button.closest('.vela-mobile-panel-scroll');
        const footer = scroll.nextElementSibling;
        scroll.scrollTop += button.getBoundingClientRect().bottom - footer.getBoundingClientRect().top + 6;
        return scroll.scrollTop;
      });
      await trigger.tap();
      const options = picker.locator('.vela-form-picker-options');
      const revealed = await options.evaluate((list) => {
        const scroll = list.closest('.vela-mobile-panel-scroll');
        const bottom = Math.min(scroll.getBoundingClientRect().bottom, scroll.nextElementSibling.getBoundingClientRect().top);
        const choices = [...list.querySelectorAll('button:enabled')];
        const firstChange = choices.find((button) => button.getAttribute('aria-pressed') !== 'true');
        return { top: scroll.scrollTop, clear: firstChange.getBoundingClientRect().bottom <= bottom };
      });
      assert.equal(revealed.clear, true, 'an available choice is immediately visible above the footer');
      assert.ok(revealed.top - startingScroll < 155, 'revealing a choice does not scroll the full option list above the footer');
    }
    const trafficReset = surface.locator('.ant-form-item').filter({ has: page.getByText('流量重置', { exact: true }) }).getByRole('combobox');
    const resetPicker = page.getByRole('dialog', { name: '流量重置', exact: true });
    for (const label of ['每小时', '每日', '每周', '每月', '从不', '每月']) {
      await trafficReset.tap();
      await resetPicker.getByRole('button', { name: label, exact: true }).tap();
      await resetPicker.waitFor({ state: 'hidden' });
      assert.equal((await trafficReset.innerText()).trim(), label);
    }
    await surface.getByText('每月重置日', { exact: true }).waitFor();

    const modeChoice = surface.locator('[id^="client-renewal-mode-"]');
    await openChoiceAtBottom(modeChoice);
    const currentMode = picker.getByRole('button', { name: '不续期', exact: true });
    await currentMode.waitFor();
    assert.equal(await picker.getByRole('searchbox').count(), 0);
    assert.equal(await currentMode.evaluate((button) => getComputedStyle(button).color),
      theme === 'dark' ? 'rgb(245, 242, 237)' : 'rgb(51, 45, 44)');
    assert.equal(await currentMode.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.vela-client-page-host > .vela-form-picker').count(), 0);
    await capture('edit-renewal-choices');
    await picker.getByRole('button', { name: '日历周', exact: true }).tap();
    const renewalPreview = surface.locator('[data-client-renewal]');
    await assertMobilePage(renewalPreview);
    await renewalPreview.getByText('本期有效至', { exact: true }).waitFor();
    await renewalPreview.scrollIntoViewIfNeeded();
    await capture('edit-renewal');
    await back();
    for (const item of await categories.all()) {
      await item.click();
      await page.waitForURL((url) => url.searchParams.has('section'));
      await surface.locator('form').waitFor();
      await auditKeyboardFields(surface, 'client/' + new URL(page.url()).searchParams.get('section'));
      await back();
      await page.waitForURL((url) => !url.searchParams.has('section'));
    }
    await surface.getByRole('button', { name: '用量与变更记录', exact: true }).click();
    const history = surface.locator('[data-client-history="summary"]');
    await assertMobilePage(history);
    assert.deepEqual(await history.locator('.vela-traffic-breakdown > div').evaluateAll((columns) =>
      columns.map((column) => column.dataset.trafficDirection)), ['download', 'upload', 'download', 'upload']);
    await capture('history');
    for (const [label, key] of [['各节点用量', 'nodes'], ['过往周期', 'windows'], ['变更', 'changes']]) {
      await history.getByRole('button', { name: new RegExp(label) }).click();
      await assertMobilePage(surface.locator(`[data-client-history="${key}"]`));
      await capture(`history-${key}`);
      if (key === 'nodes') await swipe(surface);
      else await back();
      await history.waitFor();
    }
    await back();
    await categories.first().waitFor();
    await back();
    await route('record');
    await surface.locator('.vela-client-action').first().click();
    await route('info');
    const profile = surface.locator('[data-client-profile="overview"]');
    await assertMobilePage(profile);
    const quotaValues = profile.locator('.vela-client-mobile-group').filter({
      has: page.locator('.vela-traffic-breakdown'),
    }).locator('.vela-client-mobile-value');
    assert.deepEqual(await quotaValues.evaluateAll((rows) => rows.map((row) =>
      [...row.children].map((part) => part.textContent.trim()))), [
      ['已用流量', '285.06 KB'],
      ['流量上限', '953.67 MB'],
      ['剩余', '953.40 MB'],
    ]);
    const detailTraffic = profile.locator('.vela-traffic-breakdown');
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: {
      onlineClients: [records[0].email], clientTrafficIntervalMs: 1000, clientTraffics: [liveTraffic],
    } }));
    await detailTraffic.locator('.vela-traffic-live').first().getByText('12.77 KB/s', { exact: false }).waitFor();
    liveTrafficSocket.send(JSON.stringify({ type: 'client_stats', payload: {
      clients: [{ email: records[0].email, up: 0, down: 1048576 }],
    } }));
    await quotaValues.filter({ hasText: '已用流量' }).getByText('1.00 MB', { exact: true }).waitFor();
    await capture('detail-live');
    liveTrafficSocket.send(JSON.stringify({ type: 'client_stats', payload: {
      clients: [{ email: records[0].email, ...records[0].traffic }],
    } }));
    liveTrafficSocket.send(JSON.stringify({ type: 'traffic', payload: { onlineClients: [], clientTraffics: [] } }));
    await detailTraffic.locator('.vela-traffic-live').first().waitFor({ state: 'hidden' });
    await capture('detail');
    for (const [label, key] of [['基本', 'basic'], ['凭据', 'credentials'], ['到期时间', 'limits'], ['链接', 'links']]) {
      await profile.getByRole('button', { name: label, exact: true }).click();
      const section = surface.locator(`[data-client-profile="${key}"]`);
      await assertMobilePage(section);
      await capture(`detail-${key}`);
      if (key === 'links') {
        await section.getByRole('button', { name: /AmneziaWG 配置/ }).click();
        const amneziaConfig = surface.locator('pre');
        await amneziaConfig.waitFor();
        assert.match(await amneziaConfig.textContent(), /\[Interface\]/);
        await capture('detail-amnezia');
        await surface.getByRole('button', { name: '二维码', exact: true }).click();
        await surface.locator('.vela-mobile-qr svg').first().waitFor();
        await back();
        await surface.locator('pre').waitFor();
        await back();
        await section.waitFor();
        await section.getByRole('button', { name: '二维码', exact: true }).first().click();
        await surface.locator('canvas, svg[role="img"]').first().waitFor();
        await back();
        await section.waitFor();
        await section.getByRole('button', { name: /fixture-tablet/ }).click();
        const device = surface.locator('[data-client-wireguard-device]');
        await assertMobilePage(device);
        await capture('wireguard-device');
        await device.getByRole('button', { name: '二维码', exact: true }).click();
        await surface.locator('.vela-mobile-qr').waitFor();
        await swipe(surface);
        await device.getByRole('button', { name: '编辑', exact: true }).click();
        const deviceNameInput = surface.getByRole('textbox', { name: '设备名称' });
        await deviceNameInput.fill('fixture-renamed');
        await deviceNameInput.blur();
        for (let attempt = 1; attempt <= 2; attempt++) {
          await Promise.all([
            page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/wireguardDevices/fixture-device')),
            surface.getByRole('button', { name: '保存', exact: true }).click(),
          ]);
          if (attempt === 1) assert.equal(await deviceNameInput.inputValue(), 'fixture-renamed');
        }
        await device.waitFor();
        assert.equal(deviceUpdates, 2);
        await back();
        await section.waitFor();
      }
      await back();
    }
    for (const name of ['IP 日志', 'HWID 设备']) {
      await surface.getByRole('button', { name, exact: true }).click();
      await surface.getByRole('heading', { name: new RegExp(name) }).waitFor();
      await assertMobilePage(surface.locator(name.startsWith('IP') ? '[data-client-ip-log]' : '[data-client-hwid-log]'));
      await capture(name.startsWith('IP') ? 'ip-log' : 'devices');
      await back();
      await profile.waitFor();
    }
    await back();
    await route('record');
    let finishShareLinks;
    deferredShareLinks = new Promise((resolve) => { finishShareLinks = resolve; });
    await surface.locator('.vela-client-action').nth(2).click();
    await route('qr');
    const codes = surface.locator('[data-client-qr="list"]');
    await assertMobilePage(codes);
    await codes.getByRole('button', { name: /TUIC 配置/ }).click();
    await surface.getByRole('heading', { name: /TUIC 配置/ }).waitFor();
    const lateLinks = page.waitForResponse((response) => response.url().endsWith('/clients/subLinks/fixture-sub'));
    finishShareLinks();
    deferredShareLinks = undefined;
    await lateLinks;
    await surface.getByRole('heading', { name: /TUIC 配置/ }).waitFor();
    await surface.locator('.vela-mobile-qr .qr-code svg').waitFor();
    await capture('qr-tuic');
    const configDownload = page.waitForEvent('download');
    await surface.getByRole('button', { name: '下载', exact: true }).click();
    assert.match((await configDownload).suggestedFilename(), /\.yaml$/);
    await back();
    await codes.getByRole('button', { name: /AmneziaWG 配置/ }).click();
    await surface.getByRole('heading', { name: /AmneziaWG 配置/ }).waitFor();
    await surface.locator('.vela-mobile-qr .qr-code svg').waitFor();
    await capture('qr-amnezia');
    await back();
    await codes.getByRole('button', { name: /WireGuard 配置/ }).click();
    await surface.locator('.vela-mobile-qr .qr-code svg').waitFor();
    await back();
    await codes.getByRole('button', { name: /fixture-link/ }).click();
    await surface.locator('.vela-mobile-qr .qr-code svg').waitFor();
    await back();
    await codes.getByRole('button', { name: /JSON/ }).click();
    await surface.locator('.vela-mobile-qr .qr-code svg').waitFor();
    await back();
    await codes.waitFor();
    await capture('qr');
    await codes.getByRole('button').first().click();
    await assertMobilePage(surface.locator('[data-client-qr="code"]'));
    const codeGeometry = await surface.locator('.vela-mobile-qr').evaluate((panel) => {
      const code = panel.querySelector('.qr-code svg').getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      return Math.abs(code.width - code.height) <= 1 && code.left >= bounds.left + 12 && code.right <= bounds.right - 12;
    });
    assert.equal(codeGeometry, true);
    await page.locator('.ant-message-notice').first().waitFor({ state: 'hidden' });
    await capture('qr-code');
    await surface.getByRole('button', { name: 'Happ 加密链接' }).click();
    await surface.getByRole('button', { name: '前往设置' }).waitFor();
    await capture('qr-disabled');
    await surface.getByRole('button', { name: '前往设置' }).click();
    await page.waitForURL((url) => url.pathname === '/panel/settings' && url.searchParams.get('subscriptionTab') === 'happ');
    await page.goBack();
    await route('qr');
    await surface.locator('[data-client-subscription-qr="happ"]').waitFor();
    await surface.getByRole('button', { name: '前往设置' }).waitFor();
    await back();
    await codes.waitFor();
    await back();
    await route('record');
    await back();
    await route();

    const slider = page.locator('.vela-slide-add[data-variant="user"]');
    await slider.focus();
    await slider.press('Enter');
    await route('new');
    await categories.first().waitFor();
    await assertFooterAlignment();
    await capture('new-directory');
    await categories.filter({ hasText: '基本' }).click();
    const ipLimit = surface.getByRole('spinbutton', { name: 'IP 限制' });
    const ipHint = surface.locator('.vela-client-ip-limit-note');
    await surface.getByText(limitIpNotice, { exact: true }).waitFor();
    assert.equal(await ipLimit.isDisabled(), true);
    await ipHint.scrollIntoViewIfNeeded();
    assert.equal(await ipLimit.getAttribute('aria-describedby'), await ipHint.getAttribute('id'));
    await surface.locator('label').filter({ hasText: /^IP 限制$/ }).tap({ force: true });
    assert.equal(await page.getByRole('tooltip').filter({ hasText: 'Fail2ban' }).count(), 0);
    await capture('new-ip-limit');
    await email.fill('fixture-created');
    await email.blur();
    await enterQuota(surface.getByRole('spinbutton', { name: '流量上限 (GB)', exact: true }));
    await surface.getByText('默认 (入站规则)', { exact: true }).waitFor();
    const firstUse = surface.getByRole('switch', { name: '首次使用后开始计时', exact: true });
    await firstUse.tap();
    await surface.getByRole('spinbutton', { name: '时长 (天)' }).waitFor();
    await firstUse.tap();
    await surface.getByLabel('过期时间', { exact: true }).waitFor();
    for (const toggle of [firstUse, surface.getByRole('switch', { name: '启用', exact: true })]) {
      assert.ok(await toggle.evaluate((button) => {
        const row = button.closest('.vela-client-basic-toggle').getBoundingClientRect();
        const card = button.closest('.vela-client-basic-card').getBoundingClientRect();
        const control = button.getBoundingClientRect();
        return card.width - row.width < 32 && control.right <= card.right - 12;
      }));
    }
    const linkedInbounds = surface.locator('.vela-client-basic-assignment');
    const choices = linkedInbounds.locator('.vela-client-inbound-choices');
    const basicURL = page.url();
    await linkedInbounds.getByRole('heading', { name: '关联入站', exact: true }).waitFor();
    assert.equal(await surface.getByRole('button', { name: '创建', exact: true }).count(), 1);
    assert.equal(await choices.getByRole('checkbox').count(), 0);
    assert.equal(await choices.getByRole('button', { name: '全选', exact: true }).count(), 0);
    const create = surface.getByRole('button', { name: '创建', exact: true });
    assert.equal(await choices.locator('[aria-pressed=true]').count(), 0);
    assert.equal(await linkedInbounds.getByRole('alert').count(), 0);
    await create.tap();
    await linkedInbounds.getByRole('alert').getByText('选择一个或多个入站', { exact: true }).waitFor();
    assert.equal(createAttempts, 0);
    const inboundSearch = choices.getByRole('searchbox');
    await inboundSearch.fill('');
    await page.evaluate(() => window.setPreviewViewport(450, 26));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await touch.send('Input.imeSetComposition', { text: 'hecheng', selectionStart: 7, selectionEnd: 7 });
    await touch.send('Input.insertText', { text: '合成入站' });
    assert.equal(await inboundSearch.inputValue(), '合成入站');
    const option = choices.getByRole('button', { name: /合成入站.*点此关联/ });
    await option.scrollIntoViewIfNeeded();
    const optionBounds = await option.boundingBox();
    const footerBounds = await surface.locator('footer').boundingBox();
    assert.ok(optionBounds.y + optionBounds.height <= footerBounds.y);
    await capture('inbound-inline-keyboard');
    const unselectedBackground = await option.evaluate((row) => getComputedStyle(row).backgroundColor);
    assert.equal(await option.locator('.vela-client-inbound-indicator svg').count(), 0);
    await option.tap();
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    const attached = choices.getByRole('button', { name: /合成入站.*已关联/ });
    await attached.waitFor();
    assert.equal(await attached.getAttribute('aria-pressed'), 'true');
    assert.equal(await attached.locator('.vela-client-inbound-indicator svg').count(), 1);
    assert.notEqual(await attached.evaluate((row) => getComputedStyle(row).backgroundColor), unselectedBackground);
    assert.equal(page.url(), basicURL);
    await linkedInbounds.getByRole('alert').waitFor({ state: 'hidden' });
    await capture('inbound-associated');
    await attached.tap();
    await option.waitFor();
    assert.equal(await option.getAttribute('aria-pressed'), 'false');
    await option.tap();
    await attached.waitFor();
    assert.equal(await email.inputValue(), 'fixture-created');
    await inboundSearch.fill('合成 WireGuard');
    const secondary = choices.getByRole('button', { name: /合成 WireGuard.*点此关联/ });
    await secondary.tap();
    await inboundSearch.fill('');
    assert.equal(await choices.locator('[aria-pressed=true]').count(), 2);
    await choices.getByRole('button', { name: /合成 WireGuard.*已关联/ }).tap();
    assert.equal(await choices.locator('[aria-pressed=true]').count(), 1);
    await attached.waitFor();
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
    await openOperations();
    await surface.getByRole('button', { name: '批量管理', exact: true }).click();
    await route('batch');
    await layout.getByRole('checkbox', { name: 'fixture-alex' }).check();
    await layout.locator('.vela-client-batch-bar').getByRole('button', { name: '操作', exact: true }).click();
    await route('bulk-actions');
    await surface.getByRole('button', { name: '调整', exact: true }).click();
    await surface.getByRole('button', { name: '限额与设置', exact: true }).click();
    await surface.getByRole('spinbutton').first().fill('5');
    await surface.getByRole('spinbutton').first().blur();
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/clients/bulkAdjust')),
      surface.getByRole('button', { name: '确定', exact: true }).click(),
    ]);
    await route('bulk-actions');
    assert.equal(adjustAttempts, 2);

    happEnabled = true;
    await page.goto(origin + '/panel/clients');
    await rows.getByText('fixture-alex').first().click();
    await route('record');
    await surface.getByRole('button', { name: '二维码', exact: true }).click();
    await route('qr');
    await codes.getByRole('button').first().click();
    await surface.getByRole('button', { name: 'Happ 加密链接' }).click();
    const happ = surface.locator('[data-client-subscription-qr="happ"]');
    await happ.getByRole('alert').waitFor();
    await capture('happ-error');
    await happ.getByRole('button', { name: '重试', exact: true }).click();
    await happ.locator('.qr-code svg').waitFor();
    await assertMobilePage(happ);
    await surface.getByRole('button', { name: 'Happ 加密链接' }).click();
    assert.equal(happAttempts, 2);
    await happ.locator('.qr-code svg').waitFor();
    await capture('happ-enabled');
    await happ.getByRole('button', { name: '重新生成', exact: true }).click();
    await happ.getByRole('button', { name: '复制', exact: true }).waitFor();
    assert.equal(await happ.locator('.qr-code svg').count(), 0);
    await capture('happ-copy-only');
    await back();
    await codes.getByRole('button').first().click();
    await surface.locator('[data-client-subscription-qr="standard"]').waitFor();
    assert.equal(happAttempts, 3);

    {
      await page.goto(origin + '/panel/groups');
      await page.locator('.vela-group-mobile-directory .vela-slide-add').press('Enter');
      const createGroup = page.getByRole('dialog', { name: '添加分组' });
      const groupName = createGroup.getByPlaceholder(/customer-a/);
      await groupName.waitFor();
      assert.equal(await groupName.evaluate((element) => element === document.activeElement), false);
      await groupName.fill('合成草稿');
      await page.evaluate(() => window.setPreviewViewport(460, 20));
      await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
      await createGroup.getByRole('combobox').tap();
      const groupPicker = createGroup.locator('.vela-form-picker:visible');
      await groupPicker.waitFor();
      assert.equal(await groupPicker.getByRole('searchbox').count(), 0);
      await page.evaluate(() => window.setPreviewViewport(844));
      await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
      const hostOption = groupPicker.getByRole('button', { name: '合成主机规则', exact: true });
      await hostOption.tap();
      assert.equal(await hostOption.getAttribute('aria-pressed'), 'true');
      await groupPicker.getByRole('button', { name: '完成', exact: true }).tap();
      await page.evaluate(() => window.setPreviewViewport(844));
      await groupPicker.waitFor({ state: 'hidden' });
      assert.equal(await groupName.inputValue(), '合成草稿');
      await createGroup.getByText('合成主机规则', { exact: true }).waitFor();
      await capture('group-host-choice');
      await auditKeyboardFields(createGroup, 'groups/create');

      await page.goto(origin + '/panel/groups');
      const groupDirectory = page.locator('.vela-group-mobile-directory');
      await groupDirectory.locator('button').filter({ hasText: '合成分组' }).waitFor();
      await capture('groups-directory');
      const groupLink = () => groupDirectory.getByRole('button', { name: /合成分组/ });
      const visibleGroupFlow = () => page.locator('.vela-management-task:not([inert])');
      await groupLink().click();
      const profile = visibleGroupFlow();
      await profile.getByRole('button', { name: '主机规则' }).waitFor();
      assert.deepEqual(await profile.locator('.vela-traffic-breakdown dt').allTextContents(), ['下载', '上传']);
      assert.equal(await profile.getByRole('button').count() >= 9, true);
      assert.equal(await profile.locator('table, .ant-dropdown, .ant-modal').count(), 0);
      await capture('groups-record');
      await swipe(profile.locator('.vela-mobile-panel-scroll'));
      await groupDirectory.getByRole('button', { name: /合成分组/ }).waitFor();
      await page.waitForURL((url) => url.pathname === '/panel/groups');
      await groupLink().click();
      await profile.getByRole('button', { name: '主机规则' }).click();
      const hostsForm = visibleGroupFlow();
      await hostsForm.getByRole('combobox').click();
      await hostsForm.getByRole('button', { name: '合成主机规则', exact: true }).click();
      await hostsForm.getByRole('button', { name: '完成', exact: true }).click();
      await hostsForm.getByRole('button', { name: '保存', exact: true }).click();
      await visibleGroupFlow().getByRole('heading', { name: '合成分组', exact: true }).waitFor();
      await profile.getByRole('button', { name: /添加用户/ }).click();
      const memberForm = visibleGroupFlow();
      await memberForm.getByRole('button', { name: /fixture-bao/ }).waitFor();
      assert.equal(await auditKeyboardFields(memberForm, 'groups/members/add'), 1);
      await memberForm.getByRole('searchbox').fill('bao');
      await memberForm.getByRole('button', { name: /fixture-bao/ }).click();
      await capture('groups-member-selection');
      await memberForm.getByRole('button', { name: '添加', exact: true }).click();
      await memberForm.getByRole('alert').waitFor();
      assert.equal(await memberForm.getByRole('button', { name: /fixture-bao/ }).getAttribute('aria-pressed'), 'true');
      await memberForm.getByRole('button', { name: '添加', exact: true }).click();
      await profile.getByRole('heading', { name: '合成分组', exact: true }).waitFor();

      await profile.getByRole('button', { name: /移除用户/ }).click();
      await visibleGroupFlow().getByRole('button', { name: /fixture-alex/ }).click();
      await visibleGroupFlow().getByRole('button', { name: '移除', exact: true }).click();
      await profile.getByRole('heading', { name: '合成分组', exact: true }).waitFor();

      await profile.getByRole('button', { name: /编辑分组/ }).click();
      const renamedField = visibleGroupFlow().getByRole('textbox');
      await renamedField.fill('合成分组');
      await visibleGroupFlow().getByRole('button', { name: '保存', exact: true }).click();
      await profile.getByRole('heading', { name: '合成分组', exact: true }).waitFor();

      await profile.getByRole('button', { name: '重置流量' }).click();
      const confirmation = page.getByRole('dialog', { name: /重置分组/ });
      await confirmation.getByRole('button', { name: '取消', exact: true }).click();
      await confirmation.waitFor({ state: 'hidden' });
      await profile.getByRole('button', { name: '重置流量' }).click();
      await capture('groups-reset-confirmation');
      await confirmation.getByRole('button', { name: '重置', exact: true }).click();
      await confirmation.waitFor({ state: 'hidden' });
      assert.equal(posts.includes('clients/groups/resetTraffic'), true);

      await profile.getByRole('button', { name: /删除分组.*保留用户/ }).click();
      const deleteGroup = page.getByRole('dialog', { name: /删除分组/ });
      await deleteGroup.getByRole('button', { name: '删除', exact: true }).click();
      await deleteGroup.waitFor({ state: 'hidden' });
      await groupLink().waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.vela-panel-surface').evaluate((element) => element.inert), false);
      assert.equal(posts.includes('clients/groups/delete'), true);
      await capture('groups-empty');
      console.log(theme + ' groups: entry, membership retry, rules, edit, confirmation, reset and return passed');

      for (const [path, recordName, captureName] of [
        ['/nodes', '合成节点', 'node'], ['/hosts', '合成主机规则', 'host'],
      ]) {
        await page.goto(origin + '/panel' + path);
        const directory = page.locator('.vela-management-resource');
        await directory.getByRole('button', { name: new RegExp(recordName) }).waitFor();
        await capture('management-' + captureName + '-directory');
        await directory.getByRole('button', { name: new RegExp(recordName) }).click();
        const record = page.getByRole('dialog', { name: recordName });
        await record.waitFor();
        assert.equal(await record.locator('table, .ant-modal, .ant-dropdown').count(), 0);
        const switchBackground = await record.getByRole('switch').evaluate((element) => [
          getComputedStyle(element).backgroundColor,
          getComputedStyle(element).getPropertyValue('--vela-switch-on').trim(),
        ]);
        assert.deepEqual(switchBackground, theme === 'dark' ? ['rgb(255, 241, 224)', '#fff1e0'] : ['rgb(99, 62, 39)', '#633e27']);
        await capture('management-' + captureName + '-record');
        await record.getByRole('button', { name: '返回', exact: true }).click();
        await record.waitFor({ state: 'hidden' });
      }
    }

    for (const [path, description, editorButton, scopeSelector] of [
      ['/servers', 'server/connect', '接入服务器', '.vela-node-connect'],
      ['/hosts', 'host/create', '添加线路地址', '.vela-mobile-editor'],
      ['/outbound', 'outbound/create', /添加.*出站/, '.vela-mobile-editor'],
      ['/routing', 'routing/create', /添加.*规则/, '.vela-mobile-editor'],
      ['/xray#balancer', 'xray/balancer/create', '负载均衡', '.vela-mobile-editor'],
      ['/xray#dns', 'xray/dns/create', /添加.*服务器/, '.vela-mobile-editor'],
    ]) {
      await page.goto(origin + '/panel' + path);
      if (path === '/routing') await page.getByRole('button', { name: '路由规则', exact: true }).tap();
      if (path === '/xray#dns') await page.getByRole('button', { name: 'DNS', exact: true }).tap();
      if (path === '/xray#balancer') {
        await page.locator('.vela-managed-section-directory').getByRole('button').first().tap();
      }
      if (path === '/servers') {
        await page.getByRole('button', { name: '滑动接入服务器', exact: true }).press('Enter');
      } else if (path === '/hosts') {
        await page.locator('.vela-management-resource .vela-slide-add').press('Enter');
      } else if (path === '/outbound' || path === '/routing') {
        await page.locator('.vela-slide-add[data-variant="management"]:visible').press('Enter');
      } else {
        await page.locator('.vela-managed-section:visible').getByRole('button', { name: editorButton }).first().tap();
      }
      const editor = page.locator(scopeSelector + ':visible');
      await editor.waitFor();
      const actions = await editor.locator('.vela-management-footer-bar button').evaluateAll((buttons) =>
        buttons.map((button) => {
          const { backgroundColor, borderTopWidth } = getComputedStyle(button);
          return [Math.round(button.getBoundingClientRect().height), backgroundColor, borderTopWidth];
        }));
      assert.deepEqual(actions, Array(2).fill([44, 'rgba(0, 0, 0, 0)', '0px']), description);
      assert.equal(await editor.locator('header').getByRole('button', { name: '返回' }).count(), 0);
      if (path === '/servers') await editor.locator('.vela-node-connect-parameters > summary').click();
      const sections = await editor.locator('.vela-mobile-editor-sections button').all();
      let checked = 0;
      if (sections.length) {
        for (const section of sections) {
          await section.tap();
          checked += await auditKeyboardFields(editor, description + '/' + (await section.innerText()).trim());
        }
      } else {
        checked = await auditKeyboardFields(editor, description);
      }
      assert.ok(checked > 0, description);
      await capture('management-' + description.replaceAll('/', '-') + '-editor');
    }

    await page.goto(origin + '/panel/certificates');
    await page.locator('.vela-management-resource .vela-slide-add').press('Enter');
    const certificateForm = page.locator('.vela-management-task form');
    await certificateForm.waitFor();
    const certificateRequest = page.locator('.vela-management-task');
    const certificateFields = certificateForm.locator('input:not([type=radio])');
    const httpMethod = certificateForm.getByRole('radio', { name: /ACME/ });
    const dnsMethod = certificateForm.getByRole('radio', { name: 'Cloudflare DNS', exact: true });
    assert.equal(await httpMethod.isChecked(), true);
    assert.equal(await auditKeyboardFields(certificateForm, 'certificates/http-01'), 1);
    await certificateFields.nth(0).fill('edge.example.invalid');
    await capture('management-certificate-http');
    await certificateRequest.locator('footer button').last().click();
    await certificateRequest.getByRole('status').waitFor();
    await dnsMethod.tap();
    assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-vela-keyboard')), false);
    assert.equal(await dnsMethod.isChecked(), true);
    assert.equal(await auditKeyboardFields(certificateForm, 'certificates/dns-01'), 3);
    await certificateFields.nth(1).fill('synthetic-zone');
    await certificateFields.nth(2).fill('synthetic-token');
    assert.equal(await certificateFields.nth(2).evaluate((field) => getComputedStyle(field).outlineStyle), 'none');
    await capture('management-certificate-request');
    const requestCertificate = certificateRequest.locator('footer button').last();
    await requestCertificate.click();
    const certificateBack = certificateRequest.getByRole('button', { name: '返回', exact: true });
    await page.waitForFunction(() => document.querySelector('.vela-management-task footer button')?.disabled);
    await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
    await certificateForm.waitFor();
    assert.equal(new URL(page.url()).pathname, '/panel/certificates');
    assert.equal(await certificateBack.isDisabled(), true);
    certificateResponse.resolve();
    await certificateRequest.getByRole('alert').waitFor();
    assert.equal(await certificateFields.nth(0).inputValue(), 'edge.example.invalid');
    assert.equal(await certificateFields.nth(2).inputValue(), '');
    await certificateFields.nth(2).fill('synthetic-token');
    await requestCertificate.click();
    await certificateRequest.getByRole('status').waitFor();
    assert.equal(certificateAttempts, 2);
    await certificateRequest.getByRole('button', { name: '返回', exact: true }).click();
    await page.getByText('edge.example.invalid', { exact: true }).waitFor();
    await capture('management-certificates');
    await page.getByRole('button', { name: /edge.example.invalid/ }).tap();
    await certificateRequest.getByRole('button', { name: '核对入站证书' }).tap();
    await certificateRequest.getByText('已加载', { exact: true }).waitFor();
    await capture('management-certificate-detail');
    await certificateRequest.getByRole('button', { name: '检查并续签' }).tap();
    assert.match(await certificateRequest.getByRole('status').textContent(), /30 天以上/);
    await certificateRequest.getByRole('button', { name: '返回', exact: true }).tap();

    await page.goto(origin + '/panel/more');
    await page.getByRole('link', { name: 'BBR 加速' }).tap();
    const bbr = page.getByRole('region', { name: 'BBR 加速' });
    await bbr.getByText('cubic', { exact: true }).waitFor();
    await capture('management-bbr');
    await bbr.getByRole('button', { name: '开启 BBR' }).tap();
    await bbr.getByText('已保存', { exact: true }).waitFor();
    await capture('management-bbr-enabled');
    bbrPersisted = false;
    bbrSaveFails = true;
    await page.reload();
    await bbr.getByText('未保存', { exact: true }).waitFor();
    const saveBbr = bbr.getByRole('button', { name: '保存开机设置' });
    const bootSetting = bbr.locator('.vela-client-mobile-value').filter({ hasText: '重启后保留' });
    await saveBbr.tap();
    await bootSetting.getByRole('alert').getByText('保存失败', { exact: true }).waitFor();
    await bbr.getByText('已开启', { exact: true }).waitFor();
    assert.doesNotMatch(await bbr.innerText(), /没有保存系统 BBR/);
    await capture('management-bbr-save-failure');
    bbrSaveFails = false;
    await saveBbr.tap();
    await bootSetting.getByText('已保存', { exact: true }).waitFor();
    await bbr.getByRole('button', { name: '返回', exact: true }).tap();
    await page.waitForURL((url) => url.pathname === '/panel/more');

    await page.goto(origin + '/panel/settings#security');
    const tokenEntry = page.getByRole('button', { name: /合成面板令牌/ });
    await tokenEntry.waitFor();
    const mcpSwitch = page.getByRole('switch', { name: 'MCP 服务器', exact: true });
    const measureMcpSwitch = () => mcpSwitch.evaluate((button) => {
      const toggle = button.getBoundingClientRect();
      const card = button.closest('.vela-client-mobile-card').getBoundingClientRect();
      const description = button.closest('.setting-list-item')
        .querySelector('.setting-list-description').getBoundingClientRect();
      return {
        rightInset: card.right - toggle.right,
        textGap: toggle.left - description.right,
        hitArea: [toggle.left - 1, toggle.right + 1].every((x) =>
          [toggle.top - 9, toggle.bottom + 9].every((y) => button.contains(document.elementFromPoint(x, y))),
        ),
      };
    });
    const originalViewport = page.viewportSize();
    for (const width of [390, 320]) {
      await page.setViewportSize({ ...originalViewport, width });
      for (const checked of ['false', 'true']) {
        assert.equal(await mcpSwitch.getAttribute('aria-checked'), checked);
        const { rightInset, textGap, hitArea } = await measureMcpSwitch();
        assert.ok(rightInset >= 12, `MCP switch inset: ${rightInset}px at ${width}px`);
        assert.ok(textGap >= 8, `MCP switch text gap: ${textGap}px at ${width}px`);
        assert.equal(hitArea, true);
        await mcpSwitch.tap();
      }
    }
    await page.setViewportSize(originalViewport);
    await capture('management-security-tokens');
    await tokenEntry.tap();
    const tokenDetail = page.getByRole('dialog', { name: '合成面板令牌', exact: true });
    await tokenDetail.getByRole('switch').waitFor();
    assert.equal(await tokenDetail.locator('.ant-tag, table').count(), 0);
    await capture('management-security-token-detail');
    await tokenDetail.getByRole('button', { name: '删除', exact: true }).tap();
    const tokenConfirmation = page.getByRole('dialog', { name: /删除.*合成面板令牌/ });
    await tokenConfirmation.waitFor();
    await capture('management-security-token-delete');
    await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
    await tokenConfirmation.waitFor({ state: 'hidden' });
    await tokenDetail.getByRole('button', { name: '删除', exact: true }).tap();
    await tokenConfirmation.getByRole('button', { name: '删除', exact: true }).tap();
    await tokenDetail.waitFor({ state: 'hidden' });
    await tokenEntry.waitFor({ state: 'hidden' });

    await page.goto(origin + '/panel/xray#basic');
    await page.getByRole('button', { name: '重置为默认配置', exact: true }).tap();
    await page.getByRole('dialog', { name: '重置为默认配置', exact: true })
      .getByRole('button', { name: '重置为默认配置', exact: true }).tap();
    const reset = page.locator('.vela-mobile-panel-layer[data-mode="confirm"]')
      .getByRole('dialog', { name: '重置为默认配置', exact: true });
    await reset.waitFor();
    assert.equal(await page.locator('.ant-modal:visible').count(), 0);
    await capture('management-xray-reset-confirmation');
    await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
    await reset.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).hash, '#basic');

    await page.goto(origin + '/panel/routing');
    const routeEntries = ['路由测试', '基本路由', '路由规则'].map((name) =>
      page.getByRole('button', { name, exact: true }),
    );
    const iconLeft = [];
    for (const entry of routeEntries) {
      iconLeft.push((await entry.locator('.vela-client-mobile-entry-icon').boundingBox()).x);
    }
    assert.ok(iconLeft.every((left) => left === iconLeft[0]), 'routing entry icons align');
    await capture('management-routing-directory');
    await routeEntries[1].tap();
    const basicRouteDialog = page.getByRole('dialog', { name: '基本路由', exact: true });
    await basicRouteDialog.getByRole('button', { name: '返回', exact: true }).tap();
    await basicRouteDialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '路由测试', exact: true }).tap();
    const routeTester = page.getByRole('dialog', { name: '路由测试', exact: true });
    assert.equal(await auditKeyboardFields(routeTester, 'routing/tester'), 2);
    assert.equal(await routeTester.locator('header').getByRole('button', { name: '返回' }).count(), 0);
    await routeTester.getByRole('textbox').fill('fixture.example.invalid');
    await routeTester.getByRole('combobox').first().tap();
    await routeTester.getByRole('button', { name: 'UDP', exact: true }).tap();
    assert.equal(await routeTester.getByRole('textbox').inputValue(), 'fixture.example.invalid');
    const routeFooter = routeTester.locator('footer');
    await routeFooter.getByRole('button', { name: '测试路由', exact: true }).tap();
    await routeTester.getByText('fixture-outbound', { exact: true }).waitFor();
    await capture('management-routing-test-result');
    await routeTester.locator('.vela-mobile-panel-scroll').evaluate((panel) => { panel.scrollTop = 0; });
    await capture('management-routing-test');
    await routeFooter.getByRole('button', { name: '返回', exact: true }).tap();
    await routeTester.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '路由测试', exact: true }).tap();
    assert.equal(await routeTester.getByRole('textbox').inputValue(), 'fixture.example.invalid');

    await page.goto(origin + '/panel/xray#dns');
    await page.getByRole('button', { name: '主机映射', exact: true }).tap();
    const hostsPanel = page.getByRole('dialog', { name: '主机映射', exact: true });
    assert.equal(await hostsPanel.locator('header').getByRole('button', { name: '返回' }).count(), 0);
    const hostsFooter = hostsPanel.locator('footer');
    assert.equal(await hostsFooter.getByRole('button', { name: '保存', exact: true }).isDisabled(), true);
    await hostsPanel.getByRole('button', { name: '添加', exact: true }).tap();
    assert.equal(await auditKeyboardFields(hostsPanel, 'dns/hosts'), 2);
    await hostsPanel.getByRole('textbox', { name: /^域名/ }).fill('fixture.example.invalid');
    const hostValue = hostsPanel.getByRole('textbox', { name: /^IP 或域名/ });
    await hostValue.pressSequentially('192.0.2.1');
    await hostValue.press('Enter');
    await hostsPanel.getByRole('button', { name: '移除 192.0.2.1' }).waitFor();
    assert.equal(await hostsFooter.getByRole('button', { name: '保存', exact: true }).isEnabled(), true);
    await capture('management-dns-host-mapping');
    await hostsFooter.getByRole('button', { name: '返回', exact: true }).tap();
    await hostsPanel.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '主机映射', exact: true }).tap();
    await hostsPanel.getByRole('button', { name: '移除 192.0.2.1' }).waitFor();
    const saveHosts = hostsFooter.getByRole('button', { name: '保存', exact: true });
    for (const attempt of [1, 2]) {
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/xray/update')),
        saveHosts.tap(),
      ]);
      assert.equal(dnsSaveAttempts, attempt);
      await hostsPanel.getByRole('button', { name: '移除 192.0.2.1' }).waitFor();
    }
    await page.waitForFunction(() =>
      document.querySelector('.vela-xray-form-screen:not([hidden]) footer button:last-child')?.disabled);
    await hostsPanel.getByRole('button', { name: '删除', exact: true }).tap();
    await hostValue.waitFor({ state: 'hidden' });

    for (const [directory, section] of [['settings', 'general'], ['xray', 'basic']]) {
      await page.goto(origin + '/panel/more');
      await page.locator(`.vela-management-directory [href$="/panel/${directory}"]`).click();
      const entry = page.locator(`.vela-management-section-links [href$="/panel/${directory}#${section}"]`);
      await entry.waitFor();
      const directoryLinks = page.locator('.vela-management-section-links .vela-managed-section-link');
      assert.equal(await directoryLinks.count(),
        await directoryLinks.locator('.vela-client-mobile-entry-icon > .anticon').count());
      if (directory === 'settings') {
        await page.getByRole('heading', { name: '面板设置', exact: true }).waitFor();
        assert.equal((await entry.innerText()).trim(), '系统设置');
        await capture('management-settings-labels');
      }
      await entry.click();
      await page.waitForURL((url) => url.hash === '#' + section);
      if (directory === 'settings') {
        await page.getByRole('heading', { name: '系统设置', exact: true }).waitFor();
        const systemSettings = page.locator('.vela-managed-settings');
        await systemSettings.getByRole('button', { name: '面板参数', exact: true }).waitFor();
        await capture('management-system-settings-labels');
        await systemSettings.getByRole('button', { name: '面板 HTTPS 证书', exact: true }).tap();
        const certificate = page.getByRole('dialog', { name: '面板 HTTPS 证书', exact: true });
        await certificate.getByText('面板证书公钥文件路径', { exact: true }).waitFor();
        await certificate.getByText('面板证书密钥文件路径', { exact: true }).waitFor();
        await certificate.locator('footer').getByRole('button', { name: '返回', exact: true }).tap();
        await certificate.waitFor({ state: 'hidden' });
      }
      await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
      await page.waitForURL((url) => url.pathname === '/panel/' + directory && !url.hash);
      await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
      await page.waitForURL((url) => url.pathname === '/panel/more');
    }

    async function captureManagementSections(scope, label) {
      await scope.waitFor();
      const switchRows = await scope.locator('.setting-list-item:visible .ant-col > .ant-switch:only-child')
        .evaluateAll((controls) => controls.map((control) => {
          const { right, left, top, height } = control.getBoundingClientRect();
          const row = control.closest('.setting-list-item');
          const meta = row.querySelector('.setting-list-meta').getBoundingClientRect();
          return {
            horizontalGap: left - meta.right,
            rightInset: row.getBoundingClientRect().right - right,
            centerOffset: Math.abs(top + height / 2 - (meta.top + meta.height / 2)),
          };
        }));
      for (const row of switchRows) {
        assert.ok(row.horizontalGap >= 4 && row.rightInset >= 12 && row.centerOffset < 2,
          label + ' switch alignment ' + JSON.stringify(row));
      }
      await auditKeyboardFields(scope, label);
      await capture('management-' + label.replaceAll('/', '-'));
      const children = await scope.locator('.vela-managed-section-directory').getByRole('button').all();
      for (const [index, entry] of children.entries()) {
        assert.equal(await entry.locator('.vela-client-mobile-entry-icon > .anticon').count(), 1, label);
        const title = (await entry.innerText()).trim();
        await entry.tap();
        const screen = page.getByRole('dialog', { name: title, exact: true }).last();
        await screen.waitFor();
        await captureManagementSections(screen, label + '/section-' + (index + 1));
        await screen.locator('footer').getByRole('button', { name: '返回', exact: true }).tap();
        await screen.waitFor({ state: 'hidden' });
      }
    }
    for (const section of ['general', 'security', 'email', 'discord', 'wechat',
      'subscription', 'subscription-formats', 'subscription-balancers']) {
      await page.goto(origin + '/panel/settings#' + section);
      await captureManagementSections(page.locator('.vela-managed-settings'), 'settings/' + section);
    }

    for (const section of ['basic', 'outbound', 'routing', 'balancer', 'dns', 'advanced']) {
      await page.goto(origin + '/panel/xray#' + section);
      await captureManagementSections(page.locator('.vela-managed-settings'), 'xray/' + section);
    }
    await page.goto(origin + '/panel/api-docs');
    const docs = page.locator('.api-docs-page');
    await docs.getByRole('button', { name: /Synthetic read-only query/ }).first().tap();
    await docs.locator('.parameters input:visible').first().waitFor();
    const copyLink = docs.locator('.opblock.is-open .opblock-summary .view-line-link.copy-to-clipboard');
    assert.deepEqual(await copyLink.evaluate((element) => [
      element.getBoundingClientRect().width, getComputedStyle(element).transitionDuration,
    ]), [24, '0s']);
    assert.ok(await auditKeyboardFields(docs, 'api-docs/query') > 0);
    await capture('management-api-docs-query');

    await page.goto(origin + '/panel/more');
    const managementPage = page.locator('.vela-management-page');
    const managementNav = managementPage.locator('.vela-management-directory');
    const managementTab = page.locator('.vela-mobile-nav button').last();
    const managementSlider = managementPage.locator('.vela-slide-add[data-variant="management"]');
    const routes = ['/groups', '/servers', '/certificates', '/hosts', '/outbound',
      '/routing', '/settings', '/xray', '/bbr', '/system-clock', '/network-quota', '/api-docs', '/notifications/settings', '/notifications'];
    await managementNav.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await managementTab.getAttribute('aria-current'), 'page');
    assert.equal(await managementPage.locator('[role="menu"]').count(), 0);
    assert.equal(await managementNav.getByRole('link').count(), routes.length);
    assert.ok(await managementPage.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    const cards = await managementNav.locator('.vela-management-card').all();
    const firstCard = await cards[0].boundingBox();
    const secondCard = await cards[1].boundingBox();
    const sliderBox = await managementSlider.boundingBox();
    assert.equal(firstCard.x, sliderBox.x);
    assert.equal(firstCard.width, sliderBox.width);
    assert.equal(Math.round(firstCard.y - sliderBox.y - sliderBox.height), 12);
    assert.equal(Math.round(secondCard.y - firstCard.y - firstCard.height), 12);
    const rowSizes = await managementNav.locator('.vela-management-row').evaluateAll((elements) =>
      elements.map((element) => [element.offsetHeight, getComputedStyle(element).fontSize]));
    assert.ok(rowSizes.every(([height, font]) => height >= 52 && font === '17px'));
    await capture('management-directory');
    const appearance = managementPage.getByRole('switch', { name: '全站氛围灯' });
    await appearance.scrollIntoViewIfNeeded();
    await capture('management-appearance');
    await appearance.click();
    assert.equal(await appearance.getAttribute('aria-checked'), 'true');
    const rose = managementPage.getByRole('button', { name: '玫红' });
    await rose.click();
    assert.equal(await rose.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('html').getAttribute('data-vela-ambient-color'), 'rose');
    await appearance.click();
    assert.equal(await appearance.getAttribute('aria-checked'), 'false');

    await managementPage.evaluate((element) => { element.scrollTop = 116; });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const savedPosition = await managementPage.evaluate((element) => element.scrollTop);
    assert.ok(savedPosition > 0);
    await managementNav.locator('[href$="/panel/settings"]').click();
    await page.waitForURL((url) => url.pathname === '/panel/settings');
    await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
    await page.waitForURL((url) => url.pathname === '/panel/more');
    await managementNav.waitFor();
    assert.equal(await managementPage.evaluate((element) => element.scrollTop), savedPosition);

    for (const path of routes) {
      const link = managementNav.locator(`[href$="/panel${path}"]`);
      await link.click();
      await page.waitForURL((url) => url.pathname === '/panel' + path);
      const footer = page.locator('.vela-managed-footer');
      await footer.getByRole('button', { name: '返回' }).waitFor();
      const content = page.locator('.vela-panel-surface .content-area:visible');
      const y = (await footer.boundingBox()).y - 85;
      assert.ok(await content.evaluate((area, pointY) => area.contains(document.elementFromPoint(16, pointY)), y), path);
      await swipe(content, 1, y);
      await page.waitForURL((url) => url.pathname === '/panel/more');
    }

    await managementNav.getByRole('button', { name: '命令面板' }).click();
    const managementPalette = page.getByRole('dialog', { name: '搜索', exact: true });
    await managementPalette.waitFor();
    assert.equal(await managementPalette.locator('input').evaluate((field) => field === document.activeElement), false);
    const searchBack = managementPalette.getByRole('button', { name: '返回', exact: true });
    const backBounds = await searchBack.boundingBox();
    assert.ok(backBounds.width >= 44 && backBounds.height >= 44 && backBounds.y >= 96);
    await capture('management-global-search');
    await searchBack.tap();
    await managementPalette.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).pathname, '/panel/more');
    await managementNav.getByRole('button', { name: '命令面板' }).tap();
    const searchField = managementPalette.getByRole('textbox', { name: '搜索' });
    await searchField.fill('路由');
    await managementPalette.getByRole('button', { name: '路由', exact: true }).waitFor();
    await page.evaluate(() => window.setPreviewViewport(505));
    await page.locator('html[data-vela-keyboard]').waitFor();
    await capture('management-global-search-keyboard');
    await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
    await managementPalette.waitFor();
    assert.equal(await searchField.inputValue(), '路由');
    assert.equal(await searchField.evaluate((field) => field === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.locator('html[data-vela-keyboard]').waitFor({ state: 'detached' });
    await page.evaluate(() => window.TelegramGameProxy.receiveEvent('back_button_pressed', {}));
    await managementPalette.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).pathname, '/panel/more');
    await managementNav.getByRole('button', { name: '命令面板' }).tap();
    await swipe(managementPalette.locator('.vela-mobile-panel-scroll'));
    await managementPalette.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).pathname, '/panel/more');

    const visibility = managementPage.getByRole('region', { name: '菜单显示' });
    const hideEntries = visibility.getByRole('switch', { name: '隐藏选中的入口' });
    const apiEntry = managementNav.getByRole('link', { name: 'API 文档' });
    await apiEntry.waitFor();
    await hideEntries.click();
    await apiEntry.waitFor({ state: 'hidden' });
    assert.equal(await managementNav.getByRole('link').count(), routes.length - 1);
    await visibility.getByText('选择隐藏项', { exact: true }).click();
    assert.equal(await visibility.getByRole('checkbox', { name: '服务器批量操作', exact: true }).count(), 0);
    await visibility.getByRole('checkbox', { name: '主机', exact: true }).check();
    await managementNav.getByRole('link', { name: '主机', exact: true }).waitFor({ state: 'hidden' });
    await capture('management-menu-visibility');
    await page.reload();
    await managementNav.waitFor();
    assert.equal(await hideEntries.getAttribute('aria-checked'), 'true');
    assert.equal(await managementNav.getByRole('link').count(), routes.length - 2);
    await managementNav.getByRole('button', { name: '命令面板' }).click();
    await managementPalette.locator('input').fill('swagger');
    assert.equal(await managementPalette.getByText('API 文档', { exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    await managementPalette.waitFor({ state: 'hidden' });
    await hideEntries.click();
    await apiEntry.waitFor();
    assert.equal(await managementNav.getByRole('link').count(), routes.length);

    await managementSlider.scrollIntoViewIfNeeded();
    const trackBox = await managementSlider.boundingBox();
    const thumbBox = await managementSlider.locator('.vela-slide-add-thumb').boundingBox();
    const x = Math.round(thumbBox.x + thumbBox.width / 2);
    const y = Math.round(thumbBox.y + thumbBox.height / 2);
    const endX = Math.round(trackBox.x + trackBox.width - thumbBox.width / 2 - 6);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: Math.round(x + (endX - x) * fraction), y }],
      });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForURL((url) => url.pathname === '/panel/settings');
    await page.locator('.vela-managed-footer').getByRole('button', { name: '返回' }).click();
    await page.waitForURL((url) => url.pathname === '/panel/more');
    assert.equal(await managementSlider.isEnabled(), true);
    console.log(theme + ' management: card geometry, appearance, route coverage, back restoration, search and slide passed');

    const visibleContent = page.locator('.vela-panel-surface .content-area:visible');
    const navigation = page.locator('.vela-mobile-nav');
    await page.goto(origin + '/panel/');
    await page.locator('.index-page .ov-resource-summary').waitFor();
    const homeHistoryKey = await page.evaluate(() => window.history.state.key);
    await navigation.getByRole('button', { name: '用户', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/panel/clients');
    const usersHistoryKey = await page.evaluate(() => window.history.state.key);
    await navigation.getByRole('button', { name: '管理', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/panel/more');
    for (const [path, direction, historyKey] of [
      ['/clients', 1, usersHistoryKey], ['/', 1, homeHistoryKey],
      ['/inbounds', -1], ['/clients', -1], ['/more', -1],
    ]) {
      await visibleContent.waitFor();
      await swipe(visibleContent, direction, 640);
      await page.waitForURL((url) => url.pathname === '/panel' + path ||
        (path === '/' && url.pathname === '/panel'));
      if (historyKey) assert.equal(await page.evaluate(() => window.history.state.key), historyKey);
    }

    for (const path of ['/', '/inbounds', '/clients', '/groups', '/nodes', '/certificates',
      '/hosts', '/outbound', '/routing', '/settings', '/xray', '/bbr', '/api-docs', '/more']) {
      await page.goto(origin + '/panel' + path);
      await page.locator('.vela-brand-header[data-panel]').waitFor();
      await page.keyboard.press('Control+k');
      const palette = page.getByRole('dialog', { name: '搜索', exact: true });
      await palette.waitFor();
      assert.equal(await palette.locator('input').evaluate((field) => field === document.activeElement), false);
      assert.equal(await auditKeyboardFields(palette, 'global-search' + path), 1);
      await page.keyboard.press('Escape');
      await palette.waitFor({ state: 'hidden' });
    }

    const scrollRecords = Array.from({ length: 20 }, (_, index) => ({
      ...records[0], id: index + 100, email: 'scroll-fixture-' + index, inboundIds: [1],
    }));
    await page.route('**/panel/api/clients/list/paged*', (route) => route.fulfill({
      json: { success: true, obj: { items: scrollRecords, total: scrollRecords.length,
        filtered: scrollRecords.length, page: 1, pageSize: 25, summary, groups: [] } },
    }));
    await page.goto(origin + '/panel/clients');
    await layout.getByText('scroll-fixture-0', { exact: true }).waitFor();
    await openOperations();
    await surface.getByRole('button', { name: '批量管理', exact: true }).tap();
    await route('batch');
    const selection = layout.getByRole('checkbox', { name: 'scroll-fixture-8', exact: true });
    await selection.check();
    const clientViewport = page.locator('.clients-page .content-area');
    const selectionOffset = await clientViewport.evaluate((viewport) => {
      viewport.scrollTop = 920;
      return viewport.scrollTop;
    });
    assert.ok(selectionOffset > 0);
    await layout.locator('.vela-client-batch-bar').getByRole('button', { name: '操作', exact: true }).tap();
    await route('bulk-actions');
    await back();
    await route('batch');
    assert.ok(Math.abs(await clientViewport.evaluate((viewport) => viewport.scrollTop) - selectionOffset) <= 1);
    assert.equal(await selection.isChecked(), true);

    await page.unroute('**/panel/api/clients/list/paged*');
    let scopedRecords = [{ ...records[0], inboundIds: [1, 4] }, records[1]];
    const detachRequests = [];
    const globalDeletes = [];
    await page.route('**/panel/api/clients/list/paged*', (request) => request.fulfill({
      json: { success: true, obj: { items: scopedRecords, total: scopedRecords.length,
        filtered: scopedRecords.length, page: 1, pageSize: 25, summary, groups: [] } },
    }));
    await page.route('**/panel/api/clients/del/**', (request) => {
      globalDeletes.push(request.request().url());
      return request.fulfill({ json: { success: true } });
    });
    await page.route('**/panel/api/clients/fixture-alex/detach', async (request) => {
      detachRequests.push(request.request().postDataJSON());
      scopedRecords = [{ ...scopedRecords[0], inboundIds: [1] }, scopedRecords[1]];
      await request.fulfill({ json: { success: true } });
    });
    await page.goto(origin + '/panel/clients');
    const localBinding = rows.getByRole('button', { name: /合成入站.*fixture-alex/ });
    const remoteBinding = rows.getByRole('button', { name: /合成 TUIC.*fixture-alex/ });
    await remoteBinding.tap();
    await route('record');
    assert.equal(await surface.getByRole('button', { name: '删除', exact: true }).count(), 0);
    const detachAction = surface.getByRole('button', { name: '解除入站关联', exact: true });
    const detachDialog = page.locator('.vela-mobile-panel-layer[data-mode="confirm"]:visible');
    const confirmDetach = detachDialog.getByRole('button', { name: '确认解除关联', exact: true });
    await detachAction.tap();
    await confirmDetach.waitFor();
    assert.match(await detachDialog.innerText(), /fixture-alex.*合成 TUIC/);
    assert.deepEqual(detachRequests, []);
    assert.deepEqual(globalDeletes, []);
    await detachDialog.getByRole('button', { name: '取消', exact: true }).tap();
    await detachDialog.waitFor({ state: 'hidden' });
    await back();
    await route();
    await localBinding.waitFor();
    await remoteBinding.tap();
    await route('record');
    await detachAction.tap();
    await confirmDetach.tap();
    await route();
    await localBinding.waitFor();
    await remoteBinding.waitFor({ state: 'hidden' });
    assert.deepEqual(detachRequests, [{ inboundIds: [4] }]);
    assert.deepEqual(globalDeletes, []);
    await rows.getByRole('button', { name: /\bfixture-bao\b/ }).tap();
    await route('record');
    await surface.getByRole('button', { name: '删除', exact: true }).tap();
    await detachDialog.getByRole('button', { name: '删除', exact: true }).waitFor();
    assert.deepEqual(globalDeletes, []);
    await detachDialog.getByRole('button', { name: '取消', exact: true }).tap();
    await back();
    await route();
    console.log(theme, 'scoped inbound detachment confirmed; client and other inbound retained');

    scopedRecords = [{ ...records[0], inboundIds: [1, 4] }, records[1]];
    const livePolls = [];
    let remoteReachable = true;
    let remoteRate = 2048;
    await page.route('**/panel/api/clients/liveNodes', async (request) => {
      livePolls.push(Date.now());
      await request.fulfill({ json: { success: true, obj: {
        nodes: { 7: { reachable: remoteReachable, online: ['fixture-alex'], active: [tuic.tag] } },
        speeds: remoteReachable ? [{ email: 'fixture-alex', down: remoteRate, up: 1024 }] : [],
      } } });
    });
    await page.goto(origin + '/panel/clients');
    const polledStatus = remoteBinding.locator('.vela-client-state');
    const polledRate = layout.locator('.vela-client-card').filter({ has: page.getByText('合成 TUIC', { exact: true }) })
      .locator('.vela-traffic-live').first();
    await polledStatus.filter({ hasText: /^在线$/ }).waitFor();
    await polledRate.filter({ hasText: '2.00 KB/s' }).waitFor();
    remoteReachable = false;
    await polledStatus.filter({ hasText: /^离线$/ }).waitFor();
    remoteReachable = true;
    remoteRate = 4096;
    await polledStatus.filter({ hasText: /^在线$/ }).waitFor();
    await polledRate.filter({ hasText: '4.00 KB/s' }).waitFor();
    assert.ok(livePolls.length >= 3);
    const lastIntervals = livePolls.slice(-3).slice(1).map((time, i) => time - livePolls.slice(-3)[i]);
    assert.ok(lastIntervals.every((ms) => ms >= 700 && ms < 2300), lastIntervals.join(', '));
    console.log(theme, 'live node sample intervals (ms)', lastIntervals);

    await page.goto(origin + '/login.html');
    const login = page.locator('.vela-telegram-entry');
    await login.waitFor();
    assert.equal(await auditKeyboardFields(login, 'telegram-entry'), 0);
    const pollCount = livePolls.length;
    await new Promise((resolve) => setTimeout(resolve, 1250));
    assert.equal(livePolls.length, pollCount, 'paused polling when users page was closed');
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
