// 宿主入口挂载器与独立 iframe 抽屉容器：
// 1) #extensionsMenu 注入「旅团名簿」魔杖菜单项（仅窄祖先链观察，0% document.body subtree 监听）
// 2) 可选贴边小书签入口（默认关闭，避让任务助手悬浮球安全区）
// 3) 独立 <iframe id="ensemble-assistant-drawer">（z-index: 9986 !important，visualViewport 防缩放折叠）

import {
  BOOKMARK_ID,
  BOOKMARK_STYLE_ID,
  FRAME_ID,
  FRAME_STYLE_ID,
  WAND_ITEM_ID,
  WAND_STYLE_ID,
} from './config.js';

const WAND_MENU_ID = 'extensionsMenu';
const WAND_TRIGGER_ID = 'extensionsMenuButton';

export const FRAME_STYLE =
  'position:fixed!important;top:0!important;right:0!important;bottom:0!important;left:0!important;inset:0!important;' +
  'width:100vw!important;width:100dvw!important;height:100vh!important;height:100dvh!important;' +
  'min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;' +
  'aspect-ratio:auto!important;transform:none!important;scale:none!important;translate:none!important;rotate:none!important;' +
  'contain:none!important;clip-path:none!important;zoom:1!important;visibility:visible!important;opacity:1!important;' +
  'pointer-events:auto!important;box-sizing:border-box!important;border:0!important;margin:0!important;padding:0!important;' +
  'z-index:9986!important;background:transparent!important;color-scheme:normal!important;display:none!important';

const FRAME_HOST_CSS = `
#${FRAME_ID},
html > #${FRAME_ID},
body > #${FRAME_ID} {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  width: 100dvw !important;
  height: 100vh !important;
  height: 100dvh !important;
  min-width: 0 !important;
  min-height: 0 !important;
  max-width: none !important;
  max-height: none !important;
  transform: none !important;
  zoom: 1 !important;
  border: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  z-index: 9986 !important;
  background: transparent !important;
}
`;

const WAND_CSS = `
#${WAND_ITEM_ID} {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
}
#${WAND_ITEM_ID} .ea-wand-label {
  flex: 1 1 auto;
  min-width: 0;
}
`;

const BOOKMARK_CSS = `
#${BOOKMARK_ID} {
  position: fixed !important;
  right: 0 !important;
  left: auto !important;
  top: 18% !important;
  z-index: 9983 !important;
  padding: 9px 7px 9px 9px !important;
  border-radius: 8px 0 0 8px !important;
  border: 1px solid #b8883c !important;
  border-right: 0 !important;
  background: #321f14 !important;
  color: #f8eed9 !important;
  font-size: 12px !important;
  line-height: 1.25 !important;
  writing-mode: vertical-rl !important;
  letter-spacing: 0.14em !important;
  cursor: grab !important;
  touch-action: none !important;
  box-shadow: -3px 4px 14px rgba(18, 10, 5, 0.34) !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
#${BOOKMARK_ID}:hover {
  background: #42291b !important;
}
#${BOOKMARK_ID}.is-left {
  left: 0 !important;
  right: auto !important;
  padding: 9px 9px 9px 7px !important;
  border-radius: 0 8px 8px 0 !important;
  border: 1px solid #b8883c !important;
  border-left: 0 !important;
  box-shadow: 3px 4px 14px rgba(18, 10, 5, 0.34) !important;
}
#${BOOKMARK_ID}.is-dragging {
  cursor: grabbing !important;
  opacity: 0.92 !important;
  border-radius: 8px !important;
  border: 1px solid #d4a657 !important;
  transition: none !important;
}
`;

function hideExtensionsMenu(doc, win) {
  const menu = doc.getElementById(WAND_MENU_ID);
  if (!menu) return;
  try {
    const display = win?.getComputedStyle?.(menu)?.display ?? menu.style.display;
    if (display === 'none') return;
    if (typeof win?.jQuery === 'function') {
      win.jQuery(menu).hide();
    } else {
      menu.style.display = 'none';
    }
  } catch {
    menu.style.display = 'none';
  }
}

