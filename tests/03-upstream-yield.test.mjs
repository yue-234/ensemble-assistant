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

test('34. I-10 剧情进行中优雅释槽旧活跃角色（不写冷却、不锁全队喘息）并顺带清理残留冷却', () => {
  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '灰港城' },
      关系列表: {
        '罗兰·维斯特': { 在场: true, 好感度: 60, 命定契约: true, 身份: '骑士' },
        新随行队友: { 在场: true, 好感度: 55, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            '罗兰·维斯特': {
              类型: '流动',
              地点: '灰港城',
              阶段: 2,
              目标: '修补家族旧盾',
              现状: '正在寻找老铁匠',
              上次推进日: '复兴纪元488年-4月-14日',
              已获知: true,
            },
          },
          冷却: {
            '罗兰·维斯特': { 日: '复兴纪元488年-4月-16日', 轮: 5 },
          },
        },
        任务情报板: {
          剧情: {
            进行中: {
              id: 'arc_9f3a',
              标题: '锈铁港的断徽骑士',
              阶段: '起势',
              分道: false,
              主角: { 姓名: '罗兰' },
            },
          },
        },
      },
    },
    nonSysCount: 12,
    lastUserMes: '罗兰，我们去码头看看。',
  });
  const patches = extractJsonPatches(out.update);
  assert.ok(patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/罗兰·维斯特'));
  assert.ok(patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/罗兰·维斯特'));
  assert.equal(patches.some((p) => p.path.startsWith('/事件/群像助手/冷却') && p.op !== 'remove'), false);
  assert.match(out.update, /转入专属长线或已退场/);
  // 同轮未触发在场全队喘息，且不误对剧情主角生成在场同步（强断言真实标题）
  assert.doesNotMatch(out.update, /在场目标按需同步/);

  // 释槽后若罗兰仍仅残留冷却且在场，也绝不锁死全队喘息，新随行队友可直接入池并顺带清掉罗兰冷却
  const nextTurn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '灰港城' },
      关系列表: {
        '罗兰·维斯特': { 在场: true, 好感度: 60, 命定契约: true, 身份: '骑士' },
        新随行队友: { 在场: true, 好感度: 55, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: { '罗兰·维斯特': { 日: '复兴纪元488年-4月-16日', 轮: 7 } },
        },
        任务情报板: {
          剧情: {
            进行中: {
              id: 'arc_9f3a',
              标题: '锈铁港的断徽骑士',
              阶段: '起势',
              分道: false,
              主角: { 姓名: '   ', 名字: '罗兰·维斯特' },
            },
          },
        },
      },
    },
    nonSysCount: 14,
  });
  const nextPatches = extractJsonPatches(nextTurn.update);
  assert.ok(nextPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/新随行队友'));
  assert.ok(nextPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/罗兰·维斯特'));
  assert.equal(nextPatches.some((p) => p.path === '/事件/群像助手/活跃/罗兰·维斯特'), false);
});

