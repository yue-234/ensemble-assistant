import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
export const VERSION = `v${String(pkg.version || '0.1.0').replace(/^v/i, '')}`;
export const FRONTEND_VERSION = `v${String(pkg.frontendVersion || '0.1.0-test.1').replace(/^v/i, '')}`;

export const PLOT_ORDER = 1160;
export const UPDATE_ORDER = 99998;
export const FRONTEND_SCRIPT_ID = 'e4a9c2f1-8b3d-4e7a-9c52-1f6d8a4b2e90';

export function worldbookFilename(version = VERSION) {
  return `命定群像助手世界书${String(version ?? '').trim()}.json`;
}

export function frontendScriptFilename(version = FRONTEND_VERSION) {
  return `命定群像助手前端${String(version ?? '').trim()}.json`;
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

/** 使用 esbuild 编译离线单文件前端 IIFE（内置压缩后的 iframe CSS 与面板脚本）。 */
export function buildFrontendBundle(frontendSrcDir = path.join(__dirname, 'frontend', 'src'), version = FRONTEND_VERSION) {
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
        `// @ea-frontend-version ${version}\n` +
        '// 命定之诗 · 群像助手独立离线前端（旅团名簿｜直接导入酒馆助手即可，零外网依赖）\n' +
        '// 项目地址：https://github.com/yue-234/ensemble-assistant',
    },
  });

  const code = runtimeRes.outputFiles[0].text.replace(/\r\n?/g, '\n');
  if (/<\/script/i.test(code)) {
    throw new Error('前端构建产物包含未转义的 </script> 标签');
  }
  return code;
}

/** 构造可直接导入酒馆助手（TavernHelper / JS-Slash-Runner）的离线标准脚本 JSON。 */
export function buildFrontendScriptJson(
  bundleCode,
  frontendVersion = FRONTEND_VERSION,
  worldbookVersion = VERSION,
) {
  const feVer = String(frontendVersion ?? '').trim();
  const wbName = worldbookFilename(worldbookVersion);
  return {
    type: 'script',
    enabled: true,
    name: `命定群像助手·旅团名簿（${feVer}）`,
    id: FRONTEND_SCRIPT_ID,
    content: String(bundleCode ?? ''),
    info: `命定群像助手离线前端脚本 ${feVer}（旅团名簿｜独立离线单文件，零外网依赖；请配套导入「${wbName}」）。`,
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

export function build() {
  // 1. 先在内存中完成双产物构建与校验
  const source = assembleWorldbookSource();
  const wbJson = buildWorldbookJson(source, VERSION);
  const outName = worldbookFilename(VERSION);
  const outPath = path.join(__dirname, outName);
  const wbSerialized = `${JSON.stringify(wbJson, null, 2)}\n`;

  const feBundle = buildFrontendBundle();
  const feJson = buildFrontendScriptJson(feBundle, FRONTEND_VERSION, VERSION);
  const feOutName = frontendScriptFilename(FRONTEND_VERSION);
  const feOutPath = path.join(__dirname, feOutName);
  const feSerialized = `${JSON.stringify(feJson, null, 2)}\n`;

  // 2. 校验无误后统一写盘并清理旧产物
  fs.writeFileSync(outPath, wbSerialized, 'utf8');
  fs.writeFileSync(feOutPath, feSerialized, 'utf8');

  for (const ent of fs.readdirSync(__dirname, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (/^命定群像助手世界书.*\.json$/.test(ent.name) && ent.name !== outName) {
      fs.unlinkSync(path.join(__dirname, ent.name));
      console.log(`[build] 已清理旧版本世界书导出：${ent.name}`);
    } else if (/^命定群像助手前端.*\.json$/.test(ent.name) && ent.name !== feOutName) {
      fs.unlinkSync(path.join(__dirname, ent.name));
      console.log(`[build] 已清理旧版本前端导出：${ent.name}`);
    }
  }
  return { outName, outPath, wbJson, feOutName, feOutPath, feJson };
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const a = path.resolve(process.argv[1]);
  const b = path.resolve(__filename);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();

if (isDirectRun) {
  const { outName, feOutName, feJson } = build();
  const kb = (Buffer.byteLength(feJson.content, 'utf8') / 1024).toFixed(1);
  console.log(`[build] 已生成 SillyTavern 世界书：${outName}`);
  console.log(`[build] 已生成酒馆助手离线前端脚本：${feOutName}（内嵌脚本 ${kb} KB）`);
}
