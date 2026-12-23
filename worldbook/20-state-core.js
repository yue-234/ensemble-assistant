// === 20-state-core.js：活跃池状态机（含远征席）与双轨退池冷却 ===
const _hasRoot = !!(
  _sd['事件']
  && typeof _sd['事件'] === 'object'
  && !Array.isArray(_sd['事件'])
  && Object.prototype.hasOwnProperty.call(_sd['事件'], '群像助手')
  && _sd['事件']['群像助手']
  && typeof _sd['事件']['群像助手'] === 'object'
  && !Array.isArray(_sd['事件']['群像助手'])
);
const _root = _hasRoot ? _sd['事件']['群像助手'] : {};
const _activePropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '活跃');
const _hasActiveObj = !!(
  _activePropExists
  && _root['活跃']
  && typeof _root['活跃'] === 'object'
  && !Array.isArray(_root['活跃'])
);
const _activeRaw = _hasActiveObj ? _root['活跃'] : {};
const _cooldownPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '冷却');
const _hasCooldownObj = !!(
  _cooldownPropExists
  && _root['冷却']
  && typeof _root['冷却'] === 'object'
  && !Array.isArray(_root['冷却'])
);
const _cooldownRaw = _hasCooldownObj ? _root['冷却'] : {};
const _imprintPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '印记');
const _hasImprintObj = !!(
  _imprintPropExists
  && _root['印记']
  && typeof _root['印记'] === 'object'
  && !Array.isArray(_root['印记'])
);
const _imprintRaw = _hasImprintObj ? _root['印记'] : {};
const _consumedStoryPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '已解冻篇章');
const _hasConsumedStoryArr = !!(
  _consumedStoryPropExists
  && Array.isArray(_root['已解冻篇章'])
);
const _consumedStoryRaw = _hasConsumedStoryArr ? _root['已解冻篇章'] : [];
const _hasVersionProp = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '版本');
const _configPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '配置');
const _hasConfigObj = !!(
  _configPropExists
  && _root['配置']
  && typeof _root['配置'] === 'object'
  && !Array.isArray(_root['配置'])
);
const _configRaw = _hasConfigObj ? _root['配置'] : {};

// 0.2 解析玩家调度配置（实时过滤已从原卡删除或标为 _隐藏 的角色，不占用硬上限名额；优先级：删隐/上游 > 屏蔽 > 锁定）
const _blockedSet = new Set();
if (Array.isArray(_configRaw['屏蔽'])) {
  for (const raw of _configRaw['屏蔽']) {
    const name = _txt(raw).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name)) continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    _blockedSet.add(name);
    if (_blockedSet.size >= _cfg.maxBlockedChars) break;
  }
}

const _lockedSet = new Set();
const _lockedList = [];
if (Array.isArray(_configRaw['锁定'])) {
  for (const raw of _configRaw['锁定']) {
    const name = _txt(raw).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _lockedSet.has(name)) continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    _lockedSet.add(name);
    _lockedList.push(name);
    if (_lockedList.length >= _cfg.maxLockedChars) break;
  }
}

const _effExpeditionQuota = (() => {
  const raw = _configRaw['远征上限'];
  if (raw === undefined || raw === null || raw === '') return _cfg.maxExpeditionQuota;
  const s = _txt(raw).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return _cfg.maxExpeditionQuota;
  return Math.min(_cfg.maxExpeditionQuotaCap, Math.max(1, Math.trunc(Number(s))));
})();

const _effMaxImprints = (() => {
  const raw = _configRaw['印记上限'];
  if (raw === undefined || raw === null || raw === '') return _cfg.maxImprints;
  const s = _txt(raw).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return _cfg.maxImprints;
  return Math.min(_cfg.maxImprintsCap, Math.max(_cfg.minImprintsCap, Math.trunc(Number(s))));
})();

// 全量玩家消息回合计数（兼容记忆插件隐藏旧楼层，且保证首 roll 与 Swipe 重 roll 100% 一致）
const _turnIndex = _userMsgs.length > 0 ? _userMsgs.length : Math.floor(_nonSysMsgCount / 2);

const _activeMap = Object.create(null);
const _activeEntries = [];
const _retireList = [];
const _retireNameSet = new Set();
const _cooldownAddList = [];
const _imprintRawCands = [];
let _orphanRetireCount = 0;
let _legacyNullRetireCount = 0;

