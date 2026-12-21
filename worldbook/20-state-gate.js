// === 20-state-gate.js：v0 核心 6 人共用池状态机与双条目门控 ===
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
const _hasActiveObj = !!(
  _hasRoot
  && Object.prototype.hasOwnProperty.call(_root, '活跃')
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
  const type = rawType === '流动' ? '流动' : '定居';
  const loc = _txt(rawRec['地点']).trim();
  const stageNum = Math.trunc(_num(rawRec['阶段']));
  const stage = stageNum > 4 ? 4 : (stageNum < 1 ? 1 : stageNum);
  const goal = _txt(rawRec['目标']).trim();
  const status = _txt(rawRec['现状']).trim();
  const lastDay = _normalizeDay(rawRec['上次推进日']);
  const known = !_isExplicitFalse(rawRec['已获知']);
  const elapsed = (_currentDay && lastDay) ? _diffDays(lastDay, _currentDay) : null;

  const cycleDays = type === '流动' ? _cfg.mobileCycleDays : _cfg.settledCycleDays;
  // 余数满 75% 周期即进 1 步（纯整数写法避免浮点误差：定居 7 天直推 +2，流动 3 天仍守 +1）
  const advanceSteps = (elapsed !== null && elapsed >= cycleDays)
    ? Math.max(1, Math.floor((elapsed * 4 + cycleDays) / (cycleDays * 4)))
    : 1;
  const nextStage = Math.min(4, stage + advanceSteps);

  const retireStaleDays = rel.contracted
    ? _cfg.contractedRetireStaleDays
    : (type === '流动' ? _cfg.mobileRetireStaleDays : _cfg.settledRetireStaleDays);
  const isUpstreamRelease = rel.upstreamRelease;
  const isNormalRetireDue = !rel.muted && stage >= 4 && (known || (elapsed !== null && elapsed >= retireStaleDays));
  const isRetireDue = isUpstreamRelease || isNormalRetireDue;
  const stalePresent = !rel.muted && !isRetireDue && rel.present && known && stage < 4
    && elapsed !== null && elapsed >= _cfg.presentStaleDays;
  const entry = {
    rawKey,
    name,
    rel,
    present: rel.present,
    muted: rel.muted,
    type,
    cycleDays,
    loc: loc || (rel.present ? _worldLoc : '未知地点'),
    stage,
    nextStage,
    goal,
    status,
    lastDay,
    known,
    elapsed,
    retiring: isRetireDue,
    stalePresent,
  };
  _activeMap[name] = entry;
  _activeEntries.push(entry);
  if (isRetireDue) {
    _retireList.push(rawKey);
    if (isNormalRetireDue) {
      _cooldownAddList.push(entry);
      if (!rel.present && !known && (rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection)) {
        _imprintRawCands.push(entry);
      }
    }
  }
}

// 0.5 退池冷却判定与惰性清理（离场维持天数或回合双轨；在场按天数且回合双达标+安全阀并计全队喘息期）
const _cooldownRetiringSet = new Set(_cooldownAddList.map((e) => e.name));
const _cooldownBlockedSet = new Set();
const _cooldownCleanList = [];
let _inPresentTeamGap = _cooldownAddList.some((e) => e.present);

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

// 0.8 I-8 休眠印记冷冻室与《任务助手》已完结虚拟冷冻 / 懒演化
const _buildUnfreezeSpanHint = (elapsed) => {
  if (elapsed === null || elapsed < 0) {
    return '距上次记档已过一段时日，按上下文体感适度呈现阶段性变化';
  }
  if (elapsed <= 20) {
    return `别后约 ${elapsed} 天，后续方向初见端倪，气质与处境延续临别印象`;
  }
  if (elapsed <= 180) {
    return `别后约 ${elapsed} 天，沿既定方向已有阶段性进展或经历波折，言行与处境呈现可感变化`;
  }
  return `别后约 ${elapsed} 天，允许沿既定方向产生显著的处境、身份或立场演变，须严格承接临别底色与现实经历`;
};

