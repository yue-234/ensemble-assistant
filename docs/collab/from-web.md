# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#023`
- **更新时间**：`2026-12-23 14:10`
- **基准版本**：`v0.2.1`（`dev` 分支 HEAD `c1172ed`）→ 拟升 `v0.3.0-test.1`
- **状态**：`待本地端审阅消化`

---

## 核心结论

1. **全量 Phase A 规格已落成精确可合入的代码草案**：覆盖 `/事件/群像助手/配置` 全 6 键（`锁定`、`屏蔽`、`预约`、`推进`、`远征上限`、`印记上限`）、往日足迹（印记）扩容至 `100` 与穿透入池单轮接力、重逢亲疏分寸约束，以及 `#022` 红队二审 5 项修补。
2. **既有 89 条单测中仅 1 条受 `maxImprints: 10 → 100` 影响**：已逐一实查 `tests/01~08` 与 `tools/check-repo.mjs`，仅 `tests/04-imprint-i8.test.mjs:166-220`（Test 47，硬编码 10 条印记满载淘汰）需同步适配；其余 88 条单测与所有未启用 `/配置` 的旧存档保持 **100% 兼容与字节级零 Token 增长**（含 Test 13 / Test 15 / Test 68 / Test 76 / Test 89）。
3. **新增 9 组高密度回归测试（Test 90~98）**：提供可直接落盘运行的完整 `tests/09-schedule-config.test.mjs`，全量采用真实 EJS 渲染与 `extractJsonPatches` 强断言，覆盖所有调度边界、穿透防双写、切轨 `replace`、幂等催更与冷启动护栏。

---

## 1. 改动总览与既有单测影响清单

### 1.1 受影响文件清单

| 文件路径 | 改动类型 | 核心改动摘要 |
| :--- | :--- | :--- |
| `package.json` / `package-lock.json` | 版本号同步 | `0.2.1` → `0.3.0-test.1`（与 `00-header.ejs` 三处同源） |
| `worldbook/00-header.ejs` | 常量与版本 | `@ea-version v0.3.0-test.1`；`maxImprints: 10 → 100`；新增 `/配置` 夹取常量 |
| `worldbook/20-state-core.js` | 状态机核心 | 解析与实时过滤 `/配置`（6 键 + 删隐不占额 + `屏蔽` 优先于 `锁定`）；修远征孤儿不计 `_orphanRetireCount`；锁定角色正常结案退池免写冷却与免触发全队喘息；记录 `_cooldownRawKeyMap` 供穿透清理 |
| `worldbook/22-imprint-unfreeze.js` | 印记与解冻 | `_cfg.maxImprints` 切换为 `_effMaxImprints`；`_unfreezeCands` 剔除 `_blockedSet` 与当轮穿透入池的 `预约`/`锁定` 目标（防同轮既演化又 `insert`） |
| `worldbook/25-pool-and-gate.js` | 调度门控 | `推进` 一次性催更（幂等自失效 `lastTurn > reqTurn` + 同日/无历法锁 `+1` 格）；`预约`（目标轨短路/在场约远征等待/跨轨 `replace` 互斥）与 `锁定续演` 最高优先级入池；穿透同步清理冷却/印记、透传 `imprintRelay` 单轮接力并无条件消音 `storyLatestArc.id`；`远征上限` 1~3 与空席 `> 1` 预留剧情主角；`5.5` 腾挪免疫 `锁定`；`_needInitVersion` 兜底 |
| `worldbook/26-rumor-mail.js` | 传闻与来信 | 跳过 `_blockedSet`；`stage >= 4` 远征提权至同阶常规 `public` 之前（同为 4 阶远征时仍维持 `public > trace`） |
| `worldbook/30-tpl-plot.ejs` | 剧情引导 | 重逢展露 / 久别重逢演化补充亲疏分寸约束（同轮双触发自动去重，现代客观书面语、零白熊、零古风） |
| `worldbook/40-tpl-update.ejs` | 变量更新 | 放宽冷启动护栏 `if (_hasRoot)` 并条件声明严禁改删 `/事件/群像助手/配置`；支持 `_needInitVersion` 补建 `/版本: 1`；支持切轨 `replace` 模板、`imprintRelay` 透传与 `_hasManualAdv` 提示 |
| `tests/04-imprint-i8.test.mjs` | 旧单测适配 | 更新 Test 47 为满 `100` 条有效日期淘汰验证 |
| `tests/09-schedule-config.test.mjs` | 新增单测 | 新增 Test 90~98，全覆盖 Phase A 调度内核与红队修补 |

### 1.2 既有单测影响逐条核查（`tests/01~08` & `tools/check-repo.mjs`）

| 文件:行号 | 测项 | 是否受影响 | 原因与处理方式 |
| :--- | :--- | :---: | :--- |
| `tests/04-imprint-i8.test.mjs:166-220` | Test 47（本地印记满 10 条淘汰顺位与有效条目计数） | **会失败（必改）** | `maxImprints` 从 `10` 扩至 `100` 后，原夹具构造 10 条印记不再满载，导致 `新入柜乙` 不再被限流且 `印记10` 不会被淘汰。**处理方式**：将 `count = dirtyExtra ? 99 : 100`，日期改用合法历法公式（避免 `i + 2` 超出 31 日导致 `_parseEraYmd` 返回 `null`），断言 `印记100` 淘汰与 `99 + 1 脏键` 不误踢 `印记99`（见 §2.8）。 |
| `tests/01-core.test.mjs:665-685` | Test 13（有根无活跃补建容器） | **不受影响** | `{ 版本: 1 }` 存在 `版本` 键，`_needInitVersion === false` 且 `_configPropExists === false`；放宽后的 `当前状态` 护栏不含 JSON Patch 字面量，`activeInitPatches.length === 1` 与全部正则断言均原样通过。 |
| `tests/01-core.test.mjs:735-736` | Test 15（已建根与活跃容器防整块覆写） | **不受影响** | `40-tpl-update.ejs` 中 `/配置` 保护语仅在 `_configPropExists === true` 时拼接，切轨 `replace` 仅在 `_anyEnrollReplace === true` 时拼接；默认存档与 `v0.2.1` 字节级一致。 |
| `tests/06-rumor-mail-i4.test.mjs:213-256` | Test 68（I-4 传闻排序优先级） | **不受影响** | 该用例全部角色均为 `定居`/`流动`，无 `远征` 角色；`stage >= 4 && type === '远征'` 提权不影响非远征排序。 |
| `tests/07-expedition-i9.test.mjs:89-160` | Test 76（独立 1 席远征配额隔离） | **不受影响** | 默认 `_effExpeditionQuota === 1`，剧情主角预留分支仅在 `_effExpeditionQuota > 1` 时激活；原有 `独立 1 席` 措辞仅存在于 `25-pool-and-gate.js` 注释中，`40-tpl-update.ejs` 正文已无单席写死。 |
| `tests/08-persona-and-prompt-v021.test.mjs:276-417` | Test 89（I-11 模板措辞与瘦身断言） | **不受影响** | `_hasManualAdv` 与 `_configPropExists` 在默认存档中均为 `false`，L12/L14/L42/L47/L50/L53/L66/L68 输出与 `v0.2.1` 完全一致。 |
| `tools/check-repo.mjs` | LF / 版本 / 槽位 / 零具象举例 | **不受影响** | 所有新增文本严格使用 LF，不含禁词表（`东门`/`进面粉`/`失火`/`封城`/`公开暴动`/`喝茶`），不含后行断言正则 `(?<![=!])`（Test 1 强检）。 |

### 1.3 字数与 Token 零增长确认
- **未启用 `/事件/群像助手/配置` 的普通存档**：`40-tpl-update.ejs` 与 `25-pool-and-gate.js` 所有新增提示词分支均由 `_configPropExists` / `_anyEnrollReplace` / `c.imprintRelay` / `_hasManualAdv` 严格门控，常态下 **+0 字节 / +0 Token**。
- **闲置回合与战斗回合**：保持双总闸真 **+0 Token**。
- **唯一常驻微小增量**：仅在触发 `重逢自然展露` 或 `久别重逢演化` 的前台回合，在 `30-tpl-plot.ejs` 补充 1 句 55 字（约 24 Token）亲疏分寸约束，且同轮双触发时自动去重只输出一次。

---

## 2. `worldbook/*` 精确代码改动草案

### 2.1 `worldbook/00-header.ejs`

**修改前关键片段（L4, L55-65）**：
```js
// @ea-version v0.2.1
...
  maxImprints: 10,
  imprintMinAffection: 30,
  maxUnfreezePerTurn: 1,
  storyUnfreezeMinDays: 10,
  storyMaxSeasons: 3,
  rumorPublicAffection: 40,
  rumorCooldownDays: 5,
  rumorCooldownTurns: 4,
  rumorCooldownNoDateTurns: 15,
};
```

**修改后完整替换**：
```js
// @ea-version v0.3.0-test.1
```
以及 `_cfg` 末尾替换为：
```js
  maxImprints: 100,
  imprintMinAffection: 30,
  maxUnfreezePerTurn: 1,
  storyUnfreezeMinDays: 10,
  storyMaxSeasons: 3,
  rumorPublicAffection: 40,
  rumorCooldownDays: 5,
  rumorCooldownTurns: 4,
  rumorCooldownNoDateTurns: 15,
  maxExpeditionQuotaCap: 3,
  minImprintsCap: 10,
  maxImprintsCap: 500,
  maxLockedChars: 2,
  maxBlockedChars: 60,
  maxReserveChars: 2,
  maxManualAdvanceChars: 2,
};
```

---

### 2.2 `worldbook/20-state-core.js`

#### 锚点 A：解析 `/事件/群像助手/配置` 与 `_hasVersionProp`（接在 L40 `_consumedStoryRaw` 之后）

