import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  BASELINE_SCRIPT_TAG,
  CDN_ORIGINS,
  SCRIPT_ASSET_PATH,
  SCRIPT_REPO,
} from '../shared/cdn.js';
import {
  DIST_SCRIPT_PATH,
  OFFLINE_DEV_SCRIPT_ID,
  OFFLINE_STABLE_SCRIPT_ID,
  REMOTE_DEV_SCRIPT_ID,
  REMOTE_STABLE_SCRIPT_ID,
  VERSION,
  buildFrontendBundle,
  buildOfflineScriptJson,
  buildRemoteScriptJson,
  offlineScriptFilename,
  remoteScriptFilename,
} from '../build.mjs';
import {
  buildCandidateScriptOrigins,
  buildImportSnippet,
  checkWorldbookCompatibility,
  compareSemverTags,
  detectScriptMetaConflict,
  evaluateSettingsUpdateNotice,
  extractScriptHeaderVersion,
  fetchScriptByRef,
  inspectWorldbookEntries,
  isEnsembleAssistantEntry,
  isTagAtLeastBaseline,
  normalizeScriptRef,
  persistHostScriptRef,
  queryRemoteTags,
  resetGithubRateLimitForTest,
  rewriteImportScriptContent,
  scanHostScriptEntry,
  summarizeWorldbookReleaseCompatibility,
} from '../frontend/src/scriptRef.js';
import {
  OFFLINE_BUNDLE_KEY,
  consumeUiHandoff,
  createScriptUpdater,
  saveUiHandoff,
} from '../frontend/src/updater.js';
import { buildEnsembleViewModel } from '../frontend/src/reader.js';
import { mountPanel } from '../frontend/src/render.js';
import { makeChat } from './helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('四产物 UUID 互不冲突且与任务助手完全隔离', () => {
  const eaIds = [
    REMOTE_STABLE_SCRIPT_ID,
    REMOTE_DEV_SCRIPT_ID,
    OFFLINE_STABLE_SCRIPT_ID,
    OFFLINE_DEV_SCRIPT_ID,
  ];
  assert.equal(new Set(eaIds).size, 4);
  const qhIds = new Set([
    '9f6e4c12-260d-4e5a-b7c8-1a2b3c4d5e60',
    '4e2a8d7c-91b4-4a62-8c53-7d9e1f0a2b34',
    '7b4d2a91-63e0-4c8f-9a12-5e8b7c6d4f31',
    '6c3e9f82-54a1-4b7d-8e21-3a9c5b4d2f18',
  ]);
  for (const id of eaIds) assert.equal(qhIds.has(id), false);
});

test('构建产物命名与内容契约（稳定版 / 测试版 / 离线版）', () => {
  assert.equal(remoteScriptFilename('v0.3.0'), '命定群像助手前端.json');
  assert.equal(remoteScriptFilename('v0.3.0-test.5'), '命定群像助手前端-v0.3.0-test.5.json');
  assert.equal(offlineScriptFilename('v0.3.0'), '命定群像助手前端-本地版-v0.3.0.json');
  assert.equal(offlineScriptFilename('v0.3.0-test.5'), '命定群像助手前端-本地版-v0.3.0-test.5.json');

  const stableRemote = buildRemoteScriptJson('v0.3.0');
  const devRemote = buildRemoteScriptJson('v0.3.0-test.5');
  assert.equal(stableRemote.id, REMOTE_STABLE_SCRIPT_ID);
  assert.equal(devRemote.id, REMOTE_DEV_SCRIPT_ID);
  assert.match(stableRemote.name, /手动更新版/);
  assert.equal(stableRemote.name.includes('自动更新'), false);
  assert.match(stableRemote.content, /DEFAULT_REF\s*=\s*"v0\.3\.0"/, '正式手动更新版必须默认锁定当前版本 Tag，不自动追 main');
  assert.match(devRemote.content, /DEFAULT_REF\s*=\s*"v0\.3\.0-test\.5"/, '测试手动更新版默认锁定测试版本号');
  assert.match(devRemote.content, /ea_script_ref_v1_dev/);
  assert.ok(stableRemote.content.includes('EnsembleAssistantApp.stop'));

  const bundle = buildFrontendBundle(VERSION);
  assert.equal(extractScriptHeaderVersion(bundle), VERSION);
  const offline = buildOfflineScriptJson(bundle, VERSION);
  assert.match(offline.content, /__eaOfflineBundle=true/);
  assert.equal(fs.existsSync(DIST_SCRIPT_PATH), true);
});

