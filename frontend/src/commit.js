// 群像助手 Phase C 安全串行写回提交器。
// 硬红线：
// 1. 唯一写路径：仅增量写入 stat_data.事件.群像助手（7 个标准子键），绝不触碰 /关系列表 或整块覆写 /事件。
// 2. 标准 MVU 协议：仅通过 Mvu.getMvuData / Mvu.replaceMvuData({ type: 'message', message_id: 'latest' }) 整帧回写。
// 3. 并发共存：共享 parentWindow.__questHelperCommitQueue 写锁，但使用独立的 __ensembleHelper*Settle 键。

import { WB_CFG } from './config.js';
import * as host from './host.js';

export const COMMIT_QUEUE_KEY = '__questHelperCommitQueue';
export const REPLY_SETTLE_KEY = '__ensembleHelperReplySettle';
export const MVU_SETTLE_KEY = '__ensembleHelperMvuSettle';
export const DEFAULT_REPLY_SETTLE_MS = 1207;

const ALLOWED_ROOT_KEYS = Object.freeze([
  '版本',
  '活跃',
  '冷却',
  '印记',
  '已解冻篇章',
  '上次传闻',
  '配置',
]);

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ALLOWED_CONFIG_KEYS = Object.freeze([
  '锁定',
  '屏蔽',
  '预约',
  '推进',
  '远征上限',
  '印记上限',
  '随行阈值',
  '汇合',
]);