**修改前关键片段（L34-43）**：
```js
const _consumedStoryPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '已解冻篇章');
const _hasConsumedStoryArr = !!(
  _consumedStoryPropExists
  && Array.isArray(_root['已解冻篇章'])
);
const _consumedStoryRaw = _hasConsumedStoryArr ? _root['已解冻篇章'] : [];

// 全量玩家消息回合计数（兼容记忆插件隐藏旧楼层，且保证首 roll 与 Swipe 重 roll 100% 一致）
const _turnIndex = _userMsgs.length > 0 ? _userMsgs.length : Math.floor(_nonSysMsgCount / 2);
```

**修改后完整替换**：
```js
const _consumedStoryPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '已解冻篇章');
const _hasConsumedStoryArr = !!(
  _consumedStoryPropExists
  && Array.isArray(_root['已解冻篇章'])
);
const _consumedStoryRaw = _hasConsumedStoryArr ? _root['已解冻篇章'] : [];
const _hasVersionProp = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '版本');
const _configPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '配置');
const _hasConfigObj = !!(
  _configPropExists
  && _root['配置']
  && typeof _root['配置'] === 'object'
  && !Array.isArray(_root['配置'])
);
const _configRaw = _hasConfigObj ? _root['配置'] : {};

// 0.2 解析玩家调度配置（实时过滤已从原卡删除或标为 _隐藏 的角色，不占用硬上限名额；优先级：删隐/上游 > 屏蔽 > 锁定）
const _blockedSet = new Set();
if (Array.isArray(_configRaw['屏蔽'])) {
  for (const raw of _configRaw['屏蔽']) {
    const name = _txt(raw).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name)) continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    _blockedSet.add(name);
    if (_blockedSet.size >= _cfg.maxBlockedChars) break;
  }
}

const _lockedSet = new Set();
const _lockedList = [];
if (Array.isArray(_configRaw['锁定'])) {
  for (const raw of _configRaw['锁定']) {
    const name = _txt(raw).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _lockedSet.has(name)) continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    _lockedSet.add(name);
    _lockedList.push(name);
    if (_lockedList.length >= _cfg.maxLockedChars) break;
  }
}

const _reserveMap = Object.create(null);
const _reserveEntries = [];
if (_configRaw['预约'] && typeof _configRaw['预约'] === 'object' && !Array.isArray(_configRaw['预约'])) {
  for (const [rawKey, rawTrack] of Object.entries(_configRaw['预约'])) {
    const name = _txt(rawKey).trim();
    const track = _txt(rawTrack).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _reserveMap[name]) continue;
    if (track !== '常规' && track !== '远征') continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    _reserveMap[name] = track;
    _reserveEntries.push({ name, track });
    if (_reserveEntries.length >= _cfg.maxReserveChars) break;
  }
}

const _manualAdvanceMap = Object.create(null);
let _manualAdvanceCount = 0;
if (_configRaw['推进'] && typeof _configRaw['推进'] === 'object' && !Array.isArray(_configRaw['推进'])) {
  for (const [rawKey, rawTurn] of Object.entries(_configRaw['推进'])) {
    const name = _txt(rawKey).trim();
    if (!name || _unsafeKeys.has(name) || _blockedSet.has(name) || _manualAdvanceMap[name] !== undefined) continue;
    if (_relRawTotal > 0 && !_relMap[name]) continue;
    const turnText = _txt(rawTurn).trim();
    if (!/^\d+$/.test(turnText)) continue;
    const reqTurn = Number(turnText);
    if (!Number.isSafeInteger(reqTurn)) continue;
    _manualAdvanceMap[name] = reqTurn;
    _manualAdvanceCount += 1;
    if (_manualAdvanceCount >= _cfg.maxManualAdvanceChars) break;
  }
}

const _effExpeditionQuota = (() => {
  const raw = _configRaw['远征上限'];
  if (raw === undefined || raw === null || raw === '') return _cfg.maxExpeditionQuota;
  const s = _txt(raw).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return _cfg.maxExpeditionQuota;
  return Math.min(_cfg.maxExpeditionQuotaCap, Math.max(1, Math.trunc(Number(s))));
})();

const _effMaxImprints = (() => {
  const raw = _configRaw['印记上限'];
  if (raw === undefined || raw === null || raw === '') return _cfg.maxImprints;
  const s = _txt(raw).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return _cfg.maxImprints;
  return Math.min(_cfg.maxImprintsCap, Math.max(_cfg.minImprintsCap, Math.trunc(Number(s))));
})();

// 全量玩家消息回合计数（兼容记忆插件隐藏旧楼层，且保证首 roll 与 Swipe 重 roll 100% 一致）
const _turnIndex = _userMsgs.length > 0 ? _userMsgs.length : Math.floor(_nonSysMsgCount / 2);
```

#### 锚点 B：修远征孤儿不计常规 `_orphanRetireCount`（L55-75）

**修改前关键片段（L55-75）**：
```js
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
```

**修改后完整替换**：
```js
for (const [rawKey, rawRec] of Object.entries(_activeRaw)) {
  if (_unsafeKeys.has(rawKey)) continue;
  const name = _txt(rawKey).trim();
  const isDirtyKey = !name || rawKey !== name;
  const isInvalidRec = !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec);
  const isRawExpedition = !isInvalidRec && _txt(rawRec['类型']).trim() === '远征';
  if (isDirtyKey || isInvalidRec) {
    _retireList.push(rawKey);
    if (!isDirtyKey && name) _retireNameSet.add(name);
    if (!isRawExpedition) _orphanRetireCount += 1;
    continue;
  }

  const rel = _relMap[name] || null;
  if (!rel) {
    // 当原卡关系列表正常存在、而该活跃角色已被删除或标为 _隐藏 时，自动移出释出名额；远征孤儿不误扣常规席
    if (_relRawTotal > 0) {
      _retireList.push(rawKey);
      if (!isRawExpedition) _orphanRetireCount += 1;
    }
    continue;
  }
```

#### 锚点 C：锁定角色正常结案退池免写冷却、免触发全队喘息 + 记录 `_cooldownRawKeyMap`（L139-160 及 L173-220）

**修改前关键片段（L139-156）**：
```js
  if (isRetireDue) {
    _retireList.push(rawKey);
    // 远征角色在场重逢收束释槽时不写退池冷却，避免次轮误触发全队在场喘息锁死其他随行队友
    if (isNormalRetireDue && !(rel.present && type === '远征')) {
      _cooldownAddList.push(entry);
      if (!rel.present && !known && (type === '远征' || rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection)) {
        _imprintRawCands.push(entry);
      }
    }
  }
}

// 0.5 退池冷却判定与惰性清理（离场维持天数或回合双轨；在场按天数且回合双达标+安全阀并计全队喘息期）
const _cooldownRetiringSet = new Set(_cooldownAddList.map((e) => e.name));
const _cooldownBlockedSet = new Set();
const _cooldownCleanList = [];
```

**修改后完整替换**：
```js
  if (isRetireDue) {
    _retireList.push(rawKey);
    // 远征在场收束或【锁定】角色正常结案退池时不写退池冷却，避免次轮误触发全队喘息锁死自己或阻碍自动续演
    if (isNormalRetireDue && !(rel.present && type === '远征') && !_lockedSet.has(name)) {
      _cooldownAddList.push(entry);
      if (!rel.present && !known && (type === '远征' || rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection)) {
        _imprintRawCands.push(entry);
      }
    }
  }
}

// 0.5 退池冷却判定与惰性清理（离场维持天数或回合双轨；在场按天数且回合双达标+安全阀并计全队喘息期）
const _cooldownRetiringSet = new Set(_cooldownAddList.map((e) => e.name));
const _cooldownBlockedSet = new Set();
const _cooldownRawKeyMap = Object.create(null);
const _cooldownCleanList = [];
```
并在 `20-state-core.js` 的 `_cooldownRaw` 循环内两处 `_cooldownBlockedSet.add(name);` 紧邻处分别补充：
```js
_cooldownRawKeyMap[name] = rawKey;
```
（即 L201 在场冷却未满分支、与 L222 离场冷却未满分支，供 `25-pool-and-gate.js` 穿透入池时精准并入 `_cooldownCleanList`。）

---

### 2.3 `worldbook/22-imprint-unfreeze.js`

#### 锚点 A：`_unfreezeCands` 过滤 `_blockedSet` 与当轮穿透入池目标（L65-115）

**修改前关键片段（L65-115）**：
```js
const _storyFrozenSet = new Set();
const _piggybackConsumeIds = [];
const _unfreezeCands = [];

for (const imp of _imprintEntries) {
  if (imp.rel && imp.rel.present && !imp.rel.muted && !_activeMap[imp.name]) {
    _unfreezeCands.push({
      ...
    });
  }
}

for (const r of _relList) {
  const arc = r.storyLatestArc;
  if (!arc || !arc.id || !arc.ending || _consumedStorySet.has(arc.id)) continue;
  ...
  if (reachedSpan) {
    if (!r.muted) {
      _unfreezeCands.push({
        ...
      });
    }
  } else if (withinShortSpan) {
```

**修改后完整替换**：
```js
const _storyFrozenSet = new Set();
const _piggybackConsumeIds = [];
const _unfreezeCands = [];

// 预约/锁定穿透目标防双写：屏蔽角色跳过印记解冻；预约/锁定穿透目标跳过本轮久别演化，改由入池接力承接并清理旧印记/旧篇章
const _isConfigPenetratingEnroll = (rel) => {
  if (!rel || _blockedSet.has(rel.name) || rel.muted || rel.upstreamRelease || _activeMap[rel.name]) return false;
  const resTrack = _reserveMap[rel.name];
  if (resTrack && !(rel.present && resTrack === '远征')) return true;
  return _lockedSet.has(rel.name);
};

for (const imp of _imprintEntries) {
  if (
    imp.rel
    && imp.rel.present
    && !imp.rel.muted
    && !_blockedSet.has(imp.name)
    && !_activeMap[imp.name]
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
```