test('35. I-10 50/100 档羁绊原地静音暂停（不动配额计数），100 档仅压在场挂念不冻远方推进', () => {
  const mkState = (tier) => ({
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      羁绊同伴: { 在场: true, 好感度: 100, 命定契约: true, 身份: '剑士' },
      另位在场队友: { 在场: true, 好感度: 65, 身份: '法师' },
      远方老友: { 在场: false, 好感度: 45, 身份: '行商' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          羁绊同伴: {
            类型: '流动',
            地点: '风车镇',
            阶段: 2,
            目标: '寻回遗落护符',
            现状: '已打听到旧货商线索',
            上次推进日: '复兴纪元488年-4月-18日',
            已获知: true,
          },
          另位在场队友: {
            类型: '流动',
            地点: '风车镇',
            阶段: 1,
            目标: '整理星象笔记',
            现状: '正在补全星图残页',
            上次推进日: '复兴纪元488年-4月-19日',
            已获知: true,
          },
          远方老友: {
            类型: '流动',
            地点: '雪松港',
            阶段: 1,
            目标: '筹备商队北上',
            现状: '正在洽谈盐铁货源',
            上次推进日: '复兴纪元488年-4月-16日',
            已获知: true,
          },
        },
      },
      任务情报板: {
        羁绊: {
          进行中: { 角色: '羁绊同伴', 档位: tier },
        },
      },
    },
  });

  // 100 档：第 7 轮（nonSysCount=14 -> _turnIndex=7, _beatSlot=2 命中挂念轮），压制在场个人挂念，但远方老友仍正常推进，且羁绊同伴原地保留不删槽
  const out100 = renderBoth({
    statData: mkState(100),
    nonSysCount: 14,
    lastUserMes: '我们去广场走走吧。',
  });
  assert.doesNotMatch(out100.plot, /另位在场队友/);
  assert.match(out100.plot, /群像基调/);
  assert.match(out100.update, /本轮离场到期推进[\s\S]*\* 远方老友（/);
  assert.doesNotMatch(out100.update, /\/事件\/群像助手\/活跃\/羁绊同伴/);

  // 50 档：同轮次下仍保留另位在场队友的个人挂念，且羁绊同伴原地保留不删槽
  const out50 = renderBoth({
    statData: mkState(50),
    nonSysCount: 14,
    lastUserMes: '我们去广场走走吧。',
  });
  assert.match(out50.plot, /另位在场队友/);
  assert.match(out50.update, /本轮离场到期推进[\s\S]*\* 远方老友（/);
  assert.doesNotMatch(out50.update, /\/事件\/群像助手\/活跃\/羁绊同伴/);

  // 无效档位的残缺 羁绊/进行中 不应阻断后续有效 羁绊/待开启
  const invalidTierFallthrough = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        残缺角色: { 在场: true, 好感度: 80, 命定契约: true },
        待开启角色: { 在场: true, 好感度: 70, 命定契约: true },
      },
      事件: {
        任务情报板: {
          羁绊: {
            进行中: { 角色: '残缺角色', 档位: '' },
            待开启: { 角色: '待开启角色', 档位: 50, 消息数: 10 },
          },
        },
      },
    },
    nonSysCount: 12,
  }).update;
  assert.match(invalidTierFallthrough, /\* 残缺角色/);
  assert.doesNotMatch(invalidTierFallthrough, /\* 待开启角色/);

  // 原地暂停角色仍计入 _curPresentInPool（不误算入 _curAbsentInPool，满在场 2 席时不误招第 3 名在场）
  const quotaCheck = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        羁绊同伴: { 在场: true, 好感度: 100, 命定契约: true },
        同行队友: { 在场: true, 好感度: 70, 命定契约: true },
        候补在场: { 在场: true, 好感度: 60, 命定契约: true },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            羁绊同伴: {
              类型: '流动',
              地点: '风车镇',
              阶段: 2,
              目标: '寻回遗落护符',
              现状: '正核查线索',
              上次推进日: '复兴纪元488年-4月-19日',
              已获知: true,
            },
            同行队友: {
              类型: '流动',
              地点: '风车镇',
              阶段: 1,
              目标: '采购路粮',
              现状: '正比价',
              上次推进日: '复兴纪元488年-4月-19日',
              已获知: true,
            },
          },
        },
        任务情报板: {
          羁绊: { 进行中: { 角色: '羁绊同伴', 档位: 50 } },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.equal(quotaCheck.update, '');
});

test('36. I-10 剧情待开启(+6) 有效期、缺失/空串/null 消息数按未过期静音与超期恢复', () => {
  const mkPending = (pendingNode, nonSysCount) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        预约角色: { 在场: true, 好感度: 50, 命定契约: true },
      },
      事件: {
        任务情报板: {
          剧情: { 待开启: pendingNode },
        },
      },
    },
    nonSysCount,
  }).update;

  // 有效期内（16 <= 10 + 6）静音
  assert.equal(mkPending({ 角色名: '预约角色', 消息数: 10 }, 16), '');
  // 缺省 / "" / null 消息数一律按未过期静音，绝不误用 Number('')=0 提前过期
  assert.equal(mkPending({ 角色名: '预约角色' }, 30), '');
  assert.equal(mkPending({ 角色名: '预约角色', 消息数: '' }, 30), '');
  assert.equal(mkPending({ 角色名: '预约角色', 消息数: null }, 30), '');
  // 临界超期（17 > 10 + 6）自动解除静音恢复入池
  assert.match(mkPending({ 角色名: '预约角色', 消息数: 10 }, 17), /\* 预约角色/);
  // 存在有效 剧情/进行中 时压制残留 待开启
  const suppressedByActive = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        预约角色: { 在场: true, 好感度: 50, 命定契约: true },
      },
      事件: {
        任务情报板: {
          剧情: {
            进行中: { 标题: '正在演出的篇章', 阶段: '起势', 主角: { 姓名: '别的主角' } },
            待开启: { 角色名: '预约角色', 消息数: 10 },
          },
        },
      },
    },
    nonSysCount: 12,
  }).update;
  assert.match(suppressedByActive, /\* 预约角色/);
});

