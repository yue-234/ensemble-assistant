import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBoth, extractJsonPatches } from './helpers.mjs';
import { buildEnsembleViewModel, isReunionActive } from '../frontend/src/reader.js';
import {
  buildPeerOwnerMap,
  restoreActiveWithPeerFilter,
  createEnsembleActions,
} from '../frontend/src/actions.js';
import { createCommitter } from '../frontend/src/commit.js';
import { mountPanel } from '../frontend/src/render.js';

function makeMockDom() {
  const createEl = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    const classes = new Set();
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: '',
      innerHTML: '',
      textContent: '',
      value: '',
      scrollTop: 0,
      style: {},
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        toggle: (n, force) => {
          const on = force === undefined ? !classes.has(n) : Boolean(force);
          if (on) classes.add(n); else classes.delete(n);
          return on;
        },
        contains: (n) => classes.has(n),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      hasAttribute: (k) => attrs.has(k),
      removeAttribute: (k) => attrs.delete(k),
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener: (type, fn) => {
        const arr = listeners.get(type) || [];
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatch(type, evt = {}) {
        const arr = (listeners.get(type) || []).slice();
        const event = {
          preventDefault() {},
          stopPropagation() {},
          ...evt,
        };
        arr.forEach((fn) => fn(event));
      },
      focus() {},
      scrollIntoView() {},
      closest(sel) {
        if (sel && sel.includes('[data-action]') && (attrs.has('data-action') || attrs.has('data-tab'))) {
          return el;
        }
        return null;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      appendChild: (c) => c,
      remove() {},
    };
    return el;
  };

  let rootEl = null;
  const bodyEl = createEl('main');
  const capsuleEl = createEl('div');
  const rosterListEl = createEl('div');
  const rosterCountEl = createEl('span');
  const rosterSearchEl = createEl('input');
  bodyEl.querySelector = (sel) => ({
    '[data-role="roster-list"]': rosterListEl,
    '[data-role="roster-count"]': rosterCountEl,
    '[data-role="roster-search"]': rosterSearchEl,
  }[sel] || null);

  const mockWin = {
    innerWidth: 1280,
    innerHeight: 800,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false }),
  };
  const mockDoc = {
    body: {
      appendChild(el) { rootEl = el; },
    },
    head: { appendChild() {} },
    documentElement: createEl('html'),
    createElement(tag) {
      const n = createEl(tag);
      if (tag === 'div' && !rootEl) {
        n.querySelector = (sel) => ({
          '[data-role="body"]': bodyEl,
          '[data-role="capsule"]': capsuleEl,
        }[sel] || null);
      }
      return n;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  return {
    getRootEl: () => rootEl,
    bodyEl,
    rosterListEl,
    rosterSearchEl,
    mockWin,
    mockDoc,
    makeNode: (tag, attrObj = {}) => {
      const n = createEl(tag);
      for (const [k, v] of Object.entries(attrObj)) n.setAttribute(k, v);
      return n;
    },
  };
}

function makeFullPoolBase({
  day = '复兴纪元488年-8月-20日',
  worldLoc = '王都·广场',
  expQuota = 1,
  expNames = ['远征甲'],
  extraRels = {},
  imprints = {},
  config = {},
  extraActive = {},
} = {}) {
  const rels = {
    在场1: { 在场: true, 好感度: 50, 身份: '剑士' },
    在场2: { 在场: true, 好感度: 40, 身份: '法师' },
    离场1: { 在场: false, 好感度: 30, 身份: '铁匠' },
    离场2: { 在场: false, 好感度: 25, 身份: '药师' },
    离场3: { 在场: false, 好感度: 20, 身份: '商人' },
    离场4: { 在场: false, 好感度: 15, 身份: '学者' },
    离场5: { 在场: false, 好感度: 10, 身份: '猎人' },
    ...extraRels,
  };
  const active = {
    在场1: { 类型: '流动', 地点: worldLoc, 阶段: 1, 目标: '打磨长剑', 现状: '准备出发', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    在场2: { 类型: '流动', 地点: worldLoc, 阶段: 1, 目标: '整理法典', 现状: '查阅资料', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    离场1: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '修缮锻炉', 现状: '采购石材', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    离场2: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '晒制草药', 现状: '整理药柜', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    离场3: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '清点货单', 现状: '核算账目', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    离场4: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '抄录文献', 现状: '翻查卷宗', 上次推进日: day, 上次推进轮: 10, 已获知: true },
    离场5: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '修补陷阱', 现状: '准备绳索', 上次推进日: day, 上次推进轮: 10, 已获知: true },
  };
  for (const en of expNames) {
    rels[en] = rels[en] || { 在场: false, 好感度: 60, 身份: '探险家' };
    active[en] = { 类型: '远征', 地点: '霜谷', 阶段: 1, 目标: '探查冰原遗迹', 现状: '正在补给', 上次推进日: day, 上次推进轮: 10, 已获知: true };
  }
  Object.assign(active, extraActive);
  const cfg = { ...(expQuota > 1 ? { 远征上限: expQuota } : {}), ...config };
  const ea = { 版本: 1, 活跃: active };
  if (Object.keys(imprints).length > 0) ea['印记'] = imprints;
  if (Object.keys(cfg).length > 0) ea['配置'] = cfg;
  return {
    世界: { 时间: day, 地点: worldLoc },
    关系列表: rels,
    事件: { 群像助手: ea },
  };
}

test('V4-01/02/03/04. I-14 休眠印记 60 天破冰回炉与系统专属 +1 软溢位远征席全边界', () => {
  // V4-01: 常规 7 席满且远征已达远征上限(1/1)，分开 >= 60 天的非定居核心印记角色成功破冰进入 +1 软溢位远征席
  const rebirthOk = renderBoth({
    statData: makeFullPoolBase({
      day: '复兴纪元488年-8月-20日',
      expQuota: 1,
      expNames: ['远征甲'],
      extraRels: {
        旧友破冰: { 在场: false, 好感度: 35, 身份: '流浪剑士' },
      },
      imprints: {
        旧友破冰: { 事: '辞去商队护卫', 向: '启程前往北境寻旧友', 日: '复兴纪元488年-6月-1日' }, // 80天 >= 60
      },
    }),
    nonSysCount: 22,
  });
  assert.match(rebirthOk.update, /旧友破冰（`类型`：已锁定 `"远征"`/);
  assert.match(rebirthOk.update, /临别结果：辞去商队护卫；后续方向：启程前往北境寻旧友/);
  const psRebirth = extractJsonPatches(rebirthOk.update);
  assert.ok(psRebirth.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/旧友破冰' && p.value?.类型 === '远征'));
  assert.ok(psRebirth.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/旧友破冰'));

  // V4-02a: 远征已达上限 + 1 (2/1) 时停止继续破冰
  const overflowFull = renderBoth({
    statData: makeFullPoolBase({
      day: '复兴纪元488年-8月-20日',
      expQuota: 1,
      expNames: ['远征甲', '远征乙'],
      extraRels: {
        旧友破冰: { 在场: false, 好感度: 55, 身份: '流浪剑士' },
      },
      imprints: {
        旧友破冰: { 事: '辞去商队护卫', 向: '启程前往北境寻旧友', 日: '复兴纪元488年-6月-1日' },
      },
    }),
    nonSysCount: 22,
  });
  assert.equal(overflowFull.update, '');

  // V4-02b: 处于 1/1（已满玩家上限、尚有 +1 系统专属位）时，常规远征与玩家预约远征绝不可占用专属溢位席
  const blockedNormalAndReserve = renderBoth({
    statData: makeFullPoolBase({
      day: '复兴纪元488年-8月-20日',
      expQuota: 1,
      expNames: ['远征甲'],
      extraRels: {
        常规核心: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
        预约远征者: { 在场: false, 好感度: 80, 身份: '骑士' },
      },
      config: { 预约: { 预约远征者: '远征' } },
    }),
    nonSysCount: 22,
  });
  assert.equal(blockedNormalAndReserve.update, '');

  // V4-03a: 逐项独立验证 59 天、无历法、非契约定居、屏蔽、已在他人同行槽均不触发破冰（不混跑互相掩盖）
  const singleNegCases = [
    {
      label: '59天不足60天',
      extraRels: { 不足六十天: { 在场: false, 好感度: 60, 身份: '游侠' } },
      imprints: { 不足六十天: { 事: '完成委托', 向: '南下历练', 日: '复兴纪元488年-6月-22日' } },
    },
    {
      label: '无历法空日',
      extraRels: { 无历印记: { 在场: false, 好感度: 60, 身份: '游侠' } },
      imprints: { 无历印记: { 事: '完成委托', 向: '南下历练', 日: '' } },
    },
    {
      label: '非契约定居',
      extraRels: { 定居非契约: { 在场: false, 好感度: 60, 身份: '铁匠', 资产: { 铺子: { 位置: '风车镇', 描述: '老家铁匠铺' } } } },
      imprints: { 定居非契约: { 事: '扩建铺子', 向: '寻罕见矿石', 日: '复兴纪元488年-5月-1日' } },
    },
    {
      label: '已屏蔽角色',
      extraRels: { 屏蔽印记: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' } },
      imprints: { 屏蔽印记: { 事: '旧事落定', 向: '远行', 日: '复兴纪元488年-5月-1日' } },
      config: { 屏蔽: ['屏蔽印记'] },
    },
    {
      label: '已在他人同行槽',
      extraRels: { 已同行印记: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' } },
      extraActive: {
        远征甲: { 类型: '远征', 地点: '霜谷', 阶段: 1, 目标: '探查冰原遗迹', 现状: '正在补给', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: true, 同行: ['已同行印记'] },
      },
      imprints: { 已同行印记: { 事: '旧事落定', 向: '远行', 日: '复兴纪元488年-5月-1日' } },
    },
  ];
  for (const nc of singleNegCases) {
    const res = renderBoth({
      statData: makeFullPoolBase({
        day: '复兴纪元488年-8月-20日',
        expQuota: 1,
        expNames: ['远征甲'],
        extraRels: nc.extraRels,
        extraActive: nc.extraActive || {},
        imprints: nc.imprints,
        config: nc.config || {},
      }),
      nonSysCount: 22,
    });
    assert.doesNotMatch(res.update, /本轮新入池起念/, `负例不应触发破冰：${nc.label}`);
  }

  // V4-03b: 在场 0→1 保底严格优先于 P5 破冰（以 Patch 精确断言）
  const presentPriority = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-8月-20日', 地点: '王都·广场' },
      关系列表: {
        新在场同伴: { 在场: true, 好感度: 50, 身份: '牧师' },
        离场1: { 在场: false, 好感度: 30, 身份: '铁匠' },
        远征甲: { 在场: false, 好感度: 60, 身份: '探险家' },
        旧友破冰: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            离场1: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '修锻炉', 现状: '备料', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: true },
            远征甲: { 类型: '远征', 地点: '霜谷', 阶段: 1, 目标: '探遗迹', 现状: '赶路', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: true },
          },
          印记: {
            旧友破冰: { 事: '离开旧城', 向: '北上远行', 日: '复兴纪元488年-5月-1日' },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  const psPresentPriority = extractJsonPatches(presentPriority.update);
  assert.ok(psPresentPriority.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/新在场同伴'));
  assert.equal(psPresentPriority.some((p) => p.path === '/事件/群像助手/活跃/旧友破冰'), false);

  // V4-03c (L1): -35 带背景宿敌满 60 天对称破冰远征
  const rivalRebirth = renderBoth({
    statData: makeFullPoolBase({
      day: '复兴纪元488年-8月-20日',
      expQuota: 1,
      expNames: ['远征甲'],
      extraRels: {
        宿敌破冰: { 在场: false, 好感度: -35, 身份: '赏金猎人', 背景故事: '曾与主角争抢旧遗物' },
      },
      imprints: {
        宿敌破冰: { 事: '放弃伏击', 向: '转赴北境搜寻线索', 日: '复兴纪元488年-5月-1日' },
      },
    }),
    nonSysCount: 22,
  });
  assert.ok(extractJsonPatches(rivalRebirth.update).some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/宿敌破冰' && p.value?.类型 === '远征'));

  // V4-03d (M1): 常规满软上限(8) + 在场 0→1 候补 + 60 天印记并发时，优先执行 5.5 腾挪绝不让 P5 破冰占位推迟在场入池
  const evictVsRebirthSd = {
    世界: { 时间: '复兴纪元488年-8月-20日', 地点: '王都·广场' },
    关系列表: {
      新在场同伴: { 在场: true, 好感度: 50, 身份: '牧师' },
      旧友破冰: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
      远征甲: { 在场: false, 好感度: 60, 身份: '探险家' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          远征甲: { 类型: '远征', 地点: '霜谷', 阶段: 1, 目标: '探遗迹', 现状: '赶路', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: true },
        },
        印记: {
          旧友破冰: { 事: '离开旧城', 向: '北上远行', 日: '复兴纪元488年-5月-1日' },
        },
      },
    },
  };
  for (let i = 1; i <= 8; i += 1) {
    evictVsRebirthSd.关系列表[`离场槽${i}`] = { 在场: false, 好感度: 10 + i, 身份: '工匠' };
    evictVsRebirthSd.事件.群像助手.活跃[`离场槽${i}`] = {
      类型: '定居', 地点: '风车镇', 阶段: 1, 目标: `手艺${i}`, 现状: '筹备中', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: true,
    };
  }
  const evictVsRebirth = renderBoth({ statData: evictVsRebirthSd, nonSysCount: 22 });
  const psEvictVsRebirth = extractJsonPatches(evictVsRebirth.update);
  assert.ok(psEvictVsRebirth.some((p) => p.op === 'remove' && p.path.startsWith('/事件/群像助手/活跃/离场槽')), '满软上限且有在场候补时应先执行 5.5 腾挪');
  assert.equal(psEvictVsRebirth.some((p) => p.path === '/事件/群像助手/活跃/旧友破冰'), false, 'P5 破冰绝不得抢占 5.5 腾挪轮次');

  // V4-03e (M1): 重载更新轮（2 到期推进 + 1 退池）拦住 P5 破冰
  const heavySd = makeFullPoolBase({
    day: '复兴纪元488年-8月-20日',
    expQuota: 1,
    expNames: ['远征甲'],
    extraRels: {
      旧友破冰: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
    },
    extraActive: {
      离场1: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '修锻炉', 现状: '备料', 上次推进日: '复兴纪元488年-8月-15日', 上次推进轮: 1, 已获知: true },
      离场2: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '晒草药', 现状: '整理', 上次推进日: '复兴纪元488年-8月-15日', 上次推进轮: 1, 已获知: true },
      离场3: { 类型: '定居', 地点: '风车镇', 阶段: 4, 目标: '清货单', 现状: '已结账', 上次推进日: '复兴纪元488年-8月-15日', 上次推进轮: 1, 已获知: true },
    },
    imprints: {
      旧友破冰: { 事: '离开旧城', 向: '北上远行', 日: '复兴纪元488年-5月-1日' },
    },
  });
  const heavyRes = renderBoth({ statData: heavySd, nonSysCount: 22 });
  assert.equal(extractJsonPatches(heavyRes.update).some((p) => p.path === '/事件/群像助手/活跃/旧友破冰'), false, '重载更新轮不得触发 P5 破冰');

  // V4-04: 印记槽满载（10 条上限）且即将淘汰的旧印记恰为破冰者本人时，同轮仅发 1 次 remove 不重复
  const tenImprints = {};
  for (let i = 1; i <= 9; i += 1) {
    tenImprints[`高权${i}`] = { 事: `旧事${i}`, 向: `方向${i}`, 日: `复兴纪元488年-7月-${10 + i}日` };
  }
  tenImprints['撞名破冰'] = { 事: '告别港口', 向: '远赴南境', 日: '复兴纪元488年-5月-1日' };
  const extraRelsEvict = {
    撞名破冰: { 在场: false, 好感度: 30, 身份: '游侠' },
    退池入柜: { 在场: false, 命定契约: true, 好感度: 95, 身份: '骑士' },
  };
  for (let i = 1; i <= 9; i += 1) {
    extraRelsEvict[`高权${i}`] = { 在场: false, 命定契约: true, 好感度: 90, 身份: '剑士' };
  }
  const fullPoolEvict = makeFullPoolBase({
    day: '复兴纪元488年-8月-20日',
    expQuota: 1,
    expNames: ['远征甲'],
    extraRels: extraRelsEvict,
    imprints: tenImprints,
    config: { 印记上限: 10 },
  });
  fullPoolEvict.事件.群像助手.活跃['退池入柜'] = {
    类型: '流动', 地点: '雪原镇', 阶段: 4, 目标: '寻古剑', 现状: '已找回古剑', 上次推进日: '复兴纪元488年-7月-10日', 上次推进轮: 1, 已获知: false,
  };
  const evictRes = renderBoth({ statData: fullPoolEvict, nonSysCount: 22 });
  const psEvict = extractJsonPatches(evictRes.update);
  const removeSelfImprint = psEvict.filter((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/撞名破冰');
  assert.equal(removeSelfImprint.length, 1, '破冰清理与满载淘汰撞名时绝不可同轮发两条重复 remove');
});

test('V4-05. I-4 → I-8 续写桥边界：异地高权重进印记锚定当日、同城/未知地点/低好感领衔蹭高好感同行均不误入', () => {
  const res = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇·广场' },
      关系列表: {
        同城道别: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
        未知地点者: { 在场: false, 命定契约: true, 好感度: 90, 身份: '游侠' },
        低好感领衔: { 在场: false, 好感度: 10, 身份: '商贩' },
        高好感同行: { 在场: false, 命定契约: true, 好感度: 90, 身份: '剑士' },
        异地真核心: { 在场: false, 好感度: 45, 身份: '法师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            同城道别: { 类型: '远征', 地点: '风车镇·酒馆', 阶段: 4, 目标: '探查近郊', 现状: '已结束', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true },
            未知地点者: { 类型: '远征', 地点: '未知地点', 阶段: 4, 目标: '寻线索', 现状: '已结束', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true },
            低好感领衔: { 类型: '流动', 地点: '霜谷', 阶段: 4, 目标: '送货', 现状: '已送达', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true, 同行: ['高好感同行'] },
            异地真核心: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: '修复法阵', 现状: '已修复完毕', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.match(res.update, /以下离场重要角色已结案退池/);
  assert.doesNotMatch(res.update, /已超期结案退池/);
  const ps = extractJsonPatches(res.update);
  const impPatch = ps.find((p) => p.path === '/事件/群像助手/印记');
  assert.ok(impPatch && impPatch.value);
  assert.deepEqual(Object.keys(impPatch.value), ['异地真核心']);
  assert.equal(impPatch.value['异地真核心']['日'], '复兴纪元488年-5月-20日');

  // M5: 主场景 _worldLoc 为空或泛指地名（房间/未知地点）时，I-4→I-8 绝不可误判非同城
  for (const badWorldLoc of ['', '房间', '未知地点']) {
    const badLocRes = renderBoth({
      statData: {
        世界: { 时间: '复兴纪元488年-5月-20日', 地点: badWorldLoc },
        关系列表: { 异地真核心: { 在场: false, 命定契约: true, 好感度: 90, 身份: '法师' } },
        事件: {
          群像助手: {
            版本: 1,
            活跃: {
              异地真核心: { 类型: '流动', 地点: '雾港', 阶段: 4, 目标: '修复法阵', 现状: '已修复完毕', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true },
            },
          },
        },
      },
      nonSysCount: 22,
    });
    assert.equal(
      extractJsonPatches(badLocRes.update).some((p) => p.path.startsWith('/事件/群像助手/印记')),
      false,
      `主场景地点为 "${badWorldLoc}" 时绝不可误判非同城入印记`,
    );
  }
});

test('V4-06. 闭集 可同行 纯人名喂料：常规槽同城优先/硬排已知异地/无地点兜底，远征槽跨区且滤低好感，≤4人，无候选 +0 Token', () => {
  // 1) 常规槽：同城优先、双方已知异地硬排除、无资产地点兜底、截断至 4 人、排除负好感
  const normalPeer = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔甲: { 在场: false, 好感度: 30, 身份: '铁匠', 资产: { 铺: { 位置: '风车镇·东街', 描述: '铺子' } } },
        同城甲: { 在场: false, 好感度: 10, 身份: '药师', 资产: { 店: { 位置: '风车镇·南街', 描述: '药店' } } },
        同城契约: { 在场: false, 命定契约: true, 好感度: 5, 身份: '学者', 资产: { 屋: { 位置: '风车镇', 描述: '书屋' } } },
        异地排除: { 在场: false, 命定契约: true, 好感度: 95, 身份: '领主', 资产: { 堡: { 位置: '霜谷', 描述: '城堡' } } },
        无地点1: { 在场: false, 好感度: 28, 身份: '猎人' },
        无地点2: { 在场: false, 好感度: 20, 身份: '厨师' },
        无地点3: { 在场: false, 好感度: 15, 身份: '车夫' },
        反感排除: { 在场: false, 好感度: -5, 身份: '混混' },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {}, 配置: { 预约: { 领衔甲: '常规' } } } },
    },
    nonSysCount: 6,
  });
  const mNorm = normalPeer.update.match(/｜可同行：([^｜\n]+)/);
  assert.ok(mNorm, '常规槽应透出纯人名闭集 可同行');
  const namesNorm = mNorm[1].split('、');
  assert.equal(namesNorm.length, 4);
  assert.deepEqual(namesNorm, ['同城契约', '同城甲', '无地点1', '无地点2']);
  assert.ok(!namesNorm.includes('异地排除'));
  assert.ok(!namesNorm.includes('反感排除'));

  // 2) 远征槽：跨区可放行，过滤好感 < 20 非契约，保留低好感契约
  const expPeer = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        远征领衔: { 在场: false, 好感度: 60, 身份: '游侠', 资产: { 营: { 位置: '风车镇', 描述: '旧屋' } } },
        远征跨区高好感: { 在场: false, 好感度: 35, 身份: '骑士', 资产: { 堡: { 位置: '霜谷', 描述: '堡垒' } } },
        远征低好感排除: { 在场: false, 好感度: 15, 身份: '学徒', 资产: { 店: { 位置: '风车镇', 描述: '小店' } } },
        远征契约低好感: { 在场: false, 命定契约: true, 好感度: 5, 身份: '剑士', 资产: { 屋: { 位置: '雾港', 描述: '港口屋' } } },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {}, 配置: { 预约: { 远征领衔: '远征' } } } },
    },
    nonSysCount: 6,
  });
  const mExp = expPeer.update.match(/｜可同行：([^｜\n]+)/);
  assert.ok(mExp);
  const namesExp = mExp[1].split('、');
  assert.deepEqual(namesExp, ['远征契约低好感', '远征跨区高好感']);
  assert.ok(!namesExp.includes('远征低好感排除'));

  // 3) 全部其他角色均不合条件（已知异地）-> 不输出 可同行 且关断 单槽小队 同行 规范
  const noCand = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        领衔甲: { 在场: false, 好感度: 30, 身份: '铁匠', 资产: { 铺: { 位置: '风车镇', 描述: '铺子' } } },
        异地乙: { 在场: false, 好感度: 30, 身份: '药师', 资产: { 店: { 位置: '霜谷', 描述: '药店' } } },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 6,
  });
  assert.doesNotMatch(noCand.update, /可同行：/);
  assert.doesNotMatch(noCand.update, /单槽小队 `同行` 规范/);

  // 4) M2: 杀青静默期（postCloseQuiet）与本轮重逢演化（_unfreezeCandNameSet）绝不混入 可同行 闭集
  const m2Res = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
      关系列表: {
        领衔甲: { 在场: false, 好感度: 40, 身份: '铁匠' },
        杀青静默乙: { 在场: false, 好感度: 80, 身份: '骑士' },
        合法搭子丙: { 在场: false, 好感度: 30, 身份: '药师' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc-quiet', 主角名: '杀青静默乙', 季数: 1, 结局: '暂别远行', 结案日: '复兴纪元488年-5月-15日', 结案消息数: 4 },
            ],
          },
        },
        群像助手: { 版本: 1, 活跃: {}, 配置: { 预约: { 领衔甲: '常规' } } },
      },
    },
    nonSysCount: 10,
  });
  const mM2 = m2Res.update.match(/｜可同行：([^｜\n]+)/);
  assert.ok(mM2);
  assert.deepEqual(mM2[1].split('、'), ['合法搭子丙']);
});

