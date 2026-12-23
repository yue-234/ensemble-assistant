// 原卡双源批量只读头像联动：
// 1) 第一优先：status-avatar-db IndexedDB avatars 表（单次打开 DB + 单次只读事务批量 get，onupgradeneeded 立即 abort，永不建库不写库，识别 removed）
// 2) 第二优先：同步读取聊天变量 status.externalAvatars.partners（https 非 SVG 校验 + 前缀匹配）
// 3) 兜底：优雅首字圆章；结合 chatEpoch 与 el.isConnected 防止切聊串图。

import { parentWindow, readAvatarScopeKey, readChatId, readChatStatusVar, trySafe } from './host.js';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const PARTNER_NAME_SEP_RE = /[·•・‧･.\s]/;
const PARTNER_NAME_SEP_HEAD_RE = /^[·•・‧･.\s]/;
const MAX_AVATAR_CACHE_ENTRIES = 200;

function isDisallowedSvgUrl(str) {
  let decoded = str.toLowerCase();
  for (let i = 0; i < 3; i += 1) {
    if (decoded.includes('.svg') || decoded.includes('image/svg+xml')) return true;
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return true;
    }
  }
  return decoded.includes('.svg') || decoded.includes('image/svg+xml');
}

export function sanitizeAvatarUrl(raw, { externalOnly = false } = {}) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (!externalOnly && /^data:image\//i.test(s)) {
    return /^data:image\/(png|jpe?g|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon)(?:[;,]|$)/i.test(s) ? s : '';
  }
  try {
    const u = new URL(s);
    const allowedProto = externalOnly
      ? u.protocol === 'https:'
      : (u.protocol === 'https:' || u.protocol === 'http:');
    if (!allowedProto) return '';
    if (isDisallowedSvgUrl(s)) return '';
    return s;
  } catch {
    return '';
  }
}

export function resolvePartnerMapKey(partners, partnerName) {
  if (!partners || typeof partners !== 'object' || Array.isArray(partners)) return '';
  const name = String(partnerName || '').trim();
  if (!name || UNSAFE_KEYS.has(name)) return '';
  if (Object.prototype.hasOwnProperty.call(partners, name)) return name;
  if (name.length < 2 || PARTNER_NAME_SEP_RE.test(name)) return '';
  let matched = '';
  for (const key of Object.keys(partners)) {
    if (!key || UNSAFE_KEYS.has(key)) continue;
    if (key.length <= name.length || !key.startsWith(name)) continue;
    if (!PARTNER_NAME_SEP_HEAD_RE.test(key.slice(name.length, name.length + 1))) continue;
    if (matched) return '';
    matched = key;
  }
  return matched;
}

export function readChatPartnerAvatarFromStatus(statusObj, partnerName) {
  const name = String(partnerName || '').trim();
  if (!name) return '';
  const partners = statusObj?.externalAvatars?.partners;
  const key = resolvePartnerMapKey(partners, name);
  const url = key ? partners[key]?.url : '';
  return sanitizeAvatarUrl(url, { externalOnly: true });
}

/**
 * 单次打开 status-avatar-db + 单次只读事务批量读取多个角色的头像记录。
 * 返回 Map<name, string | null>：
 * - ''：明确 source_type === 'removed'（不再回退外部立绘包）
 * - 非空 URL：合法自定义头像
 * - null：无记录或数据库不可用（可回退外部立绘包）
 */
export function batchReadIdbPartnerAvatars(scopeKey, names, idbOverride = null, { timeoutMs = 3000 } = {}) {
  const cleanNames = Array.from(new Set(
    (Array.isArray(names) ? names : [])
      .map((n) => String(n || '').trim())
      .filter((n) => n && !UNSAFE_KEYS.has(n)),
  ));
  const emptyResult = new Map(cleanNames.map((n) => [n, null]));
  if (!cleanNames.length) return Promise.resolve(emptyResult);

  const idb = idbOverride
    || trySafe(() => parentWindow?.indexedDB, null)
    || trySafe(() => globalThis.indexedDB, null);
  if (!idb || typeof idb.open !== 'function') return Promise.resolve(emptyResult);

  return new Promise((resolve) => {
    let settled = false;
    let timeoutId = 0;
    const finish = (map) => {
      if (settled) return;
      settled = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = 0;
      }
      resolve(map);
    };
    const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 3000;
    timeoutId = setTimeout(() => finish(emptyResult), safeTimeoutMs);
    try {
      const req = idb.open('status-avatar-db');
      req.onupgradeneeded = () => {
        trySafe(() => req.transaction?.abort());
        finish(emptyResult);
      };
      req.onerror = (ev) => {
        trySafe(() => ev?.preventDefault?.());
        finish(emptyResult);
      };
      req.onblocked = () => finish(emptyResult);
      req.onsuccess = () => {
        const db = req.result;
        if (settled) {
          trySafe(() => db?.close());
          return;
        }
        try {
          if (!db || !db.objectStoreNames?.contains('avatars')) {
            trySafe(() => db?.close());
            finish(emptyResult);
            return;
          }
          const resultMap = new Map(cleanNames.map((n) => [n, null]));
          const tx = db.transaction('avatars', 'readonly');
          const store = tx.objectStore('avatars');
          let pending = cleanNames.length;
          const doneOne = () => {
            pending -= 1;
            if (pending <= 0) {
              trySafe(() => db.close());
              finish(resultMap);
            }
          };
          tx.onabort = () => {
            trySafe(() => db.close());
            finish(resultMap);
          };
          tx.onerror = () => {
            trySafe(() => db.close());
            finish(resultMap);
          };
          for (const name of cleanNames) {
            try {
              const getReq = store.get(`${scopeKey}::partner::${name}`);
              getReq.onsuccess = () => {
                const rec = getReq.result;
                if (rec && typeof rec === 'object') {
                  if (rec.source_type === 'removed') {
                    resultMap.set(name, '');
                  } else {
                    resultMap.set(name, sanitizeAvatarUrl(rec.value) || null);
                  }
                }
                doneOne();
              };
              getReq.onerror = (ev) => {
                trySafe(() => ev?.preventDefault?.());
                doneOne();
              };
            } catch {
              doneOne();
            }
          }
        } catch {
          trySafe(() => db?.close());
          finish(emptyResult);
        }
      };
    } catch {
      finish(emptyResult);
    }
  });
}