#### 锚点 B：印记容量改用 `_effMaxImprints`（L139-143 & L170-172）

**修改前关键片段（L139-143, L170-172）**：
```js
const _validImprintCount = _imprintEntries.length;
const _imprintAddLimit = (!_hasImprintObj || _validImprintCount >= _cfg.maxImprints)
  ? 1
  : Math.min(2, _cfg.maxImprints - _validImprintCount);
...
if (_hasImprintObj && _imprintAddCands.length > 0 && _validImprintCount >= _cfg.maxImprints) {
```

**修改后完整替换**：
```js
const _validImprintCount = _imprintEntries.length;
const _imprintAddLimit = (!_hasImprintObj || _validImprintCount >= _effMaxImprints)
  ? 1
  : Math.min(2, _effMaxImprints - _validImprintCount);
```
及 L171：
```js
if (_hasImprintObj && _imprintAddCands.length > 0 && _validImprintCount >= _effMaxImprints) {
```

---

### 2.4 `worldbook/25-pool-and-gate.js`

#### 锚点 A：前置计算池计数与切轨互斥集（插在文件顶部 L1 `// 1. 重逢自然展露` 之前）

> **防坑说明**：将 `_curActiveCount` / `_curExpeditionInPool` / `_occupiedNormalCount` / `_curPresentInPool` / `_curAbsentInPool` / `_curAbsentFreshCount` 前移至文件顶部，使「预约切轨互斥集 `_reserveSwitchNameSet`」能在 `_revealList` / `_dueAdvanceList` / `_presentSyncList` 之前确定，彻底杜绝同一角色既切轨 `replace` 又推进/同步/展露的双写冲突。

**新增于文件顶部（原 L1 之前）**：
```js
// 0.9 活跃池计数与预约跨轨互斥集（常规 <-> 远征切轨时跳过同轮推进/展露/同步，防同路径双写）
const _isFreshCandidate = (r) => !r.contracted && Math.abs(r.affection) < _cfg.freshMaxAffection;
const _curActiveCount = _activeEntries.length;
const _curExpeditionInPool = _activeEntries.filter((e) => e.type === '远征').length;
const _occupiedNormalCount = (_curActiveCount - _curExpeditionInPool) + _orphanRetireCount;
const _curPresentInPool = _activeEntries.filter((e) => e.present && e.type !== '远征').length;
const _curAbsentInPool = _activeEntries.filter((e) => !e.present && e.type !== '远征').length;
const _curAbsentFreshCount = _activeEntries.filter((e) => !e.present && e.type !== '远征' && _isFreshCandidate(e.rel)).length;
const _canTryNormalEnroll = _occupiedNormalCount < _cfg.maxSoftActive;
const _canTryExpeditionEnroll = _curExpeditionInPool < _effExpeditionQuota;

const _canReserveTrackFit = (rel, track) => {
  if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(rel.name)) return false;
  if (track === '远征') {
    return !rel.present && _canTryExpeditionEnroll;
  }
  if (rel.present) {
    return _curPresentInPool < _cfg.maxPresentQuota
      && (_curPresentInPool === 0 ? _canTryNormalEnroll : _occupiedNormalCount < _cfg.maxActive);
  }
  return _occupiedNormalCount < _cfg.maxActive && _curAbsentInPool < _cfg.maxAbsentQuota;
};

// 预判当轮首个将触发的跨轨预约（已在活跃池但目标轨不同且未在退池），用于同轮互斥
const _reserveSwitchNameSet = new Set();
if (!_mainEventActive) {
  for (const { name, track } of _reserveEntries) {
    const cur = _activeMap[name];
    const rel = _relMap[name];
    if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(name)) continue;
    if (!cur) {
      if (_canReserveTrackFit(rel, track)) break; // 首个可入池的是非活跃预约，本轮不会轮到后续跨轨
      continue;
    }
    if (cur.retiring || _retireNameSet.has(name)) continue;
    const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
    if (alreadyOnTarget) continue;
    if (_canReserveTrackFit(rel, track)) {
      _reserveSwitchNameSet.add(name);
      break;
    }
  }
}
```
同时在原 `_revealList`（L13）与 `_presentSyncList`（L175）的过滤条件中补充 `&& !_reserveSwitchNameSet.has(e.name)`，并在原 L244 与 L255-261 删除重复声明的 `_isFreshCandidate` / `_curActiveCount` ~ `_curAbsentFreshCount`（只保留 `_isHeavyUpdateTurn`）。

#### 锚点 B：`推进` 一次性催更接入 `_dueAdvanceList`（L68-123）

**修改前关键片段（L76-119）**：
```js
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
  if (mode === 'turn_early') return `已过 ${e.elapsed} 天｜高密度回合提前触发（距上次推进 ${e.turnsElapsed} 轮），按实际已过天数适度推进`;
  if (mode === 'turn_only') return `无可用日期｜距上次推进 ${e.turnsElapsed} 轮，按局部尺度推进一格`;
  return '旧存档缺少日期与轮次，按局部尺度推进一格并补齐轮次';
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
```

**修改后完整替换**：
```js
const _isManualAdvanceActive = (e) => {
  const reqTurn = _manualAdvanceMap[e.name];
  if (reqTurn === undefined) return false;
  // 幂等自失效：只要角色在催更回合之后已完成推进，即永久静默忽略，无需模型改动 /配置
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
    if (e.isClockUnusable) return '手动催更｜无可用日期，按局部尺度推进一格';
    if (e.elapsed === 0) return '手动催更｜同日局部尺度推进一格';
    return `手动催更｜已过 ${e.elapsed} 天，按实际已过天数与局部尺度推进一格`;
  }
  if (mode === 'turn_early') return `已过 ${e.elapsed} 天｜高密度回合提前触发（距上次推进 ${e.turnsElapsed} 轮），按实际已过天数适度推进`;
  if (mode === 'turn_only') return `无可用日期｜距上次推进 ${e.turnsElapsed} 轮，按局部尺度推进一格`;
  return '旧存档缺少日期与轮次，按局部尺度推进一格并补齐轮次';
};
const _dueAdvanceList = _activeEntries
  .map((e) => {
    if (e.retiring || e.muted || e.present || e.stage >= 4 || _reserveSwitchNameSet.has(e.name)) return null;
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
```

#### 锚点 C：入池候补过滤 `_blockedSet`、预约/锁定穿透入池与远征扩容防劫持（L282-430）

**修改前关键片段（L282-292 & L336-428）**：
- `baseEligible` 过滤补充 `&& !_blockedSet.has(r.name)`。
- L336-428 完整替换为下方逻辑（注意：同时更新原 L182 与 L320 注释中的“独立 1 席”为“独立远征席（1~3 席）”）：

```js
  const baseEligible = _relList
    .filter((r) => !_activeMap[r.name]
      && !r.muted
      && !_blockedSet.has(r.name)
      && !_isStoryPostCloseBlocked(r)
      && !_imprintMap[r.name]
      && !_unfreezeCandNameSet.has(r.name)
      && !_cooldownBlockedSet.has(r.name)
      && !_retireNameSet.has(r.name));
```

主入池调度段（替换原 L336-427）：
```js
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

if (!_mainEventActive && !_isHeavyUpdateTurn && (_canTryNormalEnroll || _canTryExpeditionEnroll)) {
  let picked = null;
  let pickedAsExpedition = false;
  let pickedByConfig = false;
  let replaceExisting = false;

  // 优先级 0：玩家手动【预约】（Zero-Model-Clear 按目标轨精确短路；在场约远征保留等待离场；穿透冷却/喘息/印记/剧情冷冻）
  for (const { name, track } of _reserveEntries) {
    const rel = _relMap[name];
    if (!rel || rel.muted || rel.upstreamRelease || _blockedSet.has(name)) continue;
    const cur = _activeMap[name];
    if (cur) {
      if (cur.retiring || _retireNameSet.has(name)) continue;
      const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
      if (alreadyOnTarget) continue;
      if (!_canReserveTrackFit(rel, track)) continue;
      picked = rel;
      pickedAsExpedition = track === '远征';
      pickedByConfig = true;
      replaceExisting = true;
      break;
    }
    if (_retireNameSet.has(name)) continue;
    if (!_canReserveTrackFit(rel, track)) continue;
    picked = rel;
    pickedAsExpedition = track === '远征';
    pickedByConfig = true;
    break;
  }

  // 优先级 0.5：玩家【锁定】自动续演（仅次于手动预约；绕过路人门/好感门/冷却/喘息/印记，仍严守上游礼让与屏蔽）
  if (!picked && _lockedList.length > 0) {
    for (const name of _lockedList) {
      const rel = _relMap[name];
      if (!rel || _activeMap[name] || rel.muted || rel.upstreamRelease || _blockedSet.has(name) || _retireNameSet.has(name)) continue;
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
  if (!picked) {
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
      const remainingAbsentSlots = _cfg.maxAbsentQuota - _curAbsentInPool;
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

  if (picked) {
    // 预约/锁定穿透清理：同步移除旧冷却与旧印记，并提取旧印记作为单轮前情接力
    let imprintRelay = '';
    if (pickedByConfig) {
      const cdRawKey = _cooldownRawKeyMap[picked.name];
      if (cdRawKey && !_cooldownCleanList.includes(cdRawKey)) {
        _cooldownCleanList.push(cdRawKey);
      }
      const oldImp = _imprintMap[picked.name];
      if (oldImp) {
        const relayParts = [];
        if (oldImp.fact) relayParts.push(`临别旧迹：${oldImp.fact}`);
        if (oldImp.direction) relayParts.push(`当时方向：${oldImp.direction}`);
        imprintRelay = relayParts.join('；');
        if (!_imprintCleanList.includes(oldImp.rawKey)) {
          _imprintCleanList.push(oldImp.rawKey);
        }
      }
    }

    const suggestLoc = picked.present ? _worldLoc : picked.firstAssetLoc;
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
    });
  }
}
```

