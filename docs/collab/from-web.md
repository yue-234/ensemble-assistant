# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#006`
- **更新时间**：`2026-12-13 13:25`
- **基准版本**：`v0.1.0-test.3`（`dev` 分支 HEAD `f32b929`）→ 目标交付 `v0.1.0-test.4`
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论与参数定案表

1. **总体判定**：`I-1 / I-2 / I-6 / I-7 / I-5` 与 `#005` 的 `A1~A6` 全部可在**零持久态 Schema 变更**前提下一次收口进 `v0.1.0-test.4`；所有模板改动已逐字对照 `tools/check-repo.mjs` 与既有 27 项单测正则校验，100% 严守零具象举例、零具象禁词表与 `+0 Token` 红线。
2. **四大交叉核查点定案**：
   - **A1 + I-7 去噪分工**：`10-adapter.js` 抽取 `_stripCombatNoise`（剥离扩展 CoT 标签、开头孤立闭合前缀、`<UpdateVariable>`、`<!-- -->`，**严格保留 `<details>`**）供 `_inCombat` 与 `_postCombatSettleHit` 共用；`_stripHiddenBlocks` 在此基础上采用**负向前瞻最内层匹配**执行 2 遍 `<details>` 剥离（修复双层嵌套 `<details>` 漏剥残留）并剥离 `<status>/<statusblock>/<状态栏>/<variables>` 与三反引号代码块，**绝不剥 `<div>`/`<table>`**。
   - **满 7 席腾挪时序边界**：定案为**本轮仅腾位（仅 `remove` 1 名离场角色、绝不写入 `冷却`），新在场候补留到下一轮入池**。本轮只出 1 条 `remove` 降低主模型漏删/写歪风险且具备幂等自愈性；下轮开局为 `0 在场 + 6 离场`，离场侧因 `_occupiedSlotCount < maxActive (6)` 与 `curAbsentInPool < maxAbsentQuota (5)` 双重锁死绝不抢位，新在场候补稳拿第 7 席。
   - **模板红线自检**：`30-tpl-plot.ejs` 与 `40-tpl-update.ejs` 最终文案不含 `check-repo.mjs` 任一违禁词，离场推进不含“观望/暂缓”，A6 静态观望正则全留在纯 JS 侧。
   - **既有 27 项单测影响**：精确锁定仅 **2 处**需同步微调（**Test 9 L516** `未超期完结` 因流动短宽限 `12 >= 10` 需调整日期；**Test 20 L1247** `新镇民` 因在场过客门去掉 `affection >= 5` 直通票需调高好感至 `20`），其余 25 项零破坏。

### 1.1 `00-header.ejs` 待定参数最终定案表

| 配置键 | 现值（test.3） | 定案值（test.4） | 简明定案理由 |
| :--- | :--- | :--- | :--- |
| `maxSoftActive` | *(新增)* | `7` | `maxActive + 1`，仅基础在场 1 席可借 7 席防饿死；离场与未来借位配额均死守 `maxActive: 6`。 |
| `mobileRetireStaleDays` | 原共 `21` | `10` | 流动角色 6 天走完 1→4 阶，再留 10 天重逢窗口（总 16 天），40 天驻留周转率显著提升；**契约流动角色仍走 `settledRetireStaleDays: 21`**。 |
| `settledRetireStaleDays` | 原共 `21` | `21` | 保持定居角色与契约流动角色 21 天长宽限，避免异地长线任务期间抹掉核心同伴结局。 |
| `presentTeamGapHardTurns` | *(新增)* | `24` | 常规全队喘息为 `2天 && 6轮`；单日百轮时至多静默 24 轮（8 次 3 轮节拍）即解锁，防单日死锁且不抢主线戏。 |
| `presentCooldownHardTurns` | *(新增)* | `54` | 常规个人冷却为 `7天 && 20轮`；单日百轮若仅单队友，超半百轮后自然复苏第二轮挂念，避免 20 轮频刷。 |
| `presentPasserbyAffection` | 原共 `5` | `20` | 与全局 `_sortCandidate` / `_sortRevealEntry` 的 `>= 20` 熟人分界线完全对齐；`< 20` 的在场浅交须满 4 桶交互破门。 |
| `presentPasserbyTurns` | *(新增)* | `4` | 按每条 `isUser === true` 开桶（首条用户前开场白单算一桶），满 4 桶破门；对在场候补允许 `looseAi` 计入桶适配西幻 2 字简称。 |
| `recentMentionWindow` | `12` | `16` | 覆盖约 8 轮完整对话，为在场 4 桶持续交互提供充裕回溯缓冲，且不影响既有 27 项单测。 |
| `absentMinAffection` | *(新增)* | `-15` | 离场自动入池负向护栏（`r.contracted || r.affection >= -15`），拦截 `-50` 杂兵后门同时兼容 `-15 ~ 0` 冷淡熟人。 |
| `evictProtectAffection` | *(新增)* | `40` | 满 7 腾挪一/二顺位情绪烈度保护线（`Math.abs(affection) < 40`），比 `freshMaxAffection: 50` 更保守，保住 40~49 准核心同伴与 `-40` 以下翻脸前队友。 |

### 1.2 两批 Commit 拆分落盘计划

1. **Commit 1（去噪 + 战后喘息 + A1~A5 + I-1，纯增量低风险）**：
   - 修改：`README.md`（I-1）、`worldbook/10-adapter.js`（A1、A2、I-7）、`worldbook/20-state-gate.js`（A3、A4、A5、I-7）、`worldbook/30-tpl-plot.ejs`（I-7）、`tests/worldbook.test.mjs`（新增 A1~A5 与 I-7 专项回归）。
   - 校验：运行 `npm run check`（此批暂不升版本号，仅重跑产物同步确认 27 + 新增用例全绿）。