export function mountWand(doc, win, { onOpen } = {}) {
  if (!doc || !doc.body || !doc.head) {
    return { destroy() {} };
  }
  doc.getElementById(WAND_ITEM_ID)?.remove();
  doc.getElementById(WAND_STYLE_ID)?.remove();

  const style = doc.createElement('style');
  style.id = WAND_STYLE_ID;
  style.textContent = WAND_CSS;
  doc.head.append(style);

  let destroyed = false;
  let observer = null;
  let observedMenu = null;
  let reattachTimer = 0;
  let retryTimer = 0;
  let retryCount = 0;

  const triggerOpen = () => {
    if (destroyed) return;
    hideExtensionsMenu(doc, win);
    onOpen?.();
  };

  const buildItem = () => {
    const item = doc.createElement('div');
    item.id = WAND_ITEM_ID;
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');
    item.setAttribute('aria-label', '打开旅团名簿');
    item.setAttribute('title', '打开旅团名簿');

    const icon = doc.createElement('i');
    icon.className = 'fa-solid fa-book-open extensionsMenuExtensionButton';
    icon.setAttribute('aria-hidden', 'true');

    const label = doc.createElement('span');
    label.className = 'ea-wand-label';
    label.textContent = '旅团名簿';

    item.append(icon, label);
    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerOpen();
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        triggerOpen();
      }
    });
    return item;
  };

  const ObserverCtor = win?.MutationObserver || globalThis.MutationObserver;

  const bindNarrowObserver = (menu) => {
    if (destroyed || !menu || typeof ObserverCtor !== 'function') return;
    if (observer && observedMenu === menu) return;
    observer?.disconnect();
    observedMenu = menu;
    observer = new ObserverCtor(() => {
      if (destroyed || reattachTimer) return;
      const curMenu = doc.getElementById(WAND_MENU_ID);
      const curItem = doc.getElementById(WAND_ITEM_ID);
      if (curItem && curItem.isConnected && curMenu && curItem.parentElement === curMenu) return;
      reattachTimer = win.setTimeout(() => {
        reattachTimer = 0;
        if (!destroyed) attach();
      }, 60);
    });
    // 严格仅观察 #extensionsMenu 及其祖先链直接子节点，零 body subtree 监听
    const seen = new Set();
    let cur = menu;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      try {
        observer.observe(cur, { childList: true });
      } catch {
        /* 忽略受限节点 */
      }
      if (cur === doc.body || cur === doc.documentElement) break;
      cur = cur.parentElement;
    }
  };

  const attach = () => {
    if (destroyed) return false;
    const menu = doc.getElementById(WAND_MENU_ID);
    if (!menu) return false;
    const existing = doc.getElementById(WAND_ITEM_ID);
    if (existing && existing.parentElement === menu) {
      bindNarrowObserver(menu);
      return true;
    }
    existing?.remove();
    menu.append(buildItem());
    bindNarrowObserver(menu);
    return true;
  };

  if (!attach()) {
    const poll = () => {
      if (destroyed || retryCount >= 6) return;
      retryCount += 1;
      if (!attach()) {
        retryTimer = win.setTimeout(poll, 800);
      }
    };
    retryTimer = win.setTimeout(poll, 500);
  }

  const onDocClick = (e) => {
    if (destroyed) return;
    const target = e.target;
    if (target && typeof target.closest === 'function' && target.closest(`#${WAND_TRIGGER_ID}`)) {
      attach();
    }
  };
  doc.addEventListener('click', onDocClick, true);

  return {
    destroy() {
      destroyed = true;
      if (reattachTimer) win.clearTimeout(reattachTimer);
      if (retryTimer) win.clearTimeout(retryTimer);
      observer?.disconnect();
      observer = null;
      observedMenu = null;
      doc.removeEventListener('click', onDocClick, true);
      doc.getElementById(WAND_ITEM_ID)?.remove();
      doc.getElementById(WAND_STYLE_ID)?.remove();
    },
  };
}

