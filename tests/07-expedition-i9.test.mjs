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
  目标: '日常规划',
  现状: '按部就班',
  上次推进日: '复兴纪元488年-5月-20日',
  上次推进轮: 10,
  已获知: true,
  ...overrides,
});

test('75. I-9 远征三值解析（不被吞成定居）、5天/24轮周期与75%步进、28天/84轮归档及锁死类型模板', () => {
  // 1) 5 天周期与 75% 步进：第 4 天未到期（+0 Token）；第 5 天 +1；第 8 天仍 +1；第 9 天直推 +2（1 -> 3）
  const mkExpAdv = (day, stage = 1, lastDay = '复兴纪元488年-5月-1日', lastTurn = 2) => renderBoth({
    statData: {
      世界: { 时间: day, 地点: '王都' },
      关系列表: { 远征老友: { 在场: false, 命定契约: true, 好感度: 85, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征老友: mkRec({ 类型: '远征', 地点: '北境雪原', 阶段: stage, 目标: '追查旧誓线索', 现状: '已抵北境驿站', 上次推进日: lastDay, 上次推进轮: lastTurn, 已获知: true }),
          },
        },
      },
    },
    nonSysCount: 20, // _turnIndex = 10 -> turnsElapsed = 8 < 24
  });

  assert.equal(mkExpAdv('复兴纪元488年-5月-5日').update, ''); // 4天 < 5天
  const d5 = mkExpAdv('复兴纪元488年-5月-6日').update;
  assert.match(d5, /\* 远征老友（远征｜地点：北境雪原｜阶段 1 → 至少 2｜/);
  assert.match(d5, /类型为 `"远征"` 的角色允许在个人历练/);
  assert.match(d5, /也不得越权介入 `<user>` 当前主线委托/);

  const d8 = mkExpAdv('复兴纪元488年-5月-9日').update;
  assert.match(d8, /\* 远征老友（远征｜地点：北境雪原｜阶段 1 → 至少 2｜/); // 8*4+5=37, floor(37/20)=1
  const d9 = mkExpAdv('复兴纪元488年-5月-10日').update;
  assert.match(d9, /\* 远征老友（远征｜地点：北境雪原｜阶段 1 → 至少 3｜/); // 9*4+5=41, floor(41/20)=2

  // 2) 28 天归档宽限（超过普通契约 21 天）：第 27 天不退池，第 28 天退池且入 I-8 冰箱
  const mkExpStale = (day) => renderBoth({
    statData: {
      世界: { 时间: day, 地点: '王都·酒馆' },
      关系列表: { 远征老友: { 在场: false, 命定契约: true, 好感度: 85, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征老友: mkRec({ 类型: '远征', 地点: '北境雪原', 阶段: 4, 目标: '追查旧誓线索', 现状: '已查明真相', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2, 已获知: false }),
          },
          上次传闻: { 日: day, 轮: 10 }, // 压住传闻聚焦测试归档宽限
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(mkExpStale('复兴纪元488年-5月-28日').update, ''); // 27天 < 28天
  const d28Patches = extractJsonPatches(mkExpStale('复兴纪元488年-5月-29日').update);
  assert.ok(d28Patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/远征老友'));
  assert.ok(d28Patches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记' && p.value['远征老友']));

  // 3) 入池模板自动锁死 类型: "远征"，不出现二选一文案
  const enrollExp = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: { 远征契约: { 在场: false, 命定契约: true, 好感度: 90, 身份: '圣殿骑士' } },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  }).update;
  assert.match(enrollExp, /已锁定 `"远征"`/);
  assert.doesNotMatch(enrollExp, /只能在 `"定居"` 与 `"流动"` 中二选一/);
  const enrollPatches = extractJsonPatches(enrollExp);
  assert.equal(enrollPatches.length, 1);
  assert.equal(enrollPatches[0].path, '/事件/群像助手/活跃/远征契约');
  assert.equal(enrollPatches[0].value['类型'], '远征');
  assert.equal(enrollPatches[0].value['已获知'], false);
});

test('76. I-9 独立 1 席远征配额隔离常规 7 席（满常规仍可招远征、满 1 远征绝不超招、绝不偷吃日常保底席）', () => {
  // 1) 常规满 7 席（2 在场 + 5 离场）时，独立远征席空着仍能绕开常规总闸招入远征核心
  const fullNormalRels = {
    在场1: { 在场: true, 好感度: 50 },
    在场2: { 在场: true, 好感度: 50 },
    远征候补: { 在场: false, 命定契约: true, 好感度: 85, 身份: '游侠' },
    普通离场外溢: { 在场: false, 好感度: 30, 身份: '镇民' },
  };
  const fullNormalActive = {
    在场1: mkRec({ 地点: '王都' }),
    在场2: mkRec({ 地点: '王都' }),
  };
  for (let i = 1; i <= 5; i += 1) {
    fullNormalRels[`离场${i}`] = { 在场: false, 好感度: 35 };
    fullNormalActive[`离场${i}`] = mkRec({ 地点: `城${i}` });
  }
  const enrollOverFull = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: fullNormalRels,
      事件: { 群像助手: { 版本: 1, 活跃: fullNormalActive } },
    },
    nonSysCount: 4,
  });
  const p1 = extractJsonPatches(enrollOverFull.update);
  assert.equal(p1.length, 1);
  assert.equal(p1[0].path, '/事件/群像助手/活跃/远征候补');
  assert.equal(p1[0].value['类型'], '远征');

  // 2) 已有 1 名远征角色 + 满常规 7 席时，第 2 名远征候补严格留白 +0 Token
  const fullWithExp = structuredClone(fullNormalActive);
  fullWithExp['远征候补'] = mkRec({ 类型: '远征', 地点: '雪原' });
  const fullWithExpRels = { ...fullNormalRels, 远征候补二号: { 在场: false, 命定契约: true, 好感度: 95, 身份: '剑圣' } };
  assert.equal(renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: fullWithExpRels,
      事件: { 群像助手: { 版本: 1, 活跃: fullWithExp } },
    },
    nonSysCount: 4,
  }).update, '');

  // 3) 低好感远征主角（好感 25）绝不偷吃 _curAbsentFreshCount 日常 2 席低好感保底
  const freshCheck = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: {
        远征低感主角: { 在场: false, 好感度: 25, 身份: '剑客' },
        池内高感1: { 在场: false, 好感度: 80 },
        池内高感2: { 在场: false, 好感度: 85 },
        池内高感3: { 在场: false, 好感度: 90 },
        池内低感1: { 在场: false, 好感度: 20 },
        候补头部: { 在场: false, 命定契约: true, 好感度: 95 },
        候补低感熟人: { 在场: false, 好感度: 30, 背景故事: '木匠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征低感主角: mkRec({ 类型: '远征', 地点: '霜谷' }),
            池内高感1: mkRec(),
            池内高感2: mkRec(),
            池内高感3: mkRec(),
            池内低感1: mkRec(),
          },
        },
      },
    },
    nonSysCount: 4,
  });
  // 当前日常离场 4 席中仅 1 名低感，剩 1 席触发保底，必选候补低感熟人而非候补头部（证明远征低感主角没偷吃保底名额）
  assert.match(freshCheck.update, /\* 候补低感熟人（/);
  assert.doesNotMatch(freshCheck.update, /\* 候补头部（/);
});

