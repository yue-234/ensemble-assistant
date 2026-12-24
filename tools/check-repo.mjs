import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';
import {
  DIST_SCRIPT_PATH,
  OFFLINE_DEV_SCRIPT_ID,
  OFFLINE_STABLE_SCRIPT_ID,
  PLOT_ORDER,
  REMOTE_DEV_SCRIPT_ID,
  REMOTE_STABLE_SCRIPT_ID,
  UPDATE_ORDER,
  VERSION,
  assembleWorldbookSource,
  buildFrontendBundle,
  buildOfflineScriptJson,
  buildRemoteScriptJson,
  buildWorldbookJson,
  isPrereleaseVersion,
  offlineScriptFilename,
  remoteScriptFilename,
  worldbookFilename,
} from '../build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const IGNORE_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const TEXT_EXTS = new Set(['.js', '.mjs', '.ejs', '.json', '.md', '.txt', '.yml', '.yaml', '.css', '.html', '.gitattributes', '.gitignore', 'LICENSE']);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full, out);
    } else {
      const ext = path.extname(ent.name).toLowerCase();
      if (TEXT_EXTS.has(ext) || TEXT_EXTS.has(ent.name)) out.push(full);
    }
  }
  return out;
}

const errors = [];

// 1. 全仓库 LF 换行校验（含 dist/ensemble-assistant.js）
const filesToCheckLf = walk(ROOT);
if (fs.existsSync(DIST_SCRIPT_PATH)) filesToCheckLf.push(DIST_SCRIPT_PATH);
for (const file of filesToCheckLf) {
  const buf = fs.readFileSync(file);
  if (buf.includes(0x0d)) {
    errors.push(`发现 CRLF 换行：${path.relative(ROOT, file)}`);
  }
}

// 2. 统一版本号规范与四处同源一致校验（package.json / package-lock.json / worldbook/00-header.ejs / frontend/src/config.js）
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
if (Object.prototype.hasOwnProperty.call(pkgJson, 'frontendVersion')) {
  errors.push('package.json 已合轨为单一版本号，请移除废弃的 frontendVersion 字段');
}
if (!/^v\d+\.\d+\.\d+(?:-(?:test|dev)\.\d+)?$/.test(VERSION)) {
  errors.push(`版本号格式不符合 SemVer（vX.Y.Z 或 vX.Y.Z-test.N）：${VERSION}`);
}
const rawVer = VERSION.replace(/^v/i, '');
const lockPath = path.join(ROOT, 'package-lock.json');
if (!fs.existsSync(lockPath)) {
  errors.push('缺少 package-lock.json，无法校验锁文件版本号同步');
} else {
  try {
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (lockJson.version !== rawVer || lockJson?.packages?.['']?.version !== rawVer) {
      errors.push(`package-lock.json 版本（${lockJson.version}）与 package.json（${rawVer}）不一致`);
    }
  } catch (err) {
    errors.push(`package-lock.json 解析失败：${err.message}`);
  }
}
const headerPath = path.join(ROOT, 'worldbook', '00-header.ejs');
if (fs.existsSync(headerPath)) {
  const headerText = fs.readFileSync(headerPath, 'utf8');
  const m = headerText.match(/\/\/\s*@ea-version\s+(v[^\s]+)/);
  if (!m || m[1] !== VERSION) {
    errors.push(`worldbook/00-header.ejs 的 @ea-version（${m ? m[1] : '缺失'}）与 package.json（${VERSION}）不一致`);
  }
}
const feCfgPath = path.join(ROOT, 'frontend', 'src', 'config.js');
if (!fs.existsSync(feCfgPath)) {
  errors.push('缺少前端配置源码：frontend/src/config.js');
} else {
  const feCfgText = fs.readFileSync(feCfgPath, 'utf8');
  const m = feCfgText.match(/export\s+const\s+APP_VERSION\s*=\s*['"](v[^'"]+)['"]/);
  if (!m || m[1] !== VERSION) {
    errors.push(`frontend/src/config.js 的 APP_VERSION（${m ? m[1] : '缺失'}）与 package.json（${VERSION}）不一致`);
  }
}

// 3. 世界书产物同步与槽位红线校验
const wbOutName = worldbookFilename(VERSION);
const remoteOutName = remoteScriptFilename(VERSION);
const offlineOutName = offlineScriptFilename(VERSION);
const keepRootJson = new Set([wbOutName, remoteOutName, offlineOutName]);

for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (ent.isFile() && /^命定群像助手(?:世界书|前端).*\.json$/.test(ent.name) && !keepRootJson.has(ent.name)) {
    errors.push(`根目录残留旧版本导出（应仅保留 ${[...keepRootJson].join(' / ')}）：${ent.name}`);
  }
}

