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
  if (isDirtyKey || isInvalidRec) {
    _retireList.push(rawKey);
    if (!isDirtyKey && name) _retireNameSet.add(name);
    _orphanRetireCount += 1;
    continue;
  }

  const rel = _relMap[name] || null;
  if (!rel) {
    // 当原卡关系列表正常存在、而该活跃角色已被删除或标为 _隐藏 时，自动移出释出名额
    if (_relRawTotal > 0) {
      _retireList.push(rawKey);
      _orphanRetireCount += 1;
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
    // 远征角色在场重逢收束释槽时不写退池冷却，避免次轮误触发全队在场喘息锁死其他随行队友
    if (isNormalRetireDue && !(rel.present && type === '远征')) {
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
      if (!_isPresentWindowReached(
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
  }
}
