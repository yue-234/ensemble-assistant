import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  IMPORT_CDN_ORIGIN,
  SCRIPT_ASSET_PATH,
  SCRIPT_REPO,
} from './shared/cdn.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
if (!pkg || typeof pkg.version !== 'string' || !pkg.version.trim()) {
  throw new Error('package.json 缺少有效的 version 字段');
}
export const VERSION = `v${pkg.version.trim().replace(/^v/i, '')}`;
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

/** 生成极简单行静态 ESM import 脚本（正式版锁定当前 Tag，测试版指向 dev，由打包脚本内部负责检查更新、四节点拉取与自动写回固化）。 */
export function buildRemoteImportCode({
  ref = VERSION,
  origin = IMPORT_CDN_ORIGIN,
} = {}) {
  const cleanOrigin = String(origin || IMPORT_CDN_ORIGIN).replace(/\/+$/, '');
  const cleanRef = String(ref || VERSION).trim() || VERSION;
  return `import '${cleanOrigin}/gh/${SCRIPT_REPO}@${cleanRef}/${SCRIPT_ASSET_PATH}'`;
}

/** 构造手动更新版酒馆助手 JSON 脚本（极简单行静态 import 锁定当前正式版 Tag；玩家可在面板设置页手动检查更新并自动原地改写版本号）。 */
export function buildRemoteScriptJson(version = VERSION) {
  const ver = String(version ?? VERSION).trim();
  const isPre = isPrereleaseVersion(ver);
  const wbName = worldbookFilename(ver);
  const targetRef = isPre ? 'dev' : ver;
  return {
    type: 'script',
    enabled: true,
    name: isPre ? `命定群像助手·旅团名簿（${ver} 测试版）` : '命定群像助手·旅团名簿',
    id: isPre ? REMOTE_DEV_SCRIPT_ID : REMOTE_STABLE_SCRIPT_ID,
    content: buildRemoteImportCode({ ref: targetRef }),
    info: isPre
      ? `命定群像助手 ${ver} 远程测试版（单行 import，指向 dev 分支；可在面板设置页手动切换版本）。测试期间请关闭正式版脚本，并配套导入「${wbName}」。`
      : `命定群像助手 ${ver}（单行 import 锁定当前版本，不后台自动变版；可在面板设置页手动一键更新并自动写回新版本号）。请配套导入「${wbName}」。`,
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