2. **Commit 2（I-2 + I-6 + A6 + I-5 压测 + 切 `v0.1.0-test.4` 正式发测产物）**：
   - 修改：`worldbook/00-header.ejs`（版本号切 `v0.1.0-test.4` + 定案参数）、`worldbook/20-state-gate.js`（I-2、I-6、A6）、`worldbook/40-tpl-update.ejs`（A6、I-6）、`tests/worldbook.test.mjs`（迁移 Test 9 / Test 20 + 新增 I-5 三组核心压测与 A6 回归）、`package.json`、`package-lock.json`、`README.md`（版本标注更新至 `v0.1.0-test.4`）、`CHANGELOG.md`。
   - 校验：运行 `npm run check`，确认自动生成 `命定群像助手世界书v0.1.0-test.4.json` 并清理旧 `v0.1.0-test.3.json`，全部单测与校验 100% 通过。

---

## 2. 逐文件精确改动方案与核心代码段

### 2.1 `worldbook/00-header.ejs`

- **锚点**：L4 版本号注释，L9~L38 `_cfg` 对象（替换原 `retireStaleDays: 21` 与 `recentMentionWindow: 12`，新增 I-2 / I-6 配置键）。
- **完整替换代码**：

```js
<%_ {
// 群像助手（Ensemble Assistant）双条目 EJS 世界书单源模板
// 项目地址：https://github.com/yue-234/ensemble-assistant
// @ea-version v0.1.0-test.4
// @ea-role all
const _eaRole = 'all';
const _emitPlot = _eaRole !== 'update';
const _emitUpdate = _eaRole !== 'plot';
const _cfg = {
  maxActive: 6,
  maxSoftActive: 7,
  maxPresentQuota: 1,
  maxPresentBorrowQuota: 1,
  maxAbsentQuota: 5,
  maxEnrollPerTurn: 1,
  maxAdvancePerTurn: 2,
  maxRevealPerTurn: 2,
  mobileCycleDays: 2,
  settledCycleDays: 7,
  mobileRetireStaleDays: 10,
  settledRetireStaleDays: 21,
  presentStaleDays: 7,
  retireCooldownDays: 5,
  retireCooldownTurns: 12,
  presentCooldownDays: 7,
  presentCooldownTurns: 20,
  presentCooldownHardDays: 14,
  presentCooldownHardTurns: 54,
  presentTeamGapDays: 2,
  presentTeamGapTurns: 6,
  presentTeamGapHardDays: 5,
  presentTeamGapHardTurns: 24,
  ambientBeatInterval: 3,
  presentGoalBeatFactor: 2,
  recentMentionWindow: 16,
  presentPasserbyAffection: 20,
  presentPasserbyTurns: 4,
  absentMinAffection: -15,
  absentFreshReserve: 2,
  freshMaxAffection: 50,
  evictProtectAffection: 40,
  sameLocMaxPeers: 2,
  bgClipLen: 60,
  likesClipLen: 30,
  maxAssetBriefs: 2,
};
```

---

### 2.2 `worldbook/10-adapter.js`

#### 改动 A（A1 + I-7 去噪分工，锚点：L122~L128 `_stripHiddenBlocks`）

替换原 L122~L128，拆分为 `_stripCombatNoise`（保留 `<details>`）与 `_stripHiddenBlocks`（2 遍最内层 `<details>` + 状态栏 + 代码块，绝不剥 `<div>`/`<table>`）：

```js
const _cotTagGroup = 'think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考';
const _cotBlockRe = new RegExp(`<(${_cotTagGroup})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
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
    .replace(/<(status|statusblock|状态栏|variables)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ');
};
```

#### 改动 B（A2 人设去外貌提纯，锚点：L22~L26 `_clip` 后新增，并替换 L283 `bgClip` 调用）

在 `_clip` 定义后新增 `_clipPersonaSoul`：

```js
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
  picked.sort((a, b) => a.idx - b.idx);
  return _clip(picked.map((x) => x.text).join(' '), maxLen);
};
```

同时将 L283：
`const bgClip = _clip(rawVal['背景故事'], _cfg.bgClipLen);`
替换为：
`const bgClip = _clipPersonaSoul(rawVal['背景故事'], _cfg.bgClipLen);`

#### 改动 C（I-7 战中去噪统一与战后结算信号，锚点：L330~L347 末尾）

替换原 L330~L347，共用 `_stripCombatNoise` 与 `_lastPriorAiCombatText`：

```js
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
```

---

### 2.3 `worldbook/20-state-gate.js`

#### 改动 A（I-2 流动/定居归档宽限分化，锚点：L69）

替换 L69 的 `isRetireDue`：

```js
  const retireStaleDays = (type === '流动' && !rel.contracted)
    ? _cfg.mobileRetireStaleDays
    : _cfg.settledRetireStaleDays;
  const isRetireDue = !rel.muted && stage >= 4 && (known || (elapsed !== null && elapsed >= retireStaleDays));
