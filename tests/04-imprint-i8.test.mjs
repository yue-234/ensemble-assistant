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

test('45. I-8 本地印记入柜三层门槛与 !known 护栏（排除已获知、低烈度、满7腾挪与 upstreamRelease）', () => {
  // 1) 契约 / 强正好感 / 强负好感（|affection| >= 30）离场 4 阶未获知超期 → 入柜且日严格继承上次推进日
  // 低好感非契约（20）、已获知退池（known: true）、upstreamRelease 均不入柜
  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        契约游侠: { 在场: false, 命定契约: true, 好感度: 10, 身份: '游侠' },
        翻脸宿敌: { 在场: false, 好感度: -35, 身份: '雇佣兵' },
        低感街坊: { 在场: false, 好感度: 20, 身份: '面包师' },
        已获知老友: { 在场: false, 好感度: 80, 身份: '铁匠' },
        转入主戏者: { 在场: false, 好感度: 70, 身份: '骑士' },
        旧存印记: { 在场: false, 好感度: 55, 身份: '书商' },
      },
      事件: {
        任务情报板: {
          剧情: { 进行中: { 标题: '骑士远征', 阶段: '起势', 主角: { 姓名: '转入主戏者' } } },
        },
        群像助手: {
          版本: 1,
          活跃: {
            契约游侠: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '寻回祖传长弓', 现状: '已找回长弓准备赴北境', 上次推进日: '复兴纪元488年-4月-20日', 已获知: false },
            翻脸宿敌: { 类型: '流动', 地点: '黑市', 阶段: 4, 目标: '重组旧佣兵团', 现状: '已拉起人马立誓雪耻', 上次推进日: '复兴纪元488年-4月-25日', 已获知: false },
            低感街坊: { 类型: '流动', 地点: '风车镇', 阶段: 4, 目标: '修好旧烤炉', 现状: '新烤炉已投入使用', 上次推进日: '复兴纪元488年-5月-1日', 已获知: false },
            已获知老友: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: '锻造礼剑', 现状: '已当面交付礼剑', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
            转入主戏者: { 类型: '流动', 地点: '王都', 阶段: 4, 目标: '赴试炼场', 现状: '已抵达王都', 上次推进日: '复兴纪元488年-4月-20日', 已获知: false },
          },
          印记: {
            旧存印记: { 事: '买下旧书肆', 向: '筹建抄书工坊', 日: '复兴纪元488年-4月-1日' },
          },
        },
      },
    },
    nonSysCount: 6,
  });
  const patches = extractJsonPatches(out.update);
  // 验证正常退池活跃键均已生成 remove
  assert.ok(patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/契约游侠'));
  assert.ok(patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/翻脸宿敌'));
  assert.ok(patches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/转入主戏者'));
  const impPatches = patches.filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.equal(impPatches.length, 2);
  const byPath = Object.fromEntries(impPatches.map((p) => [p.path, p]));
  assert.equal(byPath['/事件/群像助手/印记/契约游侠'].op, 'insert');
  assert.equal(byPath['/事件/群像助手/印记/契约游侠'].value['日'], '复兴纪元488年-4月-20日');
  assert.equal(typeof byPath['/事件/群像助手/印记/契约游侠'].value['事'], 'string');
  assert.equal(typeof byPath['/事件/群像助手/印记/契约游侠'].value['向'], 'string');
  assert.equal(byPath['/事件/群像助手/印记/翻脸宿敌'].op, 'insert');
  assert.equal(byPath['/事件/群像助手/印记/翻脸宿敌'].value['日'], '复兴纪元488年-4月-25日');
  assert.equal(typeof byPath['/事件/群像助手/印记/翻脸宿敌'].value['事'], 'string');
  assert.equal(typeof byPath['/事件/群像助手/印记/翻脸宿敌'].value['向'], 'string');
  assert.equal(byPath['/事件/群像助手/印记/低感街坊'], undefined);
  assert.equal(byPath['/事件/群像助手/印记/已获知老友'], undefined);
  assert.equal(byPath['/事件/群像助手/印记/转入主戏者'], undefined);

  // 1.5) 特殊字符（/ 与 ~）角色名 RFC6901 指针转义 + 异常存档已有同名旧印记时走 replace 且不同轮发冲突 remove
  const specialName = '米娅/影~01';
  const specialOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        [specialName]: { 在场: false, 命定契约: true, 好感度: 55, 身份: '游侠' },
        保留旧印记: { 在场: false, 好感度: 50, 身份: '学者' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            [specialName]: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '寻秘典', 现状: '已得秘典', 上次推进日: '复兴纪元488年-4月-20日', 已获知: false },
          },
          印记: {
            [specialName]: { 事: '更早旧事', 向: '更早旧向', 日: '复兴纪元488年-2月-1日' },
            保留旧印记: { 事: '抄录典籍', 向: '南行游学', 日: '复兴纪元488年-3月-1日' },
          },
        },
      },
    },
    nonSysCount: 6,
  });
  const spPatches = extractJsonPatches(specialOut.update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.equal(spPatches.length, 1);
  assert.equal(spPatches[0].op, 'replace');
  assert.equal(spPatches[0].path, '/事件/群像助手/印记/米娅~1影~001');
  assert.equal(spPatches[0].value['日'], '复兴纪元488年-4月-20日');

  // 2) 满 8 席常规软上限 tier3 腾挪（4 阶未超期被腾位）绝不写入印记
  const rels = { 新在场队友: { 在场: true, 命定契约: true, 好感度: 60, 身份: '法师' } };
  const active = {};
  for (let i = 1; i <= 8; i += 1) {
    const k = `离场角${i}`;
    rels[k] = { 在场: false, 命定契约: i <= 7, 好感度: 40 + i, 身份: '冒险者' };
    active[k] = {
      类型: '定居',
      地点: '远城',
      阶段: i === 8 ? 4 : 2,
      目标: `推进事务${i}`,
      现状: '正常推进中',
      上次推进日: '复兴纪元488年-5月-18日',
      已获知: false,
    };
  }
  const evictOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: rels,
      事件: { 群像助手: { 版本: 1, 活跃: active } },
    },
    nonSysCount: 6,
  });
  const evictPatches = extractJsonPatches(evictOut.update);
  assert.ok(evictPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/离场角8'));
  assert.ok(!evictPatches.some((p) => p.path.startsWith('/事件/群像助手/印记')));
});

