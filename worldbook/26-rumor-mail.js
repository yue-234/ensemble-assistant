// === 26-rumor-mail.js：远方来信 / 传闻浮现与 I-4 低好感保底席衔接（单目标 + 双轨冷却 + 据点白名单双锁 + 双总闸收口） ===
const _lastRumorPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '上次传闻');
const _hasLastRumorObj = !!(
  _lastRumorPropExists
  && _root['上次传闻']
  && typeof _root['上次传闻'] === 'object'
  && !Array.isArray(_root['上次传闻'])
);
const _lastRumorRaw = _hasLastRumorObj ? _root['上次传闻'] : {};
const _lastRumorDay = _hasLastRumorObj ? _normalizeDay(_lastRumorRaw['日']) : '';
const _lastRumorTurnText = _hasLastRumorObj ? _txt(_lastRumorRaw['轮']).trim() : '';
const _parsedLastRumorTurn = /^\d+$/.test(_lastRumorTurnText) ? Number(_lastRumorTurnText) : null;
const _hasValidRumorTurn = _parsedLastRumorTurn !== null && Number.isSafeInteger(_parsedLastRumorTurn);
const _rumorDaysElapsed = (_currentDay && _lastRumorDay) ? _diffDays(_lastRumorDay, _currentDay) : null;
const _rumorTurnsElapsed = (_hasValidRumorTurn && _turnIndex >= _parsedLastRumorTurn)
  ? (_turnIndex - _parsedLastRumorTurn)
  : null;
const _rumorClockUnusable = _rumorDaysElapsed === null || _rumorDaysElapsed < 0;
const _rumorCooldownBlocked = (() => {
  if (!_hasLastRumorObj) return false;
  if (_rumorClockUnusable) {
    return _rumorTurnsElapsed !== null && _rumorTurnsElapsed < _cfg.rumorCooldownNoDateTurns;
  }
  if (_rumorTurnsElapsed === null) {
    return _rumorDaysElapsed < _cfg.rumorCooldownDays;
  }
  return _rumorDaysElapsed < _cfg.rumorCooldownDays || _rumorTurnsElapsed < _cfg.rumorCooldownTurns;
})();

