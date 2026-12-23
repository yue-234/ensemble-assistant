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

  // 2) 触发轮（未设配置 vs 全默认配置）：除了 /配置 保护短语外，其余 Patch 与调度决策完全一致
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
  assert.equal(
    withDefaultCfg.update.replace('，且严禁修改、删除或覆写 `/事件/群像助手/配置`', ''),
    base.update,
  );
  assert.deepEqual(extractJsonPatches(withDefaultCfg.update), extractJsonPatches(base.update));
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
        其他退池者: { 在场: true, 好感度: 50, 身份: '商贩' },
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

  // 4) 上游礼让高于锁定：锁定角色命中剧情进行中（upstreamRelease）时严守礼让不入池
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

test('92. 屏蔽高于锁定与预约：跳过入池/预约/锁定续演/推进/展露/传闻/印记解冻与归档，但不阻断异常池内自然退池', () => {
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

  // 2) 异常存档中已在活跃池且被屏蔽：不触发传闻（含 3 阶高好感真传闻候补）/到期推进/重逢展露
  const blockedSilent = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        屏蔽池内: { 在场: false, 命定契约: true, 好感度: 90, 身份: '骑士' },
        屏蔽传闻角: { 在场: false, 命定契约: true, 好感度: 95, 身份: '学者' },
        屏蔽在场: { 在场: true, 好感度: 60, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            屏蔽池内: mkRec({ 地点: '港城', 阶段: 2, 已获知: false, 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
            屏蔽传闻角: mkRec({ 地点: '王都', 阶段: 3, 已获知: false, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
            屏蔽在场: mkRec({ 地点: '风车镇', 阶段: 2, 已获知: false, 上次推进日: '复兴纪元488年-5月-18日', 上次推进轮: 8 }),
          },
          配置: { 屏蔽: ['屏蔽池内', '屏蔽传闻角', '屏蔽在场'] },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(blockedSilent.plot, '');
  assert.equal(blockedSilent.update, '');

  // 3) 异常池内被屏蔽角色 4 阶超期退池：正常移除活跃槽，但不写入 /印记
  const blockedRetire = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        屏蔽池内: { 在场: false, 命定契约: true, 好感度: 80, 身份: '骑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            屏蔽池内: mkRec({ 地点: '港城', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-4月-10日', 上次推进轮: 2 }),
          },
          配置: { 屏蔽: ['屏蔽池内'] },
        },
      },
    },
    nonSysCount: 20,
  });
  const brPs = extractJsonPatches(blockedRetire.update);
  assert.ok(brPs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/屏蔽池内'));
  assert.ok(!brPs.some((p) => p.path.startsWith('/事件/群像助手/印记')));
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
    nonSysCount: 22,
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

  // 4) 预约第 1 顺位命中畸形退池 + 第 2 顺位跨轨切远征：不提前 break，避免第 2 顺位并发推进与整块 replace 双写
  const dirtyFirstSwitch = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        畸形角: { 在场: false, 好感度: 50, 身份: '镇民' },
        次顺位切轨: { 在场: false, 好感度: 50, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            畸形角: null,
            次顺位切轨: mkRec({ 类型: '定居', 地点: '港城', 阶段: 2, 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
          },
          配置: { 预约: { 畸形角: '常规', 次顺位切轨: '远征' } },
        },
      },
    },
    nonSysCount: 20,
  });
  const dfPs = extractJsonPatches(dirtyFirstSwitch.update);
  assert.ok(dfPs.some((p) => p.op === 'replace' && p.path === '/事件/群像助手/活跃/次顺位切轨' && p.value['类型'] === '远征'));
  assert.doesNotMatch(dirtyFirstSwitch.update, /本轮离场到期推进/);

  // 5) 在场远征角色反向切轨常规：节拍轮不同步且前台不并发旧目标的「在场角色手头挂念」
  const reverseSwitch = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        归队远征: { 在场: true, 好感度: 70, 身份: '骑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            归队远征: mkRec({ 类型: '远征', 地点: '风车镇', 阶段: 2, 已获知: true, 上次推进日: '复兴纪元488年-5月-19日', 上次推进轮: 9 }),
          },
          配置: { 预约: { 归队远征: '常规' } },
        },
      },
    },
    nonSysCount: 2, // _turnIndex = 1, _beatSlot = 0 命中挂念节拍
  });
  assert.doesNotMatch(reverseSwitch.plot, /在场角色手头挂念/);
  assert.doesNotMatch(reverseSwitch.update, /在场目标按需同步/);
  const revPs = extractJsonPatches(reverseSwitch.update);
  assert.ok(revPs.some((p) => p.op === 'replace' && p.path === '/事件/群像助手/活跃/归队远征'));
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
  assert.match(penOut.update, /临别结果：辞去卫队长一职；后续方向：赴北境查旧案/);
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

  // 2) 在场 2 席已满时，被锁定的在场带印记故人无法入池，必须正常放行久别重逢演化（防卡死）
  const fullPresentUnfreeze = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 50, 身份: '剑士' },
        在场2: { 在场: true, 好感度: 50, 身份: '法师' },
        重逢锁定故人: { 在场: true, 好感度: 80, 身份: '骑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场1: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
            在场2: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
          },
          印记: { 重逢锁定故人: { 事: '辞官远游', 向: '寻访古塔', 日: '复兴纪元488年-4月-1日' } },
          配置: { 锁定: ['重逢锁定故人'] },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.match(fullPresentUnfreeze.plot, /久别重逢演化[\s\S]*重逢锁定故人/);

  // 3) 在场带印记角色同时配置 锁定 + 预约: 远征：预约因在场跳过后回落锁定常规入池，绝不并发久别演化与重复 remove 印记
  const lockAndPresentExp = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        双配故人: { 在场: true, 好感度: 75, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 双配故人: { 事: '完成护送任务', 向: '筹备北境行囊', 日: '复兴纪元488年-4月-1日' } },
          配置: { 锁定: ['双配故人'], 预约: { 双配故人: '远征' } },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.doesNotMatch(lockAndPresentExp.plot, /久别重逢演化/);
  assert.match(lockAndPresentExp.update, /临别结果：完成护送任务；后续方向：筹备北境行囊/);
  const lpPs = extractJsonPatches(lockAndPresentExp.update);
  assert.ok(lpPs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/双配故人'));
  assert.equal(lpPs.filter((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/双配故人').length, 1);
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
  assert.match(sameDayAdv.update, /\* 催更角（定居｜地点：港城｜阶段 1 → 2｜[^）]*手动推进｜同日局部尺度推进一格/);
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

  // 3) 历史 2 条已失效推进键不挤占上限（第 3 条新鲜推进正常触发），且删楼/回档 reqTurn >= _turnIndex 不重复推进
  const staleNotBlocking = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
      关系列表: {
        已失效甲: { 在场: false, 好感度: 40, 身份: '药师' },
        已失效乙: { 在场: false, 好感度: 40, 身份: '铁匠' },
        回档角: { 在场: false, 好感度: 40, 身份: '诗人' },
        新鲜角: { 在场: false, 好感度: 40, 身份: '学者' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            已失效甲: mkRec({ 地点: '港城', 阶段: 2, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 11 }),
            已失效乙: mkRec({ 地点: '王都', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 10 }),
            回档角: mkRec({ 地点: '雪原', 阶段: 1, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5 }),
            新鲜角: mkRec({ 地点: '海湾', 阶段: 1, 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 10 }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-10日', 轮: 10 },
          配置: { 推进: { 已失效甲: 10, 已失效乙: 10, 回档角: 50, 新鲜角: 10 } },
        },
      },
    },
    nonSysCount: 24, // _turnIndex = 12，回档角 reqTurn(50) >= 12 必须忽略
  });
  assert.match(staleNotBlocking.update, /\* 新鲜角（[^）]*手动推进/);
  assert.doesNotMatch(staleNotBlocking.update, /\* 回档角（/);
  assert.doesNotMatch(staleNotBlocking.update, /\* 已失效甲（/);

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

  // 1b) 远征上限 2 且已占 1 远征（remainingExpSlots === 1）+ 有剧情主角待位：常规核心走常规席，不升级抢占预留给剧情主角的最后 1 个远征席
  const keepLastExpSlot = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        在场伴: { 在场: true, 好感度: 50, 身份: '骑士' },
        已远征者: { 在场: false, 命定契约: true, 好感度: 80, 身份: '游侠' },
        常规核心: { 在场: false, 命定契约: true, 好感度: 95, 身份: '法师' },
        剧情主角: { 在场: false, 好感度: 25, 身份: '剑士' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_s2', 标题: '南境余声', 主角名: '剧情主角', 季数: 1, 结局: '独自南下', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 2 },
            ],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            在场伴: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
            已远征者: mkRec({ 类型: '远征', 地点: '雪原', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10 }),
          },
          配置: { 远征上限: 2 },
        },
      },
    },
    nonSysCount: 24,
  });
  const klPs = extractJsonPatches(keepLastExpSlot.update);
  assert.ok(klPs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/常规核心' && p.value['类型'] !== '远征'));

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
    nonSysCount: 22,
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
        高好感竞争者: { 在场: true, 命定契约: true, 好感度: 95, 身份: '圣女' },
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

  // 2) 冷启动仅含 /配置 与 /印记、无新入池（主事件进行中），由久别演化触发时照常补建 /版本 且保护 /配置
  const coldUnfreezeOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        重逢故人: { 在场: true, 好感度: 80, 身份: '骑士' },
      },
      事件: {
        主线事件: { 进行中: true },
        群像助手: {
          印记: { 重逢故人: { 事: '完成历练', 向: '重返故地', 日: '复兴纪元488年-4月-1日' } },
          配置: { 远征上限: 2 },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.match(coldUnfreezeOnly.update, /严禁修改、删除或覆写 `\/事件\/群像助手\/配置`/);
  const cuPs = extractJsonPatches(coldUnfreezeOnly.update);
  assert.ok(cuPs.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/版本' && p.value === 1));
  assert.ok(cuPs.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/重逢故人'));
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
      imprints[k] = { 事: `事${i}`, 向: `向${i}`, 日: i === count ? '复兴纪元488年-1月-01日' : `复兴纪元488年-3月-${String((i % 25) + 2).padStart(2, '0')}日` };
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

  const unfreezeOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: { 疏离解冻角: { 在场: true, 好感度: -40, 身份: '旧敌' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 疏离解冻角: { 事: '自立佣兵团', 向: '北上扩张', 日: '复兴纪元488年-4月-1日' } },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.match(unfreezeOnly.plot, /久别重逢演化[\s\S]*表达分寸应贴合双方亲疏与立场[\s\S]*不突兀主动向 <user> 汇报近况/);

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
