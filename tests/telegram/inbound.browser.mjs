import assert from 'node:assert/strict';
import { auditKeyboardFields } from './keyboard-audit.mjs';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';

const origin = process.env.VELA_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const records = ['日常使用', '备用线路', '临时测试'].map((remark, index) => ({
  id: index + 1,
  remark,
  protocol: ['vless', 'trojan', 'mixed'][index],
  port: 4100 + index,
  enable: index !== 2,
  tag: 'demo-' + (index + 1),
  down: 12700000000 * (index + 1),
  up: 2500000000 * (index + 1),
  total: 0,
  expiryTime: 0,
  listen: '',
  settings: JSON.stringify({
    clients: index === 0 ? [{ email: '样例当前用户', enable: true, id: 'cafecafe-0000-4000-8000-cafecafecafe', subId: 'synthetic-first' }] : [],
    decryption: 'none',
    encryption: 'none',
  }),
  streamSettings: JSON.stringify({ network: 'tcp', security: 'none' }),
  sniffing: JSON.stringify({ enabled: false, destOverride: ['http', 'tls'] }),
}));
const fixtures = {
  'inbounds/list/slim': records,
  'inbounds/options': records,
  'hosts/list': [],
  'nodes/list': [],
  'clients/onlines': [],
  'clients/onlinesByGuid': {},
  'clients/activeInbounds': {},
  'clients/lastOnline': {},
  'clients/list': [{ email: '演示用户', enable: true, group: '演示分组', inboundIds: [] }],
  'setting/all': {},
  'setting/defaultSettings': {},
  'server/status': {
    cpu: 23, cpuCores: 2, logicalPro: 4,
    loads: [0.7, 0.6, 0.4],
    mem: { current: 2040e6, total: 4000e6 },
    disk: { current: 23e9, total: 60e9 },
    xray: { state: 'stop', version: 'preview' },
  },
  'server/history/tcpCount/2': [24, 63, 40].map((v, index) => ({ t: 1796206700 + index * 5, v })),
  'server/history/udpCount/2': [8, 13, 26].map((v, index) => ({ t: 1796206700 + index * 5, v })),
  'server/logs/20': ['2026/12/02 18:18:20 DEBUG - Synthetic log'],
  'openapi.json': {
    openapi: '3.0.3',
    info: { title: 'Synthetic API', version: '1.0.0', description: '[Preview](https://preview.example.invalid)' },
    tags: [{ name: 'Preview' }],
    paths: {
      '/preview/item': { delete: { tags: ['Preview'], responses: { 204: { description: 'Preview only' } } } },
    },
  },
  'inbounds/get/1': records[0],
  'inbounds/get/2': records[1],
  'inbounds/get/3': records[2],
  'inbounds/add': { id: 99 },
  'clients/groups': [{ name: '演示分组' }],
  'inbounds/1/fallbacks': [],
  'inbounds/allLinks': ['vela-synthetic-export-one', 'vela-synthetic-export-two'],
  'server/getNewX25519Cert': { privateKey: 'synthetic-private-draft', publicKey: 'synthetic-public-draft' },
  'server/getNewEchCert': { echServerKeys: 'synthetic-ech-key', echConfigList: 'synthetic-ech-list' },
  'server/scanRealityTargets': [{
    target: 'preview.example.invalid:443',
    feasible: true,
    tlsVersion: 'TLS 1.3',
    alpn: 'h2',
    certSubject: 'Synthetic certificate',
    certIssuer: 'Synthetic issuer',
    certValid: true,
    certChainBytes: 4000,
    latencyMs: 12,
  }],
};
const output = process.env.VELA_TEST_OUTPUT ?? 'test-artifacts/inbound';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.VELA_TEST_BROWSER ?? '/usr/bin/google-chrome' });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      timezoneId: 'Asia/Hong_Kong',
      colorScheme: theme,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    });
    const posts = [];
    const subscriptionsEnabled = theme === 'dark';
    let switchSucceeds = false;
    let importSucceeds = false;
    let updateSucceeds = false;
    let addSucceeds = false;
    let attachSucceeds = false;
    let exposeCloneTargets = false;
    let nodeCloneSucceeds = false;
    let exposeFilterTargets = false;
    let mutableInboundRecords = null;
    let managedCertificates = [];
    let cpuReading = fixtures['server/status'].cpu;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      const key = url.pathname.split('/panel/api/')[1];
      if (key) {
        if (key === 'openapi.json') return route.fulfill({ json: fixtures[key] });
        if (key === 'server/nodeCertificates') return route.fulfill({ json: { success: true, obj: managedCertificates } });
        if (key === 'server/getCertHash') return route.fulfill({
          json: { success: false, msg: '合成证书读取失败。' },
        });
        const isSwitch = key === 'inbounds/setEnable/1';
        const isImport = key === 'inbounds/import';
        const isUpdate = key === 'inbounds/update/1';
        const isAdd = key === 'inbounds/add';
        const isAttach = key === 'clients/bulkAttach';
        const isDetach = key === 'clients/bulkDetach';
        const isGroup = key === 'clients/groups/bulkAdd';
        const isConfirmedAction = [
          'inbounds/bulkDel',
          'inbounds/del/1',
          'inbounds/1/resetTraffic',
          'inbounds/1/delAllClients',
          'inbounds/resetAllTraffics',
        ].includes(key);
        if (isSwitch || isImport || isUpdate || isAdd || isAttach || isDetach || isGroup || isConfirmedAction) {
          posts.push({ key, body: request.postData() });
        }
        if (isUpdate) await new Promise((resolve) => setTimeout(resolve, 500));
        let success = true;
        let msg = '';
        if (isSwitch) success = switchSucceeds;
        if (isImport) {
          success = importSucceeds;
          if (!success) msg = '导入失败，请检查规则。';
        }
        if (isUpdate) {
          success = updateSucceeds;
          if (!success) msg = '保存失败，请稍后重试。';
        }
        if (isAdd) {
          const nodeId = new URLSearchParams(request.postData()).get('nodeId');
          success = exposeCloneTargets && nodeId === '7' ? nodeCloneSucceeds : addSucceeds;
          if (!success) msg = '创建失败，请稍后重试。';
        }
        if (isAttach) {
          success = attachSucceeds;
          if (!success) msg = '附加失败，请稍后重试。';
        }
        if (mutableInboundRecords && isImport && success) mutableInboundRecords = [records[1]];
        if (mutableInboundRecords && key === 'inbounds/bulkDel') {
          const { ids } = JSON.parse(request.postData());
          mutableInboundRecords = mutableInboundRecords.filter(({ id }) => !ids.includes(id));
        }
        const obj = key === 'inbounds/bulkDel' ? { deleted: 1, skipped: [] }
          : key === 'inbounds/list/slim' && mutableInboundRecords ? mutableInboundRecords
          : key === 'inbounds/list/slim' && exposeFilterTargets
          ? records.map((record) => record.id === 2 ? { ...record, nodeId: 7 } : record)
          : key === 'nodes/list' && exposeFilterTargets
          ? [7, 8, 9, 10].map((id) => ({ id, name: `演示节点 ${id}`, status: 'online' }))
          : key === 'setting/defaultSettings' && subscriptionsEnabled
          ? { subEnable: true, subURI: 'https://subscription.example.invalid/' }
          : key === 'nodes/list' && exposeCloneTargets
          ? [
              { id: 7, name: '演示节点', status: 'online', enable: true },
              { id: 8, name: '离线样例', status: 'offline', enable: true },
            ]
          : key === 'server/overviewResources' ? { ...fixtures['server/status'], cpu: cpuReading }
          : fixtures[key] ?? {};
        return route.fulfill({ json: { success, msg, obj } });
      }
      if (url.pathname.endsWith('/csrf-token')) {
        return route.fulfill({ json: { token: 'synthetic-preview-csrf' } });
      }
      return route.continue();
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.addCookies([{ name: 'lang', value: 'zh-CN', url: origin }]);
    await context.addInitScript((theme) => {
      localStorage.setItem('theme-mode', theme);
      const viewport = Object.assign(new EventTarget(), {
        height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1,
      });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.setPreviewViewport = (height, offsetTop = 0) => {
        viewport.height = height;
        viewport.offsetTop = offsetTop;
        viewport.dispatchEvent(new Event('resize'));
      };
      window.previewNativeEvents = [];
      window.TelegramWebviewProxy = {
        postEvent(event, data) {
          const native = window.TelegramGameProxy?.receiveEvent;
          window.previewNativeEvents.push([event, JSON.parse(data)]);
          if (event === 'web_app_request_fullscreen') native?.('fullscreen_changed', { is_fullscreen: true });
          if (event === 'web_app_request_safe_area') native?.('safe_area_changed', { top: 47, bottom: 34, left: 0, right: 0 });
          if (event === 'web_app_request_content_safe_area') native?.('content_safe_area_changed', { top: 49, bottom: 0, left: 0, right: 0 });
          if (event === 'web_app_request_viewport') native?.('viewport_changed', { height: 844, is_expanded: true, is_state_stable: true });
        },
      };
    }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin + '/panel/', { waitUntil: 'domcontentloaded' });
    const homeScroll = page.locator('.index-page .content-area');
    await homeScroll.locator('.ov-resource-summary').waitFor();
    const alertPink = 'rgb(245, 82, 125)';
    const offlineRed = 'rgb(239, 68, 68)';
    const interactionBlue = theme === 'dark' ? 'rgb(88, 166, 255)' : 'rgb(36, 94, 148)';
    const informationBlue = theme === 'dark' ? 'rgb(138, 170, 199)' : 'rgb(80, 106, 128)';
    const panelLink = await homeScroll.evaluate((scroll) => getComputedStyle(scroll).getPropertyValue('--ant-color-link').trim());
    assert.equal(panelLink, theme === 'dark' ? '#58a6ff' : '#245e94');
    const panelColors = await page.evaluate(() => {
      const appearance = getComputedStyle(document.documentElement);
      return ['--vi-selected', '--vi-focus'].map((name) => appearance.getPropertyValue(name).trim());
    });
    const panelSelection = theme === 'dark' ? '#58a6ff' : '#68418f';
    assert.deepEqual(panelColors, [panelSelection, panelSelection]);
    const cpuArc = homeScroll.locator('[data-resource="cpu"] .ov-gauge-progress');
    assert.equal(await cpuArc.evaluate((arc) => getComputedStyle(arc).stroke), 'rgb(22, 119, 255)');
    const initialCpuArc = await cpuArc.getAttribute('stroke-dasharray');
    const cpuReadingLabel = homeScroll.locator('[data-resource="cpu"] .ov-resource-gauge strong');
    cpuReading = 24.4;
    await cpuReadingLabel.filter({ hasText: /^24%$/ }).waitFor();
    assert.equal(await cpuReadingLabel.textContent(), '24%');
    assert.notEqual(await cpuArc.getAttribute('stroke-dasharray'), initialCpuArc);
    const memoryArc = homeScroll.locator('[data-resource="memory"][data-above-half] .ov-gauge-progress');
    assert.equal(await memoryArc.evaluate((arc) => getComputedStyle(arc).stroke), alertPink);
    const tcpSwatch = homeScroll.locator('.ov-conn-legend .ov-legend-label', { hasText: 'TCP' }).locator('.ov-swatch');
    assert.equal(await tcpSwatch.evaluate((swatch) => getComputedStyle(swatch).backgroundColor), alertPink);
    const udpSwatch = homeScroll.locator('.ov-conn-legend .ov-legend-label', { hasText: 'UDP' }).locator('.ov-swatch');
    const udpColor = await udpSwatch.evaluate((swatch) => getComputedStyle(swatch).backgroundColor);
    assert.notEqual(udpColor, 'rgba(0, 0, 0, 0)');
    const throughputLabels = homeScroll.locator('.ov-legend-label[data-direction]');
    assert.deepEqual(await throughputLabels.evaluateAll((labels) => labels.map((label) => label.dataset.direction)), ['download', 'upload']);
    assert.deepEqual(await throughputLabels.locator('.traffic-amount').evaluateAll((amounts) =>
      amounts.map((amount) => amount.dataset.direction)), ['download', 'upload']);
    const powerActions = homeScroll.locator('.ov-mobile-power-actions');
    await powerActions.click();
    const actionsDialog = page.getByRole('dialog', { name: /Xray/ });
    const offlineDot = actionsDialog.locator('.ov-state[data-state="stop"] .ov-state-dot');
    assert.equal(await offlineDot.evaluate((dot) => getComputedStyle(dot).color), offlineRed);
    await page.screenshot({ path: output + '/' + theme + '-home-alert-colors.png', animations: 'disabled' });
    await actionsDialog.getByRole('button', { name: '系统历史', exact: true }).click();
    await actionsDialog.waitFor({ state: 'hidden' });
    const history = page.getByRole('dialog', { name: /系统历史/ });
    await history.getByRole('tab', { name: '连接数', exact: true }).click();
    await history.getByText('活动连接 (TCP / UDP)', { exact: true }).waitFor();
    const historyLegend = history.locator('.sparkline-legend');
    const seriesColor = (name) => historyLegend.getByText(name).evaluate((item) => getComputedStyle(item).color);
    assert.equal(await seriesColor('TCP'), alertPink);
    assert.equal(await seriesColor('UDP'), udpColor);
    await page.screenshot({ path: output + '/' + theme + '-connection-history-colors.png', animations: 'disabled' });
    await history.getByRole('button', { name: '返回' }).click();
    await history.waitFor({ state: 'hidden' });
    await powerActions.click();
    await actionsDialog.getByRole('button', { name: '日志', exact: true }).click();
    await actionsDialog.waitFor({ state: 'hidden' });
    const logs = page.getByRole('dialog', { name: /日志/ });
    assert.equal(await logs.locator('.log-time').evaluate((stamp) => getComputedStyle(stamp).color), informationBlue);
    await page.screenshot({ path: output + '/' + theme + '-information-blue.png', animations: 'disabled' });
    await logs.getByRole('button', { name: '返回' }).click();
    await logs.waitFor({ state: 'hidden' });

    const docsPage = await context.newPage();
    await docsPage.goto(origin + '/panel/api-docs', { waitUntil: 'domcontentloaded' });
    const docs = docsPage.locator('.api-docs-page');
    const docsLink = docs.locator('.swagger-ui .info').getByRole('link', { name: 'Preview' });
    assert.equal(await docsLink.evaluate((link) => getComputedStyle(link).color), interactionBlue);
    const docsDelete = docs.locator('.opblock-delete .opblock-summary-method');
    assert.equal(await docsDelete.evaluate((chip) => getComputedStyle(chip).backgroundColor), 'rgb(249, 62, 62)');
    const docsTabs = docs.locator('.ant-tabs').filter({
      has: docsPage.getByRole('tab', { name: 'Vela Panel API', exact: true }),
    });
    const docsSelectedTab = docsTabs.locator('.ant-tabs-tab-active .ant-tabs-tab-btn');
    assert.equal(await docsSelectedTab.evaluate((tab) => getComputedStyle(tab).color),
      theme === 'dark' ? 'rgb(184, 138, 245)' : 'rgb(104, 65, 143)');
    assert.equal(await docs.evaluate((layout) => getComputedStyle(layout).getPropertyValue('--vi-selected').trim()), panelSelection);
    const libraryLink = await docsTabs.evaluate((tabs) => getComputedStyle(tabs).getPropertyValue('--ant-color-link').trim());
    assert.equal(libraryLink, theme === 'dark' ? '#1668dc' : '#1677ff');
    await docsPage.screenshot({ path: output + '/' + theme + '-api-docs-original-colors.png', animations: 'disabled' });
    await docsPage.close();
    const homeLayout = () => homeScroll.evaluate((scroll) => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      return {
        scrollTop: scroll.getBoundingClientRect().top,
        brandBottom: brand.getBoundingClientRect().bottom,
        contentTop: scroll.querySelector('.ov-page').getBoundingClientRect().top,
        topMask: getComputedStyle(brand, '::after').maskImage,
      };
    });
    const homeStart = await homeLayout();
    const homeGlass = await page.evaluate(() => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const navigation = document.querySelector('.vela-mobile-nav');
      const edge = getComputedStyle(document.querySelector('.vela-panel-surface'), '::after');
      const navStyle = getComputedStyle(navigation);
      return {
        topBlur: getComputedStyle(brand, '::before').backdropFilter,
        bottomBlur: navStyle.backdropFilter,
        bottomFill: navStyle.backgroundColor,
        bottomMask: edge.maskImage,
        edgeFill: edge.backgroundColor,
      };
    });
    await homeScroll.evaluate((scroll) => { scroll.scrollTop = 160; });
    const homeMoved = await homeLayout();
    assert.equal(homeMoved.contentTop, homeStart.contentTop - 160);
    assert.equal(homeMoved.brandBottom, homeStart.brandBottom);
    await page.goto(origin + '/panel/inbounds', { waitUntil: 'domcontentloaded' });
    const slideCaption = page.locator('.vela-slide-add[data-variant="inbound"] .vela-slide-add-label');
    assert.equal(await slideCaption.evaluate((label) => getComputedStyle(label).color), interactionBlue);
    const rows = page.locator('[data-inbound-id]');
    await rows.last().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const inboundSeparator = rows.first().locator('.vela-inline-divider');
    assert.equal(await inboundSeparator.textContent(), '·');
    assert.ok(await inboundSeparator.evaluate((separator) => {
      const dot = separator.getBoundingClientRect();
      const protocol = separator.previousElementSibling.getBoundingClientRect();
      const port = separator.nextElementSibling.getBoundingClientRect();
      return Math.abs(dot.left - protocol.right - 2) <= 1 && Math.abs(port.left - dot.right - 2) <= 1;
    }));
    const boxes = await page.locator('.vela-inbound-summary').evaluate((card) => {
      const rect = (element) => {
        const { x, y, width, height, bottom } = element.getBoundingClientRect();
        return { x, y, width, height, bottom };
      };
      return {
        down: rect(card.querySelector('[data-direction="download"]')),
        up: rect(card.querySelector('[data-direction="upload"]')),
        card: rect(card),
        search: rect(document.querySelector('.vela-inbound-phone-searchbar')),
        tools: rect(document.querySelector('.vela-inbound-phone-tools')),
        actions: rect(document.querySelector('.vela-inbound-phone-actions')),
        records: rect(document.querySelector('.vela-inbound-phone-records')),
        listHeader: rect(document.querySelector('.vela-inbound-phone-section')),
        searchButton: rect(document.querySelector('.vela-inbound-phone-search-toggle')),
        rows: Array.from(document.querySelectorAll('[data-inbound-id]'), rect),
        slider: rect(document.querySelector('.vela-slide-add[data-variant="inbound"]')),
      };
    });
    assert.equal(boxes.down.y, boxes.up.y);
    assert.ok(boxes.down.x < boxes.up.x);
    assert.ok(boxes.down.x + boxes.down.width <= boxes.up.x);
    assert.equal(boxes.tools.y - boxes.card.bottom, 12);
    assert.equal(boxes.tools.x, boxes.card.x);
    assert.equal(boxes.tools.width, boxes.card.width);
    assert.equal(boxes.listHeader.x, boxes.tools.x);
    assert.equal(boxes.actions.x - boxes.listHeader.x - boxes.listHeader.width, 12);
    assert.equal(boxes.actions.x + boxes.actions.width, boxes.tools.x + boxes.tools.width);
    assert.equal(boxes.listHeader.width, boxes.actions.width);
    assert.equal(boxes.actions.y, boxes.listHeader.y);
    assert.equal(boxes.listHeader.height, 52);
    assert.equal(boxes.searchButton.height, 44);
    assert.equal(boxes.actions.height, 52);
    assert.equal(await page.locator('.vela-inbound-phone-section .vela-inbound-phone-actions').count(), 0);
    assert.equal(boxes.search.height, 0);
    assert.equal(boxes.rows[0].y - boxes.tools.bottom, 12);
    assert.deepEqual(boxes.rows.map(({ height }) => height), [68, 68, 68]);
    assert.deepEqual(boxes.rows.slice(1).map(({ y }, index) => y - boxes.rows[index].bottom), [12, 12]);
    assert.equal(await rows.first().getByRole('button').count(), 1);
    assert.equal(boxes.slider.height, 80);
    assert.equal(await rows.count(), 3);
    const toolbarLabels = () => page.locator('.vela-inbound-phone-section h2, .vela-inbound-phone-actions')
      .evaluateAll((items) => items.map((item) => {
        const icon = item.firstElementChild;
        const text = item.lastElementChild;
        const iconBox = icon.getBoundingClientRect();
        const textBox = text.getBoundingClientRect();
        return {
          label: text.textContent,
          iconHidden: icon.getAttribute('aria-hidden'),
          iconWidth: iconBox.width,
          iconHeight: iconBox.height,
          gap: textBox.left - iconBox.right,
          center: iconBox.top + iconBox.height / 2,
          labelFits: text.scrollWidth <= text.clientWidth,
          color: getComputedStyle(icon).color,
        };
      }));
    const labels = await toolbarLabels();
    assert.deepEqual(labels.map(({ label }) => label), ['全部入站', '操作']);
    assert.deepEqual(labels.map(({ label, ...layout }) => layout), [0, 1].map(() => ({
      iconHidden: 'true', iconWidth: 16, iconHeight: 16, gap: 6,
      center: boxes.actions.y + boxes.actions.height / 2, labelFits: true, color: labels[0].color,
    })));
    await page.setViewportSize({ width: 320, height: 844 });
    assert.ok((await toolbarLabels()).every(({ labelFits }) => labelFits));
    await page.setViewportSize({ width: 390, height: 844 });
    console.log(theme, JSON.stringify(boxes));
    await page.screenshot({ path: output + '/' + theme + '-list.png', animations: 'disabled' });

    const search = page.locator('.vela-inbound-phone-searchbar input');
    const searchToggle = page.getByRole('button', { name: '搜索入站', exact: true });
    assert.equal(await search.count(), 0);
    assert.equal(await page.getByRole('button', { name: '选择', exact: true }).count(), 0);
    const listAnchors = () => page.evaluate(() => [
      document.querySelector('.vela-brand-header[data-panel]').getBoundingClientRect().top,
      document.querySelector('.vela-inbound-summary').getBoundingClientRect().top,
      document.querySelector('.vela-inbound-phone-section').getBoundingClientRect().top,
      document.querySelector('.vela-inbound-phone-actions').getBoundingClientRect().top,
      document.querySelector('.vela-inbound-phone-rows').getBoundingClientRect().top,
      document.querySelector('.inbounds-page .content-area').scrollTop,
    ]);
    const anchors = await listAnchors();
    await searchToggle.click();
    assert.equal(await search.evaluate((input) => input === document.activeElement), false);
    assert.deepEqual(await listAnchors(), anchors);
    await search.focus();
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard-anchored'));
    assert.deepEqual(await listAnchors(), anchors);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard-anchored'));
    await search.blur();
    await page.screenshot({ path: output + '/' + theme + '-list-search-open.png', animations: 'disabled' });
    await search.fill('备用');
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /备用线路/);
    await search.fill('没有匹配的入站');
    assert.equal(await rows.count(), 0);
    const recordList = page.locator('.vela-inbound-phone-records');
    assert.equal(await recordList.getByRole('status').textContent(), '没有匹配的入站');
    await search.fill('');
    assert.equal(await rows.count(), 3);

    await page.getByRole('button', { name: '入站操作', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/operations');
    const operationsEntry = await page.evaluate(() => window.history.state.key);
    await page.getByRole('button', { name: '批量管理', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/batch');
    await rows.first().locator('.vela-inbound-phone-name').click();
    assert.equal(await rows.first().getByRole('checkbox').isChecked(), true);
    const selectionColorsMatch = await page.locator('.vela-inbound-phone-rows').evaluate((list) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--vela-main-button)';
      probe.style.backgroundColor = 'var(--vela-main-ink)';
      list.append(probe);
      const expected = getComputedStyle(probe);
      const checked = list.querySelector('.ant-checkbox-checked');
      const mixed = list.querySelector('.ant-checkbox-indeterminate');
      const matches = getComputedStyle(checked).backgroundColor === expected.color &&
        getComputedStyle(checked, '::after').borderRightColor === expected.backgroundColor &&
        getComputedStyle(mixed, '::after').backgroundColor === expected.color;
      probe.remove();
      return matches;
    });
    assert.ok(selectionColorsMatch);
    const checkboxColumns = await recordList.locator('.vela-inbound-batch-choice').evaluateAll((choices) =>
      choices.map((choice) => {
        const mark = choice.querySelector('.ant-checkbox').getBoundingClientRect();
        const text = choice.querySelector('.vela-inbound-batch-title, .vela-inbound-phone-name-copy').getBoundingClientRect();
        const row = choice.getBoundingClientRect();
        return { mark: mark.x, text: text.x, height: row.height,
          center: Math.abs(mark.top + mark.height / 2 - row.top - row.height / 2) };
      }));
    assert.equal(checkboxColumns.length, 4);
    assert.ok(checkboxColumns.every(({ mark, text, height, center }) =>
      Math.abs(mark - checkboxColumns[0].mark) <= 0.5 && Math.abs(text - checkboxColumns[0].text) <= 0.5 &&
      height >= 44 && center <= 0.5), JSON.stringify(checkboxColumns));
    await page.screenshot({ path: output + '/' + theme + '-inbound-batch-alignment.png', animations: 'disabled' });
    const batchBar = page.locator('.vela-inbound-batch-bar');
    const bulkDelete = batchBar.getByRole('button', { name: '删除', exact: true });
    await search.fill('备用');
    assert.equal(await batchBar.getByRole('status').textContent(), '已选 0 项');
    assert.equal(await bulkDelete.isDisabled(), true);
    await rows.first().locator('.vela-inbound-phone-name').click();
    assert.equal(await batchBar.getByRole('status').textContent(), '已选 1 项');
    await bulkDelete.click();
    const bulkConfirmation = page.getByRole('dialog', { name: '删除 1 个入站？' });
    await bulkConfirmation.waitFor();
    assert.equal(await bulkConfirmation.locator('..').getAttribute('data-mode'), 'confirm');
    await page.screenshot({ path: output + '/' + theme + '-confirm-inbounds-bulkDel.png', animations: 'disabled' });
    assert.equal(posts.filter(({ key }) => key === 'inbounds/bulkDel').length, 0);
    await bulkConfirmation.getByRole('button', { name: '取消', exact: true }).click();
    await bulkConfirmation.waitFor({ state: 'hidden' });
    assert.equal(posts.filter(({ key }) => key === 'inbounds/bulkDel').length, 0);
    assert.equal(await rows.first().getByRole('checkbox').isChecked(), true);
    await bulkDelete.click();
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/inbounds/bulkDel')),
      bulkConfirmation.getByRole('button', { name: '删除', exact: true }).click(),
    ]);
    await bulkConfirmation.waitFor({ state: 'hidden' });
    assert.deepEqual(posts.filter(({ key }) => key === 'inbounds/bulkDel').map(({ body }) => JSON.parse(body)), [{ ids: [2] }]);
    assert.equal(await batchBar.getByRole('status').textContent(), '已选 0 项');
    await page.getByRole('button', { name: '关闭搜索' }).click();
    assert.equal(await search.count(), 0);
    assert.deepEqual(await listAnchors(), anchors);
    await batchBar.getByRole('button', { name: '返回', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/operations');
    assert.equal(await page.evaluate(() => window.history.state.key), operationsEntry);
    const returnedOperations = page.locator('.vela-inbound-subpage .vela-inbound-operations');
    await returnedOperations.getByRole('button', { name: '批量管理', exact: true }).waitFor();
    await page.screenshot({ path: output + '/' + theme + '-inbound-batch-returned-operations.png', animations: 'disabled' });
    await returnedOperations.getByRole('button', { name: '返回', exact: true }).click();
    await page.waitForURL('**/panel/inbounds');
    assert.equal(await rows.first().getByRole('switch').count(), 0);
    await rows.first().locator('.vela-inbound-phone-name').click();
    const firstSwitch = page.locator('.vela-inbound-row-enable').getByRole('switch');
    await firstSwitch.waitFor();
    assert.deepEqual(await firstSwitch.evaluate((button) => [button.offsetWidth, button.offsetHeight]), [44, 44]);
    const isEnabled = () => firstSwitch.getAttribute('aria-checked');
    assert.equal(await isEnabled(), 'true');
    const switchRequest = (response) => response.url().endsWith('/inbounds/setEnable/1');
    await Promise.all([page.waitForResponse(switchRequest), firstSwitch.click()]);
    await page.waitForFunction(() => document.querySelector('.vela-inbound-row-enable [role="switch"]:enabled')?.getAttribute('aria-checked') === 'true');
    switchSucceeds = true;
    await Promise.all([page.waitForResponse(switchRequest), firstSwitch.click()]);
    await page.waitForFunction(() => document.querySelector('.vela-inbound-row-enable [role="switch"]:enabled')?.getAttribute('aria-checked') === 'false');
    assert.equal(posts.filter((post) => post.key === 'inbounds/setEnable/1').length, 2);
    await page.locator('.vela-inbound-row-actions .vela-mobile-panel-back').click();
    await page.waitForURL('**/panel/inbounds');
    await rows.first().getByText('关闭', { exact: true }).waitFor();

    await rows.first().locator('.vela-inbound-phone-name').click();
    await page.getByRole('button', { name: '修改入站', exact: true }).click();
    const editor = page.locator('.vela-inbound-settings');
    await editor.waitFor();
    const sections = editor.locator('nav button');
    assert.equal(await sections.count(), 6);
    await page.waitForURL('**/panel/inbounds/1/edit');
    assert.equal(await editor.getAttribute('role'), null);
    assert.equal(await editor.locator('.vela-mobile-panel-footer, .vela-inbound-app-sections').count(), 0);
    assert.equal(await page.locator('.inbounds-page').isVisible(), false);
    const editBack = editor.locator('.vela-inbound-settings-back');
    const editSave = editor.locator('.vela-inbound-settings-save');
    const validation = editor.locator('[data-inbound-validation]');
    const editControls = await editSave.evaluate((button) => {
      const style = getComputedStyle(button);
      const { width, height } = button.getBoundingClientRect();
      return [style.backgroundColor, style.fontSize, width, height];
    });
    assert.deepEqual(editControls, ['rgba(0, 0, 0, 0)', '15px', 44, 44]);
    assert.equal(await editor.locator('header button').count(), 0);
    const clearance = await page.evaluate(() => {
      const brand = document.querySelector('.vela-brand-header[data-panel]').getBoundingClientRect();
      const header = document.querySelector('.vela-inbound-flow-heading').getBoundingClientRect();
      return header.top - brand.bottom;
    });
    assert.ok(clearance >= 0 && clearance <= 8, 'the edit header starts below the Vela brand');
    const footerActions = await editor.locator('footer').evaluate((footer) => ({
      labels: Array.from(footer.querySelectorAll('button'), (button) => button.innerText.trim()),
      centers: Array.from(footer.querySelectorAll('button'), (button) => {
        const { top, height } = button.getBoundingClientRect();
        return top + height / 2;
      }),
    }));
    assert.deepEqual(footerActions.labels, ['返回', '保存']);
    assert.equal(footerActions.centers[0], footerActions.centers[1]);
    assert.equal(await page.evaluate(() => window.previewNativeEvents.some(([event, data]) =>
      ['web_app_setup_main_button', 'web_app_setup_back_button'].includes(event) && data.is_visible)), false);
    const editDirectory = await sections.evaluateAll((buttons) => buttons.map((button) => {
      const { top, bottom, height } = button.getBoundingClientRect();
      return { top, bottom, height, size: getComputedStyle(button).fontSize, icons: button.querySelectorAll('svg').length };
    }));
    assert.deepEqual(editDirectory.map(({ height, size, icons }) => [height, size, icons]),
      Array.from({ length: 6 }, () => [52, '17px', 2]));
    assert.ok(editDirectory.slice(1).every(({ top }, index) => top - editDirectory[index].bottom === 12));
    await page.screenshot({ path: output + '/' + theme + '-editor.png', animations: 'disabled' });

    const baseHeading = await sections.first().textContent();
    await sections.first().click();
    await page.waitForURL('**/panel/inbounds/1/edit/basic');
    const basicDirectory = editor.locator('.vela-basic-directory:visible');
    const basicLink = (key) => basicDirectory.locator(`[data-basic-link="${key}"]`);
    const basicDetail = (key) => editor.locator(`[data-basic-detail="${key}"]:visible`);
    const basicInline = async (key) => {
      assert.equal(await basicLink(key).count(), 0);
      await basicDetail(key).waitFor();
      assert.equal(await basicDetail(key).getAttribute('data-basic-inline'), 'true');
      assert.equal(new URL(page.url()).searchParams.has('field'), false);
    };
    const backToBasic = async (button = editBack) => {
      await button.click();
      await basicDirectory.waitFor();
      assert.equal(new URL(page.url()).searchParams.has('field'), false);
    };
    const finishBasic = () => backToBasic(editSave);
    const openBasicDetail = async (key) => {
      await basicLink(key).click();
      await basicDetail(key).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('field'), key);
      assert.equal(await basicDirectory.isVisible(), false);
      assert.equal(await editor.locator('[data-basic-detail]:visible').count(), 1);
      assert.equal(await basicDetail(key).locator('.ant-form-item, .ant-switch, .ant-drawer, .ant-select').count(), 0);
    };
    const basicScroll = editor.locator('.vela-inbound-settings-scroll');
    const basicLayout = () => editor.evaluate((settings) => {
      const body = settings.querySelector('.vela-inbound-settings-scroll');
      const heading = body.querySelector('.vela-inbound-flow-heading');
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const footer = settings.querySelector('footer');
      const cards = Array.from(body.querySelectorAll('.vela-basic-directory > :not([hidden])'),
        (card) => card.getBoundingClientRect());
      return {
        scrollTop: body.getBoundingClientRect().top,
        brandBottom: brand.getBoundingClientRect().bottom,
        contentTop: heading.getBoundingClientRect().top,
        topMask: getComputedStyle(brand, '::after').maskImage,
        oldHeaderCount: settings.querySelectorAll('.vela-inbound-settings-header').length,
        glass: {
          topBlur: getComputedStyle(brand, '::before').backdropFilter,
          bottomBlur: getComputedStyle(footer).backdropFilter,
          bottomFill: getComputedStyle(footer).backgroundColor,
          bottomMask: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').maskImage,
          edgeFill: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').backgroundColor,
        },
        edgeVisible: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').display !== 'none',
        footerTop: footer.getBoundingClientRect().top,
        bodyBottom: body.getBoundingClientRect().bottom,
        gaps: cards.slice(1).map((card, index) => card.top - cards[index].bottom),
      };
    });
    const basicStart = await basicLayout();
    assert.deepEqual(
      { scrollTop: basicStart.scrollTop, brandBottom: basicStart.brandBottom, contentTop: basicStart.contentTop, topMask: basicStart.topMask },
      { ...homeStart, scrollTop: homeStart.brandBottom },
    );
    assert.equal(basicStart.oldHeaderCount, 0);
    assert.deepEqual(basicStart.glass, homeGlass);
    assert.match(basicStart.glass.bottomMask, /linear-gradient/);
    assert.ok(basicStart.footerTop + 44 <= basicStart.bodyBottom);
    const reducedGlass = await context.newCDPSession(page);
    const motionAndColor = [
      { name: 'prefers-reduced-motion', value: 'reduce' },
      { name: 'prefers-color-scheme', value: theme },
    ];
    await reducedGlass.send('Emulation.setEmulatedMedia', {
      features: [...motionAndColor, { name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    const opaque = await basicLayout();
    assert.equal(opaque.glass.bottomBlur, 'none');
    assert.equal(opaque.edgeVisible, false);
    assert.ok(opaque.footerTop + 44 <= opaque.bodyBottom);
    await reducedGlass.send('Emulation.setEmulatedMedia', { features: motionAndColor });
    await reducedGlass.detach();
    assert.ok(basicStart.gaps.length >= 6);
    assert.ok(basicStart.gaps.every((gap) => gap === 12), JSON.stringify(basicStart.gaps));
    assert.equal(await editor.locator('[data-basic-inline]:visible').count(), 5);
    const basicRows = await basicDirectory.locator('[data-basic-link]').evaluateAll((buttons) => buttons.map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      const [icon, text, arrow] = button.children;
      const [title, value] = text.children;
      const center = (element) => {
        const rect = element.getBoundingClientRect();
        return rect.top + rect.height / 2 - y;
      };
      return {
        width, height,
        titleSize: getComputedStyle(title).fontSize,
        valueSize: getComputedStyle(value).fontSize,
        textStart: text.getBoundingClientRect().left - x,
        iconStart: icon.getBoundingClientRect().left - x,
        iconCenter: center(icon),
        arrowCenter: center(arrow),
        arrowEnd: x + width - arrow.getBoundingClientRect().right,
        textGap: value.getBoundingClientRect().top - title.getBoundingClientRect().bottom,
      };
    }));
    assert.deepEqual(basicRows, basicRows.map(() => basicRows[0]), JSON.stringify(basicRows));
    assert.equal(basicRows[0].height, 68);
    assert.equal(basicRows[0].titleSize, '17px');
    assert.equal(basicRows[0].valueSize, '15px');
    assert.equal(basicRows[0].textGap, 3);
    assert.equal(basicRows[0].iconCenter, 34);
    assert.equal(basicRows[0].arrowCenter, 34);
    console.log(theme, 'Vela basic directory row', JSON.stringify(basicRows[0]));
    await page.screenshot({ path: output + '/' + theme + '-basic-directory.png', animations: 'disabled' });
    const remark = editor.getByRole('textbox', { name: '备注' });
    await basicInline('remark');
    await remark.fill('中文草稿');
    await remark.blur();
    assert.equal(await remark.evaluate((input) => getComputedStyle(input).fontSize), '16px');
    assert.ok((await remark.boundingBox()).height >= 44);
    assert.equal(await remark.inputValue(), '中文草稿');
    const touchInput = await context.newCDPSession(page);
    const swipe = async (surface, dx, dy) => {
      const box = await surface.boundingBox();
      assert.ok(box);
      const start = { x: dx < 0 ? 345 : 16, y: Math.round(box.y + 195) };
      await touchInput.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      for (const part of [0.2, 0.5, 1]) {
        await touchInput.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: start.x + dx * part, y: start.y + dy * part }],
        });
      }
      await touchInput.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(basicScroll, 36, 0);
    await page.waitForFunction(() => !document.querySelector('.vela-inbound-settings-scroll').style.translate);
    assert.equal(await editor.locator('h1').textContent(), baseHeading);
    assert.equal(await remark.inputValue(), '中文草稿');
    await swipe(basicScroll, -110, 3);
    await swipe(basicScroll, -20, 110);
    assert.equal(await editor.locator('h1').textContent(), baseHeading);
    // Chromium can keep processing the native vertical swipe after touchend.
    await page.waitForTimeout(250);
    await swipe(basicScroll, 185, 3);
    await page.waitForURL('**/panel/inbounds/1/edit');
    for (const section of await sections.all()) {
      await section.click();
      assert.equal(await editor.locator('.vela-inbound-app-fields:visible').count(), 1);
      assert.equal(await editor.locator('nav:visible').count(), 0);
      await editBack.click();
      await sections.first().waitFor();
    }
    await sections.first().click();
    assert.equal(await remark.inputValue(), '中文草稿');
    await basicInline('listen');
    await page.screenshot({ path: output + '/' + theme + '-basic-listen-inline.png', animations: 'disabled' });
    const port = editor.getByRole('spinbutton', { name: '端口', exact: true });
    await port.evaluate((input) => input.focus({ preventScroll: true }));
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => {
      const layer = document.querySelector('html[data-vela-keyboard] .vela-inbound-settings');
      const input = document.activeElement;
      if (!layer || !input?.matches('input')) return false;
      const body = layer.querySelector('.vela-inbound-settings-scroll').getBoundingClientRect();
      const field = input.getBoundingClientRect();
      const action = layer.querySelector('.vela-inbound-settings-save').getBoundingClientRect();
      const brand = document.querySelector('.vela-brand-header[data-panel]').getBoundingClientRect();
      const footer = layer.querySelector('footer');
      return field.top >= Math.max(brand.bottom, body.top) && field.bottom <= body.bottom &&
        body.bottom <= action.top && action.bottom <= 451 && getComputedStyle(footer).backdropFilter === 'none';
    });
    await page.screenshot({ path: output + '/' + theme + '-keyboard.png', animations: 'disabled' });

    await editor.locator('.vela-inbound-settings-scroll').evaluate((scroll) => {
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    });
    await page.evaluate(() => window.setPreviewViewport(428, 20));
    await page.waitForTimeout(200);
    assert.equal(await editor.locator('.vela-inbound-settings-scroll').evaluate((scroll) => scroll.scrollTop), 0);

    await editBack.click();
    assert.equal(await basicDetail('listen').isVisible(), true);
    assert.equal(await port.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await basicInline('listen');
    assert.equal(await remark.inputValue(), '中文草稿');
    await basicInline('remark');
    await remark.focus();
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await editSave.click();
    assert.equal(await remark.evaluate((input) => input === document.activeElement), false);
    assert.equal(posts.filter((post) => post.key === 'inbounds/update/1').length, 0);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));

    assert.equal(await basicDetail('remark').isVisible(), true);

    const editorPositions = () => page.evaluate(() => Object.fromEntries([
      '.vela-brand-header[data-panel]',
      '.vela-inbound-flow-heading',
      '.vela-inbound-flow-heading h1',
      '.vela-inbound-settings-save',
      '.vela-inbound-settings-scroll',
      '.vela-basic-directory > button',
    ].map((selector) => {
      const item = document.querySelector(selector);
      const { top, left, width, height } = item.getBoundingClientRect();
      return [selector, [top, left, width, height, item.scrollTop]];
    })));
    await page.screenshot({ path: output + '/' + theme + '-before-save.png', animations: 'disabled' });
    const scroll = editor.locator('.vela-inbound-settings-scroll');
    await scroll.evaluate((element) => { element.scrollTop = 72; });
    const beforeFailure = await editorPositions();
    const editRequest = (response) => response.url().endsWith('/inbounds/update/1');
    const failedUpdate = page.waitForResponse(editRequest);
    await editSave.click();
    await editSave.and(page.locator('[aria-busy="true"]')).waitFor();
    assert.equal(await editSave.isDisabled(), true);
    await editSave.evaluate((button) => button.click());
    await failedUpdate;
    await editSave.getByText('保存', { exact: true }).waitFor();
    const saveError = page.getByRole('dialog', { name: '入站保存失败', exact: true });
    await saveError.getByText('保存失败，请稍后重试。', { exact: true }).waitFor();
    const errorIcon = saveError.locator('.vela-inbound-failure-message > .anticon');
    assert.equal(await errorIcon.evaluate((icon) => getComputedStyle(icon).color), alertPink);
    assert.equal(await page.locator('.ant-modal-confirm-error').count(), 0);
    const dialogOffset = await saveError.evaluate((dialog) => {
      const card = dialog.getBoundingClientRect();
      const layer = dialog.parentElement;
      const safeArea = layer.getBoundingClientRect();
      const style = getComputedStyle(layer);
      return card.top + card.height / 2 -
        (safeArea.top + safeArea.height / 2 + (parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / 2);
    });
    assert.ok(Math.abs(dialogOffset) <= 1, JSON.stringify(dialogOffset));
    assert.deepEqual(await editorPositions(), beforeFailure, 'save errors keep the layout and scroll position');
    assert.equal(await page.locator('.ant-message-notice').count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-save-error.png' });
    await saveError.getByRole('button', { name: '关闭', exact: true }).click();
    await saveError.waitFor({ state: 'hidden' });
    assert.deepEqual(await editorPositions(), beforeFailure, 'dismissing the save dialog keeps the editor position');
    const rejectedEdits = posts.filter((post) => post.key === 'inbounds/update/1');
    assert.equal(rejectedEdits.length, 1);
    const rejectedBody = new URLSearchParams(rejectedEdits[0].body);
    assert.equal(rejectedBody.get('remark'), '中文草稿');
    assert.deepEqual(JSON.parse(rejectedBody.get('sniffing')), { enabled: false });
    assert.equal(await remark.inputValue(), '中文草稿');
    updateSucceeds = true;
    await Promise.all([page.waitForResponse(editRequest), editSave.click()]);
    await editor.waitFor({ state: 'hidden' });
    await page.waitForURL('**/panel/inbounds/actions/record-actions?id=1');
    await page.locator('.vela-inbound-row-actions .vela-mobile-panel-back').click();
    await page.waitForURL('**/panel/inbounds');
    assert.equal(await page.evaluate(() => window.previewNativeEvents.some(([event, data]) =>
      ['web_app_setup_main_button', 'web_app_setup_back_button'].includes(event) && data.is_visible)), false);

    const taskSurface = page.locator('.vela-inbound-subpage .vela-mobile-panel-page');
    const taskBack = taskSurface.locator('.vela-mobile-panel-back');
    const taskGlass = () => taskSurface.evaluate((surface) => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const edge = getComputedStyle(document.querySelector('.vela-panel-surface'), '::after');
      const scroll = surface.querySelector('.vela-mobile-panel-scroll');
      const footer = surface.querySelector('.vela-mobile-panel-footer');
      const bar = footer && getComputedStyle(footer);
      const bottomFade = edge;
      return {
        topBlur: getComputedStyle(brand, '::before').backdropFilter,
        topDisplay: getComputedStyle(brand, '::before').display,
        topMask: getComputedStyle(brand, '::after').maskImage,
        bottomBlur: bar?.backdropFilter ?? null,
        bottomFill: bar?.backgroundColor ?? null,
        bottomMask: bottomFade.maskImage,
        edgeFill: bottomFade.backgroundColor,
        globalEdge: edge.display !== 'none' && !['none', 'normal'].includes(edge.content),
        underFooter: footer && (scroll.getBoundingClientRect().bottom - footer.getBoundingClientRect().top),
      };
    });
    const assertTaskGlass = async () => {
      const { topDisplay, topMask, globalEdge, underFooter, ...glass } = await taskGlass();
      assert.notEqual(topDisplay, 'none');
      assert.equal(topMask, homeStart.topMask);
      if (underFooter !== null) {
        assert.deepEqual(glass, homeGlass);
        assert.equal(globalEdge, true);
        assert.ok(underFooter >= 44);
      } else {
        assert.equal(glass.topBlur, homeGlass.topBlur);
        assert.equal(glass.bottomMask, homeGlass.bottomMask);
        assert.equal(glass.edgeFill, homeGlass.edgeFill);
        assert.equal(globalEdge, true);
      }
    };
    const openTask = async (name) => {
      await page.waitForURL(`**/panel/inbounds/actions/${name}`);
      await taskSurface.waitFor();
      assert.equal(await taskSurface.getByRole('dialog').count(), 0);
      assert.equal(await page.locator('.inbounds-page').isVisible(), false);
      await assertTaskGlass();
    };
    const closeTask = async () => {
      for (let depth = 0; depth < 4 && new URL(page.url()).pathname !== '/panel/inbounds'; depth++) {
        const current = page.url();
        await taskBack.click();
        await page.waitForURL((url) => url.href !== current);
      }
      await page.waitForURL('**/panel/inbounds');
    };
    const dismissFailure = async (text) => {
      const dialog = page.getByRole('dialog').filter({ hasText: text });
      await dialog.getByRole('button', { name: '确定' }).click();
      await dialog.waitFor({ state: 'hidden' });
    };

    const operations = page.locator('.vela-inbound-operations:not(.vela-inbound-row-actions)');
    const rowAppearance = (row) => row.evaluate((button) => {
      const { backgroundColor, borderRadius } = getComputedStyle(button.parentElement);
      const { height } = button.getBoundingClientRect();
      const { color, fontSize, lineHeight } = getComputedStyle(button);
      return { height, color, fontSize, lineHeight, backgroundColor, borderRadius };
    });
    const openOperations = async () => {
      if (await operations.isVisible()) return;
      await page.getByRole('button', { name: '入站操作', exact: true }).click();
      await openTask('operations');
      assert.equal(await page.locator('.vela-action-sheet, .ant-dropdown').count(), 0);
    };
    await openOperations();
    const globalGroups = operations.locator('.vela-inbound-operation-links');
    assert.deepEqual(await globalGroups.evaluateAll((groups) => groups.map((group) =>
      Array.from(group.querySelectorAll('button'), (button) => button.textContent.trim())
    )), [
      ['批量管理', '导入入站规则'],
      subscriptionsEnabled ? ['连接链接', '订阅链接'] : ['连接链接'],
      ['重置所有入站流量'],
    ]);
    const importRow = operations.getByRole('button', { name: '导入入站规则', exact: true });
    const operationAppearance = await rowAppearance(importRow);
    assert.equal(operationAppearance.height, 52);
    assert.equal(operationAppearance.fontSize, '17px');
    assert.equal(operationAppearance.borderRadius, '18px');
    await page.screenshot({ path: output + '/' + theme + '-inbound-operations.png', animations: 'disabled' });
    await importRow.click();
    await openTask('import');
    const taskReducedGlass = await context.newCDPSession(page);
    await taskReducedGlass.send('Emulation.setEmulatedMedia', {
      features: [...motionAndColor, { name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    const opaqueTask = await taskGlass();
    assert.equal(opaqueTask.topDisplay, 'none');
    assert.equal(opaqueTask.bottomBlur, 'none');
    assert.equal(opaqueTask.globalEdge, false);
    assert.ok(opaqueTask.underFooter >= 44);
    await taskReducedGlass.send('Emulation.setEmulatedMedia', { features: motionAndColor });
    await taskReducedGlass.detach();
    const json = taskSurface.locator('textarea');
    const textFieldAppearance = (field) => field.evaluate((area) => {
      const { width, height } = area.getBoundingClientRect();
      const { backgroundColor, borderRadius, fontSize, lineHeight, padding } = getComputedStyle(area);
      return { width, height, backgroundColor, borderRadius, fontSize, lineHeight, padding };
    });
    const importAppearance = await textFieldAppearance(json);
    await json.fill('{"remark":"中文草稿"}');
    await taskSurface.getByRole('button', { name: '导入', exact: true }).and(page.locator(':enabled')).waitFor();
    const footerLabels = await taskSurface.locator('footer > button').evaluateAll(async (buttons) => {
      await Promise.allSettled(buttons.flatMap((button) => button.getAnimations().map((animation) => animation.finished)));
      return buttons.map((button) => {
        const { fontFamily, fontSize, fontWeight, lineHeight, color } = getComputedStyle(button);
        return [fontFamily, fontSize, fontWeight, lineHeight, color, button.offsetHeight];
      });
    });
    assert.equal(footerLabels.length, 2);
    assert.deepEqual(footerLabels[0], footerLabels[1]);
    assert.deepEqual(footerLabels[0].slice(1, 4), ['15px', '600', '18.75px']);
    assert.ok(footerLabels[0][5] >= 44);
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    const keyboardTask = await taskGlass();
    assert.equal(keyboardTask.bottomBlur, 'none');
    assert.equal(keyboardTask.globalEdge, false);
    assert.ok(keyboardTask.underFooter <= 0);
    await taskBack.click();
    assert.equal(await json.inputValue(), '{"remark":"中文草稿"}');
    assert.equal(await json.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await assertTaskGlass();
    await page.screenshot({ path: output + '/' + theme + '-import.png', animations: 'disabled' });
    const importRequest = (response) => response.url().endsWith('/inbounds/import');
    await Promise.all([
      page.waitForResponse(importRequest),
      taskSurface.getByRole('button', { name: '导入', exact: true }).click(),
    ]);
    await dismissFailure('导入失败，请检查规则。');
    const importBody = new URLSearchParams(posts.find((post) => post.key === 'inbounds/import').body);
    assert.equal(importBody.get('data'), '{"remark":"中文草稿"}');
    assert.equal(await json.inputValue(), '{"remark":"中文草稿"}');
    const correctedImport = JSON.stringify(records[1]);
    await json.fill(correctedImport);
    await json.blur();
    importSucceeds = true;
    await Promise.all([
      page.waitForResponse(importRequest),
      taskSurface.getByRole('button', { name: '导入', exact: true }).click(),
    ]);
    await page.waitForURL('**/panel/inbounds/actions/operations');
    await closeTask();
    const retriedImport = new URLSearchParams(posts.findLast((post) => post.key === 'inbounds/import').body);
    assert.equal(retriedImport.get('data'), correctedImport);

    const rowActions = page.locator('.vela-inbound-row-actions');
    const rowCard = (row = 0) => rows.nth(row).locator('.vela-inbound-phone-name');
    const openRowActions = async (row = 0) => {
      if (await taskSurface.isVisible()) await closeTask();
      const recordId = String(row + 1);
      assert.equal(await rows.nth(row).getAttribute('data-inbound-id'), recordId);
      assert.equal(await rowCard(row).getByText(new RegExp('^#?' + recordId + ' ·$')).count(), 0);
      await rowCard(row).click();
      await page.waitForURL(`**/panel/inbounds/actions/record-actions?id=${row + 1}`);
      await rowActions.waitFor();
      assert.equal(await rowActions.getAttribute('data-mode'), 'page');
      assert.equal(await page.locator('.vela-action-sheet, .ant-dropdown').count(), 0);
      assert.equal(await page.locator('.inbounds-page').isVisible(), false);
      await assertTaskGlass();
    };
    const selectAction = async (name, row = 0) => {
      await openRowActions(row);
      const share = ['导出入站规则', '连接链接', '订阅链接'].includes(name);
      const users = ['附加用户到…', '附加现有用户…', '分离用户', '将用户添加到分组…', '删除所有用户'].includes(name);
      if (share || users) {
        await rowActions.getByRole('button', {
          name: share ? '分享与导出' : '入站用户', exact: true,
        }).click();
      } else if (name === '重置流量') {
        await rowActions.getByRole('button', { name: '流量', exact: true }).click();
      }
      await taskSurface.getByRole('button', { name, exact: true }).click();
    };
    await openRowActions();
    const inboundHeading = rowActions.getByRole('heading', { level: 1 });
    assert.equal(await inboundHeading.locator('strong').textContent(), '日常使用');
    assert.equal(await inboundHeading.locator('small').textContent(), `${records[0].protocol.toUpperCase()}·${records[0].port}`);
    const headingAlignment = await inboundHeading.evaluate((heading) => {
      const title = heading.querySelector('strong').getBoundingClientRect();
      const protocol = heading.querySelector('small').getBoundingClientRect();
      return Math.abs(title.left - protocol.left);
    });
    assert.ok(headingAlignment < 1);
    assert.deepEqual(await rowAppearance(rowActions.getByRole('button', { name: '修改入站', exact: true })), operationAppearance);
    const rowActionSizes = await rowActions.evaluate((surface) => {
      const groups = Array.from(surface.querySelectorAll('.vela-inbound-operation-links'));
      const [normal, danger] = groups.map((group) => group.getBoundingClientRect());
      const buttons = groups.flatMap((group) => Array.from(group.querySelectorAll(':scope > button')));
      return {
        sides: [normal.left, 390 - normal.right, danger.left, 390 - danger.right],
        gap: danger.top - normal.bottom,
        rows: [...new Set(buttons.map((button) => button.getBoundingClientRect().height))],
        sizes: [...new Set(buttons.map((button) => getComputedStyle(button).fontSize))],
      };
    });
    assert.deepEqual(rowActionSizes.sides, [12, 12, 12, 12]);
    assert.ok(rowActionSizes.gap >= 12);
    assert.deepEqual(rowActionSizes.rows, [52]);
    assert.deepEqual(rowActionSizes.sizes, ['17px']);
    const deleteRow = rowActions.getByRole('button', { name: '删除此入站', exact: true });
    assert.ok(await deleteRow.evaluate((button) => {
      const page = button.closest('.vela-mobile-panel-pane');
      const scroller = page.querySelector('.vela-mobile-panel-scroll');
      const footer = page.querySelector('footer');
      const bounds = button.getBoundingClientRect();
      return scroller.scrollTop === 0 && bounds.bottom <= footer.getBoundingClientRect().top;
    }), 'the single-inbound delete is visible on the first detail screen');
    await page.screenshot({ path: output + '/' + theme + '-row-actions.png', animations: 'disabled' });
    const lastActionClearance = await rowActions.evaluate((surface) => {
      const scroll = surface.querySelector('.vela-mobile-panel-scroll');
      scroll.scrollTop = scroll.scrollHeight;
      const last = surface.querySelector('.vela-inbound-operation-group:last-child button:last-child');
      const edge = getComputedStyle(document.querySelector('.vela-panel-surface'), '::after');
      return window.innerHeight - Number.parseFloat(edge.height) - last.getBoundingClientRect().bottom;
    });
    assert.ok(lastActionClearance >= 12, `last row clears the bottom fade by ${lastActionClearance}px`);
    await page.screenshot({ path: output + '/' + theme + '-row-actions-bottom.png', animations: 'disabled' });
    await closeTask();
    await selectAction('修改入站');
    await page.waitForURL('**/panel/inbounds/1/edit');
    await editBack.click();
    await page.waitForURL('**/panel/inbounds/actions/record-actions?id=1');
    const cloneRequests = posts.filter(({ key }) => key === 'inbounds/add').length;
    await selectAction('克隆');
    const clone = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: '克隆', exact: true }) });
    await clone.waitFor();
    const confirmationLayout = await clone.evaluate((panel) => {
      const { top, bottom, width, height } = panel.getBoundingClientRect();
      const actions = Array.from(panel.querySelectorAll('footer button'), (button) => {
        const rect = button.getBoundingClientRect();
        return [rect.width, rect.height, getComputedStyle(button).borderRadius];
      });
      return { mode: panel.parentElement.dataset.mode, width, height, top, bottom, actions,
        headerButtons: panel.querySelectorAll('header button').length };
    });
    assert.equal(confirmationLayout.mode, 'confirm');
    assert.equal(confirmationLayout.headerButtons, 0);
    assert.ok(confirmationLayout.width < 390 && confirmationLayout.top > 250 && confirmationLayout.bottom < 600);
    assert.deepEqual(confirmationLayout.actions[0], confirmationLayout.actions[1]);
    assert.ok(confirmationLayout.actions[0][1] >= 44);
    await page.screenshot({ path: output + '/' + theme + '-clone-confirm.png', animations: 'disabled' });
    await clone.getByRole('button', { name: '取消', exact: true }).click();
    await clone.waitFor({ state: 'hidden' });
    await page.waitForURL('**/panel/inbounds/actions/record-actions?id=1');
    assert.equal(posts.filter(({ key }) => key === 'inbounds/add').length, cloneRequests);
    await rowActions.getByRole('button', { name: '克隆', exact: true }).click();
    await clone.waitFor();
    await page.keyboard.press('Escape');
    await clone.waitFor({ state: 'hidden' });
    assert.equal(posts.filter(({ key }) => key === 'inbounds/add').length, cloneRequests);

    const dismissOrConfirm = async ({ action, label, path, general = false }) => {
      const openConfirmation = async () => {
        if (general) {
          await openOperations();
          await operations.getByRole('button', { name: action, exact: true }).click();
        } else {
          await selectAction(action);
        }
      };
      await openConfirmation();
      const dialog = page.getByRole('dialog').filter({
        has: page.getByRole('button', { name: label, exact: true }),
      });
      await dialog.waitFor();
      assert.equal(await dialog.locator('..').getAttribute('data-mode'), 'confirm');
      if (action === '删除此入站') {
        assert.match(await dialog.getByRole('heading').innerText(), /日常使用/);
        assert.equal(await dialog.getByRole('button', { name: '删除', exact: true })
          .evaluate((button) => getComputedStyle(button).color), alertPink);
      }
      const confirmationName = path.split('/').join('-');
      await page.screenshot({ path: output + '/' + theme + '-confirm-' + confirmationName + '.png', animations: 'disabled' });
      assert.equal(posts.some((post) => post.key === path), false);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(posts.some((post) => post.key === path), false);
      await openConfirmation();
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/' + path)),
        dialog.getByRole('button', { name: label, exact: true }).click(),
      ]);
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(posts.filter((post) => post.key === path).length, 1);
    };
    await dismissOrConfirm({ action: '重置流量', label: '重置', path: 'inbounds/1/resetTraffic' });
    await closeTask();
    await dismissOrConfirm({ action: '重置所有入站流量', label: '重置', path: 'inbounds/resetAllTraffics', general: true });
    await closeTask();
    await dismissOrConfirm({ action: '删除所有用户', label: '删除', path: 'inbounds/1/delAllClients' });
    await dismissOrConfirm({ action: '删除此入站', label: '删除', path: 'inbounds/del/1' });
    await page.waitForURL('**/panel/inbounds');

    await selectAction('流量');
    await openTask('stats');
    await taskSurface.getByText('4100', { exact: true }).waitFor();
    assert.equal(await taskSurface.locator('.vela-traffic-live').getByText('实时', { exact: true }).count(), 2);
    const stats = await taskSurface.locator('.vela-inbound-stats').evaluate((card) => {
      const down = card.querySelector('[data-direction="download"]').getBoundingClientRect();
      const up = card.querySelector('[data-direction="upload"]').getBoundingClientRect();
      const row = card.querySelector('.stat-row').getBoundingClientRect();
      const label = getComputedStyle(card.querySelector('.stat-label'));
      const brand = document.querySelector('.vela-brand-header[data-panel]').getBoundingClientRect();
      const heading = card.closest('.vela-mobile-panel-pane').querySelector('.vela-mobile-panel-heading');
      const header = heading.getBoundingClientRect();
      const title = heading.querySelector('h1').getBoundingClientRect();
      const back = card.closest('.vela-mobile-panel-pane').querySelector('footer .vela-mobile-panel-back').getBoundingClientRect();
      const [left, right] = card.querySelectorAll('.vela-traffic-breakdown > div');
      const [leftRate, rightRate] = Array.from(card.querySelectorAll('.vela-traffic-live'), (rate) => rate.getBoundingClientRect());
      const alignedRates = Math.abs(leftRate.width - rightRate.width) <= 1 && Math.abs(leftRate.top - rightRate.top) <= 1 &&
        [left, right].every((column) => {
          const [totalArrow, liveArrow] = column.querySelectorAll('.traffic-amount > span');
          return totalArrow.getBoundingClientRect().left === liveArrow.getBoundingClientRect().left;
        });
      return {
        alignedRates,
        downBeforeUp: down.top === up.top && down.right <= up.left,
        rowHeight: row.height,
        labelSize: label.fontSize,
        headingHeight: header.height,
        backHeight: back.height,
        titleAfterBrand: title.top - brand.bottom,
        cardAfterHeading: card.getBoundingClientRect().top - header.bottom,
      };
    });
    assert.deepEqual(stats, {
      alignedRates: true,
      downBeforeUp: true,
      rowHeight: 52,
      labelSize: '17px',
      headingHeight: 44,
      backHeight: 44,
      titleAfterBrand: 8.25,
      cardAfterHeading: 4,
    });
    console.log(theme, 'Vela stats spacing', JSON.stringify(stats));
    assert.equal(await taskSurface.locator('.ant-tag, [data-tone="purple"]').count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-stats.png', animations: 'disabled' });
    await closeTask();

    await selectAction('入站信息', 2);
    await openTask('info');
    assert.equal(await taskSurface.getByText('mixed', { exact: true }).evaluate((value) => (
      getComputedStyle(value).backgroundColor === 'rgba(0, 0, 0, 0)' &&
      getComputedStyle(value).color === getComputedStyle(value.closest('dd')).color
    )), true);
    await page.screenshot({ path: output + '/' + theme + '-info.png', animations: 'disabled' });
    await closeTask();

    await selectAction('入站信息');
    await openTask('info');
    const infoDirectory = taskSurface.locator('.vela-inbound-subsection-links');
    const infoSubpage = page.locator('.vela-inbound-page-host .vela-inbound-subsection');
    await infoDirectory.getByRole('button', { name: '客户', exact: true }).click();
    await infoSubpage.getByText('样例当前用户', { exact: true }).waitFor();
    assert.equal(await infoSubpage.getAttribute('data-mode'), 'page');
    await infoSubpage.locator('.vela-mobile-panel-back').click();
    await infoDirectory.getByRole('button', { name: '入站', exact: true }).click();
    await infoSubpage.getByText('vless', { exact: true }).waitFor();
    await infoSubpage.locator('.vela-mobile-panel-back').click();
    await closeTask();

    await selectAction('导出入站规则');
    await openTask('export');
    assert.match(await taskSurface.locator('textarea').inputValue(), /日常使用/);
    await closeTask();

    await openOperations();
    if (subscriptionsEnabled) {
      await operations.getByRole('button', { name: '订阅链接', exact: true }).click();
      await openTask('export');
      assert.equal(await taskSurface.locator('textarea').inputValue(), 'https://subscription.example.invalid/synthetic-first');
      await page.screenshot({ path: output + '/' + theme + '-export-subscriptions.png', animations: 'disabled' });
      await taskBack.click();
      await openTask('operations');
    }
    await operations.getByRole('button', { name: '连接链接', exact: true }).click();
    await openTask('export');
    const exportText = taskSurface.locator('textarea');
    assert.deepEqual((await exportText.inputValue()).split('\n'), fixtures['inbounds/allLinks']);
    assert.deepEqual(await textFieldAppearance(exportText), importAppearance);
    assert.ok(await exportText.evaluate((element) => element.readOnly));
    const exportFooter = await taskSurface.locator('footer > button').evaluateAll((buttons) => buttons.map((button) => {
      const { fontFamily, fontSize, fontWeight, lineHeight, color } = getComputedStyle(button);
      return [fontFamily, fontSize, fontWeight, lineHeight, color, button.offsetHeight];
    }));
    assert.equal(exportFooter.length, 3);
    for (const button of exportFooter) assert.deepEqual(button, footerLabels[0]);
    await page.screenshot({ path: output + '/' + theme + '-export-links.png', animations: 'disabled' });
    await taskBack.click();
    await openTask('operations');
    await closeTask();

    const attachRequest = (response) => response.url().endsWith('/clients/bulkAttach');
    const attachAction = taskSurface.locator('.vela-mobile-panel-footer .ant-btn-primary');
    await selectAction('附加用户到…');
    await openTask('attach');
    await taskSurface.getByRole('combobox', { name: '目标入站' }).click();
    const picker = taskSurface.locator('.vela-form-picker');
    await picker.waitFor();
    assert.equal(await page.locator('.vela-inbound-page-host > .vela-form-picker').count(), 0);
    assert.equal(await picker.getByRole('dialog').count(), 0);
    await picker.getByRole('button', { name: /备用线路/ }).click();
    await picker.getByRole('button', { name: '完成', exact: true }).click();
    attachSucceeds = true;
    await Promise.all([page.waitForResponse(attachRequest), attachAction.click()]);
    await page.waitForURL('**/panel/inbounds/actions/record-users?id=1');
    assert.deepEqual(JSON.parse(posts.find((post) => post.key === 'clients/bulkAttach').body), {
      emails: ['样例当前用户'], inboundIds: [2],
    });
    attachSucceeds = false;

    await selectAction('分离用户');
    await openTask('detach');
    await taskSurface.getByRole('checkbox', { name: /样例当前用户/ }).check();
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/clients/bulkDetach')),
      taskSurface.getByRole('button', { name: '分离用户', exact: true }).click(),
    ]);
    await page.waitForURL('**/panel/inbounds/actions/record-users?id=1');
    assert.deepEqual(JSON.parse(posts.find((post) => post.key === 'clients/bulkDetach').body), {
      emails: ['样例当前用户'], inboundIds: [1],
    });

    await selectAction('将用户添加到分组…');
    await openTask('group');
    await taskSurface.getByRole('textbox').fill('合成分组');
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/clients/groups/bulkAdd')),
      taskSurface.getByRole('button', { name: '添加', exact: true }).click(),
    ]);
    await page.waitForURL('**/panel/inbounds/actions/record-users?id=1');
    assert.deepEqual(JSON.parse(posts.find((post) => post.key === 'clients/groups/bulkAdd').body), {
      emails: ['样例当前用户'], group: '合成分组',
    });

    await selectAction('附加现有用户…');
    await openTask('attach-existing');
    const client = taskSurface.getByRole('checkbox', { name: /演示用户/ });
    await client.check();
    const attachColors = await taskSurface.evaluate((surface) => {
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'var(--vela-main-button)';
      probe.style.color = 'var(--vela-main-ink)';
      surface.append(probe);
      const action = getComputedStyle(probe);
      const matches = [...surface.querySelectorAll('.vela-inbound-selection .ant-checkbox-checked')].map((box) => ({
        fill: getComputedStyle(box).backgroundColor === action.backgroundColor,
        mark: getComputedStyle(box, '::after').borderRightColor === action.color,
      }));
      probe.remove();
      return matches;
    });
    assert.deepEqual(attachColors, [{ fill: true, mark: true }, { fill: true, mark: true }]);
    await page.screenshot({ path: output + '/' + theme + '-attach.png', animations: 'disabled' });
    await Promise.all([page.waitForResponse(attachRequest), attachAction.click()]);
    await dismissFailure('附加失败，请稍后重试。');
    assert.equal(await client.isChecked(), true);
    const attachBody = JSON.parse(posts.findLast((post) => post.key === 'clients/bulkAttach').body);
    assert.deepEqual(attachBody, { emails: ['演示用户'], inboundIds: [1] });
    attachSucceeds = true;
    await Promise.all([page.waitForResponse(attachRequest), attachAction.click()]);
    await page.waitForURL('**/panel/inbounds/actions/record-users?id=1');

    await closeTask();

    const slider = page.locator('.vela-slide-add[data-variant="inbound"]');
    await slider.focus();
    await slider.press('Enter');
    await page.waitForURL('**/panel/inbounds/new');
    await editor.waitFor();
    await editor.locator('.vela-inbound-flow-directory').waitFor();
    assert.equal(await editor.locator('.vela-inbound-settings-header, .vela-inbound-settings-directory').count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-create-entry-rebuilt.png', animations: 'disabled' });
    await sections.first().click();
    await page.waitForURL('**/panel/inbounds/new/basic');
    const openSection = async (key) => {
      await editor.locator(`[data-section-link="${key}"]`).click();
      await page.waitForURL(`**/panel/inbounds/new/${key}`);
      const section = editor.locator(`[data-section="${key}"]`);
      await section.waitFor();
      assert.equal(await editor.locator('[data-section]:visible').count(), 1);
      return section;
    };
    const backToCreate = async () => {
      await editBack.click();
      await page.waitForURL('**/panel/inbounds/new');
    };
    await openBasicDetail('protocol');
    const protocolChoice = basicDetail('protocol');
    const protocolSearch = protocolChoice.getByRole('searchbox');
    const options = protocolChoice.locator('[data-setting-option]');
    assert.equal(await options.count(), 14);
    assert.equal(await protocolChoice.locator('[aria-pressed="true"]').textContent(), 'vless');
    assert.equal(await editor.locator('.ant-drawer, .vela-form-picker').count(), 0);
    assert.equal(await protocolSearch.evaluate((input) => input === document.activeElement), false);
    assert.equal(await editSave.isVisible(), false);
    const protocolSizes = await options.evaluateAll((items) => items.map((item) => {
      const style = getComputedStyle(item);
      return [item.getBoundingClientRect().height, style.fontSize, style.fontWeight, style.color, item.getAttribute('aria-pressed') === 'true'];
    }));
    assert.ok(protocolSizes.every(([height, size]) => height === 52 && size === '17px'));
    assert.equal(protocolSizes.find((size) => size[4])[2], '700');
    assert.equal(new Set(protocolSizes.map((size) => size[3])).size, 1);
    assert.equal(await protocolChoice.locator('[aria-pressed="true"] svg').count(), 1);
    await page.screenshot({ path: output + '/' + theme + '-protocol-choice.png', animations: 'disabled' });
    await basicScroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const lastProtocol = await options.last().boundingBox();
    const protocolFooter = await editor.locator('footer').boundingBox();
    assert.ok(lastProtocol.y + lastProtocol.height + 11 <= protocolFooter.y, 'protocol list clears bottom actions');
    await basicScroll.evaluate((el) => { el.scrollTop = 0; });
    await protocolSearch.fill('VLESS');
    assert.deepEqual(await options.allTextContents(), ['vless']);
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await editBack.click();
    await protocolChoice.waitFor();
    assert.equal(await protocolSearch.inputValue(), 'VLESS');
    assert.equal(await protocolSearch.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await backToBasic();
    await openBasicDetail('protocol');
    assert.equal(await protocolSearch.inputValue(), '');
    const protocolSection = editor.locator('[data-section="protocol"]:visible');
    const protocolLinks = protocolSection.locator('[data-protocol-link]');
    const protocolInline = protocolSection.locator('[data-protocol-inline]:visible');
    const protocolDetail = (key) => protocolSection.locator(`[data-protocol-detail="${key}"]:visible`);
    const openProtocolGroup = async (key) => {
      await protocolSection.locator(`[data-protocol-link="${key}"]`).click();
      await protocolDetail(key).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('field'), key);
      return protocolDetail(key);
    };
    const closeProtocolGroup = async (button = editBack) => {
      await button.click();
      await protocolLinks.first().waitFor();
      assert.equal(new URL(page.url()).searchParams.has('field'), false);
    };
    const streamSection = editor.locator('[data-section="stream"]:visible');
    const streamAddress = streamSection.locator('[data-stream-address]');
    const inlineConnection = streamSection.locator('[data-stream-inline="connection"]');
    const streamLinks = streamSection.locator('[data-stream-link]');
    const streamLink = (key) => streamSection.locator(`[data-stream-link="${key}"]`);
    const openStreamGroup = async (key) => {
      await streamLink(key).click();
      const detail = streamSection.locator(`[data-stream-detail="${key}"]:visible`);
      await detail.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('field'), key);
      return detail;
    };
    const closeStreamGroup = async (button = editBack) => {
      await button.click();
      await streamLinks.first().waitFor();
      assert.equal(new URL(page.url()).searchParams.has('field'), false);
    };
    const chooseTransport = async (label) => {
      const choice = await openStreamGroup('network');
      await choice.getByRole('button', { name: label, exact: true }).click();
      await streamLinks.first().waitFor();
      assert.match(await streamLink('network').textContent(), new RegExp(label));
    };
    const protocolSections = {};
    const securityMode = (key) => editor.locator(`[data-security-mode="${key}"]:visible`);
    const openSecurityDetail = async (key) => {
      await editor.locator(`[data-security-link="${key}"]`).click();
      const panel = editor.locator(`[data-security-detail="${key}"]:visible`);
      await panel.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('field'), key);
      return panel;
    };
    const closeSecurityDetail = async (action = editBack) => {
      await action.click();
      await page.waitForURL('**/panel/inbounds/new/security');
      await securityMode('tls').waitFor();
    };
    const checkMobileFields = async (panel) => {
      assert.equal(await panel.locator('.ant-form-item:visible, .ant-input:visible, .ant-btn:visible').count(), 0);
      const overflow = await panel.evaluate((screen) => {
        const rect = screen.getBoundingClientRect();
        return [...screen.querySelectorAll('input, select, textarea, button, p, code, label')]
          .filter((node) => node.getClientRects().length)
          .map((node) => [node.getBoundingClientRect(), node])
          .filter(([bounds]) => bounds.left < rect.left - 1 || bounds.right > rect.right + 1)
          .map(([, node]) => node.getAttribute('aria-label') ?? node.textContent ?? node.tagName);
      });
      assert.deepEqual(overflow, []);
    };
    const checkRoundMaskButtons = async (panel) => {
      await checkMobileFields(panel);
      const geometry = await panel.locator('.vela-mask-icon:visible').evaluateAll((buttons) =>
        buttons.map((button) => {
          const { width, height } = button.getBoundingClientRect();
          return [width, height, getComputedStyle(button).borderTopLeftRadius];
        }));
      assert.ok(geometry.length > 0);
      assert.ok(geometry.every(([width, height, radius]) => width >= 44 && width === height && radius === '50%'),
        JSON.stringify(geometry));
    };
    for (let index = 0; index < 14; index += 1) {
      const name = (await options.nth(index).textContent()).trim();
      await options.nth(index).click();
      await basicDirectory.waitFor();
      assert.match(await basicLink('protocol').textContent(), new RegExp(name, 'i'));
      await backToCreate();
      const keys = await editor.locator('[data-section-link]').evaluateAll(
        (links) => links.map((link) => link.dataset.sectionLink),
      );
      assert.ok(keys.includes('basic') && keys.includes('advanced'), name);
      for (const key of keys) {
        const section = await openSection(key);
        const bounds = await section.boundingBox();
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390, name + '/' + key);
        await auditKeyboardFields(section, `inbound/${name}/${key}`);
        if (key === 'stream') {
          const linkKeys = await streamLinks.evaluateAll((links) => links.map((link) => link.dataset.streamLink));
          assert.ok(linkKeys.includes('sockopt'), name);
          if (['wireguard', 'tunnel', 'hysteria', 'masque'].includes(name)) {
            assert.ok(!linkKeys.includes('network'), name);
          }
          if (['hysteria', 'masque'].includes(name)) {
            assert.equal(await inlineConnection.isVisible(), true, name);
            assert.equal(await streamLink('connection').count(), 0, name);
          }
          if (name === 'hysteria') {
            const pageSettings = await openStreamGroup('hysteria-page');
            await pageSettings.getByRole('switch', { name: '伪装', exact: true }).click();
            await pageSettings.locator('select').selectOption('string');
            await pageSettings.getByRole('textbox', { name: 'Body', exact: true }).fill('合成响应');
            await closeStreamGroup(editSave);
            await openStreamGroup('hysteria-page');
            assert.equal(await pageSettings.getByRole('textbox', { name: 'Body', exact: true }).inputValue(), '合成响应');
            await closeStreamGroup();
          }
        }
        if (key === 'protocol') {
          assert.equal(await section.locator('form, .ant-form-item, .ant-switch, .ant-select, .ant-card').count(), 0);
          const rows = await protocolLinks.evaluateAll((buttons) => buttons.map((button) => {
            const rect = button.getBoundingClientRect();
            const visibleCards = [...button.parentElement.children].filter((child) => !child.hidden);
            const followingCard = visibleCards[visibleCards.indexOf(button) + 1];
            const [title, subtitle] = button.querySelector('.vela-basic-setting-label').children;
            return [
              rect.height, followingCard ? followingCard.getBoundingClientRect().top - rect.bottom : 12,
              getComputedStyle(title).fontSize, getComputedStyle(subtitle).fontSize, button.dataset.protocolLink,
            ];
          }));
          const inlineControls = await protocolInline.locator('input, button, select').evaluateAll((controls) =>
            controls.map((control) => [control.getBoundingClientRect().height, control.getBoundingClientRect().right]));
          if (['http', 'mixed', 'shadowsocks', 'tunnel', 'tun', 'wireguard', 'mtproto'].includes(name)) {
            assert.ok(inlineControls.length > 0, name);
            assert.ok(inlineControls.every(([height, right]) => height >= 44 && right <= 390), name);
            assert.equal(new URL(page.url()).searchParams.has('field'), false);
            if (name === 'mixed') {
              await page.screenshot({ path: output + '/' + theme + '-protocol-mixed-inline.png', animations: 'disabled' });
            }
          }
          assert.ok(rows.length + inlineControls.length > 0, name);
          for (const [height, gap, titleSize, subtitleSize, group] of rows) {
            assert.deepEqual([height, gap, titleSize, subtitleSize], [68, 12, '17px', '15px'], name + '/' + group);
            const detail = await openProtocolGroup(group);
            assert.equal(await detail.locator('.ant-form-item, .ant-card, .ant-select, .ant-switch').count(), 0);
            const visibleControls = await detail.locator('input:not([type="hidden"]), button, select').evaluateAll(
              (controls) => controls.filter((control) => control.getClientRects().length)
                .map((control) => [control.getBoundingClientRect().height, control.getBoundingClientRect().right]),
            );
            assert.ok(visibleControls.every(([height, right]) => height >= 44 && right <= 390),
              JSON.stringify({ name, group, visibleControls }));
            await closeProtocolGroup();
          }
          if (name === 'vless') {
            const protocolGlass = await editor.evaluate((form) => {
              const brand = document.querySelector('.vela-brand-header[data-panel]');
              const footer = form.querySelector('footer');
              return {
                topBlur: getComputedStyle(brand, '::before').backdropFilter,
                bottomBlur: getComputedStyle(footer).backdropFilter,
                bottomFill: getComputedStyle(footer).backgroundColor,
                bottomMask: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').maskImage,
                edgeFill: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').backgroundColor,
              };
            });
            assert.deepEqual(protocolGlass, homeGlass);
            await page.screenshot({ path: output + '/' + theme + '-protocol-directory.png', animations: 'disabled' });
            const keys = await openProtocolGroup('keys');
            await keys.getByRole('button', { name: '清除', exact: true }).click();
            await page.screenshot({ path: output + '/' + theme + '-protocol-keys.png', animations: 'disabled' });
            await closeProtocolGroup(editSave);
          }
          if (name === 'http') {
            await page.screenshot({ path: output + '/' + theme + '-protocol-http-inline.png', animations: 'disabled' });
            const details = await openProtocolGroup('accounts');
            const accounts = details.locator('[data-protocol-account]');
            const originalCount = await accounts.count();
            await details.getByRole('button', { name: '添加', exact: true }).click();
            assert.equal(await accounts.count(), originalCount + 1);
            const account = accounts.last();
            const username = account.getByLabel('用户名', { exact: true });
            const password = account.getByLabel('密码', { exact: true });
            await username.fill('合成账户');
            await password.fill('synthetic-account-value');
            await password.blur();
            assert.equal(await password.getAttribute('type'), 'password');
            await account.getByRole('button', { name: '显示密码', exact: true }).click();
            assert.equal(await password.getAttribute('type'), 'text');
            await account.getByRole('button', { name: '隐藏密码', exact: true }).click();
            await password.focus();
            await page.evaluate(() => window.setPreviewViewport(435, 16));
            await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
            await editBack.click();
            assert.equal(await details.isVisible(), true);
            assert.equal(await password.evaluate((input) => input === document.activeElement), false);
            await page.evaluate(() => window.setPreviewViewport(844));
            await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
            if (originalCount > 0) {
              await accounts.first().getByLabel('用户名', { exact: true }).fill('示例原账号');
              await accounts.first().getByLabel('用户名', { exact: true }).blur();
            }
            await page.screenshot({ path: output + '/' + theme + '-protocol-account.png', animations: 'disabled' });
            await closeProtocolGroup();
            await backToCreate();
            await openSection(key);
            await openProtocolGroup('accounts');
            assert.equal(await username.inputValue(), '合成账户');
            assert.equal(await password.inputValue(), 'synthetic-account-value');
            await account.getByRole('button', { name: '移除', exact: true }).click();
            assert.equal(await accounts.count(), originalCount);
            await closeProtocolGroup();
          }
          if (name === 'tuic') {
            const advanced = await openProtocolGroup('advanced');
            const authTimeout = advanced.getByLabel('认证超时时间 (秒)', { exact: true });
            await authTimeout.fill('17');
            await authTimeout.blur();
            const logLevel = advanced.getByLabel('日志级别', { exact: true });
            assert.ok(await logLevel.evaluate((input) => parseFloat(getComputedStyle(input).paddingInlineEnd) >= 30));
            await page.screenshot({ path: output + '/' + theme + '-protocol-advanced.png', animations: 'disabled' });
            await closeProtocolGroup(editSave);
            await openProtocolGroup('advanced');
            assert.equal(await authTimeout.inputValue(), '17');
            await closeProtocolGroup();
          }
          if (name === 'tunnel') {
            const ports = await openProtocolGroup('ports');
            await ports.getByRole('button', { name: '添加', exact: true }).click();
            const inputs = ports.locator('input');
            await inputs.first().fill('45678');
            await inputs.last().fill('45679');
            await closeProtocolGroup(editSave);
            await openProtocolGroup('ports');
            assert.equal(await inputs.first().inputValue(), '45678');
            assert.equal(await inputs.last().inputValue(), '45679');
            await closeProtocolGroup();
          }
        }
        if (key === 'security' && ['hysteria', 'masque'].includes(name)) {
          assert.equal(await securityMode('none').count(), 0, name);
          assert.equal(await securityMode('reality').count(), 0, name);
          assert.equal(await securityMode('tls').getAttribute('aria-pressed'), 'true', name);
        }
        if (name.toLowerCase() === 'vless' && key === 'security') {
          await securityMode('reality').click();
          const realityTarget = section.getByRole('textbox', { name: '目标', exact: true });
          await realityTarget.waitFor();
          await realityTarget.fill('preview.example.invalid');
          await realityTarget.blur();
          const addCount = posts.filter(({ key }) => key === 'inbounds/add').length;
          await editSave.click();
          await section.locator('[aria-invalid="true"]').filter({ visible: true }).first().waitFor();
          assert.equal(posts.filter(({ key }) => key === 'inbounds/add').length, addCount);
          await realityTarget.fill('preview.example.invalid:443');
          await realityTarget.blur();
          await page.screenshot({ path: output + '/' + theme + '-security-reality.png', animations: 'disabled' });
          const keys = await openSecurityDetail('keys');
          const privateKey = keys.getByLabel('私钥', { exact: true });
          assert.equal(await privateKey.getAttribute('type'), 'password');
          await privateKey.fill('synthetic-private-draft');
          await privateKey.blur();
          await keys.getByRole('button', { name: /显示.*私钥/ }).click();
          assert.equal(await privateKey.getAttribute('type'), 'text');
          await closeSecurityDetail();
          await openSecurityDetail('keys');
          assert.equal(await privateKey.inputValue(), 'synthetic-private-draft');
          assert.equal(await privateKey.getAttribute('type'), 'password');
          await closeSecurityDetail(editSave);
          const limits = await openSecurityDetail('fallback-limits');
          const directions = await limits.getByRole('region').evaluateAll((regions) =>
            regions.map((region) => region.getAttribute('aria-label')));
          assert.deepEqual(directions, ['限制 Fallback 下载', '限制 Fallback 上传']);
          const threshold = limits.getByRole('spinbutton', { name: '起始字节数', exact: true }).first();
          await threshold.fill('1234');
          await threshold.blur();
          await closeSecurityDetail(editSave);
          await openSecurityDetail('fallback-limits');
          assert.equal(await threshold.inputValue(), '1234');
          await closeSecurityDetail();
          const options = await openSecurityDetail('reality-options');
          await checkMobileFields(options);
          await page.screenshot({ path: output + '/' + theme + '-security-reality-options.png', animations: 'disabled' });
          await closeSecurityDetail();
          const watch = await openSecurityDetail('watch');
          const note = watch.getByText(/它们会随入站一起保存/);
          await note.waitFor();
          await checkMobileFields(watch);
          const notePadding = await note.evaluate((node) => {
            const style = getComputedStyle(node);
            return [style.paddingLeft, style.paddingRight];
          });
          assert.deepEqual(notePadding, ['14px', '14px']);
          const autoReplace = watch.getByRole('switch', { name: '自动替换', exact: true });
          await autoReplace.click();
          assert.equal(await autoReplace.getAttribute('aria-checked'), 'true');
          await autoReplace.click();
          await page.screenshot({ path: output + '/' + theme + '-security-reality-watch.png', animations: 'disabled' });
          await closeSecurityDetail();
          assert.equal(await realityTarget.inputValue(), 'preview.example.invalid:443');
          await section.getByRole('button', { name: '查找目标', exact: true }).click();
          const reviewPage = page.locator('.vela-inbound-page-host .vela-inbound-dialog');
          const result = reviewPage.locator('.vela-inbound-result-card');
          await result.getByText('preview.example.invalid:443', { exact: true }).waitFor();
          assert.equal(await reviewPage.getAttribute('data-mode'), 'page');
          const safeTitle = await reviewPage.evaluate((screen) => {
            const title = screen.querySelector('.vela-mobile-panel-heading h1').getBoundingClientRect();
            const brand = document.querySelector('.vela-brand-header[data-panel]').getBoundingClientRect();
            return title.top >= brand.bottom;
          });
          assert.equal(safeTitle, true, 'the scanner title stays below the brand');
          const scanControls = reviewPage.locator('.vela-inbound-scan-controls');
          const targetInput = scanControls.getByRole('textbox', { name: 'IP / CIDR / 域名' });
          const scanButton = scanControls.getByRole('button', { name: '扫描', exact: true });
          const geometry = await scanControls.evaluate((controls) => {
            const field = controls.firstElementChild;
            const button = controls.lastElementChild;
            const input = field.querySelector('input');
            const description = document.getElementById(input.getAttribute('aria-describedby'));
            const resultList = controls.closest('.vela-mobile-panel-scroll').querySelector('.vela-inbound-result-list');
            const left = field.getBoundingClientRect();
            const right = button.getBoundingClientRect();
            return {
              gap: right.left - left.right,
              height: left.height,
              aligned: left.top === right.top && left.bottom === right.bottom,
              matchingCorners: getComputedStyle(field).borderRadius === getComputedStyle(button).borderRadius,
              insideViewport: left.left >= 12 && right.right <= 378,
              resultGap: resultList.getBoundingClientRect().top - left.bottom,
              descriptionFits: description.scrollHeight <= description.clientHeight + 1,
            };
          });
          assert.deepEqual(geometry, {
            gap: 12,
            height: 44,
            aligned: true,
            matchingCorners: true,
            insideViewport: true,
            resultGap: 12,
            descriptionFits: true,
          });
          const footerButtons = await reviewPage.locator('.vela-mobile-panel-footer button').evaluateAll((buttons) =>
            buttons.map((button) => {
              const { top, bottom, height, left, right } = button.getBoundingClientRect();
              return { top, bottom, height, left, right };
            }),
          );
          assert.equal(footerButtons.length, 2);
          assert.ok(footerButtons.every(({ height, left, right, bottom }) =>
            height >= 44 && left >= 12 && right <= 378 && bottom <= 844,
          ));
          assert.equal(footerButtons[0].top, footerButtons[1].top);
          console.log(theme + ' mobile scanner control measurements', geometry);
          assert.equal(await result.getByText('Synthetic certificate · Synthetic issuer', { exact: true }).count(), 1);
          assert.equal(await result.locator('.vela-inbound-result-state').evaluate((state) => (
            getComputedStyle(state).color === getComputedStyle(state.closest('article')).color
          )), true);
          const bounds = await result.boundingBox();
          assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
          await page.screenshot({ path: output + '/' + theme + '-security-review.png', animations: 'disabled' });
          await targetInput.fill('preview.example.invalid');
          await page.evaluate(() => window.setPreviewViewport(470, 16));
          await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
          assert.ok((await scanButton.boundingBox()).y + geometry.height <= 486);
          await reviewPage.locator('.vela-mobile-panel-back').click();
          assert.equal(await targetInput.inputValue(), 'preview.example.invalid');
          await page.evaluate(() => window.setPreviewViewport(844));
          await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
          const scannerReply = (response) => response.url().endsWith('/server/scanRealityTargets');
          await Promise.all([page.waitForResponse(scannerReply), scanButton.click()]);
          await result.waitFor();
          await result.getByRole('button', { name: '使用', exact: true }).click();
          await reviewPage.waitFor({ state: 'hidden' });
          assert.equal(await realityTarget.inputValue(), 'preview.example.invalid:443');
          await section.getByText('Synthetic certificate (Synthetic issuer)', { exact: true }).waitFor();
          await backToCreate();
          await openSection('protocol');
          const fallbacks = await openProtocolGroup('fallbacks');
          await fallbacks.getByRole('button', { name: '添加回落', exact: true }).click();
          const fallbackRow = fallbacks.locator('[data-protocol-fallback]').first();
          await fallbackRow.getByRole('button', { name: '选择一个入站', exact: true }).click();
          const fallbackPicker = page.locator('.vela-inbound-page-host .vela-inbound-setting-choices');
          await fallbackPicker.waitFor();
          await page.evaluate(() => history.back());
          await protocolLinks.first().waitFor();
          await fallbackPicker.waitFor({ state: 'hidden' });
          await openProtocolGroup('fallbacks');
          await fallbackRow.getByRole('button', { name: '选择一个入站', exact: true }).click();
          await fallbackPicker.getByRole('button', { name: /备用线路/ }).click();
          await fallbackPicker.waitFor({ state: 'hidden' });
          await fallbackRow.getByLabel('Path', { exact: true }).fill('/synthetic-fallback');
          await closeProtocolGroup(editSave);
          await openProtocolGroup('fallbacks');
          assert.equal(await fallbackRow.getByLabel('Path', { exact: true }).inputValue(), '/synthetic-fallback');
          assert.match(await fallbackRow.locator('.vela-protocol-target').textContent(), /备用线路/);
          await fallbackRow.getByRole('button', { name: '删除', exact: true }).click();
          assert.equal(await fallbacks.locator('[data-protocol-fallback]').count(), 0);
          await closeProtocolGroup();
          await backToCreate();
          await openSection('security');
          await securityMode('none').click();
        }
        await backToCreate();
      }
      protocolSections[name] = keys;
      await openSection('basic');
      await openBasicDetail('protocol');
    }
    assert.equal(Object.keys(protocolSections).length, 14);
    console.log('inbound protocol sections', JSON.stringify(protocolSections));
    await options.filter({ hasText: /^VLESS$/i }).click();
    await basicDirectory.waitFor();
    await basicInline('remark');
    await remark.fill('合成新增草稿');
    await remark.blur();
    await basicInline('expiry');
    const expiryCard = basicDetail('expiry');
    const expiry = expiryCard.locator('input[type="datetime-local"]');
    const expiryValue = expiryCard.locator('.vela-basic-date-value');
    assert.equal(await expiryValue.textContent(), '选择日期');
    const expiryInput = '2033-01-02T03:04';
    const expiryMillis = await page.evaluate((input) => new Date(input).getTime(), expiryInput);
    await expiry.fill(expiryInput);
    await expiry.scrollIntoViewIfNeeded();
    assert.match(await expiryValue.textContent(), /2033.+03:04/);
    const expiryLayout = await expiryCard.evaluate((card) => {
      const field = card.querySelector('.vela-basic-date');
      const input = field.querySelector('input');
      const value = field.querySelector('.vela-basic-date-value');
      const clear = field.querySelector('button');
      const center = (element) => {
        const { top, height } = element.getBoundingClientRect();
        return top + height / 2;
      };
      const rect = input.getBoundingClientRect();
      return {
        valueGap: Math.abs(center(value) - center(field)),
        clearGap: Math.abs(center(clear) - center(field)),
        inputSize: [rect.width, rect.height],
        clearSize: [clear.offsetWidth, clear.offsetHeight],
        inputGetsTap: document.elementFromPoint(rect.left + rect.width / 2, center(input)) === input,
        focusInside: field.matches(':focus-within'),
      };
    });
    assert.ok(expiryLayout.valueGap <= 1 && expiryLayout.clearGap <= 1);
    assert.ok(expiryLayout.inputSize.every((dimension) => dimension >= 44));
    assert.ok(expiryLayout.clearSize.every((dimension) => dimension >= 44));
    assert.equal(expiryLayout.inputGetsTap, true);
    assert.equal(expiryLayout.focusInside, true);
    await page.screenshot({ path: output + '/' + theme + '-expiry-focused.png', animations: 'disabled' });
    await expiry.blur();
    await page.screenshot({ path: output + '/' + theme + '-expiry-filled.png', animations: 'disabled' });
    await backToCreate();
    await openSection('stream');
    const streamGlass = await editor.evaluate((form) => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const footer = form.querySelector('footer');
      return {
        topBlur: getComputedStyle(brand, '::before').backdropFilter,
        bottomBlur: getComputedStyle(footer).backdropFilter,
        bottomFill: getComputedStyle(footer).backgroundColor,
        bottomMask: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').maskImage,
        edgeFill: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').backgroundColor,
      };
    });
    assert.deepEqual(streamGlass, homeGlass);
    const types = await openStreamGroup('network');
    const networks = await types.locator('[data-setting-option]').allTextContents();
    assert.deepEqual(networks, ['RAW', 'mKCP', 'WebSocket', 'gRPC', 'HTTPUpgrade', 'XHTTP', 'XDRIVE']);
    await page.screenshot({ path: output + '/' + theme + '-transport-types.png', animations: 'disabled' });
    await closeStreamGroup();
    for (const label of networks) {
      await chooseTransport(label);
      const names = await streamLinks.evaluateAll((buttons) => buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        const next = button.nextElementSibling?.getBoundingClientRect();
        const [title, subtitle] = button.querySelector('.vela-basic-setting-label').children;
        return [rect.height, next ? next.top - rect.bottom : 12, getComputedStyle(title).fontSize,
          getComputedStyle(subtitle).fontSize, button.dataset.streamLink];
      }));
      for (const [height, gap, title, subtitle, group] of names) {
        assert.deepEqual([height, gap, title, subtitle], [68, 12, '17px', '15px'], label + '/' + group);
      }
      if (['WebSocket', 'HTTPUpgrade', 'XHTTP'].includes(label)) {
        assert.equal(await streamAddress.count(), 1);
        const geometry = await streamAddress.evaluate((card) => {
          const rect = card.getBoundingClientRect();
          return {
            gap: card.nextElementSibling.getBoundingClientRect().top - rect.bottom,
            labels: [...card.querySelectorAll('label')].map((label) => getComputedStyle(label).fontSize),
            rows: [...card.querySelectorAll('.vela-basic-field')].map((row) => row.getBoundingClientRect().height),
            inputs: [...card.querySelectorAll('input')].map((input) => input.getBoundingClientRect().height),
          };
        });
        const rows = label === 'XHTTP' ? 3 : 2;
        assert.deepEqual(geometry, { gap: 12, labels: Array(rows).fill('17px'), rows: Array(rows).fill(52), inputs: [44, 44] });
        const path = streamAddress.getByRole('textbox', { name: '路径', exact: true });
        const network = { WebSocket: 'ws', HTTPUpgrade: 'httpupgrade', XHTTP: 'xhttp' }[label];
        assert.equal(await path.getAttribute('name'), `streamSettings.${network}Settings.path`);
        assert.equal(await path.isVisible(), true);
        if (label === 'HTTPUpgrade') {
          await path.fill('/upgrade-preview');
          await path.blur();
        }
      } else {
        assert.equal(await streamAddress.count(), 0);
      }
      const direct = ['RAW', 'mKCP', 'gRPC'].includes(label);
      if (direct) {
        assert.equal(await streamLink('connection').count(), 0, label);
        assert.equal(new URL(page.url()).searchParams.has('field'), false);
      }
      const connection = direct ? inlineConnection : await openStreamGroup('connection');
      assert.equal(await connection.locator('.ant-form-item, .ant-select').count(), 0);
      if (label === 'WebSocket' || label === 'HTTPUpgrade') {
        assert.equal(await connection.getByRole('textbox', { name: '路径', exact: true }).count(), 0);
      }
      const bounds = await connection.locator('input,button,select,textarea').evaluateAll((controls) =>
        controls.filter((control) => control.getClientRects().length).map((control) => control.getBoundingClientRect().height));
      assert.ok(bounds.length > 0 && bounds.every((height) => height >= 44), label + '/' + bounds);
      if (!direct) await closeStreamGroup();
    }

    const xdrive = await openStreamGroup('connection');
    await xdrive.locator('select').first().selectOption('template');
    const template = xdrive.locator('textarea');
    await template.fill('{"config":');
    await closeStreamGroup(editSave);
    const postCountWithInvalidTemplate = posts.filter(({ key }) => key === 'inbounds/add').length;
    await editSave.click();
    await validation.waitFor();
    assert.equal(posts.filter(({ key }) => key === 'inbounds/add').length, postCountWithInvalidTemplate);
    await openStreamGroup('connection');
    assert.equal(await template.inputValue(), '{"config":');
    await template.fill('{"config": "synthetic"}');
    await closeStreamGroup(editSave);

    await chooseTransport('RAW');
    await inlineConnection.getByRole('switch', { name: /HTTP/ }).click();
    await openStreamGroup('http-request');
    await closeStreamGroup();
    assert.equal(await streamLink('http-response').count(), 1);
    const rawMasks = await openStreamGroup('mask-tcp');
    await checkRoundMaskButtons(rawMasks);
    const addMask = rawMasks.getByRole('button', { name: '添加', exact: true });
    await addMask.first().click();
    assert.equal(await addMask.count(), 3);
    await checkRoundMaskButtons(rawMasks);
    const packets = rawMasks.getByLabel('Packets', { exact: true });
    await packets.fill('invalid');
    await rawMasks.getByRole('alert').first().waitFor();
    await packets.fill('1-3');
    await packets.blur();
    await addMask.last().click();
    const delay = rawMasks.getByPlaceholder('e.g. 10-20 or 0');
    await delay.fill('20-30');
    await delay.blur();
    await checkRoundMaskButtons(rawMasks);
    await page.screenshot({ path: output + '/' + theme + '-transport-tcp-masks.png', animations: 'disabled' });
    await closeStreamGroup(editSave);
    await openStreamGroup('mask-tcp');
    assert.equal(await packets.inputValue(), '1-3');
    assert.equal(await delay.inputValue(), '20-30');
    await rawMasks.getByRole('button', { name: '移除', exact: true }).last().click();
    assert.equal(await delay.count(), 0);
    await closeStreamGroup();

    await chooseTransport('mKCP');
    assert.equal(await streamLink('mask-tcp').count(), 0);
    assert.equal(await streamLink('mask-udp').count(), 1);
    const udpMasks = await openStreamGroup('mask-udp');
    await checkRoundMaskButtons(udpMasks);
    await udpMasks.getByRole('button', { name: '添加', exact: true }).first().click();
    await checkRoundMaskButtons(udpMasks);
    await page.screenshot({ path: output + '/' + theme + '-transport-udp-masks.png', animations: 'disabled' });
    await closeStreamGroup();
    await chooseTransport('XHTTP');
    const xhttpPath = streamAddress.getByRole('textbox', { name: '路径', exact: true });
    await xhttpPath.fill('/xhttp-preview');
    await xhttpPath.blur();
    await page.screenshot({ path: output + '/' + theme + '-transport-directory.png', animations: 'disabled' });
    const xhttpMasks = await openStreamGroup('mask-tcp');
    if (await xhttpMasks.locator('input').count() === 0) {
      await xhttpMasks.getByRole('button', { name: '添加', exact: true }).first().click();
    }
    const maskInputs = await xhttpMasks.locator('input').count();
    assert.ok(maskInputs > 0);
    await closeStreamGroup(editSave);
    const quic = await openStreamGroup('mask-quic');
    const quicSwitch = quic.getByRole('switch', { name: 'QUIC Params', exact: true });
    await quicSwitch.click();
    await checkMobileFields(quic);
    await quic.getByRole('combobox', { name: 'Congestion', exact: true }).selectOption({ label: 'Force Brutal' });
    const upRate = quic.getByRole('textbox', { name: 'Brutal Up', exact: true });
    const downRate = quic.getByRole('textbox', { name: 'Brutal Down', exact: true });
    await upRate.waitFor();
    const writesBeforeInvalidRate = posts.length;
    await editSave.click();
    await editor.getByText('Force Brutal 必须填写 Brutal Up，且速率大于 0。', { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('field'), 'mask-quic');
    assert.equal(posts.length, writesBeforeInvalidRate);
    await upRate.fill('200');
    await downRate.fill('50');
    await editor.getByText('Force Brutal 必须填写 Brutal Up，且速率大于 0。', { exact: true }).waitFor({ state: 'hidden' });
    assert.equal(await quic.getByText('Mbps', { exact: true }).count(), 2);
    await page.screenshot({ path: output + '/' + theme + '-transport-quic-params.png', animations: 'disabled' });
    await closeStreamGroup(editSave);
    await openStreamGroup('mask-tcp');
    assert.equal(await xhttpMasks.locator('input').count(), maskInputs);
    await closeStreamGroup();
    await openStreamGroup('mask-quic');
    assert.equal(await quicSwitch.getAttribute('aria-checked'), 'true');
    assert.equal(await upRate.inputValue(), '200');
    assert.equal(await downRate.inputValue(), '50');
    await quicSwitch.click();
    await quicSwitch.click();
    await closeStreamGroup();
    const download = await openStreamGroup('download');
    await download.getByRole('switch').first().click();
    const host = download.getByRole('textbox', { name: '地址', exact: true });
    await host.fill('download.example.invalid');
    await host.blur();
    await closeStreamGroup(editSave);
    const streamMode = streamAddress.getByLabel('模式', { exact: true });
    assert.equal(await streamMode.locator('option[value="stream-one"]').isDisabled(), true);
    assert.equal(await xhttpPath.inputValue(), '/xhttp-preview');
    await openStreamGroup('download');
    assert.equal(await host.inputValue(), 'download.example.invalid');
    await page.screenshot({ path: output + '/' + theme + '-transport-download.png', animations: 'disabled' });
    await closeStreamGroup();

    await chooseTransport('WebSocket');
    const wsHost = streamAddress.getByRole('textbox', { name: '主机', exact: true });
    const wsPath = streamAddress.getByRole('textbox', { name: '路径', exact: true });
    assert.equal(await wsPath.isVisible(), true);
    await wsHost.fill('ws.example.invalid');
    await wsPath.fill('/vela-preview');
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await editBack.click();
    assert.equal(await streamAddress.isVisible(), true);
    assert.equal(new URL(page.url()).pathname, '/panel/inbounds/new/stream');
    assert.equal(new URL(page.url()).searchParams.has('field'), false);
    assert.equal(await wsPath.evaluate((el) => document.activeElement === el), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await chooseTransport('WebSocket');
    assert.equal(await wsHost.inputValue(), 'ws.example.invalid');
    assert.equal(await wsPath.inputValue(), '/vela-preview');
    await page.screenshot({ path: output + '/' + theme + '-transport-websocket-inline.png', animations: 'disabled' });
    const wsHeaders = await openStreamGroup('headers');
    await wsHeaders.getByRole('button', { name: '添加', exact: true }).click();
    await wsHeaders.getByRole('textbox', { name: '标头名称', exact: true }).fill('X-Vela-Example');
    await wsHeaders.getByRole('textbox', { name: '标头值', exact: true }).fill('synthetic-value');
    await closeStreamGroup(editSave);
    const socket = await openStreamGroup('sockopt');
    await socket.getByRole('switch', { name: 'Sockopt', exact: true }).click();
    const proxyPreset = socket.locator('[data-setting-option="proxy"]');
    await proxyPreset.click();
    await closeStreamGroup(editSave);
    await openStreamGroup('sockopt');
    assert.equal(await proxyPreset.getAttribute('aria-pressed'), 'true');
    await socket.getByRole('button', { name: '添加自定义选项', exact: true }).click();
    await socket.getByLabel('Opt', { exact: true }).fill('19');
    await closeStreamGroup(editSave);
    await openStreamGroup('sockopt');
    assert.equal(await socket.getByLabel('Opt', { exact: true }).inputValue(), '19');
    await socket.getByRole('button', { name: '移除', exact: true }).last().click();
    await socket.locator('[data-setting-option="off"]').click();
    await socket.getByRole('switch', { name: 'Sockopt', exact: true }).click();
    await closeStreamGroup(editSave);
    assert.equal(await wsHost.inputValue(), 'ws.example.invalid');
    assert.equal(await wsPath.inputValue(), '/vela-preview');
    await backToCreate();
    const security = await openSection('security');
    await securityMode('tls').click();
    const sni = security.getByRole('textbox', { name: 'SNI', exact: true });
    await sni.fill('vela.example.invalid');
    await sni.blur();
    const securityGeometry = await security.evaluate((surface) => {
      const modes = surface.querySelector('.vela-security-modes');
      const links = [...surface.querySelectorAll('[data-security-link]')];
      const modeButtons = [...modes.querySelectorAll('button')];
      return {
        modes: modeButtons.map((button) => button.getBoundingClientRect().height),
        gap: links[1].getBoundingClientRect().top - links[0].getBoundingClientRect().bottom,
        entries: links.map((link) => link.getBoundingClientRect().height),
      };
    });
    assert.ok(securityGeometry.modes.every((height) => height >= 44));
    assert.equal(securityGeometry.gap, 12);
    assert.deepEqual(securityGeometry.entries, [68, 68, 68, 68]);
    await page.screenshot({ path: output + '/' + theme + '-security.png', animations: 'disabled' });
    const certificates = await openSecurityDetail('certificates');
    const certificateMode = (label) => certificates.getByRole('button', { name: label, exact: true }).first();
    const certificate = certificates.getByLabel('公钥', { exact: true }).first();
    const viewPaths = certificateMode('查看证书路径');
    const paths = certificates.getByRole('status');
    await viewPaths.click();
    await paths.getByText('本机或所选节点还没有托管证书。', { exact: true }).waitFor();
    assert.equal(await page.locator('.ant-message-notice').count(), 0);
    await viewPaths.click();
    const managedDomain = 'managed-node.example.invalid';
    const managedPath = '/var/lib/vela/node-certificates/' + managedDomain + '/tls.pem';
    managedCertificates = [{ domain: managedDomain, state: 'ready', path: managedPath }];
    await viewPaths.click();
    await paths.getByText(managedPath, { exact: true }).waitFor();
    assert.equal(await certificate.inputValue(), '');
    await page.screenshot({ path: output + '/' + theme + '-security-certificate-path.png', animations: 'disabled' });
    await certificates.getByLabel('选择托管证书', { exact: true }).selectOption(managedDomain);
    assert.equal(await certificate.inputValue(), managedPath);
    assert.equal(await certificates.getByLabel('私钥', { exact: true }).first().inputValue(), managedPath);
    await viewPaths.click();
    await certificate.fill('/etc/vela-fixture/cert.pem');
    await certificate.blur();
    await certificateMode('文件内容').click();
    assert.equal(await certificate.evaluate((field) => field.tagName), 'TEXTAREA');
    await certificate.fill('synthetic certificate text');
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await editBack.click();
    assert.equal(await certificates.isVisible(), true);
    assert.equal(await certificate.evaluate((field) => field === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await certificateMode('文件路径').click();
    assert.equal(await certificate.inputValue(), '/etc/vela-fixture/cert.pem');
    await certificateMode('文件内容').click();
    assert.equal(await certificate.inputValue(), 'synthetic certificate text');
    await certificateMode('文件路径').click();
    const keyFile = certificates.getByLabel('私钥', { exact: true }).first();
    await keyFile.fill('/etc/vela-fixture/key.pem');
    await keyFile.blur();
    await certificates.getByRole('button', { name: '添加', exact: true }).click();
    assert.equal(await certificates.getByLabel('公钥', { exact: true }).count(), 2);
    await certificates.getByRole('button', { name: '移除', exact: true }).last().click();
    assert.equal(await certificate.inputValue(), '/etc/vela-fixture/cert.pem');
    assert.equal(await keyFile.inputValue(), '/etc/vela-fixture/key.pem');
    await page.screenshot({ path: output + '/' + theme + '-security-certificates.png', animations: 'disabled' });
    await closeSecurityDetail(editSave);
    assert.equal(await sni.inputValue(), managedDomain);
    await sni.fill('vela.example.invalid');
    await sni.blur();
    const handshake = await openSecurityDetail('handshake');
    await checkMobileFields(handshake);
    await page.screenshot({ path: output + '/' + theme + '-security-tls-handshake.png', animations: 'disabled' });
    await closeSecurityDetail();
    const peer = await openSecurityDetail('peer');
    const fingerprintInput = peer.getByRole('textbox', { name: '固定对端证书 SHA-256' });
    const pinButtons = peer.getByRole('button', { name: /证书填充|获取哈希/ });
    await pinButtons.first().click();
    const message = page.locator('.ant-message-notice').getByText('合成证书读取失败。', { exact: true });
    await message.waitFor();
    const messageBounds = await message.boundingBox();
    assert.ok(messageBounds.y > 422 && messageBounds.y + messageBounds.height < 844 - 34);
    await message.waitFor({ state: 'hidden' });
    const syntheticFingerprint = 'ab'.repeat(32);
    await fingerprintInput.fill(syntheticFingerprint);
    await fingerprintInput.press('Enter');
    await checkMobileFields(peer);
    const fingerprintRect = await fingerprintInput.boundingBox();
    const pinCertRect = await pinButtons.first().boundingBox();
    assert.ok(pinCertRect.y >= fingerprintRect.y + fingerprintRect.height);
    await page.screenshot({ path: output + '/' + theme + '-security-peer.png', animations: 'disabled' });
    await closeSecurityDetail(editSave);
    await openSecurityDetail('peer');
    assert.equal(await peer.getByText(syntheticFingerprint, { exact: true }).count(), 1);
    await peer.getByRole('button', { name: '移除 ' + syntheticFingerprint }).click();
    await closeSecurityDetail();
    const ech = await openSecurityDetail('ech');
    const echConfig = ech.getByRole('textbox', { name: 'ECH 配置列表', exact: true });
    const echPreset = ech.getByRole('combobox', { name: '预设组合' });
    const longConfig = 'sample.example.invalid+https://dns.example.invalid/' + 'long-path/'.repeat(10);
    await echConfig.fill(longConfig);
    await echConfig.blur();
    await checkMobileFields(ech);
    const echTransport = ech.getByRole('switch', { name: 'ECH Sockopt' });
    await echTransport.click();
    assert.equal(await echTransport.getAttribute('aria-checked'), 'true');
    await checkMobileFields(ech);
    await echTransport.click();
    await ech.evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: output + '/' + theme + '-security-ech-overview.png', animations: 'disabled' });
    await echPreset.selectOption('__advanced__');
    const customDomain = ech.getByRole('combobox', { name: 'ECH 解析域名', exact: true });
    await customDomain.selectOption('__custom__');
    await ech.getByRole('textbox', { name: 'ECH 解析域名', exact: true }).fill('preview.example.invalid');
    const getEch = ech.getByRole('button', { name: '获取新 ECH 证书', exact: true });
    await getEch.click();
    await ech.getByTestId('ech-existing-not-dynamic').waitFor();
    assert.equal(await echConfig.inputValue(), 'synthetic-ech-list');
    const applyEch = ech.getByTestId('ech-dynamic-apply');
    const echConfirm = ech.getByTestId('ech-dynamic-overwrite-warning');
    await applyEch.click();
    await echConfirm.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(await echConfig.inputValue(), 'synthetic-ech-list');
    await applyEch.click();
    await echConfirm.getByRole('button', { name: '覆盖并清空本地密钥', exact: true }).click();
    assert.equal(await ech.getByLabel('ECH key', { exact: true }).inputValue(), '');
    assert.match(await echConfig.inputValue(), /^preview\.example\.invalid\+https:/);
    await checkMobileFields(ech);
    await page.screenshot({ path: output + '/' + theme + '-security-ech.png', animations: 'disabled' });
    await closeSecurityDetail(editSave);
    await openSecurityDetail('ech');
    assert.match(await echConfig.inputValue(), /^preview\.example\.invalid\+https:/);
    await echConfig.fill('');
    await echConfig.blur();
    await closeSecurityDetail();
    await backToCreate();
    const sniffing = await openSection('sniffing');
    const sniffingEnabled = sniffing.getByRole('switch', { name: '启用', exact: true });
    const sniffingTargets = sniffing.getByRole('group', { name: '目标覆盖', exact: true });
    const sniffingExclusions = sniffing.locator('[data-sniffing-exclusions]');
    assert.equal(await sniffingEnabled.getAttribute('aria-checked'), 'false');
    assert.equal(await sniffingExclusions.count(), 0);
    assert.equal(await sniffingTargets.count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-sniffing-disabled.png', animations: 'disabled' });
    await sniffingEnabled.click();
    const targetButtons = sniffingTargets.getByRole('button');
    assert.deepEqual(await targetButtons.allTextContents(), ['HTTP', 'TLS', 'QUIC', 'FakeDNS']);
    await page.evaluate(async () => { await document.fonts.ready; });
    const checkTargetInk = async () => {
      const pixels = await page.screenshot({ animations: 'disabled', scale: 'css' });
      const gaps = await sniffingTargets.evaluate(async (group, encoded) => {
        const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        const { data, width } = context.getImageData(0, 0, canvas.width, canvas.height);
        return [...group.querySelectorAll(':scope > button')].map((button) => {
          const box = button.getBoundingClientRect();
          const left = Math.round(box.left);
          const right = Math.round(box.right);
          const top = Math.round(box.top);
          const bottom = top + Math.round(box.height);
          const background = (top + 8) * width * 4 + (left + 6) * 4;
          const rows = [];
          for (let y = top + 6; y < bottom - 6; y++) {
            for (let x = left + 6; x < right - 6; x++) {
              const pixel = (y * width + x) * 4;
              if ([0, 1, 2].some((channel) => Math.abs(data[pixel + channel] - data[background + channel]) >= 85)) {
                rows.push(y);
                break;
              }
            }
          }
          return {
            label: button.textContent,
            above: rows.length ? rows[0] - top : -1,
            below: rows.length ? bottom - 1 - rows.at(-1) : -1,
          };
        });
      }, pixels.toString('base64'));
      for (const item of gaps) {
        const tolerance = item.label === 'QUIC' ? 3 : 2;
        assert.ok(item.above > 0 && item.below > 0 && Math.abs(item.above - item.below) <= tolerance,
          JSON.stringify(item));
      }
      return gaps;
    };
    const checkTargetSpacing = async () => {
      const measurements = await targetButtons.evaluateAll((buttons) => buttons.map((button) => {
        const box = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        const style = getComputedStyle(button);
        return {
          label: button.textContent,
          left: text.left - box.left - parseFloat(style.borderLeftWidth),
          right: box.right - text.right - parseFloat(style.borderRightWidth),
          top: box.top,
          inside: box.left >= 12 && box.right <= 378,
        };
      }));
      assert.equal(new Set(measurements.map(({ top }) => top)).size, 1);
      for (const item of measurements) {
        assert.ok(item.inside && item.left >= 10 - 0.03 && item.right >= 10 - 0.03 &&
          Math.abs(item.left - item.right) < 1, JSON.stringify(item));
      }
      return measurements;
    };
    const selectedTargetSpacing = await checkTargetSpacing();
    const selectedTargetInk = await checkTargetInk();
    const fakeDnsTarget = sniffingTargets.getByRole('button', { name: 'FakeDNS', exact: true });
    await fakeDnsTarget.click();
    assert.equal(await fakeDnsTarget.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await checkTargetSpacing(), selectedTargetSpacing);
    await checkTargetInk();
    console.log(theme, 'sniffing button glyph gaps', JSON.stringify(selectedTargetInk));
    await fakeDnsTarget.click();
    const quicTarget = sniffingTargets.getByRole('button', { name: 'QUIC', exact: true });
    assert.equal(await quicTarget.getAttribute('aria-pressed'), 'true');
    await quicTarget.click();
    const metadataOnly = sniffing.getByRole('switch', { name: '仅元数据', exact: true });
    const routeOnly = sniffing.getByRole('switch', { name: '仅路由', exact: true });
    await metadataOnly.click();
    await routeOnly.click();
    const sniffingLayout = await sniffing.evaluate((surface) => {
      const settings = surface.querySelector('[data-sniffing-settings]');
      const exclusions = surface.querySelector('[data-sniffing-exclusions]');
      const settingsRect = settings.getBoundingClientRect();
      const excludedRect = exclusions.getBoundingClientRect();
      const controls = [...surface.querySelectorAll('button, input')].map((element) => {
        const { x, right, width, height } = element.getBoundingClientRect();
        return { x, right, width, height };
      });
      return {
        sides: [settingsRect.left, 390 - settingsRect.right, excludedRect.left, 390 - excludedRect.right],
        gap: excludedRect.top - settingsRect.bottom,
        rowHeights: [...settings.querySelectorAll('[data-kind="toggle"]')].map((row) => row.getBoundingClientRect().height),
        labels: [...surface.querySelectorAll('.vela-basic-field > label, .vela-sniffing-label')]
          .map((label) => getComputedStyle(label).fontSize),
        touchTargets: controls.every(({ x, right, width, height }) => x >= 12 && right <= 378 && width >= 44 && height >= 44),
      };
    });
    assert.deepEqual(sniffingLayout, {
      sides: [12, 12, 12, 12], gap: 12, rowHeights: [52, 52, 52], labels: Array(6).fill('17px'), touchTargets: true,
    });
    const tagFrames = await sniffingExclusions.locator('.vela-form-tag-entry').evaluateAll((entries) => entries.map((entry) => {
      const input = entry.querySelector('input');
      const add = entry.querySelector('button');
      const outer = entry.getBoundingClientRect();
      const text = input.getBoundingClientRect();
      const button = add.getBoundingClientRect();
      return {
        border: getComputedStyle(entry).borderLeftWidth,
        inputFill: getComputedStyle(input).backgroundColor,
        inputLeft: text.left - outer.left,
        addRight: outer.right - button.right,
        inside: text.right <= button.left && text.top >= outer.top && text.bottom <= outer.bottom,
      };
    }));
    assert.deepEqual(tagFrames, Array.from({ length: 2 }, () => ({
      border: '1px', inputFill: 'rgba(0, 0, 0, 0)', inputLeft: 1, addRight: 1, inside: true,
    })));
    const sniffingGlass = await editor.evaluate((form) => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const footer = form.querySelector('footer');
      return {
        topBlur: getComputedStyle(brand, '::before').backdropFilter,
        bottomBlur: getComputedStyle(footer).backdropFilter,
        bottomFill: getComputedStyle(footer).backgroundColor,
        bottomMask: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').maskImage,
        edgeFill: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').backgroundColor,
      };
    });
    assert.deepEqual(sniffingGlass, homeGlass);
    const excludedIp = sniffing.getByLabel('排除的 IP', { exact: true });
    await excludedIp.fill('192.0.2.0/24,198.51.100.0/24');
    await sniffing.getByRole('button', { name: '移除 198.51.100.0/24', exact: true }).click();
    const excludedDomain = sniffing.getByLabel('排除的域名', { exact: true });
    await excludedDomain.fill('domain:preview.example.invalid');
    assert.deepEqual(await excludedDomain.evaluate((input) => ({
      inputOutline: getComputedStyle(input).outlineStyle,
      frameOutline: getComputedStyle(input.parentElement).outlineWidth,
    })), { inputOutline: 'none', frameOutline: '2px' });
    await page.screenshot({ path: output + '/' + theme + '-sniffing-input-focused.png', animations: 'disabled' });
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => {
      if (!document.documentElement.hasAttribute('data-vela-keyboard')) return false;
      const field = document.activeElement.getBoundingClientRect();
      const body = document.querySelector('.vela-inbound-settings-scroll').getBoundingClientRect();
      const footer = document.querySelector('.vela-inbound-settings-actions').getBoundingClientRect();
      return field.top >= body.top && field.bottom <= footer.top && footer.bottom <= 451;
    });
    await editBack.click();
    assert.equal(await sniffing.isVisible(), true);
    assert.equal(await excludedDomain.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await sniffingEnabled.click();
    assert.equal(await sniffingExclusions.count(), 0);
    await sniffingEnabled.click();
    assert.equal(await quicTarget.getAttribute('aria-pressed'), 'false');
    assert.equal(await metadataOnly.getAttribute('aria-checked'), 'true');
    assert.equal(await routeOnly.getAttribute('aria-checked'), 'true');
    await sniffing.getByText('192.0.2.0/24', { exact: true }).waitFor();
    await sniffing.getByText('domain:preview.example.invalid', { exact: true }).waitFor();
    await editor.locator('.vela-inbound-settings-scroll').evaluate((scroll) => { scroll.scrollTop = 0; });
    await page.screenshot({ path: output + '/' + theme + '-sniffing.png', animations: 'disabled' });
    await backToCreate();
    const advanced = await openSection('advanced');
    const slice = advanced.getByLabel('编辑范围', { exact: true });
    const advancedJson = advanced.locator('textarea:visible');
    assert.deepEqual(await slice.locator('option').allTextContents(), ['全部', '设置', '传输', '嗅探']);
    await slice.selectOption({ label: '设置' });
    const settings = await advancedJson.inputValue();
    const advancedLayout = await advanced.evaluate((surface) => {
      const scope = surface.querySelector('.vela-basic-field');
      const editorCard = surface.querySelector('[data-advanced-slice]:not([hidden])');
      const picker = scope.querySelector('select');
      const textarea = editorCard.querySelector('textarea');
      const scopeCard = scope.parentElement.getBoundingClientRect();
      const editor = editorCard.getBoundingClientRect();
      return {
        sides: [scopeCard.left, 390 - scopeCard.right, editor.left, 390 - editor.right],
        gap: editor.top - scopeCard.bottom,
        row: scope.getBoundingClientRect().height,
        pickerHeight: picker.getBoundingClientRect().height,
        labelSize: getComputedStyle(scope.querySelector('label')).fontSize,
        editorSize: getComputedStyle(textarea).fontSize,
      };
    });
    assert.deepEqual(advancedLayout, {
      sides: [12, 12, 12, 12], gap: 12, row: 52, pickerHeight: 44, labelSize: '17px', editorSize: '16px',
    });
    const restingEditorHeight = await advancedJson.evaluate((textarea) => textarea.getBoundingClientRect().height);
    assert.ok(restingEditorHeight > 260);
    const advancedGlass = await editor.evaluate((form) => {
      const brand = document.querySelector('.vela-brand-header[data-panel]');
      const footer = form.querySelector('footer');
      return {
        topBlur: getComputedStyle(brand, '::before').backdropFilter,
        bottomBlur: getComputedStyle(footer).backdropFilter,
        bottomFill: getComputedStyle(footer).backgroundColor,
        bottomMask: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').maskImage,
        edgeFill: getComputedStyle(document.querySelector('.vela-panel-surface'), '::after').backgroundColor,
      };
    });
    assert.deepEqual(advancedGlass, homeGlass);
    await advancedJson.fill('{"settings":');
    await advanced.getByRole('status').filter({ hasText: '请输入有效的 JSON 对象' }).waitFor();
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => {
      if (!document.documentElement.hasAttribute('data-vela-keyboard')) return false;
      const textarea = document.activeElement;
      if (textarea?.tagName !== 'TEXTAREA') return false;
      const field = textarea.getBoundingClientRect();
      const footer = document.querySelector('.vela-inbound-settings-actions').getBoundingClientRect();
      const body = document.querySelector('.vela-inbound-settings-scroll').getBoundingClientRect();
      const message = document.getElementById(textarea.getAttribute('aria-describedby'))?.getBoundingClientRect();
      return message && field.top >= body.top && message.bottom <= footer.top && footer.bottom <= 451;
    });
    await page.screenshot({ path: output + '/' + theme + '-advanced-keyboard.png', animations: 'disabled' });
    await editBack.click();
    assert.equal(await advanced.isVisible(), true);
    assert.equal(await advancedJson.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    assert.equal(await advancedJson.evaluate((textarea) => textarea.getBoundingClientRect().height), restingEditorHeight);
    await slice.selectOption({ label: '全部' });
    await slice.selectOption({ label: '设置' });
    assert.equal(await advancedJson.inputValue(), '{"settings":');
    await slice.selectOption({ label: '传输' });
    await backToCreate();
    await editSave.click();
    await validation.getByRole('button', { name: /设置的 JSON 无效/ }).click();
    await page.waitForURL('**/panel/inbounds/new/advanced');
    assert.equal(posts.filter((post) => post.key === 'inbounds/add').length, 0);
    assert.equal(await advancedJson.inputValue(), '{"settings":');
    await advancedJson.fill('{"settings":[]}');
    await advancedJson.blur();
    assert.equal(await advancedJson.getAttribute('aria-invalid'), 'true');
    await advanced.getByRole('status').filter({ hasText: '请输入有效的 JSON 对象' }).waitFor();
    await editSave.click();
    assert.equal(posts.filter((post) => post.key === 'inbounds/add').length, 0);
    await advancedJson.fill(settings);
    await advancedJson.blur();
    assert.equal(await advancedJson.getAttribute('aria-invalid'), null);
    await validation.waitFor({ state: 'hidden' });
    await page.screenshot({ path: output + '/' + theme + '-advanced.png', animations: 'disabled' });
    await slice.selectOption({ label: '全部' });
    const fullInbound = JSON.parse(await advancedJson.inputValue());
    fullInbound.port = 44001;
    await advancedJson.fill(JSON.stringify(fullInbound, null, 2));
    await advancedJson.blur();
    await backToCreate();
    await openSection('basic');
    assert.equal(await remark.inputValue(), '合成新增草稿');
    assert.equal(await expiry.inputValue(), expiryInput);
    assert.equal(await port.inputValue(), '44001');
    await page.screenshot({ path: output + '/' + theme + '-create.png', animations: 'disabled' });
    await backToCreate();
    await openSection('stream');
    assert.equal(await wsPath.inputValue(), '/vela-preview');
    const createRequest = (response) => response.url().endsWith('/inbounds/add');
    await Promise.all([page.waitForResponse(createRequest), editSave.click()]);
    const createFailure = page.getByRole('dialog', { name: '入站保存失败', exact: true });
    await createFailure.getByText('创建失败，请稍后重试。', { exact: true }).waitFor();
    assert.equal(await wsHost.inputValue(), 'ws.example.invalid');
    assert.equal(await wsPath.inputValue(), '/vela-preview');
    const createBody = new URLSearchParams(posts.find((post) => post.key === 'inbounds/add').body);
    assert.equal(createBody.get('remark'), '合成新增草稿');
    assert.equal(createBody.get('protocol'), 'vless');
    assert.equal(createBody.get('port'), '44001');
    assert.equal(Number(createBody.get('expiryTime')), expiryMillis);
    const streamSettings = JSON.parse(createBody.get('streamSettings'));
    assert.equal(streamSettings.network, 'ws');
    assert.equal(streamSettings.security, 'tls');
    assert.equal(streamSettings.tlsSettings.serverName, 'vela.example.invalid');
    assert.equal(streamSettings.tlsSettings.certificates[0].certificateFile, '/etc/vela-fixture/cert.pem');
    assert.equal(streamSettings.tlsSettings.certificates[0].keyFile, '/etc/vela-fixture/key.pem');
    assert.equal(streamSettings.wsSettings.host, 'ws.example.invalid');
    assert.equal(streamSettings.wsSettings.path, '/vela-preview');
    assert.deepEqual(streamSettings.wsSettings.headers, { 'X-Vela-Example': 'synthetic-value' });
    assert.equal(streamSettings.httpupgradeSettings, undefined);
    assert.equal(streamSettings.xhttpSettings, undefined);
    assert.equal(streamSettings.xdriveSettings, undefined);
    assert.ok(!streamSettings.finalmask?.udp?.some(({ type }) => type === 'mkcp-legacy'));
    assert.deepEqual(JSON.parse(createBody.get('sniffing')), {
      enabled: true,
      destOverride: ['http', 'tls', 'fakedns'],
      metadataOnly: true,
      routeOnly: true,
      ipsExcluded: ['192.0.2.0/24'],
      domainsExcluded: ['domain:preview.example.invalid'],
    });
    addSucceeds = true;
    await Promise.all([page.waitForResponse(createRequest), createFailure.getByRole('button', { name: '重试', exact: true }).click()]);
    await page.waitForURL('**/panel/inbounds');
    await page.goto(origin + '/panel/inbounds/1/edit/basic', { waitUntil: 'domcontentloaded' });
    await editor.getByRole('heading', { name: baseHeading, exact: true }).waitFor();
    await editBack.click();
    await page.waitForURL('**/panel/inbounds/1/edit');
    await editBack.click();
    await page.waitForURL('**/panel/inbounds');
    exposeCloneTargets = true;
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/nodes/list')),
      page.reload({ waitUntil: 'domcontentloaded' }),
    ]);
    await selectAction('克隆');
    await openTask('clone');
    const cloneTarget = taskSurface.getByRole('combobox', { name: '部署到' });
    await cloneTarget.click();
    await picker.getByRole('button', { name: '演示节点', exact: true }).click();
    assert.equal(await picker.getByRole('button', { name: /离线样例/ }).isDisabled(), true);
    await picker.getByRole('button', { name: '完成', exact: true }).click();
    const cloneAction = taskSurface.locator('.vela-mobile-panel-footer .ant-btn-primary');
    const postedClones = () => posts.filter((post) => post.key === 'inbounds/add').slice(2).map(
      (post) => new URLSearchParams(post.body).get('nodeId'),
    );
    await cloneAction.click();
    await dismissFailure('创建失败，请稍后重试。');
    await cloneTarget.getByText('演示节点', { exact: true }).waitFor();
    assert.equal(await cloneTarget.getByText('本地面板', { exact: true }).count(), 0);
    assert.deepEqual(postedClones().map((id) => id === '' ? null : id), [null, '7']);
    await page.screenshot({ path: output + '/' + theme + '-clone.png', animations: 'disabled' });
    nodeCloneSucceeds = true;
    await Promise.all([page.waitForResponse(createRequest), cloneAction.click()]);
    await page.waitForURL('**/panel/inbounds/actions/record-actions?id=1');
    assert.deepEqual(postedClones().map((id) => id === '' ? null : id), [null, '7', '7']);

    await page.goto(origin + '/panel/inbounds/new/basic', { waitUntil: 'domcontentloaded' });
    const basic = editor.locator('[data-section="basic"]:visible');
    await basic.waitFor();
    const enable = basic.getByRole('switch', { name: '启用', exact: true });
    const deploy = basicDetail('node');
    const chooseNode = (name) => deploy.getByRole('button', { name, exact: true });
    const listen = basic.getByRole('textbox', { name: '地址', exact: true });
    const strategy = basic.getByLabel('分享地址策略', { exact: true });
    const shareAddress = basic.getByRole('textbox', { name: '自定义分享地址', exact: true });
    const sort = basic.getByRole('spinbutton', { name: '订阅排序', exact: true });
    const exclude = basic.getByRole('switch', { name: '从订阅中排除', exact: true });
    const disableFlow = basic.getByRole('switch', { name: '禁用 XTLS flow', exact: true });
    const total = basic.getByRole('spinbutton', { name: '总流量 (GB)', exact: true });
    const reset = basic.getByRole('combobox', { name: '流量重置', exact: true });
    const resetDay = basic.getByRole('spinbutton', { name: '每月重置日', exact: true });
    const preserve = basic.getByRole('switch', { name: '保留用户用量', exact: true });
    const resetSheet = page.locator('.vela-form-choice-sheet:visible');
    const resetChoices = resetSheet.locator('.vela-form-picker-options button');
    const selectReset = async (label) => {
      await reset.tap();
      await resetSheet.getByRole('heading', { name: '流量重置', exact: true }).waitFor();
      await resetChoices.filter({ hasText: label }).tap();
      await resetSheet.waitFor({ state: 'hidden' });
      assert.equal(await reset.innerText(), label);
    };
    await basicInline('remark');
    assert.equal(await enable.getAttribute('aria-checked'), 'true');
    await enable.click();
    await openBasicDetail('protocol');
    await options.filter({ hasText: /^MTPROTO$/i }).click();
    await basicDirectory.waitFor();
    assert.equal(await basicDetail('share').count(), 0);
    await openBasicDetail('subscription');
    assert.equal(await disableFlow.count(), 0);
    await finishBasic();
    await openBasicDetail('protocol');
    await options.filter({ hasText: /^VLESS$/i }).click();
    await basicDirectory.waitFor();
    await openBasicDetail('node');
    assert.equal(await deploy.getByRole('button', { name: /离线样例/ }).isDisabled(), true);
    await chooseNode('演示节点').click();
    await basicDirectory.waitFor();
    assert.match(await basicLink('node').textContent(), /演示节点/);
    await openBasicDetail('node');
    await chooseNode('本地面板').click();
    await basicDirectory.waitFor();
    assert.match(await basicLink('node').textContent(), /本地面板/);
    await openBasicDetail('node');
    await chooseNode('演示节点').click();
    await basicDirectory.waitFor();
    await basicInline('listen');
    await listen.fill('@vela-fixture');
    await port.fill('0');
    await port.blur();
    assert.equal(await port.inputValue(), '0');
    assert.equal(await port.getAttribute('min'), '0');
    await listen.fill('192.0.2.10');
    assert.equal(await port.getAttribute('min'), '1');
    await port.fill('45678');
    await port.blur();
    assert.equal(await listen.inputValue(), '192.0.2.10');
    assert.equal(await port.inputValue(), '45678');
    await basicInline('share');
    await strategy.selectOption({ label: '节点地址' });
    assert.equal(await shareAddress.count(), 0);
    await strategy.selectOption({ label: '自定义' });
    await shareAddress.fill('https://edge.example.invalid:443');
    await shareAddress.blur();
    const beforeBasic = posts.filter((post) => post.key === 'inbounds/add').length;
    await editSave.click();
    const shareError = basicDetail('share').getByRole('alert').filter({ hasText: '不带协议和端口' });
    await shareError.waitFor();
    assert.equal(await shareAddress.getAttribute('aria-invalid'), 'true');
    assert.equal(posts.filter((post) => post.key === 'inbounds/add').length, beforeBasic);
    await backToCreate();
    await editSave.click();
    await validation.getByRole('button', { name: /请检查自定义分享地址/ }).click();
    await page.waitForURL('**/panel/inbounds/new/basic');
    await basicInline('share');
    await shareAddress.fill('edge.example.invalid');
    await shareAddress.blur();
    await shareError.waitFor({ state: 'hidden' });
    const shareLabelFits = await shareAddress.evaluate((input) => {
      const label = input.labels[0];
      return label.getBoundingClientRect().height <= parseFloat(getComputedStyle(label).lineHeight) + 0.5;
    });
    assert.equal(shareLabelFits, true);
    await openBasicDetail('subscription');
    await sort.fill('3');
    await sort.blur();
    await exclude.click();
    await disableFlow.click();
    await finishBasic();
    await basicInline('traffic');
    assert.equal(await total.inputValue(), '0');
    await total.press('End');
    await total.pressSequentially('500');
    assert.equal(await total.inputValue(), '500');
    await total.fill('00.25');
    assert.equal(await total.inputValue(), '0.25');
    await total.fill('0');
    assert.equal(await total.inputValue(), '0');
    await total.fill('2');
    await total.blur();
    assert.equal(await resetDay.count(), 0);
    assert.equal(await preserve.count(), 0);
    assert.equal(await basicDetail('traffic').locator('select').count(), 0);
    await reset.tap();
    await resetSheet.waitFor();
    assert.deepEqual(await resetChoices.allTextContents(), ['从不', '每小时', '每日', '每周', '每月']);
    assert.equal(await resetChoices.first().getAttribute('aria-pressed'), 'true');
    await page.screenshot({ path: output + '/' + theme + '-basic-traffic-reset-sheet.png', animations: 'disabled' });
    await resetSheet.getByRole('button', { name: '返回', exact: true }).tap();
    await resetSheet.waitFor({ state: 'hidden' });
    assert.equal(await reset.innerText(), '从不');
    for (const label of ['每小时', '每日', '每周']) {
      await selectReset(label);
      assert.equal(await resetDay.count(), 0);
      await preserve.waitFor();
    }
    await selectReset('从不');
    assert.equal(await preserve.count(), 0);
    await selectReset('每月');
    await resetDay.fill('23');
    await resetDay.blur();
    await preserve.click();
    assert.equal(await basicDetail('traffic').locator('.vela-basic-fields').count(), 1);
    assert.equal(await total.getAttribute('aria-describedby') !== null, true);
    await basicDetail('traffic').getByText('填写 0 表示不限流量', { exact: true }).waitFor();
    const trafficPositions = await basicDetail('traffic').locator('.vela-basic-field').evaluateAll((rows) => rows.map((row) => {
      const label = row.querySelector('label').getBoundingClientRect();
      const target = row.querySelector('input, select, button').getBoundingClientRect();
      return [Math.abs(label.top + label.height / 2 - target.top - target.height / 2), target.height, label.right <= target.left];
    }));
    assert.ok(trafficPositions.every(([delta, height, ordered]) => delta <= 1 && height >= 44 && ordered),
      JSON.stringify(trafficPositions));
    await total.scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/' + theme + '-basic-traffic-inline.png', animations: 'disabled' });
    await basicScroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    assert.ok(await basicScroll.evaluate((el) => el.scrollTop) > 0, 'the settings can scroll');
    await basicInline('expiry');
    await expiry.fill(expiryInput);
    await expiry.blur();
    await basic.locator('.vela-basic-date').getByRole('button').click();
    assert.equal(await expiry.inputValue(), '');
    await expiry.fill(expiryInput);
    await expiry.blur();
    assert.equal(await validation.count(), 0);
    assert.equal(await shareAddress.inputValue(), 'edge.example.invalid');
    assert.equal(await total.inputValue(), '2');
    assert.equal(await reset.innerText(), '每月');
    assert.equal(await expiry.inputValue(), expiryInput);
    assert.equal(posts.filter((post) => post.key === 'inbounds/add').length, beforeBasic);
    const switchMetrics = [];
    for (const [key, names] of [
      ['remark', ['启用']],
      ['subscription', ['从订阅中排除', '禁用 XTLS flow']],
      ['traffic', ['保留用户用量']],
    ]) {
      if (key === 'subscription') await openBasicDetail(key);
      else await basicInline(key);
      for (const name of names) {
        const toggle = basicDetail(key).getByRole('switch', { name, exact: true });
        await toggle.scrollIntoViewIfNeeded();
        const measured = await toggle.evaluate((element) => {
          const row = element.closest('.vela-basic-field');
          const label = row.querySelector('label');
          const { x, y, width, height } = element.getBoundingClientRect();
          const mid = y + height / 2;
          const labelRect = label.getBoundingClientRect();
          return {
            rowHeight: row.getBoundingClientRect().height,
            labelSize: getComputedStyle(label).fontSize,
            sameCenter: Math.abs(labelRect.top + labelRect.height / 2 - mid) <= 1,
            hit44: [-21, 21].every((offset) =>
              document.elementFromPoint(x + width / 2, mid + offset)?.closest('[role="switch"]') === element &&
              document.elementFromPoint(x + width / 2 + offset, mid)?.closest('[role="switch"]') === element,
            ),
          };
        });
        assert.ok(measured.rowHeight >= 52, name + JSON.stringify(measured));
        assert.equal(measured.labelSize, '17px', name);
        assert.equal(measured.sameCenter, true, name);
        assert.equal(measured.hit44, true, name);
        switchMetrics.push([name, measured]);
      }
      if (key === 'subscription') await finishBasic();
    }
    console.log(theme, 'Vela basic switch measurements', JSON.stringify(switchMetrics));
    await basicScroll.evaluate((scroll) => { scroll.scrollTop = 0; });
    await page.screenshot({ path: output + '/' + theme + '-basic-create-directory.png', animations: 'disabled' });
    await Promise.all([page.waitForResponse(createRequest), editSave.click()]);
    await page.waitForURL('**/panel/inbounds');
    const basicBody = new URLSearchParams(posts.findLast((post) => post.key === 'inbounds/add').body);
    const expected = {
      enable: 'false',
      nodeId: '7',
      protocol: 'vless',
      listen: '192.0.2.10',
      port: '45678',
      shareAddrStrategy: 'custom',
      shareAddr: 'edge.example.invalid',
      subSortIndex: '3',
      excludeFromSub: 'true',
      disableFlow: 'true',
      total: String(2 * 1024 ** 3),
      trafficReset: 'monthly',
      trafficResetDay: '23',
      preserveClientTraffic: 'true',
      expiryTime: String(expiryMillis),
    };
    for (const [key, value] of Object.entries(expected)) assert.equal(basicBody.get(key), value, key);

    await page.goto(origin + '/panel/inbounds/1/edit/basic', { waitUntil: 'domcontentloaded' });
    await basic.waitFor();
    assert.equal(await enable.count(), 0);
    await openBasicDetail('protocol');
    assert.equal(await options.count(), 1);
    assert.equal(await options.first().isDisabled(), true);
    assert.equal(await options.first().getAttribute('aria-pressed'), 'true');
    await backToBasic();
    await openBasicDetail('node');
    assert.equal(await chooseNode('本地面板').isDisabled(), true);
    await backToBasic();
    await basicInline('traffic');
    await selectReset('每周');
    assert.equal(await resetDay.count(), 0);
    await Promise.all([page.waitForResponse(editRequest), editSave.tap()]);
    await page.waitForURL('**/panel/inbounds');
    assert.equal(new URLSearchParams(posts.findLast((post) => post.key === 'inbounds/update/1').body).get('trafficReset'), 'weekly');
    await page.goto(origin + '/panel/inbounds/new/basic', { waitUntil: 'domcontentloaded' });
    await basicDirectory.waitFor();
    await openBasicDetail('protocol');
    await options.filter({ hasText: /^http$/i }).click();
    await basicDirectory.waitFor();
    await backToCreate();
    await openSection('protocol');
    const httpAccounts = await openProtocolGroup('accounts');
    const existingHttpCount = await httpAccounts.locator('[data-protocol-account]').count();
    await httpAccounts.getByRole('button', { name: '添加', exact: true }).click();
    const syntheticAccount = httpAccounts.locator('[data-protocol-account]').last();
    await syntheticAccount.getByLabel('用户名', { exact: true }).fill('synthetic-http-account');
    await syntheticAccount.getByLabel('密码', { exact: true }).fill('synthetic-http-password');
    await closeProtocolGroup(editSave);
    const httpConnection = protocolInline;
    assert.equal(await protocolSection.locator('[data-protocol-link="connection"]').count(), 0);
    assert.equal(new URL(page.url()).searchParams.has('field'), false);
    await httpConnection.getByRole('switch').click();
    await Promise.all([page.waitForResponse(createRequest), editSave.click()]);
    await page.waitForURL('**/panel/inbounds');
    const httpBody = new URLSearchParams(posts.findLast((post) => post.key === 'inbounds/add').body);
    assert.equal(httpBody.get('protocol'), 'http');
    const httpSettings = JSON.parse(httpBody.get('settings'));
    assert.equal(httpSettings.accounts.length, existingHttpCount + 1);
    assert.deepEqual(httpSettings.accounts.at(-1), {
      user: 'synthetic-http-account', pass: 'synthetic-http-password',
    });
    assert.equal(httpSettings.allowTransparent, true);

    await page.goto(origin + '/panel/inbounds/1/edit/basic?field=listen', { waitUntil: 'domcontentloaded' });
    await basicDetail('listen').waitFor();
    assert.equal(await port.inputValue(), '4100');
    await editBack.click();
    await page.waitForURL('**/panel/inbounds/1/edit/basic');
    await basicInline('listen');

    exposeFilterTargets = true;
    await page.goto(origin + '/panel/inbounds', { waitUntil: 'domcontentloaded' });
    const nodeFilter = page.locator('.vela-inbound-node-filter button');
    await nodeFilter.getByText('全部', { exact: true }).waitFor();
    await searchToggle.click();
    await search.fill('备用');
    await nodeFilter.click();
    await openTask('node-filter');
    const nodeChoice = taskSurface.locator('[data-setting-option]');
    assert.equal(await nodeChoice.count(), 6);
    assert.equal(await nodeChoice.filter({ hasText: /^全部$/ }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.ant-drawer, .vela-action-sheet').count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-node-filter.png', animations: 'disabled' });
    const nodeSearch = taskSurface.getByRole('searchbox');
    await nodeSearch.fill('演示节点 7');
    assert.equal(await nodeChoice.count(), 1);
    await page.evaluate(() => window.setPreviewViewport(435, 16));
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-vela-keyboard'));
    await taskBack.click();
    assert.equal(await nodeSearch.inputValue(), '演示节点 7');
    assert.equal(await nodeSearch.evaluate((input) => input === document.activeElement), false);
    await page.evaluate(() => window.setPreviewViewport(844));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-vela-keyboard'));
    await nodeChoice.first().click();
    await page.waitForURL('**/panel/inbounds');
    await nodeFilter.getByText('演示节点 7', { exact: true }).waitFor();
    assert.equal(await search.inputValue(), '备用');
    await search.fill('');
    assert.equal(await rows.count(), 1);
    assert.equal(await rows.first().getAttribute('data-inbound-id'), '2');
    await nodeFilter.click();
    await openTask('node-filter');
    assert.equal(await nodeChoice.filter({ hasText: '演示节点 7' }).getAttribute('aria-pressed'), 'true');
    await nodeChoice.filter({ hasText: '本机（此面板）' }).click();
    await page.waitForURL('**/panel/inbounds');
    assert.deepEqual(await rows.evaluateAll((items) => items.map((row) => row.dataset.inboundId)), ['1', '3']);

    await page.goto(origin + '/panel/inbounds/new/basic', { waitUntil: 'domcontentloaded' });
    await basicDirectory.waitFor();
    await openBasicDetail('protocol');
    await options.filter({ hasText: /^hysteria$/i }).click();
    await basicDirectory.waitFor();
    const hysteriaDraft = '合成 Hysteria 入站';
    await remark.fill(hysteriaDraft);
    await remark.blur();
    const beforeHysteria = posts.filter(({ key }) => key === 'inbounds/add').length;
    await editSave.click();
    const certIssue = validation.getByRole('button', { name: /第 1 组缺少 TLS 证书/ });
    const keyIssue = validation.getByRole('button', { name: /第 1 组缺少 TLS 私钥/ });
    await certIssue.waitFor();
    assert.equal(await keyIssue.count(), 1);
    assert.equal(await validation.getByRole('listitem').count(), 2);
    assert.equal(await validation.getByText(/另有/).count(), 0);
    const noticeBounds = await validation.boundingBox();
    assert.ok(noticeBounds.x >= 0 && noticeBounds.x + noticeBounds.width <= 390);
    const issueButtonBounds = await keyIssue.boundingBox();
    assert.ok(issueButtonBounds.height >= 44);
    const noticeColor = await validation.locator('h2 .anticon').evaluate((icon) => getComputedStyle(icon).color);
    assert.equal(noticeColor, alertPink);
    await page.screenshot({ path: output + '/' + theme + '-validation-hysteria-basic.png', animations: 'disabled' });
    await keyIssue.click();
    await page.waitForURL('**/panel/inbounds/new/security?field=certificates');
    const hysteriaCert = editor.locator('[data-security-detail="certificates"]:visible');
    const keyPath = hysteriaCert.getByLabel('私钥', { exact: true });
    await keyPath.waitFor();
    const target = hysteriaCert.locator('[data-inbound-field$=".keyFile"]');
    assert.equal(await target.evaluate((element) => element === document.activeElement), true);
    assert.notEqual(await keyPath.evaluate((element) => element === document.activeElement), true);
    await page.screenshot({ path: output + '/' + theme + '-validation-hysteria-certificate.png', animations: 'disabled' });
    await keyPath.fill('/etc/vela-fixture/hysteria-key.pem');
    await keyPath.blur();
    await keyIssue.waitFor({ state: 'hidden' });
    assert.equal(await certIssue.isVisible(), true);
    const certPath = hysteriaCert.getByLabel('公钥', { exact: true });
    await certPath.fill('/etc/vela-fixture/hysteria-cert.pem');
    await certPath.blur();
    await validation.waitFor({ state: 'hidden' });
    await editBack.click();
    await page.waitForURL('**/panel/inbounds/new/security');
    await backToCreate();
    await openSection('basic');
    assert.equal(await remark.inputValue(), hysteriaDraft);
    assert.equal(posts.filter(({ key }) => key === 'inbounds/add').length, beforeHysteria);

    mutableInboundRecords = [];
    exposeFilterTargets = false;
    exposeCloneTargets = false;
    await page.goto(origin + '/panel/inbounds', { waitUntil: 'domcontentloaded' });
    await recordList.getByRole('status').getByText('无数据。', { exact: true }).waitFor();
    const listAction = page.getByRole('button', { name: '入站操作', exact: true });
    await listAction.waitFor();
    assert.equal(await rows.count(), 0);
    assert.equal(await batchBar.count(), 0);
    await page.screenshot({ path: output + '/' + theme + '-inbound-empty-list.png', animations: 'disabled' });

    await openOperations();
    const emptyOptions = operations.locator('.vela-inbound-operation-directory button');
    assert.deepEqual(await emptyOptions.allTextContents(), ['导入入站规则']);
    await page.screenshot({ path: output + '/' + theme + '-inbound-empty-operations.png', animations: 'disabled' });
    await importRow.click();
    await openTask('import');
    await json.fill(correctedImport);
    await json.blur();
    importSucceeds = true;
    await Promise.all([
      page.waitForResponse(importRequest),
      taskSurface.getByRole('button', { name: '导入', exact: true }).click(),
    ]);
    await page.waitForURL('**/panel/inbounds/actions/operations');
    const currentOperationsEntry = await page.evaluate(() => window.history.state.key);
    await operations.getByRole('button', { name: '批量管理', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/batch');
    await rows.first().getByRole('checkbox').click();
    assert.equal(await listAction.isVisible(), true);
    const listBody = page.locator('.inbounds-page .content-area');
    const batchBack = batchBar.getByRole('button', { name: '返回', exact: true });
    await batchBack.waitFor();
    assert.ok((await batchBack.boundingBox()).height >= 44);
    await page.screenshot({ path: output + '/' + theme + '-inbound-batch-back.png', animations: 'disabled' });
    await swipe(listBody, 185, 3);
    await page.waitForURL('**/panel/inbounds/actions/operations');
    await batchBar.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.history.state.key), currentOperationsEntry);
    assert.equal(await rows.count(), 1);
    assert.equal(await rows.first().getByRole('checkbox').count(), 0);
    await operations.getByRole('button', { name: '批量管理', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/batch');
    const restoredCheckbox = rows.first().getByRole('checkbox');
    assert.equal(await restoredCheckbox.isChecked(), false);
    await restoredCheckbox.click();
    await page.goBack();
    await page.waitForURL('**/panel/inbounds/actions/operations');
    assert.equal(await page.evaluate(() => window.history.state.key), currentOperationsEntry);
    await operations.getByRole('button', { name: '批量管理', exact: true }).click();
    await page.waitForURL('**/panel/inbounds/actions/batch');
    assert.equal(await restoredCheckbox.isChecked(), false);
    await restoredCheckbox.click();
    await bulkDelete.click();
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/inbounds/bulkDel')),
      bulkConfirmation.getByRole('button', { name: '删除', exact: true }).click(),
    ]);
    await bulkConfirmation.waitFor({ state: 'hidden' });
    await page.waitForURL('**/panel/inbounds/actions/operations');
    await batchBar.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.history.state.key), currentOperationsEntry);
    assert.deepEqual(await emptyOptions.allTextContents(), ['导入入站规则']);
    await closeTask();
    await recordList.getByRole('status').waitFor();
    assert.equal(await listAction.isVisible(), true);

    assert.equal(await page.evaluate(() => window.previewNativeEvents.some(([event, data]) =>
      ['web_app_setup_main_button', 'web_app_setup_back_button'].includes(event) && data.is_visible)), false);
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
