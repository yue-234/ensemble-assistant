import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  CDN_ORIGINS,
  CDN_ORIGIN_KEY,
  DEFAULT_SCRIPT_REF,
  SCRIPT_ASSET_PATH,
  SCRIPT_REF_KEY,
  SCRIPT_REPO,
} from './shared/cdn.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
export const VERSION = `v${String(pkg.version || '0.3.0').replace(/^v/i, '')}`;
export const FRONTEND_VERSION = VERSION;
export const IS_PRERELEASE = VERSION.includes('-');

export const PLOT_ORDER = 1160;
export const UPDATE_ORDER = 99998;

export const REMOTE_STABLE_SCRIPT_ID = 'e4a9c2f1-8b3d-4e7a-9c52-1f6d8a4b2e90';
export const REMOTE_DEV_SCRIPT_ID = 'b7d2e418-5c6a-4f19-8e31-6a9c4b2d7f15';
export const OFFLINE_STABLE_SCRIPT_ID = 'c3a8f521-7d4b-4e92-a164-9e2b5c8f3a74';
export const OFFLINE_DEV_SCRIPT_ID = 'd9f1b634-2e8c-4a57-b395-4c7e1a9d6b82';
export const FRONTEND_SCRIPT_ID = REMOTE_STABLE_SCRIPT_ID;

export const DIST_DIR = path.join(__dirname, 'dist');
export const DIST_SCRIPT_PATH = path.join(DIST_DIR, 'ensemble-assistant.js');

/** 本地离线版隔离前导声明：防止正式版锁版键触发后台联网热替换。 */
export const OFFLINE_BUNDLE_PRELUDE =
  '(function(){try{let w=window;while(w.parent&&w.parent!==w&&w.parent.document)w=w.parent;w.__eaOfflineBundle=true;}catch(_){}try{globalThis.__eaOfflineBundle=true;}catch(_){}})();\n';

export function isPrereleaseVersion(version = VERSION) {
  return String(version ?? '').trim().includes('-');
}

export function worldbookFilename(version = VERSION) {
  return `命定群像助手世界书${String(version ?? '').trim()}.json`;
}

export function remoteScriptFilename(version = VERSION) {
  const ver = String(version ?? '').trim();
  return isPrereleaseVersion(ver)
    ? `命定群像助手前端-${ver}.json`
    : '命定群像助手前端.json';
}

export function offlineScriptFilename(version = VERSION) {
  const ver = String(version ?? '').trim();
  return `命定群像助手前端-本地版-${ver}.json`;
}

export function frontendScriptFilename(version = VERSION) {
  return remoteScriptFilename(version);
}

function loadEsbuild() {
  if (process.env.ESBUILD_PATH && fs.existsSync(process.env.ESBUILD_PATH)) {
    return require(process.env.ESBUILD_PATH);
  }
  try {
    return require('esbuild');
  } catch {
    throw new Error('未找到 esbuild，请先运行 npm install 或设置环境变量 ESBUILD_PATH');
  }
}

