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
  const sents = (clean.match(/[^。！？!?；;\n]+[。！？!?；;]*|[。！？!?；;]+/g) || [])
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

const _formatPersona = (raw) => {
  const clean = (s) => (typeof s === 'string' ? s : '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s*[|｜]+\s*/g, '、')
    .replace(/(?:\s*、\s*){2,}/g, '、')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[、\s]+|[、\s]+$/g, '');
  const segs = [];
  const collectStrList = (arr) => {
    for (const x of arr) {
      if (typeof x !== 'string' || _isExplicitFalse(x)) continue;
      const t = clean(x);
      if (t) segs.push(t);
    }
  };
  if (typeof raw === 'string') {
    if (!_isExplicitFalse(raw)) {
      const t = clean(raw);
      if (t) segs.push(t);
    }
  } else if (Array.isArray(raw)) {
    collectStrList(raw);
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      if (!k || _unsafeKeys.has(k) || k === '_隐藏' || v === null || v === undefined) continue;
      if (typeof v === 'string') {
        if (_isExplicitFalse(v)) continue;
        const vt = clean(v);
        if (vt) segs.push(vt);
      } else if (v === true || (typeof v === 'number' && Number.isFinite(v) && v > 0)) {
        const kt = clean(k);
        if (kt) segs.push(kt);
      } else if (Array.isArray(v)) {
        collectStrList(v);
      }
    }
  }
  const joined = segs.join('、');
  if (!joined) return '';
  const chars = Array.from(joined);
  if (chars.length <= _cfg.personaClipLen) return joined;
  const sliced = chars.slice(0, _cfg.personaClipLen).join('');
  const cut = sliced.replace(/[，,、；;：:（(\[【\-—\s]+$/, '');
  return cut ? `${cut}…` : `${sliced}…`;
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
  const personaClip = _formatPersona(rawVal['性格']);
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
    personaClip,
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

const _buildHiddenBrief = (rel) => {
  if (!rel || rel.present || rel.contracted) return '';
  const parts = [];
  if (rel.personaClip) parts.push(`性情：${rel.personaClip}`);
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

const _buildPeerHiddenBriefs = (peers) => {
  if (!Array.isArray(peers) || !peers.length) return [];
  const out = [];
  for (const p of peers) {
    const brief = _buildHiddenBrief(p);
    if (brief) out.push(`${p.name}（${brief}）`);
  }
  return out;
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
