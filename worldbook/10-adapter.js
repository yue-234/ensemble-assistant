// === 10-adapter.js：极简读卡适配器（集中封装《命定之诗》字段读取、历法天数差与《任务助手》只读礼让） ===
const _unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
const _obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const _txt = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));
const _escPtr = (s) => _txt(s).replace(/~/g, '~0').replace(/\//g, '~1');
const _fmtPatch = (obj) => JSON.stringify(obj);
const _isExplicitFalse = (v) => {
  if (v === false || v === 0) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'false' || s === '0' || s === '否';
  }
  return false;
};
const _clip = (raw, maxLen) => {
  const s = _txt(raw).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
};
const _soulKwRe = /性格|脾气|原则|底线|禁忌|执念|目标|动机|经历|关系|秘密|弱点|习惯|喜好|厌恶|势力|立场|擅长|理想|信念|仇恨|愧疚|心愿|宿敌|出身/;
const _appearOnlyRe = /身高|体重|三围|发色|瞳色|肌肤|皮肤|长发|短发|身穿|穿着|穿搭|衣着|外貌|容貌|眉眼|身材|双眸|长相/;
const _clipPersonaSoul = (raw, maxLen) => {
  const clean = _txt(raw).replace(/[\r\n\t]+/g, '\n').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return _clip(clean, maxLen);
  const sents = clean
    .split(/(?<=[。！？!?；;])|\n+/)
    .map((s) => s.replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);
  if (sents.length <= 1) return _clip(clean, maxLen);
  const scored = sents.map((text, idx) => {
    const hasSoul = _soulKwRe.test(text);
    const hasAppear = _appearOnlyRe.test(text);
    let score = 0;
    if (hasSoul) score += 3;
    if (hasAppear && !hasSoul) score -= 2;
    return { text, idx, score };
  });
  const ranked = scored.slice().sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  const nonAppear = ranked.filter((x) => x.score >= 0);
  const pool = nonAppear.length ? nonAppear : ranked;
  const picked = [];
  let used = 0;
  for (const item of pool) {
    picked.push(item);
    used += item.text.length;
    if (used >= maxLen) break;
  }
  return _clip(picked.map((x) => x.text).join(' '), maxLen);
};
const _num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const cleaned = String(v ?? '').replace(/[,，\s]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (Number.isFinite(n)) return n;
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
};

