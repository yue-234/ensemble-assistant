// 群像助手版本解析、历史基线过滤、世界书兼容扫描、远端 Tag 查询与酒馆脚本固化模块。
// 零任务助手标识符，严格遵循只读世界书扫描与受控酒馆脚本树写回契约。

import {
  BASELINE_SCRIPT_TAG,
  CDN_ORIGINS,
  DEFAULT_SCRIPT_REF,
  GITHUB_TAGS_URL,
  IMPORT_CDN_ORIGIN,
  JSDELIVR_VERSIONS_URL,
  SCRIPT_ASSET_PATH,
  SCRIPT_REPO,
} from '../../shared/cdn.js';

export const GITHUB_RAW_ORIGIN = 'https://raw.githubusercontent.com';
export const ALLOWED_SCRIPT_REF_RE = /^(?:main|dev|v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$/;

const VERSION_TAG_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/i;
const SCRIPT_HEADER_VER_RE = /\/\/\s*@version\s+([^\s\r\n]+)/i;
const EA_WORLDBOOK_VER_RE = /\/\/\s*@ea-version\s+(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i;
const GENERIC_VER_RE = /v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i;

const GITHUB_RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000;
let githubRateLimitedUntil = 0;

export function resetGithubRateLimitForTest() {
  githubRateLimitedUntil = 0;
}

export function normalizeScriptRef(raw, fallback = DEFAULT_SCRIPT_REF) {
  const s = String(raw ?? '').trim().replace(/^@+/, '');
  if (!s || s.length > 64) return fallback;
  if (!ALLOWED_SCRIPT_REF_RE.test(s)) return fallback;
  return s;
}

export function parseSemverTag(raw) {
  const m = String(raw ?? '').trim().match(VERSION_TAG_RE);
  if (!m) return null;
  const prerelease = m[4]
    ? m[4].split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];
  return {
    raw: `v${m[1]}.${m[2]}.${m[3]}${m[4] ? `-${m[4]}` : ''}`,
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease,
  };
}

// 降序比较器：a 更新返回 < 0，b 更新返回 > 0，相等返回 0
export function compareSemverTags(a, b) {
  const pa = typeof a === 'string' ? parseSemverTag(a) : a;
  const pb = typeof b === 'string' ? parseSemverTag(b) : b;
  if (!pa && !pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  if (pa.major !== pb.major) return pb.major - pa.major;
  if (pa.minor !== pb.minor) return pb.minor - pa.minor;
  if (pa.patch !== pb.patch) return pb.patch - pa.patch;
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return -1;
  if (pb.prerelease.length === 0) return 1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return 1;
    if (bi === undefined) return -1;
    if (ai === bi) continue;
    const aNum = typeof ai === 'number';
    const bNum = typeof bi === 'number';
    if (aNum && bNum) return bi - ai;
    if (aNum) return 1;
    if (bNum) return -1;
    const aStr = String(ai);
    const bStr = String(bi);
    return bStr < aStr ? -1 : (bStr > aStr ? 1 : 0);
  }
  return 0;
}

// 历史老 Tag 基线判断：按核心三位 [major, minor, patch] >= BASELINE_SCRIPT_TAG（v0.3.0）
// 过滤掉仅有世界书、不含 dist/ensemble-assistant.js 的 v0.1.0 / v0.1.1 / v0.2.0 / v0.2.1，
// 同时允许 v0.3.0-test.x 与 v0.3.0+。
export function isTagAtLeastBaseline(tag, baseline = BASELINE_SCRIPT_TAG) {
  const pt = typeof tag === 'string' ? parseSemverTag(tag) : tag;
  const pb = typeof baseline === 'string' ? parseSemverTag(baseline) : baseline;
  if (!pt || !pb) return false;
  if (pt.major !== pb.major) return pt.major > pb.major;
  if (pt.minor !== pb.minor) return pt.minor > pb.minor;
  return pt.patch >= pb.patch;
}

export function isPrereleaseTag(raw) {
  const p = parseSemverTag(raw);
  return Boolean(p && p.prerelease.length > 0);
}

export function isDevOrTestChannel({ ref = '', version = '' } = {}) {
  if (String(ref || '').trim() === 'dev') return true;
  const p = parseSemverTag(version);
  if (!p || !p.prerelease.length) return false;
  const first = String(p.prerelease[0] || '').toLowerCase();
  return first === 'test' || first === 'dev' || first === 'alpha' || first === 'beta' || first === 'rc';
}

export function hasNewerScriptVersion(currentVersion, latestTag) {
  const cur = parseSemverTag(currentVersion);
  const lat = parseSemverTag(latestTag);
  if (!cur || !lat) return false;
  return compareSemverTags(lat, cur) < 0;
}

export function detectScriptMetaConflict({ duplicateDetected = false, currentVersion = '', prevVersion = '' } = {}) {
  if (!duplicateDetected) {
    return { duplicateDetected: false, versionConflict: false, prevVersion: '' };
  }
  const cur = parseSemverTag(currentVersion)?.raw || String(currentVersion || '').trim();
  const prev = parseSemverTag(prevVersion)?.raw || String(prevVersion || '').trim();
  const versionConflict = Boolean(cur && prev && cur !== prev);
  return { duplicateDetected: true, versionConflict, prevVersion: prev };
}

export function extractVersionFromText(text) {
  const s = String(text || '');
  if (!s) return '';
  const eaMatch = s.match(EA_WORLDBOOK_VER_RE);
  if (eaMatch) return parseSemverTag(eaMatch[1])?.raw || eaMatch[1];
  const m = s.match(GENERIC_VER_RE);
  return m ? (parseSemverTag(m[1])?.raw || `v${m[1]}`) : '';
}

export function extractScriptHeaderVersion(code) {
  const head = String(code || '').slice(0, 600);
  const m = head.match(SCRIPT_HEADER_VER_RE);
  if (!m) return '';
  return parseSemverTag(m[1])?.raw || String(m[1]).trim();
}

export function isLikelyHtmlPayload(text) {
  const head = String(text || '').trimStart().slice(0, 256).toLowerCase();
  return head.startsWith('<') && (
    head.includes('<!doctype') || head.includes('<html') || head.includes('<head') || head.includes('<body')
  );
}

export function isMutableScriptRef(ref) {
  const r = String(ref || '').trim();
  return r === 'main' || r === 'dev';
}

export function buildScriptAssetUrl(origin, ref, { cacheBust = false } = {}) {
  const cleanOrigin = String(origin || CDN_ORIGINS[0]).replace(/\/+$/, '');
  const cleanRef = normalizeScriptRef(ref);
  let url;
  if (cleanOrigin === GITHUB_RAW_ORIGIN) {
    url = `${GITHUB_RAW_ORIGIN}/${SCRIPT_REPO}/${encodeURIComponent(cleanRef)}/${SCRIPT_ASSET_PATH}`;
  } else {
    url = `${cleanOrigin}/gh/${SCRIPT_REPO}@${encodeURIComponent(cleanRef)}/${SCRIPT_ASSET_PATH}`;
  }
  return cacheBust ? `${url}?_t=${Date.now()}` : url;
}

export function buildCandidateScriptOrigins(ref, savedOrigin = '') {
  const mutable = isMutableScriptRef(ref);
  const skipSavedForMutable = savedOrigin && (
    savedOrigin.includes('gcore.jsdelivr.net') || savedOrigin.includes('testingcf.jsdelivr.net')
  );
  const list = [];
  const pushUnique = (origin) => {
    if (!origin || list.includes(origin)) return;
    list.push(origin);
  };
  if (savedOrigin && (!mutable || !skipSavedForMutable)) {
    pushUnique(savedOrigin);
  }
  for (const origin of CDN_ORIGINS) {
    if (mutable && (origin.includes('gcore.jsdelivr.net') || origin.includes('testingcf.jsdelivr.net'))) {
      continue;
    }
    pushUnique(origin);
  }
  if (mutable) {
    for (const origin of CDN_ORIGINS) pushUnique(origin);
  }
  pushUnique(GITHUB_RAW_ORIGIN);
  return list;
}

export function resolveWorldbookVersionForScript(scriptVersion) {
  const p = parseSemverTag(scriptVersion);
  if (!p) return '';
  return `v${p.major}.${p.minor}.x`;
}

// 严格识别群像助手世界书条目，避免误扫任务助手或其他主世界书条目
export function isEnsembleAssistantEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const comment = String(entry.comment || entry.name || '').trim();
  const content = String(entry.content || '');
  if (/\[mvu_plot\]\s*群像助手[-—]?(?:剧情引导|变量更新)/i.test(comment)) return true;
  if (/\/\/\s*@ea-version\b/i.test(content)) return true;
  if (/\/\/\s*@ea-role\s+(?:plot|update|all)\b/i.test(content)) return true;
  if (/\bconst\s+_eaRole\s*=\s*['"](?:plot|update|all)['"]/.test(content)) return true;
  if (/\/事件\/群像助手/.test(content) && /<群像助手/.test(content)) return true;
  return false;
}

function classifyEntryRole(entry) {
  const comment = String(entry?.comment || entry?.name || '');
  const content = String(entry?.content || '');
  const roleMatch = content.match(/\/\/\s*@ea-role\s+(plot|update|all)\b/i)
    || content.match(/\bconst\s+_eaRole\s*=\s*['"](plot|update|all)['"]/);
  if (roleMatch) return roleMatch[1].toLowerCase();
  if (/剧情引导/.test(comment)) return 'plot';
  if (/变量更新/.test(comment)) return 'update';
  return 'unknown';
}

export function inspectWorldbookEntries(entries = [], { supported = true } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const matched = [];
  for (const entry of list) {
    if (!isEnsembleAssistantEntry(entry)) continue;
    const enabled = entry.enabled !== undefined
      ? Boolean(entry.enabled)
      : (entry.disable !== undefined ? !entry.disable : true);
    const comment = String(entry.comment || entry.name || '').trim();
    const content = String(entry.content || '');
    const version = extractVersionFromText(content) || extractVersionFromText(comment);
    const role = classifyEntryRole(entry);
    const bookName = String(entry._bookName || entry.bookName || '').trim();
    matched.push({ comment, bookName, enabled, version, role });
  }

  const enabledEntries = matched.filter((e) => e.enabled);
  const disabledEntries = matched.filter((e) => !e.enabled);
  const versions = [...new Set(enabledEntries.map((e) => e.version).filter(Boolean))].sort(compareSemverTags);
  const allVersions = [...new Set(matched.map((e) => e.version).filter(Boolean))].sort(compareSemverTags);
  const roles = new Set(enabledEntries.map((e) => e.role));
  const hasPlot = roles.has('plot') || roles.has('all');
  const hasUpdate = roles.has('update') || roles.has('all');
  const bookNames = [...new Set(enabledEntries.map((e) => e.bookName).filter(Boolean))];

  return {
    supported: Boolean(supported),
    found: matched.length > 0,
    enabledCount: enabledEntries.length,
    disabledCount: disabledEntries.length,
    hasPlot,
    hasUpdate,
    missingPart: enabledEntries.length > 0 && (!hasPlot || !hasUpdate),
    multiVersion: versions.length > 1,
    versions,
    version: versions[0] || allVersions[0] || '',
    bookNames,
    entries: matched,
  };
}

export function checkWorldbookCompatibility(scriptVersion, wbInfo) {
  if (!wbInfo) {
    return { status: 'unscanned', blocking: false, detail: '暂未扫描当前生效世界书' };
  }
  if (wbInfo.supported === false) {
    return { status: 'unsupported', blocking: false, detail: '当前宿主环境暂不支持自动扫描世界书' };
  }
  if (!wbInfo.found) {
    return { status: 'missing', blocking: true, detail: '未在当前生效世界书中检测到群像助手条目' };
  }
  if (wbInfo.enabledCount === 0) {
    return { status: 'disabled', blocking: true, detail: '检测到群像助手世界书条目，但当前全部处于关闭状态' };
  }
  if (wbInfo.missingPart) {
    const missingLabel = !wbInfo.hasPlot ? '剧情引导' : '变量更新';
    return { status: 'partial', blocking: true, detail: `当前仅启用了部分世界书条目（缺少「${missingLabel}」）` };
  }
  if (wbInfo.multiVersion) {
    return {
      status: 'multi_version',
      blocking: true,
      detail: `同时启用了多个版本的群像助手世界书（${wbInfo.versions.join(' / ')}），请只保留一份`,
    };
  }
  const ps = parseSemverTag(scriptVersion);
  const pw = parseSemverTag(wbInfo.version);
  if (!pw) {
    return { status: 'unknown_wb', blocking: false, detail: '已检测到世界书条目，但未能识别版本号（可能为旧版或手动改名）' };
  }
  if (!ps) {
    return { status: 'unknown_script', blocking: false, detail: `世界书版本 ${pw.raw}，当前前端版本号未知` };
  }
  if (ps.major === pw.major && ps.minor === pw.minor) {
    if (ps.raw === pw.raw) {
      return { status: 'exact', blocking: false, detail: `前端与世界书同为 ${ps.raw}，完全匹配` };
    }
    return {
      status: 'compatible',
      blocking: false,
      detail: `前端 ${ps.raw} 与世界书 ${pw.raw} 同属 v${ps.major}.${ps.minor}.x 兼容线`,
    };
  }
  const scriptNewer = (ps.major > pw.major) || (ps.major === pw.major && ps.minor > pw.minor);
  return {
    status: scriptNewer ? 'worldbook_older' : 'script_older',
    blocking: true,
    detail: scriptNewer
      ? `前端（${ps.raw}）高于世界书（${pw.raw}），请导入对应 v${ps.major}.${ps.minor}.x 世界书`
      : `世界书（${pw.raw}）高于前端（${ps.raw}），请将前端切换至 v${pw.major}.${pw.minor}.x`,
  };
}

export function worldbookCompatibilityBadge(compat) {
  const st = compat?.status || 'unknown';
  if (st === 'exact') return { tone: 'ok', text: '版本一致' };
  if (st === 'compatible') return { tone: 'ok', text: '同线兼容' };
  if (st === 'unsupported') return { tone: 'muted', text: '未开放扫描' };
  if (st === 'unscanned') return { tone: 'muted', text: '待扫描' };
  if (st === 'missing') return { tone: 'warn', text: '未检测到世界书' };
  if (st === 'disabled') return { tone: 'warn', text: '世界书未启用' };
  if (st === 'partial') return { tone: 'err', text: '条目不完整' };
  if (st === 'multi_version') return { tone: 'err', text: '多版本冲突' };
  if (st === 'worldbook_older') return { tone: 'err', text: '世界书需更新' };
  if (st === 'script_older') return { tone: 'err', text: '前端需更新' };
  return { tone: 'muted', text: '版本待确认' };
}

function filterSupportedTags(rawList, { includePrerelease = false, baseline = BASELINE_SCRIPT_TAG } = {}) {
  const seen = new Set();
  const kept = [];
  let rawValidCount = 0;
  for (const item of rawList || []) {
    const p = parseSemverTag(item);
    if (!p) continue;
    if (!includePrerelease && p.prerelease.length > 0) continue;
    rawValidCount += 1;
    if (!isTagAtLeastBaseline(p, baseline)) continue;
    if (seen.has(p.raw)) continue;
    seen.add(p.raw);
    kept.push(p.raw);
  }
  kept.sort(compareSemverTags);
  return {
    tags: kept,
    rawValidCount,
    filteredOutCount: Math.max(0, rawValidCount - kept.length),
  };
}

// 3 层降级远端 Tag 查询：GitHub Tags API（带限流冷却）-> jsDelivr API -> 静态 CDN fallback（package.json）
// 精准区分「已连通但尚无 >= v0.3.0 正式 Tag」与「网络/接口不可用」。
export async function queryRemoteTags({
  fetchImpl = globalThis.fetch,
  includePrerelease = false,
  baseline = BASELINE_SCRIPT_TAG,
  timeoutMs = 8000,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    return { ok: false, tags: [], noSupportedReleaseYet: false, source: 'none', error: '当前环境不支持 fetch' };
  }

  const fetchWithTimeout = async (url, init = {}) => {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
    try {
      return await fetchImpl(url, {
        cache: 'no-store',
        ...(ctrl ? { signal: ctrl.signal } : {}),
        ...init,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const errors = [];

  // 1) GitHub Tags API
  if (Date.now() >= githubRateLimitedUntil) {
    try {
      const res = await fetchWithTimeout(GITHUB_TAGS_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (res.status === 403 || res.status === 429) {
        githubRateLimitedUntil = Date.now() + GITHUB_RATE_LIMIT_COOLDOWN_MS;
        errors.push(`GitHub API 限流 (${res.status})`);
      } else if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const names = data.map((t) => t?.name).filter(Boolean);
          const filtered = filterSupportedTags(names, { includePrerelease, baseline });
          return {
            ok: true,
            tags: filtered.tags,
            rawValidCount: filtered.rawValidCount,
            filteredOutCount: filtered.filteredOutCount,
            noSupportedReleaseYet: filtered.tags.length === 0,
            source: 'github',
          };
        }
      } else {
        errors.push(`GitHub API HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`GitHub API 失败：${err?.message || err}`);
    }
  }

  // 2) jsDelivr Packages API
  try {
    const res = await fetchWithTimeout(JSDELIVR_VERSIONS_URL);
    if (res.ok) {
      const data = await res.json();
      const rawVersions = Array.isArray(data?.versions)
        ? data.versions.map((v) => (typeof v === 'string' ? v : v?.version)).filter(Boolean)
        : [];
      const filtered = filterSupportedTags(rawVersions, { includePrerelease, baseline });
      return {
        ok: true,
        tags: filtered.tags,
        rawValidCount: filtered.rawValidCount,
        filteredOutCount: filtered.filteredOutCount,
        noSupportedReleaseYet: filtered.tags.length === 0,
        source: 'jsdelivr',
      };
    }
    errors.push(`jsDelivr API HTTP ${res.status}`);
  } catch (err) {
    errors.push(`jsDelivr API 失败：${err?.message || err}`);
  }

  // 3) 静态 CDN 回退读取 main 分支 package.json 版本（仅作为连通兜底，不虚造不存在的 Tag）
  for (const origin of [CDN_ORIGINS[0], GITHUB_RAW_ORIGIN]) {
    try {
      const url = origin === GITHUB_RAW_ORIGIN
        ? `${GITHUB_RAW_ORIGIN}/${SCRIPT_REPO}/main/package.json`
        : `${origin}/gh/${SCRIPT_REPO}@main/package.json`;
      const res = await fetchWithTimeout(url);
      if (res.ok) {
        const pkg = await res.json();
        const ver = parseSemverTag(pkg?.version);
        const tags = (ver && (includePrerelease || ver.prerelease.length === 0) && isTagAtLeastBaseline(ver, baseline))
          ? [ver.raw]
          : [];
        return {
          ok: true,
          tags,
          rawValidCount: ver ? 1 : 0,
          filteredOutCount: ver && tags.length === 0 ? 1 : 0,
          noSupportedReleaseYet: tags.length === 0,
          source: 'static_fallback',
        };
      }
    } catch (err) {
      errors.push(`静态回退失败：${err?.message || err}`);
    }
  }

  return {
    ok: false,
    tags: [],
    noSupportedReleaseYet: false,
    source: 'failed',
    error: errors[0] || '未能连接远端版本服务',
  };
}

export async function fetchRemoteScriptTags(opts = {}) {
  const res = await queryRemoteTags(opts);
  return res.tags;
}

export function summarizeWorldbookReleaseCompatibility({ scriptVersion = '', wbInfo = null, remoteTags = [] } = {}) {
  const compat = checkWorldbookCompatibility(scriptVersion, wbInfo);
  const supportedTags = filterSupportedTags(remoteTags, { includePrerelease: false }).tags;
  const pw = parseSemverTag(wbInfo?.version);
  const ps = parseSemverTag(scriptVersion);
  const targetMajor = pw ? pw.major : ps?.major;
  const targetMinor = pw ? pw.minor : ps?.minor;

  let latestSameLineTag = '';
  if (Number.isInteger(targetMajor) && Number.isInteger(targetMinor)) {
    latestSameLineTag = supportedTags.find((tag) => {
      const p = parseSemverTag(tag);
      return p && p.major === targetMajor && p.minor === targetMinor;
    }) || '';
  }

  const latestOverallTag = supportedTags[0] || '';
  const hasSameLinePatchUpdate = Boolean(
    latestSameLineTag && ps && compareSemverTags(latestSameLineTag, ps) < 0,
  );
  const hasNewerMajorMinor = Boolean(
    latestOverallTag && ps && (() => {
      const po = parseSemverTag(latestOverallTag);
      return po && (po.major > ps.major || (po.major === ps.major && po.minor > ps.minor));
    })(),
  );

  return {
    compat,
    latestSameLineTag,
    latestOverallTag,
    hasSameLinePatchUpdate,
    hasNewerMajorMinor,
  };
}

export function evaluateSettingsUpdateNotice({
  scriptVersion = '',
  scriptRef = '',
  wbInfo = null,
  remoteTags = [],
  duplicateMeta = null,
} = {}) {
  const summary = summarizeWorldbookReleaseCompatibility({ scriptVersion, wbInfo, remoteTags });
  const isTestChannel = isDevOrTestChannel({ ref: scriptRef, version: scriptVersion });
  const hasDuplicateConflict = Boolean(duplicateMeta?.versionConflict);
  const blockingWb = Boolean(summary.compat?.blocking);
  const hasPatchUpdate = !isTestChannel && summary.hasSameLinePatchUpdate;

  return {
    showDot: blockingWb || hasPatchUpdate || hasDuplicateConflict,
    blockingWb,
    hasPatchUpdate,
    hasDuplicateConflict,
    isTestChannel,
    ...summary,
  };
}

export function buildImportSnippet(ref = DEFAULT_SCRIPT_REF, origin = IMPORT_CDN_ORIGIN) {
  const url = buildScriptAssetUrl(origin, normalizeScriptRef(ref));
  return `import '${url}'`;
}

export function parseScriptIdFromIframeName(iframeName) {
  const s = String(iframeName || '').trim();
  if (!s) return '';
  const m = s.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return m ? m[1] : '';
}

export function rewriteImportScriptContent(content, nextRef) {
  const src = String(content || '');
  const cleanRef = normalizeScriptRef(nextRef, '');
  if (!src || !cleanRef) return { ok: false, reason: '脚本内容或版本号无效' };

  // 1) 远程自动更新加载器中的 DEFAULT_REF 常量
  const loaderRe = /(const\s+DEFAULT_REF\s*=\s*['"])([^'"]+)(['"])/;
  if (loaderRe.test(src)) {
    const nextContent = src.replace(loaderRe, `$1${cleanRef}$3`);
    return { ok: true, content: nextContent, mode: 'remote_loader' };
  }

  // 2) 单行 import('https://.../gh/yue-234/ensemble-assistant@<ref>/dist/ensemble-assistant.js')
  const cdnRe = new RegExp(
    `(gh/${SCRIPT_REPO.replace('/', '\\/')}@)([^/'"]+)(/${SCRIPT_ASSET_PATH.replace('.', '\\.')})`,
    'g',
  );
  if (cdnRe.test(src)) {
    const nextContent = src.replace(cdnRe, `$1${cleanRef}$3`);
    return { ok: true, content: nextContent, mode: 'cdn_import' };
  }

  // 3) raw.githubusercontent.com 单行 import
  const rawRe = new RegExp(
    `(raw\\.githubusercontent\\.com/${SCRIPT_REPO.replace('/', '\\/')}/)([^/'"]+)(/${SCRIPT_ASSET_PATH.replace('.', '\\.')})`,
    'g',
  );
  if (rawRe.test(src)) {
    const nextContent = src.replace(rawRe, `$1${cleanRef}$3`);
    return { ok: true, content: nextContent, mode: 'raw_import' };
  }

  return { ok: false, reason: '未在当前酒馆脚本中找到可识别的群像助手远程入口锚点' };
}

function flattenScriptTree(nodes, out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (node.type === 'folder' && Array.isArray(node.scripts)) {
      flattenScriptTree(node.scripts, out);
    } else if (node.type === 'script' || typeof node.content === 'string') {
      out.push(node);
    }
  }
  return out;
}

export function scanHostScriptEntry({ getScriptTrees, ownScriptId = '', ownIframeName = '' } = {}) {
  if (typeof getScriptTrees !== 'function') {
    return { supported: false, found: false, writable: false, reason: '当前酒馆助手未提供脚本树读写接口' };
  }
  let trees;
  try {
    trees = getScriptTrees();
  } catch (err) {
    return { supported: false, found: false, writable: false, reason: `读取酒馆脚本失败：${err?.message || err}` };
  }
  const scripts = flattenScriptTree(trees);
  const targetId = String(ownScriptId || parseScriptIdFromIframeName(ownIframeName) || '').trim();
  let matched = null;
  if (targetId) {
    matched = scripts.find((s) => String(s.id || '').trim() === targetId) || null;
  } else {
    const candidates = scripts.filter(
      (s) => String(s.content || '').includes(SCRIPT_REPO) && String(s.content || '').includes(SCRIPT_ASSET_PATH),
    );
    if (candidates.length > 1) {
      return {
        supported: true,
        found: true,
        writable: false,
        reason: '检测到多个群像助手远程脚本且无法定位当前脚本 ID，为防止误写已禁用自动固定',
      };
    }
    matched = candidates[0] || null;
  }

  if (!matched) {
    return { supported: true, found: false, writable: false, currentRef: '', reason: '未在全局脚本树中定位到当前群像助手脚本' };
  }
  const src = String(matched.content || '');
  const testRewrite = rewriteImportScriptContent(src, DEFAULT_SCRIPT_REF);
  const extractCurrentRef = () => {
    const loaderMatch = src.match(/const\s+DEFAULT_REF\s*=\s*['"]([^'"]+)['"]/);
    if (loaderMatch) return normalizeScriptRef(loaderMatch[1], '');
    const cdnMatch = src.match(new RegExp(`gh/${SCRIPT_REPO.replace('/', '\\/')}@([^/'"]+)/${SCRIPT_ASSET_PATH.replace('.', '\\.')}`));
    if (cdnMatch) return normalizeScriptRef(cdnMatch[1], '');
    const rawMatch = src.match(new RegExp(`raw\\.githubusercontent\\.com/${SCRIPT_REPO.replace('/', '\\/')}/([^/'"]+)/${SCRIPT_ASSET_PATH.replace('.', '\\.')}`));
    if (rawMatch) return normalizeScriptRef(rawMatch[1], '');
    return '';
  };
  return {
    supported: true,
    found: true,
    writable: testRewrite.ok,
    currentRef: extractCurrentRef(),
    scriptId: String(matched.id || ''),
    scriptName: String(matched.name || '命定群像助手前端'),
    mode: testRewrite.mode || '',
    reason: testRewrite.ok ? '' : testRewrite.reason,
  };
}

export async function persistHostScriptRef({
  getScriptTrees,
  updateScriptTreesWith,
  ownScriptId = '',
  ownIframeName = '',
  nextRef,
  onBeforeCommit,
} = {}) {
  const cleanRef = normalizeScriptRef(nextRef, '');
  if (!cleanRef) return { ok: false, message: '版本号格式无效，未写入酒馆脚本' };
  if (typeof getScriptTrees !== 'function' || typeof updateScriptTreesWith !== 'function') {
    return { ok: false, message: '当前宿主不支持自动写入酒馆脚本，请使用下方「复制单行 import」手动更新' };
  }

  const scan = scanHostScriptEntry({ getScriptTrees, ownScriptId, ownIframeName });
  if (!scan.found || !scan.writable) {
    return { ok: false, message: scan.reason || '当前脚本不支持自动固定版本' };
  }

  let updated = false;
  let rewriteErr = '';
  let notifiedBeforeCommit = false;
  const patchTree = (nodes) => {
    if (!Array.isArray(nodes)) return nodes;
    return nodes.map((node) => {
      if (!node || typeof node !== 'object') return node;
      if (node.type === 'folder' && Array.isArray(node.scripts)) {
        return { ...node, scripts: patchTree(node.scripts) };
      }
      if (String(node.id || '') === scan.scriptId) {
        const rw = rewriteImportScriptContent(node.content || '', cleanRef);
        if (rw.ok) {
          updated = true;
          if (!notifiedBeforeCommit && typeof onBeforeCommit === 'function') {
            notifiedBeforeCommit = true;
            try {
              onBeforeCommit({ ref: cleanRef, scriptName: scan.scriptName });
            } catch {
              /* 忽略 */
            }
          }
          return { ...node, content: rw.content };
        }
        rewriteErr = rw.reason || '替换失败';
      }
      return node;
    });
  };

  try {
    await Promise.resolve(updateScriptTreesWith((trees) => patchTree(trees)));
  } catch (err) {
    return { ok: false, message: `写入酒馆脚本失败：${err?.message || err}` };
  }
  if (!updated) {
    return { ok: false, message: rewriteErr || '未找到目标脚本节点，未能写入' };
  }
  return { ok: true, ref: cleanRef, scriptName: scan.scriptName, message: `已将 ${cleanRef} 固定到酒馆脚本「${scan.scriptName}」` };
}

export function resolveSwitchMinVersion({ currentVersion = '', targetRef = '' } = {}) {
  const target = normalizeScriptRef(targetRef, '');
  if (!target) return '';
  // 切到具体语义化 Tag 时不做 minVersion 拦截（允许降级/回滚）
  if (parseSemverTag(target)) return '';
  // 切到 main/dev 时，跨分支切换允许降级；仅同分支刷新要求不低于当前版本
  const fromDevOrTest = isDevOrTestChannel({ version: currentVersion });
  if ((target === 'main' && fromDevOrTest) || (target === 'dev' && !fromDevOrTest)) return '';
  return parseSemverTag(currentVersion)?.raw || '';
}

export async function fetchScriptByRef(ref, {
  savedOrigin = '',
  minVersion = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
} = {}) {
  const cleanRef = normalizeScriptRef(ref, '');
  if (!cleanRef) return { ok: false, error: '无效的版本号或分支名', allNotFound: false };
  if (typeof fetchImpl !== 'function') return { ok: false, error: '当前环境不支持 fetch', allNotFound: false };

  const origins = buildCandidateScriptOrigins(cleanRef, savedOrigin);
  const mutable = isMutableScriptRef(cleanRef);
  const targetVer = parseSemverTag(cleanRef);
  let notFoundCount = 0;
  let lastError = '所有节点均加载失败';

  for (const origin of origins) {
    const url = buildScriptAssetUrl(origin, cleanRef, { cacheBust: mutable });
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
    try {
      const res = await fetchImpl(url, {
        cache: mutable ? 'no-store' : 'default',
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (res.status === 404) {
        notFoundCount += 1;
        lastError = `目标版本 ${cleanRef} 不存在或未包含前端脚本 (404)`;
        continue;
      }
      if (!res.ok) {
        lastError = `节点 ${origin} 返回 HTTP ${res.status}`;
        continue;
      }
      const code = await res.text();
      if (!code || code.length < 200 || isLikelyHtmlPayload(code)) {
        lastError = `节点 ${origin} 返回内容不是有效的群像助手脚本`;
        continue;
      }
      const headerVer = extractScriptHeaderVersion(code);
      if (targetVer && headerVer) {
        const hv = parseSemverTag(headerVer);
        if (hv && hv.raw !== targetVer.raw) {
          lastError = `节点 ${origin} 返回版本（${headerVer}）与目标（${cleanRef}）不符`;
          continue;
        }
      } else if (minVersion && origin !== GITHUB_RAW_ORIGIN && headerVer && compareSemverTags(headerVer, minVersion) > 0) {
        // raw.githubusercontent.com 视为最终直连真值，不做 minVersion 拒绝；jsDelivr 脏缓存校验
        lastError = `节点 ${origin} 缓存滞后（${headerVer} < ${minVersion}）`;
        continue;
      }
      return { ok: true, code, origin, url, version: headerVer, ref: cleanRef };
    } catch (err) {
      lastError = err?.name === 'AbortError' ? `节点 ${origin} 请求超时` : `节点 ${origin} 失败：${err?.message || err}`;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    ok: false,
    error: lastError,
    allNotFound: notFoundCount > 0 && notFoundCount === origins.length,
  };
}