test('77. I-9 自家远征门槛（契约/非定居高好感/强宿敌有背景）与定居店主留日常、保底轮与近期提及不架空', () => {
  // 1) 非契约但身份明确为“店主/铁匠”的高好感角色，不强行拉去远征，老实走普通定居日常
  const settledBoss = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: { 铁匠大叔: { 在场: false, 好感度: 65, 身份: '铁匠 / 店主' } },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  });
  const bossPatches = extractJsonPatches(settledBoss.update);
  assert.equal(bossPatches[0].path, '/事件/群像助手/活跃/铁匠大叔');
  assert.equal(bossPatches[0].value['类型'], '<定居或流动>');
  assert.match(settledBoss.update, /参考 `类型`：定居/);

  // 2) 精确边界阈值：非定居好感 40 升格远征、39 留常规；强宿敌 -40 有背景进远征、-40 无背景与 -39 有背景均拦截
  const pos40 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: { 游侠40: { 在场: false, 好感度: 40, 身份: '游侠' } },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  });
  assert.equal(extractJsonPatches(pos40.update)[0].value['类型'], '远征');

  const pos39 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: { 游侠39: { 在场: false, 好感度: 39, 身份: '游侠' } },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  });
  assert.equal(extractJsonPatches(pos39.update)[0].value['类型'], '<定居或流动>');

  const rivalOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        宿敌刺客: { 在场: false, 好感度: -40, 身份: '刺客', 背景故事: '曾刺杀领主失败后远遁北境誓言复仇' },
        无背景强敌: { 在场: false, 好感度: -40, 身份: '刺客' },
        轻敌39: { 在场: false, 好感度: -39, 身份: '刺客', 背景故事: '旧怨未深' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  });
  const rivalPatches = extractJsonPatches(rivalOut.update);
  assert.equal(rivalPatches.length, 1);
  assert.equal(rivalPatches[0].path, '/事件/群像助手/活跃/宿敌刺客');
  assert.equal(rivalPatches[0].value['类型'], '远征');

  const rivalBlockedOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        无背景强敌: { 在场: false, 好感度: -40, 身份: '刺客' },
        轻敌39: { 在场: false, 好感度: -39, 身份: '刺客', 背景故事: '旧怨未深' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
  });
  assert.equal(rivalBlockedOnly.update, '');

  // 2.5) 玩家近期提及低好感熟人优先权不被未提及远征级核心架空
  const mentionWinRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        远征契约核心: { 在场: false, 命定契约: true, 好感度: 95, 身份: '剑圣' },
        提及普通熟人: { 在场: false, 好感度: 25, 背景故事: '面包房学徒' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
    lastUserMes: '刚刚去打听了提及普通熟人的近况。',
  });
  // 注意：契约核心在 _sortCandidate 中排第 1（contracted 优先于 recentBoost），故用非契约高好感远征核心验证 recentBoost 胜出
  const nonContractMentionWin = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        远征高感游侠: { 在场: false, 好感度: 85, 身份: '游侠' },
        提及普通熟人: { 在场: false, 好感度: 25, 背景故事: '面包房学徒' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 4,
    lastUserMes: '刚刚去打听了提及普通熟人的近况。',
  });
  assert.match(nonContractMentionWin.update, /\* 提及普通熟人（/);
  assert.doesNotMatch(nonContractMentionWin.update, /\* 远征高感游侠（/);
  assert.match(mentionWinRes.update, /\* 远征契约核心（/);

  // 3) 非保底轮游侠熟人45正常升格远征；保底席轮选中同一游侠熟人45绝不升格远征，守住日常低好感保底席
  const nonFreshPromote = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        池内低感1: { 在场: false, 好感度: 20 },
        池内低感2: { 在场: false, 好感度: 25 },
        游侠熟人45: { 在场: false, 好感度: 45, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            池内低感1: mkRec(),
            池内低感2: mkRec(),
          },
        },
      },
    },
    nonSysCount: 4,
  });
  const promoteP = extractJsonPatches(nonFreshPromote.update);
  assert.equal(promoteP[0].path, '/事件/群像助手/活跃/游侠熟人45');
  assert.equal(promoteP[0].value['类型'], '远征');

  const freshNoPromote = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '银松镇' },
      关系列表: {
        池内高感1: { 在场: false, 好感度: 80 },
        池内高感2: { 在场: false, 好感度: 85 },
        池内高感3: { 在场: false, 好感度: 90 },
        池内低感1: { 在场: false, 好感度: 20 },
        游侠熟人45: { 在场: false, 好感度: 45, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            池内高感1: mkRec(),
            池内高感2: mkRec(),
            池内高感3: mkRec(),
            池内低感1: mkRec(),
          },
        },
      },
    },
    nonSysCount: 4,
  });
  const freshP = extractJsonPatches(freshNoPromote.update);
  assert.equal(freshP[0].path, '/事件/群像助手/活跃/游侠熟人45');
  assert.equal(freshP[0].value['类型'], '<定居或流动>');
});