test('46. I-8 本地印记首次建键限流（!_hasImprintObj）与畸形重建', () => {
  const mk = (imprintProp) => {
    const ea = {
      版本: 1,
      活跃: {
        高优甲: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '寻古籍', 现状: '已得古籍', 上次推进日: '复兴纪元488年-4月-10日', 已获知: false },
        次优乙: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: '造商船', 现状: '龙骨落成', 上次推进日: '复兴纪元488年-4月-12日', 已获知: false },
      },
    };
    if (imprintProp !== undefined) ea['印记'] = imprintProp;
    return renderBoth({
      statData: {
        世界: { 时间: '复兴纪元488年-5月-10日', 地点: '风车镇' },
        关系列表: {
          高优甲: { 在场: false, 命定契约: true, 好感度: 50, 身份: '学者' },
          次优乙: { 在场: false, 好感度: 60, 身份: '船匠' },
        },
        事件: { 群像助手: ea },
      },
      nonSysCount: 6,
    });
  };

  // 缺失 印记：单轮仅放行最高优 1 人，单条 insert /事件/群像助手/印记
  const pInit = extractJsonPatches(mk(undefined).update).filter((p) => p.path.startsWith('/事件/群像助手/印记'));
  assert.equal(pInit.length, 1);
  assert.equal(pInit[0].op, 'insert');
  assert.equal(pInit[0].path, '/事件/群像助手/印记');
  assert.deepEqual(Object.keys(pInit[0].value), ['高优甲']);
  assert.equal(pInit[0].value['高优甲']['日'], '复兴纪元488年-4月-10日');

  // 畸形 印记: null：用 replace 重建且不同时发冲突 remove
  const pMalformed = extractJsonPatches(mk(null).update).filter((p) => p.path.startsWith('/事件/群像助手/印记'));
  assert.equal(pMalformed.length, 1);
  assert.equal(pMalformed[0].op, 'replace');
  assert.equal(pMalformed[0].path, '/事件/群像助手/印记');
  assert.deepEqual(Object.keys(pMalformed[0].value), ['高优甲']);
});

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
      // 印记1~98 契约或高好感；印记99 非契约好感 35 日 4月25日；印记100 非契约好感 35 日 1月01日（最旧低优先应被淘汰）
      rels[k] = {
        在场: false,
        命定契约: i <= 50,
        好感度: i >= 99 ? 35 : 50 + (i % 40),
        身份: '旅人',
      };
      const mo = 1 + Math.floor((i - 1) / 25);
      const dy = 2 + ((i - 1) % 25);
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