test('历史老 Tag 基线过滤与无 v0.3.0 Tag 时的降级表现', async () => {
  assert.equal(BASELINE_SCRIPT_TAG, 'v0.3.0');
  for (const oldTag of ['v0.1.0', 'v0.1.1', 'v0.2.0', 'v0.2.1']) {
    assert.equal(isTagAtLeastBaseline(oldTag), false);
  }
  for (const okTag of ['v0.3.0-test.5', 'v0.3.0', 'v0.3.1', 'v0.4.0']) {
    assert.equal(isTagAtLeastBaseline(okTag), true);
  }
  assert.ok(compareSemverTags('v0.3.1', 'v0.3.0') < 0);
  assert.ok(compareSemverTags('v0.3.0', 'v0.3.0-test.5') < 0);

  resetGithubRateLimitForTest();
  // 模拟 GitHub 仅存在历史老 Tag（尚无 v0.3.0 正式 Tag）
  const mockFetchOldOnly = async () => ({
    ok: true,
    status: 200,
    json: async () => [{ name: 'v0.2.1' }, { name: 'v0.2.0' }, { name: 'v0.1.1' }, { name: 'v0.1.0' }],
  });
  const res = await queryRemoteTags({ fetchImpl: mockFetchOldOnly });
  assert.equal(res.ok, true);
  assert.deepEqual(res.tags, []);
  assert.equal(res.noSupportedReleaseYet, true);
  assert.equal(res.filteredOutCount, 4);

  // 测试通道下无 v0.3.0 Tag 且世界书一致时，不亮红点
  const wbInfo = inspectWorldbookEntries([
    { comment: '[mvu_plot]群像助手-剧情引导v0.3.0-test.5', enabled: true, content: '// @ea-version v0.3.0-test.5\n// @ea-role plot' },
    { comment: '[mvu_plot]群像助手-变量更新v0.3.0-test.5', enabled: true, content: '// @ea-version v0.3.0-test.5\n// @ea-role update' },
  ]);
  const notice = evaluateSettingsUpdateNotice({
    scriptVersion: 'v0.3.0-test.5',
    scriptRef: 'dev',
    wbInfo,
    remoteTags: res.tags,
  });
  assert.equal(notice.showDot, false);
  assert.equal(notice.compat.status, 'exact');

  // 宿主不支持世界书扫描时不误报红点
  const unsupportedWb = inspectWorldbookEntries([], { supported: false });
  const unsupportedNotice = evaluateSettingsUpdateNotice({
    scriptVersion: 'v0.3.0-test.5',
    scriptRef: 'dev',
    wbInfo: unsupportedWb,
    remoteTags: [],
  });
  assert.equal(unsupportedNotice.compat.status, 'unsupported');
  assert.equal(unsupportedNotice.showDot, false);
});