test('78. I-9 复用《任务助手》已完结未收官主角进远征席、当轮零窗口消音已解冻篇章与3季收官拦截', () => {
  // 1) 未满 3 季且已过 14 天静默期的已完结独行主角：首次建根即拉入远征席并同条写入 已解冻篇章（零重演窗口）
  const initRootStoryExp = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: { 剑士林恩: { 在场: false, 好感度: 25, 身份: '剑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_s1', 标题: '霜刃初鸣', 主角名: '剑士林恩', 季数: 1, 结局: '击退寒潮后独自北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
      },
    },
    nonSysCount: 40,
  });
  assert.match(initRootStoryExp.update, /前情底色：「霜刃初鸣」击退寒潮后独自北上寻师/);
  const initP = extractJsonPatches(initRootStoryExp.update);
  assert.equal(initP.length, 1);
  assert.equal(initP[0].op, 'insert');
  assert.equal(initP[0].path, '/事件/群像助手');
  assert.equal(initP[0].value['活跃']['剑士林恩']['类型'], '远征');
  assert.deepEqual(initP[0].value['已解冻篇章'], ['arc_s1']);

  // 2) 已有根对象时，拉入远征席当轮同步输出 已解冻篇章 顺带 Patch
  const existingRootStoryExp = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: { 剑士林恩: { 在场: false, 好感度: 25, 身份: '剑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_s1', 标题: '霜刃初鸣', 主角名: '剑士林恩', 季数: 1, 结局: '击退寒潮后独自北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 40,
  });
  const exP = extractJsonPatches(existingRootStoryExp.update);
  assert.ok(exP.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/剑士林恩' && p.value['类型'] === '远征'));
  assert.ok(exP.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && JSON.stringify(p.value) === '["arc_s1"]'));

  // 3) 3 季已收官主角 & 未满 14 天静默期主角均不拉入远征席（严守 +0 Token）
  const retiredS3 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: {
        收官老友: { 在场: false, 好感度: 60, 身份: '剑客' },
        刚杀青新角: { 在场: false, 好感度: 30, 身份: '法师' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_s3', 标题: '终章', 主角名: '收官老友', 季数: 3, 结局: '归隐山林', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 },
              { id: 'arc_new', 标题: '初章', 主角名: '刚杀青新角', 季数: 1, 结局: '独自出发', 结案日: '复兴纪元488年-5月-15日', 结案消息数: 36 },
            ],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 40,
  });
  assert.equal(retiredS3.update, '');

  // 4) 已消费过的旧篇章（已在 已解冻篇章 中）：角色日后以契约/高好感自家身份再次走远征入池时，不再重复透传陈旧 前情底色
  const consumedNoRepeatSummary = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: { 剑士林恩: { 在场: false, 命定契约: true, 好感度: 85, 身份: '剑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_s1', 标题: '霜刃初鸣', 主角名: '剑士林恩', 季数: 1, 结局: '击退寒潮后独自北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {}, 已解冻篇章: ['arc_s1'] },
      },
    },
    nonSysCount: 40,
  });
  assert.match(consumedNoRepeatSummary.update, /\* 剑士林恩（/);
  assert.doesNotMatch(consumedNoRepeatSummary.update, /前情底色：/);
  assert.ok(!extractJsonPatches(consumedNoRepeatSummary.update).some((p) => p.path.includes('已解冻篇章')));
});