test('48. I-8 本地印记冻结屏蔽入池 + 重逢 4 档抽象 spanHint + 前台 2 人共享上限与战斗静默', () => {
  // 1) 离场在印记中：屏蔽普通入池且无事轮真 +0 Token
  const frozenOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: { 冰封故人: { 在场: false, 命定契约: true, 好感度: 90, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 冰封故人: { 事: '辞去卫队长一职', 向: '赴北境寻师门遗录', 日: '复兴纪元488年-4月-20日' } },
        },
      },
    },
    nonSysCount: 6,
  });
  assert.equal(frozenOut.plot, '');
  assert.equal(frozenOut.update, '');

  // 2) 4 档时间尺度 spanHint（<=20 / <=180 / >180 / null或倒退）
  const checkSpan = (curDay, freezeDay, expectRe) => {
    const res = renderBoth({
      statData: {
        世界: { 时间: curDay, 地点: '风车镇' },
        关系列表: { 冰封故人: { 在场: true, 命定契约: true, 好感度: 90, 身份: '剑士' } },
        事件: {
          群像助手: {
            版本: 1,
            活跃: {},
            印记: { 冰封故人: { 事: '辞去卫队长一职', 向: '赴北境寻师门遗录', 日: freezeDay } },
          },
        },
      },
      nonSysCount: 4,
    });
    assert.match(res.plot, /久别重逢演化/);
    assert.match(res.plot, expectRe);
    const ps = extractJsonPatches(res.update);
    assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/冰封故人'));
  };
  checkSpan('复兴纪元488年-5月-1日', '复兴纪元488年-4月-20日', /分开约 11 天，后续方向初见端倪/);
  checkSpan('复兴纪元488年-8月-1日', '复兴纪元488年-4月-20日', /分开约 103 天，沿既定方向已有阶段性进展/);
  checkSpan('复兴纪元489年-5月-1日', '复兴纪元488年-4月-20日', /分开约 376 天，允许沿既定方向产生显著的处境[\s\S]*也可平淡沉淀，不必刻意制造转折/);
  checkSpan('复兴纪元488年-4月-10日', '复兴纪元488年-4月-20日', /距上次记录已过一段时间/);
  checkSpan('无历法之日', '复兴纪元488年-4月-20日', /距上次记录已过一段时间/);

  // 3) 与活跃池重逢共享前台 2 人上限（1 I-8 + 1 活跃重逢，裁掉第 2 个活跃重逢）且压制在场手头挂念
  const sharedOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        冰封故人: { 在场: true, 命定契约: true, 好感度: 90, 身份: '剑士' },
        重逢甲: { 在场: true, 好感度: 70, 身份: '商人' },
        重逢乙: { 在场: true, 好感度: 30, 身份: '乐师' },
        常驻挂念丙: { 在场: true, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            重逢甲: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '找货源', 现状: '已谈妥商路', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
            重逢乙: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '修琴弦', 现状: '已购新弦', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
            常驻挂念丙: { 类型: '定居', 地点: '风车镇', 阶段: 2, 目标: '译残卷', 现状: '已译三页', 上次推进日: '复兴纪元488年-5月-30日', 已获知: true },
          },
          印记: { 冰封故人: { 事: '辞去卫队长一职', 向: '赴北境寻师门遗录', 日: '复兴纪元488年-4月-20日' } },
        },
      },
    },
    nonSysCount: 2, // 节拍轮，通常展示在场手头挂念
  });
  assert.match(sharedOut.plot, /久别重逢演化[\s\S]*冰封故人/);
  assert.match(sharedOut.plot, /重逢自然展露[\s\S]*重逢甲/);
  assert.doesNotMatch(sharedOut.plot, /重逢乙/);
  assert.doesNotMatch(sharedOut.plot, /在场角色手头挂念/);

  // 4) 战斗态保持真 +0 Token，不丢印记
  const combatOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      主角: { 状态效果: { 戒备: { 剩余时间: '直至战斗结束' } } },
      关系列表: { 冰封故人: { 在场: true, 命定契约: true, 好感度: 90, 身份: '剑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 冰封故人: { 事: '辞去卫队长一职', 向: '赴北境寻师门遗录', 日: '复兴纪元488年-4月-20日' } },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(combatOut.plot, '');
  assert.equal(combatOut.update, '');
});

