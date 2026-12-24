// 群像助手「旅团名簿」iframe 面板渲染与交互控制器。
// 严格只读（所有写操作走 bridge.actions 契约），零彩色 Emoji，全部使用纤细单色内联 SVG。

import { STORAGE_KEYS, UI_LIMITS, WB_CFG, createReadOnlyActions } from './config.js';
import { buildInitialBadge } from './avatar.js';
import { buildSafeDiagnosticSnapshot } from './reader.js';
import {
  buildImportSnippet,
  evaluateSettingsUpdateNotice,
  queryRemoteTags,
  worldbookCompatibilityBadge,
} from './scriptRef.js';

const SVG_ICONS = Object.freeze({
  book: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  plus: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  fog: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9c2.5-1.5 5.5-1.5 8 0s5.5 1.5 8 0"/><path d="M3 15c2.5-1.5 5.5-1.5 8 0s5.5 1.5 8 0"/></svg>',
  eye: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  sun: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
  moon: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  close: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  star: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  starFill: '<svg class="ea-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  fastForward: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
  more: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>',
  compass: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  leave: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  trash: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  copy: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  back: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg>',
  reunion: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h6m0 0-3-3m3 3-3 3"/><path d="M20 12h-6m0 0 3-3m-3 3 3 3"/></svg>',
  gear: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  refresh: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
});

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normName(raw) {
  return String(raw ?? '').replace(/\r\n?/g, '\n');
}