for (const [rawKey, rawRec] of Object.entries(_activeRaw)) {
  if (_unsafeKeys.has(rawKey)) continue;
  const name = _txt(rawKey).trim();
  const isDirtyKey = !name || rawKey !== name;
  const isInvalidRec = !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec);
  const isRawExpedition = !isInvalidRec && _txt(rawRec['类型']).trim() === '远征';
  if (isDirtyKey || isInvalidRec) {
    _retireList.push(rawKey);
    if (!isDirtyKey && name) _retireNameSet.add(name);
    if (!isRawExpedition) _orphanRetireCount += 1;
    continue;
  }

  const rel = _relMap[name] || null;
  if (!rel) {
    // 当原卡关系列表正常存在、而该活跃角色已被删除或标为 _隐藏 时，自动移出释出名额；远征孤儿不误扣常规席
    if (_relRawTotal > 0) {
      _retireList.push(rawKey);
      if (!isRawExpedition) _orphanRetireCount += 1;
    }
    continue;
  }

  const rawType = _txt(rawRec['类型']).trim();
  const type = rawType === '远征' ? '远征' : (rawType === '流动' ? '流动' : '定居');
  const loc = _txt(rawRec['地点']).trim();
  const stageNum = Math.trunc(_num(rawRec['阶段']));
  const stage = stageNum > 4 ? 4 : (stageNum < 1 ? 1 : stageNum);
  const goal = _txt(rawRec['目标']).trim();
  const status = _txt(rawRec['现状']).trim();
  const lastDay = _normalizeDay(rawRec['上次推进日']);
  const known = !_isExplicitFalse(rawRec['已获知']);
  const elapsed = (_currentDay && lastDay) ? _diffDays(lastDay, _currentDay) : null;
  const lastTurnText = _txt(rawRec['上次推进轮']).trim();
  const parsedLastTurn = /^\d+$/.test(lastTurnText) ? Number(lastTurnText) : null;
  const hasValidLastTurn = parsedLastTurn !== null && Number.isSafeInteger(parsedLastTurn);
  const lastTurn = hasValidLastTurn ? parsedLastTurn : null;
  const turnsElapsed = (hasValidLastTurn && _turnIndex >= lastTurn) ? (_turnIndex - lastTurn) : null;
  const isClockUnusable = elapsed === null || elapsed < 0;

  const cycleDays = type === '远征'
    ? _cfg.expeditionCycleDays
    : (type === '流动' ? _cfg.mobileCycleDays : _cfg.settledCycleDays);
  const cycleTurns = type === '远征'
    ? _cfg.expeditionCycleTurns
    : (type === '流动' ? _cfg.mobileCycleTurns : _cfg.settledCycleTurns);
  // 余数满 75% 周期即进 1 步（纯整数写法避免浮点误差：定居 7 天直推 +2，流动 3 天仍守 +1；回合提前/无历法/倒退锁死 +1）
  const advanceSteps = (!isClockUnusable && elapsed >= cycleDays)
    ? Math.max(1, Math.floor((elapsed * 4 + cycleDays) / (cycleDays * 4)))
    : 1;
  const nextStage = Math.min(4, stage + advanceSteps);

  const retireStaleDays = type === '远征'
    ? _cfg.expeditionRetireStaleDays
    : (rel.contracted
      ? _cfg.contractedRetireStaleDays
      : (type === '流动' ? _cfg.mobileRetireStaleDays : _cfg.settledRetireStaleDays));
  const retireStaleTurns = type === '远征'
    ? _cfg.expeditionRetireStaleTurns
    : (rel.contracted
      ? _cfg.contractedRetireStaleTurns
      : (type === '流动' ? _cfg.mobileRetireStaleTurns : _cfg.settledRetireStaleTurns));
  const isUpstreamRelease = rel.upstreamRelease;
  const isDayRetireDue = !isClockUnusable && elapsed >= retireStaleDays;
  const isTurnCountRetireDue = isClockUnusable && !rel.present && turnsElapsed !== null && turnsElapsed >= retireStaleTurns;
  const canLegacyNullRetire = !rel.muted
    && stage >= 4
    && !known
    && isClockUnusable
    && !rel.present
    && turnsElapsed === null
    && _legacyNullRetireCount < _cfg.legacyNullRetirePerTurn;
  if (canLegacyNullRetire) _legacyNullRetireCount += 1;
  const isNormalRetireDue = !rel.muted && stage >= 4 && (known || isDayRetireDue || isTurnCountRetireDue || canLegacyNullRetire);
  const isRetireDue = isUpstreamRelease || isNormalRetireDue;
  const stalePresent = !rel.muted && !isRetireDue && rel.present && known && stage < 4
    && !isClockUnusable && elapsed >= _cfg.presentStaleDays;
  const entry = {
    rawKey,
    name,
    rel,
    present: rel.present,
    muted: rel.muted,
    type,
    cycleDays,
    cycleTurns,
    loc: loc || (rel.present ? _worldLoc : '未知地点'),
    stage,
    nextStage,
    goal,
    status,
    lastDay,
    lastTurn,
    turnsElapsed,
    isClockUnusable,
    known,
    elapsed,
    retiring: isRetireDue,
    stalePresent,
  };
  _activeMap[name] = entry;
  _activeEntries.push(entry);
  if (isRetireDue) {
    _retireList.push(rawKey);
    // 远征在场收束、已屏蔽或【锁定】角色正常结案退池时不写退池冷却（锁定同时免入印记防建删抖动），避免误触发全队喘息或阻碍次轮续演
    if (isNormalRetireDue && !(rel.present && type === '远征') && !_lockedSet.has(name) && !_blockedSet.has(name)) {
      _cooldownAddList.push(entry);
      if (!rel.present && !known && (type === '远征' || rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection)) {
        _imprintRawCands.push(entry);
      }
    }
  }
}

