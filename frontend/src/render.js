// 群像助手「旅团名簿」iframe 面板渲染与交互控制器。
// 严格只读（所有写操作走 bridge.actions 契约），零彩色 Emoji，全部使用纤细单色内联 SVG。

import { STORAGE_KEYS, UI_LIMITS, WB_CFG, createReadOnlyActions } from './config.js';
import { buildInitialBadge } from './avatar.js';
import { buildSafeDiagnosticSnapshot } from './reader.js';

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
    activeTab: 'activity', // 'activity' | 'journal'
    inRoster: false,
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
  };

  const root = doc.createElement('div');
  root.className = 'ea-shell';
  root.innerHTML = `
    <div class="ea-backdrop" data-action="close"></div>
    <section class="ea-drawer" role="dialog" aria-label="旅团名簿">
      <header class="ea-header">
        <div class="ea-brand">${SVG_ICONS.book}<span class="ea-title">旅团名簿</span></div>
        <div class="ea-header-actions">
          <button type="button" class="ea-hbtn" data-action="toggle-roster">${SVG_ICONS.plus}<span>邀约名册</span></button>
          <button type="button" class="ea-hbtn" data-action="toggle-spoiler" data-role="spoiler-btn">${SVG_ICONS.fog}<span>迷雾</span></button>
          <button type="button" class="ea-hbtn ea-hbtn-icon" data-action="toggle-theme" data-role="theme-btn" title="切换日夜主题">${SVG_ICONS.moon}</button>
          <button type="button" class="ea-hbtn ea-hbtn-icon" data-action="close" title="收起名簿">${SVG_ICONS.close}</button>
        </div>
      </header>
      <nav class="ea-tabs" role="tablist">
        <button type="button" class="ea-tab is-active" data-tab="activity">旅伴动向</button>
        <button type="button" class="ea-tab" data-tab="journal">旅途见闻</button>
      </nav>
      <div class="ea-capsule-wrap"><div class="ea-capsule" data-role="capsule" aria-live="polite"></div></div>
      <main class="ea-body" data-role="body"></main>
    </section>
  `;
  doc.body.appendChild(root);

  const bodyEl = root.querySelector('[data-role="body"]');
  const capsuleEl = root.querySelector('[data-role="capsule"]');
  const spoilerBtn = root.querySelector('[data-role="spoiler-btn"]');
  const themeBtn = root.querySelector('[data-role="theme-btn"]');
  const rosterBtn = root.querySelector('[data-action="toggle-roster"]');

  let pendingUndoFn = null;
  let isComposing = false;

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

  const runAction = async (fnOrPromise) => {
    const now = Date.now();
    if (state.pendingSince && now - state.pendingSince < 8000) return null;
    state.pendingSince = now;
    root.classList.add('is-busy');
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
      state.pendingSince = 0;
      root.classList.remove('is-busy');
    }
  };

  const getActions = () => (typeof bridge.getActions === 'function' ? bridge.getActions(showCapsule) : createReadOnlyActions(showCapsule));

  const applyTheme = (nextTheme) => {
    state.theme = nextTheme === 'dark' ? 'dark' : 'light';
    doc.documentElement.setAttribute('data-theme', state.theme);
    if (themeBtn) {
      themeBtn.innerHTML = state.theme === 'dark' ? SVG_ICONS.sun : SVG_ICONS.moon;
    }
  };

  const syncHeaderUi = () => {
    if (spoilerBtn) {
      spoilerBtn.classList.toggle('is-active', state.spoilerAll);
      spoilerBtn.innerHTML = state.spoilerAll
        ? `${SVG_ICONS.eye}<span>全览</span>`
        : `${SVG_ICONS.fog}<span>迷雾</span>`;
    }
    if (rosterBtn) {
      rosterBtn.classList.toggle('is-active', state.inRoster);
    }
    root.querySelectorAll('.ea-tab').forEach((btn) => {
      const tab = btn.getAttribute('data-tab');
      btn.classList.toggle('is-active', !state.inRoster && tab === state.activeTab);
    });
  };

  const renderAvatarHtml = (name) => {
    const badge = buildInitialBadge(name);
    const cached = bridge.avatarResolver?.getCached?.(name);
    const imgHtml = cached
      ? `<img src="${esc(cached)}" alt="" loading="lazy" data-avatar-img="1">`
      : `<span>${esc(badge.initial)}</span>`;
    return `<span class="ea-avatar" style="background:${badge.bg}" data-avatar-name="${esc(name)}" data-avatar-initial="${esc(badge.initial)}">${imgHtml}</span>`;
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
    if (e.identity) subParts.push(e.identity);
    subParts.push(`好感 ${Number(e.affection) || 0}`);
    if (e.contracted) subParts.push('命定契约');
    const cleanName = normName(e.name);
    const isFogged = !e.known && !state.spoilerAll && !state.revealedSet.has(cleanName);
    const isHighlighted = state.highlightedNames.has(cleanName);
    const isMenuOpen = state.openMenuName === cleanName;
    const switchLabel = e.type === '远征' ? '改派日常动向' : '改派独自远行';
    const peerBadge = e.sameLocPeers.length > 0
      ? `<button type="button" class="ea-peer-badge" data-action="highlight-peers" data-peers="${esc(JSON.stringify(e.sameLocPeers))}">同在${esc(e.mainLoc)}·${Number(e.sameLocPeers.length) + 1}人</button>`
      : '';
    const footRightHtml = e.known
      ? '<span>已悉近况</span>'
      : (isFogged
        ? '<span>尚在迷雾中</span>'
        : (state.spoilerAll
          ? '<span>全览展开</span>'
          : `<button type="button" class="ea-btn-link" data-action="hide-fog" data-name="${esc(cleanName)}">重新遮回</button>`));
    const footHtml = e.manualAdvance
      ? `<div class="ea-foot-line is-advance-hint">${SVG_ICONS.fastForward}<span>已排入下回推进</span></div>`
      : `<div class="ea-foot-line"><span>${esc(e.timeText)}</span>${footRightHtml}</div>`;
    const advanceDisabled = e.present || e.stage >= 4;
    const advanceTitle = e.present
      ? '在场同行者随对话自然同步'
      : (e.stage >= 4 ? '这段经历已近尾声，静候来信或重逢' : (e.manualAdvance ? '取消下回推进' : '排入下回推进'));

    return `
      <article class="ea-card ${groupClass}${isHighlighted ? ' is-peer-highlight' : ''}" data-char-card="${esc(cleanName)}">
        <div class="ea-card-top">
          <div class="ea-person">
            ${renderAvatarHtml(cleanName)}
            <div class="ea-person-meta">
              <div class="ea-name-row"><span class="ea-name">${esc(cleanName)}</span></div>
              <div class="ea-sub">${esc(subParts.join(' · '))}</div>
            </div>
          </div>
          <div class="ea-card-ops">
            <button type="button" class="ea-ibtn${e.locked ? ' is-locked' : ''}" data-action="toggle-lock" data-name="${esc(cleanName)}" data-locked="${e.locked ? '1' : '0'}" title="${e.locked ? '取消常驻关注' : '常驻关注（最多 2 人）'}">${e.locked ? SVG_ICONS.starFill : SVG_ICONS.star}</button>
            <button type="button" class="ea-ibtn${e.manualAdvance ? ' is-advancing' : ''}" data-action="toggle-advance" data-name="${esc(cleanName)}" data-adv="${e.manualAdvance ? '1' : '0'}"${advanceDisabled ? ' disabled aria-disabled="true"' : ''} title="${advanceTitle}">${SVG_ICONS.fastForward}</button>
            <button type="button" class="ea-ibtn" data-action="toggle-more" data-name="${esc(cleanName)}" title="更多行程操作">${SVG_ICONS.more}</button>
          </div>
          ${isMenuOpen ? `
            <div class="ea-more-menu" role="menu">
              <button type="button" class="ea-more-item" data-action="switch-track" data-name="${esc(cleanName)}" data-target="${e.type === '远征' ? '常规' : '远征'}">${SVG_ICONS.compass}<span>${switchLabel}</span></button>
              <button type="button" class="ea-more-item" data-action="retire-active" data-name="${esc(cleanName)}">${SVG_ICONS.leave}<span>暂别当前日程</span></button>
            </div>
          ` : ''}
        </div>
        <div class="ea-loc-row">
          <span>${esc(e.loc)}</span>
          ${peerBadge}
        </div>
        <div class="ea-content-box">
          <div class="ea-goal">${esc(e.goal || '正在整理近况')}</div>
          ${e.status ? `<div class="ea-status-text">${esc(e.status)}</div>` : ''}
          ${isFogged ? `<div class="ea-fog-mask" data-action="reveal-fog" data-name="${esc(cleanName)}">${SVG_ICONS.fog}<span>轻触掀开近况迷雾</span></div>` : ''}
        </div>
        ${footHtml}
      </article>
    `;
  };

  const renderActivityTab = (vm, avatarNames) => {
    const c = vm.counts;
    const renderGroup = (title, items, cls, emptyText) => {
      items.forEach((e) => avatarNames.push(e.name));
      return `
        <section class="ea-section">
          <div class="ea-sec-head">
            <span class="ea-sec-title">${title}</span>
            <span class="ea-sec-count">${items.length} 位</span>
          </div>
          <div class="ea-card-list">
            ${items.length ? items.map((e) => renderActivityCard(e, cls)).join('') : `<div class="ea-empty">${emptyText}</div>`}
          </div>
        </section>
      `;
    };

    const waitItems = [];
    vm.waiting.reserves.forEach((r) => {
      avatarNames.push(r.name);
      waitItems.push(`
        <div class="ea-wait-card">
          <div class="ea-person">
            ${renderAvatarHtml(r.name)}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(r.name)} · ${r.track === '远征' ? '即将远行' : '下回登场'}</div>
              <div class="ea-wait-text">${esc(r.hint)}</div>
            </div>
          </div>
          <button type="button" class="ea-btn-link" data-action="clear-reserve" data-name="${esc(r.name)}">取消</button>
        </div>
      `);
    });
    vm.waiting.locked.forEach((l) => {
      avatarNames.push(l.name);
      waitItems.push(`
        <div class="ea-wait-card">
          <div class="ea-person">
            ${renderAvatarHtml(l.name)}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(l.name)} · 常驻关注候场</div>
              <div class="ea-wait-text">${esc(l.hint)}</div>
            </div>
          </div>
        </div>
      `);
    });

    return `
      <div class="ea-summary-bar">
        <div class="ea-summary-stats">
          <span>身边 ${Number(c.present) || 0}/${Number(c.presentMax) || 0}</span>
          <span>·</span>
          <span>各地 ${Number(c.absent) || 0}/${Number(c.absentMax) || 0}</span>
          <span>·</span>
          <span>关注 ${Number(c.locked) || 0}/${Number(c.lockedMax) || 0}</span>
        </div>
        <div class="ea-quota-ctrl">
          <span>远行 ${Number(c.expedition) || 0}/${Number(c.expeditionMax) || 0}</span>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="-1" aria-label="减少远行席位">−</button>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="1" aria-label="增加远行席位">+</button>
        </div>
      </div>
      ${renderGroup('身边的同行者', vm.groups.present, 'is-present', '此刻身边暂未记录同行者的独立日程')}
      ${renderGroup('散落各地的熟人', vm.groups.absent, 'is-absent', '各地熟人暂未传出新的动静')}
      ${renderGroup('独自踏上远行的冒险者', vm.groups.expedition, 'is-expedition', '当前暂无独自远行的冒险者')}
      ${waitItems.length ? `
        <section class="ea-section">
          <div class="ea-sec-head"><span class="ea-sec-title">候场与待续演</span><span class="ea-sec-count">${waitItems.length} 位</span></div>
          <div class="ea-card-list">${waitItems.join('')}</div>
        </section>
      ` : ''}
    `;
  };

  const renderJournalTab = (vm, avatarNames) => {
    const d = vm.diagnostics;
    const c = vm.counts;
    const diagRows = [
      ['当前据点与来信', d.rumorIsolatedLoc ? `${d.worldLoc}（信息隔绝）` : `${d.worldLoc}（可收远方来信）`, !d.rumorIsolatedLoc],
      ['上次传闻间隔', d.rumorDaysElapsed !== null ? `已过 ${d.rumorDaysElapsed} 天${d.rumorTurnsElapsed !== null ? ` / ${d.rumorTurnsElapsed} 轮` : ''}` : (d.rumorTurnsElapsed !== null ? `已过 ${d.rumorTurnsElapsed} 轮` : '尚无传闻记录'), !d.rumorCooldownBlocked],
      ['战斗静默状态', d.inCombat ? '交战中，手记保持静默' : '非战斗状态', !d.inCombat],
      ['主线与专属礼让', (d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield) ? '正值重要篇章，暂缓新同伴登场' : '行程自由，正常流转', !(d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield)],
      ['身边同行喘息期', d.inPresentTeamGap ? '刚完成同行日程，稍作喘息' : '可自然开启新日程', !d.inPresentTeamGap],
    ];

    const visibleImprints = state.imprintExpanded
      ? vm.imprints
      : vm.imprints.slice(0, UI_LIMITS.IMPRINT_INITIAL_SHOW);
    visibleImprints.forEach((imp) => avatarNames.push(imp.name));

    const visibleCooldowns = vm.cooldowns.slice(0, UI_LIMITS.COOLDOWN_SUMMARY_SHOW);
    const blockedPreview = vm.blockedNames.slice(0, UI_LIMITS.BLOCKED_SUMMARY_NAMES);
    const bookmarkOn = bridge.getBookmarkEnabled?.() === true;

    return `
      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">当前旅途状态</span><span class="ea-sec-count">第 ${Number(d.turnIndex) || 0} 轮 · ${esc(d.currentDay)}</span></div>
        <div class="ea-diag-grid">
          ${diagRows.map(([k, v, ok]) => `
            <div class="ea-diag-row">
              <span>${esc(k)}</span>
              <span class="ea-pill ${ok ? 'is-ok' : 'is-warn'}">${esc(v)}</span>
            </div>
          `).join('')}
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
            ${renderAvatarHtml(imp.name)}
            <div class="ea-imprint-body">
              <div class="ea-name-row">
                <strong class="ea-name">${esc(imp.name)}</strong>
                <span class="ea-sec-count">${esc(imp.day || '往日')}</span>
              </div>
              <div>${esc(imp.fact || '留下了一段旅途余韵')}</div>
              ${imp.direction ? (state.spoilerAll
                ? `<div class="ea-status-text">后续方向：${esc(imp.direction)}</div>`
                : '<span class="ea-dir-fog">后续方向隐藏于迷雾中（切至全览可见）</span>') : ''}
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
          <span class="ea-sec-title">休整中（${Number(c.cooldownCount) || 0} 位）</span>
          ${c.cooldownCount > UI_LIMITS.COOLDOWN_SUMMARY_SHOW ? `<button type="button" class="ea-btn-link" data-action="jump-roster" data-filter="cooldown">查看全部 ${Number(c.cooldownCount) || 0} 位</button>` : ''}
        </div>
        ${visibleCooldowns.length ? visibleCooldowns.map((cd) => `
          <div class="ea-diag-row" style="padding:3px 0;font-size:12px;">
            <span>${esc(cd.name)}</span>
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <span class="ea-sec-count">${esc(cd.note)}</span>
              <button type="button" class="ea-btn-link" data-action="clear-cooldown" data-name="${esc(cd.name)}">结束休整</button>
            </span>
          </div>
        `).join('') : '<div class="ea-empty" style="padding:8px 0;">目前没有正在休整的旅伴</div>'}

        <div class="ea-sec-head" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-soft);">
          <span class="ea-sec-title">暂不登场（${Number(c.blockedCount) || 0} 人）</span>
          <button type="button" class="ea-btn-link" data-action="jump-roster" data-filter="blocked">管理名单</button>
        </div>
        <div style="font-size:12px;color:var(--text-sub);">
          ${blockedPreview.length
            ? `${esc(blockedPreview.join('、'))}${c.blockedCount > blockedPreview.length ? ` 等共 ${Number(c.blockedCount) || 0} 人` : ''}`
            : '当前未设置暂不登场名单'}
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">手记设置与记录</span><span class="ea-sec-count">${esc(vm.meta.frontendVersion)}</span></div>
        <label class="ea-setting-row">
          <span>在屏幕右侧显示贴边小书签入口</span>
          <input type="checkbox" data-action="toggle-bookmark" ${bookmarkOn ? 'checked' : ''}>
        </label>
        <div class="ea-setting-row">
          <span>精简手记摘要（不含剧情正文与隐私）</span>
          <button type="button" class="ea-btn" data-action="copy-diag">${SVG_ICONS.copy}<span>复制摘要</span></button>
        </div>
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
        return `
          <div class="ea-roster-item${item.isStoryBusy || item.blocked ? ' is-muted' : ''}">
            <div class="ea-roster-row" data-action="toggle-roster-item" data-name="${esc(item.name)}">
              <div class="ea-person">
                ${renderAvatarHtml(item.name)}
                <div class="ea-person-meta">
                  <div class="ea-name">${esc(item.name)}</div>
                  <div class="ea-sub">${esc([item.identity, `好感 ${item.affection}`, item.contracted ? '命定契约' : ''].filter(Boolean).join(' · '))}</div>
                </div>
              </div>
              <span class="ea-pill">${esc(item.statusLabel)}</span>
            </div>
            ${expanded ? `
              <div class="ea-roster-expand">
                ${item.isStoryBusy ? `<div class="ea-wait-text">当前礼让：${esc(item.upstreamReason || '专属剧情进行中')}</div>` : ''}
                <div class="ea-roster-btns">
                  <button type="button" class="ea-btn" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="常规">排入日常</button>
                  <button type="button" class="ea-btn" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="远征">安排远行</button>
                  <button type="button" class="ea-btn" data-action="toggle-lock" data-name="${esc(item.name)}" data-locked="${item.locked ? '1' : '0'}">${item.locked ? '取消关注' : '常驻关注'}</button>
                  <button type="button" class="ea-btn" data-action="toggle-block" data-name="${esc(item.name)}" data-blocked="${item.blocked ? '1' : '0'}">${item.blocked ? '恢复登场' : '暂不登场'}</button>
                </div>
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
      ['present', '在身边'],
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
    const prevTop = bodyEl.scrollTop;
    syncHeaderUi();
    const avatarNames = [];
    bodyEl.innerHTML = state.inRoster
      ? renderRosterView(state.vm, avatarNames)
      : (state.activeTab === 'journal'
        ? renderJournalTab(state.vm, avatarNames)
        : renderActivityTab(state.vm, avatarNames));
    bodyEl.scrollTop = prevTop;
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
      state.activeTab = tab;
      state.inRoster = false;
      state.openMenuName = '';
      render();
      return;
    }
    const action = target.getAttribute('data-action');
    const name = normName(target.getAttribute('data-name') || '');
    const actions = getActions();

    if (action === 'capsule-undo') {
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
      state.inRoster = !state.inRoster;
      if (!state.inRoster) isComposing = false;
      state.openMenuName = '';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      return;
    }
    if (action === 'exit-roster') {
      state.inRoster = false;
      isComposing = false;
      render();
      return;
    }
    if (action === 'toggle-spoiler') {
      state.spoilerAll = !state.spoilerAll;
      showCapsule(state.spoilerAll ? '已切换至全览视角' : '已恢复迷雾视角');
      render();
      return;
    }
    if (action === 'toggle-theme') {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      bridge.writeStorage?.(STORAGE_KEYS.THEME, next);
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
      void runAction(() => actions.toggleLock(name, nextLocked));
      return;
    }
    if (action === 'toggle-advance' && name) {
      if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      const nextAdv = target.getAttribute('data-adv') !== '1';
      void runAction(() => actions.toggleManualAdvance(name, nextAdv));
      return;
    }
    if (action === 'switch-track' && name) {
      closeMenuDom();
      void runAction(() => actions.switchTrack(name, target.getAttribute('data-target') || '常规'));
      return;
    }
    if (action === 'retire-active' && name) {
      closeMenuDom();
      void runAction(() => actions.retireActive(name));
      return;
    }
    if (action === 'clear-reserve' && name) {
      void runAction(() => actions.clearReserve(name));
      return;
    }
    if (action === 'clear-cooldown' && name) {
      void runAction(() => actions.clearCooldown(name));
      return;
    }
    if (action === 'step-exp') {
      const delta = Number(target.getAttribute('data-delta') || 0);
      const cur = state.vm?.counts?.expeditionMax || 1;
      const next = Math.min(WB_CFG.maxExpeditionQuotaCap, Math.max(1, cur + delta));
      if (next === cur) {
        showCapsule(cur <= 1 ? '远行席位最少保留 1 席' : `远行席位最多开放 ${WB_CFG.maxExpeditionQuotaCap} 席`);
      } else {
        void runAction(() => actions.setExpeditionQuota(next));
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
      void runAction(() => actions.setImprintLimit(val));
      return;
    }
    if (action === 'remove-imprint' && name) {
      void runAction(() => actions.removeImprint(name));
      return;
    }
    if (action === 'toggle-imprint-expand') {
      state.imprintExpanded = !state.imprintExpanded;
      render();
      return;
    }
    if (action === 'jump-roster') {
      state.inRoster = true;
      state.rosterFilter = target.getAttribute('data-filter') || 'all';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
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
      void runAction(() => actions.reserveTrack(name, target.getAttribute('data-track') || '常规'));
      return;
    }
    if (action === 'roster-custom-goal' && name) {
      const row = target.closest('.ea-adv-input-row');
      const input = row?.querySelector('[data-role="custom-goal-input"]');
      const trackSel = row?.querySelector('[data-role="custom-goal-track"]');
      const goal = String(input?.value || '').trim().slice(0, UI_LIMITS.CUSTOM_GOAL_MAX_LEN);
      const track = String(trackSel?.value || '常规') === '远征' ? '远征' : '常规';
      void runAction(() => actions.directInsertActive(name, track, goal));
      return;
    }
    if (action === 'toggle-block' && name) {
      const nextBlocked = target.getAttribute('data-blocked') !== '1';
      void runAction(() => actions.toggleBlock(name, nextBlocked));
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
    if (target?.getAttribute?.('data-action') === 'toggle-bookmark') {
      const enabled = Boolean(target.checked);
      bridge.onBookmarkChange?.(enabled);
      showCapsule(enabled ? '已开启右侧贴边小书签' : '已收起贴边小书签');
    }
  });

  const runRosterSearch = (val) => {
    state.rosterQuery = val;
    state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
    updateRosterListDom();
  };

  root.addEventListener('compositionstart', (ev) => {
    if (ev.target?.getAttribute?.('data-role') === 'roster-search') isComposing = true;
  });

  root.addEventListener('compositionend', (ev) => {
    if (ev.target?.getAttribute?.('data-role') !== 'roster-search') return;
    isComposing = false;
    if (state.searchTimer) {
      win.clearTimeout(state.searchTimer);
      state.searchTimer = 0;
    }
    runRosterSearch(String(ev.target.value || ''));
  });

  root.addEventListener('input', (ev) => {
    const target = ev.target;
    if (target?.getAttribute?.('data-role') !== 'roster-search' || isComposing) return;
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
  applyTheme(savedTheme || (win.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'));

  return {
    open() {
      state.opened = true;
      refresh();
      root.classList.add('is-open');
    },
    hide() {
      state.opened = false;
      state.openMenuName = '';
      isComposing = false;
      hideCapsule();
      root.classList.remove('is-open');
    },
    refresh,
    showCapsule,
    hideCapsule,
    destroy() {
      if (state.highlightTimer) win.clearTimeout(state.highlightTimer);
      if (state.searchTimer) win.clearTimeout(state.searchTimer);
      isComposing = false;
      hideCapsule();
      root.remove();
    },
  };
}

// iframe 内自启动钩子（Node 单测导入时不会触发）
if (typeof window !== 'undefined' && window.__EA_PANEL_BOOT__ && typeof document !== 'undefined') {
  window.ensembleAssistantPanel = mountPanel(window, document, window.__EA_PANEL_BRIDGE__ || {});
}
