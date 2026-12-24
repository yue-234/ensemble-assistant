import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderBoth,
  extractJsonPatches,
} from './helpers.mjs';

test('65. I-4 高好感 / 契约 3 & 4 阶 public 来信 + 契约茶会静默消音 + 零字段防复读与瘦身', () => {
  // 1) 非契约高好感（40）离场 3 阶触发 public，纯传闻轮走瘦身协议（不含演进风格、不含茶会避让）
  const friend3 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都·广场' },
      关系列表: { 远方友人: { 在场: false, 好感度: 40, 身份: '铁匠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远方友人: { 类型: '定居', 地点: '雾港', 阶段: 3, 目标: '锻造秘银剑', 现状: '已寻得旧锻炉并试铸初胚', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20, // 玩家第 10 轮
  });
  assert.match(friend3.plot, /远方来信 \/ 口信/);
  assert.match(friend3.plot, /远方友人（所在：雾港｜进展至关键节点｜目标：锻造秘银剑）：已寻得旧锻炉并试铸初胚/);
  assert.doesNotMatch(friend3.plot, /茶会消息/);
  assert.doesNotMatch(friend3.update, /演进风格/);
  assert.doesNotMatch(friend3.update, /茶会消息/);
  const ps3 = extractJsonPatches(friend3.update);
  assert.equal(ps3.length, 2);
  assert.deepEqual(ps3[0], { op: 'replace', path: '/事件/群像助手/活跃/远方友人/已获知', value: true });
  assert.deepEqual(ps3[1], { op: 'insert', path: '/事件/群像助手/上次传闻', value: { 日: '复兴纪元488年-4月-20日', 轮: 10, 人: '远方友人' } });

  // 2) 契约角色 4 阶触发 public：plot 含茶会轻避让，update 含「仅执行第 1 条静默消音、不必刷新全局冷却」
  const contracted4 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇·酒馆' },
      关系列表: { 契约同伴: { 在场: false, 命定契约: true, 好感度: 15, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            契约同伴: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '寻回师门手札', 现状: '已在旧书阁取回完整手札', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(contracted4.plot, /茶会消息播报过该近况/);
  assert.match(contracted4.plot, /契约同伴（所在：霜谷｜已落定｜目标：寻回师门手札）/);
  assert.match(contracted4.update, /如果前文近期已由其他见闻或茶会消息播报过该近况，无论本轮跳过还是简短带过，都只执行第 1 条标记已获知以静默消音，不刷新全局冷却/);
  const psC4 = extractJsonPatches(contracted4.update);
  assert.equal(psC4.length, 2);
  assert.deepEqual(psC4[0], { op: 'replace', path: '/事件/群像助手/活跃/契约同伴/已获知', value: true });
  assert.deepEqual(psC4[1], { op: 'insert', path: '/事件/群像助手/上次传闻', value: { 日: '复兴纪元488年-4月-20日', 轮: 10, 人: '契约同伴' } });

  // 3) 置 已获知: true 后次轮：3 阶不退池不复弹；4 阶异地高权重角色走 I-4 → I-8 续写桥入印记且基准日锚定当日
  const next3 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都·广场' },
      关系列表: { 远方友人: { 在场: false, 好感度: 40, 身份: '铁匠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远方友人: { 类型: '定居', 地点: '雾港', 阶段: 3, 目标: '锻造秘银剑', 现状: '已寻得旧锻炉并试铸初胚', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.equal(next3.plot, '');
  assert.equal(next3.update, '');

  const next4 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇·酒馆' },
      关系列表: { 契约同伴: { 在场: false, 命定契约: true, 好感度: 80, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            契约同伴: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '寻回师门手札', 现状: '已在旧书阁取回完整手札', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  const psNext4 = extractJsonPatches(next4.update);
  assert.ok(psNext4.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/契约同伴'));
  const impNext4 = psNext4.find((p) => p.path === '/事件/群像助手/印记');
  assert.ok(impNext4 && impNext4.value && impNext4.value['契约同伴'], '异地高权重 4 阶已获知退池应触发 I-4 → I-8 续写桥入印记');
  assert.equal(impNext4.value['契约同伴']['日'], '复兴纪元488年-4月-20日');
});

test('66. I-4 负好感宿敌（<= -40）对称隔离：3 阶静默、4 阶仅走 trace 且不限地域、-35 异地留给 I-8', () => {
  // 1) 好感 -45 离场 3 阶：不触发任何传闻
  const rival3 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 宿敌甲: { 在场: false, 好感度: -45, 身份: '佣兵' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            宿敌甲: { 类型: '流动', 地点: '北境·霜谷', 阶段: 3, 目标: '重组旧团', 现状: '正秘密招揽旧部', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(rival3.plot, '');
  assert.equal(rival3.update, '');

  // 2) 好感 -45 离场 4 阶（异地）：触发 trace 零散风声，中性「近况风声」标签，绝不触发 public
  const rival4 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 宿敌甲: { 在场: false, 好感度: -45, 身份: '佣兵' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            宿敌甲: { 类型: '流动', 地点: '北境·霜谷', 阶段: 4, 目标: '重组旧团', 现状: '已拉起人马立誓雪耻', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(rival4.plot, /远方风声 \/ 零散传闻/);
  assert.doesNotMatch(rival4.plot, /远方来信/);
  assert.match(rival4.plot, /宿敌甲（所在：北境·霜谷｜近况风声｜目标：重组旧团）/);

  // 3) -35 异地 4 阶不触发传闻（留给 I-8 冰箱）；同区 -35 4 阶触发中性 trace
  const neg35Far = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '南境·炎港' },
      关系列表: { 翻脸旧友: { 在场: false, 好感度: -35, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            翻脸旧友: { 类型: '流动', 地点: '北境·霜谷', 阶段: 4, 目标: '投奔新主', 现状: '已受封护卫长', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(neg35Far.plot, '');
  assert.equal(neg35Far.update, '');

  const neg35Near = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '北境·冻港' },
      关系列表: { 翻脸旧友: { 在场: false, 好感度: -35, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            翻脸旧友: { 类型: '流动', 地点: '北境·霜谷', 阶段: 4, 目标: '投奔新主', 现状: '已受封护卫长', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(neg35Near.plot, /远方风声 \/ 零散传闻[\s\S]*翻脸旧友（所在：北境·霜谷｜近况风声/);
});

test('67. I-4 低好感保底席同区 trace + 双层大区与单层 国/洲/陆 隔离 + 未知地点防误判', () => {
  const mkLow = (worldLoc, charLoc, stage = 4) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: worldLoc },
      关系列表: { 普通熟人: { 在场: false, 好感度: 15, 身份: '面包师' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            普通熟人: { 类型: '定居', 地点: charLoc, 阶段: stage, 目标: '翻修旧烤炉', 现状: '新烤炉已开张', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });

  // 同主城（正反方向）& 同大区（单层/双层/单复合交叉）4 阶命中 trace
  assert.match(mkLow('风车镇', '风车镇·铁匠铺').plot, /远方风声 \/ 零散传闻[\s\S]*普通熟人/);
  assert.match(mkLow('风车镇·酒馆', '风车镇').plot, /远方风声 \/ 零散传闻[\s\S]*普通熟人/);
  assert.match(mkLow('北境·冻港', '北境·霜谷').plot, /远方风声 \/ 零散传闻[\s\S]*普通熟人/);
  assert.match(mkLow('北境·冻港', '北境').plot, /远方风声 \/ 零散传闻[\s\S]*普通熟人/);
  assert.match(mkLow('帝国·北境·冻港', '帝国·北境·霜谷').plot, /远方风声 \/ 零散传闻[\s\S]*普通熟人/);

  // 低好感 3 阶不触发
  assert.equal(mkLow('风车镇', '风车镇·铁匠铺', 3).plot, '');

  // 双层跨子区 & 2 段式同大陆/同王国绝不误判同区
  assert.equal(mkLow('帝国·南境·炎港', '帝国·北境·霜谷').plot, '');
  assert.equal(mkLow('卡兰大陆·极南热港', '卡兰大陆·极北冰城').plot, '');
  assert.equal(mkLow('艾尔登王国·边城', '艾尔登王国·王都').plot, '');

  // 角色地点为未知地点或空串不误判同区
  assert.equal(mkLow('风车镇', '未知地点').plot, '');
  assert.equal(mkLow('风车镇', '').plot, '');
});

test('68. I-4 排序优先级与单轮 1 人硬上限（4 阶 > 3 阶 → public > trace → 契约 > 高烈度 > 等待久）', () => {
  // 4 阶 public 胜过 4 阶 trace、4 阶宿敌与 3 阶契约 public
  const r1 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        三阶契约: { 在场: false, 命定契约: true, 好感度: 95, 身份: '骑士' },
        四阶宿敌: { 在场: false, 好感度: -80, 身份: '佣兵' },
        四阶同城: { 在场: false, 好感度: 20, 身份: '店主' },
        四阶高好感: { 在场: false, 好感度: 55, 身份: '商人' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            三阶契约: { 类型: '定居', 地点: '王都', 阶段: 3, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
            四阶宿敌: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
            四阶同城: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
            四阶高好感: { 类型: '定居', 地点: '港城', 阶段: 4, 目标: 'G4', 现状: 'S4', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(r1.plot, /四阶高好感/);
  assert.doesNotMatch(r1.plot, /三阶契约|四阶宿敌|四阶同城/);
  assert.equal(extractJsonPatches(r1.update).length, 2);

  // 同为 4 阶 trace 时，高烈度宿敌胜过低好感同城
  const r2 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        四阶同城: { 在场: false, 好感度: 20, 身份: '店主' },
        四阶宿敌: { 在场: false, 好感度: -60, 身份: '佣兵' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            四阶同城: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
            四阶宿敌: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(r2.plot, /四阶宿敌/);
  assert.doesNotMatch(r2.plot, /四阶同城/);
});

test('69. I-4 全局双轨冷却（5 天 && 4 轮 / 无历法 15 轮 / 回退 / 双 null / 畸形自愈）', () => {
  const mkCd = ({ day = '复兴纪元488年-4月-21日', nonSysCount = 28, lastRumor }) => {
    const ea = {
      版本: 1,
      活跃: {
        远方老友: { 类型: '定居', 地点: '雾港', 阶段: 4, 目标: '修船', 现状: '已修妥', 上次推进日: '复兴纪元488年-4月-20日', 上次推进轮: 12, 已获知: false },
      },
    };
    if (lastRumor !== undefined) ea['上次传闻'] = lastRumor;
    return renderBoth({
      statData: {
        世界: { 时间: day, 地点: '王都' },
        关系列表: { 远方老友: { 在场: false, 好感度: 60, 身份: '船匠' } },
        事件: { 群像助手: ea },
      },
      nonSysCount,
    });
  };

  // 1) 满 5 天但仅 3 轮（14 - 11 = 3 < 4）仍拦
  assert.equal(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-16日', 轮: 11 } }).plot, '');
  // 2) 满 6 轮但仅 4 天（21 - 17 = 4 < 5）仍拦
  assert.equal(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-17日', 轮: 8 } }).plot, '');
  // 3) 双达标（5 天且 4 轮）：放行且 op: replace
  const okDual = mkCd({ lastRumor: { 日: '复兴纪元488年-4月-16日', 轮: 10 } });
  assert.match(okDual.plot, /远方老友/);
  const psDual = extractJsonPatches(okDual.update);
  assert.deepEqual(psDual[1], { op: 'replace', path: '/事件/群像助手/上次传闻', value: { 日: '复兴纪元488年-4月-21日', 轮: 14, 人: '远方老友' } });

  // 4) 无历法：14 轮拦、15 轮放行
  assert.equal(mkCd({ day: '混沌无历之日', nonSysCount: 30, lastRumor: { 日: '', 轮: 1 } }).plot, ''); // 15 - 1 = 14 < 15
  assert.match(mkCd({ day: '混沌无历之日', nonSysCount: 32, lastRumor: { 日: '', 轮: 1 } }).plot, /远方老友/); // 16 - 1 = 15

  // 5) 历法回退：14 轮拦、15 轮放行
  assert.equal(mkCd({ day: '复兴纪元488年-4月-10日', nonSysCount: 30, lastRumor: { 日: '复兴纪元488年-4月-20日', 轮: 1 } }).plot, '');
  assert.match(mkCd({ day: '复兴纪元488年-4月-10日', nonSysCount: 32, lastRumor: { 日: '复兴纪元488年-4月-20日', 轮: 1 } }).plot, /远方老友/);

  // 6) 半轨与删楼边界：有日无轮（或删楼 _turnIndex < 轮）按 5 天判；无日有轮按 15 轮判；显式 null / 双 null 不死锁放行
  assert.equal(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-17日', 轮: null } }).plot, ''); // 4 天 < 5 拦
  assert.match(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-16日', 轮: null } }).plot, /远方老友/); // 5 天放
  assert.equal(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-17日', 轮: 999 } }).plot, ''); // 删楼回退按天数 4 < 5 拦
  assert.match(mkCd({ lastRumor: { 日: '复兴纪元488年-4月-16日', 轮: 999 } }).plot, /远方老友/); // 删楼回退按天数 5 放
  assert.equal(mkCd({ nonSysCount: 30, lastRumor: { 日: null, 轮: 1 } }).plot, ''); // 无日有轮 14 < 15 拦
  assert.match(mkCd({ nonSysCount: 32, lastRumor: { 日: null, 轮: 1 } }).plot, /远方老友/); // 无日有轮 15 放
  assert.match(mkCd({ day: '混沌无历之日', nonSysCount: 30, lastRumor: { 日: '', 轮: 999 } }).plot, /远方老友/); // 无历法删楼不死锁放行
  assert.match(mkCd({ day: '混沌无历之日', nonSysCount: 30, lastRumor: { 日: '', 轮: '' } }).plot, /远方老友/);
  const brokenOut = mkCd({ lastRumor: 'broken' });
  assert.match(brokenOut.plot, /远方老友/);
  assert.equal(extractJsonPatches(brokenOut.update)[1].op, 'replace');
});

test('70. I-4 信息隔绝双锁全矩阵（据点白名单 + 密室/废墟硬拦截 + 括号备注与复合地名中心词靠右判定）', () => {
  const checkLoc = (worldLoc) => renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: worldLoc },
      关系列表: { 远方友人: { 在场: false, 好感度: 60, 身份: '铁匠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远方友人: { 类型: '定居', 地点: '雾港', 阶段: 4, 目标: '锻剑', 现状: '已锻成', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });

  // 必须拦截：私密、地牢、废墟、野外、括号备注野外、城外密林、陌生无据点词高危探索区、空地点
  const blockedLocs = [
    '王都·旅店卧室',
    '风车镇·地下密室',
    '风车镇·北侧密林',
    '风车镇·北侧密林（雨夜）',
    '风车镇·城外密林',
    '无尽树海（深处）',
    '王都·郊外废墟',
    '古城遗迹',
    '黑森林荒村',
    '巨龙巢穴',
    '暗影沼地',
    '血色高塔',
    '喀尔巴阡',
    '神国',
    '向日葵之居',
    '遥远的幻梦境',
    '阿斯塔利亚大陆中东部-奥古斯提姆帝国-驰原省-红叶镇-商业区旁-梦境神爱梅斯教堂-礼拜堂净水池旁（梦境）',
    '埋骨圣所',
    '臭鱼窝',
    '骸响之都',
    '古代机关',
    '',
    '未知地点',
  ];
  for (const loc of blockedLocs) {
    const out = checkLoc(loc);
    assert.equal(out.plot, '', `预期拦截地点「${loc}」的 plot`);
    assert.equal(out.update, '', `预期拦截地点「${loc}」的 update`);
  }

  // 必须放行：有人烟据点、带括号时间备注据点、森林营地、无尽树海前哨站、裂隙营地、官方无后缀都市、含神明头衔的城镇教堂
  const allowedLocs = [
    '王都',
    '风车镇·酒馆',
    '风车镇（夜晚）',
    '银松镇·旅店大厅',
    '无尽树海·前哨站',
    '无尽树海（临时营地）',
    '森林营地',
    '裂隙营地',
    '温德姆庄园',
    '卢泰西亚',
    '梵尼亚',
    '阿斯塔利亚大陆中东部-奥古斯提姆帝国-驰原省-红叶镇-商业区旁-梦境神爱梅斯教堂-礼拜堂净水池旁',
  ];
  for (const loc of allowedLocs) {
    const out = checkLoc(loc);
    assert.match(out.plot, /远方来信[\s\S]*远方友人/, `预期放行据点「${loc}」`);
  }
});

test('71. I-4 前台焦点互斥与总闸礼让全矩阵（普通轻基调可共存，其余高优焦点全互斥）', () => {
  const baseStat = (extra = {}) => ({
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇·广场' },
    关系列表: {
      远方友人: { 在场: false, 好感度: 60, 身份: '铁匠' },
      ...(extra.rels || {}),
    },
    主角: extra.player || {},
    事件: {
      ...(extra.ev || {}),
      群像助手: {
        版本: 1,
        活跃: {
          远方友人: { 类型: '定居', 地点: '雾港', 阶段: 4, 目标: '锻剑', 现状: '已锻成', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          ...(extra.active || {}),
        },
        ...(extra.ea || {}),
      },
    },
  });

  // 1) 战斗态、终局高潮态、原卡主线、100 档羁绊
  assert.doesNotMatch(renderBoth({ statData: baseStat({ player: { 状态效果: { 戒备: { 剩余时间: '直至战斗结束' } } } }), nonSysCount: 20 }).plot, /远方来信/);
  assert.doesNotMatch(renderBoth({ statData: baseStat({ rels: { 剧情角: { 在场: true } }, ev: { 任务情报板: { 剧情: { 进行中: { 标题: '终幕', 阶段: '终局', 分道: false, 主角: { 姓名: '剧情角' } } } } } }), nonSysCount: 20 }).plot, /远方来信/);
  assert.doesNotMatch(renderBoth({ statData: baseStat({ ev: { 开启: true, 结束: false } }), nonSysCount: 20 }).plot, /远方来信/);
  assert.doesNotMatch(renderBoth({ statData: baseStat({ rels: { 羁绊角: { 在场: true } }, ev: { 任务情报板: { 羁绊: { 进行中: { 角色: '羁绊角', 档位: 100 } } } } }), nonSysCount: 20 }).plot, /远方来信/);

  // 2) 存在 _revealList、_unfreezeList、_showPostCombatBreather、_showPresentGoalBeat
  assert.doesNotMatch(renderBoth({
    statData: baseStat({
      rels: { 重逢角: { 在场: true, 好感度: 50 } },
      active: { 重逢角: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false } },
    }),
    nonSysCount: 20,
  }).plot, /远方来信/);

  assert.doesNotMatch(renderBoth({
    statData: baseStat({
      rels: { 冰封角: { 在场: true, 命定契约: true, 好感度: 80 } },
      ea: { 印记: { 冰封角: { 事: '旧事', 向: '旧向', 日: '复兴纪元488年-3月-1日' } } },
    }),
    nonSysCount: 20,
  }).plot, /远方来信/);

  assert.doesNotMatch(renderBoth({
    statData: baseStat({ rels: { 队友: { 在场: true } } }),
    nonSysCount: 20,
    lastAiMes: '战斗胜利 {战斗结算}',
  }).plot, /远方来信/);

  // 节拍轮且有在场挂念（turnIndex=1 -> beatSlot=0 -> showPresentGoalBeat=true）：压制传闻
  assert.doesNotMatch(renderBoth({
    statData: baseStat({
      rels: { 挂念队友: { 在场: true, 好感度: 60 } },
      active: { 挂念队友: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '修剑', 现状: '找矿', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 1, 已获知: true } },
    }),
    nonSysCount: 2,
  }).plot, /远方来信/);

  // 3) 重载更新轮（推进>=2 且退池>=1）：压制传闻
  assert.doesNotMatch(renderBoth({
    statData: baseStat({
      rels: {
        推甲: { 在场: false },
        推乙: { 在场: false },
        退丙: { 在场: false },
      },
      active: {
        推甲: { 类型: '流动', 地点: '甲城', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-10日', 上次推进轮: 1, 已获知: true },
        推乙: { 类型: '流动', 地点: '乙城', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-10日', 上次推进轮: 1, 已获知: true },
        退丙: { 类型: '流动', 地点: '丙城', 阶段: 4, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: true },
      },
    }),
    nonSysCount: 20,
  }).plot, /远方来信/);

  // 4) 普通 _showAmbientBeat 轮（turnIndex=4 -> beatSlot=1 非挂念轮）可与传闻自然共存
  const coexist = renderBoth({
    statData: baseStat({ rels: { 闲聊队友: { 在场: true, 好感度: 50 } } }),
    nonSysCount: 8, // 玩家第 4 轮：ambientBeat 亮、presentGoalBeat 不亮
  });
  assert.match(coexist.plot, /群像基调/);
  assert.match(coexist.plot, /远方来信[\s\S]*远方友人/);
});

test('72. I-4 防同轮推进 & 满 7 席 tier3 腾挪 Patch 冲突', () => {
  // 1) 离场 3 阶高好感本轮正推进 3 → 4：严禁同轮触发传闻
  const advOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 推进老友: { 在场: false, 好感度: 70, 身份: '行商' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            推进老友: { 类型: '流动', 地点: '雾港', 阶段: 3, 目标: '运盐货', 现状: '即将靠港', 上次推进日: '复兴纪元488年-4月-16日', 上次推进轮: 1, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(advOut.update, /本轮离场到期推进[\s\S]*推进老友/);
  assert.doesNotMatch(advOut.plot, /远方来信/);
  assert.doesNotMatch(advOut.update, /远方传闻/);

  // 2) 满 8 席常规软上限 tier3 腾挪移除未超期 4 阶未获知高好感角色：因已置 retiring=true，绝不同轮发传闻 replace .../已获知
  const rels = { 新在场队友: { 在场: true, 命定契约: true, 好感度: 70, 身份: '法师' } };
  const active = {};
  for (let i = 1; i <= 8; i += 1) {
    const k = `离场角${i}`;
    rels[k] = { 在场: false, 命定契约: i <= 7, 好感度: 50 + i, 身份: '冒险者' };
    active[k] = {
      类型: '定居',
      地点: '远城',
      阶段: i === 8 ? 4 : 2,
      目标: `推进事务${i}`,
      现状: '正常推进中',
      上次推进日: '复兴纪元488年-4月-19日',
      上次推进轮: 9,
      已获知: i !== 8,
    };
  }
  const evictOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: rels,
      事件: { 群像助手: { 版本: 1, 活跃: active } },
    },
    nonSysCount: 20,
  });
  const ps = extractJsonPatches(evictOut.update);
  assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/离场角8'));
  assert.ok(!ps.some((p) => p.path === '/事件/群像助手/活跃/离场角8/已获知'));
  assert.doesNotMatch(evictOut.plot, /远方来信/);

  // 3) 满 8 席腾挪移除离场角8 的同时，池内另一未腾挪的高好感 4 阶角色正常触发传闻（三 Patch 零冲突共存）
  const activeCoexist = { ...active };
  activeCoexist['离场角1'] = {
    类型: '定居',
    地点: '远城',
    阶段: 4,
    目标: '推进事务1',
    现状: '已办妥事务1',
    上次推进日: '复兴纪元488年-4月-19日',
    上次推进轮: 9,
    已获知: false,
  };
  const coexistOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: rels,
      事件: { 群像助手: { 版本: 1, 活跃: activeCoexist } },
    },
    nonSysCount: 20,
  });
  const psCo = extractJsonPatches(coexistOut.update);
  assert.ok(psCo.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/离场角8'));
  assert.ok(psCo.some((p) => p.op === 'replace' && p.path === '/事件/群像助手/活跃/离场角1/已获知' && p.value === true));
  assert.ok(psCo.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/上次传闻'));
  assert.ok(!psCo.some((p) => p.path === '/事件/群像助手/活跃/离场角8/已获知'));
});

test('73. I-4 特殊字符角色名 RFC 6901 转义 & 合法 JSON Patch 校验', () => {
  const spName = '艾拉/影~01"\\test';
  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都·酒馆' },
      关系列表: { [spName]: { 在场: false, 好感度: 65, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            [spName]: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: '找回徽章', 现状: '已找回徽章', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const ps = extractJsonPatches(out.update);
  assert.equal(ps.length, 2);
  assert.equal(ps[0].op, 'replace');
  assert.equal(ps[0].path, '/事件/群像助手/活跃/艾拉~1影~001"\\test/已获知');
  assert.equal(ps[0].value, true);
  assert.equal(ps[1].path, '/事件/群像助手/上次传闻');
});

test('74. I-4 模板零具象举例红线与上游命名空间隔离守护', () => {
  const outPub = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 远方友人: { 在场: false, 命定契约: true, 好感度: 80, 身份: '骑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            远方友人: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '立碑', 现状: '已立碑', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const outTrace = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 本地熟人: { 在场: false, 好感度: 15, 身份: '店主' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            本地熟人: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: '修招牌', 现状: '已修妥', 上次推进日: '复兴纪元488年-4月-19日', 上次推进轮: 9, 已获知: false },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  for (const text of [outPub.plot, outPub.update, outTrace.plot, outTrace.update]) {
    assert.doesNotMatch(text, /东门|进面粉|失火|封城|公开暴动|喝茶/);
    assert.doesNotMatch(text, /\/事件\/任务情报板|<任务情报板>|任务情报板变量更新协议|任务情报板当前状态|yue-234\/quest-assistant/);
  }
});
