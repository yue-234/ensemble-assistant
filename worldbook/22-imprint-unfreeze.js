// 0.8 I-8 休眠印记冷冻室与《任务助手》已完结虚拟冷冻 / 懒演化
const _buildUnfreezeSpanHint = (elapsed) => {
  if (elapsed === null || elapsed < 0) {
    return '距上次记录已过一段时间，按上下文适度呈现阶段性变化';
  }
  if (elapsed <= 20) {
    return `分开约 ${elapsed} 天，后续方向初见端倪，气质与处境延续临别印象`;
  }
  if (elapsed <= 180) {
    return `分开约 ${elapsed} 天，沿既定方向已有阶段性进展或经历波折，言行与处境呈现明显变化`;
  }
  return `分开约 ${elapsed} 天，允许沿既定方向产生显著的处境、身份或立场演变，但必须承接原有底色与现实经历（也可平淡沉淀，不必刻意制造转折）`;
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
  if (_activeMemberMap[name] || (_relRawTotal > 0 && (!_relMap[name] || _relMap[name].upstreamRelease))) {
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

// 预约/锁定穿透目标防双写：仅当本轮未受主事件阻断且槽位确实可容纳时，才跳过久别演化改由入池接力承接；槽满时照常放行演化防卡死
const _isConfigPenetratingEnroll = (rel) => {
  if (_mainEventActive || !rel || _blockedSet.has(rel.name) || rel.muted || rel.upstreamRelease || _activeMemberMap[rel.name] || _retireNameSet.has(rel.name)) {
    return false;
  }
  const resTrack = _reserveMap[rel.name];
  if (resTrack && !(rel.present && resTrack === '远征') && _canReserveTrackFit(rel, resTrack)) {
    return true;
  }
  if (_lockedSet.has(rel.name)) {
    if (rel.storyLatestArc && rel.storyLatestArc.inAfterglow) return false;
    return _canReserveTrackFit(rel, '常规');
  }
  return false;
};

for (const imp of _imprintEntries) {
  if (
    imp.rel
    && imp.rel.present
    && !imp.rel.muted
    && !_blockedSet.has(imp.name)
    && !_activeMemberMap[imp.name]
    && !_isConfigPenetratingEnroll(imp.rel)
  ) {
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
  if (_activeMemberMap[r.name]) {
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
    if (!r.muted && !_blockedSet.has(r.name) && !_isConfigPenetratingEnroll(r)) {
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
const _imprintAddLimit = (!_hasImprintObj || _validImprintCount >= _effMaxImprints)
  ? 1
  : Math.min(2, _effMaxImprints - _validImprintCount);
const _imprintAddCands = _imprintRawCands
  .slice()
  .sort((a, b) => {
    if (a.hasContractedMember !== b.hasContractedMember) return a.hasContractedMember ? -1 : 1;
    const absDiff = b.maxAbsAffection - a.maxAbsAffection;
    if (absDiff !== 0) return absDiff;
    const elDiff = (b.elapsed ?? -1) - (a.elapsed ?? -1);
    if (elDiff !== 0) return elDiff;
    return a.rel.orderIdx - b.rel.orderIdx;
  })
  .slice(0, _imprintAddLimit)
  .map((c) => {
    const freezeDay = (c.elapsed !== null && c.elapsed < 0)
      ? ''
      : (c.known ? (_currentDay || '') : (c.lastDay || ''));
    const valObj = {
      事: '<≤20字阶段4落定核心结果>',
      向: '<≤18字后续去向或待推进方向>',
      日: freezeDay,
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
      freezeDay,
      patchObj,
    };
  });
const _imprintAddNameSet = new Set(_imprintAddCands.map((c) => c.name));
// 若异常存档中同角色既在活跃退池入柜又残留旧印记，则本轮由 replace 覆写，绝不同轮发冲突 remove
for (let i = _imprintCleanList.length - 1; i >= 0; i -= 1) {
  if (_imprintAddNameSet.has(_imprintCleanList[i])) _imprintCleanList.splice(i, 1);
}
let _imprintEvictKey = '';
if (_hasImprintObj && _imprintAddCands.length > 0 && _validImprintCount >= _effMaxImprints) {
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