test('79. I-9 低好感远征主角（好感 25 < 30）4 阶超期照常进 I-8 冰箱且正常写入退池冷却', () => {
  const lowAffExpRetire = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '王都·酒馆' },
      关系列表: { 剑士林恩: { 在场: false, 好感度: 25, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            剑士林恩: mkRec({ 类型: '远征', 地点: '北境雪镇', 阶段: 4, 目标: '寻访旧师', 现状: '已承旧师衣钵', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2, 已获知: false }),
          },
          上次传闻: { 日: '复兴纪元488年-6月-1日', 轮: 10 },
        },
      },
    },
    nonSysCount: 20,
  });
  const ps = extractJsonPatches(lowAffExpRetire.update);
  assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/剑士林恩'));
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/冷却' && p.value['剑士林恩']));
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记' && p.value['剑士林恩']));
});

test('80. I-9 远征中途重逢归队防反噬（不占在场席位、同步提示转同行收束、在场退池不写冷却绝不锁死全队）', () => {
  // 1) 远征角色中途重逢在场（阶段 2）+ 已有 1 名常规在场队友：远征不计入 _curPresentInPool（仍计 1 < 2），第 2 名普通队友仍可入池，且在场同步输出转同行收束引导
  const expReunionMid = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '北境雪镇' },
      关系列表: {
        远征老友: { 在场: true, 命定契约: true, 好感度: 90, 身份: '游侠' },
        在场队友一: { 在场: true, 好感度: 50, 身份: '骑士' },
        普通队友二: { 在场: true, 好感度: 40, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征老友: mkRec({ 类型: '远征', 地点: '北境雪镇', 阶段: 2, 目标: '追查旧誓', 现状: '与主角重逢', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 5, 已获知: true }),
            在场队友一: mkRec({ 类型: '流动', 地点: '北境雪镇', 阶段: 1, 目标: '采买物资', 现状: '正逛集市', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 5, 已获知: true }),
          },
        },
      },
    },
    nonSysCount: 14, // _turnIndex = 7 (beatHit)
  });
  assert.match(expReunionMid.update, /如果原属 `"远征"` 角色重逢后已决定暂停独行并长期随队同行/);
  assert.match(expReunionMid.update, /\* 普通队友二（/);

  // 2) 远征角色在场置 4 阶优雅释槽：不写入冷却、不触发 _inPresentTeamGap，同轮允许另一名在场新队友正常入池
  const expReunionClose = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '北境雪镇' },
      关系列表: {
        远征老友: { 在场: true, 命定契约: true, 好感度: 90, 身份: '游侠' },
        同行新队友: { 在场: true, 好感度: 45, 身份: '牧师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征老友: mkRec({ 类型: '远征', 地点: '北境雪镇', 阶段: 4, 目标: '追查旧誓', 现状: '暂告段落转入同行', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 8, 已获知: true }),
          },
        },
      },
    },
    nonSysCount: 18,
  });
  const closePs = extractJsonPatches(expReunionClose.update);
  assert.ok(closePs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/远征老友'));
  assert.ok(!closePs.some((p) => p.path.startsWith('/事件/群像助手/冷却')));
  assert.ok(closePs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/同行新队友'));
});