const _imprintMap = Object.create(null);
const _imprintEntries = [];
const _imprintCleanList = [];
for (const [rawKey, rawRec] of Object.entries(_imprintRaw)) {
  if (_unsafeKeys.has(rawKey)) continue;
  const name = _txt(rawKey).trim();
  const isDirtyKey = !name || rawKey !== name;
  const isInvalidRec = !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec);
  if (isDirtyKey || isInvalidRec) {
    _imprintCleanList.push(rawKey);
    continue;
  }
  const fact = _txt(rawRec['事']).trim();
  const direction = _txt(rawRec['向']).trim();
  if (!fact && !direction) {
    _imprintCleanList.push(rawKey);
    continue;
  }
  if (_activeMap[name] || (_relRawTotal > 0 && (!_relMap[name] || _relMap[name].upstreamRelease))) {
    _imprintCleanList.push(rawKey);
    continue;
  }
  const freezeDay = _normalizeDay(rawRec['日']);
  const freezeParsed = freezeDay ? _parseEraYmd(freezeDay) : null;
  const elapsed = (_currentDay && freezeDay) ? _diffDays(freezeDay, _currentDay) : null;
  const rel = _relMap[name] || null;
  const impEntry = {
    rawKey,
    name,
    rel,
    fact,
    direction,
    freezeDay,
    freezeOrd: freezeParsed ? freezeParsed.ord : null,
    elapsed,
  };
  _imprintMap[name] = impEntry;
  _imprintEntries.push(impEntry);
}

const _consumedStorySet = new Set();
const _cleanedConsumedStory = [];
let _consumedStoryNeedsSync = _consumedStoryPropExists && !_hasConsumedStoryArr;
if (_hasConsumedStoryArr) {
  for (const rawId of _consumedStoryRaw) {
    const id = _txt(rawId).trim();
    if (!id || _unsafeKeys.has(id) || _consumedStorySet.has(id)) {
      _consumedStoryNeedsSync = true;
      continue;
    }
    if (_hasStoryCompletedArr && !_storyCompletedIdSet.has(id)) {
      _consumedStoryNeedsSync = true;
      continue;
    }
    _consumedStorySet.add(id);
    _cleanedConsumedStory.push(id);
  }
}

const _storyFrozenSet = new Set();
const _piggybackConsumeIds = [];
const _unfreezeCands = [];

for (const imp of _imprintEntries) {
  if (imp.rel && imp.rel.present && !imp.rel.muted && !_activeMap[imp.name]) {
    _unfreezeCands.push({
      source: 'imprint',
      rawKey: imp.rawKey,
      name: imp.name,
      rel: imp.rel,
      fact: imp.fact,
      direction: imp.direction,
      elapsed: imp.elapsed,
      spanHint: _buildUnfreezeSpanHint(imp.elapsed),
      clearPatchObj: { op: 'remove', path: `/事件/群像助手/印记/${_escPtr(imp.rawKey)}` },
    });
  }
}

for (const r of _relList) {
  const arc = r.storyLatestArc;
  if (!arc || !arc.id || !arc.ending || _consumedStorySet.has(arc.id)) continue;
  if (_activeMap[r.name]) {
    _piggybackConsumeIds.push(arc.id);
    continue;
  }
  if (r.storyReunionOmenActive) {
    _piggybackConsumeIds.push(arc.id);
    continue;
  }
  if (_imprintMap[r.name]) continue;

  if (!r.present) {
    if (arc.days !== null || arc.hasClosedMsg) _storyFrozenSet.add(r.name);
    continue;
  }
  if (arc.inAfterglow) continue;
  const reachedSpan = arc.days !== null
    ? (arc.days >= _cfg.storyUnfreezeMinDays)
    : (arc.hasClosedMsg && arc.msgDelta >= _cfg.recentMentionWindow);
  const withinShortSpan = arc.days !== null
    ? (arc.days < _cfg.storyUnfreezeMinDays)
    : (arc.hasClosedMsg && arc.msgDelta < _cfg.recentMentionWindow);
  if (reachedSpan) {
    if (!r.muted) {
      _unfreezeCands.push({
        source: 'story',
        arcId: arc.id,
        name: r.name,
        rel: r,
        summary: arc.title ? `「${arc.title}」${arc.ending}` : arc.ending,
        storyRetired: arc.storyRetired,
        elapsed: arc.days,
        spanHint: _buildUnfreezeSpanHint(arc.days),
        clearPatchObj: null,
      });
    }
  } else if (withinShortSpan) {
    _piggybackConsumeIds.push(arc.id);
  }
}