test('V4-07. 防线 1：muted / blocked 父槽读侧释放 同行 占坑（零 Patch + 成员自由入池 + 前后端同源）', () => {
  const sd = {
    世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
    关系列表: {
      静默领衔: { 在场: false, 好感度: 50, 身份: '剑士' },
      被释放队友: { 在场: false, 好感度: 45, 身份: '药师' },
    },
    事件: {
      任务情报板: {
        羁绊: { 进行中: { 角色: '静默领衔', 档位: 50 } },
      },
      群像助手: {
        版本: 1,
        活跃: {
          静默领衔: { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '查案', 现状: '搜集线索', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5, 已获知: true, 同行: ['被释放队友'] },
        },
      },
    },
  };
  const out = renderBoth({ statData: sd, nonSysCount: 12 });
  const ps = extractJsonPatches(out.update);
  // 零 /同行 Patch，且 被释放队友 摆脱占坑可正常入池
  assert.equal(ps.some((p) => p.path.includes('/静默领衔/同行')), false, 'muted 父槽严禁发解绑 Patch');
  assert.ok(ps.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/活跃/被释放队友'), '被释放队友应摆脱占坑并可自由入池');

  // 前端 reader.js 与 actions.js buildPeerOwnerMap 同步释放占坑
  const vm = buildEnsembleViewModel({ statData: sd, chat: [] });
  const rPeer = vm.roster.find((r) => r.name === '被释放队友');
  assert.equal(rPeer.peerOwner, '', '前端名册不应将 muted 父槽的同行标为随其同行');
  const rosterMap = new Map(vm.roster.map((r) => [r.name, r]));
  const peerMap = buildPeerOwnerMap(sd.事件.群像助手.活跃, { rosterMap });
  assert.equal(peerMap.has('被释放队友'), false, 'buildPeerOwnerMap 须同步跳过 muted 父槽');
});

test('V4-08. 防线 2-4：空冷却不饿死、上次传闻.人 精准防串槽、5 秒撤回过滤 blocked/删隐/upstreamRelease 保留 muted', () => {
  // 防线 2: 空冷却 {} 且全员 0 好感在场陌生人 -> 不被防过客门卡死，允许在场首人入池
  const emptyCd = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: { 陌生旅伴: { 在场: true, 好感度: 0, 身份: '路人' } },
      事件: { 群像助手: { 版本: 1, 活跃: {}, 冷却: {} } },
    },
    nonSysCount: 4,
  });
  assert.match(emptyCd.update, /活跃\/陌生旅伴/);

  // 防线 3: 上次传闻.人 = '甲' 时，不误杀 '乙' 的期待汇合窗口；老存档缺 人 时仍降级抑制
  const baseReunionSd = (lastRumor) => ({
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇·酒馆' },
    关系列表: {
      甲: { 在场: false, 好感度: 60, 身份: '剑士' },
      乙: { 在场: false, 好感度: 60, 身份: '药师' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          乙: { 类型: '流动', 地点: '雾港', 阶段: 3, 目标: '寻药', 现状: '已打听到药材线索', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 14, 已获知: true },
        },
        上次传闻: lastRumor,
        配置: { 汇合: { 乙: 10 } },
      },
    },
  });
  const byOther = renderBoth({
    statData: baseReunionSd({ 日: '复兴纪元488年-5月-19日', 轮: 14, 人: '甲' }),
    nonSysCount: 30, // turnIndex = 15
  });
  assert.match(byOther.plot, /期待汇合|重逢契机/, '甲的传闻绝不可误杀乙的期待汇合');
  const vmOther = buildEnsembleViewModel({
    statData: baseReunionSd({ 日: '复兴纪元488年-5月-19日', 轮: 14, 人: '甲' }),
    chat: Array.from({ length: 30 }, (_, i) => ({ is_system: false, is_user: i % 2 === 1, mes: 'x' })),
  });
  assert.equal(vmOther.groups.absent.find((c) => c.name === '乙').reunionActive, true);

  const bySelf = renderBoth({
    statData: baseReunionSd({ 日: '复兴纪元488年-5月-19日', 轮: 14, 人: '乙' }),
    nonSysCount: 30,
  });
  assert.equal(bySelf.plot, '', '乙自己发过传闻后应在窗口内抑制重复催促');

  // 后端 26-rumor-mail.js 老存档缺 人 字段时同步降级抑制
  const byLegacyNoName = renderBoth({
    statData: baseReunionSd({ 日: '复兴纪元488年-5月-19日', 轮: 14 }),
    nonSysCount: 30,
  });
  assert.equal(byLegacyNoName.plot, '', '后端老存档缺 上次传闻.人 时须优雅降级抑制');

  assert.equal(
    isReunionActive({ name: '乙', retiring: false, muted: false, present: false, blocked: false, known: true }, 10, 15, {
      hasValidRumorTurn: true, lastRumorTurn: 14, lastRumorName: '',
    }),
    false,
    '老存档缺 人 字段时优雅降级保持抑制',
  );

  // 防线 4 + L3: restoreActiveWithPeerFilter 过滤 blocked/删隐/upstreamRelease（含 relRawTotal === 0 兜底），保留纯 muted 同行者
  const undoRoot = { 版本: 1, 活跃: {}, 配置: { 屏蔽: ['兜底屏蔽己'] } };
  const rosterMap = new Map([
    ['合法甲', { name: '合法甲', blocked: false, isStoryMuted: false, upstreamRelease: false }],
    ['纯静默乙', { name: '纯静默乙', blocked: false, isStoryMuted: true, upstreamRelease: false }],
    ['屏蔽丙', { name: '屏蔽丙', blocked: true, isStoryMuted: false, upstreamRelease: false }],
    ['退场丁', { name: '退场丁', blocked: false, isStoryMuted: true, upstreamRelease: true }],
  ]);
  const restored = restoreActiveWithPeerFilter(
    undoRoot,
    '领衔主',
    { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '寻人', 现状: '打听中', 同行: ['屏蔽丙', '退场丁', '已删戊', '纯静默乙'] },
    { relRawTotal: 4, rosterMap },
  );
  assert.deepEqual(restored['同行'], ['纯静默乙']);
  const restoredEmptyRel = restoreActiveWithPeerFilter(
    { 版本: 1, 活跃: {}, 配置: { 屏蔽: ['兜底屏蔽己'] } },
    '领衔空',
    { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '寻人', 现状: '打听中', 同行: ['兜底屏蔽己', '正常庚'] },
    { relRawTotal: 0, rosterMap: new Map() },
  );
  assert.deepEqual(restoredEmptyRel['同行'], ['正常庚'], 'relRawTotal===0 时也应过滤 undoRoot 配置.屏蔽');
});