test('49. I-8 本地印记惰性清理（upstreamRelease / 已退场 / 已删 / 已在活跃 / 空壳）与零唤醒红线', () => {
  // 1) 仅剩失效印记且无其他常规工作：真 +0 Token 绝不单独唤醒
  const quietInvalid = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 已退场角色: { 在场: true, 好感度: 80, 身份: '骑士' } },
      事件: {
        任务情报板: { 羁绊: { 已退场: ['已退场角色'] } },
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 已退场角色: { 事: '旧事', 向: '旧向', 日: '复兴纪元488年-4月-1日' } },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(quietInvalid.plot, '');
  assert.equal(quietInvalid.update, '');

  // 2) 全部失效（含空对象/已退场/剧情进行中）遇到常规更新轮：顺带发整键 remove /事件/群像助手/印记
  const cleanAll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        已退场角色: { 在场: true, 好感度: 80, 身份: '骑士' },
        进行中主角: { 在场: true, 好感度: 70, 身份: '游侠' },
        正常推进者: { 在场: false, 好感度: 50, 身份: '行商' },
      },
      事件: {
        任务情报板: {
          羁绊: { 已退场: ['已退场角色'] },
          剧情: { 进行中: { 标题: '新长线', 阶段: '起势', 主角: { 姓名: '进行中主角' } } },
        },
        群像助手: {
          版本: 1,
          活跃: {
            正常推进者: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '采购香料', 现状: '刚到货栈', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          印记: {
            已退场角色: { 事: '旧事', 向: '旧向', 日: '复兴纪元488年-4月-1日' },
            进行中主角: { 事: '旧事2', 向: '旧向2', 日: '复兴纪元488年-4月-2日' },
            已删除路人: { 事: '旧事3', 向: '旧向3', 日: '复兴纪元488年-4月-3日' },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.doesNotMatch(cleanAll.plot, /久别重逢演化/);
  const psAll = extractJsonPatches(cleanAll.update);
  assert.ok(psAll.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记'));

  // 3) 部分失效 + 仍有有效印记：仅逐条 remove 失效子键，不删容器
  const cleanPart = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        保留老友: { 在场: false, 好感度: 80, 身份: '学者' },
        已在池中: { 在场: false, 好感度: 50, 身份: '行商' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            已在池中: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '采购香料', 现状: '刚到货栈', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          印记: {
            保留老友: { 事: '编纂图册', 向: '南下采风', 日: '复兴纪元488年-4月-1日' },
            已在池中: { 事: '旧事', 向: '旧向', 日: '复兴纪元488年-4月-2日' },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  const psPart = extractJsonPatches(cleanPart.update);
  assert.ok(!psPart.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记'));
  assert.ok(psPart.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/已在池中'));

  // 4) 初始空壳 印记: {} 无事轮保持 +0 Token，常规更新轮顺带整键 remove /事件/群像助手/印记
  const emptyShellQuiet = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 正常老友: { 在场: false, 好感度: 50, 身份: '行商' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            正常老友: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '采购香料', 现状: '刚到货栈', 上次推进日: '复兴纪元488年-6月-1日', 已获知: true },
          },
          印记: {},
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(emptyShellQuiet.plot, '');
  assert.equal(emptyShellQuiet.update, '');

  const emptyShellClean = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 正常老友: { 在场: false, 好感度: 50, 身份: '行商' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            正常老友: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '采购香料', 现状: '刚到货栈', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          印记: {},
        },
      },
    },
    nonSysCount: 4,
  });
  const psEmptyShell = extractJsonPatches(emptyShellClean.update);
  assert.ok(psEmptyShell.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记'));
});

test('50. I-8 任务助手 v3.16 有效已完结虚拟冷冻优先、3 季收官分流、无历法兜底与残缺/倒退防死锁', () => {
  // 1) 有效 id + 结局：当远征席已占用（或 3 季已收官）时，离场 30 天仍留虚拟冷冻不入普通离场池（+0 Token）
  const frozenStory = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        独行侠: { 在场: false, 好感度: 60, 身份: '剑客' },
        已占远征: { 在场: false, 命定契约: true, 好感度: 80, 身份: '游侠' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_1', 标题: '霜刃初鸣', 主角名: '独行侠', 季数: 1, 结局: '击退寒潮后独自北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            已占远征: { 类型: '远征', 地点: '北境', 阶段: 1, 目标: '追查旧案', 现状: '刚启程', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 20, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 40,
  });
  assert.equal(frozenStory.plot, '');
  assert.equal(frozenStory.update, '');

  // 2) 重逢满 10 天：1~2 季标「前情落定与去向」，3 季收官标「前序长线已收官，终局归宿：」
  const mkReunion = (season, day, nonSysCount = 40) => renderBoth({
    statData: {
      世界: { 时间: day, 地点: '风车镇' },
      关系列表: { 独行侠: { 在场: true, 好感度: 60, 身份: '剑客' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: `arc_s${season}`, 标题: '终局之誓', 主角名: '独行侠', 季数: season, 结局: '了结旧誓后开馆收徒', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount,
  });
  const s1 = mkReunion(1, '复兴纪元488年-5月-1日');
  assert.match(s1.plot, /前情落定与去向：「终局之誓」了结旧誓后开馆收徒/);
  const s3 = mkReunion(3, '复兴纪元488年-5月-1日');
  assert.match(s3.plot, /前序长线已收官，终局归宿：「终局之誓」了结旧誓后开馆收徒/);

  // 3) 无历法靠 msgDelta >= 16 解冻
  const noCal = mkReunion(1, '混沌无历之日', 28); // 28 - 10 = 18 >= 16
  assert.match(noCal.plot, /距上次记录已过一段时间/);
  assert.match(noCal.plot, /独行侠/);

  // 4) 历法回退（days < 0）且 msgDelta < 0 绝不死锁在虚拟冷冻室（降级允许普通入池）
  const rollbackOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-10日', 地点: '风车镇' },
      关系列表: { 独行侠: { 在场: false, 好感度: 60, 身份: '剑客' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_rb', 标题: '逆时篇', 主角名: '独行侠', 季数: 1, 结局: '赴远方游历', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 50 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 6,
  });
  assert.match(rollbackOut.update, /\* 独行侠/);

  // 5) 缺 结局 的残缺老记录降级 14 天挡板（满 14 天自动恢复普通入池）
  const incompleteOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: { 老格式角色: { 在场: false, 好感度: 60, 身份: '猎人' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_legacy', 标题: '旧篇', 主角名: '老格式角色', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 40,
  });
  assert.match(incompleteOut.update, /\* 老格式角色/);
});

test('51. I-8 多季记录防诈尸 & 36 条容量交集 GC（绝不截断为 12，全失效则删键）', () => {
  const completed25 = [];
  const consumed22 = [];
  for (let i = 1; i <= 25; i += 1) {
    completed25.push({
      id: `arc_${i}`,
      标题: `篇章${i}`,
      主角名: `角色${i}`,
      季数: 1,
      结局: `结局${i}`,
      结案日: '复兴纪元488年-3月-1日',
      结案消息数: i,
    });
    if (i <= 20) consumed22.push(`arc_${i}`);
  }
  // 同主角第 1 季 + 第 2 季，第 2 季已消费 → 绝不挖出第 1 季
  completed25.push(
    { id: 'arc_multi_s1', 标题: '旧季', 主角名: '多季主角', 季数: 1, 结局: '第一季结局', 结案日: '复兴纪元488年-1月-1日', 结案消息数: 2 },
    { id: 'arc_multi_s2', 标题: '新季', 主角名: '多季主角', 季数: 2, 结局: '第二季结局', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 12 },
  );
  consumed22.push('arc_multi_s2', 'arc_expired_a', 'arc_expired_b');

  const out = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        多季主角: { 在场: true, 好感度: 55, 身份: '游侠' },
        推进者: { 在场: false, 好感度: 40, 身份: '行商' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: completed25 } },
        群像助手: {
          版本: 1,
          活跃: {
            推进者: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '进货', 现状: '刚到港', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          已解冻篇章: consumed22,
        },
      },
    },
    nonSysCount: 40,
  });
  assert.doesNotMatch(out.plot, /第一季结局/);
  const ps = extractJsonPatches(out.update);
  const syncP = ps.find((p) => p.path === '/事件/群像助手/已解冻篇章');
  assert.ok(syncP);
  assert.equal(syncP.op, 'replace');
  // 20 条普通 + arc_multi_s2 = 21 条全数保留（绝不截断为 12），且 2 条失效 id 已清除
  assert.equal(syncP.value.length, 21);
  assert.ok(!syncP.value.includes('arc_expired_a'));
  assert.ok(!syncP.value.includes('arc_expired_b'));
  assert.ok(syncP.value.includes('arc_1'));
  assert.ok(syncP.value.includes('arc_20'));
  assert.ok(syncP.value.includes('arc_multi_s2'));

  // 全失效 → 发 remove /事件/群像助手/已解冻篇章
  const allExp = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 推进者: { 在场: false, 好感度: 40, 身份: '行商' } },
      事件: {
        任务情报板: { 剧情: { 已完结: [] } },
        群像助手: {
          版本: 1,
          活跃: {
            推进者: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '进货', 现状: '刚到港', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          已解冻篇章: ['arc_gone_1', 'arc_gone_2'],
        },
      },
    },
    nonSysCount: 40,
  });
  const psExp = extractJsonPatches(allExp.update);
  assert.ok(psExp.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/已解冻篇章'));
});