const _sortUnfreezeCand = (a, b) => {
  if (a.source !== b.source) return a.source === 'imprint' ? -1 : 1;
  if (a.rel.contracted !== b.rel.contracted) return a.rel.contracted ? -1 : 1;
  const aAbs = Math.abs(a.rel.affection);
  const bAbs = Math.abs(b.rel.affection);
  if (aAbs !== bAbs) return bAbs - aAbs;
  const aEl = a.elapsed === null ? -1 : a.elapsed;
  const bEl = b.elapsed === null ? -1 : b.elapsed;
  if (aEl !== bEl) return bEl - aEl;
  return a.rel.orderIdx - b.rel.orderIdx;
};
const _unfreezeCandNameSet = new Set(_unfreezeCands.map((u) => u.name));
const _unfreezeList = _unfreezeCands.sort(_sortUnfreezeCand).slice(0, _cfg.maxUnfreezePerTurn);
const _unfreezeNameSet = new Set(_unfreezeList.map((u) => u.name));
const _unfreezeImprintNameSet = new Set(_unfreezeList.filter((u) => u.source === 'imprint').map((u) => u.name));
const _hasUnfreezeStory = _unfreezeList.some((u) => u.source === 'story');
// 同角色兼有本地印记与有效已完结篇章时，印记解冻轮顺带消音旧篇章，防止次轮连环触发二次久别演化
for (const impName of _unfreezeImprintNameSet) {
  const impRel = _relMap[impName];
  const impArc = impRel ? impRel.storyLatestArc : null;
  if (impArc && impArc.id && impArc.ending && !_consumedStorySet.has(impArc.id)) {
    _piggybackConsumeIds.push(impArc.id);
  }
}

// 本地 印记 入柜限流、满载淘汰与空壳清理（仅计有效未清理条目）
const _validImprintCount = _imprintEntries.length;
const _imprintAddLimit = (!_hasImprintObj || _validImprintCount >= _cfg.maxImprints)
  ? 1
  : Math.min(2, _cfg.maxImprints - _validImprintCount);
const _imprintAddCands = _imprintRawCands
  .slice()
  .sort((a, b) => {
    if (a.rel.contracted !== b.rel.contracted) return a.rel.contracted ? -1 : 1;
    const absDiff = Math.abs(b.rel.affection) - Math.abs(a.rel.affection);
    if (absDiff !== 0) return absDiff;
    const elDiff = (b.elapsed ?? -1) - (a.elapsed ?? -1);
    if (elDiff !== 0) return elDiff;
    return a.rel.orderIdx - b.rel.orderIdx;
  })
  .slice(0, _imprintAddLimit)
  .map((c) => {
    const valObj = {
      事: '<≤20字阶段4落定核心结果>',
      向: '<≤18字后续去向或未竟方向>',
      日: c.lastDay || '',
    };
    const patchObj = !_hasImprintObj
      ? { op: _imprintPropExists ? 'replace' : 'insert', path: '/事件/群像助手/印记', value: { [c.name]: valObj } }
      : {
        op: Object.prototype.hasOwnProperty.call(_imprintRaw, c.name) ? 'replace' : 'insert',
        path: `/事件/群像助手/印记/${_escPtr(c.name)}`,
        value: valObj,
      };
    return {
      name: c.name,
      goal: c.goal,
      status: c.status,
      freezeDay: c.lastDay || '',
      patchObj,
    };
  });
const _imprintAddNameSet = new Set(_imprintAddCands.map((c) => c.name));
// 若异常存档中同角色既在活跃退池入柜又残留旧印记，则本轮由 replace 覆写，绝不同轮发冲突 remove
for (let i = _imprintCleanList.length - 1; i >= 0; i -= 1) {
  if (_imprintAddNameSet.has(_imprintCleanList[i])) _imprintCleanList.splice(i, 1);
}
let _imprintEvictKey = '';
if (_hasImprintObj && _imprintAddCands.length > 0 && _validImprintCount >= _cfg.maxImprints) {
  const evictPool = _imprintEntries
    .filter((e) => !_unfreezeImprintNameSet.has(e.name) && !_imprintAddNameSet.has(e.name))
    .sort((a, b) => {
      const aCon = a.rel && a.rel.contracted ? 1 : 0;
      const bCon = b.rel && b.rel.contracted ? 1 : 0;
      if (aCon !== bCon) return aCon - bCon;
      const aAbs = a.rel ? Math.abs(a.rel.affection) : 0;
      const bAbs = b.rel ? Math.abs(b.rel.affection) : 0;
      if (aAbs !== bAbs) return aAbs - bAbs;
      const aOrd = a.freezeOrd === null ? -Infinity : a.freezeOrd;
      const bOrd = b.freezeOrd === null ? -Infinity : b.freezeOrd;
      if (aOrd !== bOrd) return aOrd - bOrd;
      return (a.rel ? a.rel.orderIdx : Infinity) - (b.rel ? b.rel.orderIdx : Infinity);
    });
  if (evictPool.length > 0) _imprintEvictKey = evictPool[0].rawKey;
}
const _imprintRemoveContainer = _imprintPropExists
  && _imprintAddCands.length === 0
  && _unfreezeImprintNameSet.size === 0
  && (!_hasImprintObj || _validImprintCount === 0);