// 0.5 退池冷却判定与惰性清理（离场维持天数或回合双轨；在场按天数且回合双达标+安全阀并计全队喘息期）
const _cooldownRetiringSet = new Set(_cooldownAddList.map((e) => e.name));
const _cooldownBlockedSet = new Set();
const _cooldownRawKeyMap = Object.create(null);
const _cooldownCleanList = [];
let _inPresentTeamGap = _cooldownAddList.some((e) => e.present && e.type !== '远征');

const _isPresentWindowReached = (daysElapsed, turnsElapsed, reqDays, reqTurns, hardDays, hardTurns) => {
  if (daysElapsed !== null && daysElapsed < 0) return true;
  if (daysElapsed === null && turnsElapsed === null) return true;
  if (daysElapsed !== null && daysElapsed >= hardDays) return true;
  if (turnsElapsed !== null && turnsElapsed >= hardTurns) return true;
  if (daysElapsed !== null && turnsElapsed !== null) {
    return daysElapsed >= reqDays && turnsElapsed >= reqTurns;
  }
  if (daysElapsed !== null) return daysElapsed >= reqDays;
  return turnsElapsed >= reqTurns;
};

for (const [rawKey, rawRec] of Object.entries(_cooldownRaw)) {
  if (_unsafeKeys.has(rawKey)) continue;
  const name = _txt(rawKey).trim();
  const isDirtyKey = !name || rawKey !== name;
  const isInvalidRec = !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec);
  if (isDirtyKey || isInvalidRec) {
    if (!_cooldownRetiringSet.has(rawKey)) _cooldownCleanList.push(rawKey);
    continue;
  }
  if (_activeMap[name] || (_relRawTotal > 0 && (!_relMap[name] || _relMap[name].upstreamRelease))) {
    if (!_cooldownRetiringSet.has(name)) _cooldownCleanList.push(rawKey);
    continue;
  }

  const cDay = _normalizeDay(rawRec['日'] !== undefined ? rawRec['日'] : rawRec['退池日']);
  const cTurnRaw = rawRec['轮'] !== undefined ? rawRec['轮'] : rawRec['退池轮'];
  const cTurnText = _txt(cTurnRaw).trim();
  const cTurn = Math.trunc(_num(cTurnRaw));
  const hasValidTurn = cTurnText !== '' && Number.isFinite(cTurn) && cTurn > 0;
  const daysElapsed = (_currentDay && cDay) ? _diffDays(cDay, _currentDay) : null;
  const turnsElapsed = (_turnIndex > 0 && hasValidTurn && _turnIndex >= cTurn) ? (_turnIndex - cTurn) : null;

  const cdRel = _relMap[name];
  if (cdRel && cdRel.present) {
    const presentUnlocked = _isPresentWindowReached(
      daysElapsed,
      turnsElapsed,
      _cfg.presentCooldownDays,
      _cfg.presentCooldownTurns,
      _cfg.presentCooldownHardDays,
      _cfg.presentCooldownHardTurns,
    );
    if (presentUnlocked) {
      _cooldownCleanList.push(rawKey);
    } else {
      _cooldownBlockedSet.add(name);
      _cooldownRawKeyMap[name] = rawKey;
      if (!_blockedSet.has(name) && !_isPresentWindowReached(
        daysElapsed,
        turnsElapsed,
        _cfg.presentTeamGapDays,
        _cfg.presentTeamGapTurns,
        _cfg.presentTeamGapHardDays,
        _cfg.presentTeamGapHardTurns,
      )) {
        _inPresentTeamGap = true;
      }
    }
    continue;
  }

  const expiredByDays = daysElapsed !== null && (daysElapsed >= _cfg.retireCooldownDays || daysElapsed < 0);
  const expiredByTurns = turnsElapsed !== null && turnsElapsed >= _cfg.retireCooldownTurns;
  const unmeasurable = daysElapsed === null && turnsElapsed === null;
  if (expiredByDays || expiredByTurns || unmeasurable) {
    _cooldownCleanList.push(rawKey);
  } else {
    _cooldownBlockedSet.add(name);
    _cooldownRawKeyMap[name] = rawKey;
  }
}