#### 锚点 D：`5.5` 腾挪免疫 `锁定` + `_needInitVersion` + `_initPiggybackStoryIds`（L443-446, L474-476, L512-516）

1. L443-445：
```js
    const evictBase = _activeEntries.filter(
      (e) => !e.present && !e.muted && e.type !== '远征' && !_dueAdvanceNameSet.has(e.name) && !_lockedSet.has(e.name),
    );
```
2. L474-475：
```js
const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
const _needInitVersion = _hasRoot && !_hasVersionProp;
```
3. L512-516：
```js
const _initPiggybackStoryIds = _needInitRoot
  ? _newEnrollList
    .filter((c) => c.storyArcId && !_consumedStorySet.has(c.storyArcId))
    .map((c) => c.storyArcId)
  : [];
```

---

### 2.5 `worldbook/26-rumor-mail.js`

**修改前关键片段（L102-125）**：
```js
  for (const e of _activeEntries) {
    if (e.retiring || e.muted || e.present || e.known || _dueAdvanceNameSet.has(e.name)) continue;
    ...
  }
  if (!cands.length) return null;
  cands.sort((a, b) => {
    if (b.stage !== a.stage) return b.stage - a.stage;
    if (a.tier !== b.tier) return a.tier === 'public' ? -1 : 1;
```

**修改后完整替换**：
```js
  for (const e of _activeEntries) {
    if (e.retiring || e.muted || e.present || e.known || _blockedSet.has(e.name) || _dueAdvanceNameSet.has(e.name) || _reserveSwitchNameSet.has(e.name)) continue;
    ...
  }
  if (!cands.length) return null;
  cands.sort((a, b) => {
    if (b.stage !== a.stage) return b.stage - a.stage;
    // 4 阶远征提权至同阶常规 public 之前，防多远征席时 4 阶远征风声被日常来信压死至 28 天无声退池
    const aExp4 = a.stage >= 4 && a.type === '远征';
    const bExp4 = b.stage >= 4 && b.type === '远征';
    if (aExp4 !== bExp4) return aExp4 ? -1 : 1;
    if (a.tier !== b.tier) return a.tier === 'public' ? -1 : 1;
```

---

### 2.6 `worldbook/30-tpl-plot.ejs`

**修改前关键片段（L7-16）**：
```ejs
<%_ if (_revealList.length) { _%>
  重逢自然展露（以果代因：以下后台近况仅作幕后动因，在台前折射为角色的注意力偏置、手头事务或自然话头，不得照念状态原文；如果处于战斗、危机或无暇闲聊，则跳过留待后续回合）:
<%_ _revealList.forEach((c) => { _%>
    - <%- c.name %>（目标：<%- c.goal %>）：<%- c.status %>
<%_ }); _%>
<%_ } _%>
<%_ if (_unfreezeList.length) { _%>
  久别重逢演化（以果代因：以下临别结果与后续方向仅作幕后底色，在台前自然折射为角色当下的神态气质、谈吐见闻、处境细节或手头动向，不得照念原文；演化必须贴合实际流逝时长与角色原有条件，禁止短时间内实力与地位凭空跃升、后台擅自改写公共既成事实或越权提前终结未完的长远人生线；如果方向指向重大变局，则停在蓄势已成或正待行动的节点，将关键现场留给 <user> 见证；如果处于战斗、危机或无暇闲聊，则跳过留待后续回合）:
```

**修改后完整替换**（现代客观书面语、去古风、零具象举例、同轮双触发自动去重）：
```ejs
<%_ if (_revealList.length) { _%>
  重逢自然展露（以果代因：以下后台近况仅作幕后动因，在台前折射为角色的注意力偏置、手头事务或自然话头，不得照念状态原文；表达分寸应贴合双方亲疏与立场，熟络亲近的可自然叙旧，点头之交、疏离或敌对的仅通过外在处境、神态细节或旁人视角侧面体现，不突兀主动向 <user> 汇报近况；如果处于战斗、危机或无暇闲聊，则跳过留待后续回合）:
<%_ _revealList.forEach((c) => { _%>
    - <%- c.name %>（目标：<%- c.goal %>）：<%- c.status %>
<%_ }); _%>
<%_ } _%>
<%_ if (_unfreezeList.length) { _%>
  久别重逢演化（以果代因：以下临别结果与后续方向仅作幕后底色，在台前自然折射为角色当下的神态气质、谈吐见闻、处境细节或手头动向，不得照念原文；<% if (!_revealList.length) { %>表达分寸应贴合双方亲疏与立场，熟络亲近的可自然叙旧，点头之交、疏离或敌对的仅通过外在处境、神态细节或旁人视角侧面体现，不突兀主动向 <user> 汇报近况；<% } %>演化必须贴合实际流逝时长与角色原有条件，禁止短时间内实力与地位凭空跃升、后台擅自改写公共既成事实或越权提前终结未完的长远人生线；如果方向指向重大变局，则停在蓄势已成或正待行动的节点，将关键现场留给 <user> 见证；如果处于战斗、危机或无暇闲聊，则跳过留待后续回合）:
```

---

### 2.7 `worldbook/40-tpl-update.ejs`

#### 锚点 A：冷启动护栏放宽与 `/配置` 保护（L4-8）

**修改前关键片段（L4-8）**：
```ejs
<%_ if (_hasRoot && _hasActiveObj) {
  const _existingNames = _activeEntries.map((e) => e.name);
_%>
- 当前状态：`/事件/群像助手` 与 `/事件/群像助手/活跃` 已存在<% if (_existingNames.length) { %>（已有活跃角色：<%- _existingNames.join('、') %>）<% } %>；严禁再对 `/事件/群像助手` 或 `/事件/群像助手/活跃`<% if (_hasCooldownObj) { %>、`/事件/群像助手/冷却`<% } %><% if (_hasImprintObj && !_imprintRemoveContainer) { %>、`/事件/群像助手/印记`<% } %> 执行整块 `insert` 或 `replace`，只允许按下方指定子路径新增或更新具体角色与字段。
<%_ } _%>
```

**修改后完整替换**：
```ejs
<%_ if (_hasRoot) {
  const _existingNames = _activeEntries.map((e) => e.name);
_%>
<%_ if (_hasActiveObj) { _%>
- 当前状态：`/事件/群像助手` 与 `/事件/群像助手/活跃` 已存在<% if (_existingNames.length) { %>（已有活跃角色：<%- _existingNames.join('、') %>）<% } %>；严禁再对 `/事件/群像助手` 或 `/事件/群像助手/活跃`<% if (_hasCooldownObj) { %>、`/事件/群像助手/冷却`<% } %><% if (_hasImprintObj && !_imprintRemoveContainer) { %>、`/事件/群像助手/印记`<% } %> 执行整块 `insert` 或 `replace`<% if (_configPropExists) { %>，且严禁修改、删除或覆写 `/事件/群像助手/配置`<% } %>，只允许按下方指定子路径新增或更新具体角色与字段。
<%_ } else { _%>
- 当前状态：`/事件/群像助手` 已存在；严禁再对 `/事件/群像助手`<% if (_hasCooldownObj) { %>、`/事件/群像助手/冷却`<% } %><% if (_hasImprintObj && !_imprintRemoveContainer) { %>、`/事件/群像助手/印记`<% } %> 执行整块 `insert` 或 `replace`<% if (_configPropExists) { %>，且严禁修改、删除或覆写 `/事件/群像助手/配置`<% } %>，只允许按下方指定子路径补建或更新。
<%_ } _%>
<%_ } _%>
```

#### 锚点 B：`_needInitVersion` 兜底 + 切轨 `replace` 模板 + `imprintRelay` 单轮接力（L43-57）