function escapeInlineScript(code) {
  return String(code ?? '')
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function createWorldbookEntry({ uid, comment, order, content }) {
  return {
    uid,
    displayIndex: uid,
    comment,
    disable: false,
    constant: true,
    selective: false,
    key: [],
    selectiveLogic: 0,
    keysecondary: [],
    scanDepth: null,
    vectorized: false,
    position: 4,
    role: 0,
    depth: 1,
    order,
    content,
    useProbability: true,
    probability: 100,
    excludeRecursion: false,
    preventRecursion: true,
    delayUntilRecursion: false,
    sticky: null,
    cooldown: null,
    delay: null,
    addMemo: true,
    matchPersonaDescription: false,
    matchCharacterDescription: false,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: false,
    matchScenario: false,
    matchCreatorNotes: false,
    group: '',
    groupOverride: false,
    groupWeight: 100,
    caseSensitive: null,
    matchWholeWords: null,
    useGroupScoring: null,
    automationId: '',
    ignoreBudget: true,
    outletName: '',
    triggers: [],
    characterFilter: { isExclude: false, names: [], tags: [] },
  };
}

/** 按数字前缀顺序拼装 worldbook/ 分片源码（统一 LF）。 */
export function assembleWorldbookSource(worldbookDir = path.join(__dirname, 'worldbook')) {
  if (!fs.existsSync(worldbookDir)) {
    throw new Error(`未找到世界书源码目录：${worldbookDir}`);
  }
  const files = fs
    .readdirSync(worldbookDir)
    .filter((name) => /^\d{2}-.+\.(?:ejs|js)$/i.test(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!files.length) {
    throw new Error(`世界书源码目录为空：${worldbookDir}`);
  }
  return files
    .map((name) => {
      const raw = fs.readFileSync(path.join(worldbookDir, name), 'utf8').replace(/\r\n?/g, '\n');
      return raw.endsWith('\n') ? raw : `${raw}\n`;
    })
    .join('');
}

/** 从单源 EJS 派生双条目标准 SillyTavern 世界书 JSON（剧情引导 1160 + 变量更新 99998）。 */
export function buildWorldbookJson(ejsSource, version = VERSION) {
  const normalized = String(ejsSource ?? '').replace(/\r\n?/g, '\n');
  const roleConstRe = /const\s+_eaRole\s*=\s*['"]all['"]\s*;/;
  const roleMetaRe = /\/\/\s*@ea-role\s+all\b/;
  if (!roleConstRe.test(normalized) || !roleMetaRe.test(normalized)) {
    throw new Error("世界书源码缺少角色声明（`// @ea-role all` 与 `const _eaRole = 'all';`）");
  }

  const ver = String(version ?? '').trim();
  const verMetaMatch = normalized.match(/\/\/\s*@ea-version\s+([^\s\r\n]+)/i);
  if (!verMetaMatch) {
    throw new Error('世界书源码缺少版本声明（`// @ea-version vX.Y.Z` 或 `vX.Y.Z-test.N`）');
  }
  const srcVer = verMetaMatch[1].replace(/^v/i, '');
  const targetVer = ver.replace(/^v/i, '');
  if (srcVer !== targetVer) {
    throw new Error(`世界书源码 @ea-version（v${srcVer}）与 package.json（v${targetVer}）不一致`);
  }

  const deriveRole = (role) => {
    const out = normalized
      .replace(roleMetaRe, `// @ea-role ${role}`)
      .replace(roleConstRe, `const _eaRole = '${role}';`);
    if (out === normalized || !out.includes(`// @ea-role ${role}`) || !out.includes(`const _eaRole = '${role}';`)) {
      throw new Error(`派生世界书角色失败：${role}`);
    }
    return out;
  };

  return {
    entries: {
      '0': createWorldbookEntry({
        uid: 0,
        comment: `[mvu_plot]群像助手-剧情引导${ver}`,
        order: PLOT_ORDER,
        content: deriveRole('plot'),
      }),
      '1': createWorldbookEntry({
        uid: 1,
        comment: `[mvu_plot]群像助手-变量更新${ver}`,
        order: UPDATE_ORDER,
        content: deriveRole('update'),
      }),
    },
  };
}

/** 使用 esbuild 编译单文件前端 IIFE（内置压缩后的 iframe CSS 与面板脚本，供 dist 与本地离线版复用）。 */
export function buildFrontendBundle(arg1 = path.join(__dirname, 'frontend', 'src'), arg2 = VERSION) {
  let frontendSrcDir = path.join(__dirname, 'frontend', 'src');
  let version = VERSION;
  if (typeof arg1 === 'string' && /^v\d+\.\d+\.\d+/i.test(arg1.trim()) && arg2 === VERSION) {
    version = arg1.trim();
  } else {
    if (typeof arg1 === 'string' && arg1) frontendSrcDir = arg1;
    if (typeof arg2 === 'string' && arg2) version = arg2;
  }

  if (!fs.existsSync(frontendSrcDir)) {
    throw new Error(`未找到前端源码目录：${frontendSrcDir}`);
  }
  const esbuild = loadEsbuild();
  const cssRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'styles.css')],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
  });
  const panelCss = cssRes.outputFiles[0].text.trim().replace(/<\/style/gi, '\\3c /style');
  if (/<\/style/i.test(panelCss)) {
    throw new Error('前端样式构建产物包含未转义的 </style> 标签');
  }

  const panelRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'render.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    charset: 'utf8',
  });
  const panelJs = escapeInlineScript(panelRes.outputFiles[0].text.trim());

  const runtimeRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'index.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    charset: 'utf8',
    define: {
      __EA_PANEL_CSS__: JSON.stringify(panelCss),
      __EA_PANEL_JS__: JSON.stringify(panelJs),
    },
    banner: {
      js:
        `// @version ${version}\n` +
        `// @ea-frontend-version ${version}\n` +
        '// 命定之诗 · 群像助手独立前端（旅团名簿）\n' +
        `// 项目地址：https://github.com/${SCRIPT_REPO}`,
    },
  });

  const code = `${runtimeRes.outputFiles[0].text.replace(/\r\n?/g, '\n').trimEnd()}\n`;
  if (/<\/script/i.test(code)) {
    throw new Error('前端构建产物包含未转义的 </script> 标签');
  }
  return code;
}