function isPlainObj(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function deepClone(val) {
  return JSON.parse(JSON.stringify(val));
}

export function isSameFloor(a, b) {
  if (!a || !b) return false;
  if (a.chatId !== b.chatId || a.msgId !== b.msgId || a.swipeId !== b.swipeId) return false;
  if (typeof a.chatCount === 'number' && typeof b.chatCount === 'number' && a.chatCount !== b.chatCount) {
    return false;
  }
  return true;
}

function matchSettleSignal(rec, floor) {
  if (!rec || typeof rec.at !== 'number') return false;
  if (rec.chatId && floor?.chatId && rec.chatId !== floor.chatId) return false;
  if (typeof rec.chatCount === 'number' && typeof floor?.chatCount === 'number' && rec.chatCount !== floor.chatCount) {
    return false;
  }
  return true;
}

/** 标记刚收到新回复，等待 MVU 解析完成（使用群像助手独立键，不触碰任务助手）。 */
export function markReplyReceived(win = host.parentWindow, chatCount = 0, chatId = '') {
  if (!win) return;
  host.trySafe(() => {
    delete win[MVU_SETTLE_KEY];
    win[REPLY_SETTLE_KEY] = { chatCount, chatId, at: Date.now() };
  });
}

/** 标记 MVU 本轮变量更新结束，提前放行 settle 等待。 */
export function markMvuSettled(win = host.parentWindow, chatCount = 0, chatId = '') {
  if (!win) return;
  host.trySafe(() => {
    win[MVU_SETTLE_KEY] = { chatCount, chatId, at: Date.now() };
  });
}

/** 切聊/删楼/重 roll 时清理 settle 记录。 */
export function clearReplySettle(win = host.parentWindow) {
  if (!win) return;
  host.trySafe(() => {
    delete win[REPLY_SETTLE_KEY];
    delete win[MVU_SETTLE_KEY];
  });
}

/**
 * 裁剪 /事件/群像助手/配置 中所有回到默认值的键；全默认时直接删除 配置，保持真 +0 Token。
 * 同时对 活跃[*].同行 执行 Layer 1 纯结构与跨槽去重清洗，清理空 冷却 / 空 印记，确保 root 只保留标准 7 子键。
 */
export function sanitizeEnsembleRoot(rawRoot) {
  const next = {};
  if (isPlainObj(rawRoot)) {
    for (const key of ALLOWED_ROOT_KEYS) {
      if (Object.prototype.hasOwnProperty.call(rawRoot, key) && rawRoot[key] !== undefined) {
        next[key] = rawRoot[key];
      }
    }
  }
  if (!Number.isFinite(Number(next['版本'])) || Number(next['版本']) < 1) {
    next['版本'] = 1;
  }
  if (!isPlainObj(next['活跃'])) {
    next['活跃'] = {};
  }

  // Layer 1 纯结构与跨槽去重清洗：先收集所有合法独立活跃槽领衔名，确保独立活跃槽永远优先于同行挂载
  const activeLeaderSet = new Set();
  for (const [rawKey, rawRec] of Object.entries(next['活跃'])) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const trimmed = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!trimmed || rawKey !== trimmed || UNSAFE_KEYS.has(trimmed)) continue;
    if (!isPlainObj(rawRec)) continue;
    activeLeaderSet.add(trimmed);
  }
  const peerSeen = Object.create(null);
  for (const [rawKey, rawRec] of Object.entries(next['活跃'])) {
    if (UNSAFE_KEYS.has(rawKey) || !isPlainObj(rawRec)) continue;
    if (!Object.prototype.hasOwnProperty.call(rawRec, '同行')) continue;
    const rawPeers = rawRec['同行'];
    if (!Array.isArray(rawPeers)) {
      delete rawRec['同行'];
      continue;
    }
    const cleanedPeers = [];
    for (const item of rawPeers) {
      if (typeof item !== 'string') continue;
      const pName = item.trim();
      if (!pName || item !== pName || UNSAFE_KEYS.has(pName)) continue;
      if (pName === rawKey || activeLeaderSet.has(pName) || peerSeen[pName]) continue;
      peerSeen[pName] = true;
      cleanedPeers.push(pName);
      if (cleanedPeers.length >= WB_CFG.maxPeersPerSlot) break;
    }
    if (cleanedPeers.length > 0) {
      rawRec['同行'] = cleanedPeers;
    } else {
      delete rawRec['同行'];
    }
  }

  if (Object.prototype.hasOwnProperty.call(next, '冷却')) {
    if (!isPlainObj(next['冷却']) || Object.keys(next['冷却']).length === 0) {
      delete next['冷却'];
    }
  }
  if (Object.prototype.hasOwnProperty.call(next, '印记')) {
    if (!isPlainObj(next['印记']) || Object.keys(next['印记']).length === 0) {
      delete next['印记'];
    }
  }
  if (Object.prototype.hasOwnProperty.call(next, '已解冻篇章')) {
    if (!Array.isArray(next['已解冻篇章']) || next['已解冻篇章'].length === 0) {
      delete next['已解冻篇章'];
    }
  }

  if (Object.prototype.hasOwnProperty.call(next, '配置')) {
    const rawCfg = next['配置'];
    if (!isPlainObj(rawCfg)) {
      delete next['配置'];
    } else {
      const cfg = {};
      for (const k of ALLOWED_CONFIG_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(rawCfg, k)) continue;
        const v = rawCfg[k];
        if (k === '锁定' || k === '屏蔽') {
          if (Array.isArray(v) && v.length > 0) cfg[k] = v;
        } else if (k === '预约' || k === '推进') {
          if (isPlainObj(v) && Object.keys(v).length > 0) cfg[k] = v;
        } else if (k === '远征上限') {
          const n = Math.trunc(Number(v));
          if (Number.isFinite(n) && n >= 1 && n <= WB_CFG.maxExpeditionQuotaCap && n !== WB_CFG.maxExpeditionQuota) {
            cfg[k] = n;
          }
        } else if (k === '印记上限') {
          const n = Math.trunc(Number(v));
          if (Number.isFinite(n) && n >= WB_CFG.minImprintsCap && n <= WB_CFG.maxImprintsCap && n !== WB_CFG.maxImprints) {
            cfg[k] = n;
          }
        } else if (k === '随行阈值') {
          if (
            typeof v === 'number'
            && Number.isInteger(v)
            && (v === 0 || (v >= WB_CFG.splitThresholdMin && v <= WB_CFG.splitThresholdMax))
            && v !== WB_CFG.splitThresholdDefault
          ) {
            cfg[k] = v;
          }
        } else if (k === '汇合') {
          if (isPlainObj(v)) {
            const cleanReunion = {};
            for (const [rk, rv] of Object.entries(v)) {
              if (UNSAFE_KEYS.has(rk)) continue;
              const rName = typeof rk === 'string' ? rk.trim() : '';
              if (!rName || rk !== rName || UNSAFE_KEYS.has(rName)) continue;
              if (!activeLeaderSet.has(rName)) continue;
              if (typeof rv !== 'number' || !Number.isSafeInteger(rv) || rv < 0) continue;
              cleanReunion[rName] = rv;
            }
            if (Object.keys(cleanReunion).length > 0) {
              cfg[k] = cleanReunion;
            }
          }
        }
      }
      if (Object.keys(cfg).length > 0) {
        next['配置'] = cfg;
      } else {
        delete next['配置'];
      }
    }
  }

  return next;
}