// 0.6 活跃池计数与 Zero-Model-Clear 有效预约/手动推进解析（跳过已达成或已失效旧键，防挤占 2 人硬上限）
const _isFreshCandidate = (r) => !r.contracted && Math.abs(r.affection) < _cfg.freshMaxAffection;
const _curActiveCount = _activeEntries.length;
const _curExpeditionInPool = _activeEntries.filter((e) => e.type === '远征').length;
const _occupiedNormalCount = (_curActiveCount - _curExpeditionInPool) + _orphanRetireCount;
const _curPresentInPool = _activeEntries.filter((e) => e.present && e.type !== '远征').length;
const _curAbsentInPool = _activeEntries.filter((e) => !e.present && e.type !== '远征').length;
const _curAbsentFreshCount = _activeEntries.filter((e) => !e.present && e.type !== '远征' && _isFreshCandidate(e.rel)).length;
const _canTryNormalEnroll = _occupiedNormalCount < _cfg.maxSoftActive;
const _canTryExpeditionEnroll = _curExpeditionInPool < _effExpeditionQuota;

const _canReserveTrackFit = (rel, track) => {
  if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(rel.name)) return false;
  if (track === '远征') {
    return !rel.present && _canTryExpeditionEnroll;
  }
  if (rel.present) {
    return _curPresentInPool < _cfg.maxPresentQuota
      && (_curPresentInPool === 0 ? _canTryNormalEnroll : _occupiedNormalCount < _cfg.maxActive);
  }
  return _occupiedNormalCount < _cfg.maxActive && _curAbsentInPool < _cfg.maxAbsentQuota;
};

const _reserveMap = Object.create(null);
const _reserveEntries = [];
if (_configRaw['预约'] && typeof _configRaw['预约'] === 'object' && !Array.isArray(_configRaw['预约'])) {
  for (const [rawKey, rawTrack] of Object.entries(_configRaw['预约'])) {
    const name = _txt(rawKey).trim();
    const track = _txt(rawTrack).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _reserveMap[name]) continue;
    if (track !== '常规' && track !== '远征') continue;
    const rel = _relMap[name];
    if (_relRawTotal > 0 && !rel) continue;
    if (rel && (rel.muted || rel.upstreamRelease)) continue;
    const cur = _activeMap[name];
    if (cur && !cur.retiring) {
      const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
      if (alreadyOnTarget) continue;
    }
    _reserveMap[name] = track;
    _reserveEntries.push({ name, track });
    if (_reserveEntries.length >= _cfg.maxReserveChars) break;
  }
}

const _manualAdvanceMap = Object.create(null);
let _manualAdvanceCount = 0;
if (_configRaw['推进'] && typeof _configRaw['推进'] === 'object' && !Array.isArray(_configRaw['推进'])) {
  for (const [rawKey, rawTurn] of Object.entries(_configRaw['推进'])) {
    const name = _txt(rawKey).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _manualAdvanceMap[name] !== undefined) continue;
    const cur = _activeMap[name];
    if (!cur || cur.retiring || cur.muted || cur.present || cur.stage >= 4) continue;
    const turnText = _txt(rawTurn).trim();
    if (!/^\d+$/.test(turnText)) continue;
    const reqTurn = Number(turnText);
    if (!Number.isSafeInteger(reqTurn)) continue;
    // 防删楼/回档连推（_turnIndex <= reqTurn）及幂等自失效（lastTurn > reqTurn）
    if (_turnIndex <= reqTurn) continue;
    if (cur.lastTurn !== null && cur.lastTurn > reqTurn) continue;
    _manualAdvanceMap[name] = reqTurn;
    _manualAdvanceCount += 1;
    if (_manualAdvanceCount >= _cfg.maxManualAdvanceChars) break;
  }
}