test('V4-09/10. 前端 +1 软溢位兼容（2/1）与迷雾防同行剧透 + 同行按钮点跳名册', async () => {
  const sd = {
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
    关系列表: {
      远征甲: { 在场: false, 好感度: 60, 身份: '骑士' },
      远征破冰乙: { 在场: false, 好感度: 55, 身份: '游侠' },
      同行星: { 在场: false, 好感度: 40, 身份: '乐师' },
      空闲丙: { 在场: false, 好感度: 30, 身份: '商人' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          远征甲: { 类型: '远征', 地点: '霜谷', 阶段: 2, 目标: '查遗迹', 现状: '赶路中', 上次推进日: '复兴纪元488年-5月-18日', 上次推进轮: 5, 已获知: true, 同行: ['同行星'] },
          远征破冰乙: { 类型: '远征', 地点: '雾港', 阶段: 1, 目标: '续旧程', 现状: '整装', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 6, 已获知: false },
        },
      },
    },
  };
  const vm = buildEnsembleViewModel({ statData: sd, chat: [] });
  assert.equal(vm.counts.expedition, 2);
  assert.equal(vm.counts.expeditionMax, 1);
  assert.equal(vm.groups.expedition.length, 2);

  // actions.js 溢位态 2/1 下直插被拦截、预约放行
  let currentSd = structuredClone(sd);
  const mockHostWin = {};
  const committer = createCommitter({
    getParentWindow: () => mockHostWin,
    getMvuApi: () => ({
      getMvuData: () => ({ stat_data: structuredClone(currentSd) }),
      replaceMvuData: async (next) => { currentSd = structuredClone(next.stat_data); return true; },
    }),
    isGenerating: () => false,
    getFloorSignature: () => ({ chatId: 'c1', msgId: 1, swipeId: 0, chatCount: 1 }),
    getChatArray: () => [],
    getEventHooks: () => null,
    saveChat: async () => {},
    refreshLastMessage: async () => {},
    replySettleMs: 0,
  });
  const actions = createEnsembleActions({ committer });
  const insRes = await actions.directInsertActive('空闲丙', '远征', '南下经商');
  assert.equal(insRes.ok, false, '2/1 软溢位态严禁直插抢占系统专属远征席');
  const resRes = await actions.reserveTrack('空闲丙', '远征');
  assert.equal(resRes.ok, true, '2/1 软溢位态允许排队预约下回远征');

  // render.js：2/1 软溢位显示「含保留席」、隐藏远行直约按钮；已获知卡片同行名可点击跳名册并重置筛选展开
  const { getRootEl, bodyEl, rosterListEl, mockWin, mockDoc, makeNode } = makeMockDom();
  const panel = mountPanel(mockWin, mockDoc, {
    getChatId: () => 'chat-v040',
    readViewModel: () => vm,
    getActions: () => ({}),
    readStorage: () => '',
    writeStorage() {},
    queryRemoteTags: async () => ({ ok: true, tags: [], noSupportedReleaseYet: true }),
  });
  panel.open();

  assert.ok(bodyEl.innerHTML.includes('远行 2/1'));
  assert.ok(bodyEl.innerHTML.includes('名额可调 1~3 人 · 含保留席'));
  assert.equal(bodyEl.innerHTML.includes('+ 安排一位伙伴启程远行'), false, '溢位态应隐藏安排远行占位按钮');
  assert.ok(bodyEl.innerHTML.includes('class="ea-peer-link" data-action="jump-roster" data-filter="all" data-query="同行星" data-expand="同行星"'));

  // 点击同行按钮直接切入名册、重置筛选并展开「同行星」
  getRootEl().dispatch('click', {
    target: makeNode('button', { 'data-action': 'jump-roster', 'data-filter': 'all', 'data-query': '同行星', 'data-expand': '同行星' }),
  });
  assert.ok(bodyEl.innerHTML.includes('value="同行星"'), '点击同行按钮须将同行名写入名册搜索框');
  assert.ok(bodyEl.innerHTML.includes('随远征甲同行'), '点击同行按钮须在名册中定位并展示同行者');
  assert.ok(bodyEl.innerHTML.includes('ea-roster-expand'), '点击同行按钮须默认展开该角色名册卡片');
  assert.ok(bodyEl.innerHTML.includes('当前正随 远征甲 同行'), '展开区须展示该同行者的完整同行提示');

  // M4: 再点不带 data-query 的常规 jump-roster 入口，须清空旧搜索词与旧展开态
  getRootEl().dispatch('click', {
    target: makeNode('button', { 'data-action': 'jump-roster', 'data-filter': 'available' }),
  });
  assert.equal(bodyEl.innerHTML.includes('value="同行星"'), false, '无 data-query 跳转名册时必须清空残留搜索词');
  assert.equal(bodyEl.innerHTML.includes('ea-roster-expand'), false, '无 data-query 跳转名册时必须收起旧展开卡片');

  // 2/1 软溢位态下误点暂别一位远征角色（跌回 1/1），5 秒撤回须允许无损恢复原 2/1 软溢位席
  const retireRes = await actions.retireActive('远征破冰乙');
  assert.equal(retireRes.ok, true);
  assert.equal(typeof retireRes.undoFn, 'function');
  const undoRes = await retireRes.undoFn();
  assert.equal(undoRes.ok, true, '2/1 软溢位态下暂别后的 5 秒撤回须允许无损恢复原保留席');

  // M3 端到端撤回闭环：retireActive().undoFn() 过滤 blocked/upstreamRelease、保留纯 muted，且静默父槽键序在前时与 sanitizeEnsembleRoot 同口径不造物理冲突
  let e2eSd = {
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
    关系列表: {
      静默父槽L: { 在场: false, 好感度: 50, 身份: '骑士' },
      被撤回槽N: { 在场: false, 好感度: 50, 身份: '游侠' },
      冲突同行P: { 在场: false, 好感度: 40, 身份: '药师' },
      纯静默同行Q: { 在场: false, 好感度: 40, 身份: '学者' },
    },
    事件: {
      任务情报板: {
        羁绊: { 进行中: { 角色: '静默父槽L', 档位: 50 } },
      },
      群像助手: {
        版本: 1,
        活跃: {
          静默父槽L: { 类型: '流动', 地点: '霜谷', 阶段: 2, 目标: '查案', 现状: '查访中', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 5, 已获知: true, 同行: ['冲突同行P'] },
          被撤回槽N: { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '寻物', 现状: '问询中', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 5, 已获知: true, 同行: ['纯静默同行Q'] },
        },
      },
    },
  };
  const e2eCommitter = createCommitter({
    getParentWindow: () => ({}),
    getMvuApi: () => ({
      getMvuData: () => ({ stat_data: structuredClone(e2eSd) }),
      replaceMvuData: async (next) => { e2eSd = structuredClone(next.stat_data); return true; },
    }),
    isGenerating: () => false,
    getFloorSignature: () => ({ chatId: 'c2', msgId: 2, swipeId: 0, chatCount: 2 }),
    getChatArray: () => [],
    getEventHooks: () => null,
    saveChat: async () => {},
    refreshLastMessage: async () => {},
    replySettleMs: 0,
  });
  const e2eActions = createEnsembleActions({ committer: e2eCommitter });
  const r2 = await e2eActions.retireActive('被撤回槽N');
  assert.equal(r2.ok, true);
  // 期间 纯静默同行Q 切入 50 档羁绊（纯 muted），撤回时仍应保留；而若改写为带物理占位冲突的 冲突同行P，则与 sanitizeEnsembleRoot 保持一致被滤掉不产生双写竞态
  e2eSd.事件.任务情报板.羁绊.进行中 = { 角色: '纯静默同行Q', 档位: 50 };
  const u2 = await r2.undoFn();
  assert.equal(u2.ok, true);
  assert.deepEqual(e2eSd.事件.群像助手.活跃['被撤回槽N']['同行'], ['纯静默同行Q'], '端到端 5 秒撤回应保留纯 muted 同行者');

  const conflictRestored = restoreActiveWithPeerFilter(
    e2eSd.事件.群像助手,
    '新撤回槽M',
    { 类型: '流动', 地点: '雾港', 阶段: 2, 目标: '寻物', 现状: '问询中', 同行: ['冲突同行P', '纯静默同行Q'] },
    { relRawTotal: 4, rosterMap: new Map(buildEnsembleViewModel({ statData: e2eSd, chat: [] }).roster.map((r) => [r.name, r])) },
  );
  assert.equal(conflictRestored['同行'], undefined, '静默父槽物理键序已占有的 冲突同行P 与已被占的 纯静默同行Q 均应被物理去重滤掉，与 sanitizeEnsembleRoot 同口径');
});