// 信息隔绝双锁（与《任务助手》shared/geo.js 静默空间/官方地名/高危野外同口径）：
// 须命中有人烟的据点白名单（含官方无后缀聚落），且绝不命中私密/地牢/遗迹/专属空间/个人神国硬黑名单、末段中心词不落在野外
const _rumorHardIsolatedRe = /(?:卧室|主卧|次卧|客房|套房|房间|浴室|书房|寝室|私室|闺房|地牢|地下城|地城|密室|牢房|监狱|暗牢|监牢|囚室|墓穴|陵寝|地宫|古墓|深渊|禁地|洞窟|洞穴|山洞|矿洞|矿坑|密道|暗道|下水道|地下水渠|地下室|地窖|绝壁|秘境|遗迹|废墟|荒村|废村|无人区|深海|公海|孤岛|巢穴|魔窟|祭坛|迷宫|向日葵之居|图书馆之梦|虚空回廊|虚空万藏|白梦之庭|禁忌书库|迷宫书库|真理图书馆|纯白庭院|黄金摇篮|摇篮之梦|源石摇篮|UNN演播室|银钥之门|银钥秘匣|遥远的幻梦境|幻梦境|拉曼查原野|夜梦咖啡馆|雪下小屋|荒废神国|诸神之国度|神国|世界之外|位面之外|现世之外|界外|虚海|空间夹缝|次元夹缝|时空夹缝|时间夹缝|虚空夹缝|虚空之中|星界|(?:意识|精神|心象|灵魂|系统|命定|个人|私人|专属|随身|独立|隐藏|折叠|储物|口袋|梦境|次元|异|亚|纯白|空白|秘境)空间|(?:次|半|亚|异|独立|私人|专属)位面|小世界|掌中界|里世界|镜中界|梦境世界|梦界|心象风景|心象世界)/i;
const _rumorIsolatedExactSegRe = /^(?:梦境|虚空|异界|心象)$/;
const _rumorKnownHubSegRe = /^(?:黑沼镇|第一前哨站|文明哨站|黑色据点|白色据点|边陲之国|比比喇泊|圣都梵尼亚|山脚聚集地|镇海坝|黑方舟|艾瑟嘉德|卢泰西亚|阿兹哈尔|阿勒穆特|拜特·?纳尔|达尔·?苏克|琥珀加德|艾尔文海姆|梵尼亚|巡天王庭|巡天巨兽|潮汐王座|珍珠湾|眠根谷|曙光瞭望|白石修道院|苍籁剧场|凛冬大学)$/;
const _rumorKnownWildSegRe = /^(?:无尽树海|永寂雷林|无尽地城|生态瓶|恐龙生态瓶|埋骨圣所|龙骨丘陵|真菌洼地|臭鱼窝|诺瓦尔河(?:流域|水域)?|悲鸣沼泽|伯恩·?瑞瑟喃斯|骸响之都|骸骨之都|碎星群岛|落星之岛|永冻冰原|永冻平原(?:北部|南部)|龙脊山脉|龙眠之地|泣歌云海|艾琉德雷姆·?尼尔|泣空遗迹|克摩什(?:大陆)?|龙头大陆|巨龙大陆|绝望之巢|巨龙之井|金蚀荒海|钢脊山脉|无尽风痕草原|低语针叶(?:森林|林带|林)|放逐之地|北部冻海|巨大旋涡|碎冕冰脊|赤金沙海|鹰之山脉|北部边境带|烁露林间|冬帷林海|风泣雪原|月隐谷原|鹿鸣峡湾|诸王陵寝)(?:外围|外层|浅层|中层|深层|边缘|内部|核心区)?$/;
const _rumorHubLocRe = /(?:城|镇|村|港|堡|(?:^|[^机])关|渡|京|都|营地|驿站|前哨站|哨站|哨所|据点|酒馆|旅馆|旅店|客栈|大厅|大堂|集市|市场|广场|公会|行会|商会|学院|修道院|教堂|神殿|码头|街|坊|店|铺|庄园|府邸|宅邸|府|宫|院)/g;
const _rumorWildLocRe = /(?:荒野|荒原|荒漠|沙漠|大漠|戈壁|森林|深林|密林|丛林|树海|林海|雪原|冰原|冰脊|沼泽|沼地|峡谷|山谷|山脉|深山|群山|海域|裂隙|荒郊|郊外|山道|林间|林中|旷野)/g;
const _lastRegexMatchEnd = (re, text) => {
  re.lastIndex = 0;
  let lastEnd = -1;
  let m = re.exec(text);
  while (m) {
    lastEnd = m.index + m[0].length;
    m = re.exec(text);
  }
  return lastEnd;
};
const _worldLocParts = _worldLoc ? _worldLoc.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean) : [];
const _playerGodNation = _txt(_obj(_obj(_obj(_sd['主角'])['登神长阶'])['神国'])['名称']).trim();
const _hitPlayerGodNation = _playerGodNation.length >= 2 && (
  _worldLoc === _playerGodNation || _worldLocParts.includes(_playerGodNation)
);
const _hitIsolatedExactSeg = _worldLocParts.some((seg) => _rumorIsolatedExactSegRe.test(seg));
const _hasReachableRumorHub = (() => {
  for (let i = _worldLocParts.length - 1; i >= 0; i -= 1) {
    const seg = _worldLocParts[i];
    if (_rumorKnownWildSegRe.test(seg)) return false;
    if (_rumorKnownHubSegRe.test(seg)) return true;
    const hubEnd = _lastRegexMatchEnd(_rumorHubLocRe, seg);
    const wildEnd = _lastRegexMatchEnd(_rumorWildLocRe, seg);
    if (hubEnd < 0 && wildEnd < 0) continue;
    return hubEnd > wildEnd;
  }
  return false;
})();
const _isRumorIsolatedLoc = !_worldLoc
  || _ownerlessLocSet.has(_worldLoc)
  || _hitPlayerGodNation
  || _hitIsolatedExactSeg
  || _rumorHardIsolatedRe.test(_worldLoc)
  || !_hasReachableRumorHub;