test('世界书扫描识别、零误报任务助手条目与同线补丁判断', () => {
  assert.equal(isEnsembleAssistantEntry({ comment: '[mvu_plot]任务助手-剧情引导', content: '// @version v3.18.0' }), false);
  assert.equal(isEnsembleAssistantEntry({ comment: '[mvu_plot]群像助手-剧情引导v0.3.0', content: '// @ea-version v0.3.0\n// @ea-role plot' }), true);

  const partial = inspectWorldbookEntries([
    { comment: '[mvu_plot]群像助手-剧情引导v0.3.0', enabled: true, content: '// @ea-version v0.3.0\n// @ea-role plot' },
  ]);
  assert.equal(checkWorldbookCompatibility('v0.3.0', partial).status, 'partial');

  const okWb = inspectWorldbookEntries([
    { comment: '[mvu_plot]群像助手-剧情引导v0.3.0', enabled: true, content: '// @ea-version v0.3.0\n// @ea-role plot' },
    { comment: '[mvu_plot]群像助手-变量更新v0.3.0', enabled: true, content: '// @ea-version v0.3.0\n// @ea-role update' },
  ]);
  const summary = summarizeWorldbookReleaseCompatibility({
    scriptVersion: 'v0.3.0',
    wbInfo: okWb,
    remoteTags: ['v0.2.1', 'v0.3.0', 'v0.3.2', 'v0.4.0'],
  });
  assert.equal(summary.latestSameLineTag, 'v0.3.2');
  assert.equal(summary.hasSameLinePatchUpdate, true);
  assert.equal(summary.hasNewerMajorMinor, true);

  const notice = evaluateSettingsUpdateNotice({
    scriptVersion: 'v0.3.0',
    scriptRef: 'main',
    wbInfo: okWb,
    remoteTags: ['v0.2.1', 'v0.3.0', 'v0.3.2'],
  });
  assert.equal(notice.showDot, true);
  assert.equal(notice.hasPatchUpdate, true);
});

test('酒馆脚本重写、固化与离线版保护（绝不污染正式版锁版键）', async () => {
  const remoteJson = buildRemoteScriptJson('v0.3.0');
  const rw = rewriteImportScriptContent(remoteJson.content, 'v0.3.1');
  assert.equal(rw.ok, true);
  assert.match(rw.content, /DEFAULT_REF\s*=\s*"v0\.3\.1"/);

  const snippet = buildImportSnippet('v0.3.1', CDN_ORIGINS[0]);
  assert.equal(snippet, `import('${CDN_ORIGINS[0]}/gh/${SCRIPT_REPO}@v0.3.1/${SCRIPT_ASSET_PATH}');`);
  assert.equal(rewriteImportScriptContent(snippet, 'v0.3.2').content.includes('@v0.3.2/'), true);

  let trees = [{ ...remoteJson }];
  const scan = scanHostScriptEntry({ getScriptTrees: () => trees, ownScriptId: remoteJson.id });
  assert.equal(scan.found, true);
  assert.equal(scan.writable, true);

  const persisted = await persistHostScriptRef({
    getScriptTrees: () => trees,
    updateScriptTreesWith: (fn) => { trees = fn(trees); },
    ownScriptId: remoteJson.id,
    nextRef: 'v0.3.2',
  });
  assert.equal(persisted.ok, true);
  assert.match(trees[0].content, /DEFAULT_REF\s*=\s*"v0\.3\.2"/);

  const { buildRemoteLoaderCode } = await import('../build.mjs');
  assert.equal(typeof buildRemoteLoaderCode, 'function');

  // 无 ownScriptId 且多份群像脚本并存时禁止盲写兄弟脚本（P2-3）
  const multiScan = scanHostScriptEntry({
    getScriptTrees: () => [
      { id: REMOTE_STABLE_SCRIPT_ID, content: buildRemoteScriptJson('v0.3.0').content },
      { id: REMOTE_DEV_SCRIPT_ID, content: buildRemoteScriptJson('v0.3.0-test.5').content },
    ],
    ownScriptId: '',
  });
  assert.equal(multiScan.writable, false, '多份远程脚本且无法定位 ID 时应拒绝自动写回');

  // 离线版 bootstrapOverride 免疫 + persistHostScript 拒绝 + 手动热切不写 ea_script_ref_v1
  const fakeWin = {};
  const storage = new Map();
  storage.set('ea_script_ref_v1', 'v0.3.0');
  const prevFetch = globalThis.fetch;
  let evalCount = 0;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      text: async () => `// @version v0.3.1\n/* EnsembleAssistantApp */\n${' '.repeat(220)}`,
    });
    const updater = createScriptUpdater({
      win: fakeWin,
      currentVersion: 'v0.3.0-test.5',
      isOfflineBundle: true,
      readStorage: (k) => storage.get(k) || '',
      writeStorage: (k, v) => (v ? storage.set(k, v) : storage.delete(k)),
      helper: () => null,
      evalCode: () => { evalCount += 1; },
    });
    assert.equal(updater.getScriptMeta().savedRef, '', '离线版不得受正式版锁版键污染');
    assert.equal(await updater.bootstrapOverride(), false);
    const offPersist = await updater.persistHostScript('v0.3.0');
    assert.equal(offPersist.ok, false);
    const offSwitch = await updater.switchRef('v0.3.1');
    assert.equal(offSwitch.ok, true);
    assert.equal(evalCount, 1);
    assert.equal(storage.get('ea_script_ref_v1'), 'v0.3.0', '离线版手动热切预览绝不得改写正式版锁版键');
    updater.destroy();
  } finally {
    globalThis.fetch = prevFetch;
  }

  // UI Handoff 存取与单次消费
  saveUiHandoff(fakeWin, { tab: 'settings', notice: { tone: 'ok', text: 'ok' } });
  assert.equal(consumeUiHandoff(fakeWin)?.tab, 'settings');
  assert.equal(consumeUiHandoff(fakeWin), null);
});