// 1. 重逢自然展露（在场 && 未获知，立即触发，不吃楼层冷却；与 I-8 久别重逢共享前台总上限 2 人防回城扎堆报幕）
const _sortRevealEntry = (a, b) => {
  if (a.rel.contracted !== b.rel.contracted) return a.rel.contracted ? -1 : 1;
  const aAbs = Math.abs(a.rel.affection);
  const bAbs = Math.abs(b.rel.affection);
  const aHigh = aAbs >= 20;
  const bHigh = bAbs >= 20;
  if (aHigh !== bHigh) return aHigh ? -1 : 1;
  if (aAbs !== bAbs) return bAbs - aAbs;
  if (a.stage !== b.stage) return b.stage - a.stage;
  return a.rel.orderIdx - b.rel.orderIdx;
};
const _revealQuota = Math.max(0, _cfg.maxRevealPerTurn - _unfreezeList.length);
const _revealList = _activeEntries
  .filter((e) => !e.retiring && !e.muted && e.present && !e.known)
  .sort(_sortRevealEntry)
  .slice(0, _revealQuota);
const _revealNameSet = new Set(_revealList.map((e) => e.name));
const _conditionalRevealList = _revealList;

const _regionSuffixRe = /(?:[境域国洲州陆省邦领郡区]|[东南西北中]部)$/;
const _ownerlessLocSet = new Set([
  '未知地点', '房间', '屋内', '室内', '室外', '屋外', '路上', '路边', '走廊',
  '门口', '附近', '这里', '那里', '原处', '某处', '外面', '里面', '街上', '街道',
  '大厅', '大堂',
]);
const _locPosSuffixRe = /(?:门口|门外|门前|里面|内部|附近|大厅|大堂|一楼|二楼|三楼|室内|室外|楼上|楼下)$/;
const _stripLocPosSuffix = (seg) => {
  let cur = seg;
  for (let i = 0; i < 3; i += 1) {
    const trimmed = cur.replace(_locPosSuffixRe, '');
    if (trimmed === cur || trimmed.length < 2 || _ownerlessLocSet.has(trimmed)) break;
    cur = trimmed;
  }
  return cur;
};
const _normalizeMainLoc = (rawLoc) => {
  const s = _txt(rawLoc).trim();
  if (!s || _ownerlessLocSet.has(s)) return '';
  const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  if (!parts.length || _ownerlessLocSet.has(parts[0])) return '';
  if (parts.length >= 2 && _regionSuffixRe.test(parts[0])) {
    if (_ownerlessLocSet.has(parts[1])) return '';
    if (parts.length >= 3 && _regionSuffixRe.test(parts[1])) {
      if (_ownerlessLocSet.has(parts[2])) return '';
      const leaf = _stripLocPosSuffix(parts[2]);
      return _ownerlessLocSet.has(leaf) ? '' : `${parts[0]}·${parts[1]}·${leaf}`;
    }
    const mid = _stripLocPosSuffix(parts[1]);
    return _ownerlessLocSet.has(mid) ? '' : `${parts[0]}·${mid}`;
  }
  const core = _stripLocPosSuffix(parts[0]);
  if (_ownerlessLocSet.has(core)) return '';
  return core.length >= 2 ? core : s;
};
const _getSameLocPeers = (selfName, loc) => {
  const normLoc = _normalizeMainLoc(loc);
  if (!normLoc) return [];
  const peers = [];
  for (const e of _activeEntries) {
    if (e.retiring || e.muted || e.present || e.name === selfName) continue;
    const peerNorm = _normalizeMainLoc(e.loc);
    if (!peerNorm || peerNorm !== normLoc) continue;
    peers.push(e.goal ? `${e.name}（${e.goal}）` : e.name);
    if (peers.length >= _cfg.sameLocMaxPeers) break;
  }
  return peers;
};

// 2. 离场到期推进（流动满 2 天 / 定居满 4 天，单轮至多 2 节点；纯 JS 静态观望检测）
const _passiveStallRe = /观望|等待时机|按兵不动|静观其变|原地等待|暂缓|搁置|伺机|尚未动身|犹豫不决|徘徊|待定|无进展/;
const _concreteActRe = /已完成|已购|已签|已谈妥|已找到|已抵达|已交接|已修好|已制好|已启程|已递交|已筹齐|已成交|已获/;
const _isStatusStalled = (status) => {
  const s = _txt(status).trim();
  return !!s && _passiveStallRe.test(s) && !_concreteActRe.test(s);
};
const _dueAdvanceList = _activeEntries
  .filter((e) => {
    if (e.retiring || e.muted || e.present || e.stage >= 4) return false;
    if (e.elapsed === null) return false;
    return e.elapsed >= e.cycleDays;
  })
  .sort((a, b) => {
    const ratioDiff = (b.elapsed / b.cycleDays) - (a.elapsed / a.cycleDays);
    if (ratioDiff !== 0) return ratioDiff;
    return b.elapsed - a.elapsed;
  })
  .slice(0, _cfg.maxAdvancePerTurn)
  .map((e) => ({
    ...e,
    sameLocPeers: _getSameLocPeers(e.name, e.loc),
    stalled: _isStatusStalled(e.status),
  }));

