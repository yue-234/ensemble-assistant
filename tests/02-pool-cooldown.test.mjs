import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLOT_ORDER,
  UPDATE_ORDER,
  VERSION,
  WB_JSON,
  makeChat,
  renderBoth,
  extractJsonPatches,
} from './helpers.mjs';

test('20. 退池冷却在场/离场拆轨（在场 7天&&20轮+14天安全阀 / 离场 5天||12轮）、全队喘息期与惰性清理自愈', () => {
  // 1) 冷却容器已存在时：禁止整块覆写 /冷却；正常退池按子路径 insert/replace，脏键/孤儿/重逢已活跃残留被顺带清理且不与同轮退池冲突
  const existingCdStat = {
    世界: { 时间: '复兴纪元488年-4月-12日', 地点: '风车镇' },
    关系列表: {
      刚结案甲: { 在场: true, 好感度: 80 },
      二次结案乙: { 在场: false, 好感度: 50 },
      未满期旧人: { 在场: true, 好感度: 70 },
      仍在池中丁: { 在场: true, 好感度: 60 },
      被删角色戊: { 在场: false, _隐藏: true },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          刚结案甲: { 类型: '流动', 地点: '风车镇', 阶段: 4, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-12日', 已获知: true },
          二次结案乙: { 类型: '定居', 地点: '王都', 阶段: 4, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-12日', 已获知: true },
          仍在池中丁: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-12日', 已获知: true },
        },
        冷却: {
          二次结案乙: { 日: '复兴纪元488年-4月-01日', 轮: 1 }, // 活跃与冷却重名且即将再度退池，不得同轮先删后改，应直接 replace
          未满期旧人: { 日: '复兴纪元488年-4月-12日', 轮: 10 }, // turnIndex=12 -> 2轮 < 20 且 0天 < 7，保留不删
          仍在池中丁: { 日: '复兴纪元488年-4月-12日', 轮: 9 }, // 已在活跃池中，冗余清理
          被删角色戊: { 日: '复兴纪元488年-4月-12日', 轮: 9 }, // 已隐藏，失效清理
          ' 坏空格 ': { 日: '复兴纪元488年-4月-12日', 轮: 9 },
          '': { 日: '复兴纪元488年-4月-12日', 轮: 9 },
          坏数组: [],
        },
      },
    },
  };
  const retireWithExistingCd = renderBoth({ statData: existingCdStat, nonSysCount: 24 }); // _turnIndex = 12
  assert.match(retireWithExistingCd.update, /弧光结案退池（[^）]*并写入退池冷却，请完整输出下方全部 Patch）：/);
  assert.match(retireWithExistingCd.update, /严禁再对 `\/事件\/群像助手` 或 `\/事件\/群像助手\/活跃`、`\/事件\/群像助手\/冷却` 执行整块 `insert` 或 `replace`/);
  const cdPatches = extractJsonPatches(retireWithExistingCd.update);
  assert.deepEqual(
    cdPatches.find((p) => p.path === '/事件/群像助手/冷却/刚结案甲'),
    { op: 'insert', path: '/事件/群像助手/冷却/刚结案甲', value: { 日: '复兴纪元488年-4月-12日', 轮: 12 } },
  );
  assert.deepEqual(
    cdPatches.find((p) => p.path === '/事件/群像助手/冷却/二次结案乙'),
    { op: 'replace', path: '/事件/群像助手/冷却/二次结案乙', value: { 日: '复兴纪元488年-4月-12日', 轮: 12 } },
  );
  const cdRemovedPaths = cdPatches.filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(cdRemovedPaths.includes('/事件/群像助手/冷却/仍在池中丁'));
  assert.ok(cdRemovedPaths.includes('/事件/群像助手/冷却/被删角色戊'));
  assert.ok(cdRemovedPaths.includes('/事件/群像助手/冷却/ 坏空格 '));
  assert.ok(cdRemovedPaths.includes('/事件/群像助手/冷却/'));
  assert.ok(cdRemovedPaths.includes('/事件/群像助手/冷却/坏数组'));
  assert.ok(!cdRemovedPaths.includes('/事件/群像助手/冷却/二次结案乙'));
  assert.ok(!cdRemovedPaths.includes('/事件/群像助手/冷却/未满期旧人'));

  // 2) 全队喘息期（2天&&6轮，安全阀5天）：女主契约刚在场退池 1 天且 10 轮时，同队在场候补也暂缓入池，但离场候补正常补位；满 2 天且 6 轮后允许轮换入池
  const coolingStat = {
    世界: { 时间: '复兴纪元488年-4月-13日', 地点: '风车镇' },
    关系列表: {
      女主契约: { 在场: true, 命定契约: true, 好感度: 100 },
      新镇民: { 在场: true, 命定契约: false, 好感度: 20, 身份: '杂货店学徒' },
      离场A: { 在场: false, 好感度: 40 },
      离场B: { 在场: false, 好感度: 30 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          离场A: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-13日', 已获知: true },
          离场B: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-13日', 已获知: true },
        },
        冷却: {
          女主契约: { 日: '复兴纪元488年-4月-12日', 轮: 20 },
        },
      },
    },
  };
  const teamGapBlocked = renderBoth({ statData: coolingStat, nonSysCount: 60 }); // 1天 < 2天, 10轮 >= 6 -> 全队喘息拦截在场新镇民
  assert.equal(teamGapBlocked.update, '');

  const teamGapDaysOnlyBlocked = structuredClone(coolingStat);
  teamGapDaysOnlyBlocked.世界.时间 = '复兴纪元488年-4月-14日'; // 2天 >= 2天，但 turnsElapsed=2 < 6 -> 仍处全队喘息拦截
  teamGapDaysOnlyBlocked.事件.群像助手.活跃.离场A.上次推进日 = '复兴纪元488年-4月-14日';
  teamGapDaysOnlyBlocked.事件.群像助手.活跃.离场B.上次推进日 = '复兴纪元488年-4月-14日';
  assert.equal(renderBoth({ statData: teamGapDaysOnlyBlocked, nonSysCount: 44 }).update, ''); // _turnIndex = 22 -> turnsElapsed = 2 < 6

  const teamGapHardDays = structuredClone(coolingStat);
  teamGapHardDays.世界.时间 = '复兴纪元488年-4月-17日'; // 5天 >= 5 安全阀，即使 turnsElapsed=0 也强制解除喘息并入池新镇民
  teamGapHardDays.事件.群像助手.活跃.离场A.上次推进日 = '复兴纪元488年-4月-17日';
  teamGapHardDays.事件.群像助手.活跃.离场B.上次推进日 = '复兴纪元488年-4月-17日';
  assert.match(renderBoth({ statData: teamGapHardDays, nonSysCount: 40 }).update, /\* 新镇民（/); // _turnIndex = 20 -> turnsElapsed = 0

  const teamGapAllowsAbsent = structuredClone(coolingStat);
  teamGapAllowsAbsent.关系列表.离场补位 = { 在场: false, 好感度: 35 };
  assert.match(renderBoth({ statData: teamGapAllowsAbsent, nonSysCount: 60 }).update, /\* 离场补位（/);

  const teamGapExpired = structuredClone(coolingStat);
  teamGapExpired.世界.时间 = '复兴纪元488年-4月-14日'; // 2天 && 10轮 >= 2天 && 6轮 -> 喘息结束但女主个人仍在冷却(7天&&20轮)
  const rotatedRes = renderBoth({ statData: teamGapExpired, nonSysCount: 60 });
  assert.match(rotatedRes.update, /\* 新镇民（/);
  assert.doesNotMatch(rotatedRes.update, /\* 女主契约/);

  // 无新镇民时，在场个人冷却期间单满 7 天未满 20 轮、或单满 20 轮未满 7 天均仍拦截（绝不频频重入）
  const withClock = (base, day) => {
    const next = structuredClone(base);
    next.世界.时间 = day;
    if (next.事件?.群像助手?.活跃?.离场A) next.事件.群像助手.活跃.离场A.上次推进日 = day;
    if (next.事件?.群像助手?.活跃?.离场B) next.事件.群像助手.活跃.离场B.上次推进日 = day;
    return next;
  };
  const noOtherCandidate = structuredClone(coolingStat);
  delete noOtherCandidate.关系列表.新镇民;
  const daysOnlyBlocked = withClock(noOtherCandidate, '复兴纪元488年-4月-20日'); // 8天 >= 7，但 turnsElapsed=10 < 20
  assert.equal(renderBoth({ statData: daysOnlyBlocked, nonSysCount: 60 }).update, '');

  const turnsOnlyBlocked = withClock(noOtherCandidate, '复兴纪元488年-4月-15日'); // 3天 < 7，但 turnsElapsed=25 >= 20
  assert.equal(renderBoth({ statData: turnsOnlyBlocked, nonSysCount: 90 }).update, '');

  // 3) 即使双双到期，只要常规 7 席池满（2 在场 + 5 离场）且无其他更新任务，严守真 +0 Token 绝不单独为了清理冷却唤醒
  const fullPoolExpired = withClock(noOtherCandidate, '复兴纪元488年-4月-26日');
  fullPoolExpired.关系列表.替补1 = { 在场: true, 好感度: 20 };
  fullPoolExpired.关系列表.替补2 = { 在场: true, 好感度: 20 };
  fullPoolExpired.关系列表.离场C = { 在场: false, 好感度: 25 };
  fullPoolExpired.关系列表.离场D = { 在场: false, 好感度: 25 };
  fullPoolExpired.关系列表.离场E = { 在场: false, 好感度: 25 };
  fullPoolExpired.事件.群像助手.活跃.替补1 = { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'A', 现状: 'a', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
  fullPoolExpired.事件.群像助手.活跃.替补2 = { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'B', 现状: 'b', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
  fullPoolExpired.事件.群像助手.活跃.离场C = { 类型: '定居', 地点: '港城', 阶段: 1, 目标: 'C', 现状: 'c', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
  fullPoolExpired.事件.群像助手.活跃.离场D = { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'D', 现状: 'd', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
  fullPoolExpired.事件.群像助手.活跃.离场E = { 类型: '定居', 地点: '边城', 阶段: 1, 目标: 'E', 现状: 'e', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
  const idleExpired = renderBoth({ statData: fullPoolExpired, nonSysCount: 90 }); // _turnIndex = 45 (非节拍轮)
  assert.equal(idleExpired.plot, '');
  assert.equal(idleExpired.update, '');

  // 4) 在场 7天 && 20轮 双达标解冻，以及 14天 安全阀（模拟硬删楼层 _turnIndex 停滞使 turnsElapsed=0 也不死锁）
  const presentBothMet = withClock(noOtherCandidate, '复兴纪元488年-4月-19日'); // 7天 >= 7 且 turnsElapsed = 20 >= 20
  const unlockPresentBoth = renderBoth({ statData: presentBothMet, nonSysCount: 80 });
  assert.match(unlockPresentBoth.update, /\* 女主契约（/);
  assert.ok(extractJsonPatches(unlockPresentBoth.update).some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/女主契约'));

  const presentHardDays = withClock(noOtherCandidate, '复兴纪元488年-4月-26日'); // 14天 >= 14，即使 turnsElapsed = 0（硬删楼层卡死计数）也强制解冻
  const unlockHardDays = renderBoth({ statData: presentHardDays, nonSysCount: 40 }); // _turnIndex = 20 === cTurn -> turnsElapsed = 0
  assert.match(unlockHardDays.update, /\* 女主契约（/);

  // 在场冷却期间若角色离开队伍切为 在场:false，切换按离场口径（5天||12轮）自然解冻
  const switchedToAbsent = withClock(noOtherCandidate, '复兴纪元488年-4月-13日'); // 1天，但 turnsElapsed = 12 >= 12
  switchedToAbsent.关系列表.女主契约.在场 = false;
  assert.match(renderBoth({ statData: switchedToAbsent, nonSysCount: 64 }).update, /\* 女主契约（/);

  // 离场独立维持 5 天 || 12 轮双达标其一解冻（3天&&1轮仍拦，12轮或5天任一解冻）
  const absentCooldownStat = {
    世界: { 时间: '复兴纪元488年-4月-15日', 地点: '风车镇' },
    关系列表: { 远方熟人: { 在场: false, 好感度: 55 } },
    事件: {
      群像助手: {
        版本: 1,
        冷却: { 远方熟人: { 日: '复兴纪元488年-4月-12日', 轮: 20 } },
      },
    },
  };
  assert.equal(renderBoth({ statData: absentCooldownStat, nonSysCount: 42 }).update, ''); // 3天 < 5 && 1轮 < 12
  assert.match(renderBoth({ statData: absentCooldownStat, nonSysCount: 64 }).update, /\* 远方熟人（/); // 12轮 >= 12
  const absentFiveDays = structuredClone(absentCooldownStat);
  absentFiveDays.世界.时间 = '复兴纪元488年-4月-17日'; // 5天 >= 5
  assert.match(renderBoth({ statData: absentFiveDays, nonSysCount: 42 }).update, /\* 远方熟人（/);

  // 5) 边界兜底：新对话回合号重置（_turnIndex < 轮）时不崩溃也不误解冻同日冷却，满 7 天正常恢复；日期倒流或双失测坏账不死锁
  const newChatSameDay = withClock(noOtherCandidate, '复兴纪元488年-4月-12日');
  assert.equal(renderBoth({ statData: newChatSameDay, nonSysCount: 4 }).update, ''); // _turnIndex=2 < 20, daysElapsed=0

  const newChatAfter7Days = withClock(newChatSameDay, '复兴纪元488年-4月-19日');
  assert.match(renderBoth({ statData: newChatAfter7Days, nonSysCount: 4 }).update, /\* 女主契约/);

  const corruptedCdStat = structuredClone(noOtherCandidate);
  corruptedCdStat.事件.群像助手.冷却.女主契约 = { 日: '', 轮: 0 };
  const unblockedCorrupt = renderBoth({ statData: corruptedCdStat, nonSysCount: 54 });
  assert.match(unblockedCorrupt.update, /\* 女主契约/);
  assert.ok(extractJsonPatches(unblockedCorrupt.update).some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/女主契约'));

  // 6) 日期倒流立即解冻并清理；冷却容器为损坏非对象值时用 replace 重建且不误列禁止整块覆写
  const clockBackwardStat = structuredClone(noOtherCandidate);
  clockBackwardStat.世界.时间 = '复兴纪元488年-4月-10日';
  const unblockedClockBack = renderBoth({ statData: clockBackwardStat, nonSysCount: 42 });
  assert.match(unblockedClockBack.update, /\* 女主契约/);
  assert.ok(extractJsonPatches(unblockedClockBack.update).some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/女主契约'));

  const malformedCooldownPropStat = {
    世界: { 时间: '复兴纪元488年-4月-12日', 地点: '风车镇' },
    关系列表: { 女主契约: { 在场: true, 好感度: 90 } },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          女主契约: { 类型: '流动', 地点: '风车镇', 阶段: 4, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-12日', 已获知: true },
        },
        冷却: null,
      },
    },
  };
  const replaceBrokenCdRes = renderBoth({ statData: malformedCooldownPropStat, nonSysCount: 24 });
  assert.doesNotMatch(replaceBrokenCdRes.update, /`\/事件\/群像助手\/冷却` 执行整块/);
  const rebuildCdPatch = extractJsonPatches(replaceBrokenCdRes.update).find((p) => p.path === '/事件/群像助手/冷却');
  assert.deepEqual(rebuildCdPatch, {
    op: 'replace',
    path: '/事件/群像助手/冷却',
    value: { 女主契约: { 日: '复兴纪元488年-4月-12日', 轮: 12 } },
  });

  // 7) 特殊字符（" \ / ~）角色名写入/替换/清理冷却路径正确，Swipe 重 roll 与首 roll 一致，战斗态仍绝对 +0 Token
  const specialCdName = '莉娜"红狐"\\A/B~1';
  const specialCdStat = {
    世界: { 时间: '复兴纪元488年-4月-12日', 地点: '王都' },
    主角: { 状态效果: {} },
    关系列表: {
      [specialCdName]: { 在场: true, 好感度: 75, 状态效果: {} },
      过期特殊名: { 在场: false, 好感度: 20 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          [specialCdName]: { 类型: '流动', 地点: '王都', 阶段: 4, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-12日', 已获知: true },
        },
        冷却: {
          [specialCdName]: { 日: '复兴纪元488年-4月-01日', 轮: 1 },
          过期特殊名: { 日: '复兴纪元488年-4月-01日', 轮: 1 },
        },
      },
    },
  };
  const specialFirst = renderBoth({ statData: specialCdStat, nonSysCount: 24, lastUserMes: '今天休息。' });
  const specialSwipe = renderBoth({ statData: specialCdStat, nonSysCount: 25, lastUserMes: '今天休息。', lastAiMes: '旧AI回复' });
  assert.equal(specialSwipe.plot, specialFirst.plot);
  assert.equal(specialSwipe.update, specialFirst.update);
  const specialPatches = extractJsonPatches(specialFirst.update);
  assert.deepEqual(
    specialPatches.find((p) => p.path === '/事件/群像助手/冷却/莉娜"红狐"\\A~1B~01'),
    { op: 'replace', path: '/事件/群像助手/冷却/莉娜"红狐"\\A~1B~01', value: { 日: '复兴纪元488年-4月-12日', 轮: 12 } },
  );
  assert.ok(specialPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/过期特殊名'));

  const combatDuringRetire = structuredClone(specialCdStat);
  combatDuringRetire.主角.状态效果 = { 战时效果: { 剩余时间: '直至战斗结束' } };
  const combatMutedRetire = renderBoth({ statData: combatDuringRetire, nonSysCount: 24 });
  assert.equal(combatMutedRetire.plot, '');
  assert.equal(combatMutedRetire.update, '');
});

test('21. 选人防垄断（非头部保留位 <50、防 1 轮过客、标签剥离与开场白 Swipe 守卫）及确定性平手滚动', () => {
  // 1) 离场第 4 席触发非头部保留位（!contracted && affection < 50），跳过 1 轮无背景低好感过客，选中合格非头部熟人（好感 35）；若无合格非头部则回落头部
  const reserveStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
    关系列表: {
      头部1: { 在场: false, 好感度: 80 },
      头部2: { 在场: false, 好感度: 75 },
      头部3: { 在场: false, 好感度: 70 },
      头部候补: { 在场: false, 命定契约: true, 好感度: 95 },
      一轮过客: { 在场: false, 好感度: 2 },
      普通熟人: { 在场: false, 好感度: 35, 身份: '铁匠学徒' },
      普通熟人2: { 在场: false, 好感度: 30, 身份: '采药人' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          头部1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          头部2: { 类型: '定居', 地点: '港城', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          头部3: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
        },
      },
    },
  };
  const chatWithPasserbyOnce = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '路过集市碰到一轮过客问了声路。' },
    { is_system: false, is_user: false, mes: '对方摇摇头转身走远了。' },
    { is_system: false, is_user: true, mes: '继续逛街。' },
  ];
  const reserveRes = renderBoth({ statData: reserveStat, chat: chatWithPasserbyOnce });
  assert.match(reserveRes.update, /\* 普通熟人（/);
  assert.doesNotMatch(reserveRes.update, /\* 一轮过客/);
  assert.doesNotMatch(reserveRes.update, /\* 头部候补/);

  // 已有 3 头部 + 1 非头部（普通熟人）在池时，第 5 席仍保底选中第 2 个非头部熟人（普通熟人2），绝不反选头部候补
  const fifthSlotReserveStat = structuredClone(reserveStat);
  fifthSlotReserveStat.事件.群像助手.活跃.普通熟人 = { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'G4', 现状: 'S4', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true };
  const fifthSlotRes = renderBoth({ statData: fifthSlotReserveStat, chat: chatWithPasserbyOnce });
  assert.match(fifthSlotRes.update, /\* 普通熟人2（/);
  assert.doesNotMatch(fifthSlotRes.update, /\* 头部候补/);

  // 若一轮过客仅出现 1 次且无合格非头部，则回落头部候补
  const noFreshFallbackStat = structuredClone(reserveStat);
  delete noFreshFallbackStat.关系列表.普通熟人;
  delete noFreshFallbackStat.关系列表.普通熟人2;
  const fallbackHeadRes = renderBoth({ statData: noFreshFallbackStat, chat: chatWithPasserbyOnce });
  assert.match(fallbackHeadRes.update, /\* 头部候补（/);

  // 2) _recentVisibleTexts 剥离 <UpdateVariable>/<think>/<thinking>/<details> 标签且免疫 Swipe，无玩家消息多 AI Continue 不误吞末尾
  const mentionStripStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
    关系列表: {
      高好感远客: { 在场: false, 好感度: 85 },
      擦肩熟人: { 在场: false, 好感度: 25, 背景故事: '镇西面包房学徒' },
    },
    事件: {},
  };
  const hiddenTagsChat = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '去面包房转转。' },
    {
      is_system: false,
      is_user: false,
      mes: '<think>高好感远客还在北境</think><thinking>不要选高好感远客</thinking><details><summary>变量</summary>高好感远客</details><UpdateVariable>高好感远客</UpdateVariable>柜台前只有擦肩熟人在烤面包。',
    },
    { is_system: false, is_user: true, mes: '买两块面包就走。' },
  ];
  const firstMentionRes = renderBoth({ statData: mentionStripStat, chat: hiddenTagsChat });
  const swipeMentionRes = renderBoth({
    statData: mentionStripStat,
    chat: [...hiddenTagsChat, { is_system: false, is_user: false, mes: '旧AI回复突然提到高好感远客' }],
  });
  assert.match(firstMentionRes.update, /\* 擦肩熟人（/);
  assert.doesNotMatch(firstMentionRes.update, /\* 高好感远客/);
  assert.equal(swipeMentionRes.update, firstMentionRes.update);

  // 无玩家消息多 AI Continue：单条开场白纳入，2 条以上 AI 忽略防止 Swipe 漂移
  const singleAiIntroChat = [{ is_system: false, is_user: false, mes: '门外站着擦肩熟人。' }];
  const multiAiContinueChat = [
    { is_system: false, is_user: false, mes: '开场白只是一段风景描写。' },
    { is_system: false, is_user: false, mes: 'Continue 出来的 AI 里突然出现了擦肩熟人。' },
  ];
  assert.match(renderBoth({ statData: mentionStripStat, chat: singleAiIntroChat }).update, /\* 擦肩熟人（/);
  assert.match(renderBoth({ statData: mentionStripStat, chat: multiAiContinueChat }).update, /\* 高好感远客（/);

  // 3) 同分平手使用 Math.floor(_turnIndex / 6) 确定性滚动偏移：前 5 轮稳选首位，第 6 轮起轮转且免疫 Swipe
  const tieStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
    关系列表: {
      平手甲: { 在场: false, 好感度: 20 },
      平手乙: { 在场: false, 好感度: 20 },
      平手丙: { 在场: false, 好感度: 20 },
    },
    事件: {},
  };
  const turn2Tie = renderBoth({ statData: tieStat, nonSysCount: 4 }); // _turnIndex = 2 -> rot = 0
  const turn6TieFirst = renderBoth({ statData: tieStat, nonSysCount: 12 }); // _turnIndex = 6 -> rot = 1
  const turn6TieSwipe = renderBoth({ statData: tieStat, nonSysCount: 13, lastAiMes: '旧AI' });
  assert.match(turn2Tie.update, /\* 平手甲（/);
  assert.match(turn6TieFirst.update, /\* 平手乙（/);
  assert.equal(turn6TieSwipe.update, turn6TieFirst.update);
});