/** 根据角色名生成首字与低饱和复古底色，用于无头像时的优雅首字圆章。 */
export function buildInitialBadge(name) {
  const clean = String(name || '?').trim();
  const initial = Array.from(clean)[0] || '?';
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  }
  const palette = ['#6d4c3d', '#496354', '#465d73', '#7a4440', '#6b5b3e', '#584c6b'];
  const bg = palette[Math.abs(hash) % palette.length];
  return { initial, bg };
}

/** 创建带聊天级缓存与 chatEpoch 防串图保护的批量只读头像解析器。 */
export function createAvatarResolver({
  getChatId = readChatId,
  getScopeKey = readAvatarScopeKey,
  getStatusObj = readChatStatusVar,
  indexedDB = null,
} = {}) {
  let cacheKey = '';
  let chatEpoch = 0;
  let cache = new Map();
  let inFlight = new Map();

  const ensureContext = () => {
    const cid = String(getChatId?.() || '');
    const sk = String(getScopeKey?.() || 'status:unknown-character');
    const nextKey = `${cid}::${sk}`;
    if (nextKey !== cacheKey) {
      cacheKey = nextKey;
      chatEpoch += 1;
      cache = new Map();
      inFlight = new Map();
    }
    return { scopeKey: sk, epoch: chatEpoch };
  };

  const setCache = (name, value) => {
    if (!cache.has(name) && cache.size >= MAX_AVATAR_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(name, value);
  };

  const getCached = (name) => {
    ensureContext();
    const clean = String(name || '').trim();
    if (!clean) return undefined;
    return cache.has(clean) ? cache.get(clean) : undefined;
  };

  const getEpoch = () => ensureContext().epoch;

  const reset = () => {
    cacheKey = '';
    chatEpoch += 1;
    cache = new Map();
    inFlight = new Map();
  };

  const resolveBatch = async (names) => {
    const { scopeKey, epoch } = ensureContext();
    const uniqueNames = Array.from(new Set(
      (Array.isArray(names) ? names : [])
        .map((n) => String(n || '').trim())
        .filter((n) => n && !UNSAFE_KEYS.has(n)),
    ));
    const pendingPromises = new Set();
    const needFetch = [];
    for (const n of uniqueNames) {
      if (cache.has(n)) continue;
      if (inFlight.has(n)) {
        pendingPromises.add(inFlight.get(n));
      } else {
        needFetch.push(n);
      }
    }
    if (needFetch.length > 0) {
      const batchPromise = (async () => {
        const idbMap = await batchReadIdbPartnerAvatars(scopeKey, needFetch, indexedDB);
        if (ensureContext().epoch !== epoch) return;
        let statusObj = null;
        let statusLoaded = false;
        for (const name of needFetch) {
          const idbVal = idbMap.get(name);
          if (idbVal === '') {
            setCache(name, '');
          } else if (idbVal) {
            setCache(name, idbVal);
          } else {
            if (!statusLoaded) {
              statusObj = getStatusObj?.() || null;
              statusLoaded = true;
            }
            setCache(name, readChatPartnerAvatarFromStatus(statusObj, name));
          }
        }
      })().finally(() => {
        if (epoch !== chatEpoch) return;
        for (const name of needFetch) {
          if (inFlight.get(name) === batchPromise) inFlight.delete(name);
        }
      });
      for (const name of needFetch) inFlight.set(name, batchPromise);
      pendingPromises.add(batchPromise);
    }
    if (pendingPromises.size > 0) {
      await Promise.all(pendingPromises);
      if (ensureContext().epoch !== epoch) {
        return { epoch, stale: true, urls: new Map() };
      }
    }
    const urls = new Map();
    for (const name of uniqueNames) {
      urls.set(name, cache.get(name) || '');
    }
    return { epoch, stale: ensureContext().epoch !== epoch, urls };
  };

  return {
    getEpoch,
    getCached,
    reset,
    resolveBatch,
  };
}
