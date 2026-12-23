// 群像助手前端主入口（Phase C 显式写回 + 远程热更新自举版）。
// 全局暴露 window.EnsembleAssistantApp（open / close / refresh / stop / getScriptMeta），与任务助手完全隔离。

/* global __EA_PANEL_CSS__, __EA_PANEL_JS__ */
const PANEL_CSS = typeof __EA_PANEL_CSS__ === 'string' ? __EA_PANEL_CSS__ : '';
const PANEL_JS = typeof __EA_PANEL_JS__ === 'string' ? __EA_PANEL_JS__ : '';
import { APP_VERSION, GLOBAL_APP_KEY, STORAGE_KEYS } from './config.js';
import * as host from './host.js';
import { createAvatarResolver } from './avatar.js';
import { buildEnsembleViewModel } from './reader.js';
import { createDrawerFrame, mountBookmark, mountWand } from './entry.js';
import {
  clearReplySettle,
  createCommitter,
  markMvuSettled,
  markReplyReceived,
} from './commit.js';
import { createEnsembleActions } from './actions.js';
import { detectScriptMetaConflict } from './scriptRef.js';
import {
  OFFLINE_BUNDLE_KEY,
  consumePersistNotice,
  consumeUiHandoff,
  createScriptUpdater,
} from './updater.js';

let activeApp = null;