// 地域统一口径：双层大区取前两段，单层大区剔除 国/洲/陆 防止整个大陆被误判为近距路人风声
const _macroAreaSuffixRe = /(?:[境域州省邦领郡区]|[东南西北中]部)$/;
const _extractMacroRegion = (rawLoc) => {
  const s = _txt(rawLoc).trim();
  if (!s || _ownerlessLocSet.has(s)) return '';
  const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  if (!parts.length || _ownerlessLocSet.has(parts[0])) return '';
  if (
    parts.length >= 2
    && _regionSuffixRe.test(parts[0])
    && !_ownerlessLocSet.has(parts[1])
    && _macroAreaSuffixRe.test(parts[1])
  ) {
    return `${parts[0]}·${parts[1]}`;
  }
  return _macroAreaSuffixRe.test(parts[0]) ? parts[0] : '';
};
const _isSameArea = (locA, locB) => {
  const mainA = _normalizeMainLoc(locA);
  const mainB = _normalizeMainLoc(locB);
  if (!mainA || !mainB) return false;
  if (mainA === mainB) return true;
  const regA = _extractMacroRegion(locA);
  const regB = _extractMacroRegion(locB);
  return Boolean(regA && regB && regA === regB);
};

// 组级传信评估器（RT3-3 / W2-8）：严格复用 _cfg.rumorPublicAffection(40)，署名优先契约 > 非敌对最高好感
const _evalRumorGroup = (e) => {
  const groupAbsent = [e.rel, ...e.peers].filter((m) => m && !m.present && !m.muted && !m.upstreamRelease);
  if (!groupAbsent.length) return null;
  const hasContractedMember = groupAbsent.some((m) => m.contracted);
  const isHighFriend = hasContractedMember || groupAbsent.some((m) => m.affection >= _cfg.rumorPublicAffection);
  const isRival = !isHighFriend && groupAbsent.some((m) => !m.contracted && m.affection <= -_cfg.rumorPublicAffection);
  const maxAbsAffection = groupAbsent.reduce((mx, m) => Math.max(mx, Math.abs(m.affection)), 0);
  const friendlyPool = groupAbsent.filter((m) => m.contracted || m.affection >= 0);
  const senderPool = friendlyPool.length ? friendlyPool : groupAbsent;
  const sortedSenders = senderPool.slice().sort((a, b) => {
    if (a.contracted !== b.contracted) return a.contracted ? -1 : 1;
    if (b.affection !== a.affection) return b.affection - a.affection;
    return a.orderIdx - b.orderIdx;
  });
  const mailSender = sortedSenders[0] || e.rel;
  let tier = '';
  if (isHighFriend && e.stage >= 3) {
    tier = 'public';
  } else if (e.type === '远征' && e.stage >= 3) {
    tier = 'trace';
  } else if (isRival && e.stage >= 4) {
    tier = 'trace';
  } else if (!isHighFriend && !isRival && e.stage >= 4 && _isSameArea(e.loc, _worldLoc)) {
    tier = 'trace';
  }
  if (!tier) return null;
  return {
    ...e,
    tier,
    groupAbsent,
    hasContractedMember,
    maxAbsAffection,
    mailSender,
    peerHiddenBriefs: _buildPeerHiddenBriefs(e.peers),
    withReunion: false,
  };
};

// 期待汇合软信号（无状态 12 轮窗口，maxRendezvousPerTurn = 1；让位于战斗/终局/主线/100档/重逢/同行先返/解冻/战后喘息）
const _canTriggerReunion = !_inCombat
  && !_storyClimaxQuiet
  && !_mainEventActive
  && !_bondIs100Active
  && _revealList.length === 0
  && _peerReturnRevealList.length === 0
  && _unfreezeList.length === 0
  && !_showPostCombatBreather;

