// === 15-upstream-yield.js：防御性只读礼让任务情报板（羁绊、事件链与新版剧情篇章） ===
// 防御性只读礼让任务情报板羁绊线与新版剧情篇章（未安装或结构变化时静默降级）
const _firstText = (...vals) => {
  for (const v of vals) {
    const s = _txt(v).trim();
    if (s) return s;
  }
  return '';
};
const _parseFiniteNum = (raw) => {
  const s = _txt(raw).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const _parseBondTier = (raw) => {
  if (raw === 100 || raw === '100' || /100|终章|归宿/.test(_txt(raw))) return 100;
  if (raw === 50 || raw === '50' || /50|破冰|溯心/.test(_txt(raw))) return 50;
  return 0;
};
const _normStoryStage = (raw) => {
  const s = _txt(raw).trim();
  if (/终局|终幕|结局|收束|最终/.test(s)) return '终局';
  if (/变局|转折|深入|二幕|中段/.test(s)) return '变局';
  return '起势';
};
const _parseStorySeason = (raw) => {
  const n = _parseFiniteNum(raw);
  if (n !== null && n >= 1) return Math.min(_cfg.storyMaxSeasons, Math.floor(n));
  return 1;
};
const _resolveUpstreamName = (raw, allowPrefix = false) => {
  const s = _txt(raw).trim();
  if (!s || _unsafeKeys.has(s)) return '';
  if (_relMap[s]) return s;
  if (!allowPrefix || s.length < 2 || /[·•・‧･.\s/\\\-（()）]/.test(s)) return '';
  let matched = '';
  for (const r of _relList) {
    const stripped = r.name.replace(/[（(][^）)]*[）)]/g, ' ').trim();
    const firstSeg = stripped.split(/[·•・‧･.\s/\\-]+/).filter(Boolean)[0] || '';
    if (firstSeg === s) {
      if (matched) return '';
      matched = r.name;
    }
  }
  return matched;
};
let _bondIs100Active = false;
let _storyClimaxQuiet = false;
let _storyHookYield = false;
let _hasStoryCompletedArr = false;
const _storyCompletedIdSet = new Set();
try {
  const qb = _obj(_evRoot['任务情报板']);
  const bond = _obj(qb['羁绊']);
  const story = _obj(qb['剧情']);
  const checkHookYield = (rawHooks) => {
    if (!rawHooks || typeof rawHooks !== 'object' || Array.isArray(rawHooks)) return;
    for (const [rawId, rawCfg] of Object.entries(rawHooks)) {
      const hid = _txt(rawId).trim();
      if (!hid || _unsafeKeys.has(hid)) continue;
      if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue;
      if (rawCfg.active !== true) continue;
      if (rawCfg.yieldMainBoard === true) {
        _storyHookYield = true;
        return;
      }
      const st = rawCfg.story;
      if (st && typeof st === 'object' && !Array.isArray(st) && st.yield === true) {
        _storyHookYield = true;
        return;
      }
    }
  };
  let localHooks = null;
  try {
    if (typeof getvar === 'function') {
      localHooks = getvar('qa_event_hooks', { scope: 'local' });
      if (typeof localHooks === 'string') localHooks = JSON.parse(localHooks);
    }
  } catch (e) {
    localHooks = null;
  }
  checkHookYield(localHooks);
  if (!_storyHookYield) checkHookYield(qb['事件链配置']);

  const normListToSet = (arr) => {
    const out = new Set();
    if (!Array.isArray(arr)) return out;
    for (const item of arr) {
      const raw = _txt(item).trim();
      if (!raw || _unsafeKeys.has(raw)) continue;
      out.add(_resolveUpstreamName(raw, true) || raw);
    }
    return out;
  };
  const disabledSet = normListToSet(bond['已关闭']);
  const done100Set = normListToSet(bond['结案100']);
  const retiredSet = normListToSet(bond['已退场']);
  const upstreamReleaseSet = new Set();
  const mutedSet = new Set();
  const storyReunionOmenSet = new Set();
  for (const name of retiredSet) {
    if (_relMap[name]) upstreamReleaseSet.add(name);
  }

  // 0) 预扫描 剧情/已完结（支持 36 条上限与多季追加，提前产出 maxSeason/storyRetired 与全量 id 集）
  const sSettled = _obj(story['已结算间章']);
  const settledId = _firstText(sSettled['id'], sSettled['编号']);
  const settledUntil = _parseFiniteNum(sSettled['至消息数']);
  const latestByHero = Object.create(null);
  const heroSeasonMax = Object.create(null);
  const storyRetiredSet = new Set();
  if (Array.isArray(story['已完结'])) {
    _hasStoryCompletedArr = true;
    for (const rawItem of story['已完结']) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const itemId = _firstText(rawItem['id'], rawItem['编号']);
      if (itemId && !_unsafeKeys.has(itemId)) _storyCompletedIdSet.add(itemId);
      const heroKey = _resolveUpstreamName(_firstText(rawItem['主角名'], rawItem['主角']), true);
      if (!heroKey) continue;
      const season = _parseStorySeason(rawItem['季数']);
      if (!heroSeasonMax[heroKey] || season > heroSeasonMax[heroKey]) heroSeasonMax[heroKey] = season;
      latestByHero[heroKey] = {
        id: itemId,
        title: _txt(rawItem['标题']).trim(),
        ending: _txt(rawItem['结局']).trim(),
        date: _normalizeDay(rawItem['结案日']) || _normalizeDay(rawItem['日期']),
        closedMsg: _parseFiniteNum(rawItem['结案消息数']),
        season,
      };
    }
    for (const [heroKey, maxS] of Object.entries(heroSeasonMax)) {
      if (maxS >= _cfg.storyMaxSeasons) storyRetiredSet.add(heroKey);
    }
  }

  // 1) 羁绊 进行中 / 待开启（50/100 档统一原地静音暂停；100 档额外压制其他在场同伴挂念）
  const bondActive = _obj(bond['进行中']);
  const bondActRaw = _txt(bondActive['角色']).trim();
  const bondActChar = _resolveUpstreamName(bondActRaw, true) || bondActRaw;
  const bondActTier = _parseBondTier(bondActive['档位']);
  const bondActValid = !!(
    bondActChar
    && bondActTier > 0
    && !_unsafeKeys.has(bondActChar)
    && !disabledSet.has(bondActChar)
    && !retiredSet.has(bondActChar)
    && !(bondActTier === 100 && done100Set.has(bondActChar))
  );
  if (bondActValid) {
    mutedSet.add(bondActChar);
    if (bondActTier === 100) _bondIs100Active = true;
  } else {
    const bondPending = _obj(bond['待开启']);
    const bondPendRaw = _txt(bondPending['角色']).trim();
    const bondPendChar = _resolveUpstreamName(bondPendRaw, true) || bondPendRaw;
    const bondPendTier = _parseBondTier(bondPending['档位']);
    const bondPendValid = !!(
      bondPendChar
      && bondPendTier > 0
      && !_unsafeKeys.has(bondPendChar)
      && !disabledSet.has(bondPendChar)
      && !retiredSet.has(bondPendChar)
      && !(bondPendTier === 100 && done100Set.has(bondPendChar))
    );
    if (bondPendValid) {
      const pendMsg = _parseFiniteNum(bondPending['消息数']);
      const expired = pendMsg !== null && _bondProgressMsgCount > pendMsg + 2;
      if (!expired) mutedSet.add(bondPendChar);
    }
  }

  // 2) 剧情 进行中（优雅释槽 + 清冷却；终局同行且非礼让期时开启双总闸护航）
  const sAct = _obj(story['进行中']);
  const sActTitle = _txt(sAct['标题']).trim();
  const sActHeroObj = _obj(sAct['主角']);
  const sActHeroRaw = _firstText(sActHeroObj['姓名'], sActHeroObj['名字'], sAct['主角名']);
  const sActValid = !!(sActTitle || sActHeroRaw);
  if (sActValid) {
    const sActHero = _resolveUpstreamName(sActHeroRaw, true);
    if (sActHero) upstreamReleaseSet.add(sActHero);
    if (
      _normStoryStage(sAct['阶段']) === '终局'
      && sAct['分道'] !== true
      && !_mainEventActive
      && !_bondIs100Active
      && !_storyHookYield
    ) {
      _storyClimaxQuiet = true;
    }
  } else {
    // 3) 剧情 待开启(+6，缺省未过期) 与 前兆（过滤 3 季已收官残留；标记多季重逢擦肩防与 I-8 撞车）
    const sPend = _obj(story['待开启']);
    const sPendRoleRaw = _firstText(sPend['角色名'], sPend['角色']);
    const sPendMsg = _parseFiniteNum(sPend['消息数']);
    const sPendExpired = sPendMsg !== null && _bondProgressMsgCount > sPendMsg + _cfg.storyPendingExpireMsgs;
    if (sPendRoleRaw && !sPendExpired) {
      const sPendRole = _resolveUpstreamName(sPendRoleRaw, true);
      if (sPendRole && !storyRetiredSet.has(sPendRole)) mutedSet.add(sPendRole);
    }

    const sOmen = _obj(story['前兆']);
    const sOmenTitle = _txt(sOmen['标题']).trim();
    const sOmenHook = _txt(sOmen['引子']).trim();
    if (sOmenTitle || sOmenHook) {
      const sOmenKind = _txt(sOmen['形态']).trim();
      const sOmenSeason = _parseStorySeason(sOmen['季数']);
      const sOmenHero = _resolveUpstreamName(_firstText(sOmen['主角名'], sOmen['主角']), true);
      const sOmenAlias = _resolveUpstreamName(sOmen['称呼'], false);
      if (sOmenKind === '擦肩' && sOmenSeason >= 2 && sOmenHero && !storyRetiredSet.has(sOmenHero)) {
        storyReunionOmenSet.add(sOmenHero);
      }
      const sOmenLocked = sOmen['锁定'] === true;
      const sOmenWakeMsg = _parseFiniteNum(sOmen['续接消息数']);
      const sOmenMsg = _parseFiniteNum(sOmen['消息数']);
      const sOmenMute = sOmenKind !== '擦肩'
        || sOmenLocked
        || (sOmenWakeMsg !== null && _storyTurnMsgCount <= sOmenWakeMsg + _cfg.storyPendingExpireMsgs)
        || (sOmenMsg === null || _storyTurnMsgCount <= sOmenMsg + _cfg.storyEncounterMuteMsgs);
      if (sOmenMute) {
        if (sOmenHero && !storyRetiredSet.has(sOmenHero)) mutedSet.add(sOmenHero);
        if (sOmenAlias && !storyRetiredSet.has(sOmenAlias)) mutedSet.add(sOmenAlias);
      }
    }
  }

  // 4) 回填 剧情/已完结 档案与杀青防秒吸（三级优先消费 结案消息数 → 已结算间章 → 当日回退；负数天/消息差归一化防死锁）
  for (const [heroKey, latest] of Object.entries(latestByHero)) {
    const rec = _relMap[heroKey];
    if (!rec) continue;
    const hasClosedMsg = latest.closedMsg !== null && latest.closedMsg >= 0;
    const rawMsgDelta = hasClosedMsg ? (_storyTurnMsgCount - latest.closedMsg) : null;
    const validMsgDelta = (rawMsgDelta !== null && rawMsgDelta >= 0) ? rawMsgDelta : null;
    let inAfterglow = false;
    if (hasClosedMsg) {
      inAfterglow = rawMsgDelta >= 0 && rawMsgDelta < _cfg.storyAfterglowMsgs;
    } else if (settledId && latest.id && settledId === latest.id && settledUntil !== null) {
      inAfterglow = _storyTurnMsgCount < settledUntil;
    } else {
      inAfterglow = Boolean(latest.date && _currentDay && latest.date === _currentDay);
    }
    const rawDays = (latest.date && _currentDay) ? _diffDays(latest.date, _currentDay) : null;
    const validDays = (rawDays !== null && rawDays >= 0) ? rawDays : null;
    rec.storyLatestArc = {
      id: latest.id,
      title: latest.title,
      ending: latest.ending,
      date: latest.date,
      season: latest.season,
      maxSeason: heroSeasonMax[heroKey] || latest.season,
      storyRetired: storyRetiredSet.has(heroKey),
      inAfterglow,
      days: validDays,
      hasClosedMsg: validMsgDelta !== null,
      msgDelta: validMsgDelta,
    };
    if (rec.present) {
      rec.postCloseQuiet = inAfterglow;
    } else {
      rec.postCloseQuiet = inAfterglow
        || (validDays !== null && validDays < _cfg.storyPostCloseAbsentQuietDays)
        || (validDays === null && validMsgDelta !== null && validMsgDelta < _cfg.recentMentionWindow);
    }
  }

  for (const r of _relList) {
    if (storyReunionOmenSet.has(r.name)) r.storyReunionOmenActive = true;
    if (upstreamReleaseSet.has(r.name)) {
      r.upstreamRelease = true;
      r.muted = true;
    } else if (mutedSet.has(r.name)) {
      r.muted = true;
    }
  }
} catch (e) {
  // 上游结构变化时静默降级
}