test('81. I-9 x I-4 跨区传闻分流（契约远征保持 public 亲笔信；低好感/宿敌远征 3~4 阶允许跨大区 trace 风声）', () => {
  // 1) 契约远征 3 阶：保持 public 亲笔信，绝不降级成 trace
  const highExpMail = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都·酒馆' },
      关系列表: { 契约远征: { 在场: false, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            契约远征: mkRec({ 类型: '远征', 地点: '北境·冰原哨站', 阶段: 3, 目标: '核查旧档案', 现状: '已拿到密卷', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 8, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(highExpMail.plot, /远方来信 \/ 口信/);
  assert.doesNotMatch(highExpMail.plot, /远方风声 \/ 零散传闻/);

  // 2) 低好感远征主角（好感 25）跨大区 3 阶：走 trace 零散风声；普通非远征同条件仍拦截
  const lowExpTrace = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都·酒馆' },
      关系列表: { 剑士林恩: { 在场: false, 好感度: 25, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            剑士林恩: mkRec({ 类型: '远征', 地点: '北境·雪镇', 阶段: 3, 目标: '寻访旧师', 现状: '替商队解围', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 8, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(lowExpTrace.plot, /远方风声 \/ 零散传闻/);
  assert.match(lowExpTrace.plot, /剑士林恩/);

  const mkNormalLowCross = (stage) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都·酒馆' },
      关系列表: { 普通异地熟人: { 在场: false, 好感度: 25, 身份: '铁匠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            普通异地熟人: mkRec({ 类型: '定居', 地点: '北境·雪镇', 阶段: stage, 目标: '打铁', 现状: '进展中', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 8, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(mkNormalLowCross(3).plot, '');
  assert.equal(mkNormalLowCross(4).plot, '');

  // 3) 强宿敌（好感 <= -40）3 阶对照：远征宿敌允许跨区 trace，普通宿敌 3 阶仍静默
  const mkRivalStage3 = (type) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都·酒馆' },
      关系列表: { 暗影宿敌: { 在场: false, 好感度: -55, 身份: '刺客', 背景故事: '逃亡刺客' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            暗影宿敌: mkRec({ 类型: type, 地点: '北境·雪镇', 阶段: 3, 目标: '重组旧部', 现状: '联络旧党', 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 8, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(mkRivalStage3('远征').plot, /远方风声 \/ 零散传闻[\s\S]*暗影宿敌/);
  assert.equal(mkRivalStage3('流动').plot, '');
});

test('82. I-9 在场 2 席弹性松绑、防优先级反转、不吃软 8 上限与无状态单人交替轮换', () => {
  // 1) 1 在场 + 4 离场（未满 5 离场）：优先补第 5 离场，绝不让在场第 2 席反抢离场位
  const rels14 = {
    在场1: { 在场: true, 好感度: 60 },
    在场2: { 在场: true, 命定契约: true, 好感度: 95 },
    离场5候补: { 在场: false, 好感度: 30, 背景故事: '花匠' },
  };
  const act14 = { 在场1: mkRec({ 地点: '风车镇' }) };
  for (let i = 1; i <= 4; i += 1) {
    rels14[`离场${i}`] = { 在场: false, 好感度: 30 };
    act14[`离场${i}`] = mkRec({ 地点: `城${i}` });
  }
  const res14 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels14,
      事件: { 群像助手: { 版本: 1, 活跃: act14 } },
    },
    nonSysCount: 4,
  });
  assert.match(res14.update, /\* 离场5候补（/);
  assert.doesNotMatch(res14.update, /\* 在场2（/);

  // 2) 1 在场 + 5 离场（常规 6 < 7 且离场已满 5 席）：顺畅补进在场第 2 席
  const act15 = { ...act14, 离场5候补: mkRec({ 地点: '城5' }) };
  const res15 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels14,
      事件: { 群像助手: { 版本: 1, 活跃: act15 } },
    },
    nonSysCount: 4,
  });
  assert.match(res15.update, /\* 在场2（/);

  // 3) 1 在场 + 6 离场（常规已满 7 席）：第 2 在场席严守 maxActive=7，不吃第 8 席软溢位
  const rels16 = { ...rels14, 离场6: { 在场: false, 好感度: 30 } };
  const act16 = { ...act15, 离场6: mkRec({ 地点: '城6' }) };
  assert.equal(renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels16,
      事件: { 群像助手: { 版本: 1, 活跃: act16 } },
    },
    nonSysCount: 4,
  }).update, '');

  // 4) 挂念节拍 4 轮连续检验：A -> B -> A -> B 严格单人交替且 stalePresent 仅按当前亮灯人计算
  const rotStat = {
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
    关系列表: {
      队友A: { 在场: true, 好感度: 80 },
      队友B: { 在场: true, 好感度: 70 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          队友A: mkRec({ 地点: '风车镇', 目标: '买琴弦', 现状: '挑琴弦', 上次推进日: '复兴纪元488年-5月-20日' }),
          队友B: mkRec({ 地点: '风车镇', 目标: '修旧盾', 现状: '寻锻铁', 上次推进日: '复兴纪元488年-5月-10日' }), // 搁置 10 天
        },
      },
    },
  };
  const turn1 = renderBoth({ statData: rotStat, nonSysCount: 2 }).plot;   // beatSlot=0 -> idx 0 (队友A，未搁置)
  const turn7 = renderBoth({ statData: rotStat, nonSysCount: 14 }).plot;  // beatSlot=2 -> idx 1 (队友B，已搁置10天)
  const turn13 = renderBoth({ statData: rotStat, nonSysCount: 26 }).plot; // beatSlot=4 -> idx 0 (队友A)
  const turn19 = renderBoth({ statData: rotStat, nonSysCount: 38 }).plot; // beatSlot=6 -> idx 1 (队友B)
  assert.match(turn1, /- 队友A（/);
  assert.doesNotMatch(turn1, /- 队友B（|已搁置/);
  assert.match(turn7, /- 队友B（起念筹备｜已搁置10天｜/);
  assert.doesNotMatch(turn7, /- 队友A（/);
  assert.match(turn13, /- 队友A（/);
  assert.doesNotMatch(turn13, /- 队友B（/);
  assert.match(turn19, /- 队友B（/);
  assert.doesNotMatch(turn19, /- 队友A（/);
});

test('83. I-9 满 8 席常规软上限腾挪严格保护远征席（不把远征计入常规计数、绝不踢 1 阶低好感远征主角）', () => {
  // 1) 0 在场 + 7 离场 + 1 远征：常规仅 7 席（< 8），直接让新在场队友借软 8 席入池，不误触发腾挪
  const rels = {
    新在场队友: { 在场: true, 好感度: 40 },
    远征低感: { 在场: false, 好感度: 15, 身份: '剑客' },
  };
  const act7 = {
    远征低感: mkRec({ 类型: '远征', 地点: '霜谷', 阶段: 1, 已获知: true }),
  };
  for (let i = 1; i <= 7; i += 1) {
    rels[`常规离场${i}`] = { 在场: false, 好感度: 20 };
    act7[`常规离场${i}`] = mkRec({ 地点: `城${i}`, 阶段: 1, 已获知: true });
  }
  const res7 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels,
      事件: { 群像助手: { 版本: 1, 活跃: act7 } },
    },
    nonSysCount: 4,
  });
  assert.match(res7.update, /\* 新在场队友（/);
  assert.doesNotMatch(res7.update, /满池腾位/);

  // 2) 0 在场 + 8 离场（全为受保护中段弧光）+ 1 名低好感 1 阶远征：腾挪绝不踢远征，守住硬上限输出空串
  const rels8 = { ...rels, 常规离场8: { 在场: false, 好感度: 35 } };
  const act8Protected = { 远征低感: mkRec({ 类型: '远征', 地点: '霜谷', 阶段: 1, 已获知: true }) };
  for (let i = 1; i <= 8; i += 1) {
    act8Protected[`常规离场${i}`] = mkRec({ 地点: `城${i}`, 阶段: 2, 已获知: true });
  }
  assert.equal(renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels8,
      事件: { 群像助手: { 版本: 1, 活跃: act8Protected } },
    },
    nonSysCount: 4,
  }).update, '');
});