test('52. I-8 v3.16 第 2/3 季重逢擦肩防撞车（超 +20 窗仍阻断旧季解冻并搭车消音）与 3 季收官前兆过滤', () => {
  // 1) 挂着第 2 季擦肩前兆且已超 +20 消息窗：不触发第 1 季 I-8 解冻，常规更新轮搭车消音 arc_s1
  const reunionOmen = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元489年-6月-1日', 地点: '风车镇' },
      关系列表: {
        重逢独行侠: { 在场: true, 好感度: 55, 身份: '剑客' },
        推进者: { 在场: false, 好感度: 40, 身份: '行商' },
      },
      事件: {
        任务情报板: {
          剧情: {
            前兆: { 形态: '擦肩', 季数: 2, 标题: '雪夜重逢', 主角名: '重逢独行侠', 消息数: 10 },
            已完结: [{ id: 'arc_s1', 标题: '初行记', 主角名: '重逢独行侠', 季数: 1, 结局: '远赴冰原', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            推进者: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '进货', 现状: '刚到港', 上次推进日: '复兴纪元489年-5月-25日', 已获知: false },
          },
        },
      },
    },
    nonSysCount: 40, // 远超消息数 10 + 20 = 30
  });
  assert.doesNotMatch(reunionOmen.plot, /久别重逢演化/);
  const psOmen = extractJsonPatches(reunionOmen.update);
  assert.ok(psOmen.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && p.value.includes('arc_s1')));

  // 2) 已 3 季收官角色的残留 待开启 / 前兆 不误静音（允许正常在场入池或推进）
  const retiredPend = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元489年-6月-1日', 地点: '风车镇' },
      关系列表: { 三季收官者: { 在场: true, 好感度: 60, 身份: '导师' } },
      事件: {
        任务情报板: {
          剧情: {
            待开启: { 角色名: '三季收官者', 季数: 3, 消息数: 38 },
            前兆: { 形态: '传闻', 标题: '旧传闻', 主角名: '三季收官者' },
            已完结: [{ id: 'arc_s3', 标题: '终章', 主角名: '三季收官者', 季数: 3, 结局: '归隐山林', 结案日: '复兴纪元489年-5月-1日', 结案消息数: 10 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {},
          已解冻篇章: ['arc_s3'],
        },
      },
    },
    nonSysCount: 40,
  });
  assert.match(retiredPend.update, /\* 三季收官者/);
});