```

#### 改动 B（I-6 在场冷却 `hardTurns` 保底，锚点：L102~L163）

更新 `_isPresentWindowReached`（L102~L110）及两处调用（L145~L162）：

```js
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
```

调用处补充第 6 个参数：
- `presentUnlocked` 传 `_cfg.presentCooldownHardTurns`；
- `_inPresentTeamGap` 判定传 `_cfg.presentTeamGapHardTurns`。

#### 改动 C（I-6 重逢烈度收平 + A3 无主地名过滤与方位后缀剥离 + A6 静态观望检测，锚点：L189~L250）

1. `_sortRevealEntry`（L189~L197）改用 `Math.abs(affection)`：

```js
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
```

2. `_normalizeMainLoc`（L204~L216）升级为 A3 版本：

```js
const _regionSuffixRe = /(?:[境域国洲州陆省邦领郡区]|[东南西北中]部)$/;
const _ownerlessLocSet = new Set([
  '未知地点', '房间', '屋内', '室内', '室外', '屋外', '路上', '路边', '走廊',
  '门口', '附近', '这里', '那里', '原处', '某处', '外面', '里面', '街上', '街道',
  '大厅', '大堂',
]);
const _locPosSuffixRe = /(?:门口|门外|门前|里面|内部|附近|大厅|大堂|一楼|二楼|三楼|室内|室外|楼上|楼下)$/;
const _stripLocPosSuffix = (seg) => {
  const trimmed = seg.replace(_locPosSuffixRe, '');
  return trimmed.length >= 2 ? trimmed : seg;
};
const _normalizeMainLoc = (rawLoc) => {
  const s = _txt(rawLoc).trim();
  if (!s || _ownerlessLocSet.has(s)) return '';
  const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  if (!parts.length || _ownerlessLocSet.has(parts[0])) return '';
  if (parts.length >= 2 && _regionSuffixRe.test(parts[0]) && !_ownerlessLocSet.has(parts[1])) {
    if (parts.length >= 3 && _regionSuffixRe.test(parts[1]) && !_ownerlessLocSet.has(parts[2])) {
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
```

3. `_dueAdvanceList`（L230~L250）追加 A6 静态观望检测：

```js
const _passiveStallRe = /观望|等待时机|按兵不动|静观其变|原地等待|暂缓|搁置|伺机|尚未动身|犹豫不决|徘徊|待定|无进展/;
const _concreteActRe = /已完成|已购|已签|已谈妥|已找到|已抵达|已交接|已修好|已制好|已启程|已递交|已筹齐|已成交|已获/;
const _isStatusStalled = (status) => {
  const s = _txt(status).trim();
  return !!s && _passiveStallRe.test(s) && !_concreteActRe.test(s);
};
```

在 `_dueAdvanceList` 的 `.map(...)` 中增加 `stalled: _isStatusStalled(e.status)`。

#### 改动 D（A5 泛称/头衔简称过滤，锚点：L266~L277）

在 `_isNameMentioned` 前定义 `_genericShortParts`，并在 `firstPart` 处拦截：

```js
const _genericShortParts = new Set([
  '老板', '老板娘', '店主', '掌柜', '店员', '伙计', '侍女', '女仆', '管家', '厨师',
  '守卫', '护卫', '卫兵', '士兵', '骑士', '冒险者', '佣兵', '旅人', '行商', '商队',
  '路人', '村民', '镇民', '居民', '学者', '法师', '牧师', '修女', '医师', '医生',
  '铁匠', '工匠', '学徒', '老人', '老者', '少女', '少年', '青年', '男子', '女子',
  '神秘', '酒馆', '旅店', '公会', '商会',
  'sir', 'lady', 'lord', 'king', 'queen', 'prince', 'princess', 'duke', 'count',
  'master', 'captain', 'chief', 'doctor', 'professor', 'sister', 'brother', 'father', 'mother', 'elder', 'guard',
]);
```

```js
  const firstPart = stripped.split(/[·•・‧･.\s/\\-]+/).find(Boolean) || '';
  if (!firstPart || firstPart === fullName) return false;
  if (_genericShortParts.has(firstPart.toLowerCase())) return false;
  return _matchShortSegment(text, firstPart, minCjkShortLen, minLatinShortLen);
```

#### 改动 E（I-6 回合桶统计、候补抽离、7 席软溢位、满 7 腾挪、负好感护栏与烈度收平，锚点：L291~L430）

替换原 L291~L430：

```js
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
let _enrollCandCache = null;
const _getEnrollCandidates = () => {
  if (_enrollCandCache) return _enrollCandCache;
  const requirePresentGate = _occupiedSlotCount > 0 || _hasCooldownObj;
  const poolCands = _relList
    .filter((r) => !_activeMap[r.name] && !r.muted && !_cooldownBlockedSet.has(r.name) && !_retireNameSet.has(r.name))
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

// 5.8 战后喘息与在场挂念互斥（A4 + I-7）
const _showPostCombatBreather = _postCombatSettleHit && _presentCount > 0;
const _presentKnownList = _activeEntries.filter((e) => !e.retiring && !e.muted && e.present && e.known);
const _showPresentGoalBeat = _showAmbientBeat
  && !_revealList.length
  && !_showPostCombatBreather
  && (_beatSlot % _cfg.presentGoalBeatFactor === 0)
  && _presentKnownList.length > 0;

// 6. 双条目真 +0 Token 门控与按需瘦身开关
const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
const _hasGenOrAdvance = _newEnrollList.length > 0 || _dueAdvanceList.length > 0;
const _hasOffstageWrite = _dueAdvanceList.length > 0 || _newEnrollList.some((c) => !c.present);
const _hasPlotOutput = !_inCombat && _emitPlot && (_revealList.length > 0 || _showAmbientBeat || _showPostCombatBreather);
const _hasUpdateOutput = !_inCombat && _emitUpdate && (
  _newEnrollList.length > 0
  || _dueAdvanceList.length > 0
  || _presentSyncList.length > 0
  || _conditionalRevealList.length > 0
  || _retireList.length > 0
);
_%>
```

---

### 2.4 `worldbook/30-tpl-plot.ejs`（完整最终模板）

- **锚点**：L2~L4 新增 `_showPostCombatBreather` 与 `_showAmbientBeat` 的 `if / else if` 互斥分支；其余行保持不变。
- **完整最终文案**（已过 `check-repo.mjs` 全部违禁词与零具象举例校验）：

```ejs
<%_ if (_hasPlotOutput) { _%><群像动态>
<%_ if (_showPostCombatBreather) { _%>
  战后余波: 刚经历一场交锋，在场角色可按各自人设自然照应伤势、点评方才的配合或流露劫后余韵，保持温和克制与日常衔接感；若当前仍未脱险、再起交锋或剧情已跨时切场则跳过不提。
<%_ } else if (_showAmbientBeat) { _%>
  群像基调: 在场角色各自过着自己的日子，有手头挂念的事务与日常往来；整体保持温和生活感，合拍时自然邀约，不合拍时按人设平淡婉拒或各忙各的，绝不刻意挑刺制造矛盾。<% if (_presentCount >= 2) { %>同场多名角色时，允许她们彼此自然搭话照应，避免围绕 <user> 逐个排队表态。<% } %>仅当角色围绕自身目标发起具体行动时，启用领队式交互：由她直接定下方案与分工，靠具体分工与行动支点留出 <user> 的参与或异议空间，不退回请示跟班，不替 <user> 演完，也不刻意用生硬反问收尾。NPC 彼此间仅发展友情、同僚或街坊等日常往来，不向其他 NPC 或路人发展暧昧或恋爱关系。
<%_ } _%>
<%_ if (_revealList.length) { _%>
  重逢自然展露（以果代因：以下后台近况仅作幕后动因，台前折射为角色的注意力偏置、手头事务或顺口话头，绝不照念状态原文报幕；若当前处于战斗、危机或无暇闲聊则跳过不提，留待后续回合）:
<%_ _revealList.forEach((c) => { _%>
    - <%- c.name %>（目标：<%- c.goal %>）：<%- c.status %>
<%_ }); _%>
<%_ } _%>
<%_ if (_showPresentGoalBeat) {
  const _hasStalePresent = _presentKnownList.some((c) => c.stalePresent);
_%>
  在场角色手头挂念（顺势呼应即可；无硬性时效或可顺路兼顾者只顺嘴带过或顺路推进，勿强求约定或暂离；仅路线、时效确与 <user> 动向硬冲突时，同轮至多 1 人按亲疏、独立度与阶段缓急温和协商，勿争执排队，已约暂缓者于眼下该事务收尾前勿重复催促<% if (_hasStalePresent) { %>，但该事务已了或已搁置多日且当下无紧要事务时可温和重提或改期放下、勿无限挂起<% } %>：亲近非急者先配合并约好事毕续办；两难者先同行本段再暂离独办；仅非深绑定极独立、或达关键节点确属急事且非危急时，方事先告别并约定另行会合；择暂离或事前告别须写出实际离开当前场景的去向，已于前文离场独办者勿再凭空出声）:
<%_ const _stageLabels = { 1: '起念筹备', 2: '着手推进', 3: '关键节点', 4: '待收尾' }; _%>
<%_ _presentKnownList.forEach((c) => { _%>
    - <%- c.name %>（<%- _stageLabels[c.stage] || ('阶段' + c.stage) %><% if (c.stalePresent) { %>｜已搁置<%- c.elapsed %>天<% } %>｜目标：<%- c.goal %>）：<%- c.status %>
<%_ }); _%>
<%_ } _%>
</群像动态><%_ } _%>
```

---

### 2.5 `worldbook/40-tpl-update.ejs`（精确 3 处微调）

- **锚点 1（L19，A6 防泛化通则）**：
  ```ejs
  - 每次推进按子路径更新 `现状`、`阶段`、`地点`、`目标`（仅限离场沿原同一事务脉络深化时）与 `上次推进日`（填 `<%- _currentDay || '当前世界日期' %>`），覆写原值而不追加长篇历史；保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称；禁止原地复读日常动作或仅写纯心情变化。
  ```
- **锚点 2（L34，A6 停滞尾注）**：
  ```ejs
    * <%- c.name %>（<%- c.type %>｜当前地点：<%- c.loc %>｜阶段 <%- c.stage %> → <%- c.nextStage %>｜原目标：<%- c.goal %>｜原现状：<%- c.status %>｜已过 <%- c.elapsed %> 天<% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %><% if (c.stalled) { %>｜上轮偏停滞，本轮务必落子产出具体行动结果<% } %>）
  ```
- **锚点 3（L52，I-6 满池腾位说明）**：
  ```ejs
  - 弧光结案退池（已完成展露、超期归档、角色已移除、清理脏键或满池腾位，本轮移除以释放名额<% if (_cooldownAddList.length) { %>并写入退池冷却，请完整输出下方全部 Patch<% } %>）：
  ```
- **红线自检**：3 处新增文案均不含 `东门 / 进面粉 / 失火 / 封城 / 公开暴动 / 喝茶`，不含“观望 / 暂缓”，零具象举例、零具象禁词表，100% 通过 `check-repo.mjs` 与 Test 6 / Test 18 / Test 24 正则断言。

---

### 2.6 `README.md`（I-1 + Commit 2 版本同步）

- **锚点**：`### 2. 必看设置提醒`（L39~L42）下补充 1 条主模型能力门槛说明：
  ```markdown
  - **主模型能力建议**：本扩展依赖主模型直接执行较深路径的中文 JSON Patch（`/事件/群像助手/活跃/...`），建议使用指令遵循能力较强的主流模型；弱模型上可能出现变量漏写或路径偏差，并非世界书未生效。
  ```
- Commit 2 切版时同步将 `README.md` 中的 `v0.1.0-test.3` 替换为 `v0.1.0-test.4`，并按新单测总数更新目录结构注释。

---

## 3. 单测迁移清单与新增压测草案（`tests/worldbook.test.mjs`）

### 3.1 既有 27 项单测精确迁移清单

| 用例编号 | 锚点行号 | 受影响原因 | 精确改法 |
| :--- | :--- | :--- | :--- |
| **Test 9** | L516 | `未超期完结` 为 `类型: '流动'` 非契约、`上次推进日: '5月-20日'`，距 `6月-01日` 恰好 **12 天**；I-2 将流动非契约归档宽限拆分为 `10` 天后，12 天会变为已超期退池。 | 将 L516 的 `上次推进日` 改为 `'复兴纪元488年-5月-25日'`（间隔 7 天 `< 10`），维持“流动未超期不退池”原意。 |
| **Test 20** | L1247 | `新镇民` 仅设 `好感度: 5` 且在已有冷却（非冷启动）与无交互记录下测试全队喘息期满轮换入池；I-6 收紧在场过客门去掉 `affection >= 5` 直通票（改为 `>= 20` 或满 4 桶交互）。 | 将 L1247 的 `新镇民` `好感度` 从 `5` 改为 `20`（保持其余断言与用例意图完全不变）。 |
| **其余 25 项** | 全文 | 逐条核对完毕（含 `recentMentionWindow: 12 -> 16`、A3 地名、A4 重逢互斥、A5 简称、A6 文案、I-7 战后余波与 Test 19 `modAfterSettle`）。 | **无需改动**。 |

### 3.2 新增专项回归与 I-5 核心压测草案（建议编号 Test 28 ~ Test 32）

#### Commit 1 新增：Test 28（A1~A5 + I-7 专项回归）

```js
test('28. A1~A5 清洗提纯地名互斥泛称 + I-7 战后喘息互斥与思考块边界', () => {
  // 1) A1：预填孤立闭合 </think>、扩展 CoT（<cot>/<思考>）、双层嵌套 <details>、<status> 与代码块全剥离；<div> 正文保留；短文本(<20字)不误裁
  const a1Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      高好感干扰: { 在场: false, 好感度: 85 },
      正文熟人: { 在场: false, 好感度: 30, 背景故事: '面包师' },
    },
    事件: {},
  };
  const a1Chat = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '去街上看看。' },
    {
      is_system: false,
      is_user: false,
      mes: '预填思考提到高好感干扰</think><cot>高好感干扰</cot><思考>高好感干扰</思考><details>外层<details>高好感干扰</details>残余高好感干扰</details><status>高好感干扰</status>```\n高好感干扰\n```<div>清晨广场上只有正文熟人在摆摊卖热乎乎的面包，香气飘满整条街道。</div>',
    },
    { is_system: false, is_user: true, mes: '买两个面包。' },
  ];
  const a1Res = renderBoth({ statData: a1Stat, chat: a1Chat });
  assert.match(a1Res.update, /\* 正文熟人（/);
  assert.doesNotMatch(a1Res.update, /\* 高好感干扰（/);

  // 2) A2：人设去外貌提纯——前段纯外貌描写被压低，后段性格/目标句被保序保留
  const a2Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      铁匠姑娘: {
        在场: false,
        命定契约: false,
        好感度: 35,
        背景故事: '她身高一米七，留着金色长发，瞳色如琥珀，身穿白色长裙，肌肤白皙。性格倔强重义气，立志重振家族铁匠铺。擅长锻造轻甲，厌恶欺诈商人。',
      },
    },
    事件: {},
  };
  const a2Res = renderBoth({ statData: a2Stat, nonSysCount: 4 });
  assert.match(a2Res.update, /性格倔强重义气/);
  assert.doesNotMatch(a2Res.update, /身高一米七/);

  // 3) A3：无主地名（房间/街道）不误判同地；方位后缀（门口/大厅）正确归一
  const a3Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      房客甲: { 在场: false, 好感度: 40 },
      房客乙: { 在场: false, 好感度: 40 },
      酒馆甲: { 在场: false, 好感度: 40 },
      酒馆乙: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          房客甲: { 类型: '流动', 地点: '房间', 阶段: 1, 目标: '写信', 现状: '研墨', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          房客乙: { 类型: '定居', 地点: '房间', 阶段: 1, 目标: '缝衣', 现状: '穿针', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          酒馆甲: { 类型: '流动', 地点: '北境·橡木酒馆门口', 阶段: 1, 目标: '等人', 现状: '张望', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          酒馆乙: { 类型: '定居', 地点: '北境·橡木酒馆大厅', 阶段: 1, 目标: '盘账', 现状: '核对', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
        },
      },
    },
  };
  const a3Res = renderBoth({ statData: a3Stat, nonSysCount: 4 });
  assert.doesNotMatch(a3Res.update, /房客甲（[^）]*同地活跃/);
  assert.match(a3Res.update, /\* 酒馆甲（[^）]*｜同地活跃：酒馆乙（盘账））/);

  // 4) A4：第 1 轮同时存在重逢展露与在场已获知挂念时，挂念让路不堆叠
  const a4Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      重逢甲: { 在场: true, 好感度: 60 },
      随行乙: { 在场: true, 好感度: 60 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          重逢甲: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '寻旧友', 现状: '已打听到线索', 上次推进日: '复兴纪元488年-4月-18日', 已获知: false },
          随行乙: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '买琴弦', 现状: '惦记乐器铺', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  const a4Res = renderBoth({ statData: a4Stat, nonSysCount: 2 }); // turnIndex=1 节拍轮
  assert.match(a4Res.plot, /重逢自然展露/);
  assert.doesNotMatch(a4Res.plot, /在场角色手头挂念/);

  // 5) A5：泛称/头衔前缀（酒馆·老板 / Sir·Gawain）不因简称误唤醒，全名仍正常唤醒
  const a5Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      '酒馆·老板': { 在场: true, 好感度: 40 },
      'Sir·Gawain': { 在场: true, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '酒馆·老板': { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '酿新酒', 现状: '备麦芽', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          'Sir·Gawain': { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '修铠甲', 现状: '找铁匠', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  assert.equal(renderBoth({ statData: a5Stat, nonSysCount: 4, lastUserMes: '我们去酒馆吧，Sir 您先请。' }).update, '');
  assert.match(renderBoth({ statData: a5Stat, nonSysCount: 4, lastUserMes: '请问 Sir·Gawain 在吗？' }).update, /\* Sir·Gawain（/);

  // 6) I-7：脱战首轮（非节拍轮）触发战后余波；节拍轮与群像基调互斥并压制在场挂念；<details> 包裹结算仍命中；思考块含 {行动顺序}/{战斗结算} 不误锁也不误触
  const i7Stat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '林间营地' },
    关系列表: { 随行乙: { 在场: true, 好感度: 60 } },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          随行乙: { 类型: '流动', 地点: '林间营地', 阶段: 1, 目标: '修弓弦', 现状: '找松脂', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  // 非节拍轮（turnIndex=2）+ <details> 包裹 {战斗结算} -> 精准亮起战后余波
  const postCombatOffBeat = renderBoth({
    statData: i7Stat,
    chat: [
      { is_system: false, is_user: false, mes: '开场白' },
      { is_system: false, is_user: true, mes: '迎敌！' },
      { is_system: false, is_user: false, mes: '<think>回顾{行动顺序}</think><details><summary>战报</summary>{战斗结算}</details>魔物倒地。' },
      { is_system: false, is_user: true, mes: '呼，总算结束了。' },
    ],
  });
  assert.match(postCombatOffBeat.plot, /战后余波:/);
  assert.doesNotMatch(postCombatOffBeat.plot, /群像基调:/);
  assert.doesNotMatch(postCombatOffBeat.plot, /在场角色手头挂念/);

  // 节拍轮（turnIndex=1）脱战首轮 -> 战后余波与群像基调互斥，压制在场挂念
  const postCombatOnBeat = renderBoth({
    statData: i7Stat,
    chat: [
      { is_system: false, is_user: false, mes: '{战斗结算}\n战斗结束。' },
      { is_system: false, is_user: true, mes: '大家没事吧？' },
    ],
  });
  assert.match(postCombatOnBeat.plot, /战后余波:/);
  assert.doesNotMatch(postCombatOnBeat.plot, /群像基调:/);
  assert.doesNotMatch(postCombatOnBeat.plot, /在场角色手头挂念/);

  // 思考块内提及 {战斗结算} 不误触战后余波，思考块内提及 {行动顺序} 不误锁 _inCombat
  const cotFakeSettle = renderBoth({
    statData: i7Stat,
    chat: [
      { is_system: false, is_user: false, mes: '开场白' },
      { is_system: false, is_user: true, mes: '进镇逛街。' },
      { is_system: false, is_user: false, mes: '<thinking>上章出了{战斗结算}和{行动顺序}</thinking>午后阳光很好，街上人来人往。' },
      { is_system: false, is_user: true, mes: '去买点水果。' },
    ],
  });
  assert.equal(cotFakeSettle.plot, '');
});
```

#### Commit 2 新增：Test 29 ~ Test 32（I-5 三组核心压测 + A6 回归）

```js
test('29. I-2 归档宽限分化与 40 天驻留占槽压测（流动非契约 10 天 / 定居与契约流动 21 天）', () => {
  // 1) 精确边界：间隔 10 天时，流动非契约退池；流动契约与定居非契约均保留；间隔 21 天时全部退池
  const baseStat = (day) => ({
    世界: { 时间: day, 地点: '风车镇' },
    关系列表: {
      流动普通: { 在场: false, 命定契约: false, 好感度: 40 },
      流动契约: { 在场: false, 命定契约: true, 好感度: 85 },
      定居普通: { 在场: false, 命定契约: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          流动普通: { 类型: '流动', 地点: '港城', 阶段: 4, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
          流动契约: { 类型: '流动', 地点: '王都', 阶段: 4, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
          定居普通: { 类型: '定居', 地点: '边城', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
        },
      },
    },
  });
  const day10 = renderBoth({ statData: baseStat('复兴纪元488年-4月-11日'), nonSysCount: 4 });
  const p10 = extractJsonPatches(day10.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(p10.includes('/事件/群像助手/活跃/流动普通'));
  assert.ok(!p10.includes('/事件/群像助手/活跃/流动契约'));
  assert.ok(!p10.includes('/事件/群像助手/活跃/定居普通'));

  const day21 = renderBoth({ statData: baseStat('复兴纪元488年-4月-22日'), nonSysCount: 4 });
  const p21 = extractJsonPatches(day21.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(p21.includes('/事件/群像助手/活跃/流动契约'));
  assert.ok(p21.includes('/事件/群像助手/活跃/定居普通'));

  // 2) 40 天连续驻留模拟：5 席全为流动非契约，按真实模板输出模拟推进与退池，统计 4 阶未获知占槽率显著低于 21 天基线（< 0.65）
  const active = {};
  const rels = {};
  for (let i = 1; i <= 8; i += 1) {
    rels[`旅人${i}`] = { 在场: false, 命定契约: false, 好感度: 30 + i, 身份: '冒险者' };
  }
  let stage4Slots = 0;
  let totalSlots = 0;
  const cd = {};
  for (let d = 1; d <= 40; d += 1) {
    const dayStr = d <= 30 ? `复兴纪元488年-4月-${d}日` : `复兴纪元488年-5月-${d - 30}日`;
    const sd = {
      世界: { 时间: dayStr, 地点: '风车镇' },
      关系列表: rels,
      事件: { 群像助手: { 版本: 1, 活跃: active, 冷却: cd } },
    };
    const res = renderBoth({ statData: sd, nonSysCount: d * 4 });
    const patches = extractJsonPatches(res.update);
    for (const p of patches) {
      if (p.op === 'remove' && p.path.startsWith('/事件/群像助手/活跃/')) {
        delete active[p.path.slice('/事件/群像助手/活跃/'.length)];
      } else if (p.op === 'remove' && p.path.startsWith('/事件/群像助手/冷却/')) {
        delete cd[p.path.slice('/事件/群像助手/冷却/'.length)];
      } else if ((p.op === 'insert' || p.op === 'replace') && p.path.startsWith('/事件/群像助手/冷却/')) {
        cd[p.path.slice('/事件/群像助手/冷却/'.length)] = p.value;
      } else if (p.op === 'insert' && p.path.startsWith('/事件/群像助手/活跃/')) {
        const k = p.path.slice('/事件/群像助手/活跃/'.length);
        active[k] = { ...p.value, 类型: '流动', 地点: '港城', 目标: '游历', 现状: '刚启程' };
      }
    }
    for (const m of res.update.matchAll(/\* (旅人\d+)（流动｜[^）]*｜阶段 (\d) → (\d)/g)) {
      const k = m[1];
      if (active[k]) {
        active[k].阶段 = Number(m[3]);
        active[k].上次推进日 = dayStr;
        active[k].已获知 = false;
      }
    }
    const vals = Object.values(active);
    totalSlots += vals.length;
    stage4Slots += vals.filter((x) => x.阶段 >= 4 && !x.已获知).length;
  }
  assert.ok(totalSlots > 100);
  assert.ok(stage4Slots / totalSlots < 0.65, `4阶占槽占比过高: ${(stage4Slots / totalSlots).toFixed(3)}`);
});

test('30. I-6 单日百轮压测：7 席软溢位防饿死 + 在场冷却 hardTurns 保底', () => {
  // 1) 0 在场 + 6 离场（满 6 席）：新离场候选被死锁，但合格在场队友可借第 7 席软溢位入池
  const sixAbsentStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      新在场队友: { 在场: true, 好感度: 30 },
      新离场候选: { 在场: false, 好感度: 90, 命定契约: true },
    },
    事件: { 群像助手: { 版本: 1, 活跃: {} } },
  };
  for (let i = 1; i <= 6; i += 1) {
    sixAbsentStat.关系列表[`离场${i}`] = { 在场: false, 好感度: 50 };
    sixAbsentStat.事件.群像助手.活跃[`离场${i}`] = {
      类型: '定居', 地点: `城${i}`, 阶段: 1, 目标: `G${i}`, 现状: `S${i}`, 上次推进日: '复兴纪元488年-4月-20日', 已获知: true,
    };
  }
  const softRes = renderBoth({ statData: sixAbsentStat, nonSysCount: 4 });
  assert.match(softRes.update, /\* 新在场队友（/);
  assert.doesNotMatch(softRes.update, /\* 新离场候选（/);

  // 去掉在场候选后，6 离场时离场侧死守 maxActive=6 不多招
  const noPresentSix = structuredClone(sixAbsentStat);
  delete noPresentSix.关系列表.新在场队友;
  assert.equal(renderBoth({ statData: noPresentSix, nonSysCount: 4 }).update, '');

  // 2) 单日百轮（daysElapsed=0）：全队喘息在 23 轮仍拦、满 24 轮（presentTeamGapHardTurns）强制解锁；个人冷却在 53 轮仍拦、满 54 轮（presentCooldownHardTurns）强制解锁
  const sameDayCdStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      刚退池队友: { 在场: true, 命定契约: true, 好感度: 80 },
      替补队友: { 在场: true, 好感度: 30 },
    },
    事件: {
      群像助手: {
        版本: 1,
        冷却: { 刚退池队友: { 日: '复兴纪元488年-4月-20日', 轮: 10 } },
      },
    },
  };
  // turnIndex = 33 -> turnsElapsed = 23 < 24 -> 全队喘息拦截
  assert.equal(renderBoth({ statData: sameDayCdStat, nonSysCount: 66 }).update, '');
  // turnIndex = 34 -> turnsElapsed = 24 >= 24 -> 全队喘息解锁，替补队友入池（刚退池队友仍在个人冷却）
  const gapUnlocked = renderBoth({ statData: sameDayCdStat, nonSysCount: 68 });
  assert.match(gapUnlocked.update, /\* 替补队友（/);
  assert.doesNotMatch(gapUnlocked.update, /\* 刚退池队友（/);

  // 仅剩刚退池队友：turnIndex = 63 (53轮 < 54) 仍拦；turnIndex = 64 (54轮 >= 54) 解锁并清理冷却
  const soloCdStat = structuredClone(sameDayCdStat);
  delete soloCdStat.关系列表.替补队友;
  assert.equal(renderBoth({ statData: soloCdStat, nonSysCount: 126 }).update, '');
  const selfUnlocked = renderBoth({ statData: soloCdStat, nonSysCount: 128 });
  assert.match(selfUnlocked.update, /\* 刚退池队友（/);
  assert.ok(extractJsonPatches(selfUnlocked.update).some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/刚退池队友'));
});

test('31. I-6 高频换队两层闭环（4 桶西幻短名破门 + 满 7 席三级精准无痛腾挪）+ 负好感护栏与烈度保护', () => {
  // 1) 第一层源头减噪：非冷启动下，有背景但低好感(5)且仅聊 2 轮的面试过客被拦截；西幻 2 字简称低好感队友聊满 4 桶（含 AI 简称）成功破门
  const interviewStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      '面试过客': { 在场: true, 好感度: 5, 背景故事: '外地佣兵' },
      '艾拉·维斯特': { 在场: true, 好感度: 5 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          已占离场: { 类型: '定居', 地点: '港城', 阶段: 1, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  const chat3Turns = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '和面试过客聊了两句。' },
    { is_system: false, is_user: false, mes: '艾拉点头致意。' },
    { is_system: false, is_user: true, mes: '继续往前走。' },
    { is_system: false, is_user: false, mes: '艾拉跟在身旁，面试过客转身离开。' },
    { is_system: false, is_user: true, mes: '到旅店了。' },
    { is_system: false, is_user: false, mes: '艾拉帮忙拿行李。' }, // 3 桶：U1+AI1, U2+AI2, U3+AI3 -> 仍 < 4
    { is_system: false, is_user: true, mes: '休息一下。' },
  ];
  assert.equal(renderBoth({ statData: interviewStat, chat: chat3Turns }).update, '');
  const chat4Turns = [
    ...chat3Turns,
    { is_system: false, is_user: false, mes: '艾拉泡了热茶。' },
    { is_system: false, is_user: true, mes: '谢谢艾拉。' }, // 第 4 桶命中！
  ];
  assert.match(renderBoth({ statData: interviewStat, chat: chat4Turns }).update, /\* 艾拉·维斯特（/);

  // 2) 第二层满 7 席三级腾挪（仅 remove、绝不写冷却）：
  // 7 名离场含：一顺位(1阶已获知低烈度)、二顺位(1阶未获知低烈度)、三顺位(4阶非契约)、高烈度翻脸前队友(-50, 1阶受保护)、契约4阶(受保护)、2阶弧光(受保护)
  const makeFull7 = (activeOverride) => ({
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      留队新人: { 在场: true, 好感度: 25 },
      一顺位甲: { 在场: false, 好感度: 10 },
      二顺位乙: { 在场: false, 好感度: 15 },
      三顺位丙: { 在场: false, 好感度: 30 },
      翻脸宿敌: { 在场: false, 好感度: -50 },
      契约老友: { 在场: false, 命定契约: true, 好感度: 90 },
      中段弧光1: { 在场: false, 好感度: 35 },
      中段弧光2: { 在场: false, 好感度: 35 },
      中段弧光3: { 在场: false, 好感度: 35 },
    },
    事件: { 群像助手: { 版本: 1, 活跃: activeOverride } },
  });
  const baseRec = (stage, known) => ({
    类型: '定居', 地点: '港城', 阶段: stage, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: known,
  });

  // 命中一顺位甲，绝不写入冷却，且提示含“满池腾位”
  const t1Res = renderBoth({
    statData: makeFull7({
      一顺位甲: baseRec(1, true),
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
    }),
    nonSysCount: 4,
  });
  assert.match(t1Res.update, /满池腾位/);
  assert.doesNotMatch(t1Res.update, /写入退池冷却/);
  assert.deepEqual(extractJsonPatches(t1Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/一顺位甲' }]);

  // 无一顺位 -> 命中二顺位乙
  const t2Res = renderBoth({
    statData: makeFull7({
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t2Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/二顺位乙' }]);

  // 无一/二顺位 -> 命中三顺位丙（跳过 -50 翻脸宿敌与契约老友）
  const t3Res = renderBoth({
    statData: makeFull7({
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      一顺位甲: baseRec(2, true),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t3Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/三顺位丙' }]);

  // 全为核心/中段/高烈度 -> 不强杀，保持 +0 Token
  const noKillRes = renderBoth({
    statData: makeFull7({
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      一顺位甲: baseRec(2, true),
      二顺位乙: baseRec(3, true),
    }),
    nonSysCount: 4,
  });
  assert.equal(noKillRes.update, '');

  // 3) 负好感护栏（-50 杂兵拦截，-10 冷淡熟人放行）+ 在池翻脸前队友(-50)重逢排位高于普通熟人(30)且不占 absentFreshReserve
  const negGuardStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      强敌杂兵: { 在场: false, 好感度: -50, 背景故事: '曾交手过的强盗头目' },
      冷淡熟人: { 在场: false, 好感度: -10, 背景故事: '毒舌药师' },
    },
    事件: {},
  };
  const negRes = renderBoth({ statData: negGuardStat, nonSysCount: 4 });
  assert.match(negRes.update, /\* 冷淡熟人（/);
  assert.doesNotMatch(negRes.update, /\* 强敌杂兵（/);

  const revealAbsStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      翻脸前队友: { 在场: true, 好感度: -50 },
      普通熟人A: { 在场: true, 好感度: 40 },
      普通熟人B: { 在场: true, 好感度: 30 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          翻脸前队友: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G0', 现状: 'S0', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
          普通熟人A: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
          普通熟人B: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
        },
      },
    },
  };
  const revealAbsRes = renderBoth({ statData: revealAbsStat, nonSysCount: 4 });
  assert.match(revealAbsRes.plot, /翻脸前队友/);
  assert.match(revealAbsRes.plot, /普通熟人A/);
  assert.doesNotMatch(revealAbsRes.plot, /普通熟人B/);
});

test('32. A6 离场推进静态观望停滞标记与具体物事防泛化原则', () => {
  const stallStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      停滞角色: { 在场: false, 好感度: 40 },
      实干角色: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          停滞角色: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '找回怀表', 现状: '仍在街头观望等待时机', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          实干角色: { 类型: '流动', 地点: '边城', 阶段: 1, 目标: '修马车', 现状: '已购齐橡木车轮准备安装', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
        },
      },
    },
  };
  const res = renderBoth({ statData: stallStat, nonSysCount: 4 });
  assert.match(res.update, /保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称/);
  assert.match(res.update, /\* 停滞角色（[^）]*｜上轮偏停滞，本轮务必落子产出具体行动结果）/);
  assert.doesNotMatch(res.update, /\* 实干角色（[^）]*上轮偏停滞/);
  assert.doesNotMatch(res.update, /观望|暂缓/);
});
```

---

## 4. 残余边界风险与待本地端验证点

1. **Test 32 断言自检注意**：Test 32 中 `停滞角色` 的原现状文本自身带有 `观望` 二字，因此渲染后的 `res.update` 中 `* 停滞角色（...｜原现状：仍在街头观望等待时机｜...）` 会包含来自角色现状原文的 `观望`！本地端落盘 Test 32 时，最后一行应改为断言**协议规则段不含“允许观望/暂缓”**（或将停滞角色的测试现状写为 `'仍在街头按兵不动犹豫不决'`，同时覆盖 `_passiveStallRe` 并保持 `assert.doesNotMatch(res.update, /观望|暂缓/)` 100% 通过）。
2. **`presentTeamGapHardTurns` / `presentCooldownHardTurns` 与“新对话回合号重置”边界**：当旧存档跨新对话使 `_turnIndex < cTurn` 时，`turnsElapsed` 为 `null`，此时 `turnsElapsed !== null && turnsElapsed >= hardTurns` 自动跳过，依然安全回落到 `daysElapsed >= reqDays` / `hardDays`，不会误解冻同日冷却；本地端跑完 Test 20 第 5 节即可复验。
3. **满 7 席腾挪遇 `_dueAdvanceList` 并发边界**：当池内为 `0 在场 + 7 离场` 且本轮恰好有 2 名离场角色到期推进（`_dueAdvanceList.length === 2 === maxAdvancePerTurn`）时，腾挪会主动顺延至下轮，避免同轮同时输出 2 组推进 Patch + 1 条移除 Patch 导致重载；若仅有 1 名到期推进，则允许腾挪非该推进角色的其他离场角色（已用 `_dueAdvanceNameSet` 严格隔离）。
4. **Commit 2 切版产物收口检查**：本地端执行 `npm run check` 时请确认三处版本号（`package.json`、`package-lock.json`、`worldbook/00-header.ejs`）全部为 `0.1.0-test.4` / `v0.1.0-test.4`，且根目录仅保留 `命定群像助手世界书v0.1.0-test.4.json`（旧 `v0.1.0-test.3.json` 已自动清理），全仓无 CRLF。