test('84. I-9 x I-3 远征无历法/倒退双轨兼容（24 轮推进、84 轮超期进冰箱且清零脏未来日）', () => {
  // 1) 无历法：23 轮不推、24 轮触发纯回合推进（锁死 +1 格）
  const mkNoDateExp = (nonSysCount, stage = 1, lastDay = '未知历法') => renderBoth({
    statData: {
      世界: { 时间: '星渊无历之刻', 地点: '虚空驿站' },
      关系列表: { 远征学者: { 在场: false, 命定契约: true, 好感度: 80, 身份: '学者' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征学者: mkRec({ 类型: '远征', 地点: '旧图书馆', 阶段: stage, 目标: '破译碑文', 现状: '已抄录残页', 上次推进日: lastDay, 上次推进轮: 10, 已获知: false }),
          },
          上次传闻: { 日: '', 轮: Math.floor(nonSysCount / 2) },
        },
      },
    },
    nonSysCount,
  });

  assert.equal(mkNoDateExp(66, 1).update, ''); // _turnIndex=33 -> 23轮 < 24
  assert.match(mkNoDateExp(68, 1).update, /\* 远征学者（远征｜地点：旧图书馆｜阶段 1 → 2｜目标：破译碑文｜现状：已抄录残页｜无可用日期｜距上次推进 24 轮/);

  // 2) 历法倒退（elapsed < 0）：83 轮不退池，84 轮退池进冰箱且自动清零脏未来日 印记.日 = ""
  const mkBackExp = (nonSysCount) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-1日', 地点: '王都' },
      关系列表: { 远征学者: { 在场: false, 好感度: 20, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征学者: mkRec({ 类型: '远征', 地点: '旧图书馆', 阶段: 4, 目标: '破译碑文', 现状: '已破译终章', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10, 已获知: false }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-1日', 轮: Math.floor(nonSysCount / 2) },
        },
      },
    },
    nonSysCount,
  });
  assert.equal(mkBackExp(186).update, ''); // _turnIndex=93 -> 83轮 < 84
  const backPs = extractJsonPatches(mkBackExp(188).update); // 84轮 >= 84
  assert.ok(backPs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/远征学者'));
  const impP = backPs.find((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记');
  assert.ok(impP);
  assert.equal(impP.value['远征学者']['日'], '');
  // 3) 有效历法跨 1 天但未满 5 天 + 回合达 24 轮触发 turn_early 锁死 +1；有效历法仅过 10 天（<28 天）即使回合满 84 轮也绝不提前归档 4 阶远征
  const validDayTurnEarly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-2日', 地点: '王都' },
      关系列表: { 远征学者: { 在场: false, 命定契约: true, 好感度: 80, 身份: '学者' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征学者: mkRec({ 类型: '远征', 地点: '旧图书馆', 阶段: 1, 目标: '破译碑文', 现状: '已抄录残页', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 10, 已获知: false }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-2日', 轮: 34 },
        },
      },
    },
    nonSysCount: 68, // _turnIndex=34 -> turnsElapsed=24 >= 24, elapsed=1 < 5
  });
  assert.match(validDayTurnEarly.update, /\* 远征学者（远征｜地点：旧图书馆｜阶段 1 → 2｜目标：破译碑文｜现状：已抄录残页｜已过 1 天｜高密度回合提前触发（距上次推进 24 轮）/);

  const validDayNoEarlyRetire = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-11日', 地点: '王都' },
      关系列表: { 远征学者: { 在场: false, 好感度: 20, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远征学者: mkRec({ 类型: '远征', 地点: '旧图书馆', 阶段: 4, 目标: '破译碑文', 现状: '已破译终章', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 10, 已获知: false }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-11日', 轮: 100 },
        },
      },
    },
    nonSysCount: 200, // turnsElapsed=90 >= 84 但历法正常且仅过 10 天 < 28 天，绝不提前退池
  });
  assert.equal(validDayNoEarlyRetire.update, '');
});

