// 群像助手宿主桥接：爬升同源父窗口、读取 stat_data / chat / 聊天变量、检测生成态与最新楼层签名。
// 绝不触碰任务助手的私有宿主桥与 settle 键。

import { SANDBOX_BRIDGE_KEY } from './config.js';
import { inspectWorldbookEntries } from './scriptRef.js';

export function trySafe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function resolveHostWindow(startWindow = typeof window !== 'undefined' ? window : globalThis) {
  if (!startWindow) return globalThis;
  let cur = startWindow;
  while (true) {
    try {
      if (cur.parent && cur.parent !== cur && cur.parent.document) {
        cur = cur.parent;
        continue;
      }
    } catch {
      /* 跨源停在当前可访问最顶层 */
    }
    break;
  }
  return cur;
}

export const parentWindow = typeof window === 'undefined' ? globalThis : resolveHostWindow(window);

function candidateWindows() {
  const ownWindow = typeof window === 'undefined' ? null : window;
  const list = [];
  for (const win of [parentWindow, ownWindow, globalThis]) {
    if (win && !list.includes(win)) list.push(win);
  }
  return list;
}

export function installSandboxHelper(win = parentWindow) {
  if (!win) return;
  trySafe(() => {
    Object.defineProperty(win, SANDBOX_BRIDGE_KEY, {
      value: (name) => (typeof globalThis[name] === 'function' ? globalThis[name] : null),
      configurable: true,
      enumerable: false,
      writable: true,
    });
  });
}

export function removeSandboxHelper(win = parentWindow) {
  if (!win) return;
  trySafe(() => {
    if (Object.prototype.hasOwnProperty.call(win, SANDBOX_BRIDGE_KEY)) {
      delete win[SANDBOX_BRIDGE_KEY];
    }
  });
}

export function helper(name) {
  const own = globalThis[name];
  if (typeof own === 'function') return own;
  for (const win of candidateWindows()) {
    const shared = trySafe(() => win.TavernHelper?.[name], null);
    if (typeof shared === 'function') return shared;
    const bridged = trySafe(() => win[SANDBOX_BRIDGE_KEY]?.(name), null);
    if (typeof bridged === 'function') return bridged;
  }
  return null;
}

export function stContext() {
  let partialCtx = null;
  for (const win of candidateWindows()) {
    const st = trySafe(() => win.SillyTavern, null);
    if (!st) continue;
    const fromFn = trySafe(() => (typeof st.getContext === 'function' ? st.getContext() : null), null);
    if (fromFn && Array.isArray(fromFn.chat)) return fromFn;
    const fallbackChat = trySafe(() => st.chat, null);
    if (Array.isArray(fallbackChat)) {
      if (fromFn && typeof fromFn === 'object') {
        return {
          ...fromFn,
          chat: fallbackChat,
          chatMetadata: fromFn.chatMetadata ?? trySafe(() => st.chatMetadata, undefined),
        };
      }
      return { chat: fallbackChat, chatMetadata: trySafe(() => st.chatMetadata, undefined) };
    }
    if (!partialCtx && fromFn && typeof fromFn === 'object') partialCtx = fromFn;
  }
  return partialCtx;
}

export function readChatArray() {
  const chat = stContext()?.chat;
  return Array.isArray(chat) ? chat : [];
}

export function readChatId() {
  return trySafe(() => {
    const ctx = stContext();
    const id = ctx?.chatId ?? ctx?.chatMetadata?.chat_id ?? '';
    return String(id ?? '').trim();
  }, '');
}

export function readAvatarScopeKey() {
  const getCurChar = helper('getCurrentCharacterName');
  const fromHelper = typeof getCurChar === 'function'
    ? trySafe(() => String(getCurChar() || '').trim(), '')
    : '';
  const fromCtx = fromHelper ? '' : trySafe(() => String(stContext()?.name2 || '').trim(), '');
  return `status:${fromHelper || fromCtx || 'unknown-character'}`;
}

function readLastMessageIdNum() {
  const getLastMessageId = helper('getLastMessageId');
  if (getLastMessageId) {
    const last = trySafe(() => getLastMessageId(), -1);
    if (typeof last === 'number' && Number.isFinite(last) && last >= 0) return last;
  }
  const chat = readChatArray();
  return chat.length > 0 ? chat.length - 1 : -1;
}

/** 只读获取最新有效楼层的完整 stat_data。 */
export function readStat() {
  const chat = stContext()?.chat;
  const lastId = readLastMessageIdNum();
  const getVariables = helper('getVariables');
  if (getVariables) {
    if (lastId >= 0) {
      try {
        const vars = getVariables({ type: 'message', message_id: lastId });
        if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
      } catch {
        /* 退回 chat 扫描 */
      }
    } else if (!Array.isArray(chat)) {
      try {
        const vars = getVariables({ type: 'message', message_id: 'latest' });
        if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
      } catch {
        /* 退回 chat 扫描 */
      }
    }
  }
  if (Array.isArray(chat)) {
    for (let i = chat.length - 1; i >= 0; i -= 1) {
      const msg = chat[i];
      const vars = msg?.variables?.[msg.swipe_id ?? 0];
      if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
    }
  }
  return {};
}

