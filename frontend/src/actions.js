// 群像助手 Phase C 12 动作真实写回实现。
// 严格对齐 worldbook/20-state-core.js、25-pool-and-gate.js 与 frontend/src/reader.js 的业务契约。

import { UI_LIMITS, WB_CFG } from './config.js';
import { buildEnsembleViewModel } from './reader.js';
import { deepClone } from './commit.js';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObj(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function hasOwn(obj, key) {
  return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);
}

function cleanName(raw) {
  const s = String(raw ?? '').trim();
  if (!s || UNSAFE_KEYS.has(s)) return '';
  return s;
}

function deleteMatchingKeys(mapObj, targetName) {
  if (!isPlainObj(mapObj)) return 0;
  let removed = 0;
  for (const key of Object.keys(mapObj)) {
    if (cleanName(key) === targetName) {
      delete mapObj[key];
      removed += 1;
    }
  }
  return removed;
}

function sanitizeGoal(raw) {
  return String(raw ?? '')
    .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, UI_LIMITS.CUSTOM_GOAL_MAX_LEN);
}

function ensureConfig(root) {
  if (!isPlainObj(root['配置'])) root['配置'] = {};
  return root['配置'];
}

function ensureActive(root) {
  if (!isPlainObj(root['活跃'])) root['活跃'] = {};
  return root['活跃'];
}

function ensureCooldown(root) {
  if (!isPlainObj(root['冷却'])) root['冷却'] = {};
  return root['冷却'];
}

function ensureImprint(root) {
  if (!isPlainObj(root['印记'])) root['印记'] = {};
  return root['印记'];
}

/** 统计原卡关系列表原始条目数，并构建只读位置查找表（对齐 20-state-core.js 的 _relRawTotal 语义）。 */
function inspectRelations(statData) {
  const relRoot = isPlainObj(statData?.['关系列表']) ? statData['关系列表'] : {};
  let relRawTotal = 0;
  const visibleLocMap = new Map();
  for (const [rawKey, rawVal] of Object.entries(relRoot)) {
    const name = cleanName(rawKey);
    if (!name || !isPlainObj(rawVal)) continue;
    relRawTotal += 1;
    if (rawVal['_隐藏'] === true) continue;
    const loc = String(rawVal['地点'] ?? rawVal['位置'] ?? rawVal['所在'] ?? '').trim();
    if (loc) visibleLocMap.set(name, loc);
  }
  return { relRawTotal, visibleLocMap };
}

/** 构建当前楼层的实时诊断视图与快速索引（单真源复用 reader.js）。 */
function buildActionContext(statData, chat, eventHooks) {
  const vm = buildEnsembleViewModel({ statData, chat, eventHooks });
  const { relRawTotal, visibleLocMap } = inspectRelations(statData);
  const rosterMap = new Map();
  for (const r of vm.roster) rosterMap.set(r.name, r);

  const activeMap = new Map();
  for (const card of [...vm.groups.present, ...vm.groups.absent, ...vm.groups.expedition]) {
    activeMap.set(card.name, card);
  }
  return { vm, relRawTotal, visibleLocMap, rosterMap, activeMap };
}