const _reunionTarget = (() => {
  if (!_canTriggerReunion) return null;
  const cands = [];
  for (const e of _activeEntries) {
    const reqTurn = _reunionMap[e.name];
    if (reqTurn === undefined) continue;
    if (e.retiring || _reserveSwitchNameSet.has(e.name)) continue;
    // W2-11：同槽已合并发过传信并置 已获知: true 后，在 12 轮窗口内抑制重复催促（严格 > reqTurn，防同轮前置传闻与 0>=0 误杀）
    if (_hasValidRumorTurn && _parsedLastRumorTurn > reqTurn && e.known) continue;
    const groupAbsent = [e.rel, ...e.peers].filter((m) => m && !m.present && !m.muted && !m.upstreamRelease);
    const hasContractedMember = groupAbsent.some((m) => m.contracted);
    const maxAbsAffection = groupAbsent.reduce((mx, m) => Math.max(mx, Math.abs(m.affection)), 0);
    cands.push({
      ...e,
      reqTurn,
      hasContractedMember,
      maxAbsAffection,
      peerHiddenBriefs: _buildPeerHiddenBriefs(e.peers),
    });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => {
    const aHighStage = a.stage >= 3 ? 1 : 0;
    const bHighStage = b.stage >= 3 ? 1 : 0;
    if (aHighStage !== bHighStage) return bHighStage - aHighStage;
    if (a.reqTurn !== b.reqTurn) return a.reqTurn - b.reqTurn;
    if (a.hasContractedMember !== b.hasContractedMember) return a.hasContractedMember ? -1 : 1;
    if (b.maxAbsAffection !== a.maxAbsAffection) return b.maxAbsAffection - a.maxAbsAffection;
    return a.rel.orderIdx - b.rel.orderIdx;
  });
  return cands.slice(0, _cfg.maxRendezvousPerTurn)[0] || null;
})();

// 前台焦点严格互斥：仅在安全据点闲暇轮亮起，不与重逢/同行先返/I-8/战后/挂念/主线/100档/战斗/终局/重载更新轮抢戏
const _canTriggerRumor = !_inCombat
  && !_storyClimaxQuiet
  && !_mainEventActive
  && !_bondIs100Active
  && !_isRumorIsolatedLoc
  && !_rumorCooldownBlocked
  && _revealList.length === 0
  && _peerReturnRevealList.length === 0
  && _unfreezeList.length === 0
  && !_showPostCombatBreather
  && !_showPresentGoalBeat
  && !_isHeavyUpdateTurn;

let _reunionMergedIntoRumor = false;
const _rumorTarget = (() => {
  if (_reunionTarget) {
    // 同一槽同时满足传信条件时合并为 1 条带汇合意向的传信；不同槽则由 _reunionTarget 优先并压制传信
    if (
      _canTriggerRumor
      && !_reunionTarget.known
      && !_dueAdvanceNameSet.has(_reunionTarget.name)
      && !_reserveSwitchNameSet.has(_reunionTarget.name)
    ) {
      const merged = _evalRumorGroup(_reunionTarget);
      if (merged) {
        _reunionMergedIntoRumor = true;
        return { ...merged, withReunion: true };
      }
    }
    return null;
  }
  if (!_canTriggerRumor) return null;
  const cands = [];
  for (const e of _activeEntries) {
    // W2-10：传信准入严格绑定领衔 !_dueAdvanceNameSet / !_reserveSwitchNameSet，防 已获知 相反双写
    if (
      e.retiring
      || e.muted
      || e.present
      || e.known
      || _blockedSet.has(e.name)
      || _dueAdvanceNameSet.has(e.name)
      || _reserveSwitchNameSet.has(e.name)
    ) continue;
    const evaluated = _evalRumorGroup(e);
    if (!evaluated) continue;
    cands.push(evaluated);
  }
  if (!cands.length) return null;
  cands.sort((a, b) => {
    if (b.stage !== a.stage) return b.stage - a.stage;
    // 4 阶远征提权至同阶常规 public 之前，防多远征席时 4 阶远征风声被日常来信压死至 28 天无声退池
    const aExp4 = a.stage >= 4 && a.type === '远征';
    const bExp4 = b.stage >= 4 && b.type === '远征';
    if (aExp4 !== bExp4) return aExp4 ? -1 : 1;
    if (a.tier !== b.tier) return a.tier === 'public' ? -1 : 1;
    if (a.hasContractedMember !== b.hasContractedMember) return a.hasContractedMember ? -1 : 1;
    if (b.maxAbsAffection !== a.maxAbsAffection) return b.maxAbsAffection - a.maxAbsAffection;
    const aEl = a.isClockUnusable ? -1 : a.elapsed;
    const bEl = b.isClockUnusable ? -1 : b.elapsed;
    if (bEl !== aEl) return bEl - aEl;
    const aTurns = a.turnsElapsed === null ? -1 : a.turnsElapsed;
    const bTurns = b.turnsElapsed === null ? -1 : b.turnsElapsed;
    if (bTurns !== aTurns) return bTurns - aTurns;
    return a.rel.orderIdx - b.rel.orderIdx;
  });
  return cands[0];
})();

