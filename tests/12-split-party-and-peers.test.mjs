import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderBoth,
  extractJsonPatches,
} from './helpers.mjs';

const mkRec = (overrides = {}) => ({
  类型: '流动',
  地点: '港城',
  阶段: 2,
  目标: '筹备商路补给',
  现状: '正与本地行商核对路线',
  上次推进日: '复兴纪元488年-5月-10日',
  上次推进轮: 10,
  已获知: true,
  ...overrides,
});

test('I-16-01. _peerOwnerMap/_activeMemberMap 清洗与全链路防双槽（baseEligible/预约/锁定/独立槽优先/截断2人/原型污染防卫）', () => {
  // 1) 独立活跃槽永远优先于同行挂载 + 同行成员不得被自动入池/预约/锁定二次开槽 + 截断 2 人 + 过滤自引用/重复/脏键/原型键
  const statData = {
    世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
    关系列表: {
      领衔甲: { 在场: false, 好感度: 40, 身份: '游侠' },
      独立乙: { 在场: false, 好感度: 50, 身份: '骑士' },
      同行丙: { 在场: false, 命定契约: true, 好感度: 95, 身份: '法师' },
      同行丁: { 在场: false, 好感度: 80, 身份: '药师' },
      超额戊: { 在场: false, 好感度: 30, 身份: '行商' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          // 领衔甲排在独立乙之前：仍必须识别 独立乙 已是独立槽并剥离；__proto__/constructor/自引用/重复/超额戊 全部清理
          领衔甲: mkRec({
            同行: ['领衔甲', '__proto__', 'constructor', '独立乙', '同行丙', '同行丙', '同行丁', '超额戊'],
          }),
          独立乙: mkRec({
            地点: '风车镇',
            同行: ['同行丙'], // 已被前序 领衔甲 占用，必须从 独立乙 中整键移除
          }),
        },
        配置: {
          预约: { 同行丙: '常规', 同行丁: '远征' },
          锁定: ['同行丙', '同行丁'],
        },
      },
    },
  };

  const out = renderBoth({ statData, nonSysCount: 20 });
  const ps = extractJsonPatches(out.update);

  // 同行丙/同行丁 均被防双槽拦截，绝不生成 /活跃/同行丙 或 /活跃/同行丁
  assert.ok(!ps.some((p) => p.path === '/事件/群像助手/活跃/同行丙'));
  assert.ok(!ps.some((p) => p.path === '/事件/群像助手/活跃/同行丁'));
  // 超额戊 被截断后恢复自由身，可由自动入池正常招入
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/超额戊'));
  // 领衔甲 整键清洗保留前 2 名有效同行 ['同行丙', '同行丁']
  assert.ok(ps.some((p) => p.op === 'replace'
    && p.path === '/事件/群像助手/活跃/领衔甲/同行'
    && JSON.stringify(p.value) === JSON.stringify(['同行丙', '同行丁'])));
  // 独立乙 清空同行整键 remove
  assert.ok(ps.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/独立乙/同行'));
  // 严禁任何数组下标路径
  assert.doesNotMatch(out.update, /\/同行\/\d+/);
});