export function mountPanel(win, doc, bridge = {}) {
  const state = {
    opened: false,
    theme: 'light',
    themePref: 'auto', // 'light' | 'dark' | 'auto'
    activeTab: 'activity', // 'activity' | 'journal'
    inRoster: false,
    inSettings: false,
    spoilerAll: false,
    revealedSet: new Set(),
    openMenuName: '',
    highlightedNames: new Set(),
    highlightTimer: 0,
    capsuleTimer: 0,
    imprintExpanded: false,
    rosterQuery: '',
    rosterFilter: 'all', // 'all' | 'present' | 'available' | 'cooldown' | 'story' | 'blocked'
    rosterLimit: UI_LIMITS.ROSTER_PAGE_SIZE,
    rosterExpandedName: '',
    searchTimer: 0,
    pendingSince: 0,
    lastChatId: '',
    vm: null,
    worldbookInfo: null,
    worldbookState: 'idle', // 'idle' | 'loading' | 'done' | 'error'
    remoteTags: [],
    remoteTagState: 'idle', // 'idle' | 'loading' | 'done' | 'error'
    remoteCheckedAt: 0,
    noSupportedReleaseYet: false,
    remoteError: '',
    hostScriptScan: null,
    switchingRef: false,
    persistingHost: false,
    verAdvancedOpen: false,
    verDraftText: '',
    verNotice: null, // { tone: 'ok' | 'warn' | 'err', text: string }
  };

  const root = doc.createElement('div');
  root.className = 'ea-shell';
  root.innerHTML = `
    <div class="ea-backdrop" data-action="close"></div>
    <section class="ea-drawer" role="dialog" aria-label="旅团名簿">
      <header class="ea-header">
        <div class="ea-brand">
          <span class="ea-title ea-serif">旅团名簿</span>
          <button type="button" class="ea-status-chip" data-tab="journal" data-role="status-chip" title="查看当前旅途状态">
            <span class="ea-status-dot is-live" data-role="status-dot"></span>
            <span data-role="status-label">旅途中</span>
          </button>
        </div>
        <div class="ea-header-actions">
          <button type="button" class="ea-hbtn ea-hbtn-roster" data-action="toggle-roster">${SVG_ICONS.plus}<span>邀约名册</span></button>
          <button type="button" class="ea-hbtn ea-hbtn-icon ea-hbtn-settings" data-action="toggle-settings" data-role="settings-btn" title="设置与版本更新" aria-label="设置与版本更新">${SVG_ICONS.gear}<span class="ea-settings-dot" data-role="settings-dot"></span></button>
          <button type="button" class="ea-hbtn ea-hbtn-icon" data-action="close" title="收起名簿" aria-label="收起名簿">${SVG_ICONS.close}</button>
        </div>
      </header>
      <nav class="ea-tabs" role="tablist">
        <button type="button" class="ea-tab is-active" data-tab="activity">旅伴动向</button>
        <button type="button" class="ea-tab" data-tab="journal">旅途见闻</button>
      </nav>
      <div class="ea-god-banner" data-role="god-banner">
        <span>✦ 全览视角开启中（所有远方消息已展开，切聊或刷新恢复迷雾）</span>
        <button type="button" data-action="toggle-spoiler">恢复迷雾</button>
      </div>
      <div class="ea-capsule-wrap"><div class="ea-capsule" data-role="capsule" aria-live="polite"></div></div>
      <main class="ea-body" data-role="body"></main>
    </section>
  `;
  doc.body.appendChild(root);

  const bodyEl = root.querySelector('[data-role="body"]');
  const capsuleEl = root.querySelector('[data-role="capsule"]');
  const settingsBtn = root.querySelector('[data-role="settings-btn"]');
  const settingsDotEl = root.querySelector('[data-role="settings-dot"]');
  const rosterBtn = root.querySelector('[data-action="toggle-roster"]');
  const godBannerEl = root.querySelector('[data-role="god-banner"]');
  const statusDotEl = root.querySelector('[data-role="status-dot"]');
  const statusLabelEl = root.querySelector('[data-role="status-label"]');

  const TAG_CHECK_TTL_MS = 5 * 60 * 1000;
  let pendingUndoFn = null;
  let pendingToken = 0;
  let isComposing = false;
  let isVerComposing = false;
  let pendingSettingsRender = false;
  let wbFetchSeq = 0;
  let tagFetchInFlight = null;
  let destroyed = false;
  const isActionBusy = () => Boolean(state.pendingSince && Date.now() - state.pendingSince < 8000);

  const hideCapsule = () => {
    if (!capsuleEl) return;
    capsuleEl.classList.remove('is-visible', 'has-undo');
    pendingUndoFn = null;
    if (state.capsuleTimer) {
      win.clearTimeout(state.capsuleTimer);
      state.capsuleTimer = 0;
    }
  };

  const showCapsule = (text, opts = {}) => {
    if (!capsuleEl) return;
    const durationMs = Number(opts.durationMs) > 0 ? Number(opts.durationMs) : 2000;
    const onUndo = typeof opts.onUndo === 'function' ? opts.onUndo : null;
    pendingUndoFn = onUndo;
    capsuleEl.innerHTML = '';
    const msgSpan = doc.createElement('span');
    msgSpan.textContent = String(text || '');
    capsuleEl.appendChild(msgSpan);
    if (onUndo) {
      const undoBtn = doc.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'ea-capsule-undo';
      undoBtn.setAttribute('data-action', 'capsule-undo');
      undoBtn.textContent = String(opts.undoLabel || '撤回');
      capsuleEl.appendChild(undoBtn);
      capsuleEl.classList.add('has-undo');
    } else {
      capsuleEl.classList.remove('has-undo');
    }
    capsuleEl.classList.add('is-visible');
    if (state.capsuleTimer) win.clearTimeout(state.capsuleTimer);
    state.capsuleTimer = win.setTimeout(() => {
      hideCapsule();
    }, durationMs);
  };

  const runAction = async (fnOrPromise, sourceEl = null) => {
    if (isActionBusy()) return null;
    const myToken = ++pendingToken;
    state.pendingSince = Date.now();
    root.classList.add('is-busy');
    sourceEl?.classList?.add?.('is-pending');
    try {
      const target = typeof fnOrPromise === 'function' ? fnOrPromise() : fnOrPromise;
      const res = await Promise.resolve(target);
      if (res && typeof res.undoFn === 'function') {
        showCapsule(res.message || '操作已生效', {
          durationMs: 5000,
          undoLabel: res.undoLabel || '撤回',
          onUndo: res.undoFn,
        });
      } else if (res?.message && !res.readonly) {
        showCapsule(res.message);
      }
      return res;
    } catch (err) {
      showCapsule(err?.message ? `操作失败：${err.message}` : '操作未能完成');
      return { ok: false, error: err };
    } finally {
      sourceEl?.classList?.remove?.('is-pending');
      if (pendingToken === myToken) {
        state.pendingSince = 0;
        root.classList.remove('is-busy');
      }
    }
  };

  const getActions = () => (typeof bridge.getActions === 'function' ? bridge.getActions(showCapsule) : createReadOnlyActions(showCapsule));

  const getScriptMetaSafe = () => {
    const fallback = {
      version: state.vm?.meta?.frontendVersion || '',
      activeRef: 'main',
      savedRef: '',
      defaultRef: 'main',
      origin: '',
      hasRemoteLoader: false,
      isOfflineBundle: false,
      selfBooted: false,
      duplicateDetected: false,
      versionConflict: false,
      prevVersion: '',
    };
    if (typeof bridge.getScriptMeta !== 'function') return fallback;
    try {
      const meta = bridge.getScriptMeta();
      return meta && typeof meta === 'object' ? { ...fallback, ...meta } : fallback;
    } catch {
      return fallback;
    }
  };

  const applyThemePref = (nextPref) => {
    const norm = nextPref === 'light' || nextPref === 'dark' ? nextPref : 'auto';
    state.themePref = norm;
    const resolved = norm === 'auto'
      ? (win.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light')
      : norm;
    state.theme = resolved;
    doc.documentElement.setAttribute('data-theme', resolved);
  };

  const syncHeaderUi = () => {
    if (godBannerEl) {
      godBannerEl.classList.toggle('is-visible', state.spoilerAll);
    }
    if (rosterBtn) {
      rosterBtn.classList.toggle('is-active', state.inRoster);
    }
    const meta = getScriptMetaSafe();
    const noticeEval = evaluateSettingsUpdateNotice({
      scriptVersion: meta.version,
      scriptRef: meta.activeRef,
      wbInfo: state.worldbookInfo,
      remoteTags: state.remoteTags,
      duplicateMeta: meta,
    });
    if (settingsBtn) {
      settingsBtn.classList.toggle('is-active', state.inSettings);
      settingsBtn.setAttribute(
        'title',
        noticeEval.showDot ? '设置与版本更新（有状态提醒）' : '设置与版本更新',
      );
    }
    if (settingsDotEl) {
      settingsDotEl.classList.toggle('is-visible', Boolean(noticeEval.showDot));
    }
    const d = state.vm?.diagnostics;
    if (d && statusDotEl && statusLabelEl) {
      const isYield = d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield;
      statusDotEl.classList.remove('is-live', 'is-combat', 'is-yield', 'is-gap');
      if (d.inCombat) {
        statusDotEl.classList.add('is-combat');
        statusLabelEl.textContent = '激战中';
      } else if (isYield) {
        statusDotEl.classList.add('is-yield');
        statusLabelEl.textContent = '主线聚焦';
      } else if (d.inPresentTeamGap) {
        statusDotEl.classList.add('is-gap');
        statusLabelEl.textContent = '稍作喘息';
      } else {
        statusDotEl.classList.add('is-live');
        statusLabelEl.textContent = '旅途中';
      }
    }
    root.querySelectorAll('.ea-tab').forEach((btn) => {
      const tab = btn.getAttribute('data-tab');
      btn.classList.toggle('is-active', !state.inRoster && !state.inSettings && tab === state.activeTab);
    });
  };

  const refreshSettingsRuntime = async ({ forceRemote = false, notifyResult = false } = {}) => {
    if (destroyed) return;
    if (typeof bridge.scanHostScript === 'function') {
      try {
        state.hostScriptScan = bridge.scanHostScript();
      } catch {
        state.hostScriptScan = null;
      }
    }
    if (typeof bridge.readActiveWorldbookInfo === 'function') {
      const seq = ++wbFetchSeq;
      state.worldbookState = 'loading';
      if (state.opened && state.inSettings) render();
      try {
        const info = await bridge.readActiveWorldbookInfo();
        if (!destroyed && seq === wbFetchSeq) {
          state.worldbookInfo = info;
          state.worldbookState = 'done';
        }
      } catch {
        if (!destroyed && seq === wbFetchSeq) {
          state.worldbookState = 'error';
        }
      }
    }

    const ttl = state.remoteTagState === 'error' ? 15000 : TAG_CHECK_TTL_MS;
    const needRemote = forceRemote || !state.remoteCheckedAt || (Date.now() - state.remoteCheckedAt >= ttl);
    if (needRemote) {
      if (!tagFetchInFlight) {
        state.remoteTagState = 'loading';
        state.remoteError = '';
        if (state.opened && state.inSettings) render();
        const fetcher = typeof bridge.queryRemoteTags === 'function' ? bridge.queryRemoteTags : queryRemoteTags;
        tagFetchInFlight = Promise.resolve()
          .then(() => fetcher())
          .then((res) => {
            if (destroyed) return res;
            state.remoteCheckedAt = Date.now();
            if (res && res.ok) {
              state.remoteTags = Array.isArray(res.tags) ? res.tags : [];
              state.noSupportedReleaseYet = Boolean(res.noSupportedReleaseYet);
              state.remoteTagState = 'done';
              state.remoteError = '';
            } else {
              state.remoteTagState = 'error';
              state.remoteError = res?.error || '远端版本服务暂不可达';
            }
            return res;
          })
          .catch((err) => {
            if (!destroyed) {
              state.remoteCheckedAt = Date.now();
              state.remoteTagState = 'error';
              state.remoteError = err?.message || '远端版本服务暂不可达';
            }
            return { ok: false, tags: [] };
          })
          .finally(() => {
            tagFetchInFlight = null;
          });
      }
      const res = await tagFetchInFlight;
      if (!destroyed && notifyResult) {
        if (res?.ok) {
          const meta = getScriptMetaSafe();
          const evalRes = evaluateSettingsUpdateNotice({
            scriptVersion: meta.version,
            scriptRef: meta.activeRef,
            wbInfo: state.worldbookInfo,
            remoteTags: state.remoteTags,
            duplicateMeta: meta,
          });
          if (evalRes.hasPatchUpdate) {
            showCapsule(`发现兼容新补丁 ${evalRes.latestSameLineTag}`);
          } else if (state.noSupportedReleaseYet) {
            showCapsule('远端尚无 v0.3.0+ 正式版 Tag');
          } else {
            showCapsule('已完成版本检查，当前已是同线最新');
          }
        } else {
          showCapsule('检查更新失败，请稍后重试');
        }
      }
    }
    if (destroyed) return;
    syncHeaderUi();
    if (state.opened && state.inSettings) render();
  };

  const renderAvatarHtml = (name, { small = false, locked = false } = {}) => {
    const badge = buildInitialBadge(name);
    const cached = bridge.avatarResolver?.getCached?.(name);
    const imgHtml = cached
      ? `<img src="${esc(cached)}" alt="" loading="lazy" data-avatar-img="1">`
      : `<span class="ea-serif">${esc(badge.initial)}</span>`;
    const starBadge = locked
      ? '<span class="ea-avatar-star" title="已常驻关注：这段经历结束后会自动开启新篇章">★</span>'
      : '';
    return `<span class="ea-avatar-wrap${small ? ' is-sm' : ''}"><span class="ea-avatar has-tint" style="background:${badge.bg}" data-avatar-name="${esc(name)}" data-avatar-initial="${esc(badge.initial)}">${imgHtml}</span>${starBadge}</span>`;
  };

  const hydrateAvatars = (names) => {
    const resolver = bridge.avatarResolver;
    if (!resolver || !names.length) return;
    const reqEpoch = resolver.getEpoch();
    void resolver.resolveBatch(names).then(({ epoch, stale, urls }) => {
      if (stale || epoch !== resolver.getEpoch() || epoch !== reqEpoch) return;
      const nodes = bodyEl.querySelectorAll('[data-avatar-name]');
      nodes.forEach((el) => {
        if (!el.isConnected) return;
        const name = String(el.getAttribute('data-avatar-name') || '').trim();
        const url = urls.get(name);
        if (!url) return;
        if (el.querySelector('img')?.getAttribute('src') === url) return;
        const img = doc.createElement('img');
        img.src = url;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          if (!el.isConnected) return;
          el.textContent = el.getAttribute('data-avatar-initial') || '?';
        }, { once: true });
        el.innerHTML = '';
        el.appendChild(img);
      });
    });
  };

  const renderActivityCard = (e, groupClass) => {
    const subParts = [];
    if (e.contracted) subParts.push('命定契约');
    subParts.push(`好感 ${Number(e.affection) || 0}`);
    if (e.identity) subParts.push(e.identity);
    const cleanName = normName(e.name);
    const isFogged = !e.known && !state.spoilerAll && !state.revealedSet.has(cleanName);
    const isPeeking = !e.known && !state.spoilerAll && state.revealedSet.has(cleanName);
    const isHighlighted = state.highlightedNames.has(cleanName);
    const isMenuOpen = state.openMenuName === cleanName;
    const isStageEnd = e.stage >= 4;
    const switchLabel = e.type === '远征' ? '改回日常近况' : '改派独自远行';
    const peerBadge = e.sameLocPeers.length > 0
      ? `<button type="button" class="ea-peer-badge" data-action="highlight-peers" data-peers="${esc(JSON.stringify(e.sameLocPeers))}">同在${esc(e.mainLoc)}·${Number(e.sameLocPeers.length) + 1}人</button>`
      : '';
    const advanceBtn = !e.present
      ? `<button type="button" class="ea-ibtn${e.manualAdvance ? ' is-advancing' : ''}" data-action="toggle-advance" data-name="${esc(cleanName)}" data-adv="${e.manualAdvance ? '1' : '0'}"${isStageEnd ? ' disabled aria-disabled="true"' : ''} title="${isStageEnd ? '这段经历已近尾声，静候来信或重逢' : (e.manualAdvance ? '已排入下回推进（点击取消）' : '下回推进一步（推完自动失效）')}">${SVG_ICONS.fastForward}</button>`
      : '';

    const locTitle = e.lastDay ? `${e.loc}（记录于 ${e.lastDay}）` : e.loc;
    const fogTitle = e.lastDay ? `最近更新：${e.lastDay}` : '';
    const stampSuffix = e.recordStamp ? ` · ${esc(e.recordStamp)}` : '';
    const peerSubtagHtml = !isFogged && Array.isArray(e.peers) && e.peers.length > 0
      ? `<div class="ea-peer-subtag">同行：${e.peers.map((p) => {
        const peerName = String(p || '').trim();
        return `<button type="button" class="ea-peer-link" data-action="jump-roster" data-filter="all" data-query="${esc(peerName)}" data-expand="${esc(peerName)}" title="在邀约名册中查看「${esc(peerName)}」">${esc(peerName)}</button>`;
      }).join('、')}</div>`
      : '';
    const fogStripClass = e.manualAdvance
      ? ' is-advancing'
      : (e.reunionActive ? ' is-reunion' : '');
    const fogLeftHtml = (e.manualAdvance && e.reunionActive)
      ? '✦ 推进 · 待汇合'
      : (e.manualAdvance
        ? '✦ 已排入下回推进'
        : (e.reunionActive
          ? '✦ 已标记期待汇合'
          : (isStageEnd ? '这段经历已近尾声' : `${SVG_ICONS.fog}<span>远方的消息尚未传来</span>`)));
    const bodyHtml = isFogged
      ? `
        <div class="ea-fog-strip${fogStripClass}" data-action="reveal-fog" data-name="${esc(cleanName)}" title="${esc(fogTitle)}">
          <span class="ea-fog-left">${fogLeftHtml}${stampSuffix}</span>
          <span class="ea-fog-action">偷看一眼</span>
        </div>
      `
      : `
        <div class="ea-card-body">
          <div class="ea-goal-row">
            <span class="ea-goal">${esc(e.goal || '正在整理近况')}</span>
            ${(state.spoilerAll || isPeeking) ? `<span class="ea-stage-tag">第 ${Number(e.stage) || 1} 幕</span>` : ''}
          </div>
          ${e.status ? `<div class="ea-status-text">${esc(e.status)}</div>` : ''}
          <div class="ea-foot-line">
            <span class="ea-foot-meta" title="${esc(locTitle)}">${esc(e.compactLoc || e.loc)}${stampSuffix}</span>
            <span style="display:inline-flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:6px 8px;flex-shrink:0;">
              ${e.manualAdvance ? '<span class="ea-advance-inline">✦ 已排入下回推进</span>' : ''}
              ${e.reunionActive ? '<span class="ea-reunion-inline">✦ 期待汇合中</span>' : ''}
              ${isPeeking ? `<button type="button" class="ea-btn-link" data-action="hide-fog" data-name="${esc(cleanName)}">收起</button>` : ''}
            </span>
          </div>
        </div>
      `;

    return `
      <article class="ea-card ${groupClass}${isHighlighted ? ' is-peer-highlight' : ''}" data-char-card="${esc(cleanName)}">
        <div class="ea-card-top">
          <div class="ea-person">
            ${renderAvatarHtml(cleanName, { locked: e.locked })}
            <div class="ea-person-meta">
              <div class="ea-name-row">
                <span class="ea-name">${esc(cleanName)}</span>
                ${peerBadge}
              </div>
              <div class="ea-sub">${esc(subParts.join(' · '))}</div>
              ${peerSubtagHtml}
            </div>
          </div>
          <div class="ea-card-ops">
            <button type="button" class="ea-ibtn${e.locked ? ' is-locked' : ''}" data-action="toggle-lock" data-name="${esc(cleanName)}" data-locked="${e.locked ? '1' : '0'}" title="${e.locked ? '取消常驻关注' : '常驻关注（最多 2 人，完结后自动开启新篇章）'}">${e.locked ? SVG_ICONS.starFill : SVG_ICONS.star}</button>
            ${advanceBtn}
            <button type="button" class="ea-ibtn" data-action="toggle-more" data-name="${esc(cleanName)}" title="更多行程操作">${SVG_ICONS.more}</button>
          </div>
          ${isMenuOpen ? `
            <div class="ea-more-menu" role="menu">
              ${!e.present ? `<button type="button" class="ea-more-item${e.reunionActive ? ' is-active' : ''}" data-action="toggle-reunion" data-name="${esc(cleanName)}" data-reunion="${e.reunionActive ? '1' : '0'}">${SVG_ICONS.reunion}<span>${e.reunionActive ? '取消期待汇合' : '期待汇合'}</span></button>` : ''}
              ${!e.present ? `<button type="button" class="ea-more-item" data-action="switch-track" data-name="${esc(cleanName)}" data-target="${e.type === '远征' ? '常规' : '远征'}">${SVG_ICONS.compass}<span>${switchLabel}</span></button>` : ''}
              <button type="button" class="ea-more-item is-danger" data-action="retire-active" data-name="${esc(cleanName)}">${SVG_ICONS.leave}<span>暂别当前日程</span></button>
            </div>
          ` : ''}
        </div>
        ${bodyHtml}
      </article>
    `;
  };

  const renderActivityTab = (vm, avatarNames) => {
    const c = vm.counts;
    const resNormal = vm.waiting.reserves.filter((r) => r.track !== '远征');
    const resExp = vm.waiting.reserves.filter((r) => r.track === '远征');
    const renderWaitReserve = (r) => {
      avatarNames.push(r.name);
      return `
        <div class="ea-wait-card">
          <div class="ea-person">
            ${renderAvatarHtml(r.name, { small: true })}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(r.name)} · ${r.track === '远征' ? '即将远行' : '下回登场'}</div>
              <div class="ea-wait-text">${esc(r.hint)}</div>
            </div>
          </div>
          <button type="button" class="ea-btn" data-action="clear-reserve" data-name="${esc(r.name)}">取消</button>
        </div>
      `;
    };
    const renderLockedWait = (l) => {
      avatarNames.push(l.name);
      return `
        <div class="ea-wait-card is-locked-wait">
          <div class="ea-person">
            ${renderAvatarHtml(l.name, { small: true, locked: true })}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(l.name)} · 常驻关注中</div>
              <div class="ea-wait-text">${esc(l.hint)}</div>
            </div>
          </div>
          <button type="button" class="ea-btn" data-action="toggle-lock" data-name="${esc(l.name)}" data-locked="1">取消关注</button>
        </div>
      `;
    };

    vm.groups.present.forEach((e) => avatarNames.push(e.name));
    vm.groups.absent.forEach((e) => avatarNames.push(e.name));
    vm.groups.expedition.forEach((e) => avatarNames.push(e.name));

    return `
      <div class="ea-summary-bar">
        <div class="ea-summary-stats">
          <span>在场 <b>${Number(c.present) || 0}/${Number(c.presentMax) || 0}</b></span>
          <span class="ea-summary-sep">·</span>
          <span>离场 <b>${Number(c.absent) || 0}/${Number(c.absentMax) || 0}</b></span>
          <span class="ea-summary-sep">·</span>
          <span>关注 <b class="is-brass">${Number(c.locked) || 0}/${Number(c.lockedMax) || 0}</b></span>
        </div>
        <div class="ea-quota-ctrl">
          <span class="ea-quota-label">远行 ${Number(c.expedition) || 0}/${Number(c.expeditionMax) || 0}</span>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="-1" aria-label="减少远行席位">−</button>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="1" aria-label="增加远行席位">+</button>
        </div>
      </div>

      <section class="ea-section">
        <div class="ea-sec-head">
          <span class="ea-sec-title"><span class="ea-sec-dot is-present"></span>在场</span>
          <span class="ea-sec-count">随在场状态自动更新</span>
        </div>
        <div class="ea-card-list">
          ${vm.groups.present.map((e) => renderActivityCard(e, 'is-present')).join('')}
          ${vm.waiting.locked.map((l) => renderLockedWait(l)).join('')}
          ${vm.groups.present.length === 0 && vm.waiting.locked.length === 0 ? '<div class="ea-empty">眼下没有正在进行的在场动向</div>' : ''}
        </div>
      </section>

      <section class="ea-section">
        <div class="ea-sec-head">
          <span class="ea-sec-title"><span class="ea-sec-dot is-absent"></span>离场</span>
          <span class="ea-sec-count">消息传来前藏于迷雾</span>
        </div>
        <div class="ea-card-list">
          ${vm.groups.absent.map((e) => renderActivityCard(e, 'is-absent')).join('')}
          ${resNormal.map((r) => renderWaitReserve(r)).join('')}
          ${(vm.groups.absent.length + resNormal.length) < c.absentMax ? '<button type="button" class="ea-dashed-cta" data-action="jump-roster" data-filter="available">+ 从旅伴名册邀约日常近况</button>' : ''}
        </div>
      </section>

      <section class="ea-section">
        <div class="ea-sec-head">
          <span class="ea-sec-title"><span class="ea-sec-dot is-expedition"></span>远行</span>
          <span class="ea-sec-count">${(Number(c.expedition) || 0) > (Number(c.expeditionMax) || 0) ? '名额可调 1~3 人 · 含保留席' : '名额可调 1~3 人'}</span>
        </div>
        <div class="ea-card-list">
          ${vm.groups.expedition.map((e) => renderActivityCard(e, 'is-expedition')).join('')}
          ${resExp.map((r) => renderWaitReserve(r)).join('')}
          ${(vm.groups.expedition.length + resExp.length) < c.expeditionMax ? '<button type="button" class="ea-dashed-cta is-expedition" data-action="jump-roster" data-filter="available">+ 安排一位伙伴启程远行</button>' : ''}
        </div>
      </section>
    `;
  };

  const renderJournalTab = (vm, avatarNames) => {
    const d = vm.diagnostics;
    const c = vm.counts;
    const isYield = d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield;
    const locLabel = d.compactWorldLoc || d.worldLoc;
    const rumorGapText = d.rumorDaysElapsed !== null
      ? `距离上一封消息已过 ${d.rumorDaysElapsed} 天`
      : (d.rumorTurnsElapsed !== null ? `距离上一封消息已过 ${d.rumorTurnsElapsed} 轮` : '目前尚未收到远方来信');
    let pulseTitle = '各地消息正常流转中';
    let pulseDesc = d.rumorIsolatedLoc
      ? `当前身处「${locLabel}」（信息隔绝，暂不收远方来信与街头风声）；散落各地的熟人仍照常生活。`
      : `当前身处安全据点（${locLabel}），随时可能收到远方来信或街头风声；${rumorGapText}。`;
    if (d.inCombat) {
      pulseTitle = '激战中 · 暂不打扰';
      pulseDesc = '眼下正在战斗中，旅团日常已自动安静退后；待战局平息后再恢复流转。';
    } else if (isYield) {
      pulseTitle = '正值重要篇章 · 退居幕后';
      pulseDesc = '当前处于关键剧情或重要羁绊阶段，旅团日常暂缓新同伴登场，为眼前的故事让出舞台。';
    } else if (d.inPresentTeamGap) {
      pulseTitle = '同行伙伴刚忙完心事 · 稍作喘息';
      pulseDesc = '身边刚有一段同行日程告一段落，先安静走上几步再开启新话题（远方熟人照常生活）。';
    }

    const visibleImprints = state.imprintExpanded
      ? vm.imprints
      : vm.imprints.slice(0, UI_LIMITS.IMPRINT_INITIAL_SHOW);
    visibleImprints.forEach((imp) => avatarNames.push(imp.name));

    const visibleCooldowns = vm.cooldowns.slice(0, UI_LIMITS.COOLDOWN_SUMMARY_SHOW);
    const blockedPreview = vm.blockedNames.slice(0, UI_LIMITS.BLOCKED_SUMMARY_NAMES);

    return `
      <section class="ea-panel-box">
        <div class="ea-sec-head">
          <span class="ea-sec-title">当前旅途状态</span>
          <span class="ea-sec-count">${esc(d.currentDay)} · 第 ${Number(d.turnIndex) || 0} 回合</span>
        </div>
        <div class="ea-pulse-narrative" title="${esc(d.worldLoc)}">
          <div class="ea-pulse-title">${esc(pulseTitle)}</div>
          <div class="ea-pulse-desc">${esc(pulseDesc)}</div>
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-imprint-head">
          <span class="ea-sec-title">往日足迹（${Number(c.imprintCount) || 0}/${Number(c.imprintMax) || WB_CFG.maxImprints}）</span>
          <div class="ea-limit-ctrl">
            <label for="ea-imprint-cap">上限</label>
            <input id="ea-imprint-cap" class="ea-limit-input" type="number" min="${WB_CFG.minImprintsCap}" max="${WB_CFG.maxImprintsCap}" value="${Number(c.imprintMax) || WB_CFG.maxImprints}" data-role="imprint-limit-input">
            <button type="button" class="ea-btn-link" data-action="save-imprint-limit">保存</button>
          </div>
        </div>
        ${visibleImprints.length ? visibleImprints.map((imp) => `
          <div class="ea-imprint-item">
            ${renderAvatarHtml(imp.name, { small: true })}
            <div class="ea-imprint-body">
              <div class="ea-name-row">
                <strong class="ea-name">${esc(imp.name)}</strong>
                <span class="ea-sec-count">${esc(imp.day || '往日')}</span>
              </div>
              <div class="ea-status-text" style="margin-top:2px;">曾在记忆里：${esc(imp.fact || '留下了一段旅途余韵')}</div>
              ${imp.direction ? (state.spoilerAll
                ? `<div class="ea-dir-open">后续去向：${esc(imp.direction)}</div>`
                : `<span class="ea-dir-fog">${SVG_ICONS.fog}<span>之后的去向藏在迷雾里，重逢时自会揭晓</span></span>`) : ''}
            </div>
            <button type="button" class="ea-ibtn" data-action="remove-imprint" data-name="${esc(imp.name)}" title="拭去此条足迹">${SVG_ICONS.trash}</button>
          </div>
        `).join('') : '<div class="ea-empty">尚无留存的往日足迹</div>'}
        ${vm.imprints.length > UI_LIMITS.IMPRINT_INITIAL_SHOW ? `
          <div style="text-align:center;margin-top:6px;">
            <button type="button" class="ea-btn-link" data-action="toggle-imprint-expand">${state.imprintExpanded ? '收起多余足迹' : `展开其余 ${vm.imprints.length - UI_LIMITS.IMPRINT_INITIAL_SHOW} 条足迹`}</button>
          </div>
        ` : ''}
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head">
          <span class="ea-sec-title">休整中（${Number(c.cooldownCount) || 0}）</span>
          ${c.cooldownCount > UI_LIMITS.COOLDOWN_SUMMARY_SHOW ? `<button type="button" class="ea-btn-link is-indigo" data-action="jump-roster" data-filter="cooldown">查看全部 ${Number(c.cooldownCount) || 0} 位</button>` : ''}
        </div>
        ${visibleCooldowns.length ? `<div class="ea-cooldown-list">${visibleCooldowns.map((cd) => `
          <div class="ea-diag-row ea-cooldown-row">
            <span>${esc(cd.name)} <span class="ea-sec-count">· ${esc(cd.note)}</span></span>
            <button type="button" class="ea-btn-link is-indigo" data-action="clear-cooldown" data-name="${esc(cd.name)}">结束休整</button>
          </div>
        `).join('')}</div>` : '<div class="ea-subsec-empty">眼下没有正在休整的伙伴</div>'}

        <div class="ea-panel-subsec">
          <div class="ea-sec-head">
            <span class="ea-sec-title">暂不登场（${Number(c.blockedCount) || 0}）</span>
            <button type="button" class="ea-btn-link" data-action="jump-roster" data-filter="blocked">管理名单</button>
          </div>
          ${blockedPreview.length
            ? `<div class="ea-subsec-text">${esc(blockedPreview.join('、'))}${c.blockedCount > blockedPreview.length ? ` 等共 ${Number(c.blockedCount) || 0} 人` : ''}</div>`
            : '<div class="ea-subsec-empty">眼下没有暂不登场的伙伴</div>'}
        </div>
      </section>
    `;
  };

  const renderSettingsView = (vm) => {
    const backLabel = state.activeTab === 'journal' ? '返回旅途见闻' : '返回旅伴动向';
    const c = vm.counts;
    const entryMode = bridge.getEntryMode?.() || (bridge.getBookmarkEnabled?.() === false ? 'wand' : 'bookmark');
    const splitThreshold = Number.isInteger(c.splitThreshold) ? c.splitThreshold : WB_CFG.splitThresholdDefault;
    const splitOptions = [
      [0, '关闭'],
      [3, '3 人'],
      [4, '4 人'],
      [5, '5 人（默认）'],
      [6, '6 人'],
      [7, '7 人'],
      [8, '8 人'],
    ];

    const meta = getScriptMetaSafe();
    const noticeEval = evaluateSettingsUpdateNotice({
      scriptVersion: meta.version,
      scriptRef: meta.activeRef,
      wbInfo: state.worldbookInfo,
      remoteTags: state.remoteTags,
      duplicateMeta: meta,
    });
    const wbBadge = state.worldbookState === 'loading'
      ? { tone: 'muted', text: '扫描中…' }
      : worldbookCompatibilityBadge(noticeEval.compat);

    const channelLabel = meta.isOfflineBundle
      ? (meta.selfBooted ? `本地离线版 · 本次预览 ${meta.activeRef}` : '本地离线版')
      : (noticeEval.isTestChannel ? `手动更新测试版（锁定 ${meta.activeRef}）` : `手动更新版（锁定 ${meta.activeRef}）`);

    const persistTargetRef = state.verDraftText.trim() || meta.activeRef || meta.defaultRef || meta.version || 'main';
    const canPersistHost = Boolean(
      !meta.isOfflineBundle
      && state.hostScriptScan?.found
      && state.hostScriptScan?.writable
      && state.hostScriptScan.currentRef !== persistTargetRef
      && typeof bridge.persistHostScript === 'function',
    );
    const datalistOptions = [...new Set(['main', 'dev', ...state.remoteTags])];

    let remoteSummaryHtml = '';
    if (state.remoteTagState === 'loading') {
      remoteSummaryHtml = '<div class="ea-ver-note">正在查询远端可用版本…</div>';
    } else if (state.remoteTagState === 'error') {
      remoteSummaryHtml = `<div class="ea-ver-note is-warn">${esc(state.remoteError || '远端版本服务暂不可达')}（仍可手动输入 main / dev 切换）</div>`;
    } else if (state.noSupportedReleaseYet) {
      remoteSummaryHtml = '<div class="ea-ver-note">远端尚无 v0.3.0+ 正式版 Tag（历史纯世界书旧 Tag 已自动屏蔽）；可继续使用当前版本或切换至 dev / main 分支。</div>';
    } else if (noticeEval.hasPatchUpdate) {
      remoteSummaryHtml = `
        <div class="ea-ver-alert is-ok">
          <span>发现同线兼容补丁 <b>${esc(noticeEval.latestSameLineTag)}</b>（无需重导世界书）</span>
          <button type="button" class="ea-btn is-primary" data-action="quick-patch-update" data-ref="${esc(noticeEval.latestSameLineTag)}"${state.switchingRef ? ' disabled' : ''}>${state.switchingRef ? '更新中…' : `一键更新至 ${esc(noticeEval.latestSameLineTag)}`}</button>
        </div>
      `;
    } else if (noticeEval.hasNewerMajorMinor) {
      remoteSummaryHtml = `<div class="ea-ver-note">远端已有新版 <b>${esc(noticeEval.latestOverallTag)}</b>（跨次版本，请同步导入对应世界书后再升级前端）。</div>`;
    } else if (state.remoteTagState === 'done') {
      remoteSummaryHtml = `<div class="ea-ver-note">已是当前兼容线最新版本${noticeEval.latestOverallTag ? `（最新正式版 ${esc(noticeEval.latestOverallTag)}）` : ''}。</div>`;
    }

    return `
      <div class="ea-roster-top">
        <button type="button" class="ea-btn" data-action="exit-settings">${SVG_ICONS.back}<span>${backLabel}</span></button>
        <span class="ea-sec-count">设置与版本</span>
      </div>

      ${state.verNotice ? `<div class="ea-ver-alert is-${esc(state.verNotice.tone || 'ok')}"><span>${esc(state.verNotice.text)}</span></div>` : ''}

      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">外观与显示</span></div>
        <div class="ea-setting-row">
          <div class="ea-setting-meta">
            <div class="ea-setting-label">远方信息视角</div>
            <div class="ea-setting-desc">${state.spoilerAll ? '当前全览：已展开全部远方消息（切聊自动恢复迷雾）' : '当前迷雾：远方伙伴消息传来前保持隐藏'}</div>
          </div>
          <button type="button" class="ea-btn${state.spoilerAll ? ' is-active-brass' : ''}" data-action="toggle-spoiler">${state.spoilerAll ? `${SVG_ICONS.eye}<span>全览中</span>` : `${SVG_ICONS.fog}<span>迷雾中</span>`}</button>
        </div>
        <div class="ea-setting-row">
          <div class="ea-setting-meta">
            <div class="ea-setting-label">日夜主题</div>
            <div class="ea-setting-desc">控制名簿面板的纸面亮暗配色</div>
          </div>
          <select class="ea-select" aria-label="日夜主题" data-action="change-theme-pref">
            <option value="light"${state.themePref === 'light' ? ' selected' : ''}>暖羊皮（亮色）</option>
            <option value="dark"${state.themePref === 'dark' ? ' selected' : ''}>夜烛（暗色）</option>
            <option value="auto"${state.themePref === 'auto' ? ' selected' : ''}>跟随系统</option>
          </select>
        </div>
        <div class="ea-setting-row">
          <div class="ea-setting-meta">
            <div class="ea-setting-label">名簿入口方式</div>
            <div class="ea-setting-desc">悬浮书签可按住上下拖动贴边</div>
          </div>
          <select class="ea-select" aria-label="名簿入口方式" data-action="change-entry-mode">
            <option value="bookmark"${entryMode === 'bookmark' ? ' selected' : ''}>悬浮书签（默认）</option>
            <option value="wand"${entryMode === 'wand' ? ' selected' : ''}>魔杖扩展菜单</option>
            <option value="both"${entryMode === 'both' ? ' selected' : ''}>两者皆开</option>
          </select>
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">旅途规则与记录</span></div>
        <div class="ea-setting-row">
          <div class="ea-setting-meta">
            <div class="ea-setting-label">随行人数分流</div>
            <div class="ea-setting-desc">在场达此人数时偶发自然分流</div>
          </div>
          <select class="ea-select" aria-label="随行人数分流" data-action="change-split-threshold">
            ${splitOptions.map(([val, label]) => `<option value="${val}"${splitThreshold === val ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </div>
        <div class="ea-setting-row">
          <div class="ea-setting-meta">
            <div class="ea-setting-label">精简手记摘要</div>
            <div class="ea-setting-desc">不含剧情正文与隐私，可用于反馈排查</div>
          </div>
          <button type="button" class="ea-btn" data-action="copy-diag">${SVG_ICONS.copy}<span>复制摘要</span></button>
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head">
          <span class="ea-sec-title">版本与热更新</span>
          <button type="button" class="ea-btn-link" data-action="check-updates"${state.remoteTagState === 'loading' ? ' disabled' : ''}>${SVG_ICONS.refresh}<span>${state.remoteTagState === 'loading' ? '检查中…' : '检查更新'}</span></button>
        </div>

        <div class="ea-ver-grid">
          <div class="ea-ver-row">
            <span class="ea-ver-k">当前前端</span>
            <span class="ea-ver-v"><b>${esc(meta.version)}</b> · ${esc(channelLabel)}</span>
          </div>
          <div class="ea-ver-row">
            <span class="ea-ver-k">生效世界书</span>
            <span class="ea-ver-v">
              ${state.worldbookInfo?.version ? `<b>${esc(state.worldbookInfo.version)}</b> ` : ''}
              <span class="ea-ver-badge is-${esc(wbBadge.tone)}">${esc(wbBadge.text)}</span>
            </span>
          </div>
        </div>
        ${noticeEval.compat?.detail ? `<div class="ea-ver-note${noticeEval.blockingWb ? ' is-err' : ''}">${esc(noticeEval.compat.detail)}</div>` : ''}
        ${meta.duplicateDetected ? `<div class="ea-ver-alert is-${meta.versionConflict ? 'err' : 'warn'}"><span>${meta.versionConflict ? `检测到同一酒馆存在多个不同版本群像助手脚本（旧实例 ${esc(meta.prevVersion)}），建议在酒馆脚本管理中只保留一份。` : '检测到重复启用的群像助手脚本实例（已自动替换旧实例），建议关闭多余副本。'}</span></div>` : ''}
        ${remoteSummaryHtml}

        <details class="ea-adv-details ea-ver-adv"${state.verAdvancedOpen ? ' open' : ''}>
          <summary data-action="toggle-ver-adv">手动切换指定版本 / 高级工具</summary>
          <div class="ea-ver-adv-body">
            <div class="ea-ver-input-row">
              <input type="text" class="ea-search" style="margin:0;height:30px;" list="ea-ver-datalist" data-role="ver-ref-input" placeholder="输入 v0.3.0 / main / dev" value="${esc(state.verDraftText)}"${state.switchingRef ? ' readonly' : ''}>
              <datalist id="ea-ver-datalist">
                ${datalistOptions.map((opt) => `<option value="${esc(opt)}"></option>`).join('')}
              </datalist>
              <button type="button" class="ea-btn" data-action="switch-script-ref"${state.switchingRef ? ' disabled' : ''}>${state.switchingRef ? '切换中…' : '切换版本'}</button>
            </div>
            <div class="ea-ver-adv-ops">
              ${canPersistHost ? `<button type="button" class="ea-btn" data-action="persist-host-script" data-ref="${esc(persistTargetRef)}"${state.persistingHost || state.switchingRef ? ' disabled' : ''}>${state.persistingHost ? '写入中…' : `将 ${esc(persistTargetRef)} 固定到酒馆脚本`}</button>` : ''}
              <button type="button" class="ea-btn" data-action="copy-import-snippet" data-ref="${esc(persistTargetRef)}">${SVG_ICONS.copy}<span>复制单行 import</span></button>
            </div>
          </div>
        </details>
      </section>
    `;
  };

  const renderRosterListParts = (vm, avatarNames) => {
    const q = state.rosterQuery.trim().toLowerCase();
    const filtered = vm.roster.filter((item) => {
      if (state.rosterFilter !== 'all') {
        if (state.rosterFilter === 'present' && !item.present) return false;
        if (state.rosterFilter === 'available' && item.statusCode !== 'available' && item.statusCode !== 'present') return false;
        if (state.rosterFilter === 'cooldown' && !item.cooling) return false;
        if (state.rosterFilter === 'story' && !item.isStoryBusy) return false;
        if (state.rosterFilter === 'blocked' && !item.blocked) return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.identity.toLowerCase().includes(q);
    });
    const slice = filtered.slice(0, state.rosterLimit);
    slice.forEach((item) => avatarNames.push(item.name));
    const remaining = Math.max(0, filtered.length - slice.length);

    const listHtml = `
      ${slice.length ? slice.map((item) => {
        const expanded = state.rosterExpandedName === item.name;
        const isPeer = Boolean(item.peerOwner);
        const isResRegular = !isPeer && item.reserveTrack === '常规';
        const isResExp = !isPeer && item.reserveTrack === '远征';
        const isActRegular = Boolean(item.activeTrack && item.activeTrack !== '远征');
        const isActExp = item.activeTrack === '远征';
        const showReservePill = Boolean(item.reserveTrack && !item.blocked && !item.isStoryBusy && !item.activeTrack && !isPeer);
        const pillText = showReservePill
          ? (isResExp ? '已排远行' : '已排日常')
          : item.statusLabel;
        const pillClass = showReservePill
          ? (isResExp ? ' is-expedition' : ' is-absent')
          : '';
        const regularBtnClass = isResRegular
          ? ' is-active-absent'
          : (isActRegular ? ' is-current' : '');
        const expBtnClass = isResExp
          ? ' is-active-expedition'
          : (isActExp ? ' is-current-exp' : '');
        const peerDisabledAttr = isPeer ? ' disabled aria-disabled="true"' : '';
        const peerTitle = isPeer ? `正随 ${item.peerOwner} 同行中` : '';
        return `
          <div class="ea-roster-item${item.isStoryBusy || item.blocked ? ' is-muted' : ''}">
            <div class="ea-roster-row" data-action="toggle-roster-item" data-name="${esc(item.name)}">
              <div class="ea-person">
                ${renderAvatarHtml(item.name, { locked: item.locked })}
                <div class="ea-person-meta">
                  <div class="ea-name">${esc(item.name)}</div>
                  <div class="ea-sub">${esc([item.identity, `好感 ${item.affection}`, item.contracted ? '命定契约' : ''].filter(Boolean).join(' · '))}</div>
                </div>
              </div>
              <span class="ea-pill${pillClass}">${esc(pillText)}</span>
            </div>
            ${expanded ? `
              <div class="ea-roster-expand">
                ${item.isStoryBusy ? `<div class="ea-wait-text">当前礼让：${esc(item.upstreamReason || '专属剧情进行中')}</div>` : ''}
                ${isPeer ? `<div class="ea-wait-text">当前正随 ${esc(item.peerOwner)} 同行，行程由领衔伙伴统一推进</div>` : ''}
                <div class="ea-roster-btns">
                  <button type="button" class="ea-btn${regularBtnClass}" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="常规" data-reserved="${isResRegular ? '1' : '0'}" aria-pressed="${isResRegular ? 'true' : 'false'}"${peerDisabledAttr} title="${esc(isPeer ? peerTitle : (isResRegular ? '点击取消日常预约' : (isActRegular ? '当前已在日常日程中' : '预约下回开启日常动向')))}">${isResRegular ? '已排日常' : '排入日常'}</button>
                  <button type="button" class="ea-btn${expBtnClass}" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="远征" data-reserved="${isResExp ? '1' : '0'}" aria-pressed="${isResExp ? 'true' : 'false'}"${peerDisabledAttr} title="${esc(isPeer ? peerTitle : (isResExp ? '点击取消远行预约' : (isActExp ? '当前正在远行中' : '预约下回踏上独自远行')))}">${isResExp ? '已排远行' : '安排远行'}</button>
                  <button type="button" class="ea-btn${item.locked ? ' is-active-brass' : ''}" data-action="toggle-lock" data-name="${esc(item.name)}" data-locked="${item.locked ? '1' : '0'}" aria-pressed="${item.locked ? 'true' : 'false'}">${item.locked ? '取消关注' : '常驻关注'}</button>
                  <button type="button" class="ea-btn${item.blocked ? ' is-active-danger' : ''}" data-action="toggle-block" data-name="${esc(item.name)}" data-blocked="${item.blocked ? '1' : '0'}" aria-pressed="${item.blocked ? 'true' : 'false'}">${item.blocked ? '恢复登场' : '暂不登场'}</button>
                </div>
                ${isPeer ? '' : `
                <details class="ea-adv-details">
                  <summary>自拟近况目标（≤20 字）</summary>
                  <div class="ea-adv-input-row">
                    <select class="ea-select" data-role="custom-goal-track">
                      <option value="常规">日常</option>
                      ${item.present ? '' : '<option value="远征">远行</option>'}
                    </select>
                    <input type="text" class="ea-search" style="margin:0;height:28px;" maxlength="${UI_LIMITS.CUSTOM_GOAL_MAX_LEN}" placeholder="输入期望的近期目标…" data-role="custom-goal-input">
                    <button type="button" class="ea-btn" data-action="roster-custom-goal" data-name="${esc(item.name)}">记入</button>
                  </div>
                </details>
                `}
              </div>
            ` : ''}
          </div>
        `;
      }).join('') : '<div class="ea-empty">名册中没有符合条件的熟人</div>'}
      ${remaining > 0 ? `
        <div style="text-align:center;margin-top:8px;">
          <button type="button" class="ea-btn" data-action="roster-more">加载更多（剩余 ${remaining} 人）</button>
        </div>
      ` : ''}
    `;
    return { listHtml, countText: `共 ${filtered.length} 位熟人` };
  };

  const renderRosterView = (vm, avatarNames) => {
    const backLabel = state.activeTab === 'journal' ? '返回旅途见闻' : '返回旅伴动向';
    const chips = [
      ['all', '全部'],
      ['present', '在场'],
      ['available', '可邀约'],
      ['cooldown', '休整中'],
      ['story', '专属剧情中'],
      ['blocked', '暂不登场'],
    ];
    const { listHtml, countText } = renderRosterListParts(vm, avatarNames);

    return `
      <div class="ea-roster-top">
        <button type="button" class="ea-btn" data-action="exit-roster">${SVG_ICONS.back}<span>${backLabel}</span></button>
        <span class="ea-sec-count" data-role="roster-count">${countText}</span>
      </div>
      <input type="search" class="ea-search" data-role="roster-search" placeholder="搜索名字或身份…" value="${esc(state.rosterQuery)}">
      <div class="ea-chips">
        ${chips.map(([code, label]) => `<button type="button" class="ea-chip${state.rosterFilter === code ? ' is-active' : ''}" data-action="roster-filter" data-filter="${code}">${label}</button>`).join('')}
      </div>
      <div data-role="roster-list">${listHtml}</div>
    `;
  };

  const render = () => {
    if (!state.vm) return;
    syncHeaderUi();
    if (state.inSettings && isVerComposing) {
      pendingSettingsRender = true;
      return;
    }
    pendingSettingsRender = false;
    const prevTop = bodyEl.scrollTop;
    const activeEl = doc.activeElement;
    const keepVerFocus = Boolean(
      state.inSettings && activeEl && activeEl.getAttribute?.('data-role') === 'ver-ref-input',
    );
    const keepSelStart = keepVerFocus && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
    const keepSelEnd = keepVerFocus && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;
    if (keepVerFocus) {
      state.verDraftText = String(activeEl.value || '');
    }
    const avatarNames = [];
    bodyEl.innerHTML = state.inSettings
      ? renderSettingsView(state.vm)
      : (state.inRoster
        ? renderRosterView(state.vm, avatarNames)
        : (state.activeTab === 'journal'
          ? renderJournalTab(state.vm, avatarNames)
          : renderActivityTab(state.vm, avatarNames)));
    bodyEl.scrollTop = prevTop;
    if (keepVerFocus) {
      const nextInput = bodyEl.querySelector('[data-role="ver-ref-input"]');
      if (nextInput && typeof nextInput.focus === 'function') {
        try {
          nextInput.focus({ preventScroll: true });
          if (keepSelStart !== null && keepSelEnd !== null && typeof nextInput.setSelectionRange === 'function') {
            nextInput.setSelectionRange(keepSelStart, keepSelEnd);
          }
        } catch {
          /* 忽略 */
        }
      }
    }
    const menuEl = bodyEl.querySelector('.ea-more-menu');
    if (menuEl && bodyEl.getBoundingClientRect) {
      const mRect = menuEl.getBoundingClientRect();
      const bRect = bodyEl.getBoundingClientRect();
      if (mRect.bottom > bRect.bottom - 8) {
        menuEl.classList.add('is-up');
      }
    }
    hydrateAvatars(avatarNames);
  };

  const refresh = () => {
    const chatId = String(bridge.getChatId?.() || '');
    if (chatId !== state.lastChatId) {
      state.lastChatId = chatId;
      state.spoilerAll = false;
      state.revealedSet.clear();
      state.openMenuName = '';
      state.highlightedNames.clear();
      if (state.highlightTimer) {
        win.clearTimeout(state.highlightTimer);
        state.highlightTimer = 0;
      }
      if (state.searchTimer) {
        win.clearTimeout(state.searchTimer);
        state.searchTimer = 0;
      }
      isComposing = false;
      isVerComposing = false;
      pendingSettingsRender = false;
      hideCapsule();
      state.rosterQuery = '';
      state.rosterFilter = 'all';
      state.rosterExpandedName = '';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      state.imprintExpanded = false;
    }
    state.vm = bridge.readViewModel?.() || null;
    if (state.opened && state.vm) render();
  };

  const flushRosterSearch = () => {
    if (state.searchTimer) {
      win.clearTimeout(state.searchTimer);
      state.searchTimer = 0;
    }
    const input = bodyEl.querySelector('[data-role="roster-search"]');
    if (input) state.rosterQuery = String(input.value || '');
  };

  const updateRosterListDom = () => {
    const listWrap = bodyEl.querySelector('[data-role="roster-list"]');
    if (!state.vm || !listWrap) {
      render();
      return;
    }
    const avatarNames = [];
    const { listHtml, countText } = renderRosterListParts(state.vm, avatarNames);
    listWrap.innerHTML = listHtml;
    const countEl = bodyEl.querySelector('[data-role="roster-count"]');
    if (countEl) countEl.textContent = countText;
    bodyEl.querySelectorAll('.ea-chip[data-action="roster-filter"]').forEach((chip) => {
      chip.classList.toggle('is-active', chip.getAttribute('data-filter') === state.rosterFilter);
    });
    hydrateAvatars(avatarNames);
  };

  const clearSearchTimer = () => {
    if (!state.searchTimer) return;
    win.clearTimeout(state.searchTimer);
    state.searchTimer = 0;
  };

  const closeMenuDom = () => {
    if (!state.openMenuName) return;
    state.openMenuName = '';
    bodyEl.querySelector('.ea-more-menu')?.remove();
  };

  root.addEventListener('click', (ev) => {
    const target = ev.target?.closest?.('[data-action], [data-tab]');
    if (!target) {
      closeMenuDom();
      return;
    }
    const tab = target.getAttribute('data-tab');
    if (tab) {
      clearSearchTimer();
      state.activeTab = tab;
      state.inRoster = false;
      state.inSettings = false;
      isComposing = false;
      isVerComposing = false;
      pendingSettingsRender = false;
      state.openMenuName = '';
      render();
      return;
    }
    const action = target.getAttribute('data-action');
    const name = normName(target.getAttribute('data-name') || '');
    const actions = getActions();

    if (action === 'capsule-undo') {
      if (isActionBusy()) return;
      const fn = pendingUndoFn;
      hideCapsule();
      if (typeof fn === 'function') void runAction(() => fn());
      return;
    }
    if (action === 'close') {
      bridge.onClose?.();
      return;
    }
    if (action === 'toggle-roster') {
      clearSearchTimer();
      state.inRoster = !state.inRoster;
      if (state.inRoster) {
        state.inSettings = false;
        isVerComposing = false;
        pendingSettingsRender = false;
      }
      if (!state.inRoster) isComposing = false;
      state.openMenuName = '';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      return;
    }
    if (action === 'exit-roster') {
      clearSearchTimer();
      state.inRoster = false;
      isComposing = false;
      render();
      return;
    }
    if (action === 'toggle-settings') {
      clearSearchTimer();
      state.inSettings = !state.inSettings;
      if (state.inSettings) {
        state.inRoster = false;
        isComposing = false;
        state.openMenuName = '';
        void refreshSettingsRuntime();
      } else {
        isVerComposing = false;
        pendingSettingsRender = false;
      }
      render();
      return;
    }
    if (action === 'exit-settings') {
      state.inSettings = false;
      isVerComposing = false;
      pendingSettingsRender = false;
      render();
      return;
    }
    if (action === 'check-updates') {
      void refreshSettingsRuntime({ forceRemote: true, notifyResult: true });
      return;
    }
    if (action === 'toggle-ver-adv') {
      ev.preventDefault?.();
      state.verAdvancedOpen = !state.verAdvancedOpen;
      render();
      return;
    }
    if (action === 'quick-patch-update' || action === 'switch-script-ref') {
      if (state.switchingRef) return;
      if (typeof bridge.onScriptRefChange !== 'function') {
        showCapsule('当前运行环境暂不支持热切换版本');
        return;
      }
      const inputEl = bodyEl.querySelector('[data-role="ver-ref-input"]');
      if (inputEl) state.verDraftText = String(inputEl.value || '');
      const targetRef = action === 'quick-patch-update'
        ? String(target.getAttribute('data-ref') || '').trim()
        : state.verDraftText.trim();
      if (!targetRef) {
        showCapsule('请输入有效的版本号（如 v0.3.0）或分支名（main / dev）');
        return;
      }
      state.switchingRef = true;
      state.verNotice = { tone: 'ok', text: `正在拉取并切换至 ${targetRef}…` };
      render();
      void Promise.resolve(bridge.onScriptRefChange(targetRef)).then((res) => {
        if (destroyed) return;
        state.switchingRef = false;
        if (res && res.ok === false) {
          state.verNotice = { tone: 'err', text: res.message || `切换至 ${targetRef} 失败` };
          showCapsule(state.verNotice.text);
        } else if (res?.ok) {
          state.verDraftText = '';
          state.verNotice = {
            tone: 'ok',
            text: res.persisted
              ? `已更新至 ${res.version || targetRef} 并固定到酒馆脚本（刷新不回退）`
              : `已切换至 ${res.version || targetRef}`,
          };
        }
        if (state.opened) render();
      }).catch((err) => {
        if (destroyed) return;
        state.switchingRef = false;
        state.verNotice = { tone: 'err', text: `切换失败：${err?.message || err}` };
        showCapsule(state.verNotice.text);
        if (state.opened) render();
      });
      return;
    }
    if (action === 'persist-host-script') {
      if (state.persistingHost || state.switchingRef || typeof bridge.persistHostScript !== 'function') return;
      const targetRef = String(target.getAttribute('data-ref') || '').trim();
      if (!targetRef) return;
      state.persistingHost = true;
      render();
      // 写酒馆脚本树可能触发宿主重建当前脚本 iframe，提前收起抽屉防残留遮罩
      bridge.onClose?.();
      void Promise.resolve(bridge.persistHostScript(targetRef)).then((res) => {
        if (destroyed) return;
        state.persistingHost = false;
        if (res?.ok) {
          state.verNotice = { tone: 'ok', text: res.message || `已将 ${targetRef} 固定到酒馆脚本` };
          bridge.toast?.(state.verNotice.text, 'ok');
        } else {
          state.verNotice = { tone: 'err', text: res?.message || '固定到酒馆脚本失败' };
          bridge.toast?.(state.verNotice.text, 'err');
        }
        if (state.opened) render();
      }).catch((err) => {
        if (destroyed) return;
        state.persistingHost = false;
        state.verNotice = { tone: 'err', text: `固定失败：${err?.message || err}` };
        bridge.toast?.(state.verNotice.text, 'err');
        if (state.opened) render();
      });
      return;
    }
    if (action === 'copy-import-snippet') {
      const targetRef = String(target.getAttribute('data-ref') || '').trim() || 'main';
      const snippet = buildImportSnippet(targetRef);
      void Promise.resolve(bridge.copyText?.(snippet)).then((ok) => {
        if (destroyed) return;
        const text = ok ? `已复制 ${targetRef} 的单行 import 代码` : '剪贴板受限，未能复制 import 代码';
        state.verNotice = { tone: ok ? 'ok' : 'err', text };
        showCapsule(text);
        if (state.opened && state.inSettings) render();
      });
      return;
    }
    if (action === 'toggle-spoiler') {
      state.spoilerAll = !state.spoilerAll;
      showCapsule(state.spoilerAll ? '已切换至全览视角' : '已恢复迷雾视角');
      render();
      return;
    }
    if (action === 'reveal-fog' && name) {
      state.revealedSet.add(name);
      render();
      return;
    }
    if (action === 'hide-fog' && name) {
      state.revealedSet.delete(name);
      render();
      return;
    }
    if (action === 'highlight-peers') {
      let peers = [];
      try {
        const parsed = JSON.parse(target.getAttribute('data-peers') || '[]');
        if (Array.isArray(parsed)) peers = parsed.map((p) => normName(p)).filter(Boolean);
      } catch {
        peers = [];
      }
      state.highlightedNames = new Set(peers);
      if (state.highlightTimer) win.clearTimeout(state.highlightTimer);
      render();
      if (peers.length > 0) {
        const cards = bodyEl.querySelectorAll('[data-char-card]');
        for (const card of cards) {
          if (normName(card.getAttribute('data-char-card')) === peers[0]) {
            card.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
            break;
          }
        }
      }
      state.highlightTimer = win.setTimeout(() => {
        state.highlightedNames.clear();
        state.highlightTimer = 0;
        if (state.opened) render();
      }, 2400);
      return;
    }
    if (action === 'toggle-more' && name) {
      state.openMenuName = state.openMenuName === name ? '' : name;
      render();
      return;
    }
    if (action === 'toggle-lock' && name) {
      const nextLocked = target.getAttribute('data-locked') !== '1';
      void runAction(() => actions.toggleLock(name, nextLocked), target);
      return;
    }
    if (action === 'toggle-advance' && name) {
      if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      const nextAdv = target.getAttribute('data-adv') !== '1';
      void runAction(() => actions.toggleManualAdvance(name, nextAdv), target);
      return;
    }
    if (action === 'toggle-reunion' && name) {
      closeMenuDom();
      const nextReunion = target.getAttribute('data-reunion') !== '1';
      void runAction(() => actions.toggleReunion(name, nextReunion), target);
      return;
    }
    if (action === 'switch-track' && name) {
      closeMenuDom();
      void runAction(() => actions.switchTrack(name, target.getAttribute('data-target') || '常规'), target);
      return;
    }
    if (action === 'retire-active' && name) {
      closeMenuDom();
      void runAction(() => actions.retireActive(name), target);
      return;
    }
    if (action === 'clear-reserve' && name) {
      void runAction(() => actions.clearReserve(name), target);
      return;
    }
    if (action === 'clear-cooldown' && name) {
      void runAction(() => actions.clearCooldown(name), target);
      return;
    }
    if (action === 'step-exp') {
      const delta = Number(target.getAttribute('data-delta') || 0);
      const cur = state.vm?.counts?.expeditionMax || 1;
      const next = Math.min(WB_CFG.maxExpeditionQuotaCap, Math.max(1, cur + delta));
      if (next === cur) {
        showCapsule(cur <= 1 ? '远行席位最少保留 1 席' : `远行席位最多开放 ${WB_CFG.maxExpeditionQuotaCap} 席`);
      } else {
        void runAction(() => actions.setExpeditionQuota(next), target);
      }
      return;
    }
    if (action === 'save-imprint-limit') {
      const input = bodyEl.querySelector('[data-role="imprint-limit-input"]');
      const rawVal = String(input?.value ?? '').trim();
      const parsed = rawVal === '' ? NaN : Number(rawVal);
      if (!Number.isFinite(parsed)) {
        showCapsule(`请输入 ${WB_CFG.minImprintsCap}~${WB_CFG.maxImprintsCap} 之间的有效整数`);
        return;
      }
      const val = Math.min(WB_CFG.maxImprintsCap, Math.max(WB_CFG.minImprintsCap, Math.trunc(parsed)));
      if (input) input.value = String(val);
      void runAction(() => actions.setImprintLimit(val), target).then((res) => {
        if (!res?.ok && input) {
          input.value = String(state.vm?.counts?.imprintMax ?? WB_CFG.maxImprints);
        }
      });
      return;
    }
    if (action === 'remove-imprint' && name) {
      void runAction(() => actions.removeImprint(name), target);
      return;
    }
    if (action === 'toggle-imprint-expand') {
      state.imprintExpanded = !state.imprintExpanded;
      render();
      return;
    }
    if (action === 'jump-roster') {
      clearSearchTimer();
      isComposing = false;
      state.inRoster = true;
      state.inSettings = false;
      state.openMenuName = '';
      state.rosterFilter = target.getAttribute('data-filter') || 'all';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      const query = target.getAttribute('data-query');
      if (query !== null) {
        state.rosterQuery = query;
        state.rosterExpandedName = target.getAttribute('data-expand') || '';
      } else {
        state.rosterQuery = '';
        state.rosterExpandedName = '';
      }
      render();
      return;
    }
    if (action === 'copy-diag') {
      const snap = buildSafeDiagnosticSnapshot(state.vm);
      const jsonText = JSON.stringify(snap, null, 2);
      void Promise.resolve(bridge.copyText?.(jsonText)).then((ok) => {
        showCapsule(ok ? '已复制精简手记摘要' : '剪贴板受限，未能复制摘要');
      });
      return;
    }
    if (action === 'roster-filter') {
      flushRosterSearch();
      state.rosterFilter = target.getAttribute('data-filter') || 'all';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      updateRosterListDom();
      return;
    }
    if (action === 'toggle-roster-item' && name) {
      flushRosterSearch();
      state.rosterExpandedName = state.rosterExpandedName === name ? '' : name;
      updateRosterListDom();
      return;
    }
    if (action === 'roster-reserve' && name) {
      if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      const isAlreadyReserved = target.getAttribute('data-reserved') === '1';
      if (isAlreadyReserved) {
        void runAction(() => actions.clearReserve(name), target);
      } else {
        void runAction(() => actions.reserveTrack(name, target.getAttribute('data-track') || '常规'), target);
      }
      return;
    }
    if (action === 'roster-custom-goal' && name) {
      const row = target.closest('.ea-adv-input-row');
      const input = row?.querySelector('[data-role="custom-goal-input"]');
      const trackSel = row?.querySelector('[data-role="custom-goal-track"]');
      const goal = String(input?.value || '').trim().slice(0, UI_LIMITS.CUSTOM_GOAL_MAX_LEN);
      const track = String(trackSel?.value || '常规') === '远征' ? '远征' : '常规';
      void runAction(() => actions.directInsertActive(name, track, goal), target);
      return;
    }
    if (action === 'toggle-block' && name) {
      const nextBlocked = target.getAttribute('data-blocked') !== '1';
      void runAction(() => actions.toggleBlock(name, nextBlocked), target);
      return;
    }
    if (action === 'roster-more') {
      flushRosterSearch();
      state.rosterLimit += UI_LIMITS.ROSTER_PAGE_SIZE;
      updateRosterListDom();
    }
  });

  root.addEventListener('change', (ev) => {
    const target = ev.target;
    const action = target?.getAttribute?.('data-action');
    if (action === 'change-theme-pref') {
      const pref = target.value === 'light' || target.value === 'dark' ? target.value : 'auto';
      applyThemePref(pref);
      bridge.writeStorage?.(STORAGE_KEYS.THEME, pref === 'auto' ? '' : pref);
      showCapsule(pref === 'auto' ? '已跟随系统日夜主题' : (pref === 'dark' ? '已切换至夜烛暗色主题' : '已切换至暖羊皮亮色主题'));
    } else if (action === 'change-entry-mode') {
      const mode = target.value === 'wand' || target.value === 'both' ? target.value : 'bookmark';
      bridge.onEntryModeChange?.(mode);
      const label = mode === 'wand'
        ? '已切换为魔杖扩展菜单入口'
        : (mode === 'both' ? '已同时开启悬浮书签与魔杖菜单' : '已切换为可拖动悬浮书签入口');
      showCapsule(label);
    } else if (action === 'toggle-bookmark') {
      const enabled = Boolean(target.checked);
      bridge.onBookmarkChange?.(enabled);
      showCapsule(enabled ? '已开启悬浮书签入口' : '已切换为魔杖菜单入口');
    } else if (action === 'change-split-threshold') {
      const prevVal = String(state.vm?.counts?.splitThreshold ?? WB_CFG.splitThresholdDefault);
      const nextVal = String(target.value ?? '');
      const actions = getActions();
      void runAction(() => actions.setSplitThreshold(nextVal), target).then((res) => {
        if (!res?.ok) {
          target.value = prevVal;
        }
      });
    }
  });

  const runRosterSearch = (val) => {
    state.rosterQuery = val;
    state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
    updateRosterListDom();
  };

  root.addEventListener('compositionstart', (ev) => {
    const role = ev.target?.getAttribute?.('data-role');
    if (role === 'roster-search') isComposing = true;
    else if (role === 'ver-ref-input') isVerComposing = true;
  });

  root.addEventListener('compositionend', (ev) => {
    const role = ev.target?.getAttribute?.('data-role');
    if (role === 'ver-ref-input') {
      isVerComposing = false;
      state.verDraftText = String(ev.target.value || '');
      if (pendingSettingsRender && state.opened && state.inSettings) {
        pendingSettingsRender = false;
        render();
      }
      return;
    }
    if (role !== 'roster-search') return;
    isComposing = false;
    if (state.searchTimer) {
      win.clearTimeout(state.searchTimer);
      state.searchTimer = 0;
    }
    runRosterSearch(String(ev.target.value || ''));
  });

  root.addEventListener('input', (ev) => {
    const target = ev.target;
    const role = target?.getAttribute?.('data-role');
    if (role === 'ver-ref-input') {
      if (!isVerComposing) state.verDraftText = String(target.value || '');
      return;
    }
    if (role !== 'roster-search' || isComposing) return;
    const val = String(target.value || '');
    if (state.searchTimer) win.clearTimeout(state.searchTimer);
    state.searchTimer = win.setTimeout(() => {
      state.searchTimer = 0;
      runRosterSearch(val);
    }, 180);
  });

  win.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.opened) {
      bridge.onClose?.();
    }
  });

  const savedTheme = bridge.readStorage?.(STORAGE_KEYS.THEME);
  applyThemePref(savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'auto');

  return {
    open(openOpts = null) {
      state.opened = true;
      if (openOpts?.notice?.text) state.verNotice = openOpts.notice;
      const persisted = bridge.consumePersistNotice?.();
      if (persisted?.text) state.verNotice = persisted;
      if (openOpts?.tab === 'settings') {
        state.inSettings = true;
        state.inRoster = false;
      }
      refresh();
      root.classList.add('is-open');
      void refreshSettingsRuntime();
    },
    hide() {
      clearSearchTimer();
      state.opened = false;
      state.openMenuName = '';
      isComposing = false;
      isVerComposing = false;
      hideCapsule();
      root.classList.remove('is-open');
    },
    refresh,
    showCapsule,
    hideCapsule,
    destroy() {
      destroyed = true;
      if (state.highlightTimer) win.clearTimeout(state.highlightTimer);
      clearSearchTimer();
      isComposing = false;
      isVerComposing = false;
      hideCapsule();
      root.remove();
    },
  };
}

// iframe 内自启动钩子（Node 单测导入时不会触发）
if (typeof window !== 'undefined' && window.__EA_PANEL_BOOT__ && typeof document !== 'undefined') {
  window.ensembleAssistantPanel = mountPanel(window, document, window.__EA_PANEL_BRIDGE__ || {});
}
