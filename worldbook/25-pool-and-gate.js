// 0.9 预约跨轨互斥集（常规 <-> 远征切轨时跳过同轮推进/展露/同步/挂念/传闻，防同路径双写）
const _reserveSwitchNameSet = new Set();
if (!_mainEventActive) {
  for (const { name, track } of _reserveEntries) {
    const cur = _activeMap[name];
    const rel = _relMap[name];
    if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(name) || _retireNameSet.has(name)) continue;
    if (!cur) {
      if (_canReserveTrackFit(rel, track)) break; // 首个可入池的是非活跃预约，本轮不会轮到后续跨轨
      continue;
    }
    if (cur.retiring) continue;
    const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
    if (alreadyOnTarget) continue;
    if (_canReserveTrackFit(rel, track)) {
      _reserveSwitchNameSet.add(name);
      break;
    }
  }
}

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
  .filter((e) => !e.retiring && !e.muted && !_blockedSet.has(e.name) && !_reserveSwitchNameSet.has(e.name) && e.present && !e.known)
  .sort(_sortRevealEntry)
  .slice(0, _revealQuota);
for (const e of _revealList) {
  // W2-1：领衔在 stage < 4 先返或双返且本槽无脏数据需无条件清理时，随本次重逢揭晓条件解除 同行 绑定
  if (e.stage < 4 && e.hasRawPeersProp && !e.needsUncondPeerClean) {
    e.unbindPeersOnReveal = true;
  }
}
const _revealNameSet = new Set(_revealList.map((e) => e.name));
const _conditionalRevealList = _revealList;

// RT3-1 & W2-2：同行者半路先返（!A.present && B.present），与领衔展露共享 maxRevealPerTurn = 2；
// 若父槽存在脏数据待无条件清理（needsUncondPeerClean），本轮临时抑制同行回队展露（不占名额）留待下轮干净再展露
const _peerRevealQuota = Math.max(0, _revealQuota - _revealList.length);
const _peerReturnRawCands = [];
if (_peerRevealQuota > 0) {
  for (const e of _activeEntries) {
    if (
      e.retiring
      || e.muted
      || e.present
      || e.needsUncondPeerClean
      || _blockedSet.has(e.name)
      || _reserveSwitchNameSet.has(e.name)
    ) continue;
    for (const p of e.peers) {
      if (!p.present || p.muted || _blockedSet.has(p.name)) continue;
      _peerReturnRawCands.push({ owner: e, peer: p });
    }
  }
}
_peerReturnRawCands.sort((a, b) => {
  if (a.peer.contracted !== b.peer.contracted) return a.peer.contracted ? -1 : 1;
  const aAbs = Math.abs(a.peer.affection);
  const bAbs = Math.abs(b.peer.affection);
  const aHigh = aAbs >= 20;
  const bHigh = bAbs >= 20;
  if (aHigh !== bHigh) return aHigh ? -1 : 1;
  if (aAbs !== bAbs) return bAbs - aAbs;
  if (a.owner.stage !== b.owner.stage) return b.owner.stage - a.owner.stage;
  return a.peer.orderIdx - b.peer.orderIdx;
});
const _peerReturnByOwner = Object.create(null);
const _peerReturnRevealList = [];
for (const item of _peerReturnRawCands.slice(0, _peerRevealQuota)) {
  const oName = item.owner.name;
  if (!_peerReturnByOwner[oName]) {
    _peerReturnByOwner[oName] = { owner: item.owner, pickedNames: [] };
    _peerReturnRevealList.push(_peerReturnByOwner[oName]);
  }
  _peerReturnByOwner[oName].pickedNames.push(item.peer.name);
}
for (const group of _peerReturnRevealList) {
  const pickedSet = new Set(group.pickedNames);
  const remainingPeerNames = group.owner.peerNames.filter((n) => !pickedSet.has(n));
  const peerPath = `/事件/群像助手/活跃/${_escPtr(group.owner.rawKey)}/同行`;
  group.ownerName = group.owner.name;
  group.loc = group.owner.loc;
  group.goal = group.owner.goal;
  group.status = group.owner.status;
  group.remainingPeerNames = remainingPeerNames;
  group.patchObj = remainingPeerNames.length > 0
    ? { op: 'replace', path: peerPath, value: remainingPeerNames }
    : { op: 'remove', path: peerPath };
}
const _peerReturnOwnerSet = new Set(_peerReturnRevealList.map((g) => g.ownerName));