test('37. I-10 剧情前兆静音边界：擦肩数值窗(+20/缺省/锁定/唤醒+6)、称呼精确匹配与非擦肩常驻静音', () => {
  const mkOmen = (omenNode, nonSysCount, relKey = '林间过客') => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        [relKey]: { 在场: true, 好感度: 40, 命定契约: true },
      },
      事件: {
        任务情报板: {
          剧情: { 前兆: omenNode },
        },
      },
    },
    nonSysCount,
  }).update;

  // 1) 擦肩 +20 窗内静音（首 roll 30 与压线 Swipe 重 roll 31 均守住 30 <= 10 + 20），且支持称呼精确匹配
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '未公开名', 称呼: '黑斗篷剑客', 消息数: 10 }, 30, '黑斗篷剑客'), '');
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '未公开名', 称呼: '黑斗篷剑客', 消息数: 10 }, 31, '黑斗篷剑客'), '');
  // 1b) 称呼仅精确匹配（allowPrefix = false），不误命中「黑斗篷·旅人」的前缀
  assert.match(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '未公开名', 称呼: '黑斗篷', 消息数: 10 }, 14, '黑斗篷·旅人'), /\* 黑斗篷·旅人/);
  // 2) 擦肩缺消息数（刚生成未回填）静音
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客' }, 40), '');
  // 3) 擦肩超 +20（首 roll 32 -> _storyTurnMsgCount=32 > 30）且未锁未唤醒 → 自动解静音防永久小黑屋
  assert.match(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客', 消息数: 10 }, 32), /\* 林间过客/);
  // 4) 擦肩超 +20 但 locked: true → 仍静音
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客', 消息数: 10, 锁定: true }, 40), '');
  // 5) 擦肩超 +20 但点面板唤醒写了续接消息数(+6 窗内首 roll 42 与 Swipe 43 均静音，44 解锁)
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客', 消息数: 10, 续接消息数: 36 }, 42), '');
  assert.equal(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客', 消息数: 10, 续接消息数: 36 }, 43), '');
  assert.match(mkOmen({ 形态: '擦肩', 标题: '雾林旅人', 主角名: '林间过客', 消息数: 10, 续接消息数: 36 }, 44), /\* 林间过客/);
  // 6) 非擦肩前兆存在即静音（不吃 +20 超时）
  assert.equal(mkOmen({ 标题: '旧案传闻', 主角名: '林间过客', 消息数: 2 }, 50), '');
});

test('38. I-10 _resolveUpstreamName 同源归一化：简全互认且多首段撞名绝不串台', () => {
  // 1) 唯一首段匹配：已关闭写简称「艾拉」，羁绊进行中写全名「艾拉·维斯特」→ 互认已关闭，不误静音
  const closedNorm = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        '艾拉·维斯特': { 在场: false, 好感度: 45, 身份: '药师' },
      },
      事件: {
        任务情报板: {
          羁绊: {
            已关闭: ['艾拉'],
            进行中: { 角色: '艾拉·维斯特', 档位: 50 },
          },
        },
      },
    },
    nonSysCount: 4,
  }).update;
  assert.match(closedNorm, /艾拉·维斯特/);

  // 2) 多首段撞名（「艾拉·维斯特」与「艾拉·克劳德」共存）：上游仅传简称「艾拉」时不串台，两者均不被误释槽/静音
  const collision = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        '艾拉·维斯特': { 在场: false, 好感度: 55, 身份: '药师' },
        '艾拉·克劳德': { 在场: false, 好感度: 40, 身份: '学者' },
      },
      事件: {
        任务情报板: {
          剧情: {
            进行中: { 标题: '迷雾追踪', 阶段: '起势', 主角: { 姓名: '艾拉' } },
          },
        },
      },
    },
    nonSysCount: 4,
  }).update;
  assert.match(collision, /艾拉·维斯特/);
});