export function start() {
  if (activeApp) return activeApp;

  const win = host.parentWindow;
  const doc = win?.document;
  if (!win || !doc) return null;

  // 检测重复启用脚本并干净卸载旧实例
  const prevApp = win[GLOBAL_APP_KEY];
  const duplicateMeta = detectScriptMetaConflict({
    duplicateDetected: Boolean(prevApp && typeof prevApp.stop === 'function'),
    currentVersion: APP_VERSION,
    prevVersion: prevApp?.version || '',
  });
  if (prevApp && typeof prevApp.stop === 'function') {
    host.trySafe(() => prevApp.stop());
  }

  const hasOwnOffline = Boolean(globalThis[OFFLINE_BUNDLE_KEY] || win[OFFLINE_BUNDLE_KEY]);

  host.installSandboxHelper(win);

  const avatarResolver = createAvatarResolver({
    getChatId: host.readChatId,
    getScopeKey: host.readAvatarScopeKey,
    getStatusObj: host.readChatStatusVar,
  });

  const normalizeEntryMode = (raw) => (raw === 'wand' || raw === 'both' ? raw : 'bookmark');
  let entryMode = normalizeEntryMode(host.readStorage(STORAGE_KEYS.ENTRY_MODE));
  const savedBookmarkPos = (() => {
    const raw = host.readStorage(STORAGE_KEYS.BOOKMARK_POS);
    if (!raw) return null;
    return host.trySafe(() => JSON.parse(raw), null);
  })();
  const isBookmarkActive = () => entryMode === 'bookmark' || entryMode === 'both';
  const isWandActive = () => entryMode === 'wand' || entryMode === 'both';

  let lastFocus = null;
  let refreshTimer = 0;
  let stopped = false;
  let wand = null;
  let drawer = null;

  const readViewModel = () => buildEnsembleViewModel({
    statData: host.readStat(),
    chat: host.readChatArray(),
    eventHooks: host.readEventHooks(),
  });

  const syncEntryMounts = () => {
    if (stopped) return;
    if (isWandActive()) {
      if (!wand) wand = mountWand(doc, win, { onOpen: () => open() });
    } else if (wand) {
      wand.destroy();
      wand = null;
    }
    bookmark.setVisible(isBookmarkActive() && !drawer?.isOpened());
  };

  const committer = createCommitter({
    onAfterCommit: () => {
      if (!stopped && drawer?.isOpened()) drawer.refresh();
    },
  });
  const liveActions = createEnsembleActions({ committer });

  const updater = createScriptUpdater({
    win,
    currentVersion: APP_VERSION,
    isOfflineBundle: hasOwnOffline,
    duplicateMeta,
    readStorage: host.readStorage,
    writeStorage: host.writeStorage,
    helper: host.helper,
    isHostGenerating: () => host.isHostGenerating(win),
    isDrawerOpened: () => Boolean(drawer?.isOpened()),
    stopCurrentApp: (opts) => stop(opts),
    restartCurrentApp: () => start(),
    toast: host.toast,
  });

  const panelBridge = {
    avatarResolver,
    getChatId: host.readChatId,
    readViewModel,
    readStorage: host.readStorage,
    writeStorage: host.writeStorage,
    copyText: (text) => host.copyToClipboard(text, { win }),
    getEntryMode: () => entryMode,
    onEntryModeChange: (nextMode) => {
      entryMode = normalizeEntryMode(nextMode);
      host.writeStorage(STORAGE_KEYS.ENTRY_MODE, entryMode);
      syncEntryMounts();
    },
    getBookmarkEnabled: () => isBookmarkActive(),
    onBookmarkChange: (enabled) => {
      entryMode = enabled ? 'bookmark' : 'wand';
      host.writeStorage(STORAGE_KEYS.ENTRY_MODE, entryMode);
      syncEntryMounts();
    },
    getActions: () => liveActions,
    getScriptMeta: () => updater.getScriptMeta(),
    scanHostScript: () => updater.scanHostScript(),
    persistHostScript: (ref) => updater.persistHostScript(ref),
    onScriptRefChange: (ref, opts) => updater.switchRef(ref, opts),
    readActiveWorldbookInfo: () => host.readActiveWorldbookInfo(),
    consumePersistNotice: () => consumePersistNotice(host.readStorage, host.writeStorage),
    toast: (msg, kind) => host.toast(msg, kind),
    onClose: () => close(),
  };

  drawer = createDrawerFrame(win, doc, {
    panelCss: PANEL_CSS,
    panelJs: PANEL_JS,
    panelBridge,
    onBeforeClose: () => {
      bookmark.setVisible(isBookmarkActive());
      if (lastFocus && !host.isCoarsePointer()) {
        host.safeFocus(lastFocus);
      }
      lastFocus = null;
      updater.schedulePendingBoot();
    },
  });

  const open = async (openOpts = null) => {
    if (stopped) return;
    lastFocus = doc.activeElement;
    bookmark.setVisible(false);
    try {
      await drawer.open(openOpts);
    } catch (err) {
      if (stopped) return;
      bookmark.setVisible(isBookmarkActive());
      host.toast(`旅团名簿打开失败：${err?.message || err}`, 'err');
    }
  };

  const close = () => {
    if (stopped) return;
    drawer.close();
  };

  const bookmark = mountBookmark(doc, win, {
    onOpen: () => open(),
    initialPos: savedBookmarkPos,
    onPosChange: (pos) => {
      host.writeStorage(STORAGE_KEYS.BOOKMARK_POS, JSON.stringify(pos));
    },
  });
  syncEntryMounts();

  const scheduleRefresh = () => {
    if (stopped || !drawer.isOpened()) return;
    if (refreshTimer) win.clearTimeout(refreshTimer);
    refreshTimer = win.setTimeout(() => {
      refreshTimer = 0;
      if (!stopped && drawer.isOpened()) drawer.refresh();
    }, 120);
  };

  // 只读监听聊天变更事件（切聊清空头像缓存并刷新抽屉；兼容 TavernHelper eventOn 返回对象或 undefined 防漏解绑/双绑）
  const stCtx = host.stContext();
  const stEvents = globalThis.tavern_events || win.tavern_events || stCtx?.eventTypes || stCtx?.event_types;
  const stEventSource = stCtx?.eventSource || stCtx?.event_source;
  const eventOn = host.helper('eventOn');
  const eventRemoveListener = host.helper('eventRemoveListener');

  const offHandlers = [];
  const bindEvent = (eventName, fn) => {
    if (!eventName) return;
    if (typeof eventOn === 'function') {
      let boundOk = false;
      let handle;
      try {
        handle = eventOn(eventName, fn);
        boundOk = true;
      } catch {
        boundOk = false;
      }
      if (!boundOk) return;
      if (typeof handle === 'function') {
        offHandlers.push(handle);
      } else if (handle && typeof handle.stop === 'function') {
        offHandlers.push(() => handle.stop());
      } else if (typeof eventRemoveListener === 'function') {
        offHandlers.push(() => eventRemoveListener(eventName, fn));
      }
      return;
    }
    if (stEventSource && typeof stEventSource.on === 'function') {
      host.trySafe(() => {
        stEventSource.on(eventName, fn);
        if (typeof stEventSource.removeListener === 'function') {
          offHandlers.push(() => stEventSource.removeListener(eventName, fn));
        } else if (typeof stEventSource.off === 'function') {
          offHandlers.push(() => stEventSource.off(eventName, fn));
        }
      });
    }
  };

  const onChatChanged = () => {
    clearReplySettle(win);
    avatarResolver.reset();
    drawer.clearCapsule();
    scheduleRefresh();
  };
  const onMessageReceived = () => {
    markReplyReceived(win, host.readChatArray().length, host.readChatId());
    drawer.clearCapsule();
    scheduleRefresh();
  };
  const onFloorChanged = () => {
    clearReplySettle(win);
    drawer.clearCapsule();
    scheduleRefresh();
  };
  const onMvuUpdateEnded = () => {
    markMvuSettled(win, host.readChatArray().length, host.readChatId());
    scheduleRefresh();
    updater.schedulePendingBoot();
  };

  bindEvent(stEvents?.CHAT_CHANGED || 'chat_id_changed', onChatChanged);
  bindEvent(stEvents?.MESSAGE_RECEIVED || 'message_received', onMessageReceived);
  for (const evName of [
    stEvents?.MESSAGE_SWIPED || 'message_swiped',
    stEvents?.MESSAGE_DELETED || 'message_deleted',
  ]) {
    bindEvent(evName, onFloorChanged);
  }
  bindEvent(stEvents?.MESSAGE_EDITED || 'message_edited', () => {
    drawer.clearCapsule();
    scheduleRefresh();
  });
  bindEvent(stEvents?.VARIABLE_UPDATE_ENDED || 'mag_variable_update_ended', onMvuUpdateEnded);

  let selfFrameObserver = null;
  const selfWin = typeof window !== 'undefined' ? window : null;
  const onPageHide = () => stop();

  const stop = ({ preserveOfflineFlag = false } = {}) => {
    if (stopped) return;
    stopped = true;
    updater.destroy();
    if (refreshTimer) win.clearTimeout(refreshTimer);
    if (selfWin && typeof selfWin.removeEventListener === 'function') {
      host.trySafe(() => selfWin.removeEventListener('pagehide', onPageHide));
    }
    if (selfFrameObserver) {
      host.trySafe(() => selfFrameObserver.disconnect());
      selfFrameObserver = null;
    }
    for (const off of offHandlers) host.trySafe(off);
    offHandlers.length = 0;
    wand?.destroy();
    wand = null;
    bookmark.destroy();
    drawer.destroy();
    clearReplySettle(win);
    host.removeSandboxHelper(win);
    if (win[GLOBAL_APP_KEY] === app) {
      host.trySafe(() => { delete win[GLOBAL_APP_KEY]; });
      if (!preserveOfflineFlag && hasOwnOffline && win[OFFLINE_BUNDLE_KEY]) {
        host.trySafe(() => { delete win[OFFLINE_BUNDLE_KEY]; });
      }
    }
    activeApp = null;
  };

  // 自卸载防线：脚本 iframe 被宿主重建或卸载时自动释放顶层抽屉与事件监听（窄祖先链 childList，零 subtree）
  if (selfWin && typeof selfWin.addEventListener === 'function') {
    host.trySafe(() => selfWin.addEventListener('pagehide', onPageHide, { once: true }));
    const selfFrame = host.trySafe(() => selfWin.frameElement, null);
    const ObserverCtor = win?.MutationObserver || globalThis.MutationObserver;
    if (selfFrame && typeof ObserverCtor === 'function') {
      selfFrameObserver = new ObserverCtor(() => {
        if (!stopped && !selfFrame.isConnected) stop();
      });
      const seen = new Set();
      let cur = selfFrame.parentElement;
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        host.trySafe(() => selfFrameObserver.observe(cur, { childList: true }));
        if (cur === doc.body || cur === doc.documentElement) break;
        cur = cur.parentElement;
      }
    }
  }

  const app = {
    version: APP_VERSION,
    open,
    close,
    refresh: () => drawer.refresh(),
    stop,
    getScriptMeta: () => updater.getScriptMeta(),
  };

  win[GLOBAL_APP_KEY] = app;
  activeApp = app;

  const handoff = consumeUiHandoff(win);
  if (handoff) {
    win.setTimeout(() => {
      if (!stopped) void open(handoff);
    }, 60);
  }
  void updater.bootstrapOverride();

  return app;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  start();
}