/** 生成 jsDelivr 四节点自动回退、raw 直连兜底与手动版本切换的远程加载器脚本源码（默认锁定当前版本，不自动追分支）。 */
export function buildRemoteLoaderCode({
  defaultRef = VERSION,
  refKey = SCRIPT_REF_KEY,
} = {}) {
  const cleanDefault = String(defaultRef || VERSION).trim() || DEFAULT_SCRIPT_REF;
  const cleanRefKey = String(refKey ?? '');
  return `// 命定之诗 · 群像助手前端（jsDelivr 手动更新加载器）
// 项目地址：https://github.com/${SCRIPT_REPO}
// 默认锁定 ${cleanDefault} 版本（绝不后台自动追分支更新）；可在面板「⚙ 设置」中手动检查更新或切换版本。

(function () {
  const REPO = ${JSON.stringify(SCRIPT_REPO)};
  const ASSET_PATH = ${JSON.stringify(SCRIPT_ASSET_PATH)};
  const DEFAULT_REF = ${JSON.stringify(cleanDefault)};
  const REF_KEY = ${JSON.stringify(cleanRefKey)};
  const ORIGIN_KEY = ${JSON.stringify(CDN_ORIGIN_KEY)};
  const CDN_ORIGINS = ${JSON.stringify(CDN_ORIGINS)};
  const RAW_ORIGIN = 'https://raw.githubusercontent.com';
  const TIMEOUT_MS = 10000;
  const REF_RE = /^(?:main|dev|v?\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$/;

  function parentWindow() {
    let cur = window;
    while (true) {
      try {
        if (cur.parent && cur.parent !== cur && cur.parent.document) {
          cur = cur.parent;
          continue;
        }
      } catch (_) {
        /* 跨源停在当前可访问顶层 */
      }
      break;
    }
    return cur;
  }

  function readStorage(key) {
    if (!key) return '';
    for (const w of [parentWindow(), window]) {
      try {
        const v = w?.localStorage?.getItem(key) || '';
        if (v) return v;
      } catch (_) {}
    }
    return '';
  }

  function writeStorage(key, val) {
    if (!key) return;
    for (const w of [parentWindow(), window]) {
      try {
        if (w?.localStorage) {
          if (val) w.localStorage.setItem(key, val);
          else w.localStorage.removeItem(key);
          return;
        }
      } catch (_) {}
    }
  }

  function notifyError(msg) {
    const toastr = globalThis.toastr || parentWindow()?.toastr;
    if (typeof toastr?.error === 'function') toastr.error(msg);
    console.error('[群像助手 CDN] ' + msg);
  }

  function normalizeRef(raw, fallback) {
    const s = String(raw ?? '').trim().replace(/^@+/, '');
    if (!s || s.length > 64 || !REF_RE.test(s)) return fallback;
    return s;
  }

  function parseSemver(raw) {
    const m = String(raw ?? '').trim().match(/^v?(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z.-]+))?$/);
    if (!m) return null;
    const pre = m[4]
      ? m[4].split('.').map((p) => (/^\\d+$/.test(p) ? Number(p) : p))
      : [];
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre };
  }

  function compareSemver(a, b) {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return 0;
    if (pa.major !== pb.major) return pb.major - pa.major;
    if (pa.minor !== pb.minor) return pb.minor - pa.minor;
    if (pa.patch !== pb.patch) return pb.patch - pa.patch;
    if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
    if (pa.pre.length === 0) return -1;
    if (pb.pre.length === 0) return 1;
    const len = Math.max(pa.pre.length, pb.pre.length);
    for (let i = 0; i < len; i += 1) {
      const ai = pa.pre[i];
      const bi = pb.pre[i];
      if (ai === undefined) return 1;
      if (bi === undefined) return -1;
      if (ai === bi) continue;
      const aNum = typeof ai === 'number';
      const bNum = typeof bi === 'number';
      if (aNum && bNum) return bi - ai;
      if (aNum) return 1;
      if (bNum) return -1;
      return String(bi).localeCompare(String(ai));
    }
    return 0;
  }

  function isMutableRef(ref) {
    return ref === 'main' || ref === 'dev';
  }

  function isLikelyHtml(text) {
    const head = String(text ?? '').trimStart().slice(0, 256).toLowerCase();
    return head.startsWith('<') && (
      head.includes('<!doctype') || head.includes('<html') || head.includes('<head') || head.includes('<body')
    );
  }

  function extractHeaderVersion(code) {
    const m = String(code ?? '').slice(0, 600).match(/\\/\\/\\s*@version\\s+([^\\s\\r\\n]+)/i);
    return m ? m[1] : '';
  }

  function buildUrl(origin, ref, bust) {
    const base = origin === RAW_ORIGIN
      ? (RAW_ORIGIN + '/' + REPO + '/' + encodeURIComponent(ref) + '/' + ASSET_PATH)
      : (origin + '/gh/' + REPO + '@' + encodeURIComponent(ref) + '/' + ASSET_PATH);
    return bust ? (base + '?_t=' + Date.now()) : base;
  }

  function candidateOrigins(ref) {
    const saved = readStorage(ORIGIN_KEY);
    const mutable = isMutableRef(ref);
    const out = [];
    const add = (o) => { if (o && !out.includes(o)) out.push(o); };
    const skipSaved = mutable && saved && (
      saved.includes('gcore.jsdelivr.net') || saved.includes('testingcf.jsdelivr.net')
    );
    if (saved && !skipSaved) add(saved);
    for (const o of CDN_ORIGINS) {
      if (mutable && (o.includes('gcore.jsdelivr.net') || o.includes('testingcf.jsdelivr.net'))) continue;
      add(o);
    }
    if (mutable) {
      for (const o of CDN_ORIGINS) add(o);
    }
    add(RAW_ORIGIN);
    return out;
  }

  function resolveMinVersion(targetRef, curVer, loadedRef) {
    if (parseSemver(targetRef)) return '';
    const cur = String(curVer || '').trim();
    if (!cur) return '';
    const fromDev = /-(?:test|dev|alpha|beta|rc)/i.test(cur) || loadedRef === 'dev' || DEFAULT_REF === 'dev';
    if ((targetRef === 'main' && fromDev) || (targetRef === 'dev' && !fromDev)) return '';
    return cur;
  }

  async function fetchByRef(ref, minVersion) {
    const origins = candidateOrigins(ref);
    const mutable = isMutableRef(ref);
    const targetVer = parseSemver(ref);
    let notFoundCount = 0;
    let lastErr = '所有节点均加载失败';
    for (const origin of origins) {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : 0;
      try {
        const res = await fetch(buildUrl(origin, ref, mutable), {
          cache: mutable ? 'no-store' : 'default',
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });
        if (res.status === 404) {
          notFoundCount += 1;
          lastErr = '目标版本 ' + ref + ' 不存在 (404)';
          continue;
        }
        if (!res.ok) {
          lastErr = origin + ' HTTP ' + res.status;
          continue;
        }
        const code = await res.text();
        if (!code || code.length < 200 || isLikelyHtml(code) || !code.includes('EnsembleAssistantApp')) {
          lastErr = origin + ' 返回内容不是有效的群像助手脚本';
          continue;
        }
        const headerVer = extractHeaderVersion(code);
        if (targetVer && headerVer) {
          const hv = parseSemver(headerVer);
          if (hv && (hv.major !== targetVer.major || hv.minor !== targetVer.minor || hv.patch !== targetVer.patch)) {
            lastErr = origin + ' 返回版本(' + headerVer + ')与目标(' + ref + ')不符';
            continue;
          }
        } else if (minVersion && origin !== RAW_ORIGIN && headerVer && compareSemver(headerVer, minVersion) > 0) {
          lastErr = origin + ' 返回旧版脏缓存(' + headerVer + ' < ' + minVersion + ')';
          continue;
        }
        return { ok: true, code, origin, version: headerVer, ref };
      } catch (err) {
        lastErr = err && err.name === 'AbortError'
          ? (origin + ' 请求超时')
          : String(err && err.message || err);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return {
      ok: false,
      error: lastErr,
      allNotFound: notFoundCount > 0 && notFoundCount === origins.length,
    };
  }

  let loadedCode = '';
  let switchingPromise = null;
  const loader = {
    defaultRef: DEFAULT_REF,
    refKey: REF_KEY,
    activeRef: DEFAULT_REF,
    origin: '',
    loadedVersion: '',
    switchRef(nextRef) {
      if (switchingPromise) {
        return Promise.resolve({ ok: false, error: '正在切换脚本版本，请稍等片刻' });
      }
      const run = (async () => {
        const target = normalizeRef(nextRef, '');
        if (!target) return { ok: false, error: '无效的版本号或分支名' };
        const win = parentWindow();
        const prevRef = loader.activeRef;
        const prevOrigin = loader.origin;
        const prevVersion = loader.loadedVersion;
        const prevCode = loadedCode;
        const prevSaved = readStorage(REF_KEY);
        const curVer = win?.EnsembleAssistantApp?.version || prevVersion || '';
        const minVer = resolveMinVersion(target, curVer, prevRef);
        const fetched = await fetchByRef(target, minVer);
        if (!fetched.ok) return { ok: false, error: fetched.error };

        writeStorage(REF_KEY, target === DEFAULT_REF ? '' : target);
        if (fetched.origin) writeStorage(ORIGIN_KEY, fetched.origin);
        loader.activeRef = target;
        loader.origin = fetched.origin;
        loader.loadedVersion = fetched.version || '';

        try {
          if (win?.EnsembleAssistantApp && typeof win.EnsembleAssistantApp.stop === 'function') {
            win.EnsembleAssistantApp.stop();
          }
          (0, eval)(fetched.code);
          loadedCode = fetched.code;
          return { ok: true, ref: target, origin: fetched.origin, version: fetched.version || target };
        } catch (err) {
          writeStorage(REF_KEY, prevSaved);
          loader.activeRef = prevRef;
          loader.origin = prevOrigin;
          loader.loadedVersion = prevVersion;
          if (win) {
            win.__eaUiHandoff = {
              tab: 'settings',
              notice: { tone: 'err', text: '切换脚本版本 ' + target + ' 失败，已回退 ' + prevRef },
              ts: Date.now(),
            };
          }
          if (prevCode) {
            try {
              if (win?.EnsembleAssistantApp && typeof win.EnsembleAssistantApp.stop === 'function') {
                win.EnsembleAssistantApp.stop();
              }
              (0, eval)(prevCode);
              loadedCode = prevCode;
            } catch (_) {}
          }
          const msg = String(err && err.message || err);
          notifyError('切换脚本版本 ' + target + ' 失败，已回退 ' + prevRef + '：' + msg);
          return { ok: false, error: msg };
        }
      })();
      switchingPromise = run.finally(() => {
        switchingPromise = null;
      });
      return switchingPromise;
    },
  };

  function exposeRemoteHandle() {
    const win = parentWindow();
    if (win) {
      try { delete win.__eaOfflineBundle; } catch (_) { win.__eaOfflineBundle = false; }
      win.__eaRemoteLoader = loader;
    }
    try { delete globalThis.__eaOfflineBundle; } catch (_) { globalThis.__eaOfflineBundle = false; }
    globalThis.__eaRemoteLoader = loader;
  }

  (async function boot() {
    exposeRemoteHandle();
    const saved = normalizeRef(readStorage(REF_KEY), '');
    let target = saved || DEFAULT_REF;
    let res = await fetchByRef(target, '');
    if (!res.ok && saved && saved !== DEFAULT_REF) {
      if (res.allNotFound) writeStorage(REF_KEY, '');
      const fallback = await fetchByRef(DEFAULT_REF, '');
      if (fallback.ok) {
        loader.activeRef = DEFAULT_REF;
        loader.origin = fallback.origin;
        loader.loadedVersion = fallback.version || '';
        loadedCode = fallback.code;
        if (fallback.origin) writeStorage(ORIGIN_KEY, fallback.origin);
        (0, eval)(fallback.code);
        notifyError(
          res.allNotFound
            ? '自定义版本 ' + saved + ' 无效，已自动回退到默认版本 ' + DEFAULT_REF
            : '自定义版本 ' + saved + ' 暂不可达，本次先使用 ' + DEFAULT_REF + '，已保留你的版本设置',
        );
        return;
      }
      res = fallback;
      target = DEFAULT_REF;
    }
    // 仅测试预发布号（含 -test/-dev）在尚未打 Git Tag 全 404 时兜底 dev 分支；正式版严格锁死 Tag，绝不偷跑 main
    if (!res.ok && res.allNotFound && /-(?:test|dev)(?:\\.\\d+)?$/i.test(DEFAULT_REF)) {
      const devFallback = await fetchByRef('dev', '');
      if (devFallback.ok) {
        loader.activeRef = 'dev';
        loader.origin = devFallback.origin;
        loader.loadedVersion = devFallback.version || '';
        loadedCode = devFallback.code;
        if (devFallback.origin) writeStorage(ORIGIN_KEY, devFallback.origin);
        (0, eval)(devFallback.code);
        return;
      }
    }
    if (!res.ok) {
      notifyError('远程脚本加载失败（版本 ' + target + '）：' + res.error);
      return;
    }
    loader.activeRef = target;
    loader.origin = res.origin;
    loader.loadedVersion = res.version || '';
    loadedCode = res.code;
    if (res.origin) writeStorage(ORIGIN_KEY, res.origin);
    (0, eval)(res.code);
  })();
})();
`;
}