test('22. 同地活跃防时空穿帮（排除在场、主地名归一化、限 2 人附目标）与重逢展露单轮限流至多 2 人', () => {
  const { plot, update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇-广场' },
      关系列表: {
        在场契约甲: { 在场: true, 命定契约: true, 好感度: 90 },
        在场熟人乙: { 在场: true, 好感度: 60 },
        在场普通丙: { 在场: true, 好感度: 30 },
        在场同城队友: { 在场: true, 好感度: 50 },
        离场主推者: { 在场: false, 好感度: 40 },
        离场同行A: { 在场: false, 好感度: 35 },
        离场同行B: { 在场: false, 好感度: 30 },
        离场同行C: { 在场: false, 好感度: 25 },
        离场异城: { 在场: false, 好感度: 25 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场契约甲: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G甲', 现状: 'S甲', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
            在场熟人乙: { 类型: '流动', 地点: '风车镇', 阶段: 3, 目标: 'G乙', 现状: 'S乙', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
            在场普通丙: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'G丙', 现状: 'S丙', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
            在场同城队友: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '陪逛', 现状: '站在身边', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
            离场主推者: { 类型: '流动', 地点: '风车镇-东门', 阶段: 1, 目标: '打听车队', 现状: '询价中', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
            离场同行A: { 类型: '定居', 地点: '风车镇·铁匠铺', 阶段: 2, 目标: '修补炉具', 现状: '备炭', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
            离场同行B: { 类型: '定居', 地点: '风车镇（南街）', 阶段: 1, 目标: '进货香料', 现状: '比价', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
            离场同行C: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '晒麦子', 现状: '铺谷', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
            离场异城: { 类型: '定居', 地点: '未知地点', 阶段: 1, 目标: '闲逛', 现状: '无', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4, // 非节拍轮
  });

  // 1) 重逢展露单轮至多 2 人：按 契约 > 高好感 选出 甲、乙；丙 留待下轮，且无论非节拍轮、节拍轮或点名丙时，均绝不泄露进 99998 在场同步清单
  assert.match(plot, /在场契约甲（目标：G甲）：S甲/);
  assert.match(plot, /在场熟人乙（目标：G乙）：S乙/);
  assert.doesNotMatch(plot, /在场普通丙/);
  assert.doesNotMatch(update, /\* 在场普通丙（/);
  const revealPatches = extractJsonPatches(update).filter((p) => p.path.endsWith('/已获知'));
  assert.equal(revealPatches.length, 2);
  assert.ok(revealPatches.some((p) => p.path === '/事件/群像助手/活跃/在场契约甲/已获知'));
  assert.ok(revealPatches.some((p) => p.path === '/事件/群像助手/活跃/在场熟人乙/已获知'));

  // 回归（#004 中危 1）：节拍轮（nonSysCount=2）且玩家直接点名第 3 名未获知角色 在场普通丙 时，丙仍只留待下轮、绝不提前泄露进 99998 在场目标按需同步
  const beatMentionCappedRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇-广场' },
      关系列表: {
        在场契约甲: { 在场: true, 命定契约: true, 好感度: 90 },
        在场熟人乙: { 在场: true, 好感度: 60 },
        在场普通丙: { 在场: true, 好感度: 30 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场契约甲: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G甲', 现状: 'S甲', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
            在场熟人乙: { 类型: '流动', 地点: '风车镇', 阶段: 3, 目标: 'G乙', 现状: 'S乙', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
            在场普通丙: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'G丙', 现状: 'S丙', 上次推进日: '复兴纪元488年-4月-19日', 已获知: false },
          },
        },
      },
    },
    nonSysCount: 2, // _turnIndex = 1 -> _beatHit = true
    lastUserMes: '在场普通丙，你也一起过来吗？',
  });
  assert.doesNotMatch(beatMentionCappedRes.plot, /在场普通丙/);
  assert.doesNotMatch(beatMentionCappedRes.update, /\* 在场普通丙（/);
  assert.match(beatMentionCappedRes.update, /\* 在场契约甲（/);
  assert.match(beatMentionCappedRes.update, /\* 在场熟人乙（/);

  // 2) 同地活跃严格排除在场同城队友，经主地名归一化匹配同行 A、B（带简短目标且至多 2 人），排除第 3 人 C 与 未知地点
  assert.match(update, /\* 离场主推者（[^）]*｜同地活跃：离场同行A（修补炉具）、离场同行B（进货香料））/);
  assert.doesNotMatch(update, /同地活跃：[^）]*在场同城队友/);
  assert.doesNotMatch(update, /同地活跃：[^）]*离场同行C/);
  assert.doesNotMatch(update, /同地活跃：[^）]*离场异城/);
});

test('23. 重载更新轮（推进>=2 且 退池>=1）顺延新入池压平 Patch 峰值', () => {
  const baseStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      推进1: { 在场: false, 好感度: 50 },
      推进2: { 在场: false, 好感度: 45 },
      退池者: { 在场: true, 好感度: 40 },
      候补新人: { 在场: false, 好感度: 70, 身份: '学者' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          推进1: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          推进2: { 类型: '流动', 地点: '王都', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          退池者: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  // 2 推进 + 1 退池 -> 重载轮暂缓新入池
  const heavyRes = renderBoth({ statData: baseStat, nonSysCount: 4 });
  assert.match(heavyRes.update, /本轮离场到期推进/);
  assert.match(heavyRes.update, /弧光结案退池/);
  assert.doesNotMatch(heavyRes.update, /本轮新入池起念/);
  assert.doesNotMatch(heavyRes.update, /\* 候补新人/);

  // 若仅有 1 推进 + 1 退池 -> 正常允许新入池
  const lightStat = structuredClone(baseStat);
  lightStat.事件.群像助手.活跃.推进2.上次推进日 = '复兴纪元488年-4月-19日';
  const lightRes = renderBoth({ statData: lightStat, nonSysCount: 4 });
  assert.match(lightRes.update, /本轮新入池起念/);
  assert.match(lightRes.update, /\* 候补新人/);
});

test('24. 需求 B 温和日程协商闭环（6 轮挂念降频 + 硬冲突窄口 + 条件久滞出口 + 不污染离场）', () => {
  const statData = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      队友甲: { 在场: true, 命定契约: true, 好感度: 85 },
      队友乙: { 在场: true, 好感度: 35 },
      离场丙: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          队友甲: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '找地方小吃', 现状: '正惦记街尾点心铺', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          队友乙: { 类型: '流动', 地点: '风车镇', 阶段: 3, 目标: '赴旧友密约', 现状: '已到约定日正整理行囊', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          离场丙: { 类型: '流动', 地点: '王都', 阶段: 2, 目标: '递送家书', 现状: '刚到城门口', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
        },
      },
    },
  };

  // 1) 第 1 轮（turnIndex=1，奇节拍轮）：plot 亮出群像基调与在场单人轮换挂念（仅亮队友甲防双人抢戏）；未满 7 天搁置时不渲染“搁置多日”出口句
  const beat1Res = renderBoth({ statData, nonSysCount: 2, lastUserMes: '走，我们出发去做农会委托。' });
  assert.match(beat1Res.plot, /在场角色手头挂念（[^）]*无硬性时效或可顺路兼顾的只顺带提及或顺路推进[^）]*仅当路线或时效确实与 <user> 动向硬冲突时，同轮至多 1 人[^）]*已约定暂缓的在当前同行事务结束前不重复催促[^）]*仅非深绑定且独立度高、或到关键节点确实紧急且非危急时[^）]*实际离开当前场景的去向/);
  assert.doesNotMatch(beat1Res.plot, /搁置多日|已搁置/);
  assert.match(beat1Res.plot, /- 队友甲（起念筹备｜目标：找地方小吃）：正惦记街尾点心铺/);
  assert.doesNotMatch(beat1Res.plot, /- 队友乙（/);
  assert.match(beat1Res.update, /如果角色与 `<user>` 明确约定先配合当前事务、事后继续办理原本的独立个人 `目标`，则保持原 `阶段` 不置 `4`/);
  assert.match(beat1Res.update, /仅在目标出现实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时同步刷新 `上次推进日/);

  // 2) 第 4 轮（turnIndex=4，偶节拍轮）：仅出群像基调，不贴在场挂念；第 7 轮（turnIndex=7）自动无状态轮换至队友乙
  const beat4Res = renderBoth({ statData, nonSysCount: 8, lastUserMes: '继续赶路。' });
  assert.match(beat4Res.plot, /群像基调:/);
  assert.doesNotMatch(beat4Res.plot, /在场角色手头挂念/);
  const beat7Res = renderBoth({ statData, nonSysCount: 14, lastUserMes: '进镇休息。' });
  assert.match(beat7Res.plot, /在场角色手头挂念/);
  assert.match(beat7Res.plot, /- 队友乙（关键节点｜目标：赴旧友密约）：已到约定日正整理行囊/);
  assert.doesNotMatch(beat7Res.plot, /- 队友甲（/);

  // 3) 约定暂缓满 7 天搁置（stalePresent）：条件亮出“已搁置X天”与双端收口台阶
  const staleStat = structuredClone(statData);
  staleStat.事件.群像助手.活跃.队友甲.上次推进日 = '复兴纪元488年-4月-12日';
  const staleRes = renderBoth({ statData: staleStat, nonSysCount: 2, lastUserMes: '今天接着去委托。' });
  assert.match(staleRes.plot, /搁置多日且当下无紧要事务时，可温和重提或改期放下，不无限挂起/);
  assert.match(staleRes.plot, /- 队友甲（起念筹备｜已搁置8天｜目标：找地方小吃）：正惦记街尾点心铺/);
  assert.match(staleRes.update, /\* 队友甲（流动｜阶段 1\/4｜已获知：true｜目标：找地方小吃｜现状：正惦记街尾点心铺｜地点：风车镇｜已搁置8天）/);
  assert.match(staleRes.update, /如果正文明确表态该暂缓目标因搁置多日、跨城远行或时机已过而先放下或改期另办，则视为作罢直接置 `阶段: 4` 结案释槽/);

  // 4) 非节拍轮（turn=2）且无重逢展露时：plot 仍严格 +0 Token；纯离场推进轮绝不出现“暂缓”
  const offBeatOnlyAbsent = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        队友甲: { 在场: true, 好感度: 85 },
        离场丙: { 在场: false, 好感度: 40 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            队友甲: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
            离场丙: { 类型: '流动', 地点: '王都', 阶段: 2, 目标: '递送家书', 现状: '刚到城门口', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
    lastUserMes: '今天休息。',
  });
  assert.equal(offBeatOnlyAbsent.plot, '');
  assert.match(offBeatOnlyAbsent.update, /本轮离场到期推进/);
  assert.doesNotMatch(offBeatOnlyAbsent.update, /暂缓|观望/);
});

test('25. 长冷却下防 1 轮酒馆路人抢占在场空槽 & 离场后半程过客门槛留白', () => {
  // 1) 非冷启动（已有冷却记录且已跨过 5 天全队喘息期、仍在 14 天/20 轮个人冷却内）：
  // 仅出现 1 次的 0 好感无背景在场路人被 _requirePresentPasserbyGate 拦死留白 +0 Token；正对照换好感 20 在场熟人则正常入池（证明未被全队喘息拦死）
  const cooledBarStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇酒馆' },
    关系列表: {
      固定队友: { 在场: true, 命定契约: true, 好感度: 80 },
      酒馆路人: { 在场: true, 好感度: 0 },
    },
    事件: {
      群像助手: {
        版本: 1,
        冷却: { 固定队友: { 日: '复兴纪元488年-4月-15日', 轮: 1 } }, // 5天 >= 5 越过全队喘息安全阀；未满 7天&&20轮 及 14天 仍在个人冷却中
      },
    },
  };
  const barChatOnce = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '推门进酒馆向酒馆路人要了杯麦酒。' }, // strictCount = 1 (< 2)
    { is_system: false, is_user: false, mes: '柜台后的身影沉默擦拭杯盏。' },
    { is_system: false, is_user: true, mes: '靠墙坐下歇脚。' },
  ];
  assert.equal(renderBoth({ statData: cooledBarStat, chat: barChatOnce }).update, '');

  const barAcquaintanceControl = structuredClone(cooledBarStat);
  barAcquaintanceControl.关系列表.酒馆熟人 = { 在场: true, 好感度: 20 };
  assert.match(renderBoth({ statData: barAcquaintanceControl, chat: barChatOnce }).update, /\* 酒馆熟人（/);

  // 冷启动全空极简档（无活跃、无冷却）仅有 1 名 0 好感在场角色时，仍保留开局破冰兼容
  const coldStartMinimal = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: { 初见角色: { 在场: true, 好感度: 0 } },
    事件: {},
  };
  assert.match(renderBoth({ statData: coldStartMinimal, nonSysCount: 4 }).update, /\* 初见角色（/);

  // 2) 离场已有 2 名活跃角色时（curAbsentInPool >= 2）：先有合格在场熟人按平衡优先补在场；若无在场熟人而离场仅余 1 轮过客，同样严格留白 +0 Token
  const absentPasserbyStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      在场熟人: { 在场: true, 好感度: 30 },
      离场甲: { 在场: false, 好感度: 40 },
      离场乙: { 在场: false, 好感度: 40 },
      离场过客: { 在场: false, 好感度: 1 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          离场甲: { 类型: '定居', 地点: '港城', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          离场乙: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  assert.match(renderBoth({ statData: absentPasserbyStat, nonSysCount: 4 }).update, /\* 在场熟人（/);
  const noPresentEither = structuredClone(absentPasserbyStat);
  delete noPresentEither.关系列表.在场熟人;
  assert.equal(renderBoth({ statData: noPresentEither, nonSysCount: 4 }).update, '');
});

test('26. 双轨简称与纯拉丁短全名词边界、护 2 字西幻熟人及 <thought>/HTML 注释剥离', () => {
  // 1) stripped 长度守卫 + 纯拉丁短全名区分大小写词边界（'Al' 不命中 'All' 与 'al'，精准单词 'Al' 正常唤醒）
  const strippedBypassStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      '李（杂役）': { 在场: true, 好感度: 30 },
      'Al（随行）': { 在场: true, 好感度: 30 },
      Al: { 在场: true, 好感度: 30 },
      '诺拉（随行）': { 在场: true, 好感度: 30 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '李（杂役）': { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          'Al（随行）': { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          Al: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G4', 现状: 'S4', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          '诺拉（随行）': { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  const strippedRes = renderBoth({
    statData: strippedBypassStat,
    nonSysCount: 4,
    lastUserMes: 'All ready! ask al to check, 去李家药铺买药顺便叫诺拉一起。',
  });
  assert.match(strippedRes.update, /\* 诺拉（随行）（/);
  assert.doesNotMatch(strippedRes.update, /\* 李（杂役）（/);
  assert.doesNotMatch(strippedRes.update, /\* Al（随行）（/);
  assert.doesNotMatch(strippedRes.update, /\* Al（/);

  const exactShortLatinRes = renderBoth({
    statData: strippedBypassStat,
    nonSysCount: 4,
    lastUserMes: 'Ask Al to wait here.',
  });
  assert.match(exactShortLatinRes.update, /\* Al（/);

  // 2) AI 正文 2 字环境泛词“白月”连现 2 条也不帮无背景 0 好感路人过门控，但 2 字西幻熟人艾琳·温德姆被 AI 连叫 2 次可保住近期加权；<thought>/注释照常剥离
  const dualTrackStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      高好感远客: { 在场: false, 好感度: 85 },
      '艾琳·温德姆': { 在场: false, 好感度: 30 },
      '白月·路人': { 在场: false, 好感度: 0 },
    },
    事件: {},
  };
  const aiChats = [
    { is_system: false, is_user: false, mes: '<thought>高好感远客</thought><!-- 高好感远客 -->窗外挂着一轮白月。' },
    { is_system: false, is_user: true, mes: '继续前进。' },
    { is_system: false, is_user: false, mes: '路边遇到艾琳，头顶仍是皎洁白月。' },
    { is_system: false, is_user: true, mes: '记下消息。' },
    { is_system: false, is_user: false, mes: '艾琳挥手道别。' },
    { is_system: false, is_user: true, mes: '回旅店休息。' },
  ];
  assert.match(renderBoth({ statData: dualTrackStat, chat: aiChats }).update, /\* 艾琳·温德姆（/);

  const passerbyAiOnlyStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      高好感远客: { 在场: false, 好感度: 85 },
      '白月·路人': { 在场: false, 好感度: 0 },
    },
    事件: {},
  };
  assert.match(renderBoth({ statData: passerbyAiOnlyStat, chat: aiChats }).update, /\* 高好感远客（/);

  // 3) 回归（#004 中危 3）：AI 前文首提全名 艾琳·温德姆，后文最近 1 条改叫 2 字简称 艾琳，仍采信最新距离击败中间轮次提及的 远客·安东
  const firstFullThenShortStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      '远客·安东': { 在场: false, 好感度: 80 },
      '艾琳·温德姆': { 在场: false, 好感度: 30 },
    },
    事件: {},
  };
  const fullThenShortChat = [
    { is_system: false, is_user: false, mes: '清晨集市遇见艾琳·温德姆。' },
    { is_system: false, is_user: true, mes: '打了个招呼。' },
    { is_system: false, is_user: false, mes: '午后偶遇远客·安东。' },
    { is_system: false, is_user: false, mes: '傍晚艾琳又送来草药包。' },
    { is_system: false, is_user: true, mes: '道谢收下。' },
  ];
  assert.match(renderBoth({ statData: firstFullThenShortStat, chat: fullThenShortChat }).update, /\* 艾琳·温德姆（/);

  // 4) _lastMsgRaw 同套 _stripHiddenBlocks 且零玩家消息多 AI Continue 时不取末尾 AI 文本误唤醒在场同步
  assert.equal(renderBoth({
    statData: strippedBypassStat,
    nonSysCount: 4,
    lastUserMes: '今天休息。<!-- 诺拉 别唤醒 -->',
  }).update, '');
  assert.equal(renderBoth({
    statData: strippedBypassStat,
    chat: [
      { is_system: false, is_user: false, mes: '开场白。' },
      { is_system: false, is_user: false, mes: 'Continue-1 风景描写。' },
      { is_system: false, is_user: false, mes: 'Continue-2 风景描写。' },
      { is_system: false, is_user: false, mes: 'Continue-3 里提到诺拉。' }, // _nonSysMsgCount=4 -> _turnIndex=2 非节拍轮
    ],
  }).update, '');
});

test('27. 多层大区地名归一化（含 州/领/郡 与 3 级前缀）、在场起念同行引导与退池留白校验', () => {
  // 1) 北境·雪原 vs 北境·港城 互不误判同地；北境·港城·码头精准命中北境·港城
  const regionStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      雪原行者: { 在场: false, 好感度: 40 },
      港城商贩: { 在场: false, 好感度: 40 },
      码头水手: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          雪原行者: { 类型: '流动', 地点: '北境·雪原', 阶段: 1, 目标: '采雪莲', 现状: '搜寻中', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          港城商贩: { 类型: '定居', 地点: '北境·港城', 阶段: 1, 目标: '收海货', 现状: '议价中', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          码头水手: { 类型: '流动', 地点: '北境·港城·码头', 阶段: 1, 目标: '修船帆', 现状: '拉缆绳', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
        },
      },
    },
  };
  const regionRes = renderBoth({ statData: regionStat, nonSysCount: 4 });
  assert.match(regionRes.update, /\* 码头水手（[^）]*｜同地活跃：港城商贩（收海货））/);
  assert.doesNotMatch(regionRes.update, /雪原行者（[^）]*同地活跃/);
  assert.doesNotMatch(regionRes.update, /同地活跃：[^）]*雪原行者/);

  // 独立验证 州/领/郡 与连续 2 层大区前缀（王国·北境·雪原 vs 王国·北境·港城 分离，王国·北境·港城·码头 精准命中 王国·北境·港城）
  const multiTierRegionStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      红枫猎人: { 在场: false, 好感度: 40 },
      青石学者: { 在场: false, 好感度: 40 },
      霜谷守卫: { 在场: false, 好感度: 40 },
      铁郡匠人: { 在场: false, 好感度: 40 },
      雪原探子: { 在场: false, 好感度: 40 },
      三段港商: { 在场: false, 好感度: 40 },
      三段码头: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          红枫猎人: { 类型: '流动', 地点: '银月州·红枫村', 阶段: 1, 目标: '寻兽迹', 现状: '布设陷阱', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          青石学者: { 类型: '定居', 地点: '银月州·青石镇', 阶段: 1, 目标: '译古碑', 现状: '拓印中', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          霜谷守卫: { 类型: '流动', 地点: '北风领·霜谷', 阶段: 1, 目标: '巡哨塔', 现状: '换防中', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          铁郡匠人: { 类型: '定居', 地点: '北风领·铁郡', 阶段: 1, 目标: '修冶炉', 现状: '购焦炭', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          雪原探子: { 类型: '定居', 地点: '王国·北境·雪原', 阶段: 1, 目标: '绘地图', 现状: '勘测中', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          三段港商: { 类型: '定居', 地点: '王国·北境·港城', 阶段: 1, 目标: '盘货栈', 现状: '点账本', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          三段码头: { 类型: '流动', 地点: '王国·北境·港城·码头', 阶段: 1, 目标: '修渔网', 现状: '补破洞', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
        },
      },
    },
  };
  const multiTierRes = renderBoth({ statData: multiTierRegionStat, nonSysCount: 4 });
  assert.match(multiTierRes.update, /\* 红枫猎人（/);
  assert.doesNotMatch(multiTierRes.update, /红枫猎人（[^）]*同地活跃/);
  assert.match(multiTierRes.update, /\* 三段码头（[^）]*｜同地活跃：三段港商（盘货栈））/);
  assert.doesNotMatch(multiTierRes.update, /同地活跃：[^）]*雪原探子/);

  // 独立验证 领/郡 后缀与短横线分隔符 –/－ 真实触发推进时互不误合同地
  const lingJunStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      霜谷守卫: { 在场: false, 好感度: 40 },
      铁郡匠人: { 在场: false, 好感度: 40 },
      北镇车夫: { 在场: false, 好感度: 40 },
      南港船工: { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          霜谷守卫: { 类型: '流动', 地点: '北风领·霜谷', 阶段: 1, 目标: '巡哨塔', 现状: '换防中', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          铁郡匠人: { 类型: '定居', 地点: '北风领·铁郡', 阶段: 1, 目标: '修冶炉', 现状: '购焦炭', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          北镇车夫: { 类型: '流动', 地点: '白崖郡–北镇', 阶段: 1, 目标: '修车轮', 现状: '换木轴', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          南港船工: { 类型: '定居', 地点: '白崖郡－南港', 阶段: 1, 目标: '补船底', 现状: '涂桐油', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
        },
      },
    },
  };
  const lingJunRes = renderBoth({ statData: lingJunStat, nonSysCount: 4 });
  assert.match(lingJunRes.update, /\* 霜谷守卫（/);
  assert.doesNotMatch(lingJunRes.update, /霜谷守卫（[^）]*同地活跃/);
  assert.match(lingJunRes.update, /\* 北镇车夫（/);
  assert.doesNotMatch(lingJunRes.update, /北镇车夫（[^）]*同地活跃/);

  // 2) 在场新入池包含“在场同行者宜取可穿插于同行途中或停驻间隙推进的挂念”，纯离场新入池不输出该句
  const presentEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: { 同行伙伴: { 在场: true, 好感度: 50 } },
      事件: {},
    },
    nonSysCount: 4,
  });
  assert.match(presentEnroll.update, /在场同行角色应选可穿插在同行途中或停驻间隙推进的事务，不必刻意制造离队冲突/);

  const absentEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: { 远方旧友: { 在场: false, 好感度: 50 } },
      事件: {},
    },
    nonSysCount: 4,
  });
  assert.doesNotMatch(absentEnroll.update, /在场同行角色应选/);

  // 3) 在场队友本轮到达阶段 4 结案退池并初始化冷却时，当轮全队即时留白，不额外为候补在场角色开新目标（在 1 席制下由配额与同轮退池双层保底）
  const retireGapRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: {
        结案队友: { 在场: true, 好感度: 80 },
        候补队友: { 在场: true, 好感度: 75 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            结案队友: { 类型: '流动', 地点: '王都', 阶段: 4, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.match(retireGapRes.update, /弧光结案退池/);
  assert.doesNotMatch(retireGapRes.update, /本轮新入池起念/);
  assert.doesNotMatch(retireGapRes.update, /\* 候补队友（/);
});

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
      mes: '预填思考提到高好感干扰</think><cot>高好感干扰</cot><思考>高好感干扰</思考><details>外层<details>高好感干扰</details>残余高好感干扰</details><status>高好感干扰</status><状态栏>高好感干扰</状态栏>```\n高好感干扰\n```<div>清晨广场上只有正文熟人在摆摊卖热乎乎的面包，香气飘满整条街道。</div>',
    },
    { is_system: false, is_user: true, mes: '买两个面包。' },
  ];
  const a1Res = renderBoth({ statData: a1Stat, chat: a1Chat });
  assert.match(a1Res.update, /\* 正文熟人（/);
  assert.doesNotMatch(a1Res.update, /\* 高好感干扰（/);

  // Prime 1.18+ <recorder_thinking> 含离场高好感干扰人名时被剥离，不压过正文熟人
  const a1RecorderChat = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '去街上看看。' },
    {
      is_system: false,
      is_user: false,
      mes: '<recorder_thinking>认知边界总审：高好感干扰（不在场）与高好感干扰的近况。</recorder_thinking>清晨广场上只有正文熟人在摆摊卖热乎乎的面包，香气飘满整条街道。',
    },
    { is_system: false, is_user: true, mes: '买两个面包。' },
  ];
  const a1RecorderRes = renderBoth({ statData: a1Stat, chat: a1RecorderChat });
  assert.match(a1RecorderRes.update, /\* 正文熟人（/);
  assert.doesNotMatch(a1RecorderRes.update, /\* 高好感干扰（/);

  // 短文本(<20字)遇到孤立闭合 </think> 不误裁
  const a1ShortChat = [
    { is_system: false, is_user: false, mes: '开场白' },
    { is_system: false, is_user: true, mes: '去看看。' },
    { is_system: false, is_user: false, mes: '提到正文熟人</think>短句。' },
    { is_system: false, is_user: true, mes: '嗯。' },
  ];
  const a1ShortRes = renderBoth({ statData: a1Stat, chat: a1ShortChat });
  assert.match(a1ShortRes.update, /\* 正文熟人（/);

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

  // 前段 60+ 字中性铺垫 + 后段灵魂句：高分灵魂句稳居前段不被截断挤出
  const a2LongNeutralStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
    关系列表: {
      书店学徒: {
        在场: false,
        命定契约: false,
        好感度: 35,
        背景故事: '他住在王都西街转角的一间老旧木屋里，每天清晨都会推开百叶窗擦拭货架，午后整理来自四面八方的账册与羊皮卷，傍晚关店前再清点铜币。执念是找回失踪兄长留下的星象笔记。',
      },
    },
    事件: {},
  };
  const a2LongRes = renderBoth({ statData: a2LongNeutralStat, nonSysCount: 4 });
  assert.match(a2LongRes.update, /执念是找回失踪兄长留下的星象笔记/);

  // 3) A3：无主地名（房间/街道）与大区+无主词（北境·房间）均不误判同地；单/多重方位后缀（门口/大厅门口）正确归一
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
          房客甲: { 类型: '流动', 地点: '北境·房间', 阶段: 1, 目标: '写信', 现状: '研墨', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          房客乙: { 类型: '定居', 地点: '北境·路上', 阶段: 1, 目标: '缝衣', 现状: '穿针', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
          酒馆甲: { 类型: '流动', 地点: '北境·城主府大厅门口', 阶段: 1, 目标: '等人', 现状: '张望', 上次推进日: '复兴纪元488年-4月-17日', 已获知: true },
          酒馆乙: { 类型: '定居', 地点: '北境·城主府大厅', 阶段: 1, 目标: '盘账', 现状: '核对', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
        },
      },
    },
  };
  const a3Res = renderBoth({ statData: a3Stat, nonSysCount: 4 });
  assert.match(a3Res.update, /\* 房客甲（/);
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
  const a4Res = renderBoth({ statData: a4Stat, nonSysCount: 2 });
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
  assert.equal(renderBoth({ statData: a5Stat, nonSysCount: 4, lastUserMes: '我们去酒馆吧，老板，Sir 您先请。' }).update, '');
  assert.match(renderBoth({ statData: a5Stat, nonSysCount: 4, lastUserMes: 'Gawain 你来看看这份地图。' }).update, /\* Sir·Gawain（/);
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
  assert.equal(postCombatOnBeat.update, '');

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

  // Prime 1.18+ <recorder_thinking> 含战前/战中面板词与 {战斗结算}：既不误锁战斗静音，也不误触战后余波
  const recorderNoFalseLock = renderBoth({
    statData: i7Stat,
    chat: [
      { is_system: false, is_user: false, mes: '<recorder_thinking>Step 2 复盘{战前资源推演}与{行动顺序}</recorder_thinking>清晨营地安静如常。' },
      { is_system: false, is_user: true, mes: '准备出发。' },
    ],
  });
  assert.match(recorderNoFalseLock.plot, /群像基调:/);
  assert.doesNotMatch(recorderNoFalseLock.plot, /战后余波:/);

  const recorderNoFakeSettle = renderBoth({
    statData: i7Stat,
    chat: [
      { is_system: false, is_user: false, mes: '开场白' },
      { is_system: false, is_user: true, mes: '进镇逛街。' },
      { is_system: false, is_user: false, mes: '<recorder_thinking>回顾上章{战斗结算}与{行动顺序}</recorder_thinking>午后阳光很好，街上人来人往。' },
      { is_system: false, is_user: true, mes: '去买点水果。' },
    ],
  });
  assert.equal(recorderNoFakeSettle.plot, '');
});

test('29. I-2 三档归档宽限分化与 40 天驻留占槽压测（流动非契约 10 天 / 定居非契约 14 天 / 契约 21 天）', () => {
  const baseStat = (day) => ({
    世界: { 时间: day, 地点: '风车镇' },
    关系列表: {
      流动普通: { 在场: false, 命定契约: false, 好感度: 40 },
      流动契约: { 在场: false, 命定契约: true, 好感度: 85 },
      定居普通: { 在场: false, 命定契约: false, 好感度: 40 },
      定居契约: { 在场: false, 命定契约: true, 好感度: 88 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          流动普通: { 类型: '流动', 地点: '港城', 阶段: 4, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
          流动契约: { 类型: '流动', 地点: '王都', 阶段: 4, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
          定居普通: { 类型: '定居', 地点: '边城', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
          定居契约: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: 'G4', 现状: 'S4', 上次推进日: '复兴纪元488年-4月-1日', 已获知: false },
        },
      },
    },
  });
  const day10 = renderBoth({ statData: baseStat('复兴纪元488年-4月-11日'), nonSysCount: 4 });
  const p10 = extractJsonPatches(day10.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(p10.includes('/事件/群像助手/活跃/流动普通'));
  assert.ok(!p10.includes('/事件/群像助手/活跃/定居普通'));
  assert.ok(!p10.includes('/事件/群像助手/活跃/流动契约'));
  assert.ok(!p10.includes('/事件/群像助手/活跃/定居契约'));

  const day13 = renderBoth({ statData: baseStat('复兴纪元488年-4月-14日'), nonSysCount: 4 });
  const p13 = extractJsonPatches(day13.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(!p13.includes('/事件/群像助手/活跃/定居普通'));

  const day14 = renderBoth({ statData: baseStat('复兴纪元488年-4月-15日'), nonSysCount: 4 });
  const p14 = extractJsonPatches(day14.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(p14.includes('/事件/群像助手/活跃/流动普通'));
  assert.ok(p14.includes('/事件/群像助手/活跃/定居普通'));
  assert.ok(!p14.includes('/事件/群像助手/活跃/流动契约'));
  assert.ok(!p14.includes('/事件/群像助手/活跃/定居契约'));

  const day21 = renderBoth({ statData: baseStat('复兴纪元488年-4月-22日'), nonSysCount: 4 });
  const p21 = extractJsonPatches(day21.update).filter((p) => p.op === 'remove').map((p) => p.path);
  assert.ok(p21.includes('/事件/群像助手/活跃/流动契约'));
  assert.ok(p21.includes('/事件/群像助手/活跃/定居契约'));

  // 40 天连续驻留模拟：流动非契约（2 天周期 / 10 天归档）与定居非契约（4 天周期 / 14 天归档）4 阶未获知占槽率均 < 0.65
  const runStaySim = (prefix, type, identity, loc, goal, status) => {
    const active = {};
    const rels = {};
    for (let i = 1; i <= 8; i += 1) {
      rels[`${prefix}${i}`] = { 在场: false, 命定契约: false, 好感度: 30 + i, 身份: identity };
    }
    let stage4Slots = 0;
    let totalSlots = 0;
    let advanceCount = 0;
    let retireCount = 0;
    const cd = {};
    const advanceRe = new RegExp(`\\* (${prefix}\\d+)（${type}｜[^）]*｜阶段 (\\d) → (?:至少 )?(\\d)`, 'g');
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
          retireCount += 1;
        } else if (p.op === 'remove' && p.path.startsWith('/事件/群像助手/冷却/')) {
          delete cd[p.path.slice('/事件/群像助手/冷却/'.length)];
        } else if ((p.op === 'insert' || p.op === 'replace') && p.path === '/事件/群像助手/冷却') {
          Object.assign(cd, p.value);
        } else if ((p.op === 'insert' || p.op === 'replace') && p.path.startsWith('/事件/群像助手/冷却/')) {
          cd[p.path.slice('/事件/群像助手/冷却/'.length)] = p.value;
        } else if (p.op === 'insert' && p.path.startsWith('/事件/群像助手/活跃/')) {
          const k = p.path.slice('/事件/群像助手/活跃/'.length);
          active[k] = { ...p.value, 类型: type, 地点: loc, 目标: goal, 现状: status };
        }
      }
      for (const m of res.update.matchAll(advanceRe)) {
        const k = m[1];
        if (active[k]) {
          active[k].阶段 = Number(m[3]);
          active[k].上次推进日 = dayStr;
          active[k].已获知 = false;
          advanceCount += 1;
        }
      }
      const vals = Object.values(active);
      totalSlots += vals.length;
      stage4Slots += vals.filter((x) => x.阶段 >= 4 && !x.已获知).length;
    }
    return { totalSlots, stage4Slots, advanceCount, retireCount };
  };

  const mobileSim = runStaySim('旅人', '流动', '冒险者', '港城', '游历', '刚启程');
  assert.ok(mobileSim.totalSlots > 100);
  assert.ok(mobileSim.advanceCount > 0 && mobileSim.retireCount > 0 && mobileSim.stage4Slots > 0);
  assert.ok(mobileSim.stage4Slots / mobileSim.totalSlots < 0.65, `流动4阶占槽占比过高: ${(mobileSim.stage4Slots / mobileSim.totalSlots).toFixed(3)}`);

  const settledSim = runStaySim('匠人', '定居', '铁匠', '风车镇', '修缮工坊', '清点材料');
  assert.ok(settledSim.totalSlots > 100);
  assert.ok(settledSim.advanceCount > 0 && settledSim.retireCount > 0 && settledSim.stage4Slots > 0);
  assert.ok(settledSim.stage4Slots / settledSim.totalSlots < 0.65, `定居4阶占槽占比过高: ${(settledSim.stage4Slots / settledSim.totalSlots).toFixed(3)}`);
});

test('30. I-6 单日百轮压测：8 席软溢位防饿死 + 在场冷却 hardTurns 保底', () => {
  // 1) 0 在场 + 7 离场 + 1 远征（常规满 7 席且远征已占）：新离场候选被死锁，但合格在场队友可借第 8 席常规软溢位入池
  const sevenAbsentStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      新在场队友: { 在场: true, 好感度: 30 },
      新离场候选: { 在场: false, 好感度: 90, 命定契约: true },
      已占远征: { 在场: false, 好感度: 80, 命定契约: true },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          已占远征: { 类型: '远征', 地点: '远城', 阶段: 1, 目标: '远行', 现状: '已启程', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
        },
      },
    },
  };
  for (let i = 1; i <= 7; i += 1) {
    sevenAbsentStat.关系列表[`离场${i}`] = { 在场: false, 好感度: 50 };
    sevenAbsentStat.事件.群像助手.活跃[`离场${i}`] = {
      类型: '定居', 地点: `城${i}`, 阶段: 1, 目标: `G${i}`, 现状: `S${i}`, 上次推进日: '复兴纪元488年-4月-20日', 已获知: true,
    };
  }
  const softRes = renderBoth({ statData: sevenAbsentStat, nonSysCount: 4 });
  assert.match(softRes.update, /\* 新在场队友（/);
  assert.doesNotMatch(softRes.update, /\* 新离场候选（/);

  // 去掉在场候选后，7 离场且远征已占时离场侧死守 maxActive=7 不多招
  const noPresentSeven = structuredClone(sevenAbsentStat);
  delete noPresentSeven.关系列表.新在场队友;
  assert.equal(renderBoth({ statData: noPresentSeven, nonSysCount: 4 }).update, '');

  // 2) 单日百轮（daysElapsed=0）：全队喘息在 23 轮仍拦、满 24 轮解锁；个人冷却在 53 轮仍拦、满 54 轮解锁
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
  assert.equal(renderBoth({ statData: sameDayCdStat, nonSysCount: 66 }).update, '');
  const gapUnlocked = renderBoth({ statData: sameDayCdStat, nonSysCount: 68 });
  assert.match(gapUnlocked.update, /\* 替补队友（/);
  assert.doesNotMatch(gapUnlocked.update, /\* 刚退池队友（/);

  const soloCdStat = structuredClone(sameDayCdStat);
  delete soloCdStat.关系列表.替补队友;
  assert.equal(renderBoth({ statData: soloCdStat, nonSysCount: 126 }).update, '');
  const selfUnlocked = renderBoth({ statData: soloCdStat, nonSysCount: 128 });
  assert.match(selfUnlocked.update, /\* 刚退池队友（/);
  assert.ok(extractJsonPatches(selfUnlocked.update).some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/刚退池队友'));

  // 旧存档跨新对话导致 _turnIndex < cTurn（turnsElapsed=null）时，不触发 hardTurns 误解冻同日冷却，安全回落天数判定
  const resetTurnStat = structuredClone(sameDayCdStat);
  resetTurnStat.事件.群像助手.冷却.刚退池队友 = { 日: '复兴纪元488年-4月-20日', 轮: 999 };
  assert.equal(renderBoth({ statData: resetTurnStat, nonSysCount: 68 }).update, '');
});

test('31. I-6 高频换队两层闭环（4 桶西幻短名破门 + 满 7 席三级精准无痛腾挪）+ 负好感护栏与烈度保护', () => {
  // 1) 第一层源头减噪：非冷启动下，有背景但低好感(5)且仅聊 2 轮的面试过客被拦截；西幻 2 字简称低好感队友聊满 4 桶成功破门
  const interviewStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      已占离场: { 在场: false, 好感度: 40 },
      面试过客: { 在场: true, 好感度: 5, 背景故事: '外地佣兵' },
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
    { is_system: false, is_user: false, mes: '艾拉帮忙拿行李。' },
    { is_system: false, is_user: true, mes: '休息一下。' },
  ];
  assert.equal(renderBoth({ statData: interviewStat, chat: chat3Turns }).update, '');
  const chat4Turns = [
    ...chat3Turns,
    { is_system: false, is_user: false, mes: '艾拉泡了热茶。' },
    { is_system: false, is_user: true, mes: '嗯，谢了。' },
  ];
  assert.match(renderBoth({ statData: interviewStat, chat: chat4Turns }).update, /\* 艾拉·维斯特（/);

  // 2) 第二层满 8 席常规软上限三级腾挪（仅 remove、绝不写冷却）
  const makeFull8 = (activeOverride) => ({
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
      中段弧光4: { 在场: false, 好感度: 35 },
    },
    事件: { 群像助手: { 版本: 1, 活跃: activeOverride, 上次传闻: { 日: '复兴纪元488年-4月-20日', 轮: 1 } } },
  });
  const baseRec = (stage, known) => ({
    类型: '定居', 地点: '港城', 阶段: stage, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: known,
  });

  const t1Res = renderBoth({
    statData: makeFull8({
      一顺位甲: baseRec(1, true),
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光4: baseRec(2, true),
    }),
    nonSysCount: 4,
  });
  assert.match(t1Res.update, /满池腾位/);
  assert.doesNotMatch(t1Res.update, /写入退池冷却/);
  assert.deepEqual(extractJsonPatches(t1Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/一顺位甲' }]);

  const t2Res = renderBoth({
    statData: makeFull8({
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      中段弧光4: baseRec(2, true),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t2Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/二顺位乙' }]);

  const t3Res = renderBoth({
    statData: makeFull8({
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      中段弧光4: baseRec(2, true),
      一顺位甲: baseRec(2, true),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t3Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/三顺位丙' }]);

  const noKillRes = renderBoth({
    statData: makeFull8({
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      中段弧光4: baseRec(2, true),
      一顺位甲: baseRec(2, true),
      二顺位乙: baseRec(3, true),
    }),
    nonSysCount: 4,
  });
  assert.equal(noKillRes.update, '');

  // 3) 负好感护栏（-50 杂兵拦截，-10 冷淡熟人放行）+ 在池翻脸前队友(-50)重逢排位高于普通熟人(30)且不误占 absentFreshReserve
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

  const freshReserveAbsStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      池内普通熟人: { 在场: false, 好感度: 30 },
      池内翻脸前队友: { 在场: false, 好感度: -50 },
      池内高好感A: { 在场: false, 好感度: 80 },
      池内高好感B: { 在场: false, 好感度: 85 },
      候补高好感: { 在场: false, 好感度: 95, 命定契约: true },
      候补普通熟人: { 在场: false, 好感度: 25, 背景故事: '鞋匠' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          池内普通熟人: baseRec(1, true),
          池内翻脸前队友: baseRec(1, true),
          池内高好感A: baseRec(1, true),
          池内高好感B: baseRec(1, true),
        },
      },
    },
  };
  const freshAbsRes = renderBoth({ statData: freshReserveAbsStat, nonSysCount: 4 });
  assert.match(freshAbsRes.update, /\* 候补普通熟人（/);
  assert.doesNotMatch(freshAbsRes.update, /\* 候补高好感（/);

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
          停滞角色: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '找回怀表', 现状: '仍在街头按兵不动犹豫不决', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          实干角色: { 类型: '流动', 地点: '边城', 阶段: 1, 目标: '修马车', 现状: '已购齐橡木车轮准备安装', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
        },
      },
    },
  };
  const res = renderBoth({ statData: stallStat, nonSysCount: 4 });
  assert.match(res.update, /保留原目标与现状中已确立的具体事物与对象名，不要泛化为笼统代称/);
  assert.match(res.update, /\* 停滞角色（[^）]*｜上轮偏停滞，本轮务必推进并产出具体行动结果）/);
  assert.doesNotMatch(res.update, /\* 实干角色（[^）]*上轮偏停滞/);
  assert.doesNotMatch(res.update, /观望|暂缓/);
});

test('33. #008 75% 进位多阶步进全边界 + 全模板标准键零偏差 + 句法字数与防案情夹带', () => {
  const mkAdvanceCase = (type, elapsedDays, stage = 1) => {
    const day = 1 + elapsedDays;
    return renderBoth({
      statData: {
        世界: { 时间: `复兴纪元488年-4月-${day}日`, 地点: '王都' },
        关系列表: { 观察角色: { 在场: false, 好感度: 40 } },
        事件: {
          群像助手: {
            版本: 1,
            活跃: {
              观察角色: {
                类型: type,
                地点: '风车镇',
                阶段: stage,
                目标: '核对商栈旧账',
                现状: '翻阅去冬票据',
                上次推进日: '复兴纪元488年-4月-1日',
                已获知: true,
              },
            },
          },
        },
      },
      nonSysCount: 4,
    });
  };

  // 1) 定居（4 天周期）阶段 1 全边界
  assert.equal(mkAdvanceCase('定居', 3).update, '');
  assert.match(mkAdvanceCase('定居', 4).update, /\* 观察角色（定居｜地点：风车镇｜阶段 1 → 至少 2｜目标：核对商栈旧账｜现状：翻阅去冬票据｜已过 4 天）/);
  assert.match(mkAdvanceCase('定居', 6).update, /\* 观察角色（定居｜地点：风车镇｜阶段 1 → 至少 2｜.*｜已过 6 天）/);
  assert.match(mkAdvanceCase('定居', 7).update, /\* 观察角色（定居｜地点：风车镇｜阶段 1 → 至少 3｜.*｜已过 7 天）/);
  assert.match(mkAdvanceCase('定居', 10).update, /\* 观察角色（定居｜地点：风车镇｜阶段 1 → 至少 3｜.*｜已过 10 天）/);
  const settled11 = mkAdvanceCase('定居', 11).update;
  assert.match(settled11, /\* 观察角色（定居｜地点：风车镇｜阶段 1 → 4｜.*｜已过 11 天）/);
  assert.doesNotMatch(settled11, /至少 4/);
  const settledS2D7 = mkAdvanceCase('定居', 7, 2).update;
  assert.match(settledS2D7, /\* 观察角色（定居｜地点：风车镇｜阶段 2 → 4｜.*｜已过 7 天）/);
  assert.doesNotMatch(settledS2D7, /至少 4/);
  const settledS3D4 = mkAdvanceCase('定居', 4, 3).update;
  assert.match(settledS3D4, /\* 观察角色（定居｜地点：风车镇｜阶段 3 → 4｜.*｜已过 4 天）/);
  assert.doesNotMatch(settledS3D4, /至少 4/);

  // 2) 流动（2 天周期）阶段 1 全边界（3 天守 +1 不误跳）
  assert.equal(mkAdvanceCase('流动', 1).update, '');
  assert.match(mkAdvanceCase('流动', 2).update, /\* 观察角色（流动｜地点：风车镇｜阶段 1 → 至少 2｜.*｜已过 2 天）/);
  assert.match(mkAdvanceCase('流动', 3).update, /\* 观察角色（流动｜地点：风车镇｜阶段 1 → 至少 2｜.*｜已过 3 天）/);
  assert.match(mkAdvanceCase('流动', 4).update, /\* 观察角色（流动｜地点：风车镇｜阶段 1 → 至少 3｜.*｜已过 4 天）/);
  assert.match(mkAdvanceCase('流动', 5).update, /\* 观察角色（流动｜地点：风车镇｜阶段 1 → 至少 3｜.*｜已过 5 天）/);
  const mobile6 = mkAdvanceCase('流动', 6).update;
  assert.match(mobile6, /\* 观察角色（流动｜地点：风车镇｜阶段 1 → 4｜.*｜已过 6 天）/);
  assert.doesNotMatch(mobile6, /至少 4/);

  // 3) 离场推进轮标准标签零偏差 + L14/L28 去重拆句与首行高亮已获知 + 不含观望/暂缓
  const advOut = mkAdvanceCase('定居', 7).update;
  assert.doesNotMatch(advOut, /当前地点：|原目标：|原现状：/);
  assert.match(advOut, /严禁新增自定义字段/);
  assert.match(advOut, /`目标` ≤20字，`现状` ≤30字，省去角色名主语，单句短语写核心结果与动向/);
  assert.match(advOut, /本轮离场到期推进（以下离场角色已满周期，即使正文未描写也静默推进，并将 `已获知` 置为 `false`）：/);
  assert.match(advOut, /· 推进尺度：/);
  assert.match(advOut, /· 写入方式：/);
  assert.match(advOut, /核心依赖的公共事态已在正文结束/);
  assert.match(advOut, /`现状`（跨日阶段结果，≤30字）/);
  assert.doesNotMatch(advOut, /观望|暂缓/);

  // 4) 纯在场同步轮标准标签零偏差 + 字数/句法约束 + 句尾严禁新增自定义字段
  const presentOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-8日', 地点: '风车镇' },
      关系列表: { 随行角色: { 在场: true, 好感度: 50 } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            随行角色: {
              类型: '流动',
              地点: '风车镇',
              阶段: 1,
              目标: '抄录地方民谣',
              现状: '正收集集市曲调',
              上次推进日: '复兴纪元488年-4月-1日',
              已获知: true,
            },
          },
        },
      },
    },
    nonSysCount: 4,
    lastUserMes: '随行角色，我们动身吧。',
  }).update;
  assert.doesNotMatch(presentOnly, /当前地点：|原目标：|原现状：/);
  assert.match(presentOnly, /\* 随行角色（流动｜阶段 1\/4｜已获知：true｜目标：抄录地方民谣｜现状：正收集集市曲调｜地点：风车镇｜已搁置7天）/);
  assert.match(presentOnly, /覆写原值 ≤30字，省去角色名主语，单句短语写核心结果与动向，不追加历史/);
  assert.match(presentOnly, /仅当标准键缺失时用 `insert`/);
  assert.match(presentOnly, /严禁新增自定义字段。/);

  // 5) 新入池起念排除突发案情与公共悬赏
  const enrollOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-8日', 地点: '风车镇' },
      关系列表: { 本地新熟人: { 在场: false, 好感度: 30, 身份: '店主' } },
      事件: {},
    },
    nonSysCount: 4,
  }).update;
  assert.match(enrollOut, /不要用小队当前共同执行的委托、即时日程，或当地正在发生的突发案情与公共悬赏代替/);
});