/** 清理并去重字符串数组配置（锁定 / 屏蔽），自动剔除已删或 _隐藏 的孤儿名额。 */
function gcNameList(rawList, { relRawTotal, rosterMap, excludeSet = null }) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(rawList)) return out;
  for (const raw of rawList) {
    const name = cleanName(raw);
    if (!name || seen.has(name)) continue;
    if (excludeSet && excludeSet.has(name)) continue;
    if (relRawTotal > 0 && !rosterMap.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/** 清理 配置.预约，剔除删隐、屏蔽、专属剧情礼让、非法轨道与已在目标轨道且未结案的条目。 */
function gcReserveMap(rawObj, { relRawTotal, rosterMap, activeMap, blockedSet }) {
  const out = {};
  if (!isPlainObj(rawObj)) return out;
  for (const [rawKey, rawTrack] of Object.entries(rawObj)) {
    const name = cleanName(rawKey);
    const track = String(rawTrack ?? '').trim();
    if (!name || blockedSet.has(name) || hasOwn(out, name)) continue;
    if (track !== '常规' && track !== '远征') continue;
    const rel = rosterMap.get(name);
    if (relRawTotal > 0 && !rel) continue;
    if (rel && rel.isStoryMuted) continue;
    const cur = activeMap.get(name);
    if (cur && !cur.retiring) {
      const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
      if (alreadyOnTarget) continue;
    }
    out[name] = track;
  }
  return out;
}

/**
 * 清理 配置.推进：
 * - 剔除屏蔽、不在活跃池、即将退池、专属礼让、在场、4 阶、非法轮数；
 * - 剔除删楼回档（turnIndex < reqTurn）与幂等自失效（lastTurn > reqTurn）；
 * - 保留当轮刚排入待下轮触发的项（reqTurn === turnIndex）。
 */
function gcManualAdvanceMap(rawObj, { activeMap, blockedSet, turnIndex }) {
  const out = {};
  if (!isPlainObj(rawObj)) return out;
  for (const [rawKey, rawTurn] of Object.entries(rawObj)) {
    const name = cleanName(rawKey);
    if (!name || blockedSet.has(name) || hasOwn(out, name)) continue;
    const cur = activeMap.get(name);
    if (!cur || cur.retiring || cur.muted || cur.present || cur.stage >= 4) continue;
    const turnText = String(rawTurn ?? '').trim();
    if (!/^\d+$/.test(turnText)) continue;
    const reqTurn = Number(turnText);
    if (!Number.isSafeInteger(reqTurn)) continue;
    if (turnIndex < reqTurn) continue;
    if (cur.lastTurn !== null && cur.lastTurn > reqTurn) continue;
    out[name] = reqTurn;
  }
  return out;
}

export function createEnsembleActions({ committer }) {
  if (!committer || typeof committer.commit !== 'function') {
    throw new Error('createEnsembleActions requires a valid committer');
  }

  return {
    readonly: false,

    /** 1. 常驻关注 / 取消关注（上限 2 人；开启时若在屏蔽中则自动解除屏蔽）。 */
    toggleLock(rawName, nextLocked) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });
      const wantLock = Boolean(nextLocked);

      return committer.commit((root, ctx) => {
        const { relRawTotal, rosterMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);
        const lockedList = gcNameList(cfg['锁定'], { relRawTotal, rosterMap, excludeSet: blockedSet });

        if (!wantLock) {
          const next = lockedList.filter((item) => item !== name);
          cfg['屏蔽'] = blockedList;
          cfg['锁定'] = next;
          return { ok: true, message: `已取消常驻关注「${name}」` };
        }

        if (relRawTotal > 0 && !rosterMap.has(name)) {
          return { ok: false, message: `关系列表中未找到「${name}」` };
        }
        if (lockedList.includes(name) && !blockedSet.has(name)) {
          cfg['屏蔽'] = blockedList;
          cfg['锁定'] = lockedList;
          return { ok: true, skip: true, message: `「${name}」已在常驻关注中` };
        }
        if (lockedList.length >= WB_CFG.maxLockedChars) {
          return { ok: false, message: `常驻关注最多保留 ${WB_CFG.maxLockedChars} 位，请先取消一位` };
        }

        const wasBlocked = blockedSet.has(name);
        cfg['屏蔽'] = wasBlocked ? blockedList.filter((item) => item !== name) : blockedList;
        cfg['锁定'] = [...lockedList, name];
        return {
          ok: true,
          message: wasBlocked ? `已常驻关注「${name}」，并已恢复登场` : `已常驻关注「${name}」`,
        };
      });
    },

    /** 2. 排入 / 取消下回手动推进（仅离场、未结案、未礼让、未屏蔽、阶段 < 4；上限 2 人）。 */
    toggleManualAdvance(rawName, nextActive) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });
      const wantAdvance = Boolean(nextActive);

      return committer.commit((root, ctx) => {
        const { vm, relRawTotal, rosterMap, activeMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);
        const manualMap = gcManualAdvanceMap(cfg['推进'], {
          activeMap,
          blockedSet,
          turnIndex: vm.meta.turnIndex,
        });

        if (!wantAdvance) {
          delete manualMap[name];
          cfg['屏蔽'] = blockedList;
          cfg['推进'] = manualMap;
          return { ok: true, message: `已取消「${name}」的下回推进` };
        }

        const card = activeMap.get(name);
        if (!card) return { ok: false, message: `「${name}」当前不在活跃日程中` };
        if (blockedSet.has(name)) return { ok: false, message: `「${name}」当前为暂不登场，请先恢复登场` };
        if (card.present) return { ok: false, message: '同行中的伙伴无需排入离场推进' };
        if (card.muted || card.upstreamRelease) return { ok: false, message: `「${name}」正处于专属剧情礼让期` };
        if (card.retiring || card.stage >= 4) return { ok: false, message: `「${name}」当前阶段已接近收尾，无需手动推进` };

        if (!hasOwn(manualMap, name) && Object.keys(manualMap).length >= WB_CFG.maxManualAdvanceChars) {
          return { ok: false, message: `单轮最多排入 ${WB_CFG.maxManualAdvanceChars} 位下回推进，请先取消一位` };
        }

        manualMap[name] = vm.meta.turnIndex;
        cfg['屏蔽'] = blockedList;
        cfg['推进'] = manualMap;
        return { ok: true, message: `已将「${name}」排入下回推进` };
      });
    },

    /**
     * 3. 候场预约（常规 / 远征；上限 2 人）。
     * 防误触策略：若角色处于「暂不登场（屏蔽）」，拦住提示先恢复登场，不静默解封。
     */
    reserveTrack(rawName, rawTrack) {
      const name = cleanName(rawName);
      const track = rawTrack === '远征' ? '远征' : (rawTrack === '常规' ? '常规' : '');
      if (!name || !track) return Promise.resolve({ ok: false, message: '预约参数无效' });

      return committer.commit((root, ctx) => {
        const { relRawTotal, rosterMap, activeMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);

        const rel = rosterMap.get(name);
        if (relRawTotal > 0 && !rel) return { ok: false, message: `关系列表中未找到「${name}」` };
        if (blockedSet.has(name)) return { ok: false, message: `「${name}」当前为暂不登场，请先恢复登场后再预约` };
        if (rel && rel.isStoryMuted) {
          return { ok: false, message: `「${name}」正处于${rel.upstreamReason || '专属剧情'}中，暂不可预约` };
        }

        const cur = activeMap.get(name);
        if (cur && !cur.retiring) {
          const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
          if (alreadyOnTarget) {
            return { ok: false, message: `「${name}」已在${track === '远征' ? '远行' : '常规'}轨道中，无需重复预约` };
          }
        }

        const reserveMap = gcReserveMap(cfg['预约'], { relRawTotal, rosterMap, activeMap, blockedSet });
        if (reserveMap[name] === track) {
          cfg['屏蔽'] = blockedList;
          cfg['预约'] = reserveMap;
          return { ok: true, skip: true, message: `「${name}」已预约${track === '远征' ? '远行' : '日常'}` };
        }
        if (!hasOwn(reserveMap, name) && Object.keys(reserveMap).length >= WB_CFG.maxReserveChars) {
          return { ok: false, message: `候场预约最多保留 ${WB_CFG.maxReserveChars} 位，请先取消一位` };
        }

        reserveMap[name] = track;
        cfg['屏蔽'] = blockedList;
        cfg['预约'] = reserveMap;
        return {
          ok: true,
          message: track === '远征' ? `已预约「${name}」下回踏上远行` : `已预约「${name}」下回开启日常动向`,
        };
      });
    },

    /** 4. 自拟近况目标直入活跃池（校验名额、在场远征禁止、自动清理冷却/印记/预约冲突）。 */
    directInsertActive(rawName, rawTrack, customGoal) {
      const name = cleanName(rawName);
      const track = rawTrack === '远征' ? '远征' : (rawTrack === '常规' ? '常规' : '');
      const goal = sanitizeGoal(customGoal);
      if (!name || !track) return Promise.resolve({ ok: false, message: '安排参数无效' });
      if (!goal) return Promise.resolve({ ok: false, message: `请填写近况目标（1~${UI_LIMITS.CUSTOM_GOAL_MAX_LEN}字）` });

      return committer.commit((root, ctx) => {
        const { vm, relRawTotal, visibleLocMap, rosterMap, activeMap } = buildActionContext(
          ctx.statData,
          ctx.chat,
          ctx.eventHooks,
        );
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);

        const rel = rosterMap.get(name);
        if (relRawTotal > 0 && !rel) return { ok: false, message: `关系列表中未找到「${name}」` };
        if (blockedSet.has(name)) return { ok: false, message: `「${name}」当前为暂不登场，请先恢复登场` };
        if (rel && rel.isStoryBusy) {
          return { ok: false, message: `「${name}」正处于${rel.upstreamReason || '专属剧情'}中，暂不可安排入池` };
        }
        if (activeMap.has(name)) return { ok: false, message: `「${name}」已在当前活跃日程中` };

        const isPresent = Boolean(rel?.present);
        if (track === '远征' && isPresent) {
          return { ok: false, message: '伙伴正在身边同行，告别后才能独自远行' };
        }

        if (track === '远征') {
          if (vm.counts.expedition >= vm.counts.expeditionMax) {
            return { ok: false, message: '当前席位已满，可先安排一位伙伴暂别，或使用下回预约' };
          }
        } else {
          const totalRegular = vm.counts.present + vm.counts.absent;
          const overBucket = isPresent
            ? vm.counts.present >= WB_CFG.maxPresentQuota
            : vm.counts.absent >= WB_CFG.maxAbsentQuota;
          if (overBucket || totalRegular >= WB_CFG.maxActive) {
            return { ok: false, message: '当前席位已满，可先安排一位伙伴暂别，或使用下回预约' };
          }
        }

        const active = ensureActive(root);
        // 严格对齐 20-state-core.js:194：仅在场角色回退至主角当前 worldLoc，离场角色无地点记录时落「未知地点」防污染同地伙伴
        const loc = isPresent
          ? (vm.meta.worldLoc || '未知地点')
          : (visibleLocMap.get(name) || '未知地点');

        deleteMatchingKeys(active, name);
        active[name] = {
          类型: track === '远征' ? '远征' : (isPresent ? '流动' : '定居'),
          地点: loc,
          阶段: 1,
          目标: goal,
          现状: '刚定下新打算',
          上次推进日: vm.meta.currentDay || '',
          上次推进轮: vm.meta.turnIndex,
          已获知: isPresent,
        };

        deleteMatchingKeys(root['冷却'], name);
        deleteMatchingKeys(root['印记'], name);
        deleteMatchingKeys(cfg['预约'], name);
        deleteMatchingKeys(cfg['推进'], name);
        cfg['屏蔽'] = blockedList;

        return {
          ok: true,
          message: `已安排「${name}」直接进入${track === '远征' ? '远行' : '日常'}日程`,
        };
      });
    },

    /** 5. 离场免冷却换轨（移出活跃但不写冷却/印记，写入目标轨预约，附 5 秒撤回）。 */
    switchTrack(rawName, rawTargetTrack) {
      const name = cleanName(rawName);
      const targetTrack = rawTargetTrack === '远征' ? '远征' : (rawTargetTrack === '常规' ? '常规' : '');
      if (!name || !targetTrack) return Promise.resolve({ ok: false, message: '换轨参数无效' });

      return committer.commit((root, ctx) => {
        const { relRawTotal, rosterMap, activeMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const active = ensureActive(root);
        const card = activeMap.get(name);
        if (!card || !hasOwn(active, name)) {
          return { ok: false, message: `「${name}」当前不在活跃日程中` };
        }
        if (card.present) {
          return { ok: false, message: '伙伴正在身边同行，暂不支持免冷却换轨' };
        }

        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);
        if (blockedSet.has(name)) {
          return { ok: false, message: `「${name}」当前为暂不登场，请先恢复登场` };
        }
        const rel = rosterMap.get(name);
        if (rel && rel.isStoryMuted) {
          return { ok: false, message: `「${name}」正处于${rel.upstreamReason || '专属剧情'}中，暂不可换轨` };
        }

        const alreadyOnTarget = targetTrack === '远征' ? card.type === '远征' : card.type !== '远征';
        if (alreadyOnTarget) {
          return { ok: false, message: `「${name}」当前已在${targetTrack === '远征' ? '远行' : '常规'}轨道` };
        }

        const reserveMap = gcReserveMap(cfg['预约'], { relRawTotal, rosterMap, activeMap, blockedSet });
        if (!hasOwn(reserveMap, name) && Object.keys(reserveMap).length >= WB_CFG.maxReserveChars) {
          return { ok: false, message: `候场预约最多保留 ${WB_CFG.maxReserveChars} 位，请先取消一位后再换轨` };
        }

        const prevActive = deepClone(active[name]);
        const hadPrevReserve = isPlainObj(cfg['预约']) && hasOwn(cfg['预约'], name);
        const prevReserve = hadPrevReserve ? cfg['预约'][name] : undefined;
        const hadPrevManual = isPlainObj(cfg['推进']) && hasOwn(cfg['推进'], name);
        const prevManual = hadPrevManual ? cfg['推进'][name] : undefined;
        const originFloor = { ...ctx.floor };

        delete active[name];
        deleteMatchingKeys(cfg['推进'], name);
        reserveMap[name] = targetTrack;
        cfg['屏蔽'] = blockedList;
        cfg['预约'] = reserveMap;

        const undoFn = () => committer.commit((undoRoot, undoCtx) => {
          const { vm: uVm, rosterMap: uRosterMap } = buildActionContext(undoCtx.statData, undoCtx.chat, undoCtx.eventHooks);
          const uActive = ensureActive(undoRoot);
          if (hasOwn(uActive, name)) {
            return { ok: false, message: `「${name}」已在当前日程中，无需撤回` };
          }
          const isExp = prevActive?.['类型'] === '远征';
          const uRel = uRosterMap.get(name);
          const isPres = Boolean(uRel?.present);
          const full = isExp
            ? uVm.counts.expedition >= uVm.counts.expeditionMax
            : ((isPres ? uVm.counts.present >= WB_CFG.maxPresentQuota : uVm.counts.absent >= WB_CFG.maxAbsentQuota)
              || (uVm.counts.present + uVm.counts.absent) >= WB_CFG.maxActive);
          if (full) {
            return { ok: false, message: '当前席位已被占满，无法撤回恢复' };
          }
          const uCfg = ensureConfig(undoRoot);
          uActive[name] = deepClone(prevActive);
          const skippedParts = [];
          if (hadPrevReserve) {
            if (!isPlainObj(uCfg['预约'])) uCfg['预约'] = {};
            if (hasOwn(uCfg['预约'], name) || Object.keys(uCfg['预约']).length < WB_CFG.maxReserveChars) {
              uCfg['预约'][name] = prevReserve;
            } else {
              skippedParts.push('预约');
            }
          } else {
            deleteMatchingKeys(uCfg['预约'], name);
          }
          if (hadPrevManual) {
            if (!isPlainObj(uCfg['推进'])) uCfg['推进'] = {};
            if (hasOwn(uCfg['推进'], name) || Object.keys(uCfg['推进']).length < WB_CFG.maxManualAdvanceChars) {
              uCfg['推进'][name] = prevManual;
            } else {
              skippedParts.push('推进');
            }
          }
          const suffix = skippedParts.length ? `（${skippedParts.join('/')}已满，未自动恢复）` : '';
          return { ok: true, message: `已撤回「${name}」的免冷却换轨${suffix}` };
        }, { expectedFloor: originFloor, waitSettle: false });

        return {
          ok: true,
          message: `已为「${name}」安排免冷却换轨至${targetTrack === '远征' ? '远行' : '日常'}`,
          undoFn,
          undoLabel: '撤回',
        };
      });
    },

    /** 6. 取消候场预约。 */
    clearReserve(rawName) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });

      return committer.commit((root, ctx) => {
        const removed = isPlainObj(root['配置']) ? deleteMatchingKeys(root['配置']['预约'], name) : 0;
        if (!ctx.hadRoot || removed === 0) {
          return { ok: true, skip: true, message: `「${name}」当前没有候场预约` };
        }
        return { ok: true, message: `已取消「${name}」的候场预约` };
      });
    },

    /** 7. 暂别当前日程（移除活跃与推进，非锁定/非屏蔽/非在场远征时写入冷却，附 5 秒撤回）。 */
    retireActive(rawName) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });

      return committer.commit((root, ctx) => {
        const { vm, relRawTotal, rosterMap, activeMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const active = ensureActive(root);
        if (!hasOwn(active, name)) {
          return { ok: false, message: `「${name}」当前不在活跃日程中` };
        }

        const card = activeMap.get(name);
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });
        const blockedSet = new Set(blockedList);
        const lockedList = gcNameList(cfg['锁定'], { relRawTotal, rosterMap, excludeSet: blockedSet });
        const isLocked = lockedList.includes(name);
        const isBlocked = blockedSet.has(name);

        const prevActive = deepClone(active[name]);
        const hadPrevCooldown = isPlainObj(root['冷却']) && hasOwn(root['冷却'], name);
        const prevCooldown = hadPrevCooldown ? deepClone(root['冷却'][name]) : undefined;
        const hadPrevManual = isPlainObj(cfg['推进']) && hasOwn(cfg['推进'], name);
        const prevManual = hadPrevManual ? cfg['推进'][name] : undefined;
        const originFloor = { ...ctx.floor };

        delete active[name];
        deleteMatchingKeys(cfg['推进'], name);

        // 仅对关系列表中仍可见的有效卡写冷却，避免为已删/隐藏孤儿写入无效冷却
        if (card && !isLocked && !isBlocked && !(card.present && card.type === '远征')) {
          const cd = ensureCooldown(root);
          cd[name] = { 日: vm.meta.currentDay || '', 轮: vm.meta.turnIndex };
        }

        const undoFn = () => committer.commit((undoRoot, undoCtx) => {
          const { vm: uVm, rosterMap: uRosterMap } = buildActionContext(undoCtx.statData, undoCtx.chat, undoCtx.eventHooks);
          const uActive = ensureActive(undoRoot);
          if (hasOwn(uActive, name)) {
            return { ok: false, message: `「${name}」已在当前日程中，无需撤回` };
          }
          const isExp = prevActive?.['类型'] === '远征';
          const uRel = uRosterMap.get(name);
          const isPres = Boolean(uRel?.present);
          const full = isExp
            ? uVm.counts.expedition >= uVm.counts.expeditionMax
            : ((isPres ? uVm.counts.present >= WB_CFG.maxPresentQuota : uVm.counts.absent >= WB_CFG.maxAbsentQuota)
              || (uVm.counts.present + uVm.counts.absent) >= WB_CFG.maxActive);
          if (full) {
            return { ok: false, message: '当前席位已被占满，无法撤回恢复' };
          }
          const uCfg = ensureConfig(undoRoot);
          uActive[name] = deepClone(prevActive);
          if (hadPrevCooldown) {
            const uCd = ensureCooldown(undoRoot);
            uCd[name] = deepClone(prevCooldown);
          } else {
            deleteMatchingKeys(undoRoot['冷却'], name);
          }
          const skippedParts = [];
          if (hadPrevManual) {
            if (!isPlainObj(uCfg['推进'])) uCfg['推进'] = {};
            if (hasOwn(uCfg['推进'], name) || Object.keys(uCfg['推进']).length < WB_CFG.maxManualAdvanceChars) {
              uCfg['推进'][name] = prevManual;
            } else {
              skippedParts.push('推进');
            }
          }
          const suffix = skippedParts.length ? `（${skippedParts.join('/')}已满，未自动恢复）` : '';
          return { ok: true, message: `已撤回，恢复「${name}」的当前日程${suffix}` };
        }, { expectedFloor: originFloor, waitSettle: false });

        return {
          ok: true,
          message: `已让「${name}」暂别当前日程`,
          undoFn,
          undoLabel: '撤回',
        };
      });
    },

    /** 8. 结束休整冷却（冷却为空对象时由 commit.js 自动删键）。 */
    clearCooldown(rawName) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });

      return committer.commit((root, ctx) => {
        const removed = deleteMatchingKeys(root['冷却'], name);
        if (!ctx.hadRoot || removed === 0) {
          return { ok: true, skip: true, message: `「${name}」当前不在休整冷却中` };
        }
        return { ok: true, message: `已结束「${name}」的休整冷却` };
      });
    },

    /**
     * 9. 设为暂不登场 / 恢复登场（上限 60 人）。
     * 严格对齐 worldbook/20-state-core.js：屏蔽时清理 锁定/预约/推进，但不强删已在 活跃 的卡，并附 5 秒撤回。
     */
    toggleBlock(rawName, nextBlocked) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });
      const wantBlock = Boolean(nextBlocked);

      return committer.commit((root, ctx) => {
        const { relRawTotal, rosterMap } = buildActionContext(ctx.statData, ctx.chat, ctx.eventHooks);
        const cfg = ensureConfig(root);
        const blockedList = gcNameList(cfg['屏蔽'], { relRawTotal, rosterMap });

        if (!wantBlock) {
          cfg['屏蔽'] = blockedList.filter((item) => item !== name);
          return { ok: true, message: `已恢复「${name}」登场` };
        }

        if (blockedList.includes(name)) {
          cfg['屏蔽'] = blockedList;
          return { ok: true, skip: true, message: `「${name}」已处于暂不登场状态` };
        }
        if (blockedList.length >= WB_CFG.maxBlockedChars) {
          return { ok: false, message: `暂不登场名单最多保留 ${WB_CFG.maxBlockedChars} 位` };
        }

        const prevLocked = Array.isArray(cfg['锁定']) ? deepClone(cfg['锁定']) : null;
        const hadPrevReserve = isPlainObj(cfg['预约']) && Object.keys(cfg['预约']).some((k) => cleanName(k) === name);
        const prevReserve = hadPrevReserve
          ? cfg['预约'][Object.keys(cfg['预约']).find((k) => cleanName(k) === name)]
          : undefined;
        const hadPrevManual = isPlainObj(cfg['推进']) && Object.keys(cfg['推进']).some((k) => cleanName(k) === name);
        const prevManual = hadPrevManual
          ? cfg['推进'][Object.keys(cfg['推进']).find((k) => cleanName(k) === name)]
          : undefined;
        const originFloor = { ...ctx.floor };

        cfg['屏蔽'] = [...blockedList, name];
        if (Array.isArray(cfg['锁定'])) {
          cfg['锁定'] = cfg['锁定'].filter((item) => cleanName(item) !== name);
        }
        deleteMatchingKeys(cfg['预约'], name);
        deleteMatchingKeys(cfg['推进'], name);

        const undoFn = () => committer.commit((undoRoot) => {
          const uCfg = ensureConfig(undoRoot);
          const skippedParts = [];
          if (Array.isArray(uCfg['屏蔽'])) {
            uCfg['屏蔽'] = uCfg['屏蔽'].filter((item) => cleanName(item) !== name);
          }
          if (prevLocked && prevLocked.some((item) => cleanName(item) === name)) {
            const curLocked = Array.isArray(uCfg['锁定']) ? uCfg['锁定'] : [];
            if (!curLocked.includes(name)) {
              if (curLocked.length < WB_CFG.maxLockedChars) {
                uCfg['锁定'] = [...curLocked, name];
              } else {
                skippedParts.push('常驻关注');
              }
            }
          }
          if (hadPrevReserve) {
            if (!isPlainObj(uCfg['预约'])) uCfg['预约'] = {};
            if (hasOwn(uCfg['预约'], name) || Object.keys(uCfg['预约']).length < WB_CFG.maxReserveChars) {
              uCfg['预约'][name] = prevReserve;
            } else {
              skippedParts.push('预约');
            }
          }
          if (hadPrevManual) {
            if (!isPlainObj(uCfg['推进'])) uCfg['推进'] = {};
            if (hasOwn(uCfg['推进'], name) || Object.keys(uCfg['推进']).length < WB_CFG.maxManualAdvanceChars) {
              uCfg['推进'][name] = prevManual;
            } else {
              skippedParts.push('推进');
            }
          }
          const suffix = skippedParts.length ? `（${skippedParts.join('/')}已满，未自动恢复）` : '';
          return { ok: true, message: `已撤回，恢复「${name}」登场${suffix}` };
        }, { expectedFloor: originFloor, waitSettle: false });

        return {
          ok: true,
          message: `已将「${name}」设为暂不登场`,
          undoFn,
          undoLabel: '撤回',
        };
      });
    },

    /** 10. 调整远行席位上限（夹取 1..3，等于默认 1 时由 commit.js 自动删键）。 */
    setExpeditionQuota(nextQuota) {
      const parsed = Number(nextQuota);
      if (!Number.isFinite(parsed)) {
        return Promise.resolve({ ok: false, message: `远行席位须为 1~${WB_CFG.maxExpeditionQuotaCap} 的整数` });
      }
      const val = Math.min(WB_CFG.maxExpeditionQuotaCap, Math.max(1, Math.trunc(parsed)));

      return committer.commit((root, ctx) => {
        const curRaw = isPlainObj(root['配置']) ? Number(root['配置']['远征上限']) : NaN;
        const curVal = Number.isFinite(curRaw) && curRaw >= 1 && curRaw <= WB_CFG.maxExpeditionQuotaCap
          ? Math.trunc(curRaw)
          : WB_CFG.maxExpeditionQuota;
        if (!ctx.hadRoot && val === WB_CFG.maxExpeditionQuota) {
          return { ok: true, skip: true, message: `远行席位上限当前已是 ${val} 席` };
        }
        if (curVal === val && (!isPlainObj(root['配置']) || (val === WB_CFG.maxExpeditionQuota ? !hasOwn(root['配置'], '远征上限') : root['配置']['远征上限'] === val))) {
          return { ok: true, skip: true, message: `远行席位上限当前已是 ${val} 席` };
        }
        const cfg = ensureConfig(root);
        if (val === WB_CFG.maxExpeditionQuota) {
          delete cfg['远征上限'];
        } else {
          cfg['远征上限'] = val;
        }
        return { ok: true, message: `远行席位上限已调整为 ${val} 席` };
      });
    },

    /** 11. 调整往日足迹上限（夹取 10..500，等于默认 100 时删键；仅存配置不销毁已有印记）。 */
    setImprintLimit(nextLimit) {
      const parsed = Number(nextLimit);
      if (!Number.isFinite(parsed)) {
        return Promise.resolve({ ok: false, message: `往日足迹上限须为 ${WB_CFG.minImprintsCap}~${WB_CFG.maxImprintsCap} 的整数` });
      }
      const val = Math.min(WB_CFG.maxImprintsCap, Math.max(WB_CFG.minImprintsCap, Math.trunc(parsed)));

      return committer.commit((root, ctx) => {
        const curRaw = isPlainObj(root['配置']) ? Number(root['配置']['印记上限']) : NaN;
        const curVal = Number.isFinite(curRaw) && curRaw >= WB_CFG.minImprintsCap && curRaw <= WB_CFG.maxImprintsCap
          ? Math.trunc(curRaw)
          : WB_CFG.maxImprints;
        if (!ctx.hadRoot && val === WB_CFG.maxImprints) {
          return { ok: true, skip: true, message: `往日足迹上限当前已是 ${val} 条` };
        }
        if (curVal === val && (!isPlainObj(root['配置']) || (val === WB_CFG.maxImprints ? !hasOwn(root['配置'], '印记上限') : root['配置']['印记上限'] === val))) {
          return { ok: true, skip: true, message: `往日足迹上限当前已是 ${val} 条` };
        }
        const cfg = ensureConfig(root);
        if (val === WB_CFG.maxImprints) {
          delete cfg['印记上限'];
        } else {
          cfg['印记上限'] = val;
        }
        return { ok: true, message: `往日足迹上限已调整为 ${val} 条` };
      });
    },

    /** 12. 拭去单条往日足迹（印记为空对象时自动删键，附 5 秒撤回）。 */
    removeImprint(rawName) {
      const name = cleanName(rawName);
      if (!name) return Promise.resolve({ ok: false, message: '未识别到有效角色名' });

      return committer.commit((root, ctx) => {
        if (!isPlainObj(root['印记']) || !hasOwn(root['印记'], name)) {
          return { ok: false, message: `未找到「${name}」的往日足迹` };
        }
        const prevImprint = deepClone(root['印记'][name]);
        const originFloor = { ...ctx.floor };

        delete root['印记'][name];

        const undoFn = () => committer.commit((undoRoot, undoCtx) => {
          const { vm: uVm } = buildActionContext(undoCtx.statData, undoCtx.chat, undoCtx.eventHooks);
          const uImp = ensureImprint(undoRoot);
          if (hasOwn(uImp, name)) {
            return { ok: false, message: `「${name}」的往日足迹已存在，无需撤回` };
          }
          if (uVm.counts.imprintCount >= uVm.counts.imprintMax) {
            return { ok: false, message: '往日足迹已达上限，无法撤回恢复' };
          }
          uImp[name] = deepClone(prevImprint);
          return { ok: true, message: `已撤回，恢复「${name}」的往日足迹` };
        }, { expectedFloor: originFloor, waitSettle: false });

        return {
          ok: true,
          message: `已拭去「${name}」的往日足迹`,
          undoFn,
          undoLabel: '撤回',
        };
      });
    },
  };
}