test('V4-11. test.5 纯减法防错位改写：去除开头老角色点名，纯新入池轮不输出推进更新标准键指令', () => {
  // 1) 纯新入池轮（池内已有未到期角色 + 无到期推进 + 无在场同步）
  const enrollOnlyRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        老角色甲: { 在场: false, 好感度: 50, 身份: '铁匠' },
        新角色乙: { 在场: false, 好感度: 60, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            老角色甲: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '修锻炉', 现状: '备料中', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.doesNotMatch(enrollOnlyRes.update, /已有活跃角色：/, '开头不得白熊点名未到期老角色');
  assert.match(enrollOnlyRes.update, /严禁改写下方未列出的其他已有活跃角色/);
  assert.doesNotMatch(enrollOnlyRes.update, /每次推进仅按子路径更新既有标准键/, '纯新入池轮不得输出推进更新指令');
  assert.doesNotMatch(enrollOnlyRes.update, /保留原目标与现状中已确立的具体事物/, '纯新入池轮不得出现原目标保留指令');
  assert.match(enrollOnlyRes.update, /仅使用标准键，严禁新增自定义字段/);
  assert.doesNotMatch(enrollOnlyRes.update, /覆写原值不追加历史/, '纯新入池且无在场同步轮不提示覆写原值');

  // 2) 纯新入池 + 在场同步并存轮（仍无到期推进，但需兜底覆写原值说明）
  const enrollWithPresentSync = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        在场老友: { 在场: true, 好感度: 70, 身份: '乐师' },
        新角色乙: { 在场: false, 好感度: 60, 身份: '药师' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场老友: { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '谱新曲', 现状: '采风中', 上次推进日: '复兴纪元488年-5月-20日', 上次推进轮: 10, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
    lastUserMes: '我们去看看在场老友的乐谱写得怎么样了。',
  });
  assert.doesNotMatch(enrollWithPresentSync.update, /每次推进仅按子路径更新既有标准键/);
  assert.match(enrollWithPresentSync.update, /覆写原值不追加历史/);

  // 3) 含到期推进轮：保留完整推进更新标准键与保留原事物指令
  const advanceRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: {
        到期老友: { 在场: false, 好感度: 60, 身份: '商人' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            到期老友: { 类型: '流动', 地点: '雾港', 阶段: 1, 目标: '谈商路', 现状: '初抵码头', 上次推进日: '复兴纪元488年-5月-15日', 上次推进轮: 5, 已获知: true },
          },
        },
      },
    },
    nonSysCount: 22,
  });
  assert.match(advanceRes.update, /每次推进仅按子路径更新既有标准键/);
  assert.match(advanceRes.update, /保留原目标与现状中已确立的具体事物/);
});