test('39. I-10 剧情终局同行双总闸真 +0 Token 护航（压制战后余波、在场同步与普通退池）', () => {
  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '盐霜镇' },
      关系列表: {
        罗兰: { 在场: true, 好感度: 70, 命定契约: true },
        同行法师: { 在场: true, 好感度: 60, 命定契约: true },
        结案老友: { 在场: false, 好感度: 50 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            同行法师: {
              类型: '流动',
              地点: '盐霜镇',
              阶段: 2,
              目标: '抄录海图',
              现状: '已绘出北湾暗礁',
              上次推进日: '复兴纪元488年-4月-20日',
              已获知: false,
            },
            结案老友: {
              类型: '流动',
              地点: '风车镇',
              阶段: 4,
              目标: '开办草药铺',
              现状: '铺子正式开张',
              上次推进日: '复兴纪元488年-4月-1日',
              已获知: true,
            },
          },
        },
        任务情报板: {
          剧情: {
            进行中: {
              id: 'arc_9f3a',
              标题: '锈铁港的断徽骑士',
              阶段: '终局',
              分道: false,
              主角: { 姓名: '罗兰' },
            },
          },
        },
      },
    },
    nonSysCount: 12,
    lastAiMes: '{战斗结算}\n盐商私兵被击退。',
    lastUserMes: '同行法师，罗兰快去公开账簿吧！',
  });
  assert.equal(out.plot, '');
  assert.equal(out.update, '');
});

test('40. I-10 终局分道、原卡主线或 100 档羁绊礼让期不误触发终局双总闸', () => {
  const mkState = ({ away = false, mainEvent = false, bond100 = false }) => ({
    世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
    关系列表: {
      罗兰: { 在场: !away, 好感度: 70 },
      远方老友: { 在场: false, 好感度: 55 },
      终章同伴: { 在场: true, 好感度: 100, 命定契约: true },
    },
    事件: {
      开启: mainEvent,
      结束: false,
      群像助手: {
        版本: 1,
        活跃: {
          远方老友: {
            类型: '流动',
            地点: '雪松港',
            阶段: 1,
            目标: '采购冬季毛皮',
            现状: '正在询价',
            上次推进日: '复兴纪元488年-4月-18日',
            已获知: true,
          },
        },
      },
      任务情报板: {
        ...(bond100 ? { 羁绊: { 进行中: { 角色: '终章同伴', 档位: 100 } } } : {}),
        剧情: {
          进行中: {
            id: 'arc_9f3a',
            标题: '锈铁港的断徽骑士',
            阶段: '终局',
            分道: away,
            主角: { 姓名: '罗兰' },
          },
        },
      },
    },
  });

  // 1) 终局但分道: true → 不开启双总闸，远方老友照常进入离场到期推进
  assert.match(renderBoth({ statData: mkState({ away: true }), nonSysCount: 6 }).update, /本轮离场到期推进[\s\S]*\* 远方老友（/);
  // 2) 原卡主线进行中 → 剧情自身礼让，不开启终局双总闸
  assert.match(renderBoth({ statData: mkState({ mainEvent: true }), nonSysCount: 6 }).update, /本轮离场到期推进[\s\S]*\* 远方老友（/);
  // 3) 100 档羁绊进行中 → 剧情自身礼让，不开启终局双总闸
  assert.match(renderBoth({ statData: mkState({ bond100: true }), nonSysCount: 6 }).update, /本轮离场到期推进[\s\S]*\* 远方老友（/);
});

test('41. I-10 预留 羁绊/已退场 挂着在场与残留冷却时清池清冷却、无重复 remove 且不锁全队喘息', () => {
  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        '旧友·莱恩': { 在场: true, 好感度: 80, 命定契约: true },
        新同伴: { 在场: true, 好感度: 60, 命定契约: true },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            '旧友·莱恩': {
              类型: '流动',
              地点: '风车镇',
              阶段: 2,
              目标: '重铸断剑',
              现状: '正在淬火',
              上次推进日: '复兴纪元488年-4月-14日',
              已获知: true,
            },
          },
          冷却: {
            '旧友·莱恩': { 日: '复兴纪元488年-4月-16日', 轮: 5 },
          },
        },
        任务情报板: {
          羁绊: {
            已退场: ['旧友'],
          },
        },
      },
    },
    nonSysCount: 12,
  });
  const patches = extractJsonPatches(out.update);
  const removeActivePatches = patches.filter((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/旧友·莱恩');
  const removeCdPatches = patches.filter((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/旧友·莱恩');
  assert.equal(removeActivePatches.length, 1);
  assert.equal(removeCdPatches.length, 1);
  assert.equal(patches.some((p) => p.path.startsWith('/事件/群像助手/冷却') && p.op !== 'remove'), false);

  // 退场角色即使仍挂着在场与残留冷却，也绝不锁死全队喘息，新同伴可正常入池
  const teamNotBlocked = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        '旧友·莱恩': { 在场: true, 好感度: 80, 命定契约: true },
        新同伴: { 在场: true, 好感度: 60, 命定契约: true },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: {
            '旧友·莱恩': { 日: '复兴纪元488年-4月-16日', 轮: 6 },
          },
        },
        任务情报板: {
          羁绊: { 已退场: ['旧友·莱恩'] },
        },
      },
    },
    nonSysCount: 12,
  });
  const teamPatches = extractJsonPatches(teamNotBlocked.update);
  assert.ok(teamPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/新同伴'));
  assert.ok(teamPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/冷却/旧友·莱恩'));
  assert.equal(teamPatches.some((p) => p.path === '/事件/群像助手/活跃/旧友·莱恩'), false);
});