/** 获取宿主 MVU 变量引擎 API（跨候选窗口探测）。 */
export function getMvuApi(win = parentWindow) {
  const list = win ? [win, ...candidateWindows()] : candidateWindows();
  const seen = new Set();
  for (const w of list) {
    if (!w || seen.has(w)) continue;
    seen.add(w);
    const mvu = trySafe(() => w.Mvu, null);
    if (mvu && typeof mvu.getMvuData === 'function' && typeof mvu.replaceMvuData === 'function') {
      return mvu;
    }
  }
  return null;
}

/**
 * 读取最新非系统楼层签名 { chatId, msgId, swipeId, chatCount }，用于写前竞态核验与 5 秒撤回防跨楼。
 */
export function readLatestFloorSignature() {
  const chatId = readChatId();
  const chat = readChatArray();
  const chatCount = chat.length;
  for (let i = chatCount - 1; i >= 0; i -= 1) {
    const msg = chat[i];
    if (!msg || msg.is_system) continue;
    return {
      chatId,
      msgId: i,
      swipeId: msg.swipe_id ?? 0,
      chatCount,
    };
  }
  return {
    chatId,
    msgId: readLastMessageIdNum(),
    swipeId: null,
    chatCount,
  };
}

/** 检测 SillyTavern 当前是否处于 AI 生成态（含异常中断残留豁免与无 getComputedStyle 时 fail-open）。 */
export function isHostGenerating(win = parentWindow) {
  try {
    const ctx = stContext() || trySafe(() => win?.SillyTavern?.getContext?.(), null);
    if (ctx && (ctx.isGenerating === true || ctx.generating === true || ctx.is_send_press === true)) {
      return true;
    }
    if (win?.is_send_press === true) return true;

    const sp = ctx?.streamingProcessor || win?.streamingProcessor;
    const hostExplicitIdle = Boolean(
      ctx
      && (ctx.isGenerating === false || ctx.generating === false)
      && ctx.is_send_press === false
      && win?.is_send_press !== true,
    );
    if (
      sp
      && sp.isFinished === false
      && sp.isStopped !== true
      && sp.isAborted !== true
      && sp.abortController?.signal?.aborted !== true
      && !hostExplicitIdle
    ) {
      return true;
    }
  } catch {
    /* 继续 DOM 兜底 */
  }
  return trySafe(() => {
    const stopBtn = win?.document?.getElementById?.('mes_stop');
    if (!stopBtn || typeof win.getComputedStyle !== 'function') return false;
    const display = win.getComputedStyle(stopBtn)?.display;
    return Boolean(display) && display !== 'none';
  }, false);
}

/** 写回后持久化当前聊天存档（失败静默告警，不阻断操作）。 */
export async function saveHostChat(win = parentWindow) {
  const saveFn = stContext()?.saveChat || trySafe(() => win?.SillyTavern?.getContext?.()?.saveChat, null);
  if (typeof saveFn === 'function') {
    await saveFn();
  }
}

/** 可选重绘最新楼层消息。 */
export async function refreshLastHostMessage() {
  const refreshOne = helper('refreshOneMessage');
  const id = readLastMessageIdNum();
  if (typeof refreshOne === 'function' && id >= 0) {
    await refreshOne(id);
  }
}

export function readChatScopedVar(varKey, parseFn = (v) => v) {
  const getVars = helper('getVariables');
  if (typeof getVars === 'function') {
    const fromHelper = trySafe(() => {
      const vars = getVars({ type: 'chat' });
      return vars && Object.prototype.hasOwnProperty.call(vars, varKey) ? parseFn(vars[varKey]) : null;
    }, null);
    if (fromHelper !== null && fromHelper !== undefined) return fromHelper;
  }
  const fromMeta = trySafe(() => {
    const metaVars = stContext()?.chatMetadata?.variables;
    return metaVars && Object.prototype.hasOwnProperty.call(metaVars, varKey) ? parseFn(metaVars[varKey]) : null;
  }, null);
  return fromMeta !== null && fromMeta !== undefined ? fromMeta : null;
}

export function readEventHooks() {
  return readChatScopedVar('qa_event_hooks', (raw) => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = trySafe(() => JSON.parse(raw), null);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }
    return typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  });
}

export function readChatStatusVar() {
  return readChatScopedVar('status', (raw) => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = trySafe(() => JSON.parse(raw), null);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }
    return typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  });
}

export function readStorage(key) {
  for (const win of candidateWindows()) {
    const val = trySafe(() => (win.localStorage ? win.localStorage.getItem(key) || '' : null), null);
    if (val !== null) return val;
  }
  return '';
}

export function writeStorage(key, value) {
  for (const win of candidateWindows()) {
    const wrote = trySafe(() => {
      if (!win.localStorage) return false;
      if (value === null || value === undefined) {
        win.localStorage.removeItem(key);
      } else {
        win.localStorage.setItem(key, String(value));
      }
      return true;
    }, false);
    if (wrote) return;
  }
}

