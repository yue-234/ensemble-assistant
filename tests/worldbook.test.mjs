import test from 'node:test';
import assert from 'node:assert/strict';
import ejs from 'ejs';
import {
  PLOT_ORDER,
  UPDATE_ORDER,
  VERSION,
  assembleWorldbookSource,
  buildWorldbookJson,
} from '../build.mjs';

const SOURCE = assembleWorldbookSource();
const WB_JSON = buildWorldbookJson(SOURCE, VERSION);
const PLOT_TPL = WB_JSON.entries['0'].content;
const UPDATE_TPL = WB_JSON.entries['1'].content;

/**
 * 构造符合 SillyTavern 真实结构的聊天记录：
 * - hasGreeting=true 时，索引 0 为开场白 AI0（is_user:false），后续按 U1, AI1, U2, AI2... 交替；
 * - 首 roll 生成第 k 轮时，nonSysCount = 2k（末尾为 Uk, is_user:true）；
 * - Swipe 重 roll 第 k 轮时，nonSysCount = 2k + 1（末尾为旧 AIk, is_user:false）。
 */
function makeChat(nonSysCount, { sysCount = 0, lastUserMes = '', lastAiMes = '', hasGreeting = true } = {}) {
  const list = [];
  for (let i = 0; i < sysCount; i += 1) {
    list.push({ is_system: true, is_user: false, mes: `sys-${i}` });
  }
  const nonSys = [];
  for (let i = 0; i < nonSysCount; i += 1) {
    const isUser = hasGreeting ? i % 2 === 1 : i % 2 === 0;
    nonSys.push({ is_system: false, is_user: isUser, mes: `${isUser ? 'user' : 'ai'}-${i}` });
  }
  if (lastUserMes) {
    for (let i = nonSys.length - 1; i >= 0; i -= 1) {
      if (nonSys[i].is_user) {
        nonSys[i].mes = lastUserMes;
        break;
      }
    }
  }
  if (lastAiMes) {
    for (let i = nonSys.length - 1; i >= 0; i -= 1) {
      if (!nonSys[i].is_user) {
        nonSys[i].mes = lastAiMes;
        break;
      }
    }
  }
  return list.concat(nonSys);
}

function renderBoth({
  statData = {},
  nonSysCount = 2,
  sysCount = 0,
  lastUserMes = '',
  lastAiMes = '',
  hasGreeting = true,
  chat = null,
  noST = false,
} = {}) {
  const resolvedChat = chat || makeChat(nonSysCount, { sysCount, lastUserMes, lastAiMes, hasGreeting });
  const ctx = {
    getvar: (key, opts) => {
      if (key === 'stat_data') return statData;
      return opts && 'defaults' in opts ? opts.defaults : undefined;
    },
    SillyTavern: noST
      ? undefined
      : {
          getContext: () => ({ chat: resolvedChat }),
        },
  };
  return {
    plot: ejs.render(PLOT_TPL, ctx),
    update: ejs.render(UPDATE_TPL, ctx),
    all: ejs.render(SOURCE, ctx),
  };
}