export function mountBookmark(doc, win, { onOpen, initialPos = null, onPosChange } = {}) {
  if (!doc || !doc.body || !doc.head) {
    return { setVisible() {}, destroy() {} };
  }
  doc.getElementById(BOOKMARK_ID)?.remove();
  doc.getElementById(BOOKMARK_STYLE_ID)?.remove();

  const style = doc.createElement('style');
  style.id = BOOKMARK_STYLE_ID;
  style.textContent = BOOKMARK_CSS;
  doc.head.append(style);

  const btn = doc.createElement('button');
  btn.id = BOOKMARK_ID;
  btn.type = 'button';
  btn.textContent = '旅团名簿';
  btn.setAttribute('aria-label', '打开旅团名簿（可按住拖动位置）');
  btn.setAttribute('title', '点击打开旅团名簿，按住可拖动贴边位置');
  btn.style.display = 'none';

  const clampPct = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.18;
    return Math.min(0.86, Math.max(0.06, n));
  };
  let pos = {
    side: initialPos?.side === 'left' ? 'left' : 'right',
    topPct: clampPct(initialPos?.topPct),
  };

  const applyDockedPos = () => {
    btn.classList.remove('is-dragging');
    btn.classList.toggle('is-left', pos.side === 'left');
    btn.style.setProperty('top', `${Math.round(pos.topPct * 1000) / 10}%`, 'important');
    if (pos.side === 'left') {
      btn.style.setProperty('left', '0px', 'important');
      btn.style.setProperty('right', 'auto', 'important');
    } else {
      btn.style.setProperty('right', '0px', 'important');
      btn.style.setProperty('left', 'auto', 'important');
    }
  };
  applyDockedPos();

  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let originLeft = 0;
  let originTop = 0;
  let dragging = false;
  let suppressClickUntil = 0;

  const getViewportSize = () => ({
    vw: Math.max(240, win?.innerWidth || doc.documentElement?.clientWidth || 1024),
    vh: Math.max(240, win?.innerHeight || doc.documentElement?.clientHeight || 768),
  });

  const onPointerDown = (ev) => {
    if (ev.button !== undefined && ev.button !== 0) return;
    pointerId = ev.pointerId ?? 1;
    startX = ev.clientX;
    startY = ev.clientY;
    const rect = btn.getBoundingClientRect();
    originLeft = rect.left;
    originTop = rect.top;
    dragging = false;
    try {
      btn.setPointerCapture?.(pointerId);
    } catch {
      /* 忽略 */
    }
  };

  const onPointerMove = (ev) => {
    if (pointerId === null || (ev.pointerId !== undefined && ev.pointerId !== pointerId)) return;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!dragging && Math.hypot(dx, dy) > 6) {
      dragging = true;
      btn.classList.add('is-dragging');
    }
    if (!dragging) return;
    ev.preventDefault?.();
    const { vw, vh } = getViewportSize();
    const bw = btn.offsetWidth || 32;
    const bh = btn.offsetHeight || 78;
    const nextLeft = Math.min(Math.max(0, originLeft + dx), Math.max(0, vw - bw));
    const nextTop = Math.min(Math.max(12, originTop + dy), Math.max(12, vh - bh - 12));
    btn.style.setProperty('left', `${Math.round(nextLeft)}px`, 'important');
    btn.style.setProperty('right', 'auto', 'important');
    btn.style.setProperty('top', `${Math.round(nextTop)}px`, 'important');
  };

  const finishDrag = (ev, cancelled = false) => {
    if (pointerId === null) return;
    if (ev && ev.pointerId !== undefined && ev.pointerId !== pointerId) return;
    const activeId = pointerId;
    pointerId = null;
    try {
      btn.releasePointerCapture?.(activeId);
    } catch {
      /* 忽略 */
    }
    if (dragging) {
      dragging = false;
      suppressClickUntil = Date.now() + 300;
      if (!cancelled) {
        const { vw, vh } = getViewportSize();
        const rect = btn.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        pos = {
          side: centerX < vw / 2 ? 'left' : 'right',
          topPct: clampPct(rect.top / vh),
        };
        onPosChange?.({ ...pos });
      }
      applyDockedPos();
      return;
    }
    if (!cancelled && ev) {
      suppressClickUntil = Date.now() + 300;
      onOpen?.();
    }
  };

  const onPointerUp = (ev) => finishDrag(ev, false);
  const onPointerCancel = (ev) => finishDrag(ev, true);
  const onClick = () => {
    if (Date.now() < suppressClickUntil) return;
    onOpen?.();
  };
  const onResize = () => {
    if (!dragging) applyDockedPos();
  };

  btn.addEventListener('pointerdown', onPointerDown);
  btn.addEventListener('pointermove', onPointerMove);
  btn.addEventListener('pointerup', onPointerUp);
  btn.addEventListener('pointercancel', onPointerCancel);
  btn.addEventListener('click', onClick);
  win?.addEventListener?.('resize', onResize);
  doc.body.append(btn);

  return {
    setVisible(visible) {
      btn.style.display = visible ? 'block' : 'none';
    },
    destroy() {
      btn.removeEventListener('pointerdown', onPointerDown);
      btn.removeEventListener('pointermove', onPointerMove);
      btn.removeEventListener('pointerup', onPointerUp);
      btn.removeEventListener('pointercancel', onPointerCancel);
      btn.removeEventListener('click', onClick);
      win?.removeEventListener?.('resize', onResize);
      btn.remove();
      style.remove();
    },
  };
}