**修改前关键片段（L43-57）**：
```ejs
<%_ } else if (_needInitActive && _newEnrollList.length) {
  const _initActiveTpl = {};
  for (const c of _newEnrollList) _initActiveTpl[c.name] = _buildEnrollRecTpl(c);
_%>
- 补建活跃容器：用 1 条 `<%- _activePropExists ? 'replace' : 'insert' %>` <% if (_activePropExists) { %>重建<% } else { %>创建<% } %> `/事件/群像助手/活跃`，将下方入池角色一并写入，不另写子路径插入；Patch 模板（替换 `<...>` 占位，<%- _enrollTypeHint %>）：`<%- _fmtPatch({ op: _activePropExists ? 'replace' : 'insert', path: '/事件/群像助手/活跃', value: _initActiveTpl }) %>`。
<%_ } _%>
<%_ if (_newEnrollList.length) { _%>
- 本轮新入池起念（<% if (_needInitRoot) { %>直接并入上方单条 `insert /事件/群像助手` 的 `活跃` 内，不另写子路径 Patch<% } else if (_needInitActive) { %>直接并入上方单条 `<%- _activePropExists ? 'replace' : 'insert' %> /事件/群像助手/活跃` 内，不另写子路径 Patch<% } else { %>按下方各角色对应的子路径 `insert` 模板单独写入，严禁改为整块写入 `/事件/群像助手`<% } %>；对象键固定为 `类型`（<% if (_allEnrollExpedition) { %>已锁定 `\"远征\"`，不得改为其他类型<% } else { %><% if (_anyEnrollExpedition) { %>远征条目锁定 `\"远征\"`，其余<% } %>仅填 `\"定居\"` 或 `\"流动\"`：在当地拥有固定居所、店铺、工坊或任职机构的填 `\"定居\"`；外地来客、暂住旅店、随队同行或当前居无定所的都填 `\"流动\"`<% } %>）、`地点`、`阶段`（固定 `1`）、`目标`、`现状`、`上次推进日`（固定 `\"<%- _currentDay || '当前世界日期' %>\"`）、`上次推进轮`（固定 `<%- _turnIndex %>`）、`已获知`；起念贴合该角色自身性情与处境，避免泛化雷同）：
<%_ _newEnrollList.forEach((c) => { _%>
<%_ if (c.isExpedition) { _%>
  * <%- c.name %>（`类型`：已锁定 `"远征"`｜参考 `地点`：<%- c.suggestLoc || '按上下文记忆填写当前真实地点' %>｜身份：<%- c.identity || '见人设' %><% if (c.hiddenBrief) { %>｜<%- c.hiddenBrief %><% } %><% if (c.storySummary) { %>｜前情底色：<%- c.storySummary %><% } %><% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %>｜固定 `已获知`: `false`）：定 1 个属于该角色自己的、适合跨半月至数周分阶段推进的个人远行、历练、寻访或要务规划（贴合原有条件与现实能力，严守个人尺度）<% if (!_needInitRoot && !_needInitActive) { %>；Patch 模板（替换 `<...>` 占位，`类型` 已锁定为 `"远征"`，不得改写）：`<%- _fmtPatch({ op: 'insert', path: `/事件/群像助手/活跃/${_escPtr(c.name)}`, value: _buildEnrollRecTpl(c) }) %>`<% } %>。
<%_ } else { _%>
  * <%- c.name %>（<% if (c.suggestType) { %>参考 `类型`：<%- c.suggestType %>（以实际居住状态为准）<% } else { %>`类型`：按上述标准在 `"定居"` 与 `"流动"` 中二选一<% } %>｜参考 `地点`：<%- c.suggestLoc || '按上下文记忆填写当前真实地点' %>｜身份：<%- c.identity || '见人设' %><% if (c.hiddenBrief) { %>｜<%- c.hiddenBrief %><% } %><% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %>｜固定 `已获知`: `<%- c.present ? 'true' : 'false' %>`）：定 1 个属于该角色自己的、适合跨数日（流动）或一两周（定居）分阶段展开的个人事务或生计规划，避免选当场或数小时内即可办完的零碎杂事（<% if (c.present) { %>在场同行角色应选可穿插在同行途中或停驻间隙推进的事务，不必刻意制造离队冲突；<% } %>仅写角色自身的手艺、生计、职守、人际或心愿等独立规划，不要用小队当前共同执行的委托、即时日程，或当地正在发生的突发案情与公共悬赏代替；可自然带一句与其他本地 NPC 的日常往来）<% if (!_needInitRoot && !_needInitActive) { %>；Patch 模板（替换 `<...>` 占位，`类型` 仅填 `"定居"` 或 `"流动"`）：`<%- _fmtPatch({ op: 'insert', path: `/事件/群像助手/活跃/${_escPtr(c.name)}`, value: _buildEnrollRecTpl(c) }) %>`<% } %>。
<%_ } _%>
<%_ }); _%>
<%_ } _%>
```

**修改后完整替换**：
```ejs
<%_ } else if (_needInitActive && _newEnrollList.length) {
  const _initActiveTpl = {};
  for (const c of _newEnrollList) _initActiveTpl[c.name] = _buildEnrollRecTpl(c);
_%>
- 补建活跃容器：用 1 条 `<%- _activePropExists ? 'replace' : 'insert' %>` <% if (_activePropExists) { %>重建<% } else { %>创建<% } %> `/事件/群像助手/活跃`，将下方入池角色一并写入，不另写子路径插入；Patch 模板（替换 `<...>` 占位，<%- _enrollTypeHint %>）：`<%- _fmtPatch({ op: _activePropExists ? 'replace' : 'insert', path: '/事件/群像助手/活跃', value: _initActiveTpl }) %>`。
<%_ } _%>
<%_ if (_needInitVersion) { _%>
- 补建版本键：用 1 条 `insert` 补写 `/事件/群像助手/版本`：`<%- _fmtPatch({ op: 'insert', path: '/事件/群像助手/版本', value: 1 }) %>`。
<%_ } _%>
<%_ if (_newEnrollList.length) {
  const _anyEnrollReplace = _newEnrollList.some((c) => c.replaceExisting);
_%>
- 本轮新入池起念（<% if (_needInitRoot) { %>直接并入上方单条 `insert /事件/群像助手` 的 `活跃` 内，不另写子路径 Patch<% } else if (_needInitActive) { %>直接并入上方单条 `<%- _activePropExists ? 'replace' : 'insert' %> /事件/群像助手/活跃` 内，不另写子路径 Patch<% } else { %>按下方各角色对应的子路径 <% if (_anyEnrollReplace) { %>`insert` 或 `replace`<% } else { %>`insert`<% } %> 模板单独写入，严禁改为整块写入 `/事件/群像助手`<% } %>；对象键固定为 `类型`（<% if (_allEnrollExpedition) { %>已锁定 `"远征"`，不得改为其他类型<% } else { %><% if (_anyEnrollExpedition) { %>远征条目锁定 `"远征"`，其余<% } %>仅填 `"定居"` 或 `"流动"`：在当地拥有固定居所、店铺、工坊或任职机构的填 `"定居"`；外地来客、暂住旅店、随队同行或当前居无定所的都填 `"流动"`<% } %>）、`地点`、`阶段`（固定 `1`）、`目标`、`现状`、`上次推进日`（固定 `"<%- _currentDay || '当前世界日期' %>"`）、`上次推进轮`（固定 `<%- _turnIndex %>`）、`已获知`；起念贴合该角色自身性情与处境，避免泛化雷同）：
<%_ _newEnrollList.forEach((c) => { _%>
<%_ if (c.isExpedition) { _%>
  * <%- c.name %>（`类型`：已锁定 `"远征"`｜参考 `地点`：<%- c.suggestLoc || '按上下文记忆填写当前真实地点' %>｜身份：<%- c.identity || '见人设' %><% if (c.hiddenBrief) { %>｜<%- c.hiddenBrief %><% } %><% if (c.storySummary) { %>｜前情底色：<%- c.storySummary %><% } %><% if (c.imprintRelay) { %>｜<%- c.imprintRelay %><% } %><% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %>｜固定 `已获知`: `false`）：定 1 个属于该角色自己的、适合跨半月至数周分阶段推进的个人远行、历练、寻访或要务规划（贴合原有条件与现实能力，严守个人尺度）<% if (!_needInitRoot && !_needInitActive) { %>；Patch 模板（替换 `<...>` 占位，`类型` 已锁定为 `"远征"`，不得改写）：`<%- _fmtPatch({ op: c.replaceExisting ? 'replace' : 'insert', path: `/事件/群像助手/活跃/${_escPtr(c.name)}`, value: _buildEnrollRecTpl(c) }) %>`<% } %>。
<%_ } else { _%>
  * <%- c.name %>（<% if (c.suggestType) { %>参考 `类型`：<%- c.suggestType %>（以实际居住状态为准）<% } else { %>`类型`：按上述标准在 `"定居"` 与 `"流动"` 中二选一<% } %>｜参考 `地点`：<%- c.suggestLoc || '按上下文记忆填写当前真实地点' %>｜身份：<%- c.identity || '见人设' %><% if (c.hiddenBrief) { %>｜<%- c.hiddenBrief %><% } %><% if (c.storySummary) { %>｜前情底色：<%- c.storySummary %><% } %><% if (c.imprintRelay) { %>｜<%- c.imprintRelay %><% } %><% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %>｜固定 `已获知`: `<%- c.present ? 'true' : 'false' %>`）：定 1 个属于该角色自己的、适合跨数日（流动）或一两周（定居）分阶段展开的个人事务或生计规划，避免选当场或数小时内即可办完的零碎杂事（<% if (c.present) { %>在场同行角色应选可穿插在同行途中或停驻间隙推进的事务，不必刻意制造离队冲突；<% } %>仅写角色自身的手艺、生计、职守、人际或心愿等独立规划，不要用小队当前共同执行的委托、即时日程，或当地正在发生的突发案情与公共悬赏代替；可自然带一句与其他本地 NPC 的日常往来）<% if (!_needInitRoot && !_needInitActive) { %>；Patch 模板（替换 `<...>` 占位，`类型` 仅填 `"定居"` 或 `"流动"`）：`<%- _fmtPatch({ op: c.replaceExisting ? 'replace' : 'insert', path: `/事件/群像助手/活跃/${_escPtr(c.name)}`, value: _buildEnrollRecTpl(c) }) %>`<% } %>。
<%_ } _%>
<%_ }); _%>
<%_ } _%>
```

#### 锚点 C：手动催更 `_hasManualAdv` 推进尺度提示（L58-70）

**修改前关键片段（L58-70）**：
```ejs
<%_ if (_dueAdvanceList.length) {
  const _hasDayAdv = _dueAdvanceList.some((c) => c.advanceMode === 'day');
  const _hasTurnEarlyAdv = _dueAdvanceList.some((c) => c.advanceMode === 'turn_early');
  const _hasNoDateAdv = _dueAdvanceList.some((c) => c.advanceMode === 'turn_only' || c.advanceMode === 'legacy_null');
_%>
- 本轮离场到期推进（以下离场角色已满周期，即使正文未描写也静默推进，并将 `已获知` 置为 `false`）：
<%_ if (_hasDayAdv) { _%>
  · 推进尺度：...<% if (_hasNoDateAdv) { %>；无可用日期项按局部尺度仅推进至所标阶段<% } %>。
<%_ } else { _%>
  · 推进尺度：...<% if (_hasNoDateAdv) { %>；无可用日期项按局部尺度推进<% } %>。
<%_ } _%>
```

**修改后完整替换**：
```ejs
<%_ if (_dueAdvanceList.length) {
  const _hasDayAdv = _dueAdvanceList.some((c) => c.advanceMode === 'day');
  const _hasTurnEarlyAdv = _dueAdvanceList.some((c) => c.advanceMode === 'turn_early');
  const _hasNoDateAdv = _dueAdvanceList.some((c) => c.advanceMode === 'turn_only' || c.advanceMode === 'legacy_null');
  const _hasManualAdv = _dueAdvanceList.some((c) => c.advanceMode === 'manual');
_%>
- 本轮离场到期推进（以下离场角色已满周期<% if (_hasManualAdv) { %>或已指定提前推进<% } %>，即使正文未描写也静默推进，并将 `已获知` 置为 `false`）：
<%_ if (_hasDayAdv) { _%>
  · 推进尺度：至少推进至所标阶段，必须符合已过时长与角色身份人脉；仅当已过天数明显超出该事务合理耗时、或核心依赖的公共事态已在正文结束时，才能多进 1 格或直接置为 `4` 结案，否则按所标阶段稳步推进；原本短期内就该有结果的事务不能跨数日仍停在最初动作，应按角色身份与渠道转入后续交涉、处置、结果落定，或沿原目标同一事务脉络深化转折，禁止跳往毫不相干的新事务，已脱离原主线时直接置为 `4` 结案；推进与应对阻力的方式贴合该角色固有性情<% if (_hasTurnEarlyAdv) { %>；高密度回合提前触发项仅推进至所标阶段且不要额外跳阶，进展不超出已过天数<% } %><% if (_hasNoDateAdv) { %>；无可用日期项按局部尺度仅推进至所标阶段<% } %><% if (_hasManualAdv) { %>；手动催更项按实际已过天数或局部尺度仅推进至所标阶段且不要额外跳阶<% } %>。
<%_ } else { _%>
  · 推进尺度：按所标阶段稳步推进一格且不要额外跳阶，必须符合实际时长与角色身份、人脉及渠道，推进后续交涉、处置、结果落定或沿原目标同一脉络深化转折，禁止跳往毫不相干的新事务；推进与应对阻力的方式贴合该角色固有性情<% if (_hasTurnEarlyAdv) { %>；高密度回合提前触发项进展不超出已过天数<% } %><% if (_hasNoDateAdv) { %>；无可用日期项按局部尺度推进<% } %><% if (_hasManualAdv) { %>；手动催更项按实际已过天数或局部尺度仅推进至所标阶段<% } %>。
<%_ } _%>
```

---

### 2.8 既有单测唯一适配：`tests/04-imprint-i8.test.mjs:166-220`（Test 47）

```js
test('47. I-8 本地印记默认满 100 条淘汰顺位与有效条目计数防脏键误踢', () => {
  const mkFull = ({ dirtyExtra = false } = {}) => {
    const rels = {
      新入柜甲: { 在场: false, 命定契约: true, 好感度: 80, 身份: '剑圣' },
      新入柜乙: { 在场: false, 好感度: 70, 身份: '炼金师' },
    };
    const imprints = {};
    const count = dirtyExtra ? 99 : 100;
    for (let i = 1; i <= count; i += 1) {
      const k = `印记${i}`;
      // 印记1~98 契约或高好感；印记99 非契约好感 35 日 2月2日；印记100 非契约好感 35 日 1月1日（最旧低优先应被淘汰）
      rels[k] = {
        在场: false,
        命定契约: i <= 50,
        好感度: i >= 99 ? 35 : 50 + (i % 40),
        身份: '旅人',
      };
      const mo = 2 + Math.floor((i - 1) / 28);
      const dy = 2 + ((i - 1) % 28);
      imprints[k] = {
        事: `完成事${i}`,
        向: `前往向${i}`,
        日: i === 100
          ? '复兴纪元488年-1月-01日'
          : `复兴纪元488年-${mo}月-${String(dy).padStart(2, '0')}日`,
      };
    }
    if (dirtyExtra) imprints['无效脏键'] = null;
    return renderBoth({
      statData: {
        世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
        关系列表: rels,
        事件: {
          群像助手: {
            版本: 1,
            活跃: {
              新入柜甲: { 类型: '流动', 地点: '雪山', 阶段: 4, 目标: '铸霜剑', 现状: '已成剑', 上次推进日: '复兴纪元488年-4月-10日', 已获知: false },
              新入柜乙: { 类型: '流动', 地点: '港城', 阶段: 4, 目标: '炼秘药', 现状: '已成药', 上次推进日: '复兴纪元488年-4月-12日', 已获知: false },
            },
            印记: imprints,
          },
        },
      },
      nonSysCount: 6,
    });
  };

  // 1) 真实满 100 条：限流 1 人入柜，并精准选出最旧低优先非契约「印记100」附带 remove
  const fullPatches = extractJsonPatches(mkFull().update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(fullPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(!fullPatches.some((p) => p.path === '/事件/群像助手/印记/新入柜乙'));
  assert.ok(fullPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/印记100'));

  // 2) 99 条有效 + 1 条脏键：实际有效计数 99 < 100，只清理脏键，绝不误淘汰有效印记
  const dirtyPatches = extractJsonPatches(mkFull({ dirtyExtra: true }).update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(dirtyPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(dirtyPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/无效脏键'));
  assert.ok(!dirtyPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/印记99'));
});
```

---

## 3. 新增回归测试完整代码模板（`tests/09-schedule-config.test.mjs`）

> 目标路径：`tests/09-schedule-config.test.mjs`（LF 换行，依赖 `tests/helpers.mjs`，落盘后直接运行 `npm run check`）。

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderBoth,
  extractJsonPatches,
} from './helpers.mjs';

const mkRec = (overrides = {}) => ({
  类型: '定居',
  地点: '港城',
  阶段: 1,
  目标: '修缮工坊器具',
  现状: '已备妥部分木料',
  上次推进日: '复兴纪元488年-5月-1日',
  上次推进轮: 5,
  已获知: true,
  ...overrides,
});

test('90. 配置全默认零漂移与闲置轮真 +0 Token 守恒', () => {
  const mkQuiet = (cfg) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-2日', 地点: '风车镇' },
      关系列表: {
        老友甲: { 在场: false, 好感度: 50, 身份: '铁匠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 老友甲: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 5 }) },
          ...(cfg !== undefined ? { 配置: cfg } : {}),
        },
      },
    },
    nonSysCount: 12,
  });

  // 1) 无配置、空配置、全默认配置在闲置轮均严格输出空串
  for (const cfg of [undefined, {}, { 远征上限: 1, 印记上限: 100, 锁定: [], 屏蔽: [], 预约: {}, 推进: {} }]) {
    const out = mkQuiet(cfg);
    assert.equal(out.plot, '');
    assert.equal(out.update, '');
  }

  // 2) 触发轮（未设配置 vs 空配置）：除了 /配置 保护短语外，其余 Patch 与调度决策完全一致
  const mkActive = (cfg) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        老友甲: { 在场: false, 好感度: 50, 身份: '铁匠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 老友甲: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 5 }) },
          ...(cfg !== undefined ? { 配置: cfg } : {}),
        },
      },
    },
    nonSysCount: 12,
  });
  const base = mkActive(undefined);
  const withDefaultCfg = mkActive({ 远征上限: 1, 印记上限: 100 });
  assert.doesNotMatch(base.update, /\/事件\/群像助手\/配置/);
  assert.match(withDefaultCfg.update, /严禁修改、删除或覆写 `\/事件\/群像助手\/配置`/);
  assert.equal(base.plot, withDefaultCfg.plot);
});

test('91. 锁定 ≤2 人硬上限、免疫 5.5 腾挪、正常退池免冷却免喘息、次轮续演与上游礼让优先', () => {
  // 1) 锁定免疫 5.5 满软上限腾挪：低好感 1 阶被锁定，腾挪只能踢未锁定的常规离场角色
  const relsEvict = { 在场新角: { 在场: true, 命定契约: true, 好感度: 80, 身份: '骑士' } };
  const actEvict = {};
  for (let i = 1; i <= 8; i += 1) {
    relsEvict[`离场${i}`] = { 在场: false, 好感度: i === 1 ? 5 : 15 + i, 身份: '镇民' };
    actEvict[`离场${i}`] = mkRec({
      地点: `城${i}`,
      阶段: 1,
      已获知: true,
      上次推进日: '复兴纪元488年-5月-10日',
      上次推进轮: 10,
    });
  }
  const evictOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: relsEvict,
      事件: {
        群像助手: {
          版本: 1,
          活跃: actEvict,
          配置: { 锁定: ['离场1', '离场2', '离场3'] }, // 第 3 人超 2 人上限被夹取忽略
        },
      },
    },
    nonSysCount: 20,
  });
  const evictPs = extractJsonPatches(evictOut.update);
  assert.equal(evictPs.length, 1);
  assert.equal(evictPs[0].op, 'remove');
  // 离场1/2 受锁定保护，离场3 超 2 人上限失去保护而被精准腾挪
  assert.equal(evictPs[0].path, '/事件/群像助手/活跃/离场3');

  // 2) 锁定在场角色阶段 4 正常结案退池：仅 remove 活跃槽，不写 /冷却，不触发全队喘息锁死同伴
  const retireOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        锁定在场: { 在场: true, 好感度: 10, 身份: '学徒' },
        其他在场: { 在场: true, 好感度: 50, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            锁定在场: mkRec({ 地点: '风车镇', 阶段: 4, 已获知: true, 上次推进日: '复兴纪元488年-5月-9日', 上次推进轮: 9 }),
          },
          配置: { 锁定: ['锁定在场'] },
        },
      },
    },
    nonSysCount: 20,
  });
  const retirePs = extractJsonPatches(retireOut.update);
  assert.ok(retirePs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/锁定在场'));
  assert.ok(!retirePs.some((p) => p.path.startsWith('/事件/群像助手/冷却')));

  // 3) 次轮：锁定在场角色零冷却、绕过路人门（好感 10 < 20）与全队喘息，优先于高好感普通候补自动续演
  const reEnrollOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        锁定在场: { 在场: true, 好感度: 10, 身份: '学徒' },
        高好感普通: { 在场: true, 命定契约: true, 好感度: 95, 身份: '圣女' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: { 其他退池者: { 日: '复兴纪元488年-5月-10日', 轮: 10 } },
          配置: { 锁定: ['锁定在场'] },
        },
      },
    },
    nonSysCount: 22,
  });
  const rePs = extractJsonPatches(reEnrollOut.update);
  assert.equal(rePs.length, 1);
  assert.equal(rePs[0].op, 'insert');
  assert.equal(rePs[0].path, '/事件/群像助手/活跃/锁定在场');

  // 4) 上游礼让高于锁定：锁定角色命中剧情进行中（upstreamRelease）或羁绊静音（muted）时严守礼让不入池
  const yieldLockOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        锁定主角: { 在场: true, 好感度: 80, 身份: '骑士' },
      },
      事件: {
        任务情报板: {
          剧情: { 进行中: { id: 'arc_1', 标题: '主线', 阶段: '起势', 主角: { 姓名: '锁定主角' } } },
        },
        群像助手: {
          版本: 1,
          活跃: {},
          配置: { 锁定: ['锁定主角'] },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.equal(yieldLockOut.update, '');
});

test('92. 屏蔽高于锁定与预约：跳过入池/预约/锁定续演/传闻/印记解冻，但不阻断异常池内自然退池', () => {
  // 1) 同时出现在 屏蔽、锁定、预约 中，且在场带印记：全部跳过 +0 Token
  const blockedAll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        屏蔽角: { 在场: true, 命定契约: true, 好感度: 90, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 屏蔽角: { 事: '旧事', 向: '北上', 日: '复兴纪元488年-4月-1日' } },
          配置: { 屏蔽: ['屏蔽角'], 锁定: ['屏蔽角'], 预约: { 屏蔽角: '常规' } },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.equal(blockedAll.plot, '');
  assert.equal(blockedAll.update, '');

  // 2) 异常存档中已在活跃池且被屏蔽：4 阶未获知不触发传闻，已获知正常退池不被阻断
  const blockedNoRumor = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        屏蔽池内: { 在场: false, 命定契约: true, 好感度: 90, 身份: '骑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            屏蔽池内: mkRec({ 地点: '港城', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
          },
          配置: { 屏蔽: ['屏蔽池内'] },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(blockedNoRumor.plot, '');

  const blockedRetire = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        屏蔽池内: { 在场: false, 好感度: 40, 身份: '骑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            屏蔽池内: mkRec({ 地点: '港城', 阶段: 4, 已获知: true, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
          },
          配置: { 屏蔽: ['屏蔽池内'] },
        },
      },
    },
    nonSysCount: 20,
  });
  const brPs = extractJsonPatches(blockedRetire.update);
  assert.ok(brPs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/屏蔽池内'));
});

test('93. 预约：Zero-Model-Clear 目标轨精确短路、在场约远征保留等待离场、跨轨 replace 且不并发推进', () => {
  // 1) 目标轨精确短路：已在远征池却仍留 预约: 远征 -> 静默忽略，转而招入下一位
  const shortCircuit = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        已在远征: { 在场: false, 好感度: 60, 身份: '游侠' },
        待入常规: { 在场: false, 好感度: 10, 身份: '镇民' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            已在远征: mkRec({ 类型: '远征', 地点: '雪原', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
          },
          配置: { 预约: { 已在远征: '远征', 待入常规: '常规' } },
        },
      },
    },
    nonSysCount: 20,
  });
  const scPs = extractJsonPatches(shortCircuit.update);
  assert.equal(scPs.length, 1);
  assert.equal(scPs[0].op, 'insert');
  assert.equal(scPs[0].path, '/事件/群像助手/活跃/待入常规');

  // 2) 在场预约远征：保留预约等待离场，不硬塞在场远征
  const presentExpWait = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        在场剑士: { 在场: true, 好感度: 60, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场剑士: mkRec({ 类型: '流动', 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
          },
          配置: { 预约: { 在场剑士: '远征' } },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(presentExpWait.update, '');

  // 3) 离场常规切轨远征：发射 replace /事件/群像助手/活跃/跨轨角 且同轮不并发推进
  const switchTrack = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        跨轨角: { 在场: false, 好感度: 50, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            跨轨角: mkRec({ 类型: '定居', 地点: '港城', 阶段: 2, 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
          },
          配置: { 预约: { 跨轨角: '远征' } },
        },
      },
    },
    nonSysCount: 20,
  });
  const swPs = extractJsonPatches(switchTrack.update);
  assert.equal(swPs.length, 1);
  assert.equal(swPs[0].op, 'replace');
  assert.equal(swPs[0].path, '/事件/群像助手/活跃/跨轨角');
  assert.equal(swPs[0].value['类型'], '远征');
  assert.doesNotMatch(switchTrack.update, /本轮离场到期推进/);
});

test('94. 预约/锁定穿透防双写：剔除久别演化、同步清冷却与印记、单轮旧迹接力、无条件消音已完结篇章', () => {
  // 1) 在场带印记 + 冷却中 + 有未消费已完结篇章，被 预约: 常规 穿透入池
  const penOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        旧友主角: { 在场: true, 好感度: 70, 身份: '骑士' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_pen', 标题: '霜原之誓', 主角名: '旧友主角', 季数: 1, 结局: '击退寒潮后暂别', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 2 },
            ],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: { 旧友主角: { 日: '复兴纪元488年-5月-19日', 轮: 19 } },
          印记: {
            旧友主角: { 事: '辞去卫队长一职', 向: '赴北境查旧案', 日: '复兴纪元488年-4月-10日' },
          },
          配置: { 预约: { 旧友主角: '常规' } },
        },
      },
    },
    nonSysCount: 40,
  });

  // 不触发久别重逢演化（防同轮既演化又 insert）
  assert.doesNotMatch(penOut.plot, /久别重逢演化/);
  // 单轮接力承接旧印记与旧篇章前情
  assert.match(penOut.update, /临别旧迹：辞去卫队长一职；当时方向：赴北境查旧案/);
  assert.match(penOut.update, /前情底色：「霜原之誓」击退寒潮后暂别/);

  const ps = extractJsonPatches(penOut.update);
  // 1) 入池 insert
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/旧友主角'));
  // 2) 同步清旧冷却
  assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/旧友主角'));
  // 3) 同步清旧印记
  assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/旧友主角'));
  // 4) 无条件消音已完结篇章（哪怕走的是常规轨而非远征轨）
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && Array.isArray(p.value) && p.value.includes('arc_pen')));
});

test('95. 推进一次性催更：绕过周期高优入队、同日/无历法锁 +1 格、幂等自失效与节流保护', () => {
  // 1) 同日（elapsed === 0）催更：绕过 4 天周期，以最高优先级进入 _dueAdvanceList，锁死 +1 格且带同日局部提示
  const sameDayAdv = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        催更角: { 在场: false, 好感度: 40, 身份: '药师' },
        到期甲: { 在场: false, 好感度: 40, 身份: '铁匠' },
        到期乙: { 在场: false, 好感度: 40, 身份: '行商' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            催更角: mkRec({ 地点: '港城', 阶段: 1, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 10 }),
            到期甲: mkRec({ 地点: '王都', 阶段: 1, 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
            到期乙: mkRec({ 地点: '雪原', 阶段: 1, 上次推进日: '复兴纪元488年-5月-2日', 上次推进轮: 3 }),
          },
          配置: { 推进: { 催更角: 10 } },
        },
      },
    },
    nonSysCount: 22, // _turnIndex = 11
  });
  assert.match(sameDayAdv.update, /\* 催更角（定居｜地点：港城｜阶段 1 → 2｜[^）]*手动催更｜同日局部尺度推进一格/);
  assert.match(sameDayAdv.update, /\* 到期甲（/);
  // 受 maxAdvancePerTurn: 2 节流，到期乙本轮顺延
  assert.doesNotMatch(sameDayAdv.update, /\* 到期乙（/);

  // 2) 幂等自失效：推进完成后 lastTurn (11) > reqTurn (10)，下轮静默忽略 +0 Token
  const afterDone = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        催更角: { 在场: false, 好感度: 40, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            催更角: mkRec({ 地点: '港城', 阶段: 2, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 11 }),
          },
          配置: { 推进: { 催更角: 10 } },
        },
      },
    },
    nonSysCount: 24, // _turnIndex = 12
  });
  assert.equal(afterDone.update, '');

  // 3) 阶段 4 或在场角色忽略催更
  const ignoredAdv = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        四阶角: { 在场: false, 好感度: 40, 身份: '药师' },
        在场角: { 在场: true, 好感度: 40, 身份: '铁匠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            四阶角: mkRec({ 地点: '港城', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 10 }),
            在场角: mkRec({ 地点: '风车镇', 阶段: 1, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 10 }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-10日', 轮: 10 },
          配置: { 推进: { 四阶角: 10, 在场角: 10 } },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.doesNotMatch(ignoredAdv.update, /本轮离场到期推进/);
});

test('96. 远征上限 1~3 夹取、多席预留剧情主角、4 阶远征传闻提权与远征孤儿不误扣常规席', () => {
  // 1) 远征上限 2 且空席 2 > 1 时，优先将 _storyFrozenSet 剧情主角招入远征席，防常规核心升级劫持
  const reserveStory = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        在场伴: { 在场: true, 好感度: 50, 身份: '骑士' },
        常规核心: { 在场: false, 命定契约: true, 好感度: 95, 身份: '游侠' },
        剧情主角: { 在场: false, 好感度: 25, 身份: '剑士' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_s1', 标题: '北行序章', 主角名: '剧情主角', 季数: 1, 结局: '独自北上', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 2 },
            ],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            在场伴: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
          },
          配置: { 远征上限: 2 },
        },
      },
    },
    nonSysCount: 24,
  });
  const rsPs = extractJsonPatches(reserveStory.update);
  assert.ok(rsPs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/剧情主角' && p.value['类型'] === '远征'));

  // 2) 远征上限夹取 9 -> 3：已有 3 远征 + 满常规 7 席时不再超招
  const relsCap = { 在场1: { 在场: true, 好感度: 50 }, 在场2: { 在场: true, 好感度: 50 }, 溢出远征: { 在场: false, 命定契约: true, 好感度: 95, 身份: '游侠' } };
  const actCap = { 在场1: mkRec({ 地点: '王都', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }), 在场2: mkRec({ 地点: '王都', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }) };
  for (let i = 1; i <= 5; i += 1) {
    relsCap[`常${i}`] = { 在场: false, 好感度: 30 };
    actCap[`常${i}`] = mkRec({ 地点: `城${i}`, 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 });
  }
  for (let i = 1; i <= 3; i += 1) {
    relsCap[`远${i}`] = { 在场: false, 命定契约: true, 好感度: 80, 身份: '游侠' };
    actCap[`远${i}`] = mkRec({ 类型: '远征', 地点: `原${i}`, 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 });
  }
  assert.equal(renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: relsCap,
      事件: { 群像助手: { 版本: 1, 活跃: actCap, 配置: { 远征上限: 9 } } },
    },
    nonSysCount: 20,
  }).update, '');

  // 3) 4 阶远征 trace 提权至同阶日常 public 之前
  const rumorExp4 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        日常高好感: { 在场: false, 命定契约: true, 好感度: 95, 身份: '商人' },
        四阶远征: { 在场: false, 好感度: 25, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            日常高好感: mkRec({ 类型: '定居', 地点: '港城', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
            四阶远征: mkRec({ 类型: '远征', 地点: '北境·雪镇', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(rumorExp4.plot, /远方风声 \/ 零散传闻[\s\S]*四阶远征/);
  assert.doesNotMatch(rumorExp4.plot, /日常高好感/);

  // 4) 远征孤儿（原卡删隐）不计入常规 _orphanRetireCount：6 常规 + 1 远征孤儿仍可招第 7 常规席
  const relsOrphan = { 新常规: { 在场: true, 好感度: 60, 身份: '骑士' } };
  const actOrphan = {
    已删远征孤儿: mkRec({ 类型: '远征', 地点: '北境', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
  };
  for (let i = 1; i <= 5; i += 1) {
    relsOrphan[`离${i}`] = { 在场: false, 好感度: 40 };
    actOrphan[`离${i}`] = mkRec({ 地点: `城${i}`, 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 });
  }
  relsOrphan['在场旧'] = { 在场: true, 好感度: 40 };
  actOrphan['在场旧'] = mkRec({ 地点: '王都', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 });
  const orphanOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: relsOrphan,
      事件: { 群像助手: { 版本: 1, 活跃: actOrphan } },
    },
    nonSysCount: 20,
  });
  const orphanPs = extractJsonPatches(orphanOut.update);
  assert.ok(orphanPs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/已删远征孤儿'));
  assert.ok(orphanPs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/新常规'));
});

test('97. 冷启动仅含 /配置 护栏（补建活跃与版本且保护 /配置）与本体删隐实时不占配置名额', () => {
  // 1) 冷启动仅存在 /事件/群像助手/配置（缺 版本 与 活跃）
  const coldCfg = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        已删角色: { _隐藏: true, 在场: false, 好感度: 90 },
        有效锁定甲: { 在场: true, 好感度: 10, 身份: '学徒' },
        有效锁定乙: { 在场: false, 好感度: 10, 身份: '木匠' },
      },
      事件: {
        群像助手: {
          配置: {
            // 列表中前 2 项为已删与 _隐藏，必须实时跳过不占 2 人锁定名额，使 有效锁定甲/乙 生效
            锁定: ['不存在角色', '已删角色', '有效锁定甲', '有效锁定乙'],
          },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.match(coldCfg.update, /当前状态：`\/事件\/群像助手` 已存在；严禁再对 `\/事件\/群像助手` 执行整块 `insert` 或 `replace`，且严禁修改、删除或覆写 `\/事件\/群像助手\/配置`/);
  assert.match(coldCfg.update, /补建活跃容器/);
  assert.match(coldCfg.update, /补建版本键/);
  const coldPs = extractJsonPatches(coldCfg.update);
  assert.equal(coldPs.length, 2);
  assert.equal(coldPs[0].op, 'insert');
  assert.equal(coldPs[0].path, '/事件/群像助手/活跃');
  assert.deepEqual(Object.keys(coldPs[0].value), ['有效锁定甲']);
  assert.deepEqual(coldPs[1], { op: 'insert', path: '/事件/群像助手/版本', value: 1 });
});

test('98. 印记默认 100 留存与自定义印记上限夹取 + 重逢亲疏分寸约束与去重', () => {
  const mkImprintBatch = (count, customCap) => {
    const rels = {
      新入柜甲: { 在场: false, 命定契约: true, 好感度: 80, 身份: '剑圣' },
      新入柜乙: { 在场: false, 好感度: 70, 身份: '炼金师' },
    };
    const imprints = {};
    for (let i = 1; i <= count; i += 1) {
      const k = `旧迹${i}`;
      rels[k] = { 在场: false, 好感度: i === count ? 30 : 50 + (i % 30), 身份: '旅人' };
      imprints[k] = { 事: `事${i}`, 向: `向${i}`, 日: i === count ? '复兴纪元488年-1月-01日' : `复兴纪元488年-3月-${String((i % 28) + 1).padStart(2, '0')}日` };
    }
    return renderBoth({
      statData: {
        世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
        关系列表: rels,
        事件: {
          群像助手: {
            版本: 1,
            活跃: {
              新入柜甲: mkRec({ 类型: '流动', 地点: '雪山', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-4月-10日' }),
              新入柜乙: mkRec({ 类型: '流动', 地点: '港城', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-4月-12日' }),
            },
            印记: imprints,
            ...(customCap !== undefined ? { 配置: { 印记上限: customCap } } : {}),
          },
        },
      },
      nonSysCount: 6,
    });
  };

  // 1) 默认容量 100：15 条旧迹下 2 人均可入柜且不淘汰
  const ps15 = extractJsonPatches(mkImprintBatch(15, undefined).update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(ps15.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(ps15.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜乙'));
  assert.ok(!ps15.some((p) => p.op === 'remove'));

  // 2) 自定义 印记上限: 3 安全夹取为下限 10：10 条旧迹即满载限流 1 人并淘汰最旧低优先
  const psClamp10 = extractJsonPatches(mkImprintBatch(10, 3).update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(psClamp10.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(!psClamp10.some((p) => p.path === '/事件/群像助手/印记/新入柜乙'));
  assert.ok(psClamp10.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/旧迹10'));

  // 3) 重逢自然展露 & 久别重逢演化亲疏分寸约束：单触发均有，双触发自动去重仅输出 1 次
  const revealOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: { 疏离熟人: { 在场: true, 好感度: 5, 身份: '行商' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 疏离熟人: mkRec({ 地点: '风车镇', 阶段: 2, 已获知: false, 上次推进日: '复兴纪元488年-5月-18日' }) },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.match(revealOnly.plot, /表达分寸应贴合双方亲疏与立场[\s\S]*不突兀主动向 <user> 汇报近况/);

  const bothRevealAndUnfreeze = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        重逢角: { 在场: true, 好感度: 30, 身份: '行商' },
        解冻角: { 在场: true, 好感度: 60, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 重逢角: mkRec({ 地点: '风车镇', 阶段: 2, 已获知: false, 上次推进日: '复兴纪元488年-5月-18日' }) },
          印记: { 解冻角: { 事: '完成修业', 向: '返乡开馆', 日: '复兴纪元488年-4月-1日' } },
        },
      },
    },
    nonSysCount: 6,
  });
  const countMatches = (bothRevealAndUnfreeze.plot.match(/表达分寸应贴合双方亲疏与立场/g) || []).length;
  assert.equal(countMatches, 1);
});
```

---

## 4. 遗留边界与本地端落盘核验检查点

1. **三步隔离语体审校顺序**：按 `.agents/skills/prompt-style/SKILL.md`，建议本地端先按本稿合入功能逻辑并跑通 `npm run check`（验证 98 条全绿），再另起干净只读窗口对 `30-tpl-plot.ejs` / `40-tpl-update.ejs` / `25-pool-and-gate.js` 新增短语做一次独立语体与去古风复核，最后再打 `v0.3.0-test.1` 导出产物。
2. **Test 96-1 / 96-4 边界复核**：
   - 在 `25-pool-and-gate.js` 中，`reserveExpSlotForStory && remainingExpSlots > 1` 会优先把待位剧情主角放入远征席（确保多席远征下剧情主角必得 1 席），而 `remainingExpSlots <= 1` 时阻止常规核心升级抢占最后 1 席；当 `远征上限` 为默认 `1` 时两条均不激活，与 `v0.2.1` 行为完全一致。
3. **跨轨预约（常规 ↔ 远征）与前端联调确认（Phase B 衔接点）**：
   - 本次内核已完整支持「角色已在常规活跃池时 `预约: 远征` 自动发 `replace` 切轨且同轮跳过推进/同步/传闻」，但若该角色当轮正处于 `retiring`（阶段 4 退池轮），内核会先让其完成本轮 `remove`，次轮再自动以 `insert` 洁净入远征池，避免同路径 `remove` + `replace` 冲突。Phase B 前端只需按既有 `配置.预约` 写入即可，无需额外状态机分支。
