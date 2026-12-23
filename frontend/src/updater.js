// 群像助手前端热更新与自举运行时控制器。
// 关键约束：
// 1) getScriptId / getIframeName 严格只读 globalThis（自身脚本 iframe 作用域），绝不跨窗口借用父窗口。
// 2) 离线脚本与测试远程通道均严格隔离正式版锁版键；离线脚本手动切换时通过 stop({ preserveOfflineFlag: true }) 保留离线标志。
// 3) 切版本/延迟自举严格避让 AI 生成中与抽屉展开态，切版本失败时自动回滚重启旧实例。

import {
  CDN_ORIGIN_KEY,
  DEFAULT_SCRIPT_REF,
  PERSIST_NOTICE_KEY,
  SCRIPT_REF_KEY,
} from '../../shared/cdn.js';
import {
  fetchScriptByRef,
  normalizeScriptRef,
  persistHostScriptRef,
  resolveSwitchMinVersion,
  scanHostScriptEntry,
} from './scriptRef.js';

export const UI_HANDOFF_KEY = '__eaUiHandoff';
export const SELF_BOOT_KEY = '__eaSelfBoot';
export const BOOTSTRAPPED_REF_KEY = '__eaBootstrappedRef';
export const REMOTE_LOADER_KEY = '__eaRemoteLoader';
export const OFFLINE_BUNDLE_KEY = '__eaOfflineBundle';

const HANDOFF_TTL_MS = 15000;

export function saveUiHandoff(win, payload) {
  if (!win || !payload) return;
  try {
    win[UI_HANDOFF_KEY] = { ...payload, ts: Date.now() };
  } catch {
    /* 忽略 */
  }
}

export function consumeUiHandoff(win) {
  if (!win) return null;
  try {
    const raw = win[UI_HANDOFF_KEY];
    delete win[UI_HANDOFF_KEY];
    if (!raw || typeof raw !== 'object') return null;
    if (Date.now() - Number(raw.ts || 0) > HANDOFF_TTL_MS) return null;
    return raw;
  } catch {
    return null;
  }
}

export function clearUiHandoff(win) {
  if (!win) return;
  try {
    delete win[UI_HANDOFF_KEY];
  } catch {
    /* 忽略 */
  }
}