const wbOutPath = path.join(ROOT, wbOutName);
if (!fs.existsSync(wbOutPath)) {
  errors.push(`缺少世界书导出产物：${wbOutName}（请先运行 npm run build）`);
} else {
  const expected = `${JSON.stringify(buildWorldbookJson(assembleWorldbookSource(), VERSION), null, 2)}\n`;
  const actual = fs.readFileSync(wbOutPath, 'utf8');
  if (actual !== expected) {
    errors.push(`世界书导出产物 ${wbOutName} 与 worldbook/* 源码不同步，请重新运行 npm run build`);
  }
  let parsed = null;
  try {
    parsed = JSON.parse(actual);
  } catch (err) {
    errors.push(`世界书导出产物 ${wbOutName} 不是合法 JSON：${err.message}`);
  }
  const e0 = parsed?.entries?.['0'];
  const e1 = parsed?.entries?.['1'];
  if (parsed && (!e0 || !e1)) {
    errors.push('导出世界书缺少双条目 entries["0"] / entries["1"]');
  } else if (parsed) {
    for (const [label, entry, expectOrder] of [
      ['剧情引导', e0, PLOT_ORDER],
      ['变量更新', e1, UPDATE_ORDER],
    ]) {
      if (entry.position !== 4 || entry.role !== 0 || entry.depth !== 1 || entry.constant !== true || entry.ignoreBudget !== true) {
        errors.push(`${label} 条目槽位配置不符合 position=4/role=0/depth=1/constant=true/ignoreBudget=true`);
      }
      if (entry.order !== expectOrder) {
        errors.push(`${label} 条目 order 应为 ${expectOrder}，实际为 ${entry.order}`);
      }
      if (!String(entry.comment || '').startsWith('[mvu_plot]')) {
        errors.push(`${label} 条目 comment 必须以 [mvu_plot] 开头`);
      }
      try {
        ejs.compile(String(entry.content || ''));
      } catch (err) {
        errors.push(`${label} 条目 EJS 编译失败：${err.message}`);
      }
    }
  }
}

// 4. 模板撰写铁律校验（防白熊具象例子渗入正式模板）
const forbiddenTemplateExamples = ['东门', '进面粉', '失火', '封城', '公开暴动', '喝茶'];
for (const tplFile of ['30-tpl-plot.ejs', '40-tpl-update.ejs']) {
  const tplText = fs.readFileSync(path.join(ROOT, 'worldbook', tplFile), 'utf8');
  for (const word of forbiddenTemplateExamples) {
    if (tplText.includes(word)) {
      errors.push(`模板 ${tplFile} 违反零具象举例铁律，出现词：${word}`);
    }
  }
}

// 5. dist/ensemble-assistant.js、远程脚本 JSON 与本地离线版 JSON 三件同步校验
const expectedBundle = buildFrontendBundle(path.join(ROOT, 'frontend', 'src'), VERSION);
if (!fs.existsSync(DIST_SCRIPT_PATH)) {
  errors.push('缺少远程分发构建产物：dist/ensemble-assistant.js（请先运行 npm run build）');
} else {
  const actualDist = fs.readFileSync(DIST_SCRIPT_PATH, 'utf8');
  if (actualDist !== expectedBundle) {
    errors.push('dist/ensemble-assistant.js 与 frontend/src/* 源码不同步，请重新运行 npm run build');
  }
  const headVer = actualDist.slice(0, 600).match(/\/\/\s*@version\s+([^\s\r\n]+)/i);
  if (!headVer || headVer[1] !== VERSION) {
    errors.push(`dist/ensemble-assistant.js 头部 @version（${headVer ? headVer[1] : '缺失'}）与 ${VERSION} 不一致`);
  }
}

const isPre = isPrereleaseVersion(VERSION);
const expectRemoteId = isPre ? REMOTE_DEV_SCRIPT_ID : REMOTE_STABLE_SCRIPT_ID;
const expectOfflineId = isPre ? OFFLINE_DEV_SCRIPT_ID : OFFLINE_STABLE_SCRIPT_ID;

const remoteOutPath = path.join(ROOT, remoteOutName);
if (!fs.existsSync(remoteOutPath)) {
  errors.push(`缺少手动更新版脚本产物：${remoteOutName}（请先运行 npm run build）`);
} else {
  const expectedRemote = `${JSON.stringify(buildRemoteScriptJson(VERSION), null, 2)}\n`;
  const actualRemote = fs.readFileSync(remoteOutPath, 'utf8');
  if (actualRemote !== expectedRemote) {
    errors.push(`手动更新版脚本 ${remoteOutName} 与源码不同步，请重新运行 npm run build`);
  }
  try {
    const parsed = JSON.parse(actualRemote);
    if (parsed.type !== 'script' || parsed.id !== expectRemoteId || typeof parsed.content !== 'string' || !parsed.content) {
      errors.push(`手动更新版脚本 ${remoteOutName} 结构不符合 TavernHelper 标准脚本格式`);
    } else if (!/^import\s+'https:\/\/gcore\.jsdelivr\.net\/gh\/yue-234\/ensemble-assistant@[^/'"]+\/dist\/ensemble-assistant\.js'$/.test(parsed.content.trim())) {
      errors.push(`手动更新版脚本 ${remoteOutName} 必须为单行静态 import 格式`);
    }
  } catch (err) {
    errors.push(`手动更新版脚本 ${remoteOutName} 不是合法 JSON：${err.message}`);
  }
}