/** 构造手动更新版酒馆助手 JSON 脚本（默认锁定当前版本 Tag，不后台自动追分支；玩家可在设置页手动更新并自动固化）。 */
export function buildRemoteScriptJson(version = VERSION) {
  const ver = String(version ?? VERSION).trim();
  const isPre = isPrereleaseVersion(ver);
  const wbName = worldbookFilename(ver);
  const defaultRef = ver;
  const refKey = isPre ? `${SCRIPT_REF_KEY}_dev` : SCRIPT_REF_KEY;
  return {
    type: 'script',
    enabled: true,
    name: isPre ? `命定群像助手·旅团名簿（${ver} 手动更新测试版）` : '命定群像助手·旅团名簿（手动更新版）',
    id: isPre ? REMOTE_DEV_SCRIPT_ID : REMOTE_STABLE_SCRIPT_ID,
    content: buildRemoteLoaderCode({ defaultRef, refKey }),
    info: isPre
      ? `命定群像助手 ${ver} 手动更新测试版（默认锁定 ${ver}，绝不后台自动追分支；可在设置页手动检查更新或热切换版本并固化到酒馆脚本）。测试期间请关闭正式版脚本，并配套导入「${wbName}」。`
      : `命定群像助手手动更新版（默认锁定 ${ver}，绝不后台自动追分支；内置 jsDelivr 四节点回退，可在设置页手动一键更新并永久固定到酒馆脚本）。请配套导入「${wbName}」。`,
    button: {
      enabled: false,
      buttons: [],
    },
    data: {},
    export_with: {
      data: true,
      button: false,
    },
  };
}