function _matchShortSegment(text, seg, minCjkLen, minLatinLen) {
  if (!seg) return false;
  if (/^[A-Za-z0-9]+$/.test(seg)) {
    if (seg.length < minLatinLen) return false;
    let idx = text.indexOf(seg);
    while (idx !== -1) {
      const before = idx > 0 ? text[idx - 1] : '';
      const after = idx + seg.length < text.length ? text[idx + seg.length] : '';
      if (!/[A-Za-z0-9]/.test(before) && !/[A-Za-z0-9]/.test(after)) return true;
      idx = text.indexOf(seg, idx + 1);
    }
    return false;
  }
  return seg.length >= minCjkLen && text.includes(seg);
}

const _genericShortParts = new Set([
  '老板', '老板娘', '店主', '掌柜', '店员', '伙计', '侍女', '女仆', '管家', '厨师',
  '守卫', '护卫', '卫兵', '士兵', '骑士', '冒险者', '佣兵', '旅人', '行商', '商队',
  '路人', '村民', '镇民', '居民', '学者', '法师', '牧师', '修女', '医师', '医生',
  '铁匠', '工匠', '学徒', '老人', '老者', '少女', '少年', '青年', '男子', '女子',
  '神秘', '酒馆', '旅店', '公会', '商会',
  'sir', 'lady', 'lord', 'king', 'queen', 'prince', 'princess', 'duke', 'count',
  'master', 'captain', 'chief', 'doctor', 'professor', 'sister', 'brother', 'father', 'mother', 'elder', 'guard',
]);

function _isNameMentioned(text, fullName, { minCjkShortLen = 2, minLatinShortLen = 3 } = {}) {
  if (!text || !fullName) return false;
  if (/^[A-Za-z0-9]+$/.test(fullName)) {
    if (_matchShortSegment(text, fullName, 1, 1)) return true;
  } else if (text.includes(fullName)) {
    return true;
  }
  const stripped = String(fullName).replace(/[（(][^）)]*[）)]/g, ' ').trim();
  if (stripped && stripped !== fullName && _matchShortSegment(text, stripped, minCjkShortLen, minLatinShortLen)) {
    return true;
  }
  const parts = stripped.split(/[·•・‧･.\s/\\-]+/).filter(Boolean);
  const shortPart = parts.find((p) => !_genericShortParts.has(p.toLowerCase())) || '';
  if (!shortPart || shortPart === fullName) return false;
  return _matchShortSegment(text, shortPart, minCjkShortLen, minLatinShortLen);
}

// 3. 楼层节拍（按全部玩家消息数计算回合，兼容记忆插件隐藏旧楼层，并确保首 roll 与 Swipe 重 roll 100% 一致）
const _eligiblePresentList = _relList.filter((r) => r.present && !r.muted);
const _presentCount = _eligiblePresentList.length;
const _beatHit = _turnIndex > 0 && ((_turnIndex - 1) % _cfg.ambientBeatInterval === 0);
const _beatSlot = _turnIndex > 0 ? Math.floor((_turnIndex - 1) / _cfg.ambientBeatInterval) : 0;
const _showAmbientBeat = _presentCount > 0 && _beatHit;
const _showPostCombatBreather = _postCombatSettleHit && _presentCount > 0;

// 4. 在场目标按需同步（冻结后台走表；并做降频控制：未获知角色仅本轮进入重逢展露时方放行，已获知角色在非战后喘息的节拍轮或末条用户消息点名时同步）
const _presentSyncList = _activeEntries.filter((e) => {
  if (e.retiring || e.muted || !e.present || e.stage >= 4) return false;
  if (!e.known) return _revealNameSet.has(e.name);
  return (_beatHit && !_showPostCombatBreather) || _isNameMentioned(_lastMsgRaw, e.name);
});

// 5. 6 人共用池 + 7 席软溢位保护与满池精准腾挪
const _recentBuckets = (() => {
  const buckets = [];
  for (const msg of _recentVisibleMsgs) {
    if (msg.isUser || buckets.length === 0) {
      buckets.push([msg]);
    } else {
      buckets[buckets.length - 1].push(msg);
    }
  }
  return buckets;
})();

