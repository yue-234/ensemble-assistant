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

// 2. 离场到期推进（天数 OR 跨日高密度回合双轨 + 无历法/倒退纯回合与双 null 自愈，单轮至多 2 节点；纯 JS 静态观望检测）
const _passiveStallRe = /观望|等待时机|按兵不动|静观其变|原地等待|暂缓|搁置|伺机|尚未动身|犹豫不决|徘徊|待定|无进展/;
const _concreteActRe = /已完成|已购|已签|已谈妥|已找到|已抵达|已交接|已修好|已制好|已启程|已递交|已筹齐|已成交|已获/;
const _isStatusStalled = (status) => {
  const s = _txt(status).trim();
  return !!s && _passiveStallRe.test(s) && !_concreteActRe.test(s);
};
const _resolveAdvanceMode = (e) => {
  if (!e.isClockUnusable && e.elapsed >= e.cycleDays) return 'day';
  if (!e.isClockUnusable && e.elapsed > 0 && e.lastDay !== _currentDay && e.turnsElapsed !== null && e.turnsElapsed >= e.cycleTurns) {
    return 'turn_early';
  }
  if (e.isClockUnusable && e.turnsElapsed !== null && e.turnsElapsed >= e.cycleTurns) return 'turn_only';
  if (e.isClockUnusable && e.turnsElapsed === null) return 'legacy_null';
  return '';
};
const _formatAdvanceSpan = (e, mode) => {
  if (mode === 'day') return `已过 ${e.elapsed} 天`;
  if (mode === 'turn_early') return `已过 ${e.elapsed} 天｜高密度回合提前触发（距上次推进 ${e.turnsElapsed} 轮），须按实际已过天数推进适度进展，勿超出实际时长尺度`;
  if (mode === 'turn_only') return `无可用日期｜距上次推进 ${e.turnsElapsed} 轮，按局部尺度推进一格`;
  return '旧档缺日期与轮次，按局部尺度推进一格并补齐轮次';
};
const _dueAdvanceList = _activeEntries
  .map((e) => {
    if (e.retiring || e.muted || e.present || e.stage >= 4) return null;
    const advanceMode = _resolveAdvanceMode(e);
    if (!advanceMode) return null;
    const dayRatio = (!e.isClockUnusable && e.elapsed > 0) ? (e.elapsed / e.cycleDays) : 0;
    const turnRatio = e.turnsElapsed !== null ? (e.turnsElapsed / e.cycleTurns) : 0;
    return {
      ...e,
      advanceMode,
      sortRatio: Math.max(dayRatio, turnRatio),
      spanText: _formatAdvanceSpan(e, advanceMode),
    };
  })
  .filter(Boolean)
  .sort((a, b) => {
    if (b.sortRatio !== a.sortRatio) return b.sortRatio - a.sortRatio;
    const aEl = a.isClockUnusable ? -1 : a.elapsed;
    const bEl = b.isClockUnusable ? -1 : b.elapsed;
    if (bEl !== aEl) return bEl - aEl;
    const aTurns = a.turnsElapsed === null ? -1 : a.turnsElapsed;
    const bTurns = b.turnsElapsed === null ? -1 : b.turnsElapsed;
    if (bTurns !== aTurns) return bTurns - aTurns;
    return a.rel.orderIdx - b.rel.orderIdx;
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

// 5. 7 人常规池 + 8 席软溢位保护、独立 1 席远征与满池精准腾挪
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
const _curExpeditionInPool = _activeEntries.filter((e) => e.type === '远征').length;
const _occupiedNormalCount = (_curActiveCount - _curExpeditionInPool) + _orphanRetireCount;
const _curPresentInPool = _activeEntries.filter((e) => e.present && e.type !== '远征').length;
const _curAbsentInPool = _activeEntries.filter((e) => !e.present && e.type !== '远征').length;
const _curAbsentFreshCount = _activeEntries.filter((e) => !e.present && e.type !== '远征' && _isFreshCandidate(e.rel)).length;
const _isHeavyUpdateTurn = _dueAdvanceList.length >= _cfg.maxAdvancePerTurn && _retireList.length >= 1;

const _sortExpeditionCandidate = (a, b) => {
  if (a.contracted !== b.contracted) return a.contracted ? -1 : 1;
  if (a.isStoryExpedition !== b.isStoryExpedition) return a.isStoryExpedition ? -1 : 1;
  const aBoosted = a.recentBoostRank < Infinity;
  const bBoosted = b.recentBoostRank < Infinity;
  if (aBoosted !== bBoosted) return aBoosted ? -1 : 1;
  if (aBoosted && a.recentBoostRank !== b.recentBoostRank) {
    return a.recentBoostRank - b.recentBoostRank;
  }
  const absDiff = Math.abs(b.affection) - Math.abs(a.affection);
  if (absDiff !== 0) return absDiff;
  if (a.hasBg !== b.hasBg) return a.hasBg ? -1 : 1;
  return _rotatedOrder(a.orderIdx) - _rotatedOrder(b.orderIdx);
};

// 外层抽离候补构建与防过客门（供正常入池、远征席与满池腾挪共同消费，惰性缓存）
const _isStoryPostCloseBlocked = (r) => r.postCloseQuiet
  && !(r.storyLatestArc && r.storyLatestArc.id && !r.storyLatestArc.inAfterglow && _consumedStorySet.has(r.storyLatestArc.id));
let _enrollCandCache = null;
const _getEnrollCandidates = () => {
  if (_enrollCandCache) return _enrollCandCache;
  const requirePresentGate = _occupiedNormalCount > 0 || _hasCooldownObj;
  const baseEligible = _relList
    .filter((r) => !_activeMap[r.name]
      && !r.muted
      && !_isStoryPostCloseBlocked(r)
      && !_imprintMap[r.name]
      && !_unfreezeCandNameSet.has(r.name)
      && !_cooldownBlockedSet.has(r.name)
      && !_retireNameSet.has(r.name));
  const mapMention = (r) => {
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
  };
  const poolCands = baseEligible
    .filter((r) => !_storyFrozenSet.has(r.name))
    .map(mapMention);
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
  // 独立 1 席远征候选：放行未满 3 季且已过静默期的《任务助手》已完结独行主角，以及自家契约或非明显定居的高好感/强宿敌角色
  const expeditionCands = baseEligible
    .filter((r) => {
      if (r.present) return false;
      const isStoryHero = _storyFrozenSet.has(r.name);
      if (isStoryHero) return Boolean(r.storyLatestArc && !r.storyLatestArc.storyRetired);
      if (r.contracted) return true;
      if (r.suggestType === '定居') return false;
      return r.affection >= _cfg.expeditionMinAffection
        || (r.affection <= -_cfg.expeditionMinAffection && r.hasBg);
    })
    .map((r) => ({
      ...mapMention(r),
      isStoryExpedition: _storyFrozenSet.has(r.name),
    }))
    .sort(_sortExpeditionCandidate);
  _enrollCandCache = { presentCands, absentCands, expeditionCands };
  return _enrollCandCache;
};

const _canTryNormalEnroll = _occupiedNormalCount < _cfg.maxSoftActive;
const _canTryExpeditionEnroll = _curExpeditionInPool < _cfg.maxExpeditionQuota;
if (!_mainEventActive && !_isHeavyUpdateTurn && (_canTryNormalEnroll || _canTryExpeditionEnroll)) {
  const { presentCands, absentCands, expeditionCands } = _getEnrollCandidates();
  const canEnrollPresent1 = _canTryNormalEnroll
    && !_inPresentTeamGap
    && presentCands.length > 0
    && _curPresentInPool === 0;
  const canEnrollPresent2 = _occupiedNormalCount < _cfg.maxActive
    && !_inPresentTeamGap
    && presentCands.length > 0
    && _curPresentInPool >= 1
    && _curPresentInPool < _cfg.maxPresentQuota;
  const canEnrollAbsent = _occupiedNormalCount < _cfg.maxActive
    && absentCands.length > 0
    && _curAbsentInPool < _cfg.maxAbsentQuota;
  const canEnrollExpedition = _canTryExpeditionEnroll && expeditionCands.length > 0;

  const _isSelfExpeditionEligible = (r) => Boolean(
    r
    && !r.present
    && !_storyFrozenSet.has(r.name)
    && (
      r.contracted
      || (r.suggestType !== '定居' && (
        r.affection >= _cfg.expeditionMinAffection
        || (r.affection <= -_cfg.expeditionMinAffection && r.hasBg)
      ))
    ),
  );

  const pickAbsentCand = () => {
    if (!absentCands.length) return { cand: null, fromFreshReserve: false };
    const missingFresh = _cfg.absentFreshReserve - _curAbsentFreshCount;
    const remainingAbsentSlots = _cfg.maxAbsentQuota - _curAbsentInPool;
    const needFreshReserve = missingFresh > 0 && remainingAbsentSlots <= missingFresh;
    if (needFreshReserve) {
      const freshPool = absentCands.filter((r) => _isFreshCandidate(r) && r.passesPasserbyGate);
      if (freshPool.length > 0) return { cand: freshPool[0], fromFreshReserve: true };
    }
    return { cand: absentCands[0], fromFreshReserve: false };
  };

  let picked = null;
  let pickedAsExpedition = false;
  // 优先级：在场保底 0→1 > 常规离场 0→5（选中自家远征级核心且远征席空闲时直接升格为独立远征席，保近期提及与保底席优先权）> 独立远征补位（承接满 5 席外核心、强宿敌与已完结剧情主角）> 在场弹性 1→2
  if (canEnrollPresent1) {
    picked = presentCands[0];
  } else if (canEnrollAbsent) {
    const absPick = pickAbsentCand();
    picked = absPick.cand;
    if (picked && _canTryExpeditionEnroll && !absPick.fromFreshReserve && _isSelfExpeditionEligible(picked)) {
      pickedAsExpedition = true;
    }
  } else if (canEnrollExpedition) {
    picked = expeditionCands[0];
    pickedAsExpedition = true;
  } else if (canEnrollPresent2) {
    picked = presentCands[0];
  }

  if (picked) {
    const suggestLoc = picked.present ? _worldLoc : picked.firstAssetLoc;
    const hasUnconsumedStoryArc = Boolean(
      pickedAsExpedition
      && picked.storyLatestArc
      && picked.storyLatestArc.id
      && !_consumedStorySet.has(picked.storyLatestArc.id),
    );
    if (hasUnconsumedStoryArc) {
      _piggybackConsumeIds.push(picked.storyLatestArc.id);
    }
    _newEnrollList.push({
      name: picked.name,
      present: picked.present,
      isExpedition: pickedAsExpedition,
      suggestType: pickedAsExpedition ? '远征' : picked.suggestType,
      suggestLoc,
      identity: picked.identity,
      hiddenBrief: _buildHiddenBrief(picked),
      storyArcId: hasUnconsumedStoryArc ? picked.storyLatestArc.id : '',
      storySummary: hasUnconsumedStoryArc && picked.storyLatestArc.ending
        ? (picked.storyLatestArc.title ? `「${picked.storyLatestArc.title}」${picked.storyLatestArc.ending}` : picked.storyLatestArc.ending)
        : '',
      sameLocPeers: picked.present ? [] : _getSameLocPeers(picked.name, suggestLoc),
    });
  }
}

// 5.5 满软上限精准无痛腾挪（仅按常规池计数，绝不踢远征席；仅 remove 1 名离场角色、绝不写冷却；新在场候补于下轮自然入池）
const _dueAdvanceNameSet = new Set(_dueAdvanceList.map((e) => e.name));
if (
  !_mainEventActive
  && !_inPresentTeamGap
  && _newEnrollList.length === 0
  && _retireList.length === 0
  && _dueAdvanceList.length < _cfg.maxAdvancePerTurn
  && _occupiedNormalCount >= _cfg.maxSoftActive
  && _curPresentInPool === 0
) {
  const { presentCands } = _getEnrollCandidates();
  if (presentCands.length > 0) {
    const evictBase = _activeEntries.filter(
      (e) => !e.present && !e.muted && e.type !== '远征' && !_dueAdvanceNameSet.has(e.name),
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
      evictTarget.retiring = true;
      _retireList.push(evictTarget.rawKey);
    }
  }
}

// 在场挂念与重逢/久别演化/战后喘息互斥（A4 + I-7 + I-8；在场 2 席下按 orderIdx 稳定无状态单人轮换，每轮只亮 1 人防刷屏）
const _presentKnownList = _activeEntries
  .filter((e) => !e.retiring && !e.muted && e.present && e.known)
  .sort((a, b) => a.rel.orderIdx - b.rel.orderIdx);
const _presentGoalBeatTarget = _presentKnownList.length > 0
  ? _presentKnownList[Math.floor(_beatSlot / _cfg.presentGoalBeatFactor) % _presentKnownList.length]
  : null;
const _showPresentGoalBeat = _showAmbientBeat
  && !_revealList.length
  && !_unfreezeList.length
  && !_showPostCombatBreather
  && !_bondIs100Active
  && (_beatSlot % _cfg.presentGoalBeatFactor === 0)
  && Boolean(_presentGoalBeatTarget);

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
// 严守 I-8 防并发铁律：同轮存在故事条件解冻（_hasUnfreezeStory）时跳过整数组搭车 Patch，避免与条件解冻 Patch 乱序覆盖；远征入池主角次轮仍受 _activeMap 保护并自动补记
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

// 仅在“新入池起念”或“离场推进”时输出演进风格与覆写通则；纯在场同步/纯退池/纯已获知/纯传闻轮保持极简瘦身
const _hasGenOrAdvance = _newEnrollList.length > 0 || _dueAdvanceList.length > 0;
const _hasOffstageWrite = _dueAdvanceList.length > 0 || _newEnrollList.some((c) => !c.present);
const _hasExpeditionWrite = _newEnrollList.some((c) => c.isExpedition) || _dueAdvanceList.some((c) => c.type === '远征');
const _hasPresentExpeditionSync = _presentSyncList.some((c) => c.type === '远征');
const _initPiggybackStoryIds = _needInitRoot
  ? _newEnrollList
    .filter((c) => c.isExpedition && c.storyArcId && !_consumedStorySet.has(c.storyArcId))
    .map((c) => c.storyArcId)
  : [];