test('53. I-8 一直同行 / 近距重逢（< 10 天）搭车消音、零唤醒红线与 10 天兜底句', () => {
  // 1) 过 6 消息余韵、在场且不足 10 天，无其他常规工作：真 +0 Token 不单独唤醒
  const quietShort = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: { 同行主角: { 在场: true, 好感度: 60, 身份: '骑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_near', 标题: '近战篇', 主角名: '同行主角', 季数: 1, 结局: '结盟并肩', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            同行主角: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '整理行装', 现状: '准备出发', 上次推进日: '复兴纪元488年-4月-20日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 18, // 非节拍轮（玩家第 9 轮），无其他更新工作
  });
  assert.equal(quietShort.plot, '');
  assert.equal(quietShort.update, '');

  // 2) 同场景遇到常规更新轮：顺带搭车消音 arc_near
  const piggyShort = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        同行主角: { 在场: true, 好感度: 60, 身份: '骑士' },
        远方行商: { 在场: false, 好感度: 45, 身份: '行商' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_near', 标题: '近战篇', 主角名: '同行主角', 季数: 1, 结局: '结盟并肩', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            远方行商: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '进货', 现状: '刚到港', 上次推进日: '复兴纪元488年-4月-15日', 已获知: false },
          },
          冷却: { 同行主角: { 日: '复兴纪元488年-4月-19日', 轮: 9 } },
        },
      },
    },
    nonSysCount: 20,
  });
  const psPiggy = extractJsonPatches(piggyShort.update);
  assert.ok(psPiggy.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && p.value.includes('arc_near')));

  // 3) 若 10 天全程无更新导致第 10 天命中重逢：plot 中带有一致同行跳过兜底提示
  const fallback10 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-27日', 地点: '风车镇' },
      关系列表: { 同行主角: { 在场: true, 好感度: 60, 身份: '骑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_near', 标题: '近战篇', 主角名: '同行主角', 季数: 1, 结局: '结盟并肩', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 20,
  });
  assert.match(fallback10.plot, /如果该角色自上次篇章落幕后一直与 <user> 同行没有分开，则跳过久别演化/);
});