const _calcRecentMention = (name) => {
  if (!_recentVisibleMsgs.length) {
    return { strictRank: Infinity, strictCount: 0, looseAiRank: Infinity, looseAiCount: 0, presentBucketCount: 0 };
  }
  let strictRank = Infinity;
  let strictCount = 0;
  let looseAiRank = Infinity;
  let looseAiCount = 0;
  for (let i = _recentVisibleMsgs.length - 1; i >= 0; i -= 1) {
    const msg = _recentVisibleMsgs[i];
    const dist = _recentVisibleMsgs.length - 1 - i;
    if (msg.isUser) {
      if (_isNameMentioned(msg.text, name, { minCjkShortLen: 2, minLatinShortLen: 3 })) {
        if (strictRank === Infinity) strictRank = dist;
        strictCount += 1;
      }
    } else if (_isNameMentioned(msg.text, name, { minCjkShortLen: 3, minLatinShortLen: 4 })) {
      if (strictRank === Infinity) strictRank = dist;
      strictCount += 1;
    } else if (_isNameMentioned(msg.text, name, { minCjkShortLen: 2, minLatinShortLen: 3 })) {
      if (looseAiRank === Infinity) looseAiRank = dist;
      looseAiCount += 1;
    }
  }
  let presentBucketCount = 0;
  for (const bucket of _recentBuckets) {
    for (const msg of bucket) {
      if (_isNameMentioned(msg.text, name, { minCjkShortLen: 2, minLatinShortLen: 3 })) {
        presentBucketCount += 1;
        break;
      }
    }
  }
  return { strictRank, strictCount, looseAiRank, looseAiCount, presentBucketCount };
};
const _relTotal = _relList.length || 1;
const _tieRotation = Math.floor(_turnIndex / 6) % _relTotal;
const _rotatedOrder = (idx) => (idx - _tieRotation + _relTotal) % _relTotal;
const _isFreshCandidate = (r) => !r.contracted && Math.abs(r.affection) < _cfg.freshMaxAffection;

const _sortCandidate = (a, b) => {
  if (a.contracted !== b.contracted) return a.contracted ? -1 : 1;
  if (a.passesPasserbyGate !== b.passesPasserbyGate) return a.passesPasserbyGate ? -1 : 1;
  const aBoosted = a.recentBoostRank < Infinity;
  const bBoosted = b.recentBoostRank < Infinity;
  if (aBoosted !== bBoosted) return aBoosted ? -1 : 1;
  if (aBoosted && a.recentBoostRank !== b.recentBoostRank) {
    return a.recentBoostRank - b.recentBoostRank;
  }
  const aHigh = a.affection >= 20;
  const bHigh = b.affection >= 20;
  if (aHigh !== bHigh) return aHigh ? -1 : 1;
  if (a.affection !== b.affection) return b.affection - a.affection;
  if (a.hasBg !== b.hasBg) return a.hasBg ? -1 : 1;
  return _rotatedOrder(a.orderIdx) - _rotatedOrder(b.orderIdx);
};

const _newEnrollList = [];
const _curActiveCount = _activeEntries.length;
const _occupiedSlotCount = _curActiveCount + _orphanRetireCount;
const _curPresentInPool = _activeEntries.filter((e) => e.present).length;
const _curAbsentInPool = _curActiveCount - _curPresentInPool;
const _curAbsentFreshCount = _activeEntries.filter((e) => !e.present && _isFreshCandidate(e.rel)).length;
const _isHeavyUpdateTurn = _dueAdvanceList.length >= _cfg.maxAdvancePerTurn && _retireList.length >= 1;

// 外层抽离候补构建与防过客门（供正常入池与满 7 席腾挪共同消费，惰性缓存）
const _isStoryPostCloseBlocked = (r) => r.postCloseQuiet
  && !(r.storyLatestArc && r.storyLatestArc.id && !r.storyLatestArc.inAfterglow && _consumedStorySet.has(r.storyLatestArc.id));