export async function copyToClipboard(text, options = {}) {
  const str = String(text ?? '');
  if (!str) return false;
  if (typeof options.copyFn === 'function') {
    try {
      return Boolean(await options.copyFn(str));
    } catch {
      return false;
    }
  }
  const win = options.win || parentWindow;
  for (const nav of [win?.navigator, globalThis.navigator]) {
    try {
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        await nav.clipboard.writeText(str);
        return true;
      }
    } catch {
      /* 尝试降级 */
    }
  }
  for (const doc of [win?.document, globalThis.document]) {
    try {
      if (!doc || !doc.body || typeof doc.createElement !== 'function' || typeof doc.execCommand !== 'function') {
        continue;
      }
      const ta = doc.createElement('textarea');
      ta.value = str;
      ta.setAttribute?.('readonly', '');
      if (ta.style) {
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
      }
      doc.body.appendChild(ta);
      ta.select?.();
      const copied = Boolean(doc.execCommand('copy'));
      ta.remove?.();
      if (copied) return true;
    } catch {
      /* 尝试下一个 document */
    }
  }
  return false;
}

export function toast(message, kind = 'info') {
  const toastr = globalThis.toastr ?? parentWindow?.toastr;
  const map = { ok: 'success', err: 'error', warn: 'warning' };
  const method = map[kind] || kind;
  if (typeof toastr?.[method] === 'function') {
    toastr[method](message);
    return true;
  }
  if (typeof toastr?.info === 'function') {
    toastr.info(message);
    return true;
  }
  return false;
}

export function isCoarsePointer() {
  return trySafe(() => (
    typeof parentWindow?.matchMedia === 'function'
      && parentWindow.matchMedia('(pointer: coarse)').matches
      && !parentWindow.matchMedia('(any-pointer: fine)').matches
  ), false);
}

export function safeFocus(target) {
  if (!target || typeof target.focus !== 'function') return false;
  try {
    target.focus({ preventScroll: true });
    return true;
  } catch {
    return trySafe(() => {
      target.focus();
      return true;
    }, false);
  }
}

async function trySafeAsync(fn, fallback = null) {
  try {
    return await Promise.resolve(fn());
  } catch {
    return fallback;
  }
}

/** 只读扫描当前活跃世界书中的全部条目（角色绑定 / 聊天绑定 / 全局启用），不支持时静默降级。 */
export async function readActiveWorldbookEntries() {
  const getWorldbook = helper('getWorldbook') || helper('getLorebookEntries');
  const getCharBooks = helper('getCharWorldbookNames') || helper('getCharLorebooks');
  const getChatBook = helper('getChatWorldbookName') || helper('getChatLorebook');
  const getGlobalBooks = helper('getGlobalWorldbookNames');
  const getSettings = helper('getLorebookSettings');
  const hasEnumerator = Boolean(
    typeof getCharBooks === 'function'
    || typeof getChatBook === 'function'
    || typeof getGlobalBooks === 'function'
    || typeof getSettings === 'function',
  );
  if (typeof getWorldbook !== 'function' || !hasEnumerator) {
    return { supported: false, entries: [] };
  }

  const bookNames = new Set();
  const addName = (raw) => {
    const s = String(raw || '').trim();
    if (s) bookNames.add(s);
  };

  // 1) 角色卡绑定世界书
  if (typeof getCharBooks === 'function') {
    const charBooks = await trySafeAsync(() => getCharBooks('current'), null);
    if (charBooks && typeof charBooks === 'object') {
      addName(charBooks.primary);
      if (Array.isArray(charBooks.additional)) charBooks.additional.forEach(addName);
    }
  }

  // 2) 聊天绑定世界书
  if (typeof getChatBook === 'function') {
    addName(await trySafeAsync(() => getChatBook('current'), ''));
  }

  // 3) 全局启用世界书
  if (typeof getGlobalBooks === 'function') {
    const globals = await trySafeAsync(() => getGlobalBooks(), []);
    if (Array.isArray(globals)) globals.forEach(addName);
  } else if (typeof getSettings === 'function') {
    const st = await trySafeAsync(() => getSettings(), null);
    if (Array.isArray(st?.selected_global_lorebooks)) {
      st.selected_global_lorebooks.forEach(addName);
    }
  }

  const allEntries = [];
  for (const name of bookNames) {
    const entries = await trySafeAsync(() => getWorldbook(name), []);
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (entry && typeof entry === 'object') {
        allEntries.push({ ...entry, _bookName: name });
      }
    }
  }
  return { supported: true, entries: allEntries };
}

/** 只读检测当前生效的群像助手世界书版本与完整性状态。 */
export async function readActiveWorldbookInfo() {
  const { supported, entries } = await readActiveWorldbookEntries();
  if (!supported) {
    return inspectWorldbookEntries([], { supported: false });
  }
  return inspectWorldbookEntries(entries, { supported: true });
}