export function consumePersistNotice(readStorage, writeStorage) {
  const raw = readStorage?.(PERSIST_NOTICE_KEY);
  if (!raw) return null;
  writeStorage?.(PERSIST_NOTICE_KEY, '');
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (Date.now() - Number(parsed.ts || 0) > 10 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistNotice(writeStorage, notice) {
  if (!writeStorage || !notice) return;
  writeStorage(PERSIST_NOTICE_KEY, JSON.stringify({ ...notice, ts: Date.now() }));
}

function getOwnScriptId() {
  try {
    if (typeof globalThis.getScriptId === 'function') {
      return String(globalThis.getScriptId() || '').trim();
    }
  } catch {
    /* 忽略 */
  }
  return '';
}

function getOwnIframeName() {
  try {
    if (typeof globalThis.getIframeName === 'function') {
      return String(globalThis.getIframeName() || '').trim();
    }
  } catch {
    /* 忽略 */
  }
  try {
    if (typeof window !== 'undefined' && window.name) {
      return String(window.name).trim();
    }
  } catch {
    /* 忽略 */
  }
  return '';
}

export function createScriptUpdater({
  win,
  currentVersion,
  isOfflineBundle = false,
  duplicateMeta = { duplicateDetected: false, versionConflict: false, prevVersion: '' },
  readStorage,
  writeStorage,
  helper,
  isHostGenerating,
  isDrawerOpened,
  stopCurrentApp,
  restartCurrentApp,
  toast,
  evalCode = (code) => (0, eval)(code),
} = {}) {
  let pendingBoot = null;
  let pendingTimer = 0;
  let switchingPromise = null;
  let destroyed = false;

  const stopLingeringGlobalApp = () => {
    try {
      if (win?.EnsembleAssistantApp && typeof win.EnsembleAssistantApp.stop === 'function') {
        win.EnsembleAssistantApp.stop({ preserveOfflineFlag: isOfflineBundle });
      }
    } catch {
      /* 忽略 */
    }
  };

  const getRemoteLoader = () => {
    try {
      return globalThis[REMOTE_LOADER_KEY] || win?.[REMOTE_LOADER_KEY] || null;
    } catch {
      return null;
    }
  };

  const resolveRefStorageKey = (loader) => {
    if (isOfflineBundle) return '';
    if (loader && typeof loader.refKey === 'string') return loader.refKey;
    if (loader && loader.defaultRef && loader.defaultRef !== DEFAULT_SCRIPT_REF) return '';
    return SCRIPT_REF_KEY;
  };

  const getScriptMeta = () => {
    const loader = getRemoteLoader();
    const hasRemoteLoader = Boolean(loader && typeof loader.switchRef === 'function');
    const refKey = resolveRefStorageKey(loader);
    const savedRef = refKey ? normalizeScriptRef(readStorage?.(refKey) || '', '') : '';
    const defaultRef = normalizeScriptRef(loader?.defaultRef || currentVersion, currentVersion || DEFAULT_SCRIPT_REF);
    const activeRef = isOfflineBundle
      ? normalizeScriptRef(globalThis[BOOTSTRAPPED_REF_KEY] || currentVersion, currentVersion)
      : normalizeScriptRef(
        loader?.activeRef || globalThis[BOOTSTRAPPED_REF_KEY] || savedRef || defaultRef,
        defaultRef,
      );
    return {
      version: currentVersion,
      activeRef,
      savedRef,
      defaultRef,
      origin: String(loader?.origin || (isOfflineBundle ? '' : readStorage?.(CDN_ORIGIN_KEY) || '')),
      hasRemoteLoader,
      isOfflineBundle: Boolean(isOfflineBundle),
      selfBooted: !hasRemoteLoader && Boolean(globalThis[BOOTSTRAPPED_REF_KEY]),
      duplicateDetected: Boolean(duplicateMeta?.duplicateDetected),
      versionConflict: Boolean(duplicateMeta?.versionConflict),
      prevVersion: String(duplicateMeta?.prevVersion || ''),
    };
  };

  const scanHostScript = () => {
    const meta = getScriptMeta();
    if (meta.isOfflineBundle) {
      return { supported: false, found: false, writable: false, reason: '本地离线版不支持固化远程版本号' };
    }
    return scanHostScriptEntry({
      getScriptTrees: helper?.('getScriptTrees'),
      ownScriptId: getOwnScriptId(),
      ownIframeName: getOwnIframeName(),
    });
  };

  const persistHostScript = async (nextRef) => {
    const meta = getScriptMeta();
    if (meta.isOfflineBundle) {
      return { ok: false, message: '当前为本地离线版，无法固定远端版本' };
    }
    const res = await persistHostScriptRef({
      getScriptTrees: helper?.('getScriptTrees'),
      updateScriptTreesWith: helper?.('updateScriptTreesWith'),
      ownScriptId: getOwnScriptId(),
      ownIframeName: getOwnIframeName(),
      nextRef,
      onBeforeCommit: ({ ref, scriptName }) => {
        // 仅在确认定位到目标脚本且即将触发宿主写库重建 iframe 前再预写回执
        savePersistNotice(writeStorage, {
          tone: 'ok',
          text: `已将 ${ref} 固定到酒馆脚本「${scriptName}」，下次启动将默认加载 ${ref}`,
        });
      },
    });
    if (res.ok) {
      const refKey = resolveRefStorageKey(getRemoteLoader());
      if (refKey && readStorage?.(refKey)) {
        writeStorage?.(refKey, '');
      }
      savePersistNotice(writeStorage, {
        tone: 'ok',
        text: `${res.message}，下次启动将默认加载 ${res.ref}`,
      });
    } else {
      savePersistNotice(writeStorage, {
        tone: 'err',
        text: res.message || '固定到酒馆脚本失败',
      });
    }
    return res;
  };

  const applyPendingBoot = () => {
    if (destroyed || switchingPromise || !pendingBoot) return false;
    if (isHostGenerating?.() || isDrawerOpened?.()) return false;
    const job = pendingBoot;
    pendingBoot = null;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = 0;
    }
    const prevBootRef = globalThis[BOOTSTRAPPED_REF_KEY];
    try {
      globalThis[SELF_BOOT_KEY] = true;
      globalThis[BOOTSTRAPPED_REF_KEY] = job.ref;
      stopCurrentApp?.({ preserveOfflineFlag: isOfflineBundle });
      evalCode(job.code);
      return true;
    } catch (err) {
      if (prevBootRef !== undefined) globalThis[BOOTSTRAPPED_REF_KEY] = prevBootRef;
      else {
        try { delete globalThis[BOOTSTRAPPED_REF_KEY]; } catch { /* 忽略 */ }
      }
      stopLingeringGlobalApp();
      toast?.(`群像助手热更新执行失败：${err?.message || err}`, 'err');
      try {
        restartCurrentApp?.();
      } catch {
        /* 忽略 */
      }
      return false;
    } finally {
      try {
        delete globalThis[SELF_BOOT_KEY];
      } catch {
        /* 忽略 */
      }
    }
  };

  const schedulePendingBoot = () => {
    if (destroyed || !pendingBoot) return;
    if (applyPendingBoot()) return;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = 0;
      schedulePendingBoot();
    }, 1500);
  };

  const switchSelfRef = async (nextRef, { handoffNotice = '' } = {}) => {
    const cleanRef = normalizeScriptRef(nextRef, '');
    if (!cleanRef) return { ok: false, message: '版本号或分支格式无效' };

    const savedOrigin = isOfflineBundle ? '' : String(readStorage?.(CDN_ORIGIN_KEY) || '');
    const minVersion = resolveSwitchMinVersion({ currentVersion, targetRef: cleanRef });
    const fetched = await fetchScriptByRef(cleanRef, { savedOrigin, minVersion });
    if (destroyed) return { ok: false, message: '脚本实例已卸载，切换取消' };
    if (!fetched.ok) {
      return { ok: false, message: fetched.error || `拉取 ${cleanRef} 失败` };
    }

    const prevRef = !isOfflineBundle ? String(readStorage?.(SCRIPT_REF_KEY) || '') : '';
    const prevBootRef = globalThis[BOOTSTRAPPED_REF_KEY];
    if (!isOfflineBundle) {
      writeStorage?.(SCRIPT_REF_KEY, cleanRef === DEFAULT_SCRIPT_REF ? '' : cleanRef);
      if (fetched.origin) writeStorage?.(CDN_ORIGIN_KEY, fetched.origin);
    }

    saveUiHandoff(win, {
      tab: 'settings',
      notice: {
        tone: 'ok',
        text: handoffNotice || `已切换至 ${fetched.version || cleanRef}（来源：${cleanRef}${isOfflineBundle ? '，仅本会话生效' : ''}）`,
      },
    });

    try {
      globalThis[SELF_BOOT_KEY] = true;
      globalThis[BOOTSTRAPPED_REF_KEY] = cleanRef;
      stopCurrentApp?.({ preserveOfflineFlag: isOfflineBundle });
      evalCode(fetched.code);
      return { ok: true, ref: cleanRef, version: fetched.version || cleanRef };
    } catch (err) {
      if (!isOfflineBundle) writeStorage?.(SCRIPT_REF_KEY, prevRef);
      if (prevBootRef !== undefined) globalThis[BOOTSTRAPPED_REF_KEY] = prevBootRef;
      else {
        try { delete globalThis[BOOTSTRAPPED_REF_KEY]; } catch { /* 忽略 */ }
      }
      stopLingeringGlobalApp();
      saveUiHandoff(win, {
        tab: 'settings',
        notice: { tone: 'err', text: `切换后启动失败，已回退原版本：${err?.message || err}` },
      });
      try {
        restartCurrentApp?.();
      } catch {
        clearUiHandoff(win);
      }
      return { ok: false, message: `切换后启动失败：${err?.message || err}` };
    } finally {
      try {
        delete globalThis[SELF_BOOT_KEY];
      } catch {
        /* 忽略 */
      }
    }
  };

  const autoPersistAfterSwitch = async (cleanRef, versionLabel) => {
    if (isOfflineBundle) return false;
    const scan = scanHostScript();
    if (!scan?.found || !scan.writable || scan.currentRef === cleanRef) return false;
    const res = await persistHostScriptRef({
      getScriptTrees: helper?.('getScriptTrees'),
      updateScriptTreesWith: helper?.('updateScriptTreesWith'),
      ownScriptId: getOwnScriptId(),
      ownIframeName: getOwnIframeName(),
      nextRef: cleanRef,
      onBeforeCommit: ({ ref, scriptName }) => {
        savePersistNotice(writeStorage, {
          tone: 'ok',
          text: `已更新至 ${versionLabel || ref} 并固定到酒馆脚本「${scriptName}」（刷新不回退）`,
        });
      },
    });
    if (res.ok) {
      const loader = getRemoteLoader();
      const refKey = resolveRefStorageKey(loader);
      if (refKey && readStorage?.(refKey)) {
        writeStorage?.(refKey, '');
      }
      if (loader && typeof loader === 'object') {
        try { loader.defaultRef = cleanRef; } catch { /* 忽略 */ }
      }
      savePersistNotice(writeStorage, {
        tone: 'ok',
        text: `已更新至 ${versionLabel || cleanRef} 并固定到酒馆脚本「${res.scriptName}」（刷新不回退）`,
      });
      return true;
    }
    return false;
  };

  const switchRef = async (nextRef, opts = {}) => {
    if (switchingPromise) {
      return { ok: false, message: '正在切换脚本版本，请稍等片刻' };
    }
    const cleanRef = normalizeScriptRef(nextRef, '');
    if (!cleanRef) return { ok: false, message: '请输入有效的版本号（如 v0.3.0）或分支（main / dev）' };

    const run = (async () => {
      const loader = getRemoteLoader();
      if (loader && typeof loader.switchRef === 'function') {
        saveUiHandoff(win, {
          tab: 'settings',
          notice: {
            tone: 'ok',
            text: opts.handoffNotice || `已切换至 ${cleanRef}`,
          },
        });
        try {
          const res = await loader.switchRef(cleanRef);
          if (res && res.ok === false) {
            clearUiHandoff(win);
            return { ok: false, message: res.error || `切换至 ${cleanRef} 失败` };
          }
          const verLabel = res?.version || cleanRef;
          const persisted = opts.autoPersist !== false
            ? await autoPersistAfterSwitch(cleanRef, verLabel)
            : false;
          if (persisted) {
            saveUiHandoff(win, {
              tab: 'settings',
              notice: {
                tone: 'ok',
                text: `已更新至 ${verLabel} 并固定到酒馆脚本（刷新不回退）`,
              },
            });
          }
          return { ok: true, ref: cleanRef, version: verLabel, persisted };
        } catch (err) {
          clearUiHandoff(win);
          return { ok: false, message: `切换失败：${err?.message || err}` };
        }
      }
      const res = await switchSelfRef(cleanRef, opts);
      if (res?.ok && opts.autoPersist !== false) {
        const persisted = await autoPersistAfterSwitch(cleanRef, res.version || cleanRef);
        return { ...res, persisted };
      }
      return res;
    })();

    switchingPromise = run.finally(() => {
      switchingPromise = null;
    });
    return switchingPromise;
  };

  // 启动期异步检查 localStorage 覆盖 ref（仅对非离线、非远程加载器托管、非自举回环场景生效）
  const bootstrapOverride = async () => {
    if (destroyed || switchingPromise || isOfflineBundle) return false;
    if (globalThis[SELF_BOOT_KEY]) return false;
    if (getRemoteLoader()) return false;

    const savedRef = normalizeScriptRef(readStorage?.(SCRIPT_REF_KEY) || '', '');
    if (!savedRef || savedRef === DEFAULT_SCRIPT_REF) return false;
    if (globalThis[BOOTSTRAPPED_REF_KEY] === savedRef) return false;

    const savedOrigin = String(readStorage?.(CDN_ORIGIN_KEY) || '');
    const minVersion = resolveSwitchMinVersion({ currentVersion, targetRef: savedRef });
    const fetched = await fetchScriptByRef(savedRef, { savedOrigin, minVersion });
    if (destroyed || switchingPromise) return false;
    if (!fetched.ok) {
      if (fetched.allNotFound) {
        writeStorage?.(SCRIPT_REF_KEY, '');
      }
      return false;
    }
    if (fetched.origin) writeStorage?.(CDN_ORIGIN_KEY, fetched.origin);
    pendingBoot = { ref: savedRef, code: fetched.code };
    schedulePendingBoot();
    return true;
  };

  const destroy = () => {
    destroyed = true;
    pendingBoot = null;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = 0;
    }
  };

  return {
    getScriptMeta,
    scanHostScript,
    persistHostScript,
    switchRef,
    bootstrapOverride,
    schedulePendingBoot,
    destroy,
  };
}