let _enrollCandCache = null;
const _getEnrollCandidates = () => {
  if (_enrollCandCache) return _enrollCandCache;
  const requirePresentGate = _occupiedSlotCount > 0 || _hasCooldownObj;
  const poolCands = _relList
    .filter((r) => !_activeMap[r.name]
      && !r.muted
      && !_isStoryPostCloseBlocked(r)
      && !_imprintMap[r.name]
      && !_storyFrozenSet.has(r.name)
      && !_unfreezeCandNameSet.has(r.name)
      && !_cooldownBlockedSet.has(r.name)
      && !_retireNameSet.has(r.name))
    .map((r) => {
      const m = _calcRecentMention(r.name);
      const passesPresentGate = r.contracted
        || r.affection >= _cfg.presentPasserbyAffection
        || m.presentBucketCount >= _cfg.presentPasserbyTurns;
      const passesAbsentGate = r.contracted || r.hasBg || r.affection >= 5 || m.strictCount >= 2;
      const passesPasserbyGate = r.present ? passesPresentGate : passesAbsentGate;
      const mentionRank = passesPasserbyGate
        ? Math.min(m.strictRank, (m.strictCount + m.looseAiCount) >= 2 ? m.looseAiRank : Infinity)
        : Infinity;
      return {
        ...r,
        passesPasserbyGate,
        recentBoostRank: mentionRank,
      };
    });
  const presentCandsRaw = poolCands.filter((r) => r.present).sort(_sortCandidate);
  const presentCands = requirePresentGate
    ? presentCandsRaw.filter((r) => r.passesPasserbyGate)
    : presentCandsRaw;
  const absentCandsRaw = poolCands
    .filter((r) => !r.present && (r.contracted || r.affection >= _cfg.absentMinAffection))
    .sort(_sortCandidate);
  const absentCands = _curAbsentInPool >= 2
    ? absentCandsRaw.filter((r) => r.passesPasserbyGate)
    : absentCandsRaw;
  _enrollCandCache = { presentCands, absentCands };
  return _enrollCandCache;
};

if (!_mainEventActive && !_isHeavyUpdateTurn && _occupiedSlotCount < _cfg.maxSoftActive) {
  const { presentCands, absentCands } = _getEnrollCandidates();
  const canUseBasePresent = _curPresentInPool < _cfg.maxPresentQuota;
  const canBorrowPresent = _occupiedSlotCount < _cfg.maxActive
    && absentCands.length === 0
    && _curPresentInPool < _cfg.maxPresentBorrowQuota;
  const canEnrollPresent = !_inPresentTeamGap
    && presentCands.length > 0
    && (canUseBasePresent || canBorrowPresent);
  const canEnrollAbsent = _occupiedSlotCount < _cfg.maxActive
    && absentCands.length > 0
    && _curAbsentInPool < _cfg.maxAbsentQuota;

  const pickAbsentCand = () => {
    if (!absentCands.length) return null;
    const missingFresh = _cfg.absentFreshReserve - _curAbsentFreshCount;
    const remainingAbsentSlots = _cfg.maxAbsentQuota - _curAbsentInPool;
    const needFreshReserve = missingFresh > 0 && remainingAbsentSlots <= missingFresh;
    if (needFreshReserve) {
      const freshPool = absentCands.filter((r) => _isFreshCandidate(r) && r.passesPasserbyGate);
      if (freshPool.length > 0) return freshPool[0];
    }
    return absentCands[0];
  };

  let picked = null;
  if (canEnrollPresent && canEnrollAbsent) {
    // 两侧皆可补时平衡填充；人数相同时优先让身边角色先活起来
    picked = _curPresentInPool <= _curAbsentInPool ? presentCands[0] : pickAbsentCand();
  } else if (canEnrollPresent) {
    picked = presentCands[0];
  } else if (canEnrollAbsent) {
    picked = pickAbsentCand();
  }

  if (picked) {
    const suggestLoc = picked.present ? _worldLoc : picked.firstAssetLoc;
    _newEnrollList.push({
      name: picked.name,
      present: picked.present,
      suggestType: picked.suggestType,
      suggestLoc,
      identity: picked.identity,
      hiddenBrief: _buildHiddenBrief(picked),
      sameLocPeers: picked.present ? [] : _getSameLocPeers(picked.name, suggestLoc),
    });
  }
}