test('85. I-9 x I-10 远征角色与《任务助手》礼让兼容（剧情进行中优雅释槽不写冷却不入冰箱、终局高潮态真 +0 Token）', () => {
  // 1) 远征角色被《任务助手》拉入 剧情/进行中：优雅释槽、不写冷却、不入冰箱
  const yieldRelease = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: { 远征主角: { 在场: false, 命定契约: true, 好感度: 85, 身份: '剑客' } },
      事件: {
        任务情报板: {
          剧情: { 进行中: { id: 'arc_s2', 标题: '第二季重逢', 阶段: '起势', 主角: { 姓名: '远征主角' } } },
        },
        群像助手: {
          版本: 1,
          活跃: {
            远征主角: mkRec({ 类型: '远征', 地点: '雪原', 阶段: 4, 目标: '寻师', 现状: '抵达雪原', 上次推进日: '复兴纪元488年-4月-1日', 上次推进轮: 2, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const yPs = extractJsonPatches(yieldRelease.update);
  assert.deepEqual(yPs, [{ op: 'remove', path: '/事件/群像助手/活跃/远征主角' }]);

  // 2) 剧情终局高潮态（阶段 === 终局 && !分道）：哪怕远征角色刚好到期推进，双条目严格 +0 Token 护航
  const climaxOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: {
        远征老友: { 在场: false, 命定契约: true, 好感度: 85, 身份: '游侠' },
        终局主角: { 在场: true, 好感度: 70, 身份: '骑士' },
      },
      事件: {
        任务情报板: {
          剧情: { 进行中: { id: 'arc_climax', 标题: '王都决战', 阶段: '终局', 分道: false, 主角: { 姓名: '终局主角' } } },
        },
        群像助手: {
          版本: 1,
          活跃: {
            远征老友: mkRec({ 类型: '远征', 地点: '北境', 阶段: 1, 目标: '追查旧事', 现状: '已启程', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2, 已获知: false }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(climaxOut.plot, '');
  assert.equal(climaxOut.update, '');
});

test('86. I-9 x I-8 并发防冲突：同轮远征招入已完结主角 + 另一角色触发故事解冻（建根 / 建数组 / 追加三态零冲突 + 次轮补记）', () => {
  const mkConcurrentStat = (eaNode) => ({
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
    关系列表: {
      在场解冻主角: { 在场: true, 好感度: 60, 身份: '骑士' },
      离场远征主角: { 在场: false, 好感度: 25, 身份: '剑士' },
    },
    事件: {
      任务情报板: {
        剧情: {
          已完结: [
            { id: 'arc_reunion', 标题: '旧誓重燃', 主角名: '在场解冻主角', 季数: 1, 结局: '赴南境整军', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 5 },
            { id: 'arc_exp', 标题: '北境独行', 主角名: '离场远征主角', 季数: 1, 结局: '北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 5 },
          ],
        },
      },
      ...(eaNode !== undefined ? { 群像助手: eaNode } : {}),
    },
  });

  // 1) 首次建根（!_hasRoot）：单条 insert /事件/群像助手 已含 离场远征主角 与 已解冻篇章: ['arc_exp']，条件收口指示将 'arc_reunion' 追加进该数组，绝不另发子路径 Patch
  const r1 = renderBoth({ statData: mkConcurrentStat(undefined), nonSysCount: 40 });
  const p1 = extractJsonPatches(r1.update);
  assert.equal(p1.length, 1);
  assert.equal(p1[0].op, 'insert');
  assert.equal(p1[0].path, '/事件/群像助手');
  assert.equal(p1[0].value['活跃']['离场远征主角']['类型'], '远征');
  assert.deepEqual(p1[0].value['已解冻篇章'], ['arc_exp']);
  assert.match(r1.update, /将 "arc_reunion" 追加进上方建根对象已有的 `已解冻篇章` 数组内/);

  // 2) 建数组态（已有根无 已解冻篇章 且同轮存在 _hasUnfreezeStory）：严守 I-8 防并发铁律，仅输出 1 条 insert 建数组 Patch
  const r2 = renderBoth({ statData: mkConcurrentStat({ 版本: 1, 活跃: {} }), nonSysCount: 40 });
  const p2Story = extractJsonPatches(r2.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p2Story.length, 1);
  assert.deepEqual(p2Story[0], { op: 'insert', path: '/事件/群像助手/已解冻篇章', value: ['arc_reunion'] });

  // 3) 追加态（已有 已解冻篇章 非空数组且同轮存在 _hasUnfreezeStory）：仅输出 1 条尾部追加 /- Patch，绝不并发整数组 replace
  const r3Append = renderBoth({ statData: mkConcurrentStat({ 版本: 1, 活跃: {}, 已解冻篇章: ['arc_old'] }), nonSysCount: 40 });
  const p3AppendStory = extractJsonPatches(r3Append.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p3AppendStory.length, 1);
  assert.deepEqual(p3AppendStory[0], { op: 'insert', path: '/事件/群像助手/已解冻篇章/-', value: 'arc_reunion' });

  // 4) 模拟次轮：离场远征主角已入活跃，在场重逢主角已解冻完毕，下次更新轮（第 5 天推进）自动搭车补记 arc_exp
  const nextTurnStat = mkConcurrentStat({
    版本: 1,
    活跃: {
      离场远征主角: mkRec({ 类型: '远征', 地点: '北境', 阶段: 1, 目标: '寻师', 现状: '已启程', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 20, 已获知: false }),
    },
    已解冻篇章: ['arc_reunion'],
  });
  nextTurnStat.世界.时间 = '复兴纪元488年-5月-25日';
  const r4 = renderBoth({ statData: nextTurnStat, nonSysCount: 42 });
  const p4Story = extractJsonPatches(r4.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p4Story.length, 1);
  assert.deepEqual(p4Story[0], { op: 'replace', path: '/事件/群像助手/已解冻篇章', value: ['arc_reunion', 'arc_exp'] });
});
