// 群像助手前端全局配置、常量与只读动作桩。
// 注意：APP_VERSION 须与 package.json 的 version 保持同源一致（FRONTEND_VERSION 为兼容别名）。

export const APP_VERSION = 'v0.4.0-test.5';
export const FRONTEND_VERSION = APP_VERSION;

export const SANDBOX_BRIDGE_KEY = '__eaSandboxHelper';
export const GLOBAL_APP_KEY = 'EnsembleAssistantApp';
export const FRAME_ID = 'ensemble-assistant-drawer';
export const FRAME_STYLE_ID = 'ensemble-assistant-frame-style';
export const WAND_ITEM_ID = 'ensemble-assistant-wand-item';
export const WAND_STYLE_ID = 'ensemble-assistant-wand-style';
export const BOOKMARK_ID = 'ensemble-assistant-bookmark';
export const BOOKMARK_STYLE_ID = 'ensemble-assistant-bookmark-style';

export const STORAGE_KEYS = Object.freeze({
  THEME: 'ea_ui_theme_v1',
  BOOKMARK: 'ea_bookmark_enabled_v1',
  ENTRY_MODE: 'ea_entry_mode_v1',
  BOOKMARK_POS: 'ea_bookmark_pos_v1',
  SCRIPT_REF: 'ea_script_ref_v1',
  CDN_ORIGIN: 'ea_cdn_origin_v1',
  PERSIST_NOTICE: 'ea_persist_notice_v1',
});

/** 与 worldbook/00-header.ejs 严格同步的调度阈值（只读诊断复算用）。 */
export const WB_CFG = Object.freeze({
  maxActive: 7,
  maxSoftActive: 8,
  maxPresentQuota: 2,
  maxAbsentQuota: 5,
  maxExpeditionQuota: 1,
  maxExpeditionQuotaCap: 3,
  mobileCycleDays: 2,
  settledCycleDays: 4,
  expeditionCycleDays: 5,
  mobileCycleTurns: 12,
  settledCycleTurns: 20,
  expeditionCycleTurns: 24,
  mobileRetireStaleDays: 10,
  settledRetireStaleDays: 14,
  contractedRetireStaleDays: 21,
  expeditionRetireStaleDays: 28,
  mobileRetireStaleTurns: 36,
  settledRetireStaleTurns: 50,
  contractedRetireStaleTurns: 75,
  expeditionRetireStaleTurns: 84,
  presentStaleDays: 7,
  retireCooldownDays: 5,
  retireCooldownTurns: 12,
  presentCooldownDays: 7,
  presentCooldownTurns: 20,
  presentCooldownHardDays: 14,
  presentCooldownHardTurns: 54,
  presentTeamGapDays: 2,
  presentTeamGapTurns: 6,
  presentTeamGapHardDays: 5,
  presentTeamGapHardTurns: 24,
  recentMentionWindow: 16,
  storyPendingExpireMsgs: 6,
  storyEncounterMuteMsgs: 20,
  storyAfterglowMsgs: 6,
  storyPostCloseAbsentQuietDays: 14,
  storyMaxSeasons: 3,
  maxImprints: 100,
  minImprintsCap: 10,
  maxImprintsCap: 500,
  legacyNullRetirePerTurn: 1,
  rumorCooldownDays: 5,
  rumorCooldownTurns: 4,
  rumorCooldownNoDateTurns: 15,
  maxLockedChars: 2,
  maxBlockedChars: 60,
  maxReserveChars: 2,
  maxManualAdvanceChars: 2,
  maxPeersPerSlot: 2,
  splitThresholdDefault: 5,
  splitThresholdMin: 3,
  splitThresholdMax: 8,
  reunionTtlTurns: 12,
});

export const UI_LIMITS = Object.freeze({
  IMPRINT_INITIAL_SHOW: 8,
  COOLDOWN_SUMMARY_SHOW: 5,
  BLOCKED_SUMMARY_NAMES: 3,
  ROSTER_PAGE_SIZE: 30,
  CUSTOM_GOAL_MAX_LEN: 20,
});

/**
 * Phase B 严格只读动作桩：统一返回只读提示，不触碰任何 stat_data 写回。
 * Phase C 只需在 index.js 注入真实 commitBridge 替换此工厂，UI 零改动。
 *
 * 统一返回值契约（ActionResult）：
 * { ok: boolean, readonly?: boolean, message?: string, undoFn?: () => Promise<ActionResult>, undoLabel?: string }
 */
export function createReadOnlyActions(notify = () => {}) {
  const deny = (label) => {
    const message = `${label}将在后续版本开放，当前为只读预览`;
    notify(message);
    return Promise.resolve({ ok: false, readonly: true, message });
  };
  return {
    readonly: true,
    toggleLock: (name, nextLocked) =>
      deny(nextLocked ? `常驻关注「${name}」` : `取消关注「${name}」`),
    toggleManualAdvance: (name, nextActive) =>
      deny(nextActive ? `排入「${name}」下回推进` : `取消「${name}」下回推进`),
    reserveTrack: (name, track) =>
      deny(track === '远征' ? `预约「${name}」踏上远行` : `预约「${name}」日常动向`),
    directInsertActive: (name, track, customGoal) =>
      deny(`以「${customGoal || '默认目标'}」安排「${name}」直入${track === '远征' ? '远行' : '日常'}`),
    switchTrack: (name, targetTrack) =>
      deny(`将「${name}」免冷却换轨至${targetTrack === '远征' ? '远行' : '日常'}`),
    clearReserve: (name) =>
      deny(`取消「${name}」的候场预约`),
    retireActive: (name) =>
      deny(`让「${name}」暂别当前日程`),
    clearCooldown: (name) =>
      deny(`结束「${name}」的休整冷却`),
    toggleBlock: (name, nextBlocked) =>
      deny(nextBlocked ? `将「${name}」设为暂不登场` : `恢复「${name}」登场`),
    setExpeditionQuota: (nextQuota) =>
      deny(`调整远行席位至 ${nextQuota} 席`),
    setImprintLimit: (nextLimit) =>
      deny(`调整往日足迹上限至 ${nextLimit} 条`),
    removeImprint: (name) =>
      deny(`拭去「${name}」的往日足迹`),
    setSplitThreshold: (nextThreshold) =>
      deny(Number(nextThreshold) === 0 ? '关闭随行人数分流提示' : `调整随行分流阈值至 ${nextThreshold} 人`),
    toggleReunion: (name, nextActive) =>
      deny(nextActive ? `标记期待与「${name}」汇合` : `取消期待与「${name}」汇合`),
  };
}