test('I-16-02. 无状态分流拍位（_beatSlot%4===1 与挂念零撞车、随行阈值 0/3..8/非法回退、排除 inAfterglow 不排除 _lockedSet、全量互斥与 +0 Token）', () => {
  const mkParty = (count, cfg = undefined, extra = {}) => {
    const rels = {};
    for (let i = 1; i <= count; i += 1) {
      rels[`同伴${i}`] = { 在场: true, 命定契约: i === 1, 好感度: 50, 身份: '骑士' };
    }
    return {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: rels,
      事件: {
        ...(extra.ev || {}),
        群像助手: {
          版本: 1,
          活跃: {
            同伴1: mkRec({ 地点: '王都', 阶段: 2, 已获知: true }),
            同伴2: mkRec({ 地点: '王都', 阶段: 2, 已获知: true }),
          },
          ...(cfg !== undefined ? { 配置: cfg } : {}),
        },
      },
    };
  };

  // 1) _turnIndex = 4（nonSysCount = 8）-> _beatSlot = 1（1 % 4 === 1）：默认阈值 5（4 人不触发，5 人触发，提示 1~3 位，支持 <user> 主动独行，且不与在场挂念撞车）
  const belowDefault4 = renderBoth({ statData: mkParty(4), nonSysCount: 8 });
  assert.doesNotMatch(belowDefault4.plot, /随行节奏分流/);
  const hit5 = renderBoth({ statData: mkParty(5), nonSysCount: 8 });
  assert.match(hit5.plot, /随行节奏分流:[\s\S]*1~3 位/);
  assert.match(hit5.plot, /如果 <user> 有意独行，也顺势各自安排去向/);
  assert.doesNotMatch(hit5.plot, /其余同伴继续随行/);
  assert.doesNotMatch(hit5.plot, /在场角色手头挂念/);
  assert.doesNotMatch(hit5.plot, /\/关系列表/);

  // 2) _turnIndex = 7（nonSysCount = 14）-> _beatSlot = 2（偶数挂念拍位）：不触发分流，正常亮挂念
  const evenBeat = renderBoth({ statData: mkParty(5), nonSysCount: 14 });
  assert.doesNotMatch(evenBeat.plot, /随行节奏分流/);
  assert.match(evenBeat.plot, /在场角色手头挂念/);

  // 3) _turnIndex = 10（nonSysCount = 20）-> _beatSlot = 3（3 % 4 === 3）：不触发分流
  const oddSkip = renderBoth({ statData: mkParty(5), nonSysCount: 20 });
  assert.doesNotMatch(oddSkip.plot, /随行节奏分流/);

  // 4) 随行阈值 = 0 显式关闭；非法值（null/2/9/'0'/3.5）回退默认 5
  assert.doesNotMatch(renderBoth({ statData: mkParty(5, { 随行阈值: 0 }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.match(renderBoth({ statData: mkParty(5, { 随行阈值: null }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.match(renderBoth({ statData: mkParty(5, { 随行阈值: '0' }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.doesNotMatch(renderBoth({ statData: mkParty(4, { 随行阈值: 2 }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.doesNotMatch(renderBoth({ statData: mkParty(5, { 随行阈值: 6 }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.match(renderBoth({ statData: mkParty(4, { 随行阈值: 4 }), nonSysCount: 8 }).plot, /随行节奏分流/);

  // 5) 随行阈值 = 3 且 3 人在场：_maxSplit = Math.min(3, 3, Math.max(1, 3 - 1)) = 2（最多 2 位结伴），
  //    且 2 人全部在 锁定 中仍不排除 _lockedSet，照常触发分流；仅 1 名可分流时收紧为「让 1 位」
  const hit3Locked = renderBoth({
    statData: mkParty(3, { 随行阈值: 3, 锁定: ['同伴1', '同伴2'] }),
    nonSysCount: 8,
  });
  assert.match(hit3Locked.plot, /随行节奏分流:[\s\S]*1~2 位/);

  const hitOnly1Splittable = renderBoth({
    statData: mkParty(3, { 随行阈值: 3 }, {
      ev: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'a1', 主角名: '同伴1', 季数: 1, 结局: '落幕', 结案消息数: 6 },
              { id: 'a2', 主角名: '同伴2', 季数: 1, 结局: '落幕', 结案消息数: 6 },
            ],
          },
        },
      },
    }),
    nonSysCount: 8,
  });
  assert.match(hitOnly1Splittable.plot, /随行节奏分流:[\s\S]*让 1 位/);
  assert.doesNotMatch(hitOnly1Splittable.plot, /1~2 位/);

  // 6) 全部在场角色均处于《任务助手》在场余韵 inAfterglow -> _splittableCount === 0，压制分流
  const allAfterglow = renderBoth({
    statData: mkParty(3, { 随行阈值: 3 }, {
      ev: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'a1', 主角名: '同伴1', 季数: 1, 结局: '落幕', 结案消息数: 6 },
              { id: 'a2', 主角名: '同伴2', 季数: 1, 结局: '落幕', 结案消息数: 6 },
              { id: 'a3', 主角名: '同伴3', 季数: 1, 结局: '落幕', 结案消息数: 6 },
            ],
          },
        },
      },
    }),
    nonSysCount: 8,
  });
  assert.doesNotMatch(allAfterglow.plot, /随行节奏分流/);

  // 7) 主线事件 / 100档羁绊 / 战后喘息 均互斥压制分流；非节拍轮严格 +0 Token
  assert.doesNotMatch(renderBoth({ statData: mkParty(5, undefined, { ev: { 开启: true, 结束: false } }), nonSysCount: 8 }).plot, /随行节奏分流/);
  assert.doesNotMatch(renderBoth({
    statData: mkParty(5, undefined, { ev: { 任务情报板: { 羁绊: { 进行中: { 角色: '同伴1', 档位: 100 } } } } }),
    nonSysCount: 8,
  }).plot, /随行节奏分流/);
  const nonBeat = renderBoth({ statData: mkParty(5), nonSysCount: 6 }); // _turnIndex = 3 非节拍
  assert.equal(nonBeat.plot, '');
  assert.equal(nonBeat.update, '');
});

test('I-16-03. 同行者 B 半路先回防蒸发（抢到名额条件整键 replace/remove、满额静默保留、领衔已获知保持 false）', () => {
  // 1) 同行 B 与 C，仅 B 先回 -> 条件 replace 保留 ["同行C"]，绝不改领衔 已获知
  const partialReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '法师' },
        同行C: { 在场: false, 好感度: 40, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 已获知: false, 同行: ['同行B', '同行C'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(partialReturn.plot, /同行者先行归队见闻[\s\S]*同行B（之前与 领衔A 在港城同行/);
  assert.match(partialReturn.update, /同行者先行归队条件移出[\s\S]*严禁修改领衔人的 `已获知` 字段/);
  const p1 = extractJsonPatches(partialReturn.update);
  assert.equal(p1.length, 1);
  assert.deepEqual(p1[0], { op: 'replace', path: '/事件/群像助手/活跃/领衔A/同行', value: ['同行C'] });

  // 2) 仅剩同行 B 先回 -> 条件 remove 整键
  const lastPeerReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 已获知: false, 同行: ['同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const p2 = extractJsonPatches(lastPeerReturn.update);
  assert.equal(p2.length, 1);
  assert.deepEqual(p2[0], { op: 'remove', path: '/事件/群像助手/活跃/领衔A/同行' });

  // 3) 2 个领衔重逢占满 maxRevealPerTurn = 2 -> 同行B 本轮静默保留，绝不发 remove 蒸发经历
  const quotaFull = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        重逢1: { 在场: true, 命定契约: true, 好感度: 90, 身份: '骑士' },
        重逢2: { 在场: true, 命定契约: true, 好感度: 85, 身份: '圣女' },
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            重逢1: mkRec({ 地点: '王都', 已获知: false }),
            重逢2: mkRec({ 地点: '王都', 已获知: false }),
            领衔A: mkRec({ 已获知: false, 同行: ['同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.doesNotMatch(quotaFull.plot, /同行者先行归队见闻/);
  const p3 = extractJsonPatches(quotaFull.update);
  assert.ok(!p3.some((p) => p.path.includes('/同行')));
});

test('I-16-04. W2-1 领衔 A 先回（stage < 4）与同轮双返破死锁（known=true 无条件解绑 vs 首次揭晓条件解绑，不连坐冷却/印记）', () => {
  // 1) A.present && A.stage < 4 && A.known === true（且 B 仍在场外）-> 无条件 remove .../同行，不写 B 冷却/印记
  const knownReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: true, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: false, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 地点: '王都', 阶段: 2, 已获知: true, 同行: ['同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pKnown = extractJsonPatches(knownReturn.update);
  assert.ok(pKnown.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/领衔A/同行'));
  assert.ok(!pKnown.some((p) => p.path.startsWith('/事件/群像助手/冷却')));
  assert.ok(!pKnown.some((p) => p.path.startsWith('/事件/群像助手/印记')));

  // 2) 同轮双返（A.present && B.present && A.stage < 4 && A.known === false）-> 归入 A 重逢揭晓并条件 remove .../同行
  const bothReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: true, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 地点: '王都', 阶段: 2, 已获知: false, 同行: ['同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(bothReturn.plot, /重逢自然展露[\s\S]*领衔A（同行：同行B；本轮一同归队：同行B，一并自然带出同行经历/);
  assert.doesNotMatch(bothReturn.plot, /同行者先行归队见闻/);
  const pBoth = extractJsonPatches(bothReturn.update);
  assert.ok(pBoth.some((p) => p.op === 'replace' && p.path === '/事件/群像助手/活跃/领衔A/已获知' && p.value === true));
  assert.ok(pBoth.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/领衔A/同行'));

  // 3) 叠加分支：领衔先返（stage < 4 && known === false）且同槽含脏同行项 -> 仅输出 1 条无条件整键 sanitize Patch，绝不与 unbindPeersOnReveal 双发
  const dirtyLeaderReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: true, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: false, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 地点: '王都', 阶段: 2, 已获知: false, 同行: ['已删鬼魂', '同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pDirtyLeader = extractJsonPatches(dirtyLeaderReturn.update);
  assert.ok(pDirtyLeader.some((p) => p.op === 'replace' && p.path === '/事件/群像助手/活跃/领衔A/已获知' && p.value === true));
  const peerPatches = pDirtyLeader.filter((p) => p.path === '/事件/群像助手/活跃/领衔A/同行');
  assert.equal(peerPatches.length, 1);
  assert.deepEqual(peerPatches[0], { op: 'replace', path: '/事件/群像助手/活跃/领衔A/同行', value: ['同行B'] });
  assert.doesNotMatch(dirtyLeaderReturn.update, /一并解除该槽的同行绑定/);
});

test('I-16-05. W2-2 废除二选一（脏数据+同行回队仅输出 1 条无条件清理且抑制本轮回队揭晓；父槽退池/跨轨压制子 Patch）', () => {
  // 1) 同槽同时存在已删脏项与本轮先返同行B -> 仅输出 1 条无条件 replace 留 ['同行B']，抑制本轮同行回队揭晓
  const dirtyAndReturn = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 已获知: false, 同行: ['已删鬼魂', '同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.doesNotMatch(dirtyAndReturn.plot, /同行者先行归队见闻/);
  const pDirty = extractJsonPatches(dirtyAndReturn.update).filter((p) => p.path === '/事件/群像助手/活跃/领衔A/同行');
  assert.equal(pDirty.length, 1);
  assert.deepEqual(pDirty[0], { op: 'replace', path: '/事件/群像助手/活跃/领衔A/同行', value: ['同行B'] });

  // 2) 父槽本轮退池（阶段 4 已获知）且含脏同行 -> 仅发 remove /活跃/领衔A，严禁再发子路径 /同行
  const parentRetire = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: false, 好感度: 60, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 阶段: 4, 已获知: true, 同行: ['已删鬼魂', '同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pRetire = extractJsonPatches(parentRetire.update);
  assert.ok(pRetire.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/领衔A'));
  assert.ok(!pRetire.some((p) => p.path === '/事件/群像助手/活跃/领衔A/同行'));
  // 不给同行B 写冷却
  assert.ok(!pRetire.some((p) => p.path === '/事件/群像助手/冷却/同行B'));
});

test('I-16-06. 组级待遇拉齐（21 天契约超期、5.5 腾挪保护、印记入柜、40 好感亲笔信署名与茶会去重、无契约简档、远征门槛与防已获知双写）', () => {
  // 1) 低好感流动领衔 A（好感 10，原 10 天超期）带契约同行 B：第 15 天走 21 天契约档不退役；第 22 天退役并入印记柜
  const day15 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-16日', 地点: '王都' },
      关系列表: {
        低好领衔: { 在场: false, 好感度: 10, 身份: '行商' },
        契约同行: { 在场: false, 命定契约: true, 好感度: 90, 身份: '圣女' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            低好领衔: mkRec({ 类型: '流动', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-1日', 同行: ['契约同行'] }),
          },
          上次传闻: { 日: '复兴纪元488年-5月-16日', 轮: 10 },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(day15.update, '');

  const day22 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-23日', 地点: '王都' },
      关系列表: {
        低好领衔: { 在场: false, 好感度: 10, 身份: '行商' },
        契约同行: { 在场: false, 命定契约: true, 好感度: 90, 身份: '圣女' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            低好领衔: mkRec({ 类型: '流动', 阶段: 4, 已获知: false, 上次推进日: '复兴纪元488年-5月-1日', 同行: ['契约同行'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pDay22 = extractJsonPatches(day22.update);
  assert.ok(pDay22.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/低好领衔'));
  assert.ok(pDay22.some((p) => p.path === '/事件/群像助手/印记' && Object.prototype.hasOwnProperty.call(p.value, '低好领衔')));

  // 2) 5.5 满软上限腾挪：低好感 1 阶领衔带高好感(40)同行受保护，锁定同行同样保护父槽，仅腾挪无保护槽
  const rels55 = { 在场新角: { 在场: true, 命定契约: true, 好感度: 80, 身份: '骑士' } };
  const act55 = {};
  for (let i = 1; i <= 8; i += 1) {
    rels55[`槽${i}`] = { 在场: false, 好感度: i === 1 ? 5 : (i === 2 ? 6 : 15 + i), 身份: '镇民' };
    act55[`槽${i}`] = mkRec({ 地点: `城${i}`, 阶段: 1, 已获知: true });
  }
  rels55['高好同行'] = { 在场: false, 好感度: 40, 身份: '药师' };
  rels55['锁定同行'] = { 在场: false, 好感度: 10, 身份: '学徒' };
  act55['槽1'].同行 = ['高好同行']; // 受 evictProtectAffection(40) 保护
  act55['槽2'].同行 = ['锁定同行']; // 受 锁定 保护
  const evict55 = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: rels55,
      事件: {
        群像助手: {
          版本: 1,
          活跃: act55,
          配置: { 锁定: ['锁定同行'] },
        },
      },
    },
    nonSysCount: 20,
  });
  const pEv55 = extractJsonPatches(evict55.update);
  assert.equal(pEv55.length, 1);
  assert.equal(pEv55[0].path, '/事件/群像助手/活跃/槽3');

  // 3) 亲笔信署名（契约同行 > 低好感领衔）+ 茶会去重 + 无契约缺席同行紧凑简档
  const groupMail = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都·广场' },
      关系列表: {
        低好领衔: { 在场: false, 好感度: 10, 身份: '行商' },
        契约同行: { 在场: false, 命定契约: true, 好感度: 80, 身份: '骑士' },
        普通同行: { 在场: false, 好感度: 20, 身份: '工匠', 性格: '严谨细致', 喜爱: ['旧图纸'] },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            低好领衔: mkRec({ 阶段: 3, 已获知: false, 同行: ['契约同行', '普通同行'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(groupMail.plot, /远方来信 \/ 口信[\s\S]*茶会消息播报过该近况/);
  assert.match(groupMail.plot, /低好领衔（署名：契约同行｜同行：契约同行、普通同行｜/);
  assert.match(groupMail.plot, /同行简档：普通同行（性情：严谨细致｜喜爱：旧图纸）/);
  assert.match(groupMail.update, /茶会消息播报过该近况/);

  // 4) W2-10：领衔到期推进当轮绝不并发传信（防 已获知 相反双写），同时推进轮展示无契约同行简档
  const advNoMail = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-15日', 地点: '王都·广场' },
      关系列表: {
        契约领衔: { 在场: false, 命定契约: true, 好感度: 90, 身份: '骑士' },
        普通同行: { 在场: false, 好感度: 20, 身份: '药师', 性格: '沉稳温和' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            契约领衔: mkRec({ 阶段: 3, 已获知: false, 上次推进日: '复兴纪元488年-5月-10日', 同行: ['普通同行'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.doesNotMatch(advNoMail.plot, /远方来信/);
  assert.match(advNoMail.update, /本轮离场到期推进[\s\S]*同行：普通同行[\s\S]*同行简档：普通同行（性情：沉稳温和）/);
});

test('I-16-07. 22-imprint-unfreeze 按 _activeMemberMap 防撞车 + 上游让位仅剥离单名同行不牵连领衔', () => {
  // 1) 同行B 身上有旧印记与已完结篇章，且本轮在场：受 _activeMemberMap 保护，不触发久别演化，顺带清理旧印记
  const antiClash = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 60, 身份: '骑士' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_peer_b', 标题: '旧日之约', 主角名: '同行B', 季数: 1, 结局: '暂别远行', 结案日: '复兴纪元488年-4月-1日', 结案消息数: 2 },
            ],
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 已获知: false, 同行: ['同行B'] }),
          },
          印记: {
            同行B: { 事: '旧事', 向: '远行', 日: '复兴纪元488年-4月-1日' },
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.doesNotMatch(antiClash.plot, /久别重逢演化/);
  assert.match(antiClash.plot, /同行者先行归队见闻[\s\S]*同行B/);
  const pAnti = extractJsonPatches(antiClash.update);
  assert.ok(pAnti.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记'));

  // 2) 上游让位（剧情进行中接管 同行B）：仅无条件剥离 同行B，领衔A 正常保留且不被静默或退池
  const peerUpstream = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-15日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 50, 身份: '游侠' },
        同行B: { 在场: false, 好感度: 60, 身份: '骑士' },
        同行C: { 在场: false, 好感度: 40, 身份: '药师' },
      },
      事件: {
        任务情报板: {
          剧情: {
            进行中: { id: 'arc_take', 标题: '主线风波', 阶段: '起势', 主角: { 姓名: '同行B' } },
          },
        },
        群像助手: {
          版本: 1,
          活跃: {
            领衔A: mkRec({ 阶段: 2, 上次推进日: '复兴纪元488年-5月-10日', 同行: ['同行B', '同行C'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pUp = extractJsonPatches(peerUpstream.update);
  assert.ok(!pUp.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/领衔A'));
  assert.ok(pUp.some((p) => p.op === 'replace'
    && p.path === '/事件/群像助手/活跃/领衔A/同行'
    && JSON.stringify(p.value) === JSON.stringify(['同行C'])));
  assert.match(peerUpstream.update, /本轮离场到期推进[\s\S]*\* 领衔A/);
});

test('I-16-08. 汇合软信号全闭环（0<diff<=12 含 reqTurn=0、同轮不误触、三档语气、合并传信抑制重复、互斥与普通 4 阶信边界）', () => {
  // 1) reqTurn === 0：_turnIndex === 1（diff = 1）生效；_turnIndex === 13（diff = 13 > 12）过期
  const mkReunionStat = (stage, reqTurn, extra = {}) => ({
    世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都·广场' },
    关系列表: {
      远方伴: { 在场: false, 命定契约: true, 好感度: 85, 身份: '骑士' },
      ...(extra.rels || {}),
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          远方伴: mkRec({ 阶段: stage, 已获知: extra.known ?? true }),
          ...(extra.act || {}),
        },
        ...(extra.lastRumor ? { 上次传闻: extra.lastRumor } : {}),
        配置: { 汇合: { 远方伴: reqTurn }, ...(extra.cfg || {}) },
      },
    },
  });

  // 首轮 reqTurn = 0 在第 1 轮生效（stage 2 -> 轻线索禁瞬移），diff = 12 上界仍生效
  const r0t1 = renderBoth({ statData: mkReunionStat(2, 0), nonSysCount: 2 });
  assert.match(r0t1.plot, /期待汇合线索[\s\S]*严禁让角色无铺垫直接现身回队/);
  const r0t12 = renderBoth({ statData: mkReunionStat(2, 0), nonSysCount: 24 }); // _turnIndex = 12, diff = 12
  assert.match(r0t12.plot, /期待汇合线索[\s\S]*严禁让角色无铺垫直接现身回队/);
  // 同轮 Swipe（reqTurn === _turnIndex === 10）不误触
  assert.equal(renderBoth({ statData: mkReunionStat(2, 10), nonSysCount: 20 }).plot, '');
  // 跨 12 轮（reqTurn = 0, _turnIndex = 13）自动失效 +0 Token
  assert.equal(renderBoth({ statData: mkReunionStat(2, 0), nonSysCount: 26 }).plot, '');

  // 2) 三档语气区分：stage 3（收尾碰面口子）vs stage 4（交代返程碰面不重开目标）
  const rStage3 = renderBoth({ statData: mkReunionStat(3, 5), nonSysCount: 20 });
  assert.match(rStage3.plot, /期待汇合线索[\s\S]*事务临近收尾/);
  const rStage4 = renderBoth({ statData: mkReunionStat(4, 5, { known: false }), nonSysCount: 20 });
  // 未获知 stage 4 且满足传信 -> 合并进远方来信并带返程碰面口子
  assert.match(rStage4.plot, /远方来信 \/ 口信[\s\S]*交代返程动向或后续碰面节点/);
  assert.doesNotMatch(rStage4.plot, /期待汇合线索/);

  // 3) W2-11：合并传信后 lastRumorTurn > reqTurn && known === true -> 12 轮内抑制重复催促；lastRumorTurn < reqTurn 反例不误抑制
  const rSuppressed = renderBoth({
    statData: mkReunionStat(3, 5, { known: true, lastRumor: { 日: '复兴纪元488年-5月-10日', 轮: 10 } }),
    nonSysCount: 22, // _turnIndex = 11，仍在 5+12 窗口内，但已发信并获知
  });
  assert.equal(rSuppressed.plot, '');
  const rPriorRumorOk = renderBoth({
    statData: mkReunionStat(3, 5, { known: true, lastRumor: { 日: '复兴纪元488年-5月-10日', 轮: 4 } }),
    nonSysCount: 22, // 上次传闻轮 4 < reqTurn 5，不得误抑制新标记的汇合
  });
  assert.match(rPriorRumorOk.plot, /期待汇合线索[\s\S]*远方伴/);

  // 3.5) 终审 P1 回归：满池 5.5 腾挪淘汰挂有有效 汇合 标记的未获知离场槽，严禁输出汇合线索或父删子改 replace .../已获知
  const relsEvictReunion = { 在场新角: { 在场: true, 命定契约: true, 好感度: 80, 身份: '骑士' } };
  const actEvictReunion = {};
  for (let i = 1; i <= 8; i += 1) {
    relsEvictReunion[`满槽${i}`] = { 在场: false, 好感度: i === 1 ? 5 : 50, 身份: '行商' };
    actEvictReunion[`满槽${i}`] = mkRec({
      地点: `远城${i}`,
      阶段: i === 1 ? 1 : 2,
      已获知: i !== 1,
    });
  }
  const evictReunionOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都·广场' },
      关系列表: relsEvictReunion,
      事件: {
        群像助手: {
          版本: 1,
          活跃: actEvictReunion,
          配置: { 汇合: { 满槽1: 5 } },
        },
      },
    },
    nonSysCount: 20, // _turnIndex = 10, diff = 5，5.5 腾挪淘汰 满槽1
  });
  assert.doesNotMatch(evictReunionOut.plot, /期待汇合线索/);
  const pEvReunion = extractJsonPatches(evictReunionOut.update);
  assert.ok(pEvReunion.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/满槽1'));
  assert.ok(!pEvReunion.some((p) => p.path === '/事件/群像助手/活跃/满槽1/已获知'));

  // 4) 互斥：汇合压制不同槽的普通传闻，且压制分流拍位
  const rBeatsRumorAndSplit = renderBoth({
    statData: mkReunionStat(2, 1, {
      rels: {
        他槽传信: { 在场: false, 命定契约: true, 好感度: 95, 身份: '学者' },
        在场1: { 在场: true, 好感度: 50, 身份: '剑士' },
        在场2: { 在场: true, 好感度: 50, 身份: '法师' },
        在场3: { 在场: true, 好感度: 50, 身份: '牧师' },
        在场4: { 在场: true, 好感度: 50, 身份: '游侠' },
        在场5: { 在场: true, 好感度: 50, 身份: '诗人' },
      },
      act: {
        他槽传信: mkRec({ 地点: '港城', 阶段: 4, 已获知: false }),
      },
    }),
    nonSysCount: 8, // _turnIndex = 4（分流拍位）
  });
  assert.match(rBeatsRumorAndSplit.plot, /期待汇合线索[\s\S]*远方伴/);
  assert.doesNotMatch(rBeatsRumorAndSplit.plot, /远方来信/);
  assert.doesNotMatch(rBeatsRumorAndSplit.plot, /随行节奏分流/);
  assert.doesNotMatch(rBeatsRumorAndSplit.plot, /群像基调|在场角色手头挂念/);

  // 4.5) 红队回归（T4）：重复裁剪键（先过期后有效）严禁借同名带空格键复活
  const rDupTrimmed = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都·广场' },
      关系列表: { 远方伴: { 在场: false, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 远方伴: mkRec({ 阶段: 2, 已获知: true }) },
          配置: { 汇合: { 远方伴: 0, ' 远方伴 ': 2 } },
        },
      },
    },
    nonSysCount: 26, // _turnIndex = 13，首键 0 已超期
  });
  assert.equal(rDupTrimmed.plot, '');

  // 5) 纠偏 3：普通 stage 4 亲笔信（未命中汇合）严禁主动许诺立刻赶回
  const normalStage4Mail = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都·广场' },
      关系列表: { 远方友人: { 在场: false, 命定契约: true, 好感度: 85, 身份: '骑士' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 远方友人: mkRec({ 阶段: 4, 已获知: false }) },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(normalStage4Mail.plot, /已落定来信以报平安与交代近况为主，不要主动许诺立刻赶回 <user> 身边/);
});

test('I-16-09. 40-tpl-update 模板协议与瘦身门禁（8 键固定模板禁写 []、单人局 +0 Token、同行规则独立于 _hasGenOrAdvance、保留 /配置 原句）', () => {
  // 1) 多人缺席入池：注入 同行 规范（含远征门槛提示与禁写 []），但入池 Patch 模板仍严格 8 键
  const multiEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        离场甲: { 在场: false, 好感度: 40, 身份: '游侠' },
        离场乙: { 在场: false, 好感度: 30, 身份: '药师' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {}, 配置: { 随行阈值: 5 } } },
    },
    nonSysCount: 6,
  });
  assert.match(multiEnroll.update, /单槽小队 `同行` 规范/);
  assert.match(multiEnroll.update, /独行时严禁写入 `同行` 键或空数组 `\[\]`/);
  assert.match(multiEnroll.update, /远征槽不得带入低好感或敌对同行者/);
  assert.match(multiEnroll.update, /，且严禁修改、删除或覆写 `\/事件\/群像助手\/配置`/);
  const psMulti = extractJsonPatches(multiEnroll.update);
  assert.equal(psMulti.length, 1);
  assert.deepEqual(
    Object.keys(psMulti[0].value),
    ['类型', '地点', '阶段', '目标', '现状', '上次推进日', '上次推进轮', '已获知'],
  );

  // 2) 单人局缺席入池（无其他离场同伴）：不注入 同行 规范，严格 +0 Token
  const soloEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: { 独行甲: { 在场: false, 好感度: 40, 身份: '铁匠' } },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 6,
  });
  assert.doesNotMatch(soloEnroll.update, /单槽小队 `同行` 规范/);
  assert.doesNotMatch(soloEnroll.update, /"同行"|\/同行|单槽小队|同行数组/);

  // 3) 仅触发同行者先返（_hasGenOrAdvance === false）：仍独立输出 同行 规范，且不泄露 演进风格
  const peerReturnOnly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔A: { 在场: false, 好感度: 40, 身份: '游侠' },
        同行B: { 在场: true, 好感度: 50, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 领衔A: mkRec({ 已获知: false, 同行: ['同行B'] }) },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(peerReturnOnly.update, /单槽小队 `同行` 规范/);
  assert.doesNotMatch(peerReturnOnly.update, /演进风格/);
});

test('I-16-10. _curAbsentInPool > maxAbsentQuota 负余量防卫 + _getSameLocPeers 拼接同行成员', () => {
  // 1) 池内已有 6 名离场常规槽（超 maxAbsentQuota = 5，例如 2 名在场槽同轮离队导致瞬时溢出），外加 1 名在场候选：
  //    负余量防卫不崩溃、不再超招新离场，且正常招入第 1 名在场槽
  const relsOverflow = {
    在场新角: { 在场: true, 好感度: 60, 身份: '骑士' },
    离场候补: { 在场: false, 好感度: 50, 身份: '行商' },
  };
  const actOverflow = {};
  for (let i = 1; i <= 6; i += 1) {
    relsOverflow[`离${i}`] = { 在场: false, 好感度: 30, 身份: '镇民' };
    actOverflow[`离${i}`] = mkRec({ 地点: `城${i}`, 阶段: 2, 已获知: true });
  }
  const ovOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: relsOverflow,
      事件: { 群像助手: { 版本: 1, 活跃: actOverflow } },
    },
    nonSysCount: 20,
  });
  const pOv = extractJsonPatches(ovOut.update);
  assert.equal(pOv.length, 1);
  assert.equal(pOv[0].path, '/事件/群像助手/活跃/在场新角');

  // 2) _getSameLocPeers 拼接离场未静音同行成员
  const sameLocOut = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-15日', 地点: '王都' },
      关系列表: {
        推进甲: { 在场: false, 好感度: 40, 身份: '铁匠' },
        同城领衔: { 在场: false, 好感度: 40, 身份: '行商' },
        同城同行1: { 在场: false, 好感度: 40, 身份: '药师' },
        同城同行2: { 在场: false, 好感度: 40, 身份: '学徒' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            推进甲: mkRec({ 地点: '港城', 阶段: 1, 上次推进日: '复兴纪元488年-5月-10日' }),
            同城领衔: mkRec({ 地点: '港城', 阶段: 2, 目标: '收购海盐', 上次推进日: '复兴纪元488年-5月-15日', 同行: ['同城同行1', '同城同行2'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.match(sameLocOut.update, /同地活跃：同城领衔与同城同行1、同城同行2（收购海盐）/);

  // 3) 红队回归（TC15）：屏蔽领衔携带脏 同行 数组，严格 +0 Token 零 /同行 清理 patch
  const blockedDirty = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: { 屏蔽领衔: { 在场: false, 好感度: 40, 身份: '游侠' } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: { 屏蔽领衔: mkRec({ 阶段: 2, 已获知: true, 同行: ['已删鬼魂'] }) },
          配置: { 屏蔽: ['屏蔽领衔'] },
        },
      },
    },
    nonSysCount: 20,
  });
  assert.equal(blockedDirty.update, '');

  // 4) 红队回归（TC16）：先遍历到的待退休领衔不得抢占 _peerOwnerMap 误删后续非退休槽位的合法同行
  const retireNoHijack = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        退休领衔A: { 在场: false, 好感度: 40, 身份: '游侠' },
        正常领衔C: { 在场: false, 好感度: 40, 身份: '骑士' },
        共享同行B: { 在场: false, 好感度: 50, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            退休领衔A: mkRec({ 阶段: 4, 已获知: true, 同行: ['共享同行B'] }),
            正常领衔C: mkRec({ 阶段: 2, 已获知: true, 同行: ['共享同行B'] }),
          },
        },
      },
    },
    nonSysCount: 20,
  });
  const pNoHijack = extractJsonPatches(retireNoHijack.update);
  assert.ok(pNoHijack.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/退休领衔A'));
  assert.ok(!pNoHijack.some((p) => p.path === '/事件/群像助手/活跃/正常领衔C/同行'));
});