export function readHostViewportBox(win, doc) {
  const layoutW = win?.innerWidth || doc?.documentElement?.clientWidth || 0;
  const layoutH = win?.innerHeight || doc?.documentElement?.clientHeight || 0;
  const vv = win?.visualViewport;
  const hasVvOffset = !!(
    vv && (
      (Number.isFinite(vv.scale) && Math.abs(vv.scale - 1) > 0.02)
      || Math.abs(vv.offsetLeft || 0) > 2
      || Math.abs(vv.offsetTop || 0) > 2
    )
  );
  const rawW = (vv && Number.isFinite(vv.width) && vv.width > 0 ? vv.width : 0) || layoutW;
  const rawH = (vv && Number.isFinite(vv.height) && vv.height > 0 ? vv.height : 0) || layoutH;
  return {
    width: Math.round(rawW),
    height: Math.round(rawH),
    left: hasVvOffset ? Math.round(vv.offsetLeft || 0) : 0,
    top: hasVvOffset ? Math.round(vv.offsetTop || 0) : 0,
  };
}

export function syncFrameBox(win, doc, frame) {
  if (!frame || !frame.isConnected || !frame.style || typeof frame.style.setProperty !== 'function') return;
  const supportsDvw = Boolean(win?.CSS?.supports?.('width', '100dvw'));
  const supportsDvh = Boolean(win?.CSS?.supports?.('height', '100dvh'));
  frame.style.setProperty('top', '0', 'important');
  frame.style.setProperty('right', '0', 'important');
  frame.style.setProperty('bottom', '0', 'important');
  frame.style.setProperty('left', '0', 'important');
  frame.style.setProperty('width', supportsDvw ? '100dvw' : '100vw', 'important');
  frame.style.setProperty('height', supportsDvh ? '100dvh' : '100vh', 'important');

  const box = readHostViewportBox(win, doc);
  if (box.width <= 0 || box.height <= 0 || typeof frame.getBoundingClientRect !== 'function') return;

  const rect = frame.getBoundingClientRect();
  const sizeOk = Math.abs(rect.width - box.width) <= 2 && Math.abs(rect.height - box.height) <= 2;
  const posOk = Math.abs(rect.left - box.left) <= 2 && Math.abs(rect.top - box.top) <= 2;
  if (sizeOk && posOk) return;

  let effSx = 1;
  let effSy = 1;
  let posRect = rect;
  if (!sizeOk) {
    frame.style.setProperty('width', `${box.width}px`, 'important');
    frame.style.setProperty('height', `${box.height}px`, 'important');
    posRect = frame.getBoundingClientRect();
    const sx = posRect.width / box.width;
    const sy = posRect.height / box.height;
    if (
      (Math.abs(posRect.width - box.width) > 2 || Math.abs(posRect.height - box.height) > 2)
      && sx > 0.1 && sx < 10 && sy > 0.1 && sy < 10
    ) {
      effSx = sx;
      effSy = sy;
      frame.style.setProperty('width', `${Math.round(box.width / effSx)}px`, 'important');
      frame.style.setProperty('height', `${Math.round(box.height / effSy)}px`, 'important');
      posRect = frame.getBoundingClientRect();
    }
  }
  const dx = posRect.left - box.left;
  const dy = posRect.top - box.top;
  if (Math.abs(dx) > 2) {
    frame.style.setProperty('left', `${Math.round(-dx / effSx)}px`, 'important');
    frame.style.setProperty('right', 'auto', 'important');
  }
  if (Math.abs(dy) > 2) {
    frame.style.setProperty('top', `${Math.round(-dy / effSy)}px`, 'important');
    frame.style.setProperty('bottom', 'auto', 'important');
  }
}

