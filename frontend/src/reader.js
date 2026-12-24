// 群像助手纯只读状态解析与世界书 v0.3.0-test.1 诊断复算引擎。
// 零 DOM 依赖、零副作用，供前端 render.js 与 Node 单测直接复用。

import { FRONTEND_VERSION, WB_CFG } from './config.js';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MONTH_PREFIX = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const txt = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));

export function isExplicitFalse(v) {
  if (v === false || v === 0) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'false' || s === '0' || s === '否';
  }
  return false;
}

function num(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const cleaned = String(v ?? '').replace(/[,，\s]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (Number.isFinite(n)) return n;
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function firstText(...vals) {
  for (const v of vals) {
    const s = txt(v).trim();
    if (s) return s;
  }
  return '';
}

function parseFiniteNum(raw) {
  const s = txt(raw).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** 严格解析非负安全整数（同口径拒绝数组、对象、布尔、负数与小数，供 reader.js 与 actions.js 共用）。 */
export function parseNonNegSafeInt(raw) {
  const s = txt(raw).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/**
 * 复算「期待汇合」亮灯态（前端亮灯口径：0 <= turnIndex - reqTurn <= 12，允许首轮 reqTurn === 0；
 * 若领衔在场/退池/静音/屏蔽，或合并传信已置 已获知: true 且 lastRumorTurn > reqTurn，均不亮假灯）。
 */
export function isReunionActive(cur, rawTurn, turnIndex, rumorTurnInfo = null) {
  if (!cur || cur.retiring || cur.muted || cur.present || cur.blocked) return false;
  const reqTurn = parseNonNegSafeInt(rawTurn);
  if (reqTurn === null) return false;
  const diff = turnIndex - reqTurn;
  if (diff < 0 || diff > WB_CFG.reunionTtlTurns) return false;
  if (
    rumorTurnInfo
    && rumorTurnInfo.hasValidRumorTurn
    && rumorTurnInfo.lastRumorTurn > reqTurn
    && cur.known
    && (!rumorTurnInfo.lastRumorName || rumorTurnInfo.lastRumorName === cur.name)
  ) {
    return false;
  }
  return true;
}

export function normalizeDay(raw) {
  const s = txt(raw).trim();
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
}

export function parseEraYmd(raw) {
  const s = txt(raw).trim();
  if (
    !s
    || /(?:^|[^a-zA-Z0-9_])[vV]\d+\.\d+(?:\.\d+)?/.test(s)
    || /(?:^|[^\d])-\s*\d+\s*年/.test(s)
    || /^\s*-\d+[-/.]/.test(s)
  ) return null;
  const norm = normalizeDay(s);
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
  return { era, y, mo, d, ord: y * 365 + MONTH_PREFIX[mo - 1] + d };
}

export function diffDays(fromRaw, toRaw) {
  const a = parseEraYmd(fromRaw);
  const b = parseEraYmd(toRaw);
  if (!a || !b) return null;
  if (a.era && b.era && a.era !== b.era) return null;
  return b.ord - a.ord;
}

// === 主地名归一化（与 worldbook/25-pool-and-gate.js 同口径） ===
const REGION_SUFFIX_RE = /(?:[境域国洲州陆省邦领郡区]|[东南西北中]部)$/;
const OWNERLESS_LOC_SET = new Set([
  '未知地点', '房间', '屋内', '室内', '室外', '屋外', '路上', '路边', '走廊',
  '门口', '附近', '这里', '那里', '原处', '某处', '外面', '里面', '街上', '街道',
  '大厅', '大堂',
]);
const LOC_POS_SUFFIX_RE = /(?:门口|门外|门前|里面|内部|附近|大厅|大堂|一楼|二楼|三楼|室内|室外|楼上|楼下)$/;

function stripLocPosSuffix(seg) {
  let cur = seg;
  for (let i = 0; i < 3; i += 1) {
    const trimmed = cur.replace(LOC_POS_SUFFIX_RE, '');
    if (trimmed === cur || trimmed.length < 2 || OWNERLESS_LOC_SET.has(trimmed)) break;
    cur = trimmed;
  }
  return cur;
}

export function normalizeMainLoc(rawLoc) {
  const s = txt(rawLoc).trim();
  if (!s || OWNERLESS_LOC_SET.has(s)) return '';
  const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  if (!parts.length || OWNERLESS_LOC_SET.has(parts[0])) return '';
  if (parts.length >= 2 && REGION_SUFFIX_RE.test(parts[0])) {
    if (OWNERLESS_LOC_SET.has(parts[1])) return '';
    if (parts.length >= 3 && REGION_SUFFIX_RE.test(parts[1])) {
      if (OWNERLESS_LOC_SET.has(parts[2])) return '';
      const leaf = stripLocPosSuffix(parts[2]);
      return OWNERLESS_LOC_SET.has(leaf) ? '' : `${parts[0]}·${parts[1]}·${leaf}`;
    }
    const mid = stripLocPosSuffix(parts[1]);
    return OWNERLESS_LOC_SET.has(mid) ? '' : `${parts[0]}·${mid}`;
  }
  const core = stripLocPosSuffix(parts[0]);
  if (OWNERLESS_LOC_SET.has(core)) return '';
  return core.length >= 2 ? core : s;
}

// === 信息隔绝、精简地名与安全城镇判定（与 worldbook/26-rumor-mail.js 及《任务助手》shared/geo.js 同口径） ===
const RUMOR_HARD_ISOLATED_RE = /(?:卧室|主卧|次卧|客房|套房|房间|浴室|书房|寝室|私室|闺房|地牢|地下城|地城|密室|牢房|监狱|暗牢|监牢|囚室|墓穴|陵寝|地宫|古墓|深渊|禁地|洞窟|洞穴|山洞|矿洞|矿坑|密道|暗道|下水道|地下水渠|地下室|地窖|绝壁|秘境|遗迹|废墟|荒村|废村|无人区|深海|公海|孤岛|巢穴|魔窟|祭坛|迷宫|向日葵之居|图书馆之梦|虚空回廊|虚空万藏|白梦之庭|禁忌书库|迷宫书库|真理图书馆|纯白庭院|黄金摇篮|摇篮之梦|源石摇篮|UNN演播室|银钥之门|银钥秘匣|遥远的幻梦境|幻梦境|拉曼查原野|夜梦咖啡馆|雪下小屋|荒废神国|诸神之国度|神国|世界之外|位面之外|现世之外|界外|虚海|空间夹缝|次元夹缝|时空夹缝|时间夹缝|虚空夹缝|虚空之中|星界|(?:意识|精神|心象|灵魂|系统|命定|个人|私人|专属|随身|独立|隐藏|折叠|储物|口袋|梦境|次元|异|亚|纯白|空白|秘境)空间|(?:次|半|亚|异|独立|私人|专属)位面|小世界|掌中界|里世界|镜中界|梦境世界|梦界|心象风景|心象世界)/i;
const RUMOR_ISOLATED_EXACT_SEG_RE = /^(?:梦境|虚空|异界|心象)$/;
const RUMOR_KNOWN_HUB_SEG_RE = /^(?:黑沼镇|第一前哨站|文明哨站|黑色据点|白色据点|边陲之国|比比喇泊|圣都梵尼亚|山脚聚集地|镇海坝|黑方舟|艾瑟嘉德|卢泰西亚|阿兹哈尔|阿勒穆特|拜特·?纳尔|达尔·?苏克|琥珀加德|艾尔文海姆|梵尼亚|巡天王庭|巡天巨兽|潮汐王座|珍珠湾|眠根谷|曙光瞭望|白石修道院|苍籁剧场|凛冬大学)$/;
const RUMOR_KNOWN_WILD_SEG_RE = /^(?:无尽树海|永寂雷林|无尽地城|生态瓶|恐龙生态瓶|埋骨圣所|龙骨丘陵|真菌洼地|臭鱼窝|诺瓦尔河(?:流域|水域)?|悲鸣沼泽|伯恩·?瑞瑟喃斯|骸响之都|骸骨之都|碎星群岛|落星之岛|永冻冰原|永冻平原(?:北部|南部)|龙脊山脉|龙眠之地|泣歌云海|艾琉德雷姆·?尼尔|泣空遗迹|克摩什(?:大陆)?|龙头大陆|巨龙大陆|绝望之巢|巨龙之井|金蚀荒海|钢脊山脉|无尽风痕草原|低语针叶(?:森林|林带|林)|放逐之地|北部冻海|巨大旋涡|碎冕冰脊|赤金沙海|鹰之山脉|北部边境带|烁露林间|冬帷林海|风泣雪原|月隐谷原|鹿鸣峡湾|诸王陵寝)(?:外围|外层|浅层|中层|深层|边缘|内部|核心区)?$/;
const RUMOR_HUB_LOC_RE = /(?:城|镇|村|港|堡|(?:^|[^机])关|渡|京|都|营地|驿站|前哨站|哨站|哨所|据点|酒馆|旅馆|旅店|客栈|大厅|大堂|集市|市场|广场|公会|行会|商会|学院|修道院|教堂|神殿|码头|街|坊|店|铺|庄园|府邸|宅邸|府|宫|院)/g;
const RUMOR_WILD_LOC_RE = /(?:荒野|荒原|荒漠|沙漠|大漠|戈壁|森林|深林|密林|丛林|树海|林海|雪原|冰原|冰脊|沼泽|沼地|峡谷|山谷|山脉|深山|群山|海域|裂隙|荒郊|郊外|山道|林间|林中|旷野)/g;
const COMPACT_PREFIX_SKIP_RE = /(?:大陆|大区|帝国|王国|联盟|公国|法环|群岛|省|行省|州|郡|领|自治区|特区|行政区|[东南西北中]部)$/;

function lastRegexMatchEnd(re, text) {
  re.lastIndex = 0;
  let lastEnd = -1;
  let m = re.exec(text);
  while (m) {
    lastEnd = m.index + m[0].length;
    m = re.exec(text);
  }
  return lastEnd;
}

export function formatCompactLocation(rawLoc) {
  const s = txt(rawLoc).trim();
  if (!s) return '';
  const segs = s.split(/[-－—>＞/／·•・\n]+/).map((p) => p.trim()).filter(Boolean);
  if (segs.length <= 2) return segs.join(' · ') || s;
  let start = 0;
  while (start < segs.length - 1 && COMPACT_PREFIX_SKIP_RE.test(segs[start])) {
    start += 1;
  }
  const rest = segs.slice(start);
  if (rest.length <= 2) return rest.join(' · ');
  return `${rest[0]} · ${rest[rest.length - 1]}`;
}

export function isRumorIsolatedLocation(worldLoc, { godNationName = '' } = {}) {
  const loc = txt(worldLoc).trim();
  if (!loc || OWNERLESS_LOC_SET.has(loc)) return true;
  const parts = loc.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  const godName = txt(godNationName).trim();
  if (godName.length >= 2 && (loc === godName || parts.includes(godName))) return true;
  if (parts.some((seg) => RUMOR_ISOLATED_EXACT_SEG_RE.test(seg))) return true;
  if (RUMOR_HARD_ISOLATED_RE.test(loc)) return true;
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const seg = parts[i];
    if (RUMOR_KNOWN_WILD_SEG_RE.test(seg)) return true;
    if (RUMOR_KNOWN_HUB_SEG_RE.test(seg)) return false;
    const hubEnd = lastRegexMatchEnd(RUMOR_HUB_LOC_RE, seg);
    const wildEnd = lastRegexMatchEnd(RUMOR_WILD_LOC_RE, seg);
    if (hubEnd < 0 && wildEnd < 0) continue;
    return !(hubEnd > wildEnd);
  }
  return true;
}

// === 战斗态判定（与 worldbook/10-adapter.js 同口径） ===
const COMBAT_DURATION_RE = /^(?:直至|直到)?(?:本场)?战斗结束$/;
const COMBAT_PANEL_TOKENS = ['{战前资源推演}', '{资源总结}', '{战况总览}', '{行动顺序}', '{战术动作}', '{攻击行动}'];
const COT_TAG_GROUP = 'think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|recorder_thinking|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考';
const COT_BLOCK_RE = new RegExp(`<(${COT_TAG_GROUP})(?=[\\s>])[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const COT_ORPHAN_CLOSE_RE = new RegExp(`^[\\s\\S]*?<\\/(?:${COT_TAG_GROUP})>\\s*`, 'i');

function stripCombatNoise(raw) {
  let s = txt(raw)
    .replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, ' ')
    .replace(COT_BLOCK_RE, ' ')
    .replace(/\x3c!--[\s\S]*?-->/g, ' ');
  const trimmed = s.trimStart();
  const m = trimmed.match(COT_ORPHAN_CLOSE_RE);
  if (m) {
    const rest = trimmed.slice(m[0].length);
    if (rest.trim().length >= 20) s = rest;
  }
  return s;
}

function hasCombatStatusEffect(rawStatus) {
  const map = obj(rawStatus);
  for (const [k, v] of Object.entries(map)) {
    if (!k || UNSAFE_KEYS.has(k)) continue;
    const dur = txt(obj(v)['剩余时间']).trim();
    if (dur && COMBAT_DURATION_RE.test(dur)) return true;
  }
  return false;
}

function lastIndexOfAny(text, tokens) {
  let maxIdx = -1;
  for (const t of tokens) {
    const idx = text.lastIndexOf(t);
    if (idx > maxIdx) maxIdx = idx;
  }
  return maxIdx;
}

function isPresentWindowReached(daysElapsed, turnsElapsed, reqDays, reqTurns, hardDays, hardTurns) {
  if (daysElapsed !== null && daysElapsed < 0) return true;
  if (daysElapsed === null && turnsElapsed === null) return true;
  if (daysElapsed !== null && daysElapsed >= hardDays) return true;
  if (turnsElapsed !== null && turnsElapsed >= hardTurns) return true;
  if (daysElapsed !== null && turnsElapsed !== null) {
    return daysElapsed >= reqDays && turnsElapsed >= reqTurns;
  }
  if (daysElapsed !== null) return daysElapsed >= reqDays;
  return turnsElapsed >= reqTurns;
}

/** 生成客观、不穿帮的记录时间戳（如「12月4日更新」），避免相对天数跨午夜违和。 */
export function formatRecordStamp({ lastDay = '', currentDay = '', lastTurn = null } = {}) {
  const cur = currentDay ? parseEraYmd(currentDay) : null;
  const last = lastDay ? parseEraYmd(lastDay) : null;
  if (last) {
    const sameYear = cur && cur.era === last.era && cur.y === last.y;
    const dateLabel = sameYear ? `${last.mo}月${last.d}日` : `${last.y}年${last.mo}月${last.d}日`;
    return `${dateLabel}更新`;
  }
  if (lastTurn !== null && Number.isFinite(lastTurn) && lastTurn > 0) {
    return `第 ${lastTurn} 回合更新`;
  }
  return '';
}

/** 格式化文字时间感（零倒计时、零进度条；区分在场同行与跨午夜刚离场体感）。 */
export function formatActivityTimeText({ present = false, elapsed, turnsElapsed, isClockUnusable }) {
  if (present) {
    if (isClockUnusable || elapsed === null || elapsed <= 0 || (turnsElapsed !== null && turnsElapsed <= 3)) {
      return '此刻正同行';
    }
    if (elapsed === 1) return '同行中 · 昨日记下';
    return `同行中 · ${elapsed} 天前记下`;
  }
  if (!isClockUnusable && elapsed !== null) {
    if (elapsed === 0) return '今日刚有动静';
    if (elapsed === 1 && turnsElapsed !== null && turnsElapsed <= 2) return '不久前刚有动静';
    if (elapsed === 1) return '昨日有动静';
    return `约 ${elapsed} 天前有动静`;
  }
  if (turnsElapsed !== null) {
    if (turnsElapsed === 0) return '方才刚有动静';
    if (turnsElapsed <= 2) return '不久前刚有动静';
    return `约 ${turnsElapsed} 轮前有动静`;
  }
  return '近期曾有动静';
}

/**
 * 纯只读解析当前存档的群像视图模型。
 * @param {{ statData?: object, chat?: Array, eventHooks?: object|null }} input
 */
export function buildEnsembleViewModel({ statData = {}, chat = [], eventHooks = null } = {}) {
  const sd = obj(statData);
  const chatList = Array.isArray(chat) ? chat : [];
  const nonSysMsgs = chatList.filter((m) => m && !m.is_system);
  const nonSysMsgCount = nonSysMsgs.length;
  const hiddenUserMsgCount = chatList.filter((m) => m && m.is_system && m.is_user === true).length;
  const bondProgressMsgCount = nonSysMsgCount + hiddenUserMsgCount * 2;
  const lastNonSysIsAi = nonSysMsgs.length > 0 && nonSysMsgs[nonSysMsgs.length - 1].is_user === false;
  const storyTurnMsgCount = lastNonSysIsAi ? Math.max(0, bondProgressMsgCount - 1) : bondProgressMsgCount;
  const userMsgs = chatList.filter((m) => m && m.is_user === true);
  const turnIndex = userMsgs.length > 0 ? userMsgs.length : Math.floor(nonSysMsgCount / 2);

  let lastUserIdx = -1;
  for (let i = chatList.length - 1; i >= 0; i -= 1) {
    if (chatList[i] && chatList[i].is_user === true) {
      lastUserIdx = i;
      break;
    }
  }

  const world = obj(sd['世界']);
  const currentDay = normalizeDay(world['时间']);
  const worldLoc = txt(world['地点']).trim();
  const evRoot = obj(sd['事件']);
  const mainEventActive = evRoot['开启'] === true && evRoot['结束'] !== true;

  // 1. 读取原卡 /关系列表（严格过滤 _隐藏）
  const relRoot = obj(sd['关系列表']);
  const relMap = Object.create(null);
  const relList = [];
  let relRawTotal = 0;
  let hasPartnerCombatStatus = false;
  for (const [rawName, rawVal] of Object.entries(relRoot)) {
    const name = txt(rawName).trim();
    if (!name || UNSAFE_KEYS.has(name)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    relRawTotal += 1;
    if (rawVal['_隐藏'] === true) continue;
    if (!hasPartnerCombatStatus && rawVal['在场'] === true && hasCombatStatusEffect(rawVal['状态效果'])) {
      hasPartnerCombatStatus = true;
    }
    const idParts = [];
    const rawId = txt(rawVal['身份']).trim();
    const rawJob = txt(rawVal['职业']).trim();
    if (rawId) idParts.push(rawId);
    if (rawJob && rawJob !== rawId) idParts.push(rawJob);
    const rec = {
      name,
      present: rawVal['在场'] === true,
      contracted: rawVal['命定契约'] === true,
      affection: num(rawVal['好感度']),
      identity: idParts.join(' / '),
      upstreamRelease: false,
      muted: false,
      postCloseQuiet: false,
      upstreamReason: '',
      storyLatestArc: null,
      orderIdx: relList.length,
    };
    relMap[name] = rec;
    relList.push(rec);
  }

  // 2. 战斗态判定
  const priorVisibleAi = lastUserIdx >= 0
    ? chatList.slice(0, lastUserIdx).filter((m) => m && !m.is_system && m.is_user === false)
    : (() => {
      const allVisibleAi = nonSysMsgs.filter((m) => m.is_user === false);
      return allVisibleAi.length === 1 ? allVisibleAi : [];
    })();
  const lastPriorAiCombatText = priorVisibleAi.length
    ? stripCombatNoise(priorVisibleAi[priorVisibleAi.length - 1].mes)
    : '';
  const inCombat = (() => {
    const playerObj = obj(sd['主角']);
    if (hasPartnerCombatStatus || hasCombatStatusEffect(playerObj['状态效果'])) return true;
    if (!lastPriorAiCombatText) return false;
    const startIdx = lastIndexOfAny(lastPriorAiCombatText, COMBAT_PANEL_TOKENS);
    const endIdx = lastPriorAiCombatText.lastIndexOf('{战斗结算}');
    return startIdx !== -1 && startIdx > endIdx;
  })();

  // 3. 上游《任务助手》只读礼让复算（对齐 15-upstream-yield.js）
  const resolveUpstreamName = (raw, allowPrefix = false) => {
    const s = txt(raw).trim();
    if (!s || UNSAFE_KEYS.has(s)) return '';
    if (relMap[s]) return s;
    if (!allowPrefix || s.length < 2 || /[·•・‧･.\s/\\\-（()）]/.test(s)) return '';
    let matched = '';
    for (const r of relList) {
      const stripped = r.name.replace(/[（(][^）)]*[）)]/g, ' ').trim();
      const firstSeg = stripped.split(/[·•・‧･.\s/\\-]+/).filter(Boolean)[0] || '';
      if (firstSeg === s) {
        if (matched) return '';
        matched = r.name;
      }
    }
    return matched;
  };
  const parseBondTier = (raw) => {
    if (raw === 100 || raw === '100' || /100|终章|归宿/.test(txt(raw))) return 100;
    if (raw === 50 || raw === '50' || /50|破冰|溯心/.test(txt(raw))) return 50;
    return 0;
  };
  const normStoryStage = (raw) => {
    const s = txt(raw).trim();
    if (/终局|终幕|结局|收束|最终/.test(s)) return '终局';
    if (/变局|转折|深入|二幕|中段/.test(s)) return '变局';
    return '起势';
  };
  const parseStorySeason = (raw) => {
    const n = parseFiniteNum(raw);
    return n !== null && n >= 1 ? Math.min(WB_CFG.storyMaxSeasons, Math.floor(n)) : 1;
  };

  let bondIs100Active = false;
  let storyClimaxQuiet = false;
  let storyHookYield = false;
  const qb = obj(evRoot['任务情报板']);
  const bond = obj(qb['羁绊']);
  const story = obj(qb['剧情']);

  const checkHookYield = (rawHooks) => {
    if (!rawHooks || typeof rawHooks !== 'object' || Array.isArray(rawHooks)) return;
    for (const [rawId, rawCfg] of Object.entries(rawHooks)) {
      const hid = txt(rawId).trim();
      if (!hid || UNSAFE_KEYS.has(hid)) continue;
      if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue;
      if (rawCfg.active !== true) continue;
      if (rawCfg.yieldMainBoard === true) {
        storyHookYield = true;
        return;
      }
      const st = rawCfg.story;
      if (st && typeof st === 'object' && !Array.isArray(st) && st.yield === true) {
        storyHookYield = true;
        return;
      }
    }
  };
  checkHookYield(eventHooks);
  if (!storyHookYield) checkHookYield(qb['事件链配置']);

  const normListToSet = (arr) => {
    const out = new Set();
    if (!Array.isArray(arr)) return out;
    for (const item of arr) {
      const raw = txt(item).trim();
      if (!raw || UNSAFE_KEYS.has(raw)) continue;
      out.add(resolveUpstreamName(raw, true) || raw);
    }
    return out;
  };
  const disabledSet = normListToSet(bond['已关闭']);
  const done100Set = normListToSet(bond['结案100']);
  const retiredSet = normListToSet(bond['已退场']);
  for (const name of retiredSet) {
    if (relMap[name]) {
      relMap[name].upstreamRelease = true;
      relMap[name].muted = true;
      relMap[name].upstreamReason = '专属羁绊已退场';
    }
  }

  const sSettled = obj(story['已结算间章']);
  const settledId = firstText(sSettled['id'], sSettled['编号']);
  const settledUntil = parseFiniteNum(sSettled['至消息数']);
  const latestByHero = Object.create(null);
  const heroSeasonMax = Object.create(null);
  const storyRetiredSet = new Set();
  if (Array.isArray(story['已完结'])) {
    for (const rawItem of story['已完结']) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const heroKey = resolveUpstreamName(firstText(rawItem['主角名'], rawItem['主角']), true);
      if (!heroKey) continue;
      const season = parseStorySeason(rawItem['季数']);
      if (!heroSeasonMax[heroKey] || season > heroSeasonMax[heroKey]) heroSeasonMax[heroKey] = season;
      latestByHero[heroKey] = {
        id: firstText(rawItem['id'], rawItem['编号']),
        title: txt(rawItem['标题']).trim(),
        ending: txt(rawItem['结局']).trim(),
        date: normalizeDay(rawItem['结案日']) || normalizeDay(rawItem['日期']),
        closedMsg: parseFiniteNum(rawItem['结案消息数']),
        season,
      };
    }
    for (const [heroKey, maxS] of Object.entries(heroSeasonMax)) {
      if (maxS >= WB_CFG.storyMaxSeasons) storyRetiredSet.add(heroKey);
    }
  }

  const bondActive = obj(bond['进行中']);
  const bondActRaw = txt(bondActive['角色']).trim();
  const bondActChar = resolveUpstreamName(bondActRaw, true) || bondActRaw;
  const bondActTier = parseBondTier(bondActive['档位']);
  const bondActValid = !!(
    bondActChar
    && bondActTier > 0
    && !UNSAFE_KEYS.has(bondActChar)
    && !disabledSet.has(bondActChar)
    && !retiredSet.has(bondActChar)
    && !(bondActTier === 100 && done100Set.has(bondActChar))
  );
  if (bondActValid) {
    if (relMap[bondActChar]) {
      relMap[bondActChar].muted = true;
      relMap[bondActChar].upstreamReason = bondActTier === 100 ? '正在经历深层羁绊终章' : '正在经历专属羁绊剧情';
    }
    if (bondActTier === 100) bondIs100Active = true;
  } else {
    const bondPending = obj(bond['待开启']);
    const bondPendRaw = txt(bondPending['角色']).trim();
    const bondPendChar = resolveUpstreamName(bondPendRaw, true) || bondPendRaw;
    const bondPendTier = parseBondTier(bondPending['档位']);
    const bondPendValid = !!(
      bondPendChar
      && bondPendTier > 0
      && !UNSAFE_KEYS.has(bondPendChar)
      && !disabledSet.has(bondPendChar)
      && !retiredSet.has(bondPendChar)
      && !(bondPendTier === 100 && done100Set.has(bondPendChar))
    );
    if (bondPendValid) {
      const pendMsg = parseFiniteNum(bondPending['消息数']);
      const expired = pendMsg !== null && bondProgressMsgCount > pendMsg + 2;
      if (!expired && relMap[bondPendChar]) {
        relMap[bondPendChar].muted = true;
        relMap[bondPendChar].upstreamReason = '专属羁绊即将展开';
      }
    }
  }

  const sAct = obj(story['进行中']);
  const sActTitle = txt(sAct['标题']).trim();
  const sActHeroObj = obj(sAct['主角']);
  const sActHeroRaw = firstText(sActHeroObj['姓名'], sActHeroObj['名字'], sAct['主角名']);
  if (sActTitle || sActHeroRaw) {
    const sActHero = resolveUpstreamName(sActHeroRaw, true);
    if (sActHero && relMap[sActHero]) {
      relMap[sActHero].upstreamRelease = true;
      relMap[sActHero].muted = true;
      relMap[sActHero].upstreamReason = sActTitle ? `专属篇章「${sActTitle}」进行中` : '专属篇章进行中';
    }
    if (
      normStoryStage(sAct['阶段']) === '终局'
      && sAct['分道'] !== true
      && !mainEventActive
      && !bondIs100Active
      && !storyHookYield
    ) {
      storyClimaxQuiet = true;
    }
  } else {
    const sPend = obj(story['待开启']);
    const sPendRoleRaw = firstText(sPend['角色名'], sPend['角色']);
    const sPendMsg = parseFiniteNum(sPend['消息数']);
    const sPendExpired = sPendMsg !== null && bondProgressMsgCount > sPendMsg + WB_CFG.storyPendingExpireMsgs;
    if (sPendRoleRaw && !sPendExpired) {
      const sPendRole = resolveUpstreamName(sPendRoleRaw, true);
      if (sPendRole && !storyRetiredSet.has(sPendRole) && relMap[sPendRole]) {
        relMap[sPendRole].muted = true;
        relMap[sPendRole].upstreamReason = '专属篇章即将启幕';
      }
    }
    const sOmen = obj(story['前兆']);
    if (txt(sOmen['标题']).trim() || txt(sOmen['引子']).trim()) {
      const sOmenKind = txt(sOmen['形态']).trim();
      const sOmenHero = resolveUpstreamName(firstText(sOmen['主角名'], sOmen['主角']), true);
      const sOmenAlias = resolveUpstreamName(sOmen['称呼'], false);
      const sOmenLocked = sOmen['锁定'] === true;
      const sOmenWakeMsg = parseFiniteNum(sOmen['续接消息数']);
      const sOmenMsg = parseFiniteNum(sOmen['消息数']);
      const sOmenMute = sOmenKind !== '擦肩'
        || sOmenLocked
        || (sOmenWakeMsg !== null && storyTurnMsgCount <= sOmenWakeMsg + WB_CFG.storyPendingExpireMsgs)
        || (sOmenMsg === null || storyTurnMsgCount <= sOmenMsg + WB_CFG.storyEncounterMuteMsgs);
      if (sOmenMute) {
        if (sOmenHero && !storyRetiredSet.has(sOmenHero) && relMap[sOmenHero]) {
          relMap[sOmenHero].muted = true;
          relMap[sOmenHero].upstreamReason = '专属篇章前兆酝酿中';
        }
        if (sOmenAlias && !storyRetiredSet.has(sOmenAlias) && relMap[sOmenAlias]) {
          relMap[sOmenAlias].muted = true;
          relMap[sOmenAlias].upstreamReason = '专属篇章前兆酝酿中';
        }
      }
    }
  }

  for (const [heroKey, latest] of Object.entries(latestByHero)) {
    const rec = relMap[heroKey];
    if (!rec) continue;
    const hasClosedMsg = latest.closedMsg !== null && latest.closedMsg >= 0;
    const rawMsgDelta = hasClosedMsg ? (storyTurnMsgCount - latest.closedMsg) : null;
    const validMsgDelta = rawMsgDelta !== null && rawMsgDelta >= 0 ? rawMsgDelta : null;
    let inAfterglow = false;
    if (hasClosedMsg) {
      inAfterglow = rawMsgDelta >= 0 && rawMsgDelta < WB_CFG.storyAfterglowMsgs;
    } else if (settledId && latest.id && settledId === latest.id && settledUntil !== null) {
      inAfterglow = storyTurnMsgCount < settledUntil;
    } else {
      inAfterglow = Boolean(latest.date && currentDay && latest.date === currentDay);
    }
    const rawDays = latest.date && currentDay ? diffDays(latest.date, currentDay) : null;
    const validDays = rawDays !== null && rawDays >= 0 ? rawDays : null;
    rec.storyLatestArc = { ...latest, inAfterglow, days: validDays, msgDelta: validMsgDelta };
    rec.postCloseQuiet = rec.present
      ? inAfterglow
      : (inAfterglow
        || (validDays !== null && validDays < WB_CFG.storyPostCloseAbsentQuietDays)
        || (validDays === null && validMsgDelta !== null && validMsgDelta < WB_CFG.recentMentionWindow));
    if (rec.postCloseQuiet && !rec.upstreamReason) {
      rec.upstreamReason = '专属篇章刚落幕，稍作沉淀';
    }
  }

  // 4. 解析 /事件/群像助手 与 /配置（实时过滤删隐角色，不占额）
  const hasRoot = !!(evRoot['群像助手'] && typeof evRoot['群像助手'] === 'object' && !Array.isArray(evRoot['群像助手']));
  const root = hasRoot ? evRoot['群像助手'] : {};
  const activeRaw = obj(root['活跃']);
  const cooldownRaw = obj(root['冷却']);
  const imprintRaw = obj(root['印记']);
  const configRaw = obj(root['配置']);
  const lastRumorRaw = obj(root['上次传闻']);
  const hasLastRumorObj = !!(root['上次传闻'] && typeof root['上次传闻'] === 'object' && !Array.isArray(root['上次传闻']));

  const blockedSet = new Set();
  const blockedList = [];
  if (Array.isArray(configRaw['屏蔽'])) {
    for (const raw of configRaw['屏蔽']) {
      const name = txt(raw).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name)) continue;
      if (relRawTotal > 0 && !relMap[name]) continue;
      blockedSet.add(name);
      blockedList.push(name);
      if (blockedList.length >= WB_CFG.maxBlockedChars) break;
    }
  }

  const lockedSet = new Set();
  const lockedList = [];
  if (Array.isArray(configRaw['锁定'])) {
    for (const raw of configRaw['锁定']) {
      const name = txt(raw).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || lockedSet.has(name)) continue;
      if (relRawTotal > 0 && !relMap[name]) continue;
      lockedSet.add(name);
      lockedList.push(name);
      if (lockedList.length >= WB_CFG.maxLockedChars) break;
    }
  }

  const effExpeditionQuota = (() => {
    const raw = configRaw['远征上限'];
    if (raw === undefined || raw === null || raw === '') return WB_CFG.maxExpeditionQuota;
    const s = txt(raw).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return WB_CFG.maxExpeditionQuota;
    return Math.min(WB_CFG.maxExpeditionQuotaCap, Math.max(1, Math.trunc(Number(s))));
  })();

  const effMaxImprints = (() => {
    const raw = configRaw['印记上限'];
    if (raw === undefined || raw === null || raw === '') return WB_CFG.maxImprints;
    const s = txt(raw).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return WB_CFG.maxImprints;
    return Math.min(WB_CFG.maxImprintsCap, Math.max(WB_CFG.minImprintsCap, Math.trunc(Number(s))));
  })();

  const effSplitThreshold = (() => {
    const raw = configRaw['随行阈值'];
    if (typeof raw !== 'number' || !Number.isInteger(raw)) return WB_CFG.splitThresholdDefault;
    if (raw === 0 || (raw >= WB_CFG.splitThresholdMin && raw <= WB_CFG.splitThresholdMax)) return raw;
    return WB_CFG.splitThresholdDefault;
  })();

  // 预解析上次传闻轮次与发信人名，供 期待汇合 亮灯复算与诊断复用
  const lastRumorDay = hasLastRumorObj ? normalizeDay(lastRumorRaw['日']) : '';
  const parsedLastRumorTurn = hasLastRumorObj ? parseNonNegSafeInt(lastRumorRaw['轮']) : null;
  const lastRumorName = hasLastRumorObj ? txt(lastRumorRaw['人']).trim() : '';
  const rumorTurnInfo = {
    hasValidRumorTurn: parsedLastRumorTurn !== null,
    lastRumorTurn: parsedLastRumorTurn,
    lastRumorName,
  };

  // 5. 两遍扫描活跃池（100% 对齐 worldbook/20-state-core.js 同口径只读清洗 同行，彻底防 T+1 泄露 _隐藏 角色名）
  const activeMap = Object.create(null);
  const activeMemberMap = Object.create(null);
  const peerOwnerMap = Object.create(null);
  const activeEntries = [];
  let legacyNullRetireCount = 0;
  let inPresentTeamGap = false;

  // Pass 1：先登记全部合法领衔活跃槽，确保独立活跃槽永远优先于同行挂载
  for (const [rawKey, rawRec] of Object.entries(activeRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    const rel = relMap[name] || null;
    if (relRawTotal > 0 && !rel) continue;
    const rawType = txt(rawRec['类型']).trim();
    const type = rawType === '远征' ? '远征' : (rawType === '流动' ? '流动' : '定居');
    const loc = txt(rawRec['地点']).trim() || (rel?.present ? worldLoc : '未知地点');
    const stageNum = Math.trunc(num(rawRec['阶段']));
    const stage = stageNum > 4 ? 4 : (stageNum < 1 ? 1 : stageNum);
    const goal = txt(rawRec['目标']).trim();
    const status = txt(rawRec['现状']).trim();
    const lastDay = normalizeDay(rawRec['上次推进日']);
    const known = !isExplicitFalse(rawRec['已获知']);
    const elapsed = currentDay && lastDay ? diffDays(lastDay, currentDay) : null;
    const lastTurn = parseNonNegSafeInt(rawRec['上次推进轮']);
    const turnsElapsed = lastTurn !== null && turnIndex >= lastTurn ? (turnIndex - lastTurn) : null;
    const isClockUnusable = elapsed === null || elapsed < 0;

    const entry = {
      name,
      rel,
      present: Boolean(rel?.present),
      contracted: Boolean(rel?.contracted),
      affection: rel ? rel.affection : 0,
      identity: rel ? rel.identity : '',
      muted: Boolean(rel?.muted),
      upstreamRelease: Boolean(rel?.upstreamRelease),
      upstreamReason: rel ? rel.upstreamReason : '',
      blocked: blockedSet.has(name),
      locked: lockedSet.has(name),
      type,
      loc,
      compactLoc: formatCompactLocation(loc) || loc,
      mainLoc: normalizeMainLoc(loc),
      stage,
      goal,
      status,
      lastDay,
      lastTurn,
      elapsed,
      turnsElapsed,
      isClockUnusable,
      known,
      retiring: false,
      hasRawPeersProp: Object.prototype.hasOwnProperty.call(rawRec, '同行'),
      rawPeers: rawRec['同行'],
      peers: [],
      hasContractedMember: Boolean(rel?.contracted),
      timeText: formatActivityTimeText({ present: Boolean(rel?.present), elapsed, turnsElapsed, isClockUnusable }),
      recordStamp: formatRecordStamp({ present: Boolean(rel?.present), lastDay, currentDay, lastTurn }),
      manualAdvance: false,
      reunionActive: false,
      reunionTurn: null,
      sameLocPeers: [],
      orderIdx: rel ? rel.orderIdx : 9999,
    };
    activeMap[name] = entry;
    activeMemberMap[name] = entry;
    activeEntries.push(entry);
  }

  // Pass 2：按领衔顺序确定性只读清洗 同行，派生 peerOwnerMap / activeMemberMap 与组级超期退池判定（待退槽释放占坑）
  for (const entry of activeEntries) {
    const validPeerNames = [];
    const validPeerRels = [];
    if (!entry.muted && !entry.blocked && entry.hasRawPeersProp && Array.isArray(entry.rawPeers)) {
      for (const rawItem of entry.rawPeers) {
        if (typeof rawItem !== 'string') continue;
        const pName = rawItem.trim();
        if (!pName || rawItem !== pName || UNSAFE_KEYS.has(pName)) continue;
        if (pName === entry.name || activeMap[pName] || peerOwnerMap[pName]) continue;
        const pRel = relMap[pName] || null;
        if ((relRawTotal > 0 && !pRel) || blockedSet.has(pName) || (pRel && pRel.upstreamRelease)) continue;
        if (validPeerNames.length >= WB_CFG.maxPeersPerSlot) continue;
        validPeerNames.push(pName);
        if (pRel) validPeerRels.push(pRel);
        peerOwnerMap[pName] = entry.name;
        activeMemberMap[pName] = entry;
      }
    }
    entry.peers = validPeerNames;
    entry.hasContractedMember = Boolean(entry.contracted || validPeerRels.some((p) => p.contracted));

    const retireStaleDays = entry.type === '远征'
      ? WB_CFG.expeditionRetireStaleDays
      : (entry.hasContractedMember
        ? WB_CFG.contractedRetireStaleDays
        : (entry.type === '流动' ? WB_CFG.mobileRetireStaleDays : WB_CFG.settledRetireStaleDays));
    const retireStaleTurns = entry.type === '远征'
      ? WB_CFG.expeditionRetireStaleTurns
      : (entry.hasContractedMember
        ? WB_CFG.contractedRetireStaleTurns
        : (entry.type === '流动' ? WB_CFG.mobileRetireStaleTurns : WB_CFG.settledRetireStaleTurns));
    const isDayRetireDue = !entry.isClockUnusable && entry.elapsed >= retireStaleDays;
    const isTurnCountRetireDue = entry.isClockUnusable
      && !entry.present
      && entry.turnsElapsed !== null
      && entry.turnsElapsed >= retireStaleTurns;
    const canLegacyNullRetire = !entry.muted
      && entry.stage >= 4
      && !entry.known
      && entry.isClockUnusable
      && !entry.present
      && entry.turnsElapsed === null
      && legacyNullRetireCount < WB_CFG.legacyNullRetirePerTurn;
    if (canLegacyNullRetire) legacyNullRetireCount += 1;
    const isNormalRetireDue = !entry.muted
      && entry.stage >= 4
      && (entry.known || isDayRetireDue || isTurnCountRetireDue || canLegacyNullRetire);
    const retiring = Boolean(entry.upstreamRelease || isNormalRetireDue);
    entry.retiring = retiring;
    if (retiring) {
      // 对齐 TC16：待退槽释放 peerOwnerMap 占坑，防止误伤后续正常槽的合法同行
      for (const pName of validPeerNames) {
        if (peerOwnerMap[pName] === entry.name) delete peerOwnerMap[pName];
      }
    }
    if (
      isNormalRetireDue
      && entry.present
      && entry.type !== '远征'
      && !lockedSet.has(entry.name)
      && !blockedSet.has(entry.name)
    ) {
      inPresentTeamGap = true;
    }
    delete entry.hasRawPeersProp;
    delete entry.rawPeers;
  }

  // 解析有效手动推进标记（对齐 20-state-core.js）
  const manualAdvanceMap = Object.create(null);
  let manualCount = 0;
  if (configRaw['推进'] && typeof configRaw['推进'] === 'object' && !Array.isArray(configRaw['推进'])) {
    for (const [rawKey, rawTurn] of Object.entries(configRaw['推进'])) {
      const name = txt(rawKey).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || manualAdvanceMap[name] !== undefined) continue;
      const cur = activeMap[name];
      if (!cur || cur.retiring || cur.muted || cur.present || cur.stage >= 4) continue;
      const reqTurn = parseNonNegSafeInt(rawTurn);
      if (reqTurn === null) continue;
      // 面板处于当前轮 T 视图时，刚写入的 reqTurn === T 待下轮生效须立即高亮；回档（turnIndex < reqTurn）与已推（lastTurn > reqTurn）仍自动失效
      if (turnIndex < reqTurn) continue;
      if (cur.lastTurn !== null && cur.lastTurn > reqTurn) continue;
      manualAdvanceMap[name] = reqTurn;
      cur.manualAdvance = true;
      manualCount += 1;
      if (manualCount >= WB_CFG.maxManualAdvanceChars) break;
    }
  }

  // 解析有效期待汇合标记（前端亮灯口径 0 <= diff <= 12，同步 W2-11 合并传信抑制，防重复裁剪键复活）
  const reunionSeen = Object.create(null);
  let activeReunionCount = 0;
  if (configRaw['汇合'] && typeof configRaw['汇合'] === 'object' && !Array.isArray(configRaw['汇合'])) {
    for (const [rawKey, rawTurn] of Object.entries(configRaw['汇合'])) {
      const name = txt(rawKey).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || reunionSeen[name]) continue;
      reunionSeen[name] = true;
      const cur = activeMap[name];
      if (!isReunionActive(cur, rawTurn, turnIndex, rumorTurnInfo)) continue;
      cur.reunionActive = true;
      cur.reunionTurn = parseNonNegSafeInt(rawTurn);
      activeReunionCount += 1;
    }
  }

  // 计算离场同地同伴（仅统计未退池、未屏蔽、未静音、离场角色，对齐 25-pool-and-gate.js）
  const locBuckets = Object.create(null);
  for (const e of activeEntries) {
    if (e.present || e.retiring || e.muted || e.blocked || !e.mainLoc) continue;
    if (!locBuckets[e.mainLoc]) locBuckets[e.mainLoc] = [];
    locBuckets[e.mainLoc].push(e.name);
  }
  for (const e of activeEntries) {
    if (!e.present && !e.retiring && !e.muted && !e.blocked && e.mainLoc && locBuckets[e.mainLoc]?.length > 1) {
      e.sameLocPeers = locBuckets[e.mainLoc].filter((n) => n !== e.name);
    }
  }

  // 6. 解析有效休整中（冷却）与在场全队喘息（已设为「暂不登场」的角色不重复计入休整中）
  const cooldownList = [];
  const cooldownSet = new Set();
  for (const [rawKey, rawRec] of Object.entries(cooldownRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    if (activeMemberMap[name] || blockedSet.has(name)) continue;
    if (relRawTotal > 0 && (!relMap[name] || relMap[name].upstreamRelease)) continue;
    const cDay = normalizeDay(rawRec['日'] !== undefined ? rawRec['日'] : rawRec['退池日']);
    const cTurnRaw = rawRec['轮'] !== undefined ? rawRec['轮'] : rawRec['退池轮'];
    const cTurnText = txt(cTurnRaw).trim();
    const cTurn = Math.trunc(num(cTurnRaw));
    const hasValidTurn = cTurnText !== '' && Number.isFinite(cTurn) && cTurn > 0;
    const daysElapsed = currentDay && cDay ? diffDays(cDay, currentDay) : null;
    const turnsElapsed = turnIndex > 0 && hasValidTurn && turnIndex >= cTurn ? (turnIndex - cTurn) : null;
    const cdRel = relMap[name];
    let stillCooling = false;
    if (cdRel && cdRel.present) {
      stillCooling = !isPresentWindowReached(
        daysElapsed,
        turnsElapsed,
        WB_CFG.presentCooldownDays,
        WB_CFG.presentCooldownTurns,
        WB_CFG.presentCooldownHardDays,
        WB_CFG.presentCooldownHardTurns,
      );
      if (stillCooling && !blockedSet.has(name) && !isPresentWindowReached(
        daysElapsed,
        turnsElapsed,
        WB_CFG.presentTeamGapDays,
        WB_CFG.presentTeamGapTurns,
        WB_CFG.presentTeamGapHardDays,
        WB_CFG.presentTeamGapHardTurns,
      )) {
        inPresentTeamGap = true;
      }
    } else {
      const expiredByDays = daysElapsed !== null && (daysElapsed >= WB_CFG.retireCooldownDays || daysElapsed < 0);
      const expiredByTurns = turnsElapsed !== null && turnsElapsed >= WB_CFG.retireCooldownTurns;
      const unmeasurable = daysElapsed === null && turnsElapsed === null;
      stillCooling = !(expiredByDays || expiredByTurns || unmeasurable);
    }
    if (stillCooling) {
      cooldownSet.add(name);
      cooldownList.push({
        name,
        present: Boolean(cdRel?.present),
        daysElapsed,
        turnsElapsed,
        note: daysElapsed !== null
          ? (daysElapsed === 0 ? '今日刚休整' : `已休整 ${daysElapsed} 天`)
          : (turnsElapsed !== null ? `已休整 ${turnsElapsed} 轮` : '正在休整'),
      });
    }
  }

  // 7. 解析往日足迹（印记，实时过滤删隐与已回池角色）
  const imprintList = [];
  const imprintMap = Object.create(null);
  for (const [rawKey, rawRec] of Object.entries(imprintRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    const fact = txt(rawRec['事']).trim();
    const direction = txt(rawRec['向']).trim();
    if (!fact && !direction) continue;
    if (activeMemberMap[name]) continue;
    if (relRawTotal > 0 && (!relMap[name] || relMap[name].upstreamRelease)) continue;
    const day = normalizeDay(rawRec['日']);
    const parsed = day ? parseEraYmd(day) : null;
    const item = {
      name,
      fact,
      direction,
      day,
      ord: parsed ? parsed.ord : -Infinity,
      rel: relMap[name] || null,
    };
    imprintMap[name] = item;
    imprintList.push(item);
  }
  imprintList.sort((a, b) => (b.ord - a.ord) || ((a.rel?.orderIdx ?? 9999) - (b.rel?.orderIdx ?? 9999)));

  // 8. 解析有效候场预约（/配置/预约）与常驻关注待续演
  const reserveList = [];
  const reserveMap = Object.create(null);
  if (configRaw['预约'] && typeof configRaw['预约'] === 'object' && !Array.isArray(configRaw['预约'])) {
    for (const [rawKey, rawTrack] of Object.entries(configRaw['预约'])) {
      const name = txt(rawKey).trim();
      const track = txt(rawTrack).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || reserveMap[name] || peerOwnerMap[name]) continue;
      if (track !== '常规' && track !== '远征') continue;
      const rel = relMap[name];
      if (relRawTotal > 0 && !rel) continue;
      if (rel && (rel.muted || rel.upstreamRelease)) continue;
      const cur = activeMap[name];
      if (cur && !cur.retiring) {
        const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
        if (alreadyOnTarget) continue;
      }
      const hasImprint = Boolean(imprintMap[name]);
      const waitLeaveForExp = Boolean(rel?.present && track === '远征');
      const hint = waitLeaveForExp
        ? '告别后便会启程'
        : (hasImprint ? '将自然承接往日足迹' : (track === '远征' ? '整装待发，下回踏上远行' : '已排入下回登场'));
      const item = {
        name,
        track,
        present: Boolean(rel?.present),
        hasImprint,
        waitLeaveForExp,
        hint,
      };
      reserveMap[name] = item;
      reserveList.push(item);
      if (reserveList.length >= WB_CFG.maxReserveChars) break;
    }
  }

  const lockedWaitingList = lockedList
    .filter((name) => !activeMemberMap[name] && !reserveMap[name] && relMap[name] && !relMap[name].muted && !relMap[name].upstreamRelease)
    .map((name) => ({
      name,
      present: Boolean(relMap[name]?.present),
      hasImprint: Boolean(imprintMap[name]),
      hint: imprintMap[name] ? '常驻关注 · 将自然承接往日足迹' : '常驻关注 · 有空位时自动续演',
    }));

  // 9. 三组分轨
  const sortGroup = (a, b) => (Number(b.locked) - Number(a.locked))
    || (Number(b.contracted) - Number(a.contracted))
    || (Math.abs(b.affection) - Math.abs(a.affection))
    || (a.orderIdx - b.orderIdx);

  const presentGroup = activeEntries.filter((e) => e.present && e.type !== '远征').sort(sortGroup);
  const absentGroup = activeEntries.filter((e) => !e.present && e.type !== '远征').sort(sortGroup);
  const expeditionGroup = activeEntries.filter((e) => e.type === '远征').sort(sortGroup);

  // 10. 传闻/来信状态复算
  const rumorDaysElapsed = currentDay && lastRumorDay ? diffDays(lastRumorDay, currentDay) : null;
  const rumorTurnsElapsed = parsedLastRumorTurn !== null && turnIndex >= parsedLastRumorTurn
    ? (turnIndex - parsedLastRumorTurn)
    : null;
  const rumorClockUnusable = rumorDaysElapsed === null || rumorDaysElapsed < 0;
  const rumorCooldownBlocked = (() => {
    if (!hasLastRumorObj) return false;
    if (rumorClockUnusable) {
      return rumorTurnsElapsed !== null && rumorTurnsElapsed < WB_CFG.rumorCooldownNoDateTurns;
    }
    if (rumorTurnsElapsed === null) return rumorDaysElapsed < WB_CFG.rumorCooldownDays;
    return rumorDaysElapsed < WB_CFG.rumorCooldownDays || rumorTurnsElapsed < WB_CFG.rumorCooldownTurns;
  })();
  const godNationName = txt(obj(obj(obj(sd['主角'])['登神长阶'])['神国'])['名称']).trim();
  const rumorIsolatedLoc = isRumorIsolatedLocation(worldLoc, { godNationName });

  const diagnostics = {
    inCombat,
    storyClimaxQuiet,
    bondIs100Active,
    storyHookYield,
    mainEventActive,
    inPresentTeamGap,
    rumorIsolatedLoc,
    rumorCooldownBlocked,
    rumorDaysElapsed: rumorClockUnusable ? null : rumorDaysElapsed,
    rumorTurnsElapsed,
    worldLoc: worldLoc || '未记录地点',
    compactWorldLoc: formatCompactLocation(worldLoc) || worldLoc || '未记录地点',
    currentDay: currentDay || '未记录日期',
    turnIndex,
  };

  // 11. 邀约名册全量列表（排序置顶：在身边 / 已在动向中；对齐已解冻篇章放行）
  const consumedStorySet = new Set();
  if (Array.isArray(root['已解冻篇章'])) {
    for (const rawId of root['已解冻篇章']) {
      const id = txt(rawId).trim();
      if (id && !UNSAFE_KEYS.has(id)) consumedStorySet.add(id);
    }
  }
  const isStoryPostCloseBlocked = (r) => r.postCloseQuiet
    && !(r.storyLatestArc?.id && !r.storyLatestArc.inAfterglow && consumedStorySet.has(r.storyLatestArc.id));

  const roster = relList.map((r) => {
    const active = activeMap[r.name] || null;
    const peerOwner = peerOwnerMap[r.name] || '';
    const isBlocked = blockedSet.has(r.name);
    const isLocked = lockedSet.has(r.name);
    const isCooling = cooldownSet.has(r.name);
    const reserve = reserveMap[r.name] || null;
    const isStoryBusy = Boolean(r.upstreamRelease || r.muted || isStoryPostCloseBlocked(r));
    let statusCode = 'available';
    let statusLabel = '可邀约';
    if (isBlocked) {
      statusCode = 'blocked';
      statusLabel = '暂不登场';
    } else if (isStoryBusy) {
      statusCode = 'story';
      statusLabel = r.upstreamReason || '专属剧情中';
    } else if (active) {
      statusCode = 'active';
      statusLabel = active.type === '远征' ? '正在远行' : (r.present ? '在场动向中' : '离场动向中');
    } else if (peerOwner) {
      statusCode = 'active';
      statusLabel = `随${peerOwner}同行`;
    } else if (isCooling) {
      statusCode = 'cooldown';
      statusLabel = '休整中';
    } else if (r.present) {
      statusCode = 'present';
      statusLabel = '在场';
    }
    const sortWeight = r.present && !isBlocked && !isStoryBusy
      ? 0
      : ((active || peerOwner) && !isBlocked ? 1 : (reserve ? 2 : (isStoryBusy ? 4 : (isBlocked ? 5 : 3))));
    return {
      name: r.name,
      present: r.present,
      contracted: r.contracted,
      affection: r.affection,
      identity: r.identity,
      activeTrack: active ? active.type : '',
      peerOwner,
      locked: isLocked,
      blocked: isBlocked,
      cooling: isCooling,
      hasImprint: Boolean(imprintMap[r.name]),
      reserveTrack: reserve ? reserve.track : '',
      isStoryBusy,
      isStoryMuted: Boolean(r.muted || r.upstreamRelease),
      upstreamRelease: Boolean(r.upstreamRelease),
      upstreamReason: r.upstreamReason,
      statusCode,
      statusLabel,
      sortWeight,
      orderIdx: r.orderIdx,
    };
  }).sort((a, b) => (a.sortWeight - b.sortWeight)
    || (Number(b.locked) - Number(a.locked))
    || (Number(b.contracted) - Number(a.contracted))
    || (Math.abs(b.affection) - Math.abs(a.affection))
    || (a.orderIdx - b.orderIdx));

  const peerGroupCount = activeEntries.filter((e) => !e.retiring && e.peers.length > 0).length;

  return {
    meta: {
      frontendVersion: FRONTEND_VERSION,
      hasRoot,
      schemaVersion: hasRoot ? num(root['版本']) : 0,
      currentDay,
      worldLoc,
      turnIndex,
      relTotal: relList.length,
    },
    counts: {
      present: presentGroup.length,
      presentMax: WB_CFG.maxPresentQuota,
      absent: absentGroup.length,
      absentMax: WB_CFG.maxAbsentQuota,
      expedition: expeditionGroup.length,
      expeditionMax: effExpeditionQuota,
      locked: lockedList.length,
      lockedMax: WB_CFG.maxLockedChars,
      manualAdvanceCount: manualCount,
      imprintCount: imprintList.length,
      imprintMax: effMaxImprints,
      cooldownCount: cooldownList.length,
      blockedCount: blockedList.length,
      splitThreshold: effSplitThreshold,
      peerGroupCount,
      activeReunionCount,
    },
    groups: {
      present: presentGroup,
      absent: absentGroup,
      expedition: expeditionGroup,
    },
    waiting: {
      reserves: reserveList,
      locked: lockedWaitingList,
    },
    imprints: imprintList,
    cooldowns: cooldownList,
    blockedNames: blockedList,
    diagnostics,
    roster,
  };
}

/**
 * 生成严格白名单脱敏状态摘要（绝不含聊天正文、角色名字、角色目标/现状/背景隐私）。
 */
export function buildSafeDiagnosticSnapshot(vm) {
  const m = vm?.meta || {};
  const c = vm?.counts || {};
  const d = vm?.diagnostics || {};
  const ver = String(m.frontendVersion || FRONTEND_VERSION);
  return {
    version: ver,
    frontendVersion: ver,
    schemaVersion: Number(m.schemaVersion || 0),
    hasEnsembleRoot: Boolean(m.hasRoot),
    turnIndex: Number(m.turnIndex || 0),
    hasCurrentDay: Boolean(m.currentDay),
    relVisibleTotal: Number(m.relTotal || 0),
    pool: {
      present: Number(c.present || 0),
      presentMax: Number(c.presentMax || WB_CFG.maxPresentQuota),
      absent: Number(c.absent || 0),
      absentMax: Number(c.absentMax || WB_CFG.maxAbsentQuota),
      expedition: Number(c.expedition || 0),
      expeditionMax: Number(c.expeditionMax || WB_CFG.maxExpeditionQuota),
      peerGroupCount: Number(c.peerGroupCount || 0),
    },
    config: {
      lockedCount: Number(c.locked || 0),
      blockedCount: Number(c.blockedCount || 0),
      reserveCount: Array.isArray(vm?.waiting?.reserves) ? vm.waiting.reserves.length : 0,
      manualAdvanceCount: Number(c.manualAdvanceCount || 0),
      expeditionQuota: Number(c.expeditionMax || WB_CFG.maxExpeditionQuota),
      imprintLimit: Number(c.imprintMax || WB_CFG.maxImprints),
      splitThreshold: Number.isInteger(c.splitThreshold) ? c.splitThreshold : WB_CFG.splitThresholdDefault,
      activeReunionCount: Number(c.activeReunionCount || 0),
    },
    archive: {
      imprintCount: Number(c.imprintCount || 0),
      cooldownCount: Number(c.cooldownCount || 0),
    },
    gates: {
      inCombat: Boolean(d.inCombat),
      storyClimaxQuiet: Boolean(d.storyClimaxQuiet),
      bondIs100Active: Boolean(d.bondIs100Active),
      storyHookYield: Boolean(d.storyHookYield),
      mainEventActive: Boolean(d.mainEventActive),
      inPresentTeamGap: Boolean(d.inPresentTeamGap),
      rumorIsolatedLoc: Boolean(d.rumorIsolatedLoc),
      rumorCooldownBlocked: Boolean(d.rumorCooldownBlocked),
      rumorDaysElapsed: d.rumorDaysElapsed ?? null,
      rumorTurnsElapsed: d.rumorTurnsElapsed ?? null,
    },
  };
}