/** 从 update 模板输出中提取所有内联 JSON Patch 字面量并执行真实 JSON.parse 校验。 */
function extractJsonPatches(text) {
  const matches = [...text.matchAll(/`(\{"op":[^`\r\n]+\})`/g)];
  return matches.map((m) => JSON.parse(m[1]));
}

test('1. 双条目世界书结构与槽位红线正确', () => {
  const e0 = WB_JSON.entries['0'];
  const e1 = WB_JSON.entries['1'];
  assert.equal(e0.position, 4);
  assert.equal(e0.role, 0);
  assert.equal(e0.depth, 1);
  assert.equal(e0.constant, true);
  assert.equal(e0.preventRecursion, true);
  assert.equal(e0.order, PLOT_ORDER);
  assert.match(e0.comment, /^\[mvu_plot\]群像助手-剧情引导v/);

  assert.equal(e1.position, 4);
  assert.equal(e1.role, 0);
  assert.equal(e1.depth, 1);
  assert.equal(e1.constant, true);
  assert.equal(e1.preventRecursion, true);
  assert.equal(e1.order, UPDATE_ORDER);
  assert.match(e1.comment, /^\[mvu_plot\]群像助手-变量更新v/);
});

test('2. 空关系列表与无触发回合严格输出空串（真 +0 Token）', () => {
  const empty = renderBoth({
    statData: { 世界: { 时间: '复兴纪元488年-4月-16日-星期四-10:00', 地点: '白鸦镇' }, 关系列表: {}, 事件: {} },
    nonSysCount: 2,
  });
  assert.equal(empty.plot, '');
  assert.equal(empty.update, '');

  const quiet = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日-星期四-10:00', 地点: '白鸦镇' },
      关系列表: {
        甲: { 在场: false, 好感度: 50 },
        乙: { 在场: false, 好感度: 40 },
        丙: { 在场: false, 好感度: 30 },
        丁: { 在场: false, 好感度: 20 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            甲: { 类型: '定居', 地点: '白鸦镇', 阶段: 1, 目标: '修屋顶', 现状: '买瓦', 上次推进日: '复兴纪元488年-4月-15日', 已获知: true },
            乙: { 类型: '流动', 地点: '黑沼镇', 阶段: 2, 目标: '护送商队', 现状: '整备', 上次推进日: '复兴纪元488年-4月-15日', 已获知: true },
            丙: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: '整理旧书', 现状: '分类', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
            丁: { 类型: '定居', 地点: '港城', 阶段: 3, 目标: '扩建摊位', 现状: '谈租约', 上次推进日: '复兴纪元488年-4月-13日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(quiet.plot, '');
  assert.equal(quiet.update, '');
});

test('3. 开局首次初始化无冲突路径指令、含完整 7 字段契约与 OTHER SPECIFIC REQUIREMENTS 授权', () => {
  const { plot, update, all } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日-星期四-14:00', 地点: '银松镇' },
      关系列表: {
        普通在场: { 在场: true, 命定契约: false, 好感度: 30, 身份: '酒馆侍女' },
        契约在场: { 在场: true, 命定契约: true, 好感度: 15, 身份: '游侠' },
        高好感离场: { 在场: false, 命定契约: true, 好感度: 80, 身份: '铁匠' },
        隐藏角色: { 在场: true, _隐藏: true, 命定契约: true, 好感度: 100 },
      },
      事件: {},
    },
    nonSysCount: 2,
  });

  assert.match(plot, /^<群像动态>[\s\S]*<\/群像动态>$/);
  assert.match(plot, /同场多名角色时/);
  assert.match(plot, /领队式交互/);
  assert.match(plot, /也不刻意用生硬反问收尾/);

  assert.match(update, /^<群像状态更新协议>[\s\S]*<\/群像状态更新协议>$/);
  assert.match(update, /OTHER SPECIFIC REQUIREMENTS/);
  assert.match(update, /首次初始化：直接用 1 条 `insert` 创建 `\/事件\/群像助手`/);
  assert.match(update, /直接并入上方单条 `insert \/事件\/群像助手` 的 `活跃` 内，不另写子路径 Patch/);
  assert.doesNotMatch(update, /对 `\/事件\/群像助手\/活跃\/<角色名>` 执行 `insert`/);
  assert.match(update, /对象键固定为 `类型`（仅填 `"定居"` 或 `"流动"`：[^）]+）、`地点`、`阶段`（固定 `1`）、`目标`、`现状`、`上次推进日`（固定 `"复兴纪元488年-4月-16日"`）、`已获知`/);
  assert.match(update, /\* 契约在场（参考 `类型`：流动（以实际落脚态为准）｜参考 `地点`：银松镇｜身份：游侠｜固定 `已获知`: `true`）/);
  assert.doesNotMatch(update, /普通在场/);
  assert.doesNotMatch(update, /高好感离场/);
  assert.doesNotMatch(update, /隐藏角色/);
  // @role all 双块输出间有换行分隔，不粘连
  assert.match(all, /<\/群像动态>\n<群像状态更新协议>/);
});

test('4. 4 人共用池硬配额、平衡交替填充、排序链路与临时借位', () => {
  // 1 在场 + 0 离场 -> 优先补离场以保持平衡；同时测排序：affection=20 优先于 19，同好感 hasBg 优先
  const balanceRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 60 },
        在场2: { 在场: true, 命定契约: true, 好感度: 95 },
        离场低好感: { 在场: false, 好感度: '19', 背景故事: '有背景' },
        离场无背景: { 在场: false, 好感度: '20' },
        离场有背景: { 在场: false, 好感度: '20', 背景故事: '守林人出身' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'A', 现状: 'a', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.match(balanceRes.update, /\* 离场有背景（/);
  assert.doesNotMatch(balanceRes.update, /\* 离场无背景/);
  assert.doesNotMatch(balanceRes.update, /\* 在场2/);

  // 2 在场 + 0 离场，全场无离场候选 -> 允许第 3 名在场临时借位
  const resBorrow = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 60 },
        在场2: { 在场: true, 好感度: 55 },
        在场3: { 在场: true, 好感度: 40, 身份: '学者' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'A', 现状: 'a', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            在场2: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'B', 现状: 'b', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.match(resBorrow.update, /\* 在场3（参考 `类型`：定居（以实际落脚态为准）｜参考 `地点`：银松镇/);

  // 1 在场 + 2 离场且无第 2 名在场候选，离场已达 2 席上限时不反占第 4 个在场保留位
  const noAbsentBorrow = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 60 },
        离场1: { 在场: false, 好感度: 50 },
        离场2: { 在场: false, 好感度: 45 },
        离场3: { 在场: false, 好感度: 40 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场1: { 类型: '流动', 地点: '银松镇', 阶段: 1, 目标: 'A', 现状: 'a', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            离场1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'B', 现状: 'b', 上次推进日: '复兴纪元488年-4月-16日', 已获知: false },
            离场2: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'C', 现状: 'c', 上次推进日: '复兴纪元488年-4月-16日', 已获知: false },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(noAbsentBorrow.update, '');
});

test('5. 离场非契约透传喜爱/短背景/优先带位置资产，绝不泄露 _隐藏 资产', () => {
  const longBg = '一二三四五六七八九十'.repeat(8);
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: {
        离场老板娘: {
          在场: false,
          命定契约: false,
          好感度: 45,
          身份: '铁匠铺店主',
          喜爱: '红酒、锻造古谱',
          背景故事: longBg,
          资产: {
            秘密金库: { 位置: '地下密室', _隐藏: true },
            旧马车: { 位置: '' },
            备胎零件箱: { 位置: '' },
            炉火工坊: { 位置: '黑沼镇东街', _隐藏: false },
          },
        },
      },
      事件: {},
    },
    nonSysCount: 4,
  });

  // 即使带位置的资产排在第 4 位，仍能正确提取为参考地点并优先展示在摘要前 2 项中
  assert.match(update, /参考 `地点`：黑沼镇东街/);
  assert.match(update, /喜爱：红酒、锻造古谱/);
  assert.match(update, /背景摘录：.{60}…/);
  assert.match(update, /名下资产：炉火工坊（黑沼镇东街）、旧马车/);
  assert.doesNotMatch(update, /秘密金库/);
  assert.doesNotMatch(update, /地下密室/);
  assert.doesNotMatch(update, /备胎零件箱/);
  assert.match(update, /固定 `已获知`: `false`/);

  // 已缔结契约的离场角色不重复透传摘要
  const contractedRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: {
        契约离场: {
          在场: false,
          命定契约: true,
          好感度: 90,
          身份: '骑士',
          喜爱: '黑茶',
          背景故事: '曾守卫北境要塞多年',
          资产: { 庄园: { 位置: '北境' } },
        },
      },
      事件: {},
    },
    nonSysCount: 4,
  });
  assert.doesNotMatch(contractedRes.update, /喜爱：/);
  assert.doesNotMatch(contractedRes.update, /背景摘录：/);
  assert.doesNotMatch(contractedRes.update, /名下资产：/);
});

test('6. 离场分周期推进（流动 2 天 / 定居 7 天）且单轮硬顶 2 节点，跨纪元与时间倒退安全忽略', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: {
        流动到期A: { 在场: false },
        流动未满: { 在场: false },
        定居到期B: { 在场: false },
        流动超久C: { 在场: false },
        跨纪元D: { 在场: false },
        倒退E: { 在场: false },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            流动到期A: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '找船', 现状: '打听', 上次推进日: '复兴纪元488年-4月-18日', 已获知: true },
            流动未满: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '买药', 现状: '比价', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true },
            定居到期B: { 类型: '定居', 地点: '黑沼镇', 阶段: 2, 目标: '修坊', 现状: '备料', 上次推进日: '复兴纪元488年-4月-10日', 已获知: true },
            流动超久C: { 类型: '流动', 地点: '边城', 阶段: 2, 目标: '寻人', 现状: '追踪', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
            跨纪元D: { 类型: '流动', 地点: '古遗迹', 阶段: 1, 目标: '考古', 现状: '待定', 上次推进日: '旧神纪元488年-4月-01日', 已获知: true },
            倒退E: { 类型: '流动', 地点: '边城', 阶段: 1, 目标: '休整', 现状: '待定', 上次推进日: '复兴纪元488年-4月-25日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });

  assert.match(update, /本轮离场到期推进/);
  assert.match(update, /按子路径用 `replace`、缺失键用 `insert`/);
  assert.match(update, /\* 流动超久C（流动｜当前地点：边城｜阶段 2 → 3｜.*｜已过 6 天）/);
  assert.match(update, /\* 定居到期B（定居｜当前地点：黑沼镇｜阶段 2 → 3｜.*｜已过 10 天）/);
  assert.match(update, /已有活跃角色：流动到期A、流动未满、定居到期B、流动超久C、跨纪元D、倒退E/);
  assert.doesNotMatch(update, /\* 流动到期A/);
  assert.doesNotMatch(update, /\* 流动未满/);
  assert.doesNotMatch(update, /\* 跨纪元D/);
  assert.doesNotMatch(update, /\* 倒退E/);
  assert.doesNotMatch(update, /观望|暂缓/);
});

test('7. 在场角色冻结后台走表 + 降频防常驻 + 末条用户消息提及唤醒极简瘦身同步', () => {
  const statData = {
    世界: { 时间: '复兴纪元488年-5月-20日', 地点: '王都' },
    关系列表: {
      随行骑士: { 在场: true, 好感度: 70 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          随行骑士: { 类型: '流动', 地点: '王都', 阶段: 2, 目标: '重铸配剑', 现状: '寻找秘银', 上次推进日: '复兴纪元488年-4月-01日', 已获知: true },
        },
      },
    },
  };

  // 非节拍轮且用户未点名 -> 冻结走表且严格空串 +0 Token
  const silentTurn = renderBoth({ statData, nonSysCount: 4, lastUserMes: '我先去集市买几瓶药水。' });
  assert.equal(silentTurn.plot, '');
  assert.equal(silentTurn.update, '');

  // 非节拍轮但用户点名 -> 精准唤醒极简瘦身同步，强调按子路径 replace 不整块覆写
  const mentionedTurn = renderBoth({ statData, nonSysCount: 4, lastUserMes: '随行骑士，我们去铁匠铺看看秘银吧。' });
  assert.equal(mentionedTurn.plot, '');
  assert.doesNotMatch(mentionedTurn.update, /本轮离场到期推进/);
  assert.doesNotMatch(mentionedTurn.update, /演进风格/);
  assert.doesNotMatch(mentionedTurn.update, /公共事实一致性/);
  assert.match(mentionedTurn.update, /按子路径用 `replace` 更新 `目标`\/`阶段`\/`现状`/);
  assert.match(mentionedTurn.update, /严禁整块覆写角色对象/);
  assert.match(mentionedTurn.update, /仅重逢提及后台近况不视为新进展/);

  // 节拍轮（turn 1）即使未点名也正常放行极简同步
  const beatTurn = renderBoth({ statData, nonSysCount: 2, lastUserMes: '今天天气不错。' });
  assert.match(beatTurn.plot, /群像基调:/);
  assert.match(beatTurn.update, /在场目标按需同步/);
  assert.doesNotMatch(beatTurn.update, /演进风格/);
});

test('8. 重逢自然展露 + 特殊字符（" \\ / ~）角色名 JSON.parse 强校验 + 字符串 "false" 兼容', () => {
  const specialName = '莉娜"红狐"\\A/B~1';
  const { plot, update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: {
        [specialName]: { 在场: true, 好感度: 60 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            [specialName]: { 类型: '定居', 地点: '王都', 阶段: 3, 目标: '盘下拐角店面', 现状: '已签草约正筹备招牌', 上次推进日: '复兴纪元488年-4月-18日', 已获知: 'false' },
          },
        },
      },
    },
    nonSysCount: 4,
  });

  assert.match(plot, /重逢自然展露（以果代因/);
  assert.ok(plot.includes(`${specialName}（目标：盘下拐角店面）：已签草约正筹备招牌`));
  assert.doesNotMatch(plot, /阶段3\/4/);
  assert.doesNotMatch(plot, /群像基调:/);
  assert.doesNotMatch(plot, /在场角色手头挂念/);

  // 提取输出的 Patch 字符串并实际 JSON.parse 验证 100% 合法 JSON 与精准 RFC 6902 路径
  const patches = extractJsonPatches(update);
  assert.equal(patches.length, 1);
  assert.deepEqual(patches[0], {
    op: 'replace',
    path: '/事件/群像助手/活跃/莉娜"红狐"\\A~1B~01/已获知',
    value: true,
  });
  assert.doesNotMatch(update, /演进风格/);
});

test('9. 结案退池、阶段 >4 夹紧与脏键自愈（空格 key / 非对象值 / 孤儿），且原卡空关系列表时不误删', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-01日', 地点: '王都' },
      关系列表: {
        超阶角色: { 在场: false },
        超期未见完结: { 在场: false },
        未超期完结: { 在场: false },
        被隐藏角色: { 在场: false, _隐藏: true },
        排队新人: { 在场: true, 好感度: 90 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            超阶角色: { 类型: '定居', 地点: '王都', 阶段: 5, 目标: 'T1', 现状: 'S1', 上次推进日: '复兴纪元488年-5月-30日', 已获知: true },
            超期未见完结: { 类型: '流动', 地点: '北境', 阶段: 4, 目标: 'T2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-20日', 已获知: false },
            未超期完结: { 类型: '流动', 地点: '南港', 阶段: 4, 目标: 'T3', 现状: 'S3', 上次推进日: '复兴纪元488年-5月-20日', 已获知: false },
            被隐藏角色: { 类型: '定居', 地点: '王都', 阶段: 2, 目标: 'T4', 现状: 'S4', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
            '脏空格键 ': { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'X', 现状: 'x', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
            损坏值键: 'corrupted-string',
          },
        },
      },
    },
    nonSysCount: 4,
  });

  const patches = extractJsonPatches(update);
  const paths = patches.map((p) => `${p.op}:${p.path}`);
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/超阶角色'));
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/超期未见完结'));
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/被隐藏角色'));
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/脏空格键 '));
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/损坏值键'));
  assert.ok(!paths.includes('remove:/事件/群像助手/活跃/未超期完结'));
  assert.doesNotMatch(update, /本轮新入池起念/);
  assert.doesNotMatch(update, /演进风格/);
  assert.doesNotMatch(update, /公共事实一致性/);

  // 当关系列表为空（异常态）时，不误删原本合法的活跃池角色
  const emptyRelGuard = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-01日', 地点: '王都' },
      关系列表: {},
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            旧角色: { 类型: '定居', 地点: '王都', 阶段: 2, 目标: 'T', 现状: 'S', 上次推进日: '复兴纪元488年-5月-30日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(emptyRelGuard.update, '');
});

test('10. 原卡主线进行中暂缓新入池，但保留在场节拍生活感', () => {
  const { plot, update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: {
        随行伙伴: { 在场: true, 好感度: 80 },
      },
      事件: {
        开启: true,
        结束: false,
      },
    },
    nonSysCount: 2,
  });

  assert.match(plot, /群像基调:/);
  assert.equal(update, '');
});

test('11. 防御性只读礼让《任务助手》：进行中压制待开启、已关闭/结案100不误静音、待开启超期恢复', () => {
  // 场景 A：仅存在待开启，测 <= +2 静音与 > +2 过期恢复
  const pendingOnlyStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: { 待开启角色: { 在场: true, 好感度: 60 } },
    事件: {
      任务情报板: {
        羁绊: { 待开启: { 角色: '待开启角色', 档位: 50, 消息数: '10' } },
      },
    },
  };
  const mutedRes = renderBoth({ statData: pendingOnlyStat, nonSysCount: 12, sysCount: 5 });
  assert.equal(mutedRes.plot, '');
  assert.equal(mutedRes.update, '');

  const expiredRes = renderBoth({ statData: pendingOnlyStat, nonSysCount: 13, sysCount: 5 });
  assert.match(expiredRes.update, /\* 待开启角色/);

  // 场景 B：进行中有效时压制残留待开启；已关闭与结案100不再误静音
  const complexBondStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: {
      进行中角色: { 在场: true, 好感度: 80 },
      残留待开启角色: { 在场: true, 好感度: 60 },
      已关闭角色: { 在场: true, 好感度: 90 },
    },
    事件: {
      任务情报板: {
        羁绊: {
          已关闭: ['已关闭角色'],
          进行中: { 角色: '进行中角色', 档位: 50 },
          待开启: { 角色: '残留待开启角色', 档位: 50, 消息数: '10' },
        },
      },
    },
  };
  const suppressedRes = renderBoth({ statData: complexBondStat, nonSysCount: 10 });
  // 已关闭角色不被静音且好感最高优先入池；若已关闭在池，残留待开启角色也未被误静音
  assert.match(suppressedRes.update, /\* 已关闭角色/);
  assert.doesNotMatch(suppressedRes.update, /进行中角色/);

  // 场景 C：100 档已在结案100列表中的残留不静音；结构损坏静默降级
  const done100Stat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: { 终章完结角色: { 在场: true, 好感度: 100 } },
    事件: {
      任务情报板: {
        羁绊: {
          结案100: ['终章完结角色'],
          进行中: { 角色: '终章完结角色', 档位: 100 },
        },
      },
    },
  };
  assert.match(renderBoth({ statData: done100Stat, nonSysCount: 2 }).update, /\* 终章完结角色/);

  const malformedRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: { 正常角色: { 在场: true, 好感度: 40 } },
      事件: { 任务情报板: 'invalid-structure' },
    },
    nonSysCount: 2,
  });
  assert.match(malformedRes.update, /\* 正常角色/);
});

test('12. 纯楼层节拍规律 + Swipe 重 roll 100% 一致性（含开场白与无开场白，末条锁用户消息）', () => {
  const statData = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: {
      同伴A: { 在场: true, 好感度: 50 },
      同伴B: { 在场: true, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          同伴A: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          同伴B: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
        },
      },
    },
  };

  // 第 1~7 轮（含开场白）：精确在第 1、4、7 轮命中节拍
  const hits = [2, 4, 6, 8, 10, 12, 14].map((n) => renderBoth({ statData, nonSysCount: n }).plot !== '');
  assert.deepEqual(hits, [true, false, false, true, false, false, true]);

  // 关键回归（H1）：第 1 轮首 roll（nonSysCount=2，末条 U1）vs Swipe 重 roll（nonSysCount=3，末条为旧 AI1）
  const firstRollT1 = renderBoth({
    statData,
    nonSysCount: 2,
    lastUserMes: '同伴A，早上好。',
  });
  const swipeRollT1 = renderBoth({
    statData,
    nonSysCount: 3,
    lastUserMes: '同伴A，早上好。',
    lastAiMes: '（即将被覆盖的旧AI回复里提到了同伴B）',
  });
  assert.equal(swipeRollT1.plot, firstRollT1.plot);
  assert.equal(swipeRollT1.update, firstRollT1.update);

  // 非节拍第 2 轮首 roll（nonSysCount=4）vs Swipe 重 roll（nonSysCount=5）：旧 AI 回复里含同伴B 绝不误唤醒同伴B
  const firstRollT2 = renderBoth({
    statData,
    nonSysCount: 4,
    lastUserMes: '同伴A，看看这个。',
  });
  const swipeRollT2 = renderBoth({
    statData,
    nonSysCount: 5,
    lastUserMes: '同伴A，看看这个。',
    lastAiMes: '旧回复顺口提到了同伴B。',
  });
  assert.equal(firstRollT2.plot, '');
  assert.equal(swipeRollT2.plot, '');
  assert.equal(swipeRollT2.update, firstRollT2.update);
  assert.match(swipeRollT2.update, /\* 同伴A/);
  assert.doesNotMatch(swipeRollT2.update, /\* 同伴B/);

  // 无开场白场景：第 1 轮首 roll（[U1], len=1）与 Swipe（[U1, AI1], len=2）同样 100% 一致
  const noGreetFirst = renderBoth({ statData, nonSysCount: 1, hasGreeting: false, lastUserMes: '你好' });
  const noGreetSwipe = renderBoth({ statData, nonSysCount: 2, hasGreeting: false, lastUserMes: '你好', lastAiMes: '旧回复' });
  assert.equal(noGreetFirst.plot !== '', true);
  assert.equal(noGreetSwipe.plot, noGreetFirst.plot);
  assert.equal(noGreetSwipe.update, noGreetFirst.update);
});

test('13. 根对象存在但缺失「活跃」容器时，单条合并补建且无冲突子路径指令', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: { 伙伴甲: { 在场: true, 好感度: 50 } },
      事件: { 群像助手: { 版本: 1 } },
    },
    nonSysCount: 4,
  });
  assert.match(update, /补建活跃容器：用 1 条 `insert` 创建 `\/事件\/群像助手\/活跃`/);
  assert.match(update, /直接并入上方单条 `insert \/事件\/群像助手\/活跃` 内，不另写子路径 Patch/);
  assert.match(update, /\* 伙伴甲/);
});

test('14. 字符串化 stat_data 与缺失 SillyTavern 上下文时稳健降级不报错', () => {
  const jsonStr = JSON.stringify({
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '港城' },
    关系列表: { 旅人乙: { 在场: false, 职业: '旅人' } },
    事件: {},
  });
  const ok = renderBoth({ statData: jsonStr, noST: true });
  assert.equal(ok.plot, '');
  assert.match(ok.update, /\* 旅人乙（参考 `类型`：流动（以实际落脚态为准）/);

  const broken = renderBoth({ statData: '{bad-json', noST: true });
  assert.equal(broken.plot, '');
  assert.equal(broken.update, '');
});

test('15. 第 2 轮已建根与活跃容器时，声明已有成员、严禁整块覆写、输出单人子路径 Patch 模板并保留在场原类型/已获知', () => {
  const { plot, update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-9日-星期二-09:52', 地点: '风车镇-东街' },
      关系列表: {
        '米莉安·温德姆': { 在场: true, 命定契约: false, 好感度: 40, 身份: '伯爵千金' },
        '德莱恩·托尔': { 在场: false, 命定契约: false, 好感度: 30, 身份: '酒商行会核验官', 资产: { 核验小间: { 位置: '风车镇-酒商行会' } } },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            '米莉安·温德姆': {
              类型: '定居',
              地点: '风车镇-主街',
              阶段: 1,
              目标: '记下大风车风声乐谱并攒够旅费',
              现状: '正在对照早市物价',
              上次推进日: '复兴纪元488年-4月-9日',
              已获知: true,
            },
          },
        },
      },
    },
    nonSysCount: 4,
    lastUserMes: '我们带米莉安·温德姆去东街点心铺逛早市。',
  });

  assert.equal(plot, '');
  assert.match(update, /当前状态：`\/事件\/群像助手` 与 `\/事件\/群像助手\/活跃` 已存在（已有活跃角色：米莉安·温德姆）；严禁再对 `\/事件\/群像助手` 或 `\/事件\/群像助手\/活跃` 执行整块 `insert` 或 `replace`/);
  assert.match(update, /按下方各角色对应的子路径 `insert` 模板单独写入，严禁改为整块写入 `\/事件\/群像助手`/);
  assert.match(update, /\* 米莉安·温德姆（定居｜阶段 1\/4｜已获知：true｜目标：/);
  assert.match(update, /严禁整块覆写角色对象或连带改动未提及的 `类型`、`已获知` 等原字段/);

  assert.match(update, /阶段 `1→4` 依次对应起念筹备、着手推进、关键进展或波折、目标彻底落定，同日日常小进展仅更新 `现状`、不因琐事连续跳阶/);

  const patches = extractJsonPatches(update);
  assert.equal(patches.length, 1);
  assert.equal(patches[0].op, 'insert');
  assert.equal(patches[0].path, '/事件/群像助手/活跃/德莱恩·托尔');
  assert.deepEqual(Object.keys(patches[0].value), ['类型', '地点', '阶段', '目标', '现状', '上次推进日', '已获知']);
  assert.equal(patches[0].value['类型'], '<定居或流动>');
  assert.equal(patches[0].value['阶段'], 1);
  assert.equal(patches[0].value['上次推进日'], '复兴纪元488年-4月-9日');
  assert.equal(patches[0].value['已获知'], false);
});

test('16. 贵族千金/未明确角色不硬塞定居默认值，模板提供实体锚点准则与双选占位', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '风车镇' },
      关系列表: {
        在场旅人: { 在场: true, 好感度: 50, 身份: '伯爵千金' },
        待定新客: { 在场: false, 好感度: 30, 身份: '贵族' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场旅人: { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });

  assert.match(update, /在当地拥有固定居所、店铺、工坊或任职机构者填 `"定居"`；外地来客、暂住旅店、随队同行或当前居无定所者均填 `"流动"`/);
  assert.match(update, /\* 待定新客（`类型`：由你按上述准则二选一自判 `"定居"`\/`"流动"`/);
  assert.doesNotMatch(update, /参考 `类型`：定居/);

  const patches = extractJsonPatches(update);
  assert.equal(patches.length, 1);
  assert.equal(patches[0].value['类型'], '<定居或流动>');
});