export function createDrawerFrame(win, doc, { panelCss, panelJs, panelBridge, onBeforeClose } = {}) {
  let frame = null;
  let ready = null;
  let opened = false;
  let destroyed = false;
  let loadTimer = 0;
  let openSeq = 0;

  const clearLoadTimer = () => {
    if (loadTimer) {
      win.clearTimeout(loadTimer);
      loadTimer = 0;
    }
  };

  const setVisible = (visible) => {
    if (!frame?.style) return;
    frame.style.setProperty('display', visible ? 'block' : 'none', 'important');
  };

  const ensureHostStyle = () => {
    if (doc.getElementById(FRAME_STYLE_ID)) return;
    const s = doc.createElement('style');
    s.id = FRAME_STYLE_ID;
    s.textContent = FRAME_HOST_CSS;
    (doc.head || doc.documentElement || doc.body).append(s);
  };

  const safeCss = String(panelCss || '');
  const buildSrcdoc = () => `<!DOCTYPE html><html lang="zh-CN" style="overscroll-behavior:none;overflow:hidden"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>旅团名簿</title><style>${safeCss}</style></head><body style="margin:0;padding:0;background:transparent;overflow:hidden;overscroll-behavior:none"><script>window.__EA_PANEL_BOOT__=true;window.__EA_PANEL_BRIDGE__=window.frameElement&&window.frameElement.__eaBridge;</script><script>${panelJs}</script></body></html>`;

  const ensureFrame = () => {
    if (frame && frame.isConnected && ready) return frame;
    ensureHostStyle();
    doc.getElementById(FRAME_ID)?.remove();
    const el = doc.createElement('iframe');
    el.id = FRAME_ID;
    el.setAttribute('style', FRAME_STYLE);
    el.setAttribute('title', '旅团名簿');
    el.__eaBridge = panelBridge;

    clearLoadTimer();
    ready = new Promise((resolve, reject) => {
      loadTimer = win.setTimeout(() => {
        loadTimer = 0;
        reject(new Error('旅团名簿面板加载超时'));
      }, 12000);
      el.addEventListener('load', () => {
        clearLoadTimer();
        if (opened && !destroyed) syncFrameBox(win, doc, el);
        resolve(el.contentWindow?.ensembleAssistantPanel || null);
      }, { once: true });
    });

    el.srcdoc = buildSrcdoc();
    (doc.documentElement || doc.body).append(el);
    frame = el;
    return el;
  };

  const onViewportChange = () => {
    if (opened && frame) syncFrameBox(win, doc, frame);
  };
  win.addEventListener('resize', onViewportChange);
  win.addEventListener('scroll', onViewportChange, { passive: true });
  win.visualViewport?.addEventListener?.('resize', onViewportChange);
  win.visualViewport?.addEventListener?.('scroll', onViewportChange);

  return {
    async open(openOpts = null) {
      if (destroyed) return;
      const seq = ++openSeq;
      const el = ensureFrame();
      let panel = null;
      try {
        panel = el.contentWindow?.ensembleAssistantPanel || await ready;
      } catch (err) {
        if (frame === el && !opened) {
          try { el.remove(); } catch { /* 忽略 */ }
          frame = null;
          ready = null;
        }
        throw err;
      }
      if (destroyed || seq !== openSeq) return;
      if (!panel) {
        if (frame === el && !opened) {
          try { el.remove(); } catch { /* 忽略 */ }
          frame = null;
          ready = null;
        }
        throw new Error('旅团名簿初始化失败');
      }
      opened = true;
      setVisible(true);
      syncFrameBox(win, doc, el);
      win.requestAnimationFrame?.(() => {
        if (opened && !destroyed && frame === el) syncFrameBox(win, doc, el);
      });
      panel.open(openOpts);
    },
    close() {
      openSeq += 1;
      if (!frame) return;
      opened = false;
      setVisible(false);
      try {
        frame.contentWindow?.ensembleAssistantPanel?.hide();
      } catch {
        /* 忽略 */
      }
      onBeforeClose?.();
    },
    clearCapsule() {
      if (!frame) return;
      try {
        frame.contentWindow?.ensembleAssistantPanel?.hideCapsule?.();
      } catch {
        /* 忽略 */
      }
    },
    refresh() {
      if (!opened || !frame) return;
      try {
        frame.contentWindow?.ensembleAssistantPanel?.refresh();
      } catch {
        /* 忽略 */
      }
    },
    isOpened: () => opened,
    destroy() {
      destroyed = true;
      opened = false;
      openSeq += 1;
      clearLoadTimer();
      win.removeEventListener('resize', onViewportChange);
      win.removeEventListener('scroll', onViewportChange);
      win.visualViewport?.removeEventListener?.('resize', onViewportChange);
      win.visualViewport?.removeEventListener?.('scroll', onViewportChange);
      if (frame) {
        try {
          frame.contentWindow?.ensembleAssistantPanel?.destroy?.();
        } catch {
          /* 忽略 */
        }
        frame.remove();
        frame = null;
      }
      ready = null;
      doc.getElementById(FRAME_STYLE_ID)?.remove();
    },
  };
}