test('远程加载器 node:vm 真实执行：锁版本不偷跑、boot 404 回退、switchRef 并发锁、失败回滚与自动固化不回退', async () => {
  const { buildRemoteLoaderCode } = await import('../build.mjs');
  const loaderCode = buildRemoteLoaderCode({ defaultRef: 'v0.3.0', refKey: 'ea_script_ref_v1' });

  const store = new Map([['ea_script_ref_v1', 'v0.9.9']]);
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const executed = [];
  let stopCount = 0;
  let releaseSlowSwitch = null;

  const makeValidPayload = (ver, body = '') => (
    `// @version ${ver}\n` +
    `window.EnsembleAssistantApp = { version: ${JSON.stringify(ver)}, stop() { window.__stopCount += 1; } };\n` +
    `window.__executed.push(${JSON.stringify(ver)});\n${body}\n/* ${'x'.repeat(220)} */`
  );

  const mockFetch = async (url) => {
    if (url.includes('@v0.9.9') || url.includes('/v0.9.9/')) {
      return { ok: false, status: 404, text: async () => 'Not Found' };
    }
    if (url.includes('@v0.3.1')) {
      return new Promise((resolve) => {
        releaseSlowSwitch = () => resolve({
          ok: true,
          status: 200,
          text: async () => makeValidPayload('v0.3.1'),
        });
      });
    }
    if (url.includes('@v0.3.2')) {
      return {
        ok: true,
        status: 200,
        text: async () => makeValidPayload('v0.3.2', 'throw new Error("boom");'),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => makeValidPayload('v0.3.0'),
    };
  };

  const sandbox = {
    console: { error() {}, warn() {}, log() {} },
    setTimeout,
    clearTimeout,
    AbortController,
    fetch: mockFetch,
    localStorage,
    __executed: executed,
    __stopCount: 0,
    document: {},
    toastr: { error() {} },
  };
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(loaderCode, sandbox);
  await new Promise((r) => setTimeout(r, 30));

  // 1) boot() 对全 404 的自定义旧 ref v0.9.9 应清键并回退默认锁定版本 v0.3.0（绝不偷跑 main）
  assert.equal(store.has('ea_script_ref_v1'), false, '无效 404 固定版本应自动清键');
  assert.equal(sandbox.__eaRemoteLoader.activeRef, 'v0.3.0');
  assert.deepEqual(executed, ['v0.3.0']);

  // 2) switchRef 并发防重入 + 成功切版先 stop 旧实例
  const p1 = sandbox.__eaRemoteLoader.switchRef('v0.3.1');
  const p2 = await sandbox.__eaRemoteLoader.switchRef('v0.3.0');
  assert.equal(p2.ok, false);
  assert.match(p2.error, /正在切换/);
  releaseSlowSwitch();
  const r1 = await p1;
  assert.equal(r1.ok, true);
  assert.equal(sandbox.__eaRemoteLoader.activeRef, 'v0.3.1');
  assert.equal(store.get('ea_script_ref_v1'), 'v0.3.1');
  stopCount = sandbox.__stopCount;
  assert.equal(stopCount, 1, '切版前必须先 stop 旧实例避免重复脚本误报');

  // 3) eval 抛错时自动回滚 activeRef、恢复 REF_KEY 并重装 prevCode（v0.3.1）
  const rFail = await sandbox.__eaRemoteLoader.switchRef('v0.3.2');
  assert.equal(rFail.ok, false);
  assert.match(rFail.error, /boom/);
  assert.equal(sandbox.__eaRemoteLoader.activeRef, 'v0.3.1');
  assert.equal(store.get('ea_script_ref_v1'), 'v0.3.1');
  assert.equal(sandbox.__eaUiHandoff?.tab, 'settings');
  assert.equal(executed[executed.length - 1], 'v0.3.1', '失败后应自动重装回退版本 v0.3.1');

  // 4) updater.switchRef 成功后自动把新版本固化到酒馆脚本 DEFAULT_REF 并清空 ea_script_ref_v1（清缓存/刷新不回退）
  const stableJson = buildRemoteScriptJson('v0.3.0');
  let hostTrees = [{ ...stableJson }];
  const fakeWin2 = {
    __eaRemoteLoader: {
      defaultRef: 'v0.3.0',
      refKey: 'ea_script_ref_v1',
      activeRef: 'v0.3.0',
      async switchRef(target) {
        this.activeRef = target;
        store.set('ea_script_ref_v1', target);
        return { ok: true, ref: target, version: target };
      },
    },
  };
  const updater = createScriptUpdater({
    win: fakeWin2,
    currentVersion: 'v0.3.0',
    isOfflineBundle: false,
    readStorage: (k) => store.get(k) || '',
    writeStorage: (k, v) => (v ? store.set(k, v) : store.delete(k)),
    helper: (name) => ({
      getScriptTrees: () => hostTrees,
      updateScriptTreesWith: (fn) => { hostTrees = fn(hostTrees); },
    }[name] || null),
  });
  const prevGetId = globalThis.getScriptId;
  try {
    globalThis.getScriptId = () => stableJson.id;
    const sw = await updater.switchRef('v0.3.1');
    assert.equal(sw.ok, true);
    assert.equal(sw.persisted, true);
    assert.match(hostTrees[0].content, /DEFAULT_REF\s*=\s*"v0\.3\.1"/, '更新成功后应自动固化 DEFAULT_REF 到酒馆脚本');
    assert.equal(store.has('ea_script_ref_v1'), false, '固化成功后应清空临时覆盖键');
  } finally {
    if (prevGetId === undefined) delete globalThis.getScriptId;
    else globalThis.getScriptId = prevGetId;
    updater.destroy();
  }
});

test('可变 ref 候选节点排序、HTML 拦截与脏缓存回退 raw.githubusercontent.com', async () => {
  assert.equal(normalizeScriptRef('bad ref!'), 'main');
  assert.equal(normalizeScriptRef(' @v0.3.1 '), 'v0.3.1');
  const origins = buildCandidateScriptOrigins('main', 'https://gcore.jsdelivr.net');
  assert.equal(origins[0], 'https://fastly.jsdelivr.net');
  assert.equal(origins[origins.length - 1], 'https://raw.githubusercontent.com');

  const fetched = await fetchScriptByRef('main', {
    minVersion: 'v0.3.2',
    fetchImpl: async (url) => ({
      ok: true,
      status: 200,
      text: async () => url.includes('raw.githubusercontent.com')
        ? `// @version v0.3.2\n${'x'.repeat(240)}`
        : (url.includes('fastly') ? '<!DOCTYPE html><html><body>blocked</body></html>' : `// @version v0.3.0\n${'x'.repeat(240)}`),
    }),
  });
  assert.equal(fetched.ok, true);
  assert.equal(fetched.origin, 'https://raw.githubusercontent.com');
  assert.equal(fetched.version, 'v0.3.2');

  const conflict = detectScriptMetaConflict({
    duplicateDetected: true,
    currentVersion: 'v0.3.1',
    prevVersion: 'v0.3.0',
  });
  assert.equal(conflict.versionConflict, true);
  assert.equal(typeof OFFLINE_BUNDLE_KEY, 'string');
  assert.equal(fs.existsSync(path.join(ROOT, 'tools', 'purge-cdn.mjs')), true);
});

test('render：顶栏精简为齿轮入口、迷雾/主题/手记设置迁入设置页、旅途见闻无重复与红点联动', async () => {
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...xs) => xs.forEach((x) => set.add(x)),
      remove: (...xs) => xs.forEach((x) => set.delete(x)),
      toggle: (x, force) => {
        const next = force === undefined ? !set.has(x) : Boolean(force);
        if (next) set.add(x); else set.delete(x);
        return next;
      },
      contains: (x) => set.has(x),
    };
  };
  const makeNode = (tag = 'div', attrs = {}) => {
    const listeners = new Map();
    const map = new Map(Object.entries(attrs));
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      classList: makeClassList(),
      innerHTML: '',
      textContent: '',
      scrollTop: 0,
      value: '',
      disabled: false,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of (listeners.get(type) || [])) fn(ev);
      },
      setAttribute(k, v) { map.set(k, String(v)); },
      getAttribute(k) { return map.has(k) ? map.get(k) : null; },
      closest(sel) {
        if (sel.includes('[data-action]') && (map.has('data-action') || map.has('data-tab'))) return node;
        return null;
      },
      appendChild() {},
      remove() {},
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return node;
  };

  let rootEl = null;
  const bodyEl = makeNode('main');
  const capsuleEl = makeNode('div');
  const settingsBtn = makeNode('button');
  const settingsDotEl = makeNode('span');
  const rosterBtn = makeNode('button');
  const godBannerEl = makeNode('div');

  const mockDoc = {
    documentElement: makeNode('html'),
    body: { appendChild(el) { rootEl = el; } },
    createElement(tag) {
      const n = makeNode(tag);
      if (tag === 'div' && !rootEl) {
        n.querySelector = (sel) => ({
          '[data-role="body"]': bodyEl,
          '[data-role="capsule"]': capsuleEl,
          '[data-role="settings-btn"]': settingsBtn,
          '[data-role="settings-dot"]': settingsDotEl,
          '[data-action="toggle-roster"]': rosterBtn,
          '[data-role="god-banner"]': godBannerEl,
        }[sel] || null);
      }
      return n;
    },
  };
  const mockWin = {
    setTimeout,
    clearTimeout,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  };

  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: {
        艾琳: { 在场: false, 好感度: 55, 身份: '游侠' },
        提施: { 在场: false, 好感度: 40, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: {
            艾琳: { 日: '历120年-5月-18日', 轮: 2 },
            提施: { 日: '历120年-5月-18日', 轮: 2 },
          },
          配置: { 屏蔽: ['提施'] },
        },
      },
    },
    chat: makeChat(4),
  });
  assert.equal(vm.counts.cooldownCount, 1, '已设为暂不登场的角色不得重复计入休整中');
  assert.equal(vm.counts.blockedCount, 1);
  assert.equal(vm.cooldowns.some((cd) => cd.name === '提施'), false);
  assert.equal(vm.roster.find((r) => r.name === '提施')?.cooling, false);

  const stored = new Map();
  const panel = mountPanel(mockWin, mockDoc, {
    getChatId: () => 'chat-settings',
    readViewModel: () => vm,
    readStorage: (k) => stored.get(k) || '',
    writeStorage: (k, v) => (v ? stored.set(k, v) : stored.delete(k)),
    getScriptMeta: () => ({
      version: 'v0.3.0',
      activeRef: 'main',
      defaultRef: 'main',
      hasRemoteLoader: true,
      isOfflineBundle: false,
      duplicateDetected: false,
      versionConflict: false,
    }),
    readActiveWorldbookInfo: async () => inspectWorldbookEntries([
      { comment: '[mvu_plot]群像助手-剧情引导v0.3.0', enabled: true, content: '// @ea-version v0.3.0\n// @ea-role plot' },
      { comment: '[mvu_plot]群像助手-变量更新v0.3.0', enabled: true, content: '// @ea-version v0.3.0\n// @ea-role update' },
    ]),
    queryRemoteTags: async () => ({
      ok: true,
      tags: ['v0.3.1', 'v0.3.0'],
      noSupportedReleaseYet: false,
    }),
  });

  // 1) Header 已移除旧迷雾/主题按钮，改用齿轮设置按钮
  assert.equal(rootEl.innerHTML.includes('data-role="spoiler-btn"'), false);
  assert.equal(rootEl.innerHTML.includes('data-role="theme-btn"'), false);
  assert.equal(rootEl.innerHTML.includes('data-action="toggle-settings"'), true);

  panel.open();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(settingsDotEl.classList.contains('is-visible'), true, '发现同线新补丁 v0.3.1 时齿轮红点应点亮');

  // 2) 旅途见闻 Tab 底部不再出现「手记设置与记录」卡片，且休整中与暂不登场已拆分为独立小标题且无双横线内联样式
  rootEl.dispatch('click', { target: makeNode('button', { 'data-tab': 'journal' }) });
  assert.equal(bodyEl.innerHTML.includes('手记设置与记录'), false);
  assert.equal(bodyEl.innerHTML.includes('change-entry-mode'), false);
  assert.equal(bodyEl.innerHTML.includes('与暂不登场'), false);
  assert.ok(bodyEl.innerHTML.includes('休整中（1）'));
  assert.ok(bodyEl.innerHTML.includes('暂不登场（1）'));
  assert.ok(bodyEl.innerHTML.includes('ea-cooldown-row'));
  assert.ok(bodyEl.innerHTML.includes('ea-panel-subsec'));

  // 3) 点击齿轮切入设置页：收纳迷雾、主题、入口、随行阈值、摘要与版本热更新，且不再用 label 包裹整行防空白误触
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-settings' }) });
  assert.equal(settingsBtn.classList.contains('is-active'), true);
  assert.equal(bodyEl.innerHTML.includes('<label class="ea-setting-row">'), false, '设置行不得用 label 包裹整行，防止点击行内空白展开下拉框');
  assert.ok(bodyEl.innerHTML.includes('远方信息视角'));
  assert.ok(bodyEl.innerHTML.includes('change-theme-pref'));
  assert.ok(bodyEl.innerHTML.includes('change-entry-mode'));
  assert.ok(bodyEl.innerHTML.includes('change-split-threshold'));
  assert.ok(bodyEl.innerHTML.includes('>5 人（默认）<'));
  assert.ok(bodyEl.innerHTML.includes('copy-diag'));
  assert.ok(bodyEl.innerHTML.includes('一键更新至 v0.3.1'));

  // 4) 设置页内切换迷雾与主题立刻生效
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-spoiler' }) });
  assert.equal(godBannerEl.classList.contains('is-visible'), true);
  const themeSel = makeNode('select', { 'data-action': 'change-theme-pref' });
  themeSel.value = 'dark';
  rootEl.dispatch('change', { target: themeSel });
  assert.equal(mockDoc.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(stored.get('ea_ui_theme_v1'), 'dark');

  panel.destroy();
});