const offlineOutPath = path.join(ROOT, offlineOutName);
if (!fs.existsSync(offlineOutPath)) {
  errors.push(`缺少本地离线版前端脚本产物：${offlineOutName}（请先运行 npm run build）`);
} else {
  const expectedOffline = `${JSON.stringify(buildOfflineScriptJson(expectedBundle, VERSION), null, 2)}\n`;
  const actualOffline = fs.readFileSync(offlineOutPath, 'utf8');
  if (actualOffline !== expectedOffline) {
    errors.push(`本地离线版脚本 ${offlineOutName} 与源码不同步，请重新运行 npm run build`);
  }
  try {
    const parsed = JSON.parse(actualOffline);
    if (parsed.type !== 'script' || parsed.id !== expectOfflineId || typeof parsed.content !== 'string' || !parsed.content) {
      errors.push(`本地离线版脚本 ${offlineOutName} 结构不符合 TavernHelper 标准脚本格式`);
    }
  } catch (err) {
    errors.push(`本地离线版脚本 ${offlineOutName} 不是合法 JSON：${err.message}`);
  }
}

// 6. Phase C 写回安全静态防线（词法跳过字符串/正则字面量后剥离注释，防误杀）
const feSrcDir = path.join(ROOT, 'frontend', 'src');
if (fs.existsSync(feSrcDir)) {
  const stripComments = (src) => {
    let out = '';
    let i = 0;
    const len = src.length;
    let lastSig = '';
    const regexPrev = new Set(['', '=', '(', ',', ':', '[', '!', '&', '|', '?', '{', '}', ';', '\n']);
    while (i < len) {
      const ch = src[i];
      const next = src[i + 1];
      if (ch === '\'' || ch === '"' || ch === '`') {
        const quote = ch;
        out += ch;
        i += 1;
        while (i < len) {
          const c = src[i];
          out += c;
          i += 1;
          if (c === '\\' && i < len) {
            out += src[i];
            i += 1;
            continue;
          }
          if (c === quote) break;
        }
        lastSig = quote;
        continue;
      }
      if (ch === '/' && next === '/') {
        i += 2;
        while (i < len && src[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
        i += 2;
        continue;
      }
      if (ch === '/' && regexPrev.has(lastSig)) {
        out += ch;
        i += 1;
        let inClass = false;
        while (i < len) {
          const c = src[i];
          out += c;
          i += 1;
          if (c === '\\' && i < len) {
            out += src[i];
            i += 1;
            continue;
          }
          if (c === '[') inClass = true;
          else if (c === ']') inClass = false;
          else if (c === '/' && !inClass) break;
          else if (c === '\n') break;
        }
        lastSig = '/';
        continue;
      }
      out += ch;
      if (ch === '\n' || !/\s/.test(ch)) lastSig = ch;
      i += 1;
    }
    return out;
  };
  for (const file of walk(feSrcDir)) {
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const isCommitModule = rel === 'frontend/src/commit.js';
    if (/replaceVariables|updateVariablesWith|insertOrAssignVariables/.test(text)) {
      errors.push(`Phase C 写回防线拦截：${rel} 禁止绕过 MVU 调用底层变量写回 API`);
    }
    if (!isCommitModule && /\breplaceMvuData(?:\s*\?\.)?\s*\(/.test(text)) {
      errors.push(`Phase C 写回防线拦截：仅允许 frontend/src/commit.js 调用 replaceMvuData（违规文件：${rel}）`);
    }
    if (!isCommitModule && /__questHelperCommitQueue/.test(text)) {
      errors.push(`Phase C 写回防线拦截：仅允许 frontend/src/commit.js 操作共享提交队列（违规文件：${rel}）`);
    }
    if (/['"`]主角['"`]\s+in\b/.test(text)) {
      errors.push(`Phase C 写回防线拦截：${rel} 不得硬编码任务助手专属 '主角' 存在性校验`);
    }
    if (/__qhSandboxHelper|quest-helper-studio|__questHelperReplySettle|__questHelperMvuSettle/.test(text)) {
      errors.push(`隔离防线拦截：${rel} 不得触碰任务助手私有桥、容器 ID 或 settle 键`);
    }
    if (/(?:delete\s+[^\n;]*关系列表|关系列表['"`\]\s]*(?:\[[^\]]+\]|\.[A-Za-z0-9_$]+)\s*=(?!=))/.test(text)) {
      errors.push(`Schema 红线拦截：${rel} 禁止写入 /关系列表`);
    }
    if (/subtree\s*:\s*true/.test(text)) {
      errors.push(`性能防线拦截：${rel} 不得使用 subtree: true 监听`);
    }
  }
}

if (errors.length) {
  console.error('[check-repo] 校验失败：');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`[check-repo] 全部通过（统一版本 ${VERSION} / LF 换行 / 四产物同步 / Phase C 写回与隔离防线）`);