/**
 * 创建可注入依赖的串行写回提交器（生产走 host.*，单测可直接注入 mock）。
 */
export function createCommitter(deps = {}) {
  const getParentWindow = deps.getParentWindow || (() => host.parentWindow);
  const getMvuApi = deps.getMvuApi || (() => host.getMvuApi(getParentWindow()));
  const isGenerating = deps.isGenerating || (() => host.isHostGenerating(getParentWindow()));
  const getFloorSignature = deps.getFloorSignature || (() => host.readLatestFloorSignature());
  const saveChat = deps.saveChat || (() => host.saveHostChat(getParentWindow()));
  const refreshLastMessage = deps.refreshLastMessage || (() => host.refreshLastHostMessage());
  const getChatArray = deps.getChatArray || (() => host.readChatArray());
  const getEventHooks = deps.getEventHooks || (() => host.readEventHooks());
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const replySettleMs = Number.isFinite(deps.replySettleMs) ? Math.max(0, deps.replySettleMs) : DEFAULT_REPLY_SETTLE_MS;
  const onAfterCommit = typeof deps.onAfterCommit === 'function' ? deps.onAfterCommit : null;

  const waitForReplySettle = async (win, floor) => {
    if (!win || replySettleMs <= 0) return;
    const rec = host.trySafe(() => win[REPLY_SETTLE_KEY], null);
    if (!matchSettleSignal(rec, floor)) return;
    const deadline = rec.at + replySettleMs;
    while (now() < deadline) {
      if (isGenerating()) return;
      const mvuRec = host.trySafe(() => win[MVU_SETTLE_KEY], null);
      if (matchSettleSignal(mvuRec, floor) && mvuRec.at >= rec.at) return;
      const remain = deadline - now();
      if (remain <= 0) break;
      await sleep(Math.min(50, remain));
    }
  };

  const commit = (mutator, options = {}) => {
    const {
      expectedFloor = null,
      redraw = false,
      waitSettle = true,
    } = options;

    if (typeof mutator !== 'function') {
      return Promise.resolve({ ok: false, code: 'INVALID_MUTATOR', message: '内部错误：缺少变更函数' });
    }

    const win = getParentWindow();
    if (!win) {
      return Promise.resolve({ ok: false, code: 'NO_HOST', message: '未找到宿主窗口，无法写回' });
    }

    if (isGenerating()) {
      return Promise.resolve({ ok: false, code: 'GENERATING', message: 'AI 正在生成回复，请稍候再操作' });
    }

    const initialMvu = getMvuApi();
    if (!initialMvu) {
      return Promise.resolve({ ok: false, code: 'NO_MVU', message: '当前环境未检测到 MVU 变量引擎，无法写回' });
    }

    const currentFloor = getFloorSignature();
    if (expectedFloor && !isSameFloor(expectedFloor, currentFloor)) {
      return Promise.resolve({ ok: false, code: 'FLOOR_DRIFT', message: '对话已推进或切换，无法撤回' });
    }
    const anchorFloor = expectedFloor || currentFloor;

    const exec = async () => {
      if (isGenerating()) {
        return { ok: false, code: 'GENERATING', message: 'AI 正在生成回复，请稍候再操作' };
      }

      if (waitSettle) {
        await waitForReplySettle(win, anchorFloor);
      }

      if (isGenerating()) {
        return { ok: false, code: 'GENERATING', message: 'AI 正在生成回复，请稍候再操作' };
      }

      const preReadFloor = getFloorSignature();
      if (!isSameFloor(anchorFloor, preReadFloor)) {
        return {
          ok: false,
          code: 'FLOOR_DRIFT',
          message: expectedFloor ? '对话已推进或切换，无法撤回' : '对话楼层已变化，本次操作已取消',
        };
      }

      const mvu = getMvuApi();
      if (!mvu) {
        return { ok: false, code: 'NO_MVU', message: '当前环境未检测到 MVU 变量引擎，无法写回' };
      }

      const mvuOption = { type: 'message', message_id: 'latest' };
      let data;
      try {
        const raw = mvu.getMvuData(mvuOption);
        data = deepClone(raw ?? {});
      } catch {
        return { ok: false, code: 'READ_FAILED', message: '读取当前楼层变量失败' };
      }

      if (!isPlainObj(data) || !isPlainObj(data.stat_data)) {
        return { ok: false, code: 'NO_STAT_DATA', message: '最新楼层尚未初始化变量，请等待回复后再操作' };
      }

      const rawEvent = isPlainObj(data.stat_data['事件']) ? data.stat_data['事件'] : null;
      const rawRoot = rawEvent && isPlainObj(rawEvent['群像助手']) ? rawEvent['群像助手'] : null;
      const workingRoot = rawRoot ? deepClone(rawRoot) : { 版本: 1, 活跃: {} };
      if (!Number.isFinite(Number(workingRoot['版本'])) || Number(workingRoot['版本']) < 1) {
        workingRoot['版本'] = 1;
      }
      if (!isPlainObj(workingRoot['活跃'])) {
        workingRoot['活跃'] = {};
      }

      let outcome;
      try {
        // 传入只读副本 statData，从结构上杜绝 mutator 误改 /关系列表 或 /事件 同级字段
        outcome = mutator(workingRoot, {
          statData: deepClone(data.stat_data),
          floor: preReadFloor,
          chat: getChatArray(),
          eventHooks: getEventHooks(),
          hadRoot: Boolean(rawRoot),
        });
      } catch (err) {
        return { ok: false, code: 'MUTATE_ERROR', message: err?.message ? `操作失败：${err.message}` : '状态更新异常' };
      }

      if (!outcome || outcome.skip) {
        return { ok: true, skipped: true, floor: preReadFloor, message: outcome?.message || '' };
      }
      if (!outcome.ok) {
        return { ok: false, code: outcome.code || 'REJECTED', message: outcome.message || '操作未能生效' };
      }

      const sanitizedRoot = sanitizeEnsembleRoot(workingRoot);
      if (!isPlainObj(data.stat_data['事件'])) {
        data.stat_data['事件'] = {};
      }
      data.stat_data['事件']['群像助手'] = sanitizedRoot;

      // 写前二次核验（防 mutator 耗时期间发生切聊、重 roll 或开始生成）
      if (isGenerating()) {
        return { ok: false, code: 'GENERATING', message: 'AI 已开始生成回复，本次写入已中止' };
      }
      const preWriteFloor = getFloorSignature();
      if (!isSameFloor(anchorFloor, preWriteFloor)) {
        return {
          ok: false,
          code: 'FLOOR_DRIFT',
          message: expectedFloor ? '对话已推进或切换，无法撤回' : '对话楼层已变化，本次写入已中止',
        };
      }

      try {
        await mvu.replaceMvuData(data, mvuOption);
      } catch {
        return { ok: false, code: 'WRITE_FAILED', message: '写入当前楼层变量失败' };
      }

      try {
        await saveChat();
      } catch {
        /* 存档失败不阻断已写入的内存楼层，下次发送时仍会落盘 */
      }

      if (redraw) {
        try {
          await refreshLastMessage();
        } catch {
          /* 重绘失败静默忽略 */
        }
      }

      if (onAfterCommit) {
        host.trySafe(() => onAfterCommit());
      }

      const result = {
        ok: true,
        floor: preWriteFloor,
        message: outcome.message || '操作已生效',
      };
      if (typeof outcome.undoFn === 'function') {
        result.undoFn = outcome.undoFn;
        result.undoLabel = outcome.undoLabel || '撤回';
      }
      return result;
    };

    const prev = win[COMMIT_QUEUE_KEY] || Promise.resolve();
    const nextTask = prev.catch(() => {}).then(exec);
    win[COMMIT_QUEUE_KEY] = nextTask.catch(() => {});
    return nextTask;
  };

  return {
    commit,
    getFloorSignature,
    isGenerating,
  };
}