test('54. I-8 全链路 JSON Patch 防并发覆盖（4 种建根与建键边界）', () => {
  const storyCompleted = [
    { id: 'arc_u1', 标题: '北境归人', 主角名: '重逢主角', 季数: 1, 结局: '平息北境风波后远游', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 },
    { id: 'arc_p1', 标题: '近距旧篇', 主角名: '近距同行者', 季数: 1, 结局: '留在镇中休整', 结案日: '复兴纪元488年-4月-18日', 结案消息数: 10 },
  ];

  // ① !_hasRoot && _newEnrollList > 0 && _unfreezeStory：并入上方建根，绝不发子路径或搭车 Patch
  const c1 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
      关系列表: {
        重逢主角: { 在场: true, 好感度: 60, 身份: '剑士' },
        近距同行者: { 在场: true, 好感度: 50, 身份: '牧师' },
        新入池者: { 在场: false, 好感度: 70, 身份: '行商' },
      },
      事件: { 任务情报板: { 剧情: { 已完结: storyCompleted } } },
    },
    nonSysCount: 20,
  });
  assert.match(c1.plot, /久别重逢演化[\s\S]*重逢主角/);
  assert.match(c1.update, /追加对应 `已解冻篇章` 数组键/);
  assert.match(c1.update, /并入上方建根对象 `已解冻篇章: \["arc_u1"\]`/);
  const p1 = extractJsonPatches(c1.update);
  assert.equal(p1.length, 1);
  assert.equal(p1[0].op, 'insert');
  assert.equal(p1[0].path, '/事件/群像助手');
  assert.deepEqual(Object.keys(p1[0].value['活跃']), ['近距同行者']);
  assert.ok(!p1.some((p) => p.path.includes('已解冻篇章')));

  // ② !_hasRoot && _newEnrollList === 0 && _unfreezeStory：单条建根 Patch 含 版本/活跃/已解冻篇章
  const c2 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
      关系列表: { 重逢主角: { 在场: true, 好感度: 60, 身份: '剑士' } },
      事件: {
        开启: true, // 主线进行中禁止新入池，确保 _newEnrollList === 0
        结束: false,
        任务情报板: { 剧情: { 已完结: [storyCompleted[0]] } },
      },
    },
    nonSysCount: 20,
  });
  const p2 = extractJsonPatches(c2.update);
  assert.equal(p2.length, 1);
  assert.equal(p2[0].op, 'insert');
  assert.equal(p2[0].path, '/事件/群像助手');
  assert.deepEqual(p2[0].value, { 版本: 1, 活跃: {}, 已解冻篇章: ['arc_u1'] });

  // ③ _hasRoot && !_hasConsumedStoryArr && _unfreezeStory：仅 1 条 insert /事件/群像助手/已解冻篇章，跳过同轮搭车 Patch
  const c3 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
      关系列表: {
        重逢主角: { 在场: true, 好感度: 60, 身份: '剑士' },
        近距同行者: { 在场: true, 好感度: 50, 身份: '牧师' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: storyCompleted } },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 20,
  });
  const p3 = extractJsonPatches(c3.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p3.length, 1);
  assert.equal(p3[0].op, 'insert');
  assert.equal(p3[0].path, '/事件/群像助手/已解冻篇章');
  assert.deepEqual(p3[0].value, ['arc_u1']);

  // ④ _hasRoot && _hasConsumedStoryArr && _unfreezeStory（即使含失效待 GC id）：仅发 insert .../-，跳过整数组 replace
  const c4 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
      关系列表: {
        重逢主角: { 在场: true, 好感度: 60, 身份: '剑士' },
        近距同行者: { 在场: true, 好感度: 50, 身份: '牧师' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: storyCompleted } },
        群像助手: { 版本: 1, 活跃: {}, 已解冻篇章: ['arc_expired_old'] },
      },
    },
    nonSysCount: 20,
  });
  const p4 = extractJsonPatches(c4.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p4.length, 1);
  assert.equal(p4[0].op, 'insert');
  assert.equal(p4[0].path, '/事件/群像助手/已解冻篇章/-');
  assert.equal(p4[0].value, 'arc_u1');

  // ⑤ _needInitActive（有根无活跃）+ _unfreezeStory + 新入池：补建活跃容器与独立建 已解冻篇章 互不冲突、不误走建根分支
  const c5 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-22日', 地点: '风车镇' },
      关系列表: {
        重逢主角: { 在场: true, 好感度: 60, 身份: '剑士' },
        新入池者: { 在场: false, 好感度: 70, 身份: '行商' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: [storyCompleted[0]] } },
        群像助手: { 版本: 1 },
      },
    },
    nonSysCount: 20,
  });
  assert.match(c5.update, /补建活跃容器/);
  const p5 = extractJsonPatches(c5.update).filter((p) => p.path.includes('已解冻篇章'));
  assert.equal(p5.length, 1);
  assert.equal(p5[0].op, 'insert');
  assert.equal(p5[0].path, '/事件/群像助手/已解冻篇章');
  assert.deepEqual(p5[0].value, ['arc_u1']);
});