test('V4-12. 2/1 远征软溢位下 retireActive 与 switchTrack 的 5 秒撤回可正常恢复，且普通 1/1 不可借撤回卡出软溢位', async () => {
  let sd = {
    世界: { 时间: '复兴纪元488年-8月-20日', 地点: '王都' },
    关系列表: {
      远征甲: { 在场: false, 好感度: 60, 身份: '探险家' },
      破冰乙: { 在场: false, 好感度: 55, 身份: '流浪剑士' },
      候补丙: { 在场: false, 好感度: 50, 身份: '游侠' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          远征甲: { 类型: '远征', 地点: '霜谷', 阶段: 2, 目标: '探遗迹', 现状: '扎营', 上次推进日: '复兴纪元488年-8月-18日', 上次推进轮: 9, 已获知: true },
          破冰乙: { 类型: '远征', 地点: '北境', 阶段: 1, 目标: '追查旧商路', 现状: '刚启程', 上次推进日: '复兴纪元488年-8月-20日', 上次推进轮: 10, 已获知: false },
        },
      },
    },
  };
  const committer = createCommitter({
    getParentWindow: () => ({}),
    getMvuApi: () => ({
      getMvuData: () => ({ stat_data: structuredClone(sd) }),
      replaceMvuData: async (next) => { sd = structuredClone(next.stat_data); return true; },
    }),
    isGenerating: () => false,
    getFloorSignature: () => ({ chatId: 'c-ovf', msgId: 10, swipeId: 0, chatCount: 20 }),
    getChatArray: () => [],
    getEventHooks: () => null,
    saveChat: async () => {},
    refreshLastMessage: async () => {},
    replySettleMs: 0,
  });
  const actions = createEnsembleActions({ committer });

  // 1) 2/1 软溢位下暂别破冰乙 -> 5 秒撤回必须成功恢复为 2/1
  const rRetire = await actions.retireActive('破冰乙');
  assert.equal(rRetire.ok, true);
  assert.equal(Boolean(sd.事件.群像助手.活跃['破冰乙']), false);
  const uRetire = await rRetire.undoFn();
  assert.equal(uRetire.ok, true, '2/1 软溢位下暂别后的 5 秒撤回必须允许恢复');
  assert.equal(sd.事件.群像助手.活跃['破冰乙']?.['类型'], '远征');

  // 2) 2/1 软溢位下换轨破冰乙 -> 5 秒撤回必须成功恢复为 2/1
  const rSwitch = await actions.switchTrack('破冰乙', '常规');
  assert.equal(rSwitch.ok, true);
  assert.equal(Boolean(sd.事件.群像助手.活跃['破冰乙']), false);
  const uSwitch = await rSwitch.undoFn();
  assert.equal(uSwitch.ok, true, '2/1 软溢位下换轨后的 5 秒撤回必须允许恢复');
  assert.equal(sd.事件.群像助手.活跃['破冰乙']?.['类型'], '远征');

  // 3) 非软溢位 1/1 下暂别 -> 安排新人占满 1/1 -> 旧撤回必须被拦住，严禁卡出虚假 2/1
  delete sd.事件.群像助手.活跃['破冰乙'];
  const rNormal = await actions.retireActive('远征甲');
  assert.equal(rNormal.ok, true);
  const rEnroll = await actions.directInsertActive('候补丙', '远征', '北上寻线索');
  assert.equal(rEnroll.ok, true);
  const uNormal = await rNormal.undoFn();
  assert.equal(uNormal.ok, false, '非软溢位 1/1 被占满后不可借撤回挤成 2/1');
  assert.equal(Boolean(sd.事件.群像助手.活跃['远征甲']), false);
});
