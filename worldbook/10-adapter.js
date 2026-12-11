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
// 统计全部玩家消息（不过滤 is_system），防止记忆压缩插件隐藏旧楼层后回合计数停滞
const _userMsgs = _chatList.filter((m) => m && m.is_user === true);
const _lastMsgRaw = _userMsgs.length
  ? _txt(_userMsgs[_userMsgs.length - 1].mes)
  : (_nonSysMsgs.length ? _txt(_nonSysMsgs[_nonSysMsgs.length - 1].mes) : '');

const _world = _obj(_sd['世界']);
const _currentDay = _normalizeDay(_world['时间']);
const _worldLoc = _txt(_world['地点']).trim();

const _evRoot = _obj(_sd['事件']);
const _mainEventActive = _evRoot['开启'] === true && _evRoot['结束'] !== true;

// 防御性只读礼让《任务助手》羁绊线（对齐 45-bond-state.js 口径；未安装或结构变化时静默降级）
const _parseBondTier = (raw) => {
  if (raw === 100 || raw === '100' || /100|终章|归宿/.test(_txt(raw))) return 100;
  if (raw === 50 || raw === '50' || /50|破冰|溯心/.test(_txt(raw))) return 50;
  return 0;
};
const _bondMutedSet = (() => {
  const muted = new Set();
  try {
    const qb = _obj(_evRoot['任务情报板']);
    const bond = _obj(qb['羁绊']);
    const disabled = new Set(
      Array.isArray(bond['已关闭']) ? bond['已关闭'].map((x) => _txt(x).trim()).filter(Boolean) : [],
    );
    const done100 = new Set(
      Array.isArray(bond['结案100']) ? bond['结案100'].map((x) => _txt(x).trim()).filter(Boolean) : [],
    );
    const active = _obj(bond['进行中']);
    const activeChar = _txt(active['角色']).trim();
    const activeTier = _parseBondTier(active['档位']);
    const activeValid = !!(
      activeChar
      && !_unsafeKeys.has(activeChar)
      && !disabled.has(activeChar)
      && !(activeTier === 100 && done100.has(activeChar))
    );
    if (activeValid) {
      muted.add(activeChar);
    } else {
      const pending = _obj(bond['待开启']);
      const pendingChar = _txt(pending['角色']).trim();
      const pendingTier = _parseBondTier(pending['档位']);
      const pendingValid = !!(
        pendingChar
        && !_unsafeKeys.has(pendingChar)
        && !disabled.has(pendingChar)
        && !(pendingTier === 100 && done100.has(pendingChar))
      );
      if (pendingValid) {
        const msgRaw = _txt(pending['消息数']).trim();
        const expired = msgRaw !== '' && Number.isFinite(Number(msgRaw)) && _bondProgressMsgCount > Number(msgRaw) + 2;
        if (!expired) muted.add(pendingChar);
      }
    }
  } catch (e) {
    // 上游结构变化时静默降级
  }
  return muted;
})();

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

// 读取原卡 /关系列表（严格只读）
const _relRoot = _obj(_sd['关系列表']);
const _relMap = Object.create(null);
const _relList = [];
let _relRawTotal = 0;
for (const [rawName, rawVal] of Object.entries(_relRoot)) {
  const name = _txt(rawName).trim();
  if (!name || _unsafeKeys.has(name)) continue;
  if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
  _relRawTotal += 1;
  if (rawVal['_隐藏'] === true) continue;
  const idParts = [];
  const rawId = _txt(rawVal['身份']).trim();
  const rawJob = _txt(rawVal['职业']).trim();
  if (rawId) idParts.push(rawId);
  if (rawJob && rawJob !== rawId) idParts.push(rawJob);
  const identity = idParts.join(' / ');
  const bgClip = _clip(rawVal['背景故事'], _cfg.bgClipLen);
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
    muted: _bondMutedSet.has(name),
    orderIdx: _relList.length,
  };
  _relMap[name] = rec;
  _relList.push(rec);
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
