import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { saveManualJsonSample } from './manual-json-samples.mjs';
import { createSampleJson, importSampleByE2eBridge } from './e2e-json-fixtures.mjs';
import {
  startElectronApp,
  getAvailablePort,
  connectAndPrepareElectronPage,
  collectFailureArtifacts,
  readElectronMemorySnapshot,
} from './e2e-electron-app.mjs';
import { evaluate, waitFor, clickSelector, clickButtonByText, pressShortcut, insertText } from './e2e-cdp-helpers.mjs';
import { captureElectronScreenshot } from './e2e-screenshot.mjs';

const require = createRequire(import.meta.url);
const port = await getAvailablePort();
const app = await startElectronApp({
  appMain: path.resolve('dist-electron/main.js'),
  cwd: process.cwd(),
  electronCli: require.resolve('electron/cli.js'),
  port,
});
let cdp;
const ready = () =>
  waitFor(
    () =>
      evaluate(
        cdp,
        `!document.querySelector('.editor-processing-layer') && !document.querySelector('.large-json-viewer-loading')`
      ),
    'format ready'
  );
const view = async (mode) => {
  const headerControls = () =>
    evaluate(
      cdp,
      `Array.from(document.querySelectorAll('.json-view-switch button, .json-tree-search-trigger')).map(el => { const rect = el.getBoundingClientRect(); return [rect.x, rect.y, rect.width, rect.height]; })`
    );
  const before = await headerControls();
  await clickSelector(cdp, `.json-view-switch button:${mode === 'tree' ? 'last' : 'first'}-child`);
  if (mode === 'tree')
    await waitFor(() => evaluate(cdp, `Boolean(document.querySelector('.json-tree-row'))`), 'tree ready');
  else
    await waitFor(
      () =>
        evaluate(
          cdp,
          `!document.querySelector('.json-tree-view') && Boolean(document.querySelector('.right-editor-pane .monaco-editor, .right-editor-pane .large-json-viewer'))`
        ),
      'text ready'
    );
  const after = await headerControls();
  assert.equal(before.length, 3);
  assert.equal(after.length, 3);
  for (let i = 0; i < before.length; i++) {
    for (let j = 0; j < before[i].length; j++) {
      assert.ok(
        Math.abs(before[i][j] - after[i][j]) <= 1,
        `header control moved during ${mode} switch: ${JSON.stringify({ before, after })}`
      );
    }
  }
};
const row = (id) => `.json-tree-row[data-tree-id="${id}"]`;
const selectRow = (id) => clickSelector(cdp, row(id));
const expandRow = (id) => clickSelector(cdp, `${row(id)} button`);
const subtree = async (id, expanded) => {
  await evaluate(
    cdp,
    `document.querySelector(${JSON.stringify(row(id))}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 150 }))`
  );
  await clickButtonByText(cdp, expanded ? '展开此节点及全部子节点' : '折叠此节点及全部子节点');
};
const locatePath = async (value, status = '已定位到节点') => {
  await evaluate(
    cdp,
    `(() => { const input = document.querySelector('.json-tree-path-find input'); input.focus(); input.select(); })()`
  );
  await insertText(cdp, value);
  await clickButtonByText(cdp, '定位');
  await waitFor(
    () => evaluate(cdp, `document.querySelector('.json-tree-path-status')?.textContent === ${JSON.stringify(status)}`),
    `path ${status}`
  );
};
const details = () => evaluate(cdp, `document.querySelector('.json-tree-details')?.textContent`);
const clickTextWith = async (needle, selector) => {
  const point = await evaluate(
    cdp,
    `(() => { const element = Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(el => el.textContent.includes(${JSON.stringify(needle)})); if (!element) return null; const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let node; while ((node = walker.nextNode())) { const index = node.textContent.indexOf(${JSON.stringify(needle)}); if (index < 0) continue; const range = document.createRange(); range.setStart(node,index); range.setEnd(node,index+1); const rect = range.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; } return null; })()`
  );
  assert.ok(point, `text target ${needle} must be visible`);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    button: 'left',
    buttons: 1,
    clickCount: 1,
    ...point,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    button: 'left',
    buttons: 0,
    clickCount: 1,
    ...point,
  });
};
const fingerprint = (side) => evaluate(cdp, `window.__HANJSON_E2E_APP__.getActive${side}Fingerprint()`);
try {
  cdp = await connectAndPrepareElectronPage(port);
  const sample =
    '{"resultCode":"0","resultObject":{"items":[{"id":9007199254740993,"name":"中文😀"},{"id":2,"name":"needle-last"}]},"traceId":"trace-123"}';
  const file = await saveManualJsonSample('tree-view-nested.json', sample);
  await importSampleByE2eBridge(cdp, file);
  await ready();
  const before = await fingerprint('Raw');
  const formattedBefore = await fingerprint('Formatted');
  await clickSelector(cdp, '.json-tree-search-trigger');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.right-editor-pane .pane-find-widget'))`),
    'text header search opens'
  );
  await pressShortcut(cdp, 'Escape', 'Escape', 0);
  await waitFor(
    () => evaluate(cdp, `!document.querySelector('.right-editor-pane .pane-find-widget')`),
    'text header search closes'
  );
  await view('tree');
  assert.equal(await evaluate(cdp, `document.querySelectorAll('.json-tree-row').length`), 4);
  await expandRow(3);
  await expandRow(4);
  await expandRow(5);
  await selectRow(6);
  assert.match(await details(), /9007199254740993/);
  assert.match(await details(), /\$\.resultObject\.items\[0\]\.id/);
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-detail-path > span').textContent`), 'JSON Path');
  const clipboard = await evaluate(cdp, 'window.electronAPI.readClipboardText()');
  try {
    await clickButtonByText(cdp, '复制值');
    await waitFor(
      () => evaluate(cdp, `window.electronAPI.readClipboardText().then(value => value === '9007199254740993')`),
      'exact copy'
    );
  } finally {
    await evaluate(cdp, `window.electronAPI.writeClipboardText(${JSON.stringify(clipboard)})`);
  }
  await view('text');
  assert.deepEqual(await fingerprint('Raw'), before);
  assert.deepEqual(await fingerprint('Formatted'), formattedBefore);
  await waitFor(
    () =>
      evaluate(
        cdp,
        `document.querySelector('.right-editor-pane .rightNodeSelectionHighlight')?.textContent === '9007199254740993'`
      ),
    'tree to Monaco selection'
  );
  await clickTextWith('needle-last', '.right-editor-pane .view-line');
  await view('tree');
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'cache');
  await waitFor(
    () =>
      evaluate(
        cdp,
        `document.querySelector('.json-tree-row[data-tree-id="10"]')?.getAttribute('aria-selected') === 'true'`
      ),
    'text to tree selected node'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-row[data-tree-id="5"]')?.getAttribute('aria-expanded')`),
    'true'
  );
  await clickSelector(cdp, '.json-tree-path-segment button[title="定位到上级节点 .items"]');
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-detail-path code')?.textContent`),
    '$.resultObject.items'
  );
  await evaluate(cdp, `document.querySelector('.json-tree-list').focus()`);
  await pressShortcut(cdp, 'f', 'KeyF', 1);
  await waitFor(() => evaluate(cdp, `Boolean(document.querySelector('.json-tree-find input'))`), 'tree search open');
  await insertText(cdp, 'needle-last');
  await waitFor(async () => (await details())?.includes('$.resultObject.items[1].name'), 'search reveals nested node');
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-match.active')?.textContent`), 'needle-last');
  await pressShortcut(cdp, 'Escape', 'Escape', 0);
  await waitFor(() => evaluate(cdp, `!document.querySelector('.json-tree-find')`), 'search close');
  await clickButtonByText(cdp, '收藏节点');
  await waitFor(
    () => evaluate(cdp, `document.querySelector('.json-tree-favorites-trigger')?.textContent.includes('(1)')`),
    'favorite added'
  );
  if (process.env.HANJSON_TREE_SCREENSHOT) {
    const screenshot = await captureElectronScreenshot(cdp);
    await writeFile(process.env.HANJSON_TREE_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
  }
  await clickButtonByText(cdp, '编辑当前值');
  await waitFor(() => evaluate(cdp, 'Boolean(window.__HANJSON_E2E_EDIT_MODAL__?.__editor)'), 'node edit ready');
  assert.equal(await evaluate(cdp, `window.__HANJSON_E2E_EDIT_MODAL__.__editor.getValue()`), '"needle-last"');
  await evaluate(cdp, `window.__HANJSON_E2E_EDIT_MODAL__.__editor.setValue('"edited"')`);
  await clickButtonByText(cdp, '更新当前节点');
  await waitFor(() => evaluate(cdp, `!document.querySelector('#json-edit-title')`), 'node edit save');
  await ready();
  await waitFor(() => evaluate(cdp, `Boolean(document.querySelector('.json-tree-row'))`), 'tree rebuilt');
  await waitFor(
    async () => (await details())?.includes('$.resultObject.items[1].name') && (await details())?.includes('edited'),
    'edited node selection restored'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector(${JSON.stringify(row(5))})?.getAttribute('aria-expanded')`),
    'true'
  );
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'worker');
  await view('text');
  await view('tree');
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'cache');
  await clickButtonByText(cdp, '折叠全部');
  await clickSelector(cdp, '.json-tree-favorites-trigger');
  await clickSelector(cdp, '.json-tree-favorite-row > button:first-child');
  await waitFor(
    async () => (await details())?.includes('$.resultObject.items[1].name') && (await details())?.includes('edited'),
    'favorite jumps to edited value'
  );
  await clickButtonByText(cdp, '取消收藏');
  assert.equal(await evaluate(cdp, `Boolean(document.querySelector('.json-tree-favorites-trigger'))`), false);
  assert.notDeepEqual(await fingerprint('Raw'), before);
  await clickButtonByText(cdp, '展开全部');
  await waitFor(
    () => evaluate(cdp, `document.querySelector('.json-tree-spacer')?.style.height === '198px'`),
    'tree fully expanded'
  );
  assert.match(await evaluate(cdp, `document.querySelector('.json-tree-spacer').textContent`), /edited/);
  await selectRow(10);
  await clickButtonByText(cdp, '收藏节点');
  await selectRow(9);
  await clickButtonByText(cdp, '收藏节点');
  const mutationMenu = async (id, label) => {
    await evaluate(
      cdp,
      `document.querySelector(${JSON.stringify(row(id))}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 150 }))`
    );
    await clickButtonByText(cdp, label);
  };
  await mutationMenu(10, '重命名 key');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.right-node-mutation-card input'))`),
    'tree rename dialog'
  );
  await evaluate(
    cdp,
    `(() => { const input = document.querySelector('.right-node-mutation-card input'); input.focus(); input.select(); })()`
  );
  await insertText(cdp, 'renamed');
  await clickButtonByText(cdp, '确认重命名');
  await waitFor(
    async () => (await details())?.includes('$.resultObject.items[1].renamed'),
    'renamed tree node restored'
  );
  await clickSelector(cdp, '.json-tree-favorites-trigger');
  assert.ok(
    await evaluate(
      cdp,
      `Array.from(document.querySelectorAll('.json-tree-favorite-row > button:first-child')).some(el => el.textContent === '$.resultObject.items[1].renamed')`
    )
  );
  await clickSelector(cdp, '.json-tree-favorites-trigger');
  await mutationMenu(10, '删除当前节点');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.right-node-mutation-card'))`),
    'tree delete dialog'
  );
  await clickButtonByText(cdp, '确认删除');
  await waitFor(
    () =>
      evaluate(cdp, `document.querySelector('.json-tree-detail-path code')?.textContent === '$.resultObject.items[1]'`),
    'deleted node parent selected'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector(${JSON.stringify(row(5))})?.getAttribute('aria-expanded')`),
    'true'
  );
  assert.ok(await evaluate(cdp, `document.querySelector('.json-tree-favorites-trigger')?.textContent.includes('(1)')`));
  await mutationMenu(5, '删除当前节点');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.right-node-mutation-card'))`),
    'delete earlier array element'
  );
  await clickButtonByText(cdp, '确认删除');
  await waitFor(
    () =>
      evaluate(cdp, `document.querySelector('.json-tree-detail-path code')?.textContent === '$.resultObject.items'`),
    'deleted array item parent'
  );
  await clickSelector(cdp, '.json-tree-favorites-trigger');
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-favorite-row > button:first-child')?.textContent`),
    '$.resultObject.items[0].id'
  );
  await clickSelector(cdp, '.json-tree-favorite-row > button:first-child');
  await waitFor(
    async () => (await details())?.includes('$.resultObject.items[0].id'),
    'shifted favorite locates correct node'
  );
  await clickButtonByText(cdp, '取消收藏');
  console.log('Tree node edit, rename, delete, favorite and cached index restoration passed');
  await clickButtonByText(cdp, '折叠全部');
  await waitFor(() => evaluate(cdp, `document.querySelectorAll('.json-tree-row').length === 1`), 'tree collapsed');

  const duplicate = await saveManualJsonSample(
    'tree-view-duplicate.json',
    '{"status":1,"status":2,"array":[[],{},null]}'
  );
  await importSampleByE2eBridge(cdp, duplicate);
  await ready();
  await waitFor(() => evaluate(cdp, `document.querySelectorAll('.json-tree-key').length === 4`), 'duplicate tree');
  assert.equal(
    await evaluate(
      cdp,
      `Array.from(document.querySelectorAll('.json-tree-key')).filter(el => el.textContent === 'status').length`
    ),
    2
  );
  await selectRow(3);
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-detail-table td:last-child pre')?.textContent`),
    '2'
  );
  await view('text');

  // A business-shaped, deeply nested sample for reviewing branch guides and density.
  const branchSample = JSON.stringify({
    resultCode: '0',
    resultObject: {
      packageList: [
        {
          type: 'STANDARD',
          quantity: 600,
          contractList: Array.from({ length: 19 }, (_, i) => ({
            type: 'SERVICE',
            attributes: [],
            rules: [
              {
                ruleId: 1000 + i,
                description: 'Demo rule',
                enabled: true,
                limit: 500,
                createdAt: '2026-12-21 09:30:00',
              },
            ],
            description: `Example service agreement ${i + 1}`,
            contractId: 10000 + i,
            status: 'ACTIVE',
            region: 100000,
          })),
          createdAt: '2026-12-21 09:30:00',
          createdBy: 9007199254740993n.toString(),
          enabled: true,
          status: 'ACTIVE',
        },
      ],
    },
    traceId: 'demo-trace-001',
  });
  const branchFile = await saveManualJsonSample('tree-view-business-demo.json', branchSample);
  await importSampleByE2eBridge(cdp, branchFile);
  await ready();
  await view('tree');
  for (const id of [3, 4, 5, 8, 9, 12, 13]) await expandRow(id);
  assert.equal(await evaluate(cdp, `getComputedStyle(document.querySelector('.json-tree-row')).height`), '18px');
  assert.equal(
    await evaluate(
      cdp,
      `document.querySelector('.json-tree-row[data-tree-id="14"] .json-tree-branches path').getAttribute('d').includes('V18')`
    ),
    true
  );
  await selectRow(14);
  const sideLayout = () =>
    evaluate(
      cdp,
      `(() => {
    const list = document.querySelector('.json-tree-list').getBoundingClientRect();
    const details = document.querySelector('.json-tree-details')?.getBoundingClientRect();
    return { treeHeight: list.height, treeWidth: list.width, treeRight: list.right, detailHeight: details?.height, detailLeft: details?.left, detailWidth: details?.width };
  })()`
    );
  const initialLayout = await sideLayout();
  assert.ok(initialLayout.detailLeft >= initialLayout.treeRight);
  assert.equal(initialLayout.treeHeight, initialLayout.detailHeight);
  assert.deepEqual(
    await evaluate(
      cdp,
      `Array.from(document.querySelectorAll('.json-tree-detail-table th')).map(el => el.textContent)`
    ),
    ['Key', 'Value']
  );
  const divider = await evaluate(
    cdp,
    `(() => { const rect = document.querySelector('.json-tree-detail-divider').getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + 35 }; })()`
  );
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    button: 'left',
    buttons: 1,
    clickCount: 1,
    ...divider,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    button: 'left',
    buttons: 1,
    x: divider.x - 35,
    y: divider.y,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    button: 'left',
    buttons: 0,
    x: divider.x - 35,
    y: divider.y,
  });
  await waitFor(async () => (await sideLayout()).detailWidth >= initialLayout.detailWidth + 30, 'detail divider drag');
  await clickSelector(cdp, '.json-tree-detail-header button');
  await waitFor(() => evaluate(cdp, `!document.querySelector('.json-tree-details')`), 'details hidden');
  const hiddenLayout = await sideLayout();
  assert.equal(hiddenLayout.treeHeight, initialLayout.treeHeight);
  assert.ok(hiddenLayout.treeWidth > initialLayout.treeWidth);
  const reopenControl = await evaluate(
    cdp,
    `(() => {
    const button = document.querySelector('.json-tree-details-open');
    return { label: button.textContent.trim(), width: button.getBoundingClientRect().width, enabled: !button.disabled, writingMode: getComputedStyle(button.querySelector('span')).writingMode };
  })()`
  );
  assert.equal(reopenControl.label, '节点详情');
  assert.ok(reopenControl.enabled && reopenControl.width >= 28 && reopenControl.width <= 32);
  assert.equal(reopenControl.writingMode, 'vertical-rl');
  if (process.env.HANJSON_TREE_COLLAPSED_SCREENSHOT) {
    const screenshot = await captureElectronScreenshot(cdp);
    await writeFile(process.env.HANJSON_TREE_COLLAPSED_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
  }
  await clickSelector(cdp, '.json-tree-details-open');
  await waitFor(() => evaluate(cdp, `Boolean(document.querySelector('.json-tree-details'))`), 'details reopened');
  assert.match(await details(), /1000/);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 520,
    height: 650,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(
    () =>
      evaluate(
        cdp,
        `!document.querySelector('.json-tree-details') && Boolean(document.querySelector('.json-tree-details-open'))`
      ),
    'compact window hides detail sidebar'
  );
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-details-open').disabled`), true);
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-details-open').title`),
    '请拉宽右侧视图以展开节点详情'
  );
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.json-tree-details'))`),
    'sidebar restored at desktop width'
  );
  console.log('Tree details: two columns, full-height layout, pointer resize, hide/show and narrow window passed');
  await selectRow(8);
  assert.match(await details(), /Array \(19 个元素\)/);
  assert.equal(await evaluate(cdp, `Boolean(document.querySelector('.json-tree-full-value'))`), false);
  if (process.env.HANJSON_TREE_SCREENSHOT) {
    const screenshot = await captureElectronScreenshot(cdp);
    await writeFile(process.env.HANJSON_TREE_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
  }
  await clickButtonByText(cdp, '查看完整值');
  assert.match(await evaluate(cdp, `document.querySelector('.json-tree-full-value pre').textContent`), /Demo rule/);
  await clickButtonByText(cdp, '收起完整值');
  await selectRow(11);
  assert.equal(
    await evaluate(cdp, `document.querySelector('.json-tree-detail-table td:last-child').textContent`),
    '[]'
  );
  assert.equal(await evaluate(cdp, `Boolean(document.querySelector('.json-tree-full-value-trigger'))`), false);
  await view('text');

  const longText = 'start-' + 'ABCDEFGH'.repeat(250) + '-TAIL-NEEDLE';
  const browseFile = await saveManualJsonSample(
    'tree-view-browse-search.json',
    JSON.stringify({
      needle: 'plain',
      other: 'needle',
      nested: { veryLong: longText },
      items: Array.from({ length: 250 }, (_, i) => ({ id: i, label: `item-${i}` })),
    })
  );
  await importSampleByE2eBridge(cdp, browseFile);
  await ready();
  await view('tree');
  await expandRow(4);
  await waitFor(
    () =>
      evaluate(
        cdp,
        `document.querySelector('.json-tree-list').scrollWidth > document.querySelector('.json-tree-list').clientWidth + 1000`
      ),
    'horizontal scroll'
  );
  await evaluate(
    cdp,
    `(() => { const el = document.querySelector('.json-tree-list'); el.scrollLeft = el.scrollWidth; })()`
  );
  const horizontal = await evaluate(cdp, `document.querySelector('.json-tree-list').scrollLeft`);
  assert.ok(horizontal > 1000);
  await selectRow(5);
  await view('text');
  await view('tree');
  await waitFor(
    () => evaluate(cdp, `document.querySelector('.json-tree-list').scrollLeft >= ${horizontal - 2}`),
    'horizontal position restored'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector('[data-tree-id="5"]').getAttribute('aria-selected')`),
    'true'
  );
  await clickSelector(cdp, '.json-tree-search-trigger');
  await waitFor(() => evaluate(cdp, `Boolean(document.querySelector('.json-tree-find input'))`), 'scope search open');
  await clickButtonByText(cdp, '仅 Key');
  await insertText(cdp, 'needle');
  await waitFor(
    () =>
      evaluate(
        cdp,
        `document.querySelector('.json-tree-match.active')?.closest('.json-tree-key')?.textContent === 'needle'`
      ),
    'key-only highlight'
  );
  await clickButtonByText(cdp, '仅 Value');
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector('.json-tree-value .json-tree-match.active'))`),
    'value-only highlight'
  );
  await waitFor(
    () => evaluate(cdp, `document.querySelectorAll('.json-tree-result').length === 2`),
    'two value results with paths'
  );
  await clickSelector(cdp, '.json-tree-result:last-child');
  await waitFor(async () => (await details())?.includes('$.nested.veryLong'), 'result click reveals node');
  await evaluate(
    cdp,
    `(() => { const input = document.querySelector('.json-tree-find .pane-find-input'); input.focus(); input.select(); })()`
  );
  await insertText(cdp, 'item-');
  await waitFor(
    () =>
      evaluate(
        cdp,
        `document.querySelectorAll('.json-tree-result').length === 50 && document.querySelector('.pane-find-count')?.textContent === '1/250'`
      ),
    'bounded first search result page'
  );
  await clickSelector(cdp, '.json-tree-results-header button:last-child');
  await waitFor(
    () =>
      evaluate(cdp, `document.querySelector('.json-tree-result.active')?.textContent.includes('$.items[50].label')`),
    'next search result page'
  );
  await clickSelector(cdp, '.json-tree-result:last-child');
  await waitFor(async () => (await details())?.includes('$.items[99].label'), 'click paged result');
  await clickSelector(cdp, '.json-tree-results-header button:first-child');
  assert.equal(await evaluate(cdp, `document.querySelectorAll('.json-tree-result').length`), 0);
  await clickSelector(cdp, '.json-tree-results-header button:first-child');
  assert.equal(await evaluate(cdp, `document.querySelectorAll('.json-tree-result').length`), 50);
  await clickButtonByText(cdp, 'JSON Path');
  await locatePath('$.items[249].label');
  assert.match(await details(), /item-249/);
  await locatePath('$.items[250].label', '未找到对应节点');
  await locatePath('$..label', '路径格式不正确，请输入完整 JSON Path。');
  await locatePath('$.nested.veryLong');
  await pressShortcut(cdp, 'Escape', 'Escape', 0);
  await waitFor(() => evaluate(cdp, `!document.querySelector('.json-tree-find')`), 'scope search closed');
  await evaluate(
    cdp,
    `(() => { const el = document.querySelector('.json-tree-list'); el.scrollTop = 0; el.scrollLeft = 0; })()`
  );
  await waitFor(
    () => evaluate(cdp, `Boolean(document.querySelector(${JSON.stringify(row(6))}))`),
    'items row in viewport'
  );
  await subtree(6, true);
  await waitFor(
    () => evaluate(cdp, `document.querySelector(${JSON.stringify(row(7))})?.getAttribute('aria-expanded') === 'true'`),
    'nested array fully expanded'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector(${JSON.stringify(row(4))})?.getAttribute('aria-expanded')`),
    'true'
  );
  await subtree(6, false);
  await waitFor(
    () => evaluate(cdp, `!document.querySelector(${JSON.stringify(row(7))})`),
    'only one subtree collapsed'
  );
  assert.equal(
    await evaluate(cdp, `document.querySelector(${JSON.stringify(row(4))})?.getAttribute('aria-expanded')`),
    'true'
  );
  await clickButtonByText(cdp, '展开全部');
  await evaluate(
    cdp,
    `(() => { const el = document.querySelector('.json-tree-list'); el.scrollTop = el.scrollHeight; el.scrollLeft = 0; })()`
  );
  await waitFor(() => evaluate(cdp, `document.querySelector('.json-tree-list').scrollTop > 1000`), 'browse tail');
  const browseTop = await evaluate(cdp, `document.querySelector('.json-tree-list').scrollTop`);
  const browseTitle = path.basename(browseFile);
  await clickSelector(cdp, '.add-tab');
  await importSampleByE2eBridge(cdp, file);
  await ready();
  await waitFor(
    () => evaluate(cdp, `document.querySelector('.json-tree-row')?.dataset.treeId === '1'`),
    'other tab tree'
  );
  await evaluate(
    cdp,
    `Array.from(document.querySelectorAll('.tab-title')).find(el => el.textContent === ${JSON.stringify(browseTitle)})?.click()`
  );
  await waitFor(
    () =>
      evaluate(
        cdp,
        `(() => { const el = document.querySelector('.json-tree-list'); return el.scrollTop >= Math.min(${browseTop}, el.scrollHeight - el.clientHeight) - 3 && document.querySelector('.json-tree-row:last-child')?.dataset.treeId === document.querySelector('.json-tree-spacer')?.dataset.nodeCount; })()`
      ),
    'tab vertical position restored'
  );
  assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'cache');
  assert.ok(
    await evaluate(
      cdp,
      `document.querySelector('.json-tree-row:last-child')?.dataset.treeId === document.querySelector('.json-tree-spacer')?.dataset.nodeCount`
    )
  );
  await view('text');
  console.log(
    'Tree browsing persistence, horizontal scrolling, scoped search, result jumps, exact paths and subtree controls passed'
  );

  for (const size of [2, 20, 40]) {
    const source =
      size === 40
        ? createSampleJson(size * 1024 * 1024)
        : await readFile(path.resolve(`json/sample-${size}mb.json`), 'utf8').catch(() =>
            createSampleJson(size * 1024 * 1024)
          );
    const largeFile = await saveManualJsonSample(`tree-view-${size}mb.json`, source);
    await importSampleByE2eBridge(cdp, largeFile);
    await ready();
    const raw = await fingerprint('Raw');
    const formatted = await fingerprint('Formatted');
    const start = performance.now();
    await view('tree');
    const readyMs = performance.now() - start;
    await view('text');
    const cachedAt = performance.now();
    await view('tree');
    const cachedReadyMs = performance.now() - cachedAt;
    assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'cache');
    const summaryStart = performance.now();
    await selectRow(1);
    await waitFor(async () => (await details())?.includes('Array ('), 'large root array summary');
    assert.equal(await evaluate(cdp, `Boolean(document.querySelector('.json-tree-full-value'))`), false);
    assert.ok((await details()).length < 1000, 'large root selected without expanding its full content');
    const summaryReadyMs = performance.now() - summaryStart;
    await clickButtonByText(cdp, '查看完整值');
    assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-full-value pre').textContent.length`), 8000);
    await clickButtonByText(cdp, '最后一段');
    assert.match(await evaluate(cdp, `document.querySelector('.json-tree-full-value pre').textContent`), /\]$/);
    if (size === 2) {
      const priorClipboard = await evaluate(cdp, 'window.electronAPI.readClipboardText()');
      try {
        await clickButtonByText(cdp, '复制完整值');
        await waitFor(
          () =>
            evaluate(
              cdp,
              `document.querySelector('.json-tree-detail-actions [role="status"]')?.textContent === '完整值已复制'`
            ),
          'full array copied'
        );
        const copied = await evaluate(
          cdp,
          `window.electronAPI.readClipboardText().then(text => {
          let hash = 2166136261, lineBreaks = 0;
          for (let i = 0; i < text.length; i++) { hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0; if (text.charCodeAt(i) === 10) lineBreaks++; }
          return { hash, length: text.length, lineBreaks };
        })`
        );
        assert.deepEqual(copied, formatted, 'copy contains the entire array even while viewing its last section');
      } finally {
        await evaluate(cdp, `window.electronAPI.writeClipboardText(${JSON.stringify(priorClipboard)})`);
      }
    }
    await clickButtonByText(cdp, '收起完整值');
    assert.equal(await evaluate(cdp, `Boolean(document.querySelector('.json-tree-full-value'))`), false);
    await clickButtonByText(cdp, '展开全部');
    await waitFor(
      () => evaluate(cdp, `parseFloat(document.querySelector('.json-tree-spacer')?.style.height) > 10000`),
      'large expanded'
    );
    await evaluate(
      cdp,
      `(() => { const el = document.querySelector('.json-tree-list'); el.scrollTop = el.scrollHeight; })()`
    );
    await waitFor(
      () =>
        evaluate(
          cdp,
          `document.querySelector('.json-tree-list').scrollTop > 10000 && document.querySelector('.json-tree-row:last-child')?.dataset.treeId === document.querySelector('.json-tree-spacer')?.dataset.nodeCount`
        ),
      'scroll near end'
    );
    const rendered = await evaluate(cdp, `document.querySelectorAll('.json-tree-row').length`);
    const nodeCount = await evaluate(cdp, `Number(document.querySelector('.json-tree-spacer').dataset.nodeCount)`);
    assert.ok(rendered < 150, `too many rendered nodes: ${rendered}`);
    const memory = await readElectronMemorySnapshot(cdp);
    await clickButtonByText(cdp, '折叠全部');
    await waitFor(() => evaluate(cdp, `document.querySelectorAll('.json-tree-row').length === 1`), 'large collapsed');
    if (size === 20 || size === 40) {
      const records = JSON.parse(source);
      const lastRecord = records.at(-1);
      await clickSelector(cdp, '.json-tree-search-trigger');
      await waitFor(
        () => evaluate(cdp, `Boolean(document.querySelector('.json-tree-find input'))`),
        'large search open'
      );
      await insertText(cdp, lastRecord.nested.requestId);
      await waitFor(async () => (await details())?.includes(lastRecord.nested.requestId), 'large search reaches tail');
      await clickButtonByText(cdp, 'JSON Path');
      const pathStart = performance.now();
      await locatePath(`$[${records.length - 1}].nested.requestId`);
      assert.match(await details(), new RegExp(lastRecord.nested.requestId));
      console.log(JSON.stringify({ sizeMb: size, tailPathMs: Math.round(performance.now() - pathStart) }));
      await pressShortcut(cdp, 'Escape', 'Escape', 0);
      await view('text');
      await waitFor(
        () =>
          evaluate(
            cdp,
            `Array.from(document.querySelectorAll('.right-editor-pane .large-json-line-text')).some(el => el.textContent.includes(${JSON.stringify(lastRecord.nested.requestId)}))`
          ),
        'large tree to text tail reveal'
      );
      await clickTextWith(lastRecord.nested.requestId, '.right-editor-pane .large-json-line-text');
      await view('tree');
      await waitFor(
        async () => (await details())?.includes(`$[${records.length - 1}].nested.requestId`),
        'large text to tree tail reveal'
      );
      await clickButtonByText(cdp, '折叠全部');
      await waitFor(
        () => evaluate(cdp, `document.querySelectorAll('.json-tree-row').length === 1`),
        'root collapsed before subtree test'
      );
      await expandRow(1);
      await waitFor(
        () => evaluate(cdp, `Boolean(document.querySelector(${JSON.stringify(row(2))}))`),
        'first large array item'
      );
      await subtree(2, true);
      await waitFor(
        () =>
          evaluate(cdp, `document.querySelector(${JSON.stringify(row(2))})?.getAttribute('aria-expanded') === 'true'`),
        'large first subtree expanded'
      );
      assert.ok(await evaluate(cdp, `document.querySelectorAll('.json-tree-row').length < 150`));
      await subtree(2, false);
    }
    await view('text');
    assert.deepEqual(await fingerprint('Raw'), raw);
    assert.deepEqual(await fingerprint('Formatted'), formatted);
    if (size === 20) {
      const records = JSON.parse(source);
      const targetPath = `$[${records.length - 1}].nested.requestId`;
      await view('tree');
      await clickSelector(cdp, '.json-tree-search-trigger');
      await waitFor(
        () => evaluate(cdp, `Boolean(document.querySelector('.json-tree-find input'))`),
        'large edit search'
      );
      await clickButtonByText(cdp, 'JSON Path');
      await locatePath(targetPath);
      await pressShortcut(cdp, 'Escape', 'Escape', 0);
      await clickButtonByText(cdp, '收藏节点');
      await clickButtonByText(cdp, '编辑当前值');
      await waitFor(
        () => evaluate(cdp, 'Boolean(window.__HANJSON_E2E_EDIT_MODAL__?.__editor)'),
        'large node edit ready'
      );
      await evaluate(cdp, `window.__HANJSON_E2E_EDIT_MODAL__.__editor.setValue('"tree-retained-edit"')`);
      const savedAt = performance.now();
      await clickButtonByText(cdp, '更新当前节点');
      await waitFor(() => evaluate(cdp, `!document.querySelector('#json-edit-title')`), 'large node save');
      await ready();
      await waitFor(
        async () => (await details())?.includes(targetPath) && (await details())?.includes('tree-retained-edit'),
        'large edited node restored'
      );
      console.log(JSON.stringify({ sizeMb: size, editedTreeReadyMs: Math.round(performance.now() - savedAt) }));
      assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'worker');
      await view('text');
      await view('tree');
      assert.equal(await evaluate(cdp, `document.querySelector('.json-tree-view').dataset.indexSource`), 'cache');
      await clickButtonByText(cdp, '折叠全部');
      await clickSelector(cdp, '.json-tree-favorites-trigger');
      await clickSelector(cdp, '.json-tree-favorite-row > button:first-child');
      await waitFor(
        async () => (await details())?.includes(targetPath) && (await details())?.includes('tree-retained-edit'),
        'large favorite remains accurate'
      );
      await view('text');
    }
    console.log(
      JSON.stringify({
        sizeMb: size,
        treeReadyMs: Math.round(readyMs),
        cachedTreeReadyMs: Math.round(cachedReadyMs),
        summaryReadyMs: Math.round(summaryReadyMs),
        nodeCount,
        renderedRows: rendered,
        workingSetMb: Math.round(memory.totalWorkingSetMb),
        exactText: true,
      })
    );
  }
  console.log('Tree view E2E passed');
} catch (error) {
  if (cdp) await collectFailureArtifacts({ cdp, stderr: app.getStderr() }).catch(() => {});
  throw error;
} finally {
  cdp?.close();
  app.child.kill('SIGTERM');
}