// 历法纯函数（与《命定之诗》原卡及《任务助手》shared/calendar.js 保持同口径）
const _monthPrefix = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const _normalizeDay = (raw) => {
  const s = _txt(raw).trim();
  if (!s) return '';
  const ymd = s.match(/^(.*?)(\d+)\s*年.*?(\d{1,2})\s*月.*?(\d{1,2})\s*日/);
  if (ymd) {
    const era = (ymd[1] || '').replace(/[\s-]+$/g, '');
    return `${era}${Number(ymd[2])}年-${Number(ymd[3])}月-${Number(ymd[4])}日`;
  }
  const iso = s.match(/^(.*?)(\d{1,6})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[\sT\-–—,，(（])/);
  if (iso) {
    const prefix = (iso[1] || '').replace(/[\s-]+$/g, '');
    const m = String(Number(iso[3])).padStart(2, '0');
    const d = String(Number(iso[4])).padStart(2, '0');
    return `${prefix}${iso[2]}-${m}-${d}`;
  }
  return '';
};
const _parseEraYmd = (raw) => {
  const s = _txt(raw).trim();
  if (
    !s
    || /(?:^|[^a-zA-Z0-9_])[vV]\d+\.\d+(?:\.\d+)?/.test(s)
    || /(?:^|[^\d])-\s*\d+\s*年/.test(s)
    || /^\s*-\d+[-/.]/.test(s)
  ) return null;
  const norm = _normalizeDay(s);
  if (!norm) return null;
  let eraRaw = '';
  let y = 0;
  let mo = 0;
  let d = 0;
  const ymd = norm.match(/^(.*?)(\d+)年-(\d{1,2})月-(\d{1,2})日$/);
  if (ymd) {
    eraRaw = ymd[1] || '';
    y = Number(ymd[2]);
    mo = Number(ymd[3]);
    d = Number(ymd[4]);
  } else {
    const iso = norm.match(/^(.*?)(\d{1,6})-(\d{1,2})-(\d{1,2})$/);
    if (!iso) return null;
    eraRaw = iso[1] || '';
    y = Number(iso[2]);
    mo = Number(iso[3]);
    d = Number(iso[4]);
  }
  if (/(?:^|[^\d])-\s*$/.test(eraRaw)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const era = eraRaw.replace(/[\s\-·•・]+/g, '');
  return { era, y, mo, d, ord: y * 365 + _monthPrefix[mo - 1] + d };
};
const _diffDays = (fromRaw, toRaw) => {
  const a = _parseEraYmd(fromRaw);
  const b = _parseEraYmd(toRaw);
  if (!a || !b) return null;
  if (a.era && b.era && a.era !== b.era) return null;
  return b.ord - a.ord;
};

// 读取完整原始 stat_data（不受原卡 destinyVisibleState 展示裁剪影响）
let _sd = {};
try {
  _sd = typeof getvar === 'function' ? getvar('stat_data', { defaults: {} }) : {};
  if (typeof _sd === 'string') {
    _sd = JSON.parse(_sd);
  }
} catch (e) {
  _sd = {};
}
if (!_sd || typeof _sd !== 'object' || Array.isArray(_sd)) _sd = {};

// 读取非系统消息数（与《任务助手》10-utils-region.js 同口径）
const _chatList = (() => {
  try {
    if (typeof SillyTavern !== 'object' || !SillyTavern) return [];
    const ctx = typeof SillyTavern.getContext === 'function' ? SillyTavern.getContext() : null;
    if (ctx && Array.isArray(ctx.chat)) return ctx.chat;
    if (Array.isArray(SillyTavern.chat)) return SillyTavern.chat;
    return [];
  } catch (e) {
    return [];
  }
})();
const _nonSysMsgs = _chatList.filter((m) => m && !m.is_system);
const _nonSysMsgCount = _nonSysMsgs.length;
const _hiddenUserMsgCount = _chatList.filter((m) => m && m.is_system && m.is_user === true).length;
// 对齐《任务助手》长周期轨道公式（非系统可见消息数 + 已隐藏玩家楼层数 × 2），开启柏宝书等滚动隐藏时免疫冻结且不被系统摘要虚增
const _bondProgressMsgCount = _nonSysMsgCount + _hiddenUserMsgCount * 2;
const _lastNonSysIsAi = _nonSysMsgs.length > 0 && _nonSysMsgs[_nonSysMsgs.length - 1].is_user === false;
// 对齐《任务助手》38-story-state.js _curTurnBase：末条非系统消息为 AI 回复（Swipe 重 roll）时回退 1，消除压线轮 1-off 漂移
const _storyTurnMsgCount = _lastNonSysIsAi ? Math.max(0, _bondProgressMsgCount - 1) : _bondProgressMsgCount;
const _cotTagGroup = 'think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|recorder_thinking|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考';
const _cotBlockRe = new RegExp(`<(${_cotTagGroup})(?=[\\s>])[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const _cotOrphanCloseRe = new RegExp(`^[\\s\\S]*?<\\/(?:${_cotTagGroup})>\\s*`, 'i');
const _innerDetailsRe = /<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/gi;
const _stripCombatNoise = (raw) => {
  let s = _txt(raw)
    .replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, ' ')
    .replace(_cotBlockRe, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const trimmed = s.trimStart();
  const m = trimmed.match(_cotOrphanCloseRe);
  if (m) {
    const rest = trimmed.slice(m[0].length);
    if (rest.trim().length >= 20) s = rest;
  }
  return s;
};
const _stripHiddenBlocks = (raw) => {
  let s = _stripCombatNoise(raw);
  for (let i = 0; i < 2; i += 1) {
    s = s.replace(_innerDetailsRe, ' ');
  }
  return s
    .replace(/<(status|statusblock|状态栏|variables)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ');
};
// 统计全部玩家消息（不过滤 is_system），防止记忆压缩插件隐藏旧楼层后回合计数停滞
const _userMsgs = _chatList.filter((m) => m && m.is_user === true);
const _lastMsgRaw = _userMsgs.length
  ? _stripHiddenBlocks(_userMsgs[_userMsgs.length - 1].mes)
  : (_nonSysMsgs.length === 1 ? _stripHiddenBlocks(_nonSysMsgs[0].mes) : '');
let _lastUserIdx = -1;
for (let i = _chatList.length - 1; i >= 0; i -= 1) {
  if (_chatList[i] && _chatList[i].is_user === true) {
    _lastUserIdx = i;
    break;
  }
}
const _recentVisibleMsgs = (() => {
  const base = _lastUserIdx >= 0
    ? _chatList.slice(0, _lastUserIdx + 1).filter((m) => m && !m.is_system)
    : (_nonSysMsgs.length === 1 ? _nonSysMsgs : []);
  return base.slice(-_cfg.recentMentionWindow).map((m) => ({
    text: _stripHiddenBlocks(m.mes),
    isUser: m.is_user === true,
  }));
})();

const _world = _obj(_sd['世界']);
const _currentDay = _normalizeDay(_world['时间']);
const _worldLoc = _txt(_world['地点']).trim();

const _evRoot = _obj(_sd['事件']);
const _mainEventActive = _evRoot['开启'] === true && _evRoot['结束'] !== true;

const _mobileKeywordRe = /冒险者|佣兵|游侠|行商|骑士|旅人|旅行|游历|旅途|吟游|剑士|离家|赏金|猎人|探索者|流浪|漂泊|远行|过客|斥候|海盗|盗贼|刺客|信使|镖师|商队|巡游/;
const _settledKeywordRe = /店主|老板|掌柜|店员|侍女|女仆|领主|夫人|学者|工匠|铁匠|医师|医生|牧师|修女|管家|接待|书记|官员|核验官|市长|镇长|教师|导师|祭司|药师|裁缝|厨师|守卫|农民|学徒/;
const _suggestType = (identityText) => {
  const s = _txt(identityText);
  const isMobile = _mobileKeywordRe.test(s);
  const isSettled = _settledKeywordRe.test(s);
  if (isMobile && !isSettled) return '流动';
  if (isSettled && !isMobile) return '定居';
  return '';
};

const _formatLikes = (raw) => {
  if (Array.isArray(raw)) {
    return _clip(raw.map((x) => _txt(x).trim()).filter(Boolean).join('、'), _cfg.likesClipLen);
  }
  if (raw && typeof raw === 'object') {
    return _clip(Object.keys(raw).filter((k) => !_unsafeKeys.has(k)).join('、'), _cfg.likesClipLen);
  }
  return _clip(raw, _cfg.likesClipLen);
};

const _extractVisibleAssets = (rawAssets) => {
  const withLoc = [];
  const withoutLoc = [];
  let firstAssetLoc = '';
  const map = _obj(rawAssets);
  for (const [rawKey, rawVal] of Object.entries(map)) {
    const k = _txt(rawKey).trim();
    if (!k || _unsafeKeys.has(k)) continue;
    const item = _obj(rawVal);
    if (item['_隐藏'] === true) continue;
    const loc = _txt(item['位置']).trim();
    if (loc) {
      if (!firstAssetLoc) firstAssetLoc = loc;
      withLoc.push({ name: k, loc });
    } else {
      withoutLoc.push({ name: k, loc: '' });
    }
  }
  const items = withLoc.concat(withoutLoc).slice(0, _cfg.maxAssetBriefs);
  return { items, firstAssetLoc };
};

// 战斗态状态效果计时判定（仅匹配仅限战斗独占的“直至战斗结束”变体，避免日常 X回合 如食物中毒/昏迷/受伤误锁）
const _combatDurationRe = /^(?:直至|直到)?(?:本场)?战斗结束$/;
const _hasCombatStatusEffect = (rawStatus) => {
  const map = _obj(rawStatus);
  for (const [k, v] of Object.entries(map)) {
    if (!k || _unsafeKeys.has(k)) continue;
    const dur = _txt(_obj(v)['剩余时间']).trim();
    if (dur && _combatDurationRe.test(dur)) return true;
  }
  return false;
};

// 读取原卡 /关系列表（严格只读）
const _relRoot = _obj(_sd['关系列表']);
const _relMap = Object.create(null);
const _relList = [];
let _relRawTotal = 0;
let _hasPartnerCombatStatus = false;
for (const [rawName, rawVal] of Object.entries(_relRoot)) {
  const name = _txt(rawName).trim();
  if (!name || _unsafeKeys.has(name)) continue;
  if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
  _relRawTotal += 1;
  if (rawVal['_隐藏'] === true) continue;
  if (!_hasPartnerCombatStatus && rawVal['在场'] === true && _hasCombatStatusEffect(rawVal['状态效果'])) {
    _hasPartnerCombatStatus = true;
  }
  const idParts = [];
  const rawId = _txt(rawVal['身份']).trim();
  const rawJob = _txt(rawVal['职业']).trim();
  if (rawId) idParts.push(rawId);
  if (rawJob && rawJob !== rawId) idParts.push(rawJob);
  const identity = idParts.join(' / ');
  const bgClip = _clipPersonaSoul(rawVal['背景故事'], _cfg.bgClipLen);
  const likesClip = _formatLikes(rawVal['喜爱']);
  const assetInfo = _extractVisibleAssets(rawVal['资产']);
  const visibleAssets = assetInfo.items;
  const firstAssetLoc = assetInfo.firstAssetLoc;
  const rec = {
    name,
    present: rawVal['在场'] === true,
    contracted: rawVal['命定契约'] === true,
    affection: _num(rawVal['好感度']),
    identity,
    suggestType: _suggestType(identity),
    hasBg: bgClip.length > 0,
    bgClip,
    likesClip,
    visibleAssets,
    firstAssetLoc,
    upstreamRelease: false,
    muted: false,
    postCloseQuiet: false,
    storyLatestArc: null,
    storyReunionOmenActive: false,
    orderIdx: _relList.length,
  };
  _relMap[name] = rec;
  _relList.push(rec);
}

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

const _buildHiddenBrief = (rel) => {
  if (!rel || rel.present || rel.contracted) return '';
  const parts = [];
  if (rel.likesClip) parts.push(`喜爱：${rel.likesClip}`);
  if (rel.bgClip) parts.push(`背景摘录：${rel.bgClip}`);
  if (rel.visibleAssets.length) {
    const assetText = rel.visibleAssets
      .map((a) => (a.loc ? `${a.name}（${a.loc}）` : a.name))
      .join('、');
    parts.push(`名下资产：${assetText}`);
  }
  return parts.join('｜');
};

const _lastIndexOfAny = (text, tokens) => {
  let maxIdx = -1;
  for (const t of tokens) {
    const idx = text.lastIndexOf(t);
    if (idx > maxIdx) maxIdx = idx;
  }
  return maxIdx;
};

// 战斗态识别（兼容原版与 MOD v1.7.7 战斗协议）：
// 1) 主角或在场未隐藏伙伴状态效果存在战斗独占计时（直至战斗结束 / 直到本场战斗结束，不匹配通用 X回合）
// 2) 末条玩家消息前紧邻 1 条可见 AI 回复处于战前/战中面板流且未出 {战斗结算}（跳过 is_system 摘要；无玩家消息时仅单条开场白纳入，防 Continue+Swipe 不一致及非结算退出多吞）
const _combatPanelTokens = ['{战前资源推演}', '{资源总结}', '{战况总览}', '{行动顺序}', '{战术动作}', '{攻击行动}'];
const _priorVisibleAi = _lastUserIdx >= 0
  ? _chatList.slice(0, _lastUserIdx).filter((m) => m && !m.is_system && m.is_user === false)
  : (() => {
      const allVisibleAi = _nonSysMsgs.filter((m) => m.is_user === false);
      return allVisibleAi.length === 1 ? allVisibleAi : [];
    })();
const _lastPriorAiCombatText = _priorVisibleAi.length
  ? _stripCombatNoise(_priorVisibleAi[_priorVisibleAi.length - 1].mes)
  : '';
const _inCombat = (() => {
  const playerObj = _obj(_sd['主角']);
  if (_hasPartnerCombatStatus || _hasCombatStatusEffect(playerObj['状态效果'])) return true;
  if (!_lastPriorAiCombatText) return false;
  const startIdx = _lastIndexOfAny(_lastPriorAiCombatText, _combatPanelTokens);
  const endIdx = _lastPriorAiCombatText.lastIndexOf('{战斗结算}');
  return startIdx !== -1 && startIdx > endIdx;
})();
const _postCombatSettleHit = !_inCombat
  && _lastUserIdx >= 0
  && _lastPriorAiCombatText.includes('{战斗结算}');