test('42. I-10 杀青防秒吸三级优先：结案消息数防同日二次回锁、无前端当日回退、空值不误算 0 与离场 14 天/无历法 16 消息保护', () => {
  const mkPostClose = ({
    present = true,
    day = '复兴纪元488年-4月-16日',
    nonSysCount = 12,
    completed = [],
    settled = undefined,
  }) => renderBoth({
    statData: {
      世界: { 时间: day, 地点: '风车镇' },
      关系列表: {
        伊芙琳: { 在场: present, 好感度: 75, 命定契约: true, 身份: '巡查官' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: completed,
            ...(settled ? { 已结算间章: settled } : {}),
          },
        },
      },
    },
    nonSysCount,
  }).update;

  // 1) 在场消费 结案消息数：10->14(<6) 静默；10->16(>=6) 即使同日且已结算间章被删也不二次回锁
  assert.equal(mkPostClose({
    present: true,
    nonSysCount: 14,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
  }), '');
  assert.match(mkPostClose({
    present: true,
    nonSysCount: 16,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
  }), /伊芙琳/);

  // 2) "" / null 结案消息数绝不误算 0（应落到已结算间章或当日回退）
  assert.equal(mkPostClose({
    present: true,
    nonSysCount: 14,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: '' }],
    settled: { id: 'arc_1', 至消息数: 18 },
  }), '');
  assert.match(mkPostClose({
    present: true,
    nonSysCount: 20,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: null }],
    settled: { id: 'arc_1', 至消息数: 18 },
  }), /伊芙琳/);

  // 3) 纯世界书无前端（双缺 结案消息数 与 已结算间章）：当日余韵拦截，次日解锁
  assert.equal(mkPostClose({
    present: true,
    day: '复兴纪元488年-4月-16日',
    nonSysCount: 20,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日' }],
  }), '');
  assert.match(mkPostClose({
    present: true,
    day: '复兴纪元488年-4月-17日',
    nonSysCount: 20,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日' }],
  }), /伊芙琳/);

  // 4) 离场 14 天内不秒吸，满 14 天解锁；数组多条按后覆盖前取最后一条
  assert.equal(mkPostClose({
    present: false,
    day: '复兴纪元488年-4月-29日',
    nonSysCount: 30,
    completed: [
      { id: 'arc_old', 标题: '旧篇', 主角名: '伊芙琳', 结案日: '复兴纪元488年-3月-1日', 结案消息数: 2 },
      { id: 'arc_new', 标题: '新篇', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 },
    ],
  }), '');
  assert.match(mkPostClose({
    present: false,
    day: '复兴纪元488年-4月-30日',
    nonSysCount: 30,
    completed: [
      { id: 'arc_old', 标题: '旧篇', 主角名: '伊芙琳', 结案日: '复兴纪元488年-3月-1日', 结案消息数: 2 },
      { id: 'arc_new', 标题: '新篇', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 },
    ],
  }), /伊芙琳/);

  // 5) 无历法/跨纪元离场：靠 结案消息数 补 16 消息防秒吸，满 16 解锁（首 roll 24 与 Swipe 25 均保护，26 解锁）
  assert.equal(mkPostClose({
    present: false,
    day: '混沌无历之日',
    nonSysCount: 24,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
  }), '');
  assert.equal(mkPostClose({
    present: false,
    day: '混沌无历之日',
    nonSysCount: 25,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
  }), '');
  assert.match(mkPostClose({
    present: false,
    day: '混沌无历之日',
    nonSysCount: 26,
    completed: [{ id: 'arc_1', 标题: '白塔钟摆', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
  }), /\* 伊芙琳/);

  // 6) 合法 0 值结案消息数、msgDelta < 0、days < 0 与非法主日期回退别名日期均安全防锁死
  assert.equal(mkPostClose({
    present: true,
    nonSysCount: 4,
    completed: [{ id: 'arc_0', 标题: '序幕', 主角名: '伊芙琳', 结案日: '未知日期', 日期: '复兴纪元488年-4月-16日', 结案消息数: 0 }],
  }), '');
  assert.match(mkPostClose({
    present: true,
    nonSysCount: 6,
    completed: [{ id: 'arc_0', 标题: '序幕', 主角名: '伊芙琳', 结案日: '未知日期', 日期: '复兴纪元488年-4月-16日', 结案消息数: 0 }],
  }), /\* 伊芙琳/);
  // msgDelta < 0（跨档回滚）与 days < 0（时间倒退）绝不锁死新入池
  assert.match(mkPostClose({
    present: false,
    day: '复兴纪元488年-4月-10日',
    nonSysCount: 6,
    completed: [{ id: 'arc_back', 标题: '旧篇', 主角名: '伊芙琳', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 20 }],
  }), /\* 伊芙琳/);
});