const _rumorKnownPatch = _rumorTarget
  ? { op: 'replace', path: `/事件/群像助手/活跃/${_escPtr(_rumorTarget.rawKey)}/已获知`, value: true }
  : null;
const _rumorCooldownPatch = _rumorTarget
  ? {
    op: _lastRumorPropExists ? 'replace' : 'insert',
    path: '/事件/群像助手/上次传闻',
    value: { 日: _currentDay || '', 轮: _turnIndex },
  }
  : null;

// 无状态低频分流拍位（_beatSlot % 4 === 1，每 12 轮 1 次，与在场挂念偶数拍位永不撞车，且全量互斥含重载更新轮）
const _showSplitBeat = !_inCombat
  && !_storyClimaxQuiet
  && !_mainEventActive
  && !_bondIs100Active
  && _effSplitThreshold > 0
  && _presentCount >= _effSplitThreshold
  && _splittableCount >= 1
  && _beatHit
  && (_beatSlot % _cfg.splitBeatMod === _cfg.splitBeatRem)
  && _revealList.length === 0
  && _peerReturnRevealList.length === 0
  && _unfreezeList.length === 0
  && !_showPostCombatBreather
  && !_isHeavyUpdateTurn
  && !_rumorTarget
  && !_reunionTarget;

const _standaloneReunionTarget = (_reunionTarget && !_reunionMergedIntoRumor) ? _reunionTarget : null;
// R3 §2.6：_reunionTarget 生效时压制普通群像基调与在场手头挂念，防双节拍并发抢戏
const _effShowAmbientBeat = _showAmbientBeat && !_reunionTarget;
const _effShowPresentGoalBeat = _showPresentGoalBeat && !_reunionTarget;

// 双条目最终真 +0 Token 总闸收口（与模板渲染分支 1-to-1 同源，严禁模板内二次过滤输出空壳）
const _hasPlotOutput = !_inCombat && !_storyClimaxQuiet && _emitPlot && (
  _revealList.length > 0
  || _peerReturnRevealList.length > 0
  || _unfreezeList.length > 0
  || _effShowAmbientBeat
  || _showPostCombatBreather
  || _showSplitBeat
  || Boolean(_rumorTarget)
  || Boolean(_standaloneReunionTarget)
);
const _hasUpdateOutput = !_inCombat && !_storyClimaxQuiet && _emitUpdate && (
  _newEnrollList.length > 0
  || _dueAdvanceList.length > 0
  || _presentSyncList.length > 0
  || _conditionalRevealList.length > 0
  || _peerReturnRevealList.length > 0
  || _peerUncondCleanList.length > 0
  || _retireList.length > 0
  || _imprintAddCands.length > 0
  || _unfreezeList.length > 0
  || Boolean(_rumorTarget)
);
_%>