// 5.5 满 7 席精准无痛腾挪（仅 remove 1 名离场角色、绝不写冷却；新在场候补于下轮自然入池）
const _dueAdvanceNameSet = new Set(_dueAdvanceList.map((e) => e.name));
if (
  !_mainEventActive
  && !_inPresentTeamGap
  && _newEnrollList.length === 0
  && _retireList.length === 0
  && _dueAdvanceList.length < _cfg.maxAdvancePerTurn
  && _occupiedSlotCount >= _cfg.maxSoftActive
  && _curPresentInPool === 0
) {
  const { presentCands } = _getEnrollCandidates();
  if (presentCands.length > 0) {
    const evictBase = _activeEntries.filter(
      (e) => !e.present && !e.muted && !_dueAdvanceNameSet.has(e.name),
    );
    const tier1 = evictBase
      .filter((e) => e.stage === 1 && e.known && !e.rel.contracted && Math.abs(e.rel.affection) < _cfg.evictProtectAffection)
      .sort((a, b) => (Math.abs(a.rel.affection) - Math.abs(b.rel.affection))
        || ((a.elapsed ?? Infinity) - (b.elapsed ?? Infinity))
        || (a.rel.orderIdx - b.rel.orderIdx));
    const tier2 = evictBase
      .filter((e) => e.stage === 1 && !e.known && !e.rel.contracted && Math.abs(e.rel.affection) < _cfg.evictProtectAffection)
      .sort((a, b) => (Math.abs(a.rel.affection) - Math.abs(b.rel.affection))
        || ((a.elapsed ?? Infinity) - (b.elapsed ?? Infinity))
        || (b.rel.orderIdx - a.rel.orderIdx));
    const tier3 = evictBase
      .filter((e) => e.stage >= 4 && !e.rel.contracted)
      .sort((a, b) => (Math.abs(a.rel.affection) - Math.abs(b.rel.affection))
        || ((b.elapsed ?? -1) - (a.elapsed ?? -1))
        || (a.rel.orderIdx - b.rel.orderIdx));
    const evictTarget = tier1[0] || tier2[0] || tier3[0] || null;
    if (evictTarget) {
      _retireList.push(evictTarget.rawKey);
    }
  }
}

// 在场挂念与重逢/久别演化/战后喘息互斥（A4 + I-7 + I-8）
const _presentKnownList = _activeEntries.filter((e) => !e.retiring && !e.muted && e.present && e.known);
const _showPresentGoalBeat = _showAmbientBeat
  && !_revealList.length
  && !_unfreezeList.length
  && !_showPostCombatBreather
  && !_bondIs100Active
  && (_beatSlot % _cfg.presentGoalBeatFactor === 0)
  && _presentKnownList.length > 0;

// 6. 双条目真 +0 Token 门控、已解冻篇章防并发 Patch 与按需瘦身开关
const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
for (const u of _unfreezeList) {
  if (u.source !== 'story') continue;
  if (_needInitRoot) {
    if (_newEnrollList.length === 0) {
      u.clearPatchObj = {
        op: 'insert',
        path: '/事件/群像助手',
        value: { 版本: 1, 活跃: {}, 已解冻篇章: [u.arcId] },
      };
    }
  } else if (!_hasConsumedStoryArr) {
    u.clearPatchObj = {
      op: _consumedStoryPropExists ? 'replace' : 'insert',
      path: '/事件/群像助手/已解冻篇章',
      value: [u.arcId],
    };
  } else {
    u.clearPatchObj = {
      op: 'insert',
      path: '/事件/群像助手/已解冻篇章/-',
      value: u.arcId,
    };
  }
}
const _nextConsumedStory = _cleanedConsumedStory.slice();
const _nextConsumedSeen = new Set(_nextConsumedStory);
for (const cid of _piggybackConsumeIds) {
  if (!_nextConsumedSeen.has(cid)) {
    _nextConsumedSeen.add(cid);
    _nextConsumedStory.push(cid);
  }
}
const _piggybackAdded = _nextConsumedStory.length !== _cleanedConsumedStory.length;
let _consumedStoryPiggybackPatch = null;
if (!_needInitRoot && !_hasUnfreezeStory && (_consumedStoryNeedsSync || _piggybackAdded)) {
  if (_nextConsumedStory.length === 0) {
    if (_consumedStoryPropExists) {
      _consumedStoryPiggybackPatch = { op: 'remove', path: '/事件/群像助手/已解冻篇章' };
    }
  } else {
    _consumedStoryPiggybackPatch = {
      op: _consumedStoryPropExists ? 'replace' : 'insert',
      path: '/事件/群像助手/已解冻篇章',
      value: _nextConsumedStory,
    };
  }
}

// 仅在“新入池起念”或“离场推进”时输出演进风格与覆写通则；纯在场同步/纯退池/纯已获知轮保持极简瘦身
const _hasGenOrAdvance = _newEnrollList.length > 0 || _dueAdvanceList.length > 0;
const _hasOffstageWrite = _dueAdvanceList.length > 0 || _newEnrollList.some((c) => !c.present);
const _hasPlotOutput = !_inCombat && !_storyClimaxQuiet && _emitPlot && (
  _revealList.length > 0
  || _unfreezeList.length > 0
  || _showAmbientBeat
  || _showPostCombatBreather
);
const _hasUpdateOutput = !_inCombat && !_storyClimaxQuiet && _emitUpdate && (
  _newEnrollList.length > 0
  || _dueAdvanceList.length > 0
  || _presentSyncList.length > 0
  || _conditionalRevealList.length > 0
  || _retireList.length > 0
  || _imprintAddCands.length > 0
  || _unfreezeList.length > 0
);
_%>