test('43. I-10 未安装任务助手或畸形剧情节点静默降级不报错', () => {
  const cases = [
    {},
    { 任务情报板: null },
    { 任务情报板: { 剧情: null, 羁绊: 'bad' } },
    { 任务情报板: { 剧情: { 进行中: [], 待开启: 123, 前兆: 'oops', 已完结: 'bad', 已结算间章: [] } } },
  ];
  for (const ev of cases) {
    const out = renderBoth({
      statData: {
        世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
        关系列表: { 普通熟人: { 在场: false, 好感度: 40, 身份: '店主' } },
        事件: ev,
      },
      nonSysCount: 4,
    });
    assert.match(out.update, /普通熟人/);
  }
});

test('44. I-10 漂移修复：活跃事件链礼让（事件链配置 / qa_event_hooks）不误开 _storyClimaxQuiet', () => {
  const baseData = (qbExtra = {}) => ({
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '白鸦镇' },
    关系列表: {
      剧情主角: { 在场: true, 好感度: 45, 身份: '剑士' },
      远方老友: { 在场: false, 好感度: 60, 身份: '行商' },
    },
    事件: {
      任务情报板: {
        剧情: {
          进行中: { 标题: '孤塔余烬', 阶段: '终局', 分道: false, 主角: { 姓名: '剧情主角' } },
        },
        ...qbExtra,
      },
      群像助手: {
        版本: 1,
        活跃: {
          远方老友: { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '收购盐货', 现状: '已抵达码头', 上次推进日: '复兴纪元488年-4月-16日', 已获知: false },
        },
      },
    },
  });

  // 1) 无事件链礼让：终局同行双总闸真 +0 Token
  const climaxQuiet = renderBoth({ statData: baseData(), nonSysCount: 6 });
  assert.equal(climaxQuiet.plot, '');
  assert.equal(climaxQuiet.update, '');

  // 2) 事件链配置 active + yieldMainBoard: true：不误开终局双总闸，远方到期照常推进
  const yieldBoard = renderBoth({
    statData: baseData({ 事件链配置: { ev_a: { active: true, yieldMainBoard: true } } }),
    nonSysCount: 6,
  });
  assert.match(yieldBoard.update, /远方老友/);

  // 3) qa_event_hooks local 变量 active + story.yield: true（含字符串化 JSON）：不误开终局双总闸
  const yieldLocal = renderBoth({
    statData: baseData(),
    localVars: { qa_event_hooks: JSON.stringify({ ev_b: { active: true, story: { yield: true } } }) },
    nonSysCount: 6,
  });
  assert.match(yieldLocal.update, /远方老友/);

  // 4) active: false 时恢复正常终局双总闸静音
  const inactiveHook = renderBoth({
    statData: baseData({ 事件链配置: { ev_c: { active: false, yieldMainBoard: true, story: { yield: true } } } }),
    nonSysCount: 6,
  });
  assert.equal(inactiveHook.plot, '');
  assert.equal(inactiveHook.update, '');
});