const _getSameLocPeers = (selfName, loc) => {
  const normLoc = _normalizeMainLoc(loc);
  if (!normLoc) return [];
  const peers = [];
  for (const e of _activeEntries) {
    if (e.retiring || e.muted || e.present || e.name === selfName || _blockedSet.has(e.name)) continue;
    const peerNorm = _normalizeMainLoc(e.loc);
    if (!peerNorm || peerNorm !== normLoc) continue;
    const activePeers = e.peers.filter((p) => !p.present && !p.muted);
    const label = activePeers.length
      ? `${e.name}与${activePeers.map((p) => p.name).join('、')}`
      : e.name;
    peers.push(e.goal ? `${label}（${e.goal}）` : label);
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
const _isManualAdvanceActive = (e) => {
  const reqTurn = _manualAdvanceMap[e.name];
  if (reqTurn === undefined) return false;
  if (_turnIndex <= reqTurn) return false;
  // 幂等自失效：只要角色在手动推进回合之后已完成推进，即永久静默忽略，无需模型改动 /配置
  if (e.lastTurn !== null && e.lastTurn > reqTurn) return false;
  return true;
};
const _resolveAdvanceMode = (e, isManual) => {
  if (!e.isClockUnusable && e.elapsed >= e.cycleDays) return 'day';
  if (isManual) return 'manual';
  if (!e.isClockUnusable && e.elapsed > 0 && e.lastDay !== _currentDay && e.turnsElapsed !== null && e.turnsElapsed >= e.cycleTurns) {
    return 'turn_early';
  }
  if (e.isClockUnusable && e.turnsElapsed !== null && e.turnsElapsed >= e.cycleTurns) return 'turn_only';
  if (e.isClockUnusable && e.turnsElapsed === null) return 'legacy_null';
  return '';
};
const _formatAdvanceSpan = (e, mode) => {
  if (mode === 'day') return `已过 ${e.elapsed} 天`;
  if (mode === 'manual') {
    if (e.isClockUnusable) return '手动推进｜无可用日期，按局部尺度推进一格';
    if (e.elapsed === 0) return '手动推进｜同日局部尺度推进一格';
    return `手动推进｜已过 ${e.elapsed} 天，按实际已过天数与局部尺度推进一格`;
  }
  if (mode === 'turn_early') return `已过 ${e.elapsed} 天｜高密度回合提前触发（距上次推进 ${e.turnsElapsed} 轮），按实际已过天数适度推进`;
  if (mode === 'turn_only') return `无可用日期｜距上次推进 ${e.turnsElapsed} 轮，按局部尺度推进一格`;
  return '旧存档缺少日期与轮次，按局部尺度推进一格并补齐轮次';
};
const _dueAdvanceList = _activeEntries
  .map((e) => {
    if (e.retiring || e.muted || e.present || e.stage >= 4 || _blockedSet.has(e.name) || _reserveSwitchNameSet.has(e.name)) return null;
    const isManual = _isManualAdvanceActive(e);
    const advanceMode = _resolveAdvanceMode(e, isManual);
    if (!advanceMode) return null;
    const dayRatio = (!e.isClockUnusable && e.elapsed > 0) ? (e.elapsed / e.cycleDays) : 0;
    const turnRatio = e.turnsElapsed !== null ? (e.turnsElapsed / e.cycleTurns) : 0;
    return {
      ...e,
      isManualAdvance: isManual,
      advanceMode,
      nextStage: advanceMode === 'manual' ? Math.min(4, e.stage + 1) : e.nextStage,
      sortRatio: Math.max(dayRatio, turnRatio),
      spanText: _formatAdvanceSpan(e, advanceMode),
    };
  })
  .filter(Boolean)
  .sort((a, b) => {
    if (a.isManualAdvance !== b.isManualAdvance) return a.isManualAdvance ? -1 : 1;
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
    peerHiddenBriefs: _buildPeerHiddenBriefs(e.peers),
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
const _eligiblePresentList = _relList.filter(
  (r) => r.present && !r.muted && !_blockedSet.has(r.name) && !(_activeMap[r.name] && _activeMap[r.name].retiring),
);
const _presentCount = _eligiblePresentList.length;
// 纠偏 2：可分流人数仅排除《任务助手》在场余韵 inAfterglow，绝不排除星标 _lockedSet；
// 上限对齐单槽满编 1 + maxPeersPerSlot（3 人），且最多分走 _presentCount - 1 人防自动清空，同时不写死留守（允许 <user> 主动独行）
const _splittableCount = _eligiblePresentList.filter(
  (r) => !(r.storyLatestArc && r.storyLatestArc.inAfterglow),
).length;
const _maxSplit = _splittableCount > 0
  ? Math.min(1 + _cfg.maxPeersPerSlot, _splittableCount, Math.max(1, _presentCount - 1))
  : 0;
const _beatHit = _turnIndex > 0 && ((_turnIndex - 1) % _cfg.ambientBeatInterval === 0);
const _beatSlot = _turnIndex > 0 ? Math.floor((_turnIndex - 1) / _cfg.ambientBeatInterval) : 0;
const _showAmbientBeat = _presentCount > 0 && _beatHit;
const _showPostCombatBreather = _postCombatSettleHit && _presentCount > 0;

// 4. 在场目标按需同步（冻结后台走表；并做降频控制：未获知角色仅本轮进入重逢展露时方放行，已获知角色在非战后喘息的节拍轮或末条用户消息点名时同步）
const _presentSyncList = _activeEntries.filter((e) => {
  if (e.retiring || e.muted || !e.present || e.stage >= 4 || _blockedSet.has(e.name) || _reserveSwitchNameSet.has(e.name)) return false;
  if (!e.known) return _revealNameSet.has(e.name);
  return (_beatHit && !_showPostCombatBreather) || _isNameMentioned(_lastMsgRaw, e.name);
});

// 5. 7 人常规池 + 8 席软溢位保护、独立远征席（1~3 席）与满池精准腾挪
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
  const requirePresentGate = _occupiedNormalCount > 0 || _cooldownBlockedSet.size > 0;
  const baseEligible = _relList
    .filter((r) => !_activeMemberMap[r.name]
      && !r.muted
      && !_blockedSet.has(r.name)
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
  // 独立远征席（1~3 席）候选：放行未满 3 季且已过静默期的《任务助手》已完结独行主角，以及自家契约或非明显定居的高好感/强宿敌角色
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

const _isSelfExpeditionEligible = (r, minAff = _cfg.expeditionMinAffection) => Boolean(
  r
  && !r.present
  && !_storyFrozenSet.has(r.name)
  && (
    r.contracted
    || (r.suggestType !== '定居' && (
      r.affection >= minAff
      || (r.affection <= -minAff && r.hasBg)
    ))
  ),
);

const _onlySwitchInHeavy = _isHeavyUpdateTurn && _reserveSwitchNameSet.size > 0;
if (!_mainEventActive && (!_isHeavyUpdateTurn || _onlySwitchInHeavy) && (_canTryNormalEnroll || _canTryExpeditionEnroll || _canTryImprintRebirth)) {
  let picked = null;
  let pickedAsExpedition = false;
  let pickedByConfig = false;
  let replaceExisting = false;

  // 优先级 0：玩家手动【预约】（Zero-Model-Clear 按目标轨精确短路；在场约远征保留等待离场；穿透冷却/喘息/印记/剧情冷冻）
  for (const { name, track } of _reserveEntries) {
    if (_onlySwitchInHeavy && !_reserveSwitchNameSet.has(name)) continue;
    const rel = _relMap[name];
    if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(name) || _retireNameSet.has(name)) continue;
    const cur = _activeMap[name];
    if (cur) {
      if (cur.retiring) continue;
      const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
      if (alreadyOnTarget) continue;
      if (!_canReserveTrackFit(rel, track)) continue;
      picked = rel;
      pickedAsExpedition = track === '远征';
      pickedByConfig = true;
      replaceExisting = true;
      break;
    }
    if (!_canReserveTrackFit(rel, track)) continue;
    picked = rel;
    pickedAsExpedition = track === '远征';
    pickedByConfig = true;
    break;
  }

  // 优先级 0.5：玩家【锁定】自动续演（仅次于手动预约；绕过路人门/好感门/冷却/喘息/印记，仍严守上游礼让、杀青余韵与屏蔽）
  if (!picked && !_onlySwitchInHeavy && _lockedList.length > 0) {
    for (const name of _lockedList) {
      const rel = _relMap[name];
      if (!rel || _activeMemberMap[name] || rel.muted || rel.upstreamRelease || _blockedSet.has(name) || _retireNameSet.has(name)) continue;
      if (rel.storyLatestArc && rel.storyLatestArc.inAfterglow) continue;
      if (rel.present) {
        if (_canReserveTrackFit(rel, '常规')) {
          picked = rel;
          pickedAsExpedition = false;
          pickedByConfig = true;
          break;
        }
        continue;
      }
      const canLockNormalAbsent = _occupiedNormalCount < _cfg.maxActive && _curAbsentInPool < _cfg.maxAbsentQuota;
      const isLockExpCapable = _isSelfExpeditionEligible(rel)
        || (_storyFrozenSet.has(rel.name) && Boolean(rel.storyLatestArc && !rel.storyLatestArc.storyRetired));
      if (canLockNormalAbsent) {
        picked = rel;
        pickedAsExpedition = _canTryExpeditionEnroll && isLockExpCapable;
        pickedByConfig = true;
        break;
      }
      if (_canTryExpeditionEnroll && isLockExpCapable) {
        picked = rel;
        pickedAsExpedition = true;
        pickedByConfig = true;
        break;
      }
    }
  }

  // 优先级 1~4：自动入池（在场 0→1 > 远征多席预留剧情主角 > 常规离场 0→5 > 远征补位 > 在场 1→2）
  if (!picked && !_onlySwitchInHeavy) {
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
    const remainingExpSlots = Math.max(0, _effExpeditionQuota - _curExpeditionInPool);
    const storyExpCand = canEnrollExpedition
      ? (expeditionCands.find((r) => r.isStoryExpedition) || null)
      : null;
    // 远征扩容（2~3 席）且有剧情主角待位时，预留 1 席防常规核心升级把多个远征席抢光
    const reserveExpSlotForStory = _effExpeditionQuota > 1 && Boolean(storyExpCand);

    const pickAbsentCand = () => {
      if (!absentCands.length) return { cand: null, fromFreshReserve: false };
      const missingFresh = _cfg.absentFreshReserve - _curAbsentFreshCount;
      const remainingAbsentSlots = Math.max(0, _cfg.maxAbsentQuota - _curAbsentInPool);
      const needFreshReserve = missingFresh > 0 && remainingAbsentSlots <= missingFresh;
      if (needFreshReserve) {
        const freshPool = absentCands.filter((r) => _isFreshCandidate(r) && r.passesPasserbyGate);
        if (freshPool.length > 0) return { cand: freshPool[0], fromFreshReserve: true };
      }
      return { cand: absentCands[0], fromFreshReserve: false };
    };

    if (canEnrollPresent1) {
      picked = presentCands[0];
    } else if (reserveExpSlotForStory && remainingExpSlots > 1) {
      picked = storyExpCand;
      pickedAsExpedition = true;
    } else if (canEnrollAbsent) {
      const absPick = pickAbsentCand();
      picked = absPick.cand;
      if (
        picked
        && _canTryExpeditionEnroll
        && !absPick.fromFreshReserve
        && _isSelfExpeditionEligible(picked)
        && !(reserveExpSlotForStory && remainingExpSlots <= 1)
      ) {
        pickedAsExpedition = true;
      }
    } else if (canEnrollExpedition) {
      picked = expeditionCands[0];
      pickedAsExpedition = true;
    } else if (canEnrollPresent2) {
      picked = presentCands[0];
    }
  }

  // 优先级 5（I-14）：休眠印记 60 天满期破冰回炉远征（专属 +1 软溢位远征席，绝不抢占在场保底、5.5 腾挪或玩家预约）
  const _needPresentEvictTurn = !_inPresentTeamGap
    && _retireList.length === 0
    && _dueAdvanceList.length < _cfg.maxAdvancePerTurn
    && _occupiedNormalCount >= _cfg.maxSoftActive
    && _curPresentInPool === 0
    && _getEnrollCandidates().presentCands.length > 0;
  if (!picked && !_onlySwitchInHeavy && _canTryImprintRebirth && !_needPresentEvictTurn) {
    const _rebirthCands = _imprintEntries
      .filter((imp) => imp.rel
        && imp.elapsed !== null
        && imp.elapsed >= 60
        && !imp.rel.muted
        && !_blockedSet.has(imp.name)
        && !_cooldownBlockedSet.has(imp.name)
        && !_retireNameSet.has(imp.name)
        && !_imprintAddNameSet.has(imp.name)
        && !_isStoryPostCloseBlocked(imp.rel)
        && !_unfreezeCandNameSet.has(imp.name)
        && _isSelfExpeditionEligible(imp.rel, _cfg.imprintMinAffection))
      .sort((a, b) => {
        if (a.rel.contracted !== b.rel.contracted) return a.rel.contracted ? -1 : 1;
        if (b.elapsed !== a.elapsed) return b.elapsed - a.elapsed;
        const absDiff = Math.abs(b.rel.affection) - Math.abs(a.rel.affection);
        if (absDiff !== 0) return absDiff;
        if (a.rel.hasBg !== b.rel.hasBg) return a.rel.hasBg ? -1 : 1;
        return _rotatedOrder(a.rel.orderIdx) - _rotatedOrder(b.rel.orderIdx);
      });
    if (_rebirthCands.length > 0) {
      picked = _rebirthCands[0].rel;
      pickedAsExpedition = true;
    }
  }

  if (picked) {
    // 预约/锁定穿透清理旧冷却；预约/锁定穿透或 I-14 印记破冰统一提取旧印记作单轮前情接力并清理旧印记
    let imprintRelay = '';
    if (pickedByConfig) {
      const cdRawKey = _cooldownRawKeyMap[picked.name];
      if (cdRawKey && !_cooldownCleanList.includes(cdRawKey)) {
        _cooldownCleanList.push(cdRawKey);
      }
    }
    const oldImp = _imprintMap[picked.name];
    if (oldImp) {
      const relayParts = [];
      if (oldImp.fact) relayParts.push(`临别结果：${oldImp.fact}`);
      if (oldImp.direction) relayParts.push(`后续方向：${oldImp.direction}`);
      imprintRelay = relayParts.join('；');
      if (!_imprintCleanList.includes(oldImp.rawKey)) {
        _imprintCleanList.push(oldImp.rawKey);
      }
      // 已通过无条件清理腾出 1 席，若恰与满载淘汰键撞名则清空淘汰键防重复 remove
      if (_imprintEvictKey === oldImp.rawKey) _imprintEvictKey = '';
    }

    const suggestLoc = picked.present ? _worldLoc : picked.firstAssetLoc;
    const _getPeerCandidates = (leader, isExp, leaderLoc) => {
      if (!leader || leader.present) return [];
      const leaderMain = _normalizeMainLoc(leaderLoc);
      const minAff = isExp ? _cfg.presentPasserbyAffection : 0;
      const scored = [];
      for (const r of _relList) {
        if (
          r.name === leader.name
          || r.present
          || r.muted
          || r.upstreamRelease
          || _blockedSet.has(r.name)
          || _activeMemberMap[r.name]
          || _imprintMap[r.name]
          || _storyFrozenSet.has(r.name)
          || _cooldownBlockedSet.has(r.name)
          || _retireNameSet.has(r.name)
          || _isStoryPostCloseBlocked(r)
          || _unfreezeCandNameSet.has(r.name)
        ) continue;
        if (!(r.contracted || r.affection >= minAff)) continue;
        const pMain = _normalizeMainLoc(r.firstAssetLoc);
        let locTier = 1;
        if (leaderMain && pMain) {
          if (leaderMain === pMain) {
            locTier = 0;
          } else if (!isExp) {
            continue;
          }
        }
        scored.push({ r, locTier });
      }
      scored.sort((a, b) => {
        if (a.locTier !== b.locTier) return a.locTier - b.locTier;
        if (a.r.contracted !== b.r.contracted) return a.r.contracted ? -1 : 1;
        if (b.r.affection !== a.r.affection) return b.r.affection - a.r.affection;
        return a.r.orderIdx - b.r.orderIdx;
      });
      return scored.slice(0, 4).map((x) => x.r.name);
    };
    const hasUnconsumedStoryArc = Boolean(
      (pickedAsExpedition || pickedByConfig)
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
      replaceExisting,
      suggestType: pickedAsExpedition ? '远征' : picked.suggestType,
      suggestLoc,
      identity: picked.identity,
      hiddenBrief: _buildHiddenBrief(picked),
      imprintRelay,
      storyArcId: hasUnconsumedStoryArc ? picked.storyLatestArc.id : '',
      storySummary: hasUnconsumedStoryArc && picked.storyLatestArc.ending
        ? (picked.storyLatestArc.title ? `「${picked.storyLatestArc.title}」${picked.storyLatestArc.ending}` : picked.storyLatestArc.ending)
        : '',
      sameLocPeers: picked.present ? [] : _getSameLocPeers(picked.name, suggestLoc),
      peerCandidates: picked.present ? [] : _getPeerCandidates(picked, pickedAsExpedition, suggestLoc),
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
      (e) => !e.present
        && !e.muted
        && e.type !== '远征'
        && !_dueAdvanceNameSet.has(e.name)
        && !e.hasLockedMember
        && !_peerReturnOwnerSet.has(e.name),
    );
    const tier1 = evictBase
      .filter((e) => e.stage === 1 && e.known && !e.hasProtectedMember)
      .sort((a, b) => (a.maxAbsAffection - b.maxAbsAffection)
        || ((a.elapsed ?? Infinity) - (b.elapsed ?? Infinity))
        || (a.rel.orderIdx - b.rel.orderIdx));
    const tier2 = evictBase
      .filter((e) => e.stage === 1 && !e.known && !e.hasProtectedMember)
      .sort((a, b) => (a.maxAbsAffection - b.maxAbsAffection)
        || ((a.elapsed ?? Infinity) - (b.elapsed ?? Infinity))
        || (b.rel.orderIdx - a.rel.orderIdx));
    const tier3 = evictBase
      .filter((e) => e.stage >= 4 && !e.hasContractedMember)
      .sort((a, b) => (a.maxAbsAffection - b.maxAbsAffection)
        || ((b.elapsed ?? -1) - (a.elapsed ?? -1))
        || (a.rel.orderIdx - b.rel.orderIdx));
    const evictTarget = tier1[0] || tier2[0] || tier3[0] || null;
    if (evictTarget) {
      evictTarget.retiring = true;
      _retireList.push(evictTarget.rawKey);
    }
  }
}

// W2-1 & W2-2：在 5.5 腾挪定盘后生成无条件整键 同行 维护清单（严格父删/跨轨 replace/屏蔽与静默压子，每槽至多 1 条）
const _peerUncondCleanList = [];
for (const e of _activeEntries) {
  if (e.retiring || _reserveSwitchNameSet.has(e.name) || e.muted || _blockedSet.has(e.name)) continue;
  const peerPath = `/事件/群像助手/活跃/${_escPtr(e.rawKey)}/同行`;
  // 1) W2-1：领衔在 stage < 4 已在场且已获知（含前轮已展露），直接整键解绑 同行，防同行者永久困死
  if (e.present && e.stage < 4 && e.known && e.hasRawPeersProp) {
    _peerUncondCleanList.push({
      name: e.name,
      rawKey: e.rawKey,
      reason: 'leader_returned',
      patchObj: { op: 'remove', path: peerPath },
    });
    continue;
  }
  // 2) W2-2：脏数据无条件整键清理（已删/隐藏/屏蔽/upstreamRelease/非数组/空数组/自引用/独立槽优先/跨槽重复/超2人）
  if (e.needsUncondPeerClean) {
    _peerUncondCleanList.push({
      name: e.name,
      rawKey: e.rawKey,
      reason: 'sanitize',
      patchObj: e.peerNames.length > 0
        ? { op: 'replace', path: peerPath, value: e.peerNames }
        : { op: 'remove', path: peerPath },
    });
  }
}

// 在场挂念与重逢/同行先返/久别演化/战后喘息互斥（A4 + I-7 + I-8；在场 2 席下按 orderIdx 稳定无状态单人轮换，每轮只亮 1 人防刷屏）
const _presentKnownList = _activeEntries
  .filter((e) => !e.retiring && !e.muted && !_blockedSet.has(e.name) && !_reserveSwitchNameSet.has(e.name) && e.present && e.known)
  .sort((a, b) => a.rel.orderIdx - b.rel.orderIdx);
const _presentGoalBeatTarget = _presentKnownList.length > 0
  ? _presentKnownList[Math.floor(_beatSlot / _cfg.presentGoalBeatFactor) % _presentKnownList.length]
  : null;
const _showPresentGoalBeat = _showAmbientBeat
  && !_revealList.length
  && !_peerReturnRevealList.length
  && !_unfreezeList.length
  && !_showPostCombatBreather
  && !_bondIs100Active
  && (_beatSlot % _cfg.presentGoalBeatFactor === 0)
  && Boolean(_presentGoalBeatTarget);

// 6. 双条目真 +0 Token 门控、已解冻篇章防并发 Patch 与按需瘦身开关
const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
const _needInitVersion = _hasRoot && !_hasVersionProp;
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
const _hasPeerEnrollCandidate = _newEnrollList.some((c) => !c.present && c.peerCandidates && c.peerCandidates.length > 0);
const _hasAnyActivePeers = _activeEntries.some((e) => !e.retiring && e.peerNames.length > 0);
const _hasPeerRuleNeeded = _hasPeerEnrollCandidate || _hasAnyActivePeers;
const _initPiggybackStoryIds = _needInitRoot
  ? _newEnrollList
    .filter((c) => c.storyArcId && !_consumedStorySet.has(c.storyArcId))
    .map((c) => c.storyArcId)
  : [];