/** 构造本地离线版酒馆助手 JSON 脚本（内置完整打包正文，零外网依赖且免疫锁版键，适合本地离线与开发测试）。 */
export function buildOfflineScriptJson(bundleCode, version = VERSION) {
  const ver = String(version ?? VERSION).trim();
  const isPre = isPrereleaseVersion(ver);
  const wbName = worldbookFilename(ver);
  return {
    type: 'script',
    enabled: true,
    name: `命定群像助手·旅团名簿（${ver} 本地离线版）`,
    id: isPre ? OFFLINE_DEV_SCRIPT_ID : OFFLINE_STABLE_SCRIPT_ID,
    content: `${OFFLINE_BUNDLE_PRELUDE}${String(bundleCode ?? '')}`,
    info: `命定群像助手 ${ver} 本地离线版（直接内置完整脚本，适合本地离线与开发测试，零外网依赖且不受版本锁定键影响；导入后请暂时关闭手动更新版避免重复挂载，并配套导入「${wbName}」）。`,
    button: {
      enabled: false,
      buttons: [],
    },
    data: {},
    export_with: {
      data: true,
      button: false,
    },
  };
}

/** 兼容旧单测导出别名（指向本地离线版脚本 JSON）。 */
export function buildFrontendScriptJson(bundleCode, version = VERSION) {
  return buildOfflineScriptJson(bundleCode, version);
}