test('55. I-8 三源互斥优先级（活跃池 > 本地印记 > 任务助手已完结）与未安装静默降级', () => {
  // 1) 三源同时命中：仅走活跃池重逢，顺带清旧印记与消音旧篇章
  const tri = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 焦点角色: { 在场: true, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_tri', 标题: '旧长线', 主角名: '焦点角色', 季数: 1, 结局: '旧结局', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            焦点角色: { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '修整护甲', 现状: '已觅得良匠', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
          },
          印记: { 焦点角色: { 事: '印记旧事', 向: '印记旧向', 日: '复兴纪元488年-3月-1日' } },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(tri.plot, /重逢自然展露[\s\S]*焦点角色/);
  assert.doesNotMatch(tri.plot, /久别重逢演化/);
  const psTri = extractJsonPatches(tri.update);
  assert.ok(psTri.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记'));
  assert.ok(psTri.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && p.value.includes('arc_tri')));

  // 2) 本地印记 + 任务助手已完结同时命中：优先解冻本地印记，不叠加叙旧
  const duo = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 焦点角色: { 在场: true, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_duo', 标题: '旧长线', 主角名: '焦点角色', 季数: 1, 结局: '旧结局', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 焦点角色: { 事: '印记旧事', 向: '印记旧向', 日: '复兴纪元488年-3月-1日' } },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(duo.plot, /临别结果：印记旧事｜后续方向：印记旧向/);
  assert.doesNotMatch(duo.plot, /旧结局/);
  // 同轮印记解冻应顺带搭车消音 arc_duo，避免次轮删印记后连环二次久别演化
  const psDuo = extractJsonPatches(duo.update);
  assert.ok(psDuo.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/焦点角色'));
  assert.ok(psDuo.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/已解冻篇章' && p.value.includes('arc_duo')));
  const duoNext = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 焦点角色: { 在场: true, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_duo', 标题: '旧长线', 主角名: '焦点角色', 季数: 1, 结局: '旧结局', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 }],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {},
          已解冻篇章: ['arc_duo'],
        },
      },
    },
    nonSysCount: 22,
  });
  assert.doesNotMatch(duoNext.plot, /久别重逢演化/);

  // 2.5) 两名已完结主角同轮在场重逢：高优 A 出队解冻，排队中的 B 绝不被普通入池吸走，下轮顺利轮到 B 解冻
  const twinCompleted = [
    { id: 'arc_a', 标题: '孤剑行', 主角名: '高优甲', 季数: 1, 结局: '北上求剑', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 4 },
    { id: 'arc_b', 标题: '药庐录', 主角名: '次优乙', 季数: 1, 结局: '南下采药', 结案日: '复兴纪元488年-4月-2日', 结案消息数: 6 },
  ];
  const twin1 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        高优甲: { 在场: true, 命定契约: true, 好感度: 80, 身份: '剑士' },
        次优乙: { 在场: true, 好感度: 60, 身份: '药师' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: twinCompleted } },
        群像助手: { 版本: 1, 活跃: {} },
      },
    },
    nonSysCount: 20,
  });
  assert.match(twin1.plot, /久别重逢演化[\s\S]*高优甲/);
  assert.doesNotMatch(twin1.plot, /次优乙/);
  assert.doesNotMatch(twin1.update, /本轮新入池起念[\s\S]*次优乙/);
  const twin2 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: {
        高优甲: { 在场: true, 命定契约: true, 好感度: 80, 身份: '剑士' },
        次优乙: { 在场: true, 好感度: 60, 身份: '药师' },
      },
      事件: {
        任务情报板: { 剧情: { 已完结: twinCompleted } },
        群像助手: { 版本: 1, 活跃: {}, 已解冻篇章: ['arc_a'] },
      },
    },
    nonSysCount: 22,
  });
  assert.match(twin2.plot, /久别重逢演化[\s\S]*次优乙/);

  // 3) 未安装任务助手 / 畸形 事件链配置 / 畸形 qa_event_hooks 时本地印记全流程正常，且不误清既有 已解冻篇章
  const standalone = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-1日', 地点: '风车镇' },
      关系列表: { 独行老友: { 在场: true, 命定契约: true, 好感度: 75, 身份: '药师' } },
      事件: {
        任务情报板: { 事件链配置: 'bad', 剧情: { 已完结: 'bad' } },
        群像助手: {
          版本: 1,
          活跃: {},
          印记: { 独行老友: { 事: '采得雪莲', 向: '调制新解毒剂', 日: '复兴纪元488年-4月-1日' } },
          已解冻篇章: ['arc_keep_me'],
        },
      },
    },
    localVars: { qa_event_hooks: '{invalid_json' },
    nonSysCount: 20,
  });
  assert.match(standalone.plot, /久别重逢演化[\s\S]*独行老友/);
  const psSt = extractJsonPatches(standalone.update);
  assert.ok(psSt.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/独行老友'));
  assert.ok(!psSt.some((p) => p.path.includes('已解冻篇章')));
});