export function build() {
  // 1. 先在内存中完成四产物构建与校验
  const source = assembleWorldbookSource();
  const wbJson = buildWorldbookJson(source, VERSION);
  const wbOutName = worldbookFilename(VERSION);
  const wbOutPath = path.join(__dirname, wbOutName);
  const wbSerialized = `${JSON.stringify(wbJson, null, 2)}\n`;

  const distCode = buildFrontendBundle(path.join(__dirname, 'frontend', 'src'), VERSION);
  const remoteJson = buildRemoteScriptJson(VERSION);
  const remoteOutName = remoteScriptFilename(VERSION);
  const remoteOutPath = path.join(__dirname, remoteOutName);
  const remoteSerialized = `${JSON.stringify(remoteJson, null, 2)}\n`;

  const offlineJson = buildOfflineScriptJson(distCode, VERSION);
  const offlineOutName = offlineScriptFilename(VERSION);
  const offlineOutPath = path.join(__dirname, offlineOutName);
  const offlineSerialized = `${JSON.stringify(offlineJson, null, 2)}\n`;

  // 2. 校验无误后统一写盘并清理旧产物
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(DIST_SCRIPT_PATH, distCode, 'utf8');
  fs.writeFileSync(wbOutPath, wbSerialized, 'utf8');
  fs.writeFileSync(remoteOutPath, remoteSerialized, 'utf8');
  fs.writeFileSync(offlineOutPath, offlineSerialized, 'utf8');

  const keepNames = new Set([wbOutName, remoteOutName, offlineOutName]);
  for (const ent of fs.readdirSync(__dirname, { withFileTypes: true })) {
    if (!ent.isFile() || keepNames.has(ent.name)) continue;
    if (/^命定群像助手(?:世界书|前端).*\.json$/.test(ent.name)) {
      fs.unlinkSync(path.join(__dirname, ent.name));
      console.log(`[build] 已清理旧版本导出：${ent.name}`);
    }
  }

  return {
    version: VERSION,
    distScriptPath: DIST_SCRIPT_PATH,
    outName: wbOutName,
    outPath: wbOutPath,
    wbJson,
    remoteOutName,
    remoteOutPath,
    remoteJson,
    offlineOutName,
    offlineOutPath,
    offlineJson,
  };
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const a = path.resolve(process.argv[1]);
  const b = path.resolve(__filename);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();

if (isDirectRun) {
  const { outName, remoteOutName, offlineOutName, offlineJson } = build();
  const kb = (Buffer.byteLength(offlineJson.content, 'utf8') / 1024).toFixed(1);
  console.log(`[build] 已生成 SillyTavern 世界书：${outName}`);
  console.log(`[build] 已生成远程分发构建：dist/ensemble-assistant.js (${kb} KB)`);
  console.log(`[build] 已生成手动更新版脚本：${remoteOutName}`);
  console.log(`[build] 已生成本地离线版脚本：${offlineOutName}`);
}
