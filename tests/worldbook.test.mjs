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
  localVars = null,
} = {}) {
  const resolvedChat = chat || makeChat(nonSysCount, { sysCount, lastUserMes, lastAiMes, hasGreeting });
  const ctx = {
    getvar: (key, opts) => {
      if (key === 'stat_data') return statData;
      if (localVars && Object.prototype.hasOwnProperty.call(localVars, key)) {
        return localVars[key];
      }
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
  assert.match(VERSION, /^v\d+\.\d+\.\d+(?:-test\.\d+)?$/);
  assert.equal(e0.comment, `[mvu_plot]群像助手-剧情引导${VERSION}`);

  assert.equal(e1.position, 4);
  assert.equal(e1.role, 0);
  assert.equal(e1.depth, 1);
  assert.equal(e1.constant, true);
  assert.equal(e1.preventRecursion, true);
  assert.equal(e1.order, UPDATE_ORDER);
  assert.equal(e1.comment, `[mvu_plot]群像助手-变量更新${VERSION}`);

  // 命名空间隔离强断言：绝不命中《任务助手》isQuestAssistantEntry() 任一扫描特征（兼容旧/新全版本防误报重复条目）
  assert.match(e0.content, /\/\/ @ea-version v\d+\.\d+\.\d+(?:-test\.\d+)?\b/);
  assert.match(e1.content, /\/\/ @ea-version v\d+\.\d+\.\d+(?:-test\.\d+)?\b/);
  assert.ok(e0.content.includes(`// @ea-version ${VERSION}`));
  assert.ok(e1.content.includes(`// @ea-version ${VERSION}`));
  assert.match(e0.content, /\/\/ @ea-role plot\b/);
  assert.match(e0.content, /const _eaRole = 'plot';/);
  assert.match(e1.content, /\/\/ @ea-role update\b/);
  assert.match(e1.content, /const _eaRole = 'update';/);
  for (const entry of [e0, e1]) {
    const c = String(entry.content);
    const title = String(entry.comment);
    assert.doesNotMatch(c, /\/\/\s*@version\b/i);
    assert.doesNotMatch(c, /\/\/\s*@role\s+(?:plot|update|all)\b/i);
    assert.doesNotMatch(c, /const\s+_wbRole\s*=\s*['"](?:plot|update|all)['"]/);
    assert.doesNotMatch(c, /\/事件\/任务情报板|<任务情报板>|任务情报板变量更新协议|任务情报板当前状态|yue-234\/quest-assistant/);
    assert.doesNotMatch(title, /任务助手|任务情报板/);
  }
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
  // @ea-role all 双块输出间有换行分隔，不粘连
  assert.match(all, /<\/群像动态>\n<群像状态更新协议>/);
});

test('4. 6 人共用池配额（1 在场 + 5 离场）、平衡填充、排序链路与取消在场借位', () => {
  // 0 在场 + 1 离场且两侧皆可补 -> 数量更少或相等时优先补在场让身边先活起来
  const preferPresent = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 40 },
        离场1: { 在场: false, 好感度: 50 },
        离场2: { 在场: false, 好感度: 45 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            离场1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'B', 现状: 'b', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.match(preferPresent.update, /\* 在场1（/);
  assert.doesNotMatch(preferPresent.update, /\* 离场2/);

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

  // 1 在场 + 0 离场，全场无离场候选 -> 严守 1 在场配额，取消借位，严格留白 +0 Token
  const noBorrowCap = renderBoth({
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
          },
        },
      },
    },
    nonSysCount: 4,
  });
  assert.equal(noBorrowCap.update, '');

  // 0 在场 + 5 离场且无在场候选，离场已达 5 席上限时不反占在场保留位
  const noAbsentBorrow = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        离场1: { 在场: false, 好感度: 50 },
        离场2: { 在场: false, 好感度: 45 },
        离场3: { 在场: false, 好感度: 40 },
        离场4: { 在场: false, 好感度: 35 },
        离场5: { 在场: false, 好感度: 30 },
        离场6: { 在场: false, 好感度: 25 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            离场1: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'B', 现状: 'b', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            离场2: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'C', 现状: 'c', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            离场3: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'D', 现状: 'd', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            离场4: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'E', 现状: 'e', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
            离场5: { 类型: '定居', 地点: '银松镇', 阶段: 1, 目标: 'F', 现状: 'f', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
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

test('6. 离场分周期推进（流动 2 天 / 定居 4 天）与 75% 进位多阶步进，单轮硬顶 2 节点，跨纪元与时间倒退安全忽略', () => {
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
  assert.match(update, /仅对已有标准键按子路径用 `replace`、标准键缺失时用 `insert`/);
  assert.match(update, /\* 流动超久C（流动｜地点：边城｜阶段 2 → 4｜目标：寻人｜现状：追踪｜已过 6 天｜同地活跃：倒退E（休整））/);
  assert.match(update, /\* 定居到期B（定居｜地点：黑沼镇｜阶段 2 → 4｜.*｜已过 10 天）/);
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
  assert.match(mentionedTurn.update, /按 `\/事件\/群像助手\/活跃\/<角色名>\/<字段>` 子路径用 `replace` 更新 `阶段`\/`现状`（覆写原值 ≤30字，省去角色名主语，单句短语写核心结果与动向，不追加历史）\/`地点`/);
  assert.match(mentionedTurn.update, /严禁整块覆写角色对象，严禁半途改写已定的 `目标`/);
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
            未超期完结: { 类型: '流动', 地点: '南港', 阶段: 4, 目标: 'T3', 现状: 'S3', 上次推进日: '复兴纪元488年-5月-25日', 已获知: false },
            被隐藏角色: { 类型: '定居', 地点: '王都', 阶段: 2, 目标: 'T4', 现状: 'S4', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
            '脏空格键 ': { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'X', 现状: 'x', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
            '': { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'Empty', 现状: 'empty', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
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
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/'));
  assert.ok(paths.includes('remove:/事件/群像助手/活跃/损坏值键'));
  assert.ok(!paths.includes('remove:/事件/群像助手/活跃/未超期完结'));
  // 首次结案退池合并创建 /事件/群像助手/冷却，且只写入正常结案角色（不写入被隐藏/脏键）
  const cooldownInitPatch = patches.find((p) => p.op === 'insert' && p.path === '/事件/群像助手/冷却');
  assert.ok(cooldownInitPatch);
  assert.deepEqual(cooldownInitPatch.value, {
    超阶角色: { 日: '复兴纪元488年-6月-1日', 轮: 2 },
    超期未见完结: { 日: '复兴纪元488年-6月-1日', 轮: 2 },
  });
  assert.doesNotMatch(update, /本轮新入池起念/);
  assert.doesNotMatch(update, /演进风格/);
  assert.doesNotMatch(update, /公共事实一致性/);

  // 活跃池存在同名损坏非对象键且尚有空位时，本轮仅清理损坏键，绝不与同名角色入池产生 insert + remove 同路径冲突
  const sameNameCorrupt = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-01日', 地点: '王都' },
      关系列表: {
        损坏同名人: { 在场: true, 好感度: 95 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            损坏同名人: 'corrupted-string',
          },
        },
      },
    },
    nonSysCount: 4,
  });
  const sameNamePatches = extractJsonPatches(sameNameCorrupt.update);
  assert.deepEqual(sameNamePatches, [{ op: 'remove', path: '/事件/群像助手/活跃/损坏同名人' }]);
  assert.doesNotMatch(sameNameCorrupt.update, /本轮新入池起念/);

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
  assert.match(update, /严禁整块覆写角色对象，严禁半途改写已定的 `目标` 或连带改动未提及的 `类型`、`已获知` 等原字段/);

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

test('17. 记忆插件隐藏旧楼层时按全部玩家消息计节拍与 Swipe 一致，且羁绊待开启对齐《任务助手》统一长周期口径', () => {
  const baseStat = {
    世界: { 时间: '复兴纪元488年-4月-12日', 地点: '风车镇' },
    关系列表: {
      '米莉安·温德姆': { 在场: true, 好感度: 55 },
      '朱利安·凡斯': { 在场: false, 好感度: 40 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '米莉安·温德姆': { 类型: '流动', 地点: '风车镇', 阶段: 2, 目标: '攒够路费', 现状: '协助核算货单', 上次推进日: '复兴纪元488年-4月-11日', 已获知: true },
          '朱利安·凡斯': { 类型: '流动', 地点: '铜铃旅店', 阶段: 1, 目标: '联系城主卫队', 现状: '正递拜帖托人打听', 上次推进日: '复兴纪元488年-4月-11日', 已获知: true },
        },
      },
      任务情报板: {
        羁绊: {
          待开启: {
            角色: '米莉安·温德姆',
            档位: 50,
            消息数: 6,
          },
        },
      },
    },
  };

  // 第 4 轮（前 3 轮玩家消息被柏宝书标为 is_system: true）：
  // nonSysMsgCount = 2（ai-3, u-4），hiddenUserMsgCount = 3（u-1, u-2, u-3），长周期计数 = 2 + 3 * 2 = 8 <= 6 + 2，待开启仍有效静音
  const hiddenRollChat = [
    { is_system: true, is_user: false, mes: 'ai-0' },
    { is_system: true, is_user: true, mes: 'u-1' },
    { is_system: true, is_user: false, mes: 'ai-1' },
    { is_system: true, is_user: true, mes: 'u-2' },
    { is_system: true, is_user: false, mes: 'ai-2' },
    { is_system: true, is_user: true, mes: 'u-3' },
    { is_system: false, is_user: false, mes: 'ai-3' },
    { is_system: false, is_user: true, mes: 'u-4 推进新一天' },
  ];

  const mutedByProgress = renderBoth({ statData: baseStat, chat: hiddenRollChat });
  assert.equal(mutedByProgress.plot, '');
  assert.equal(mutedByProgress.update, '');

  // 插入多张柏宝书 is_user: false 系统摘要卡片，不虚增计数，待开启依然有效静音
  const withSummaryCards = [
    { is_system: true, is_user: false, mes: '[摘要卡片1]' },
    { is_system: true, is_user: false, mes: '[摘要卡片2]' },
    { is_system: true, is_user: false, mes: '[摘要卡片3]' },
    ...hiddenRollChat,
  ];
  const mutedWithSummaries = renderBoth({ statData: baseStat, chat: withSummaryCards });
  assert.equal(mutedWithSummaries.plot, '');
  assert.equal(mutedWithSummaries.update, '');

  // 成对隐藏守恒验证：若 u-3 与 ai-2 尚未隐藏，nonSysMsgCount = 4、hiddenUserMsgCount = 2 -> 4 + 2 * 2 = 8 <= 6 + 2，口径守恒且仍静音
  const lessHiddenChat = [
    { is_system: true, is_user: false, mes: 'ai-0' },
    { is_system: true, is_user: true, mes: 'u-1' },
    { is_system: true, is_user: false, mes: 'ai-1' },
    { is_system: true, is_user: true, mes: 'u-2' },
    { is_system: false, is_user: false, mes: 'ai-2' },
    { is_system: false, is_user: true, mes: 'u-3' },
    { is_system: false, is_user: false, mes: 'ai-3' },
    { is_system: false, is_user: true, mes: 'u-4 新一天' },
  ];
  const mutedLessHidden = renderBoth({ statData: baseStat, chat: lessHiddenChat });
  assert.equal(mutedLessHidden.plot, '');
  assert.equal(mutedLessHidden.update, '');

  // 继续多出 1 条 AI 消息使长周期计数 = 3 + 3 * 2 = 9 > 6 + 2（等价 lessHiddenChat 的 5 + 2 * 2 = 9），待开启失效且 turnIndex=4 命中节拍！
  const chatExpired = [
    ...hiddenRollChat,
    { is_system: false, is_user: false, mes: 'ai-4' },
  ];
  const rollExpired = renderBoth({ statData: baseStat, chat: chatExpired });
  assert.match(rollExpired.plot, /群像基调:/);
  assert.match(rollExpired.update, /在场目标按需同步/);

  // 确认无待开启时：
  // 1) 隐藏旧楼层下非节拍轮（turnIndex=3）严格输出空串；
  const cleanStat = structuredClone(baseStat);
  delete cleanStat.事件.任务情报板;
  const nonBeatHidden = renderBoth({ statData: cleanStat, chat: hiddenRollChat.slice(0, -2) }); // U1/U2 隐藏，U3 未隐藏 -> turnIndex=3
  assert.equal(nonBeatHidden.plot, '');
  assert.equal(nonBeatHidden.update, '');

  // 2) 首 roll 与末尾带旧 AI 回复的 Swipe 重 roll 在隐藏大量旧楼层下输出 100% 一致；
  const firstRoll = renderBoth({ statData: cleanStat, chat: hiddenRollChat });
  const swipeRoll = renderBoth({
    statData: cleanStat,
    chat: [...hiddenRollChat, { is_system: false, is_user: false, mes: 'old-ai-4' }],
  });
  assert.match(firstRoll.plot, /群像基调:/);
  assert.equal(firstRoll.plot, swipeRoll.plot);
  assert.equal(firstRoll.update, swipeRoll.update);

  // 3) 即使最新用户消息 u-4/u-5 本身也被记忆插件标为 is_system:true，且末尾跟着未隐藏的 ai-5 提及米莉安，仍能锁定玩家消息回合与文本
  const allHiddenUserBeat = renderBoth({
    statData: cleanStat,
    chat: [
      ...hiddenRollChat.slice(0, -1),
      { is_system: true, is_user: true, mes: 'u-4 推进新一天' },
      { is_system: false, is_user: false, mes: 'ai-4 普通回复' },
    ],
  }); // turnIndex=4 命中节拍
  assert.match(allHiddenUserBeat.plot, /群像基调:/);

  const allHiddenUserSilent = renderBoth({
    statData: cleanStat,
    chat: [
      ...hiddenRollChat.slice(0, -1),
      { is_system: true, is_user: true, mes: 'u-4' },
      { is_system: true, is_user: false, mes: 'ai-4' },
      { is_system: true, is_user: true, mes: 'u-5 路边买水' },
      { is_system: false, is_user: false, mes: 'ai-5 提到了米莉安·温德姆' },
    ],
  }); // turnIndex=5 非节拍轮，且 _lastMsgRaw 锁定 u-5，不被 ai-5 里的“米莉安·温德姆”污染
  assert.equal(allHiddenUserSilent.plot, '');
  assert.equal(allHiddenUserSilent.update, '');
});

test('18. 姓名首段简称点名唤醒在场同步（含同姓/短词/非末条隔离），且第 3 刀提示词覆盖长跨度起念、离场转轨与在场地点更新', () => {
  const statData = {
    世界: { 时间: '复兴纪元488年-4月-14日', 地点: '风车镇-东门大车行' },
    关系列表: {
      '米莉安·温德姆': { 在场: true, 好感度: 55 },
      '朱利安·凡斯': { 在场: false, 好感度: 35 },
      '李·甲': { 在场: true, 好感度: 30 },
      新镇民: { 在场: false, 好感度: 25, 身份: '工匠' },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '米莉安·温德姆': { 类型: '流动', 地点: '风车镇-西郊', 阶段: 1, 目标: '攒够路费南下', 现状: '在车行盘货', 上次推进日: '复兴纪元488年-4月-13日', 已获知: true },
          '朱利安·凡斯': { 类型: '流动', 地点: '铜铃旅店', 阶段: 1, 目标: '找回丢失的钱包', 现状: '翻查房间被褥', 上次推进日: '复兴纪元488年-4月-11日', 已获知: true },
          '李·甲': { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '备齐草药', 现状: '晾晒草叶', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
        },
      },
    },
  };

  // 非节拍轮（turnIndex=2）：玩家只叫“米莉安”（不带“·温德姆”），顺便带入单字“李”不误唤醒李·甲；离场朱利安满 3 天触发离场推进；新镇民待入池
  const { plot, update } = renderBoth({
    statData,
    nonSysCount: 4,
    lastUserMes: '米莉安，行李装完车我们就顺路去李家药铺问个价。',
  });

  assert.equal(plot, '');
  // 简称“米莉安”精确唤醒米莉安·温德姆且展示当前地点，单字“李”不误唤醒李·甲；离场朱利安与新镇民正常渲染
  assert.match(update, /在场目标按需同步/);
  assert.match(update, /\* 米莉安·温德姆（流动｜阶段 1\/4｜已获知：true｜目标：攒够路费南下｜现状：在车行盘货｜地点：风车镇-西郊）/);
  assert.doesNotMatch(update, /\* 李·甲（/);
  assert.match(update, /\* 朱利安·凡斯（流动｜地点：铜铃旅店｜阶段 1 → 至少 2/);
  assert.match(update, /\* 新镇民（/);
  // 在场同步包含瘦身结构、随队改地点不误刷 `上次推进日` 及首次暂缓/暂离/告别必刷规则，锁定原 `目标` 不半途改写、已完结/转向直置 4 及战斗交锋软退让（且不带“输出吃紧”偷懒借口）
  assert.match(update, /按需对变化字段按 `\/事件\/群像助手\/活跃\/<角色名>\/<字段>` 子路径用 `replace` 更新 `阶段`\/`现状`（覆写原值 ≤30字，省去角色名主语，单句短语写核心结果与动向，不追加历史）\/`地点`（仅当标准键缺失时用 `insert`），仅在目标出现实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时同步刷新 `上次推进日/);
  assert.match(update, /严禁半途改写已定的 `目标`/);
  assert.match(update, /地点实质转移时同步更新 `地点`，仅因随队移动同步 `地点` 且目标尚无新进展或仍处暂缓待办时保留原 `上次推进日` 勿刷新/);
  assert.match(update, /若本轮正进入或处于战斗交锋，优先完整执行战斗与结算，可跳过本同步/);
  assert.doesNotMatch(update, /输出吃紧/);
  assert.match(update, /阶段只升不降/);
  assert.match(update, /个人目标尚在推进中时不置 `4`/);
  assert.match(update, /一轮入池始终只围绕原 `目标` 推进，严禁半途借原槽换写新目标/);
  assert.match(update, /若角色与 `<user>` 明确约定先配合眼下事务、事毕再续办未竟的独立个人 `目标`，则保持原 `阶段` 不置 `4`，仅在 `现状` 注明已约定暂缓待办/);
  assert.match(update, /原过渡目标本身已告一段落并转入别的新事或小队正式委托（勿以小队委托尚未结束视作已收口的过渡目标未完结）/);
  assert.match(update, /不受同日限制直接置 `阶段: 4` 以便下轮退池/);
  assert.match(update, /绝不从高阶段倒退回 `1~3` 原地续写或把小队即时日程\/委托流程写成个人目标/);
  assert.doesNotMatch(update, /仅在阶段 `1~3` 原心愿同线微调时才允许改写 `目标`/);
  // 离场到期包含推进尺度、时间门路常识与“同脉络顺延微调、禁止跨行当跳槽”约束
  assert.match(update, /仅当已过天数明显超出该事务合理耗时、或核心依赖的公共事态已在正文了结时，方可多进 1 格或直置 `4` 结案，否则按所标阶段稳步推进；原属短期即应见分晓的事务不可跨越数日仍停在最初动作，应按其身份门路转入后续交涉、借助渠道处置、结果落定，或沿原目标同一事务脉络转入深化与波折转折，禁止跳往毫不相干的新事务，已脱离原主线时直置 `4` 结案/);
  assert.match(update, /更新 `阶段`\/`目标`（仅限同一脉络顺延微调，≤20字）\/`现状`（跨日阶段结果，≤30字）\/`地点`\/`上次推进日` 与 `已获知: false`/);
  // 入池起念避免零碎杂事且不以小队共行日程或突发案情代充
  assert.match(update, /适合跨数日（流动）或一两周（定居）分阶段展开的个人事务或生计规划，避免取当场或数小时内即可了结的零碎杂事/);
  assert.match(update, /仅写角色自身的手艺、生计、职守、人际或心愿等独立规划，不以小队眼下共行的委托、即时日程，或当地正在发酵的突发案情与公共悬赏代充/);

  // 姓名匹配防误触与边界矩阵（非节拍轮 turnIndex=2）
  const edgeStat = {
    世界: { 时间: '复兴纪元488年-4月-14日', 地点: '风车镇' },
    关系列表: {
      '艾琳·温德姆': { 在场: true, 好感度: 50 },
      '莉娜/女仆': { 在场: true, 好感度: 50 },
      'Al·Vance': { 在场: true, 好感度: 50 },
      'Leo·Vance': { 在场: true, 好感度: 50 },
      '安娜.克': { 在场: true, 好感度: 50 },
      '贝拉-玛丽': { 在场: true, 好感度: 50 },
      '诺拉（随行）': { 在场: true, 好感度: 50 },
      铁匠老王: { 在场: true, 好感度: 50 },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '艾琳·温德姆': { 类型: '定居', 地点: '温德姆庄园', 阶段: 1, 目标: 'G1', 现状: 'S1', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          '莉娜/女仆': { 类型: '定居', 地点: '温德姆庄园', 阶段: 1, 目标: 'G2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          'Al·Vance': { 类型: '流动', 地点: '旅店', 阶段: 1, 目标: 'G3', 现状: 'S3', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          'Leo·Vance': { 类型: '流动', 地点: '旅店', 阶段: 1, 目标: 'G4', 现状: 'S4', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          '安娜.克': { 类型: '定居', 地点: '集市', 阶段: 1, 目标: 'G5', 现状: 'S5', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          '贝拉-玛丽': { 类型: '定居', 地点: '集市', 阶段: 1, 目标: 'G6', 现状: 'S6', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          '诺拉（随行）': { 类型: '流动', 地点: '旅店', 阶段: 1, 目标: 'G7', 现状: 'S7', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
          铁匠老王: { 类型: '定居', 地点: '铁匠铺', 阶段: 1, 目标: 'G8', 现状: 'S8', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true },
        },
      },
    },
  };

  const edgeRes = renderBoth({
    statData: edgeStat,
    nonSysCount: 4,
    lastUserMes: 'All ready! We ask Leo to check 温德姆庄园, then ask 女仆 and tell 安娜、贝拉、诺拉 and 铁匠老王.',
  });
  assert.match(edgeRes.update, /\* Leo·Vance（/);
  assert.match(edgeRes.update, /\* 安娜\.克（/);
  assert.match(edgeRes.update, /\* 贝拉-玛丽（/);
  assert.match(edgeRes.update, /\* 诺拉（随行）（/);
  assert.match(edgeRes.update, /\* 铁匠老王（/);
  // 同姓/地名“温德姆庄园”、后缀“女仆”、2字母拉丁段“Al”命中“All”均不得误唤醒
  assert.doesNotMatch(edgeRes.update, /\* 艾琳·温德姆（/);
  assert.doesNotMatch(edgeRes.update, /\* 莉娜\/女仆（/);
  assert.doesNotMatch(edgeRes.update, /\* Al·Vance（/);

  // 非末尾用户消息提及（U1 提安娜，U2 未提任何角色）不触发同步
  const prevTurnOnly = renderBoth({
    statData: edgeStat,
    chat: [
      { is_system: false, is_user: false, mes: 'ai-0' },
      { is_system: false, is_user: true, mes: '安娜和铁匠老王在门口' },
      { is_system: false, is_user: false, mes: 'ai-1' },
      { is_system: false, is_user: true, mes: '我一个人进屋休息了。' },
    ],
  });
  assert.equal(prevTurnOnly.plot, '');
  assert.equal(prevTurnOnly.update, '');
});

test('19. 战斗态双条目真 +0 Token 静音门控（兼容原版与 MOD v1.7.7 面板、Swipe 一致、防系统摘要与常规状态误判）', () => {
  const activeBase = {
    世界: { 时间: '复兴纪元488年-4月-12日', 地点: '风车镇-北坡' },
    主角: { 状态效果: {} },
    关系列表: {
      '米莉安·温德姆': { 在场: true, 好感度: 60, 状态效果: {} },
      '朱利安·凡斯': { 在场: false, 好感度: 35, 状态效果: { 残留状态: { 剩余时间: '直至战斗结束' } } },
      '幽灵角色': { 在场: true, _隐藏: true, 好感度: 50, 状态效果: { 隐身战斗: { 剩余时间: '直至战斗结束' } } },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          '米莉安·温德姆': { 类型: '流动', 地点: '风车镇-北坡', 阶段: 2, 目标: '打听物价', 现状: '正在清点', 上次推进日: '复兴纪元488年-4月-12日', 已获知: false },
          '朱利安·凡斯': { 类型: '流动', 地点: '风车镇', 阶段: 1, 目标: '寻找失物', 现状: '四处查探', 上次推进日: '复兴纪元488年-4月-10日', 已获知: true },
        },
      },
    },
  };

  // 1) 状态误判与异常降级防护：离场/隐藏的“直至战斗结束”、日常 X回合（食物中毒/昏迷/受伤/生病）、长驻状态、“0回合”及数组/null 异常结构绝不误判为战斗中
  const nonCombatStatus = structuredClone(activeBase);
  nonCombatStatus.主角.状态效果 = {
    世界祝福: { 剩余时间: '永久', 来源: '环境-初始-直至战斗结束前常驻' },
    轻伤包扎: { 剩余时间: '30分钟', 效果: '直到本场战斗结束前微弱回血' },
    契约印记: { 剩余时间: '直至解除' },
    食物中毒: { 剩余时间: '3回合' },
    昏迷: { 剩余时间: '5回合' },
    手部受伤: { 剩余时间: '4回合' },
    生病: { 剩余时间: '剩余 2 回合' },
    已清零残留: { 剩余时间: '0回合' },
    异常结构: { 剩余时间: { nested: '直至战斗结束' } },
  };
  nonCombatStatus.关系列表['米莉安·温德姆'].状态效果 = ['错误数组'];
  const normalRes = renderBoth({ statData: nonCombatStatus, nonSysCount: 2, lastUserMes: '我们进屋聊聊吧。' });
  assert.match(normalRes.plot, /群像基调:/);
  assert.match(normalRes.update, /本轮离场到期推进/);

  // 2) 条件 A：仅主角或在场未隐藏角色挂有战斗独占计时（直至战斗结束 / 直到本场战斗结束 / 战斗结束）-> 双条目严格 +0 Token
  for (const dur of ['直至战斗结束', '直到本场战斗结束', '战斗结束']) {
    const playerCombatStat = structuredClone(activeBase);
    playerCombatStat.主角.状态效果 = { 战时效果: { 剩余时间: dur } };
    const combatRes = renderBoth({ statData: playerCombatStat, nonSysCount: 2, lastUserMes: '我继续挥剑劈砍！' });
    assert.equal(combatRes.plot, '');
    assert.equal(combatRes.update, '');
  }

  const partnerCombatStat = structuredClone(activeBase);
  partnerCombatStat.关系列表['米莉安·温德姆'].状态效果 = { 音符护盾: { 剩余时间: '直至战斗结束' } };
  const partnerCombatRes = renderBoth({ statData: partnerCombatStat, nonSysCount: 2, lastUserMes: '米莉安帮忙掩护！' });
  assert.equal(partnerCombatRes.plot, '');
  assert.equal(partnerCombatRes.update, '');

  // 3) 条件 B（MOD 版）：{资源总结}/{战术动作}/{战前资源推演} 静音，同条或随后出现 {战斗结算} 立即解锁，无结算但下一轮已是纯日常时不跨条误锁
  for (const modTag of ['{战前资源推演}', '{资源总结}', '{战术动作}']) {
    const modChat = [
      { is_system: false, is_user: false, mes: `<action_info>\n${modTag}\n| 状态 |\n</action_info>` },
      { is_system: false, is_user: true, mes: '拔剑冲上去！' },
    ];
    const modRes = renderBoth({ statData: activeBase, chat: modChat });
    assert.equal(modRes.plot, '');
    assert.equal(modRes.update, '');
  }

  // Swipe 重 roll（即使末尾旧 AI 含 {战斗结算}），依然只按末条玩家消息前可见 AI 判定，100% 一致
  const modPreBattleChat = [
    { is_system: false, is_user: false, mes: '<action_info>\n{战前资源推演}\n</action_info>' },
    { is_system: false, is_user: true, mes: '拔剑迎战！' },
  ];
  const modTurn1 = renderBoth({ statData: activeBase, chat: modPreBattleChat });
  const modSwipeDuring = renderBoth({
    statData: activeBase,
    chat: [...modPreBattleChat, { is_system: false, is_user: false, mes: '{战斗结算}' }],
  });
  assert.equal(modSwipeDuring.plot, '');
  assert.equal(modSwipeDuring.plot, modTurn1.plot);
  assert.equal(modSwipeDuring.update, modTurn1.update);

  // 同条先 {战况总览}/{行动顺序} 后 {战斗结算} 且中间夹杂 is_system: true 摘要时准确解锁；若先 {战斗结算} 后另起 {战况总览} 则锁定
  const modSettledChat = [
    { is_system: true, is_user: false, mes: '[摘要] 上回触发了 {战前资源推演} 与 {攻击行动} 但尚未写结算' },
    { is_system: false, is_user: false, mes: '<action_info>\n{战况总览}\n{行动顺序}\n{攻击行动}\n{战斗结算}\n</action_info>' },
    { is_system: true, is_user: false, mes: '[摘要] 另一段包含 {战况总览} 的系统回顾' },
    { is_system: false, is_user: true, mes: '走，我们回农会交任务。' },
  ];
  const modAfterSettle = renderBoth({ statData: activeBase, chat: modSettledChat });
  assert.match(modAfterSettle.plot, /重逢自然展露/);
  assert.match(modAfterSettle.update, /本轮离场到期推进/);

  const reOpenedCombat = renderBoth({
    statData: activeBase,
    chat: [
      { is_system: false, is_user: false, mes: '<action_info>\n{战斗结算}\n...突然伏兵杀出...\n{行动顺序}\n</action_info>' },
      { is_system: false, is_user: true, mes: '小心伏兵！' },
    ],
  });
  assert.equal(reOpenedCombat.plot, '');
  assert.equal(reOpenedCombat.update, '');

  // MOD 与原版共同防多吞：前第 2 条含 {攻击行动}/{战况总览} 且无 {战斗结算}，但紧邻上 1 条 AI 已恢复纯日常时不误锁日常轮
  const modOrOrigPostDaily = renderBoth({
    statData: activeBase,
    chat: [
      { is_system: false, is_user: false, mes: '<action_info>\n{攻击行动}\n| 目标击退 |\n</action_info>' },
      { is_system: false, is_user: true, mes: '收刀劝住敌方罢手，一起下山。' },
      { is_system: false, is_user: false, mes: '敌方收手撤走，众人沿山道平安回到镇北农会前。' },
      { is_system: false, is_user: true, mes: '米莉安，咱们去门口领赏吧。' },
    ],
  });
  assert.match(modOrOrigPostDaily.plot, /重逢自然展露/);
  assert.match(modOrOrigPostDaily.update, /在场目标按需同步/);

  // 4) 原版 {行动顺序} 紧邻上 1 条 AI 时锁定，且 lastUserIdx === -1（空对话/单条开场白/无user多AI）边界安全不互悖
  const origTurn = renderBoth({
    statData: activeBase,
    chat: [
      { is_system: false, is_user: false, mes: '<action_info>\n{行动顺序}\n| 序列: A -> B |\n</action_info>' },
      { is_system: false, is_user: true, mes: '继续攻击！' },
    ],
  });
  assert.equal(origTurn.plot, '');
  assert.equal(origTurn.update, '');

  const noUserEmpty = renderBoth({ statData: activeBase, chat: [] });
  assert.match(noUserEmpty.plot, /重逢自然展露/);

  const noUserSingleCombatIntro = renderBoth({
    statData: activeBase,
    chat: [{ is_system: false, is_user: false, mes: '<action_info>\n{战况总览}\n</action_info>' }],
  });
  assert.equal(noUserSingleCombatIntro.plot, '');
  assert.equal(noUserSingleCombatIntro.update, '');

  const noUserMultiAiContinue = renderBoth({
    statData: activeBase,
    chat: [
      { is_system: false, is_user: false, mes: '<action_info>\n{战况总览}\n</action_info>' },
      { is_system: false, is_user: false, mes: '<action_info>\n{战况总览}\n| 回合2 |\n</action_info>' },
    ],
  });
  assert.match(noUserMultiAiContinue.plot, /重逢自然展露/);
});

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

  // 3) 即使双双到期，只要 6 席池满（1 在场 + 5 离场）且无其他更新任务，严守真 +0 Token 绝不单独为了清理冷却唤醒
  const fullPoolExpired = withClock(noOtherCandidate, '复兴纪元488年-4月-26日');
  fullPoolExpired.关系列表.替补1 = { 在场: true, 好感度: 20 };
  fullPoolExpired.关系列表.离场C = { 在场: false, 好感度: 25 };
  fullPoolExpired.关系列表.离场D = { 在场: false, 好感度: 25 };
  fullPoolExpired.关系列表.离场E = { 在场: false, 好感度: 25 };
  fullPoolExpired.事件.群像助手.活跃.替补1 = { 类型: '定居', 地点: '风车镇', 阶段: 1, 目标: 'A', 现状: 'a', 上次推进日: '复兴纪元488年-4月-26日', 已获知: true };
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

  // 1) 第 1 轮（turnIndex=1，奇节拍轮）：plot 亮出群像基调与在场挂念；未满 7 天搁置时不渲染“搁置多日”出口句
  const beat1Res = renderBoth({ statData, nonSysCount: 2, lastUserMes: '走，我们出发去做农会委托。' });
  assert.match(beat1Res.plot, /在场角色手头挂念（[^）]*无硬性时效或可顺路兼顾者只顺嘴带过或顺路推进[^）]*仅路线、时效确与 <user> 动向硬冲突时，同轮至多 1 人[^）]*已约暂缓者于眼下该事务收尾前勿重复催促[^）]*仅非深绑定极独立、或达关键节点确属急事且非危急时[^）]*实际离开当前场景的去向/);
  assert.doesNotMatch(beat1Res.plot, /搁置多日|已搁置/);
  assert.match(beat1Res.plot, /- 队友甲（起念筹备｜目标：找地方小吃）：正惦记街尾点心铺/);
  assert.match(beat1Res.plot, /- 队友乙（关键节点｜目标：赴旧友密约）：已到约定日正整理行囊/);
  assert.match(beat1Res.update, /若角色与 `<user>` 明确约定先配合眼下事务、事毕再续办未竟的独立个人 `目标`，则保持原 `阶段` 不置 `4`/);
  assert.match(beat1Res.update, /仅在目标出现实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时同步刷新 `上次推进日/);

  // 2) 第 4 轮（turnIndex=4，偶节拍轮）：仅出群像基调，不贴在场挂念；第 7 轮（turnIndex=7）再度亮出挂念
  const beat4Res = renderBoth({ statData, nonSysCount: 8, lastUserMes: '继续赶路。' });
  assert.match(beat4Res.plot, /群像基调:/);
  assert.doesNotMatch(beat4Res.plot, /在场角色手头挂念/);
  const beat7Res = renderBoth({ statData, nonSysCount: 14, lastUserMes: '进镇休息。' });
  assert.match(beat7Res.plot, /在场角色手头挂念/);

  // 3) 约定暂缓满 7 天搁置（stalePresent）：条件亮出“已搁置X天”与双端收口台阶
  const staleStat = structuredClone(statData);
  staleStat.事件.群像助手.活跃.队友甲.上次推进日 = '复兴纪元488年-4月-12日';
  const staleRes = renderBoth({ statData: staleStat, nonSysCount: 2, lastUserMes: '今天接着去委托。' });
  assert.match(staleRes.plot, /已搁置多日且当下无紧要事务时可温和重提或改期放下、勿无限挂起/);
  assert.match(staleRes.plot, /- 队友甲（起念筹备｜已搁置8天｜目标：找地方小吃）：正惦记街尾点心铺/);
  assert.match(staleRes.update, /\* 队友甲（流动｜阶段 1\/4｜已获知：true｜目标：找地方小吃｜现状：正惦记街尾点心铺｜地点：风车镇｜已搁置8天）/);
  assert.match(staleRes.update, /若正文明确表态该暂缓目标因搁置多日、跨城远行或时机已过而先放下或改期另办，则视为作罢直接置 `阶段: 4` 结案释槽/);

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
  assert.match(presentEnroll.update, /在场同行者宜取可穿插于同行途中或停驻间隙推进的挂念，不必刻意制造离队冲突/);

  const absentEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '王都' },
      关系列表: { 远方旧友: { 在场: false, 好感度: 50 } },
      事件: {},
    },
    nonSysCount: 4,
  });
  assert.doesNotMatch(absentEnroll.update, /在场同行者宜取/);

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

test('30. I-6 单日百轮压测：7 席软溢位防饿死 + 在场冷却 hardTurns 保底', () => {
  // 1) 0 在场 + 6 离场（满 6 席）：新离场候选被死锁，但合格在场队友可借第 7 席软溢位入池
  const sixAbsentStat = {
    世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
    关系列表: {
      新在场队友: { 在场: true, 好感度: 30 },
      新离场候选: { 在场: false, 好感度: 90, 命定契约: true },
    },
    事件: { 群像助手: { 版本: 1, 活跃: {} } },
  };
  for (let i = 1; i <= 6; i += 1) {
    sixAbsentStat.关系列表[`离场${i}`] = { 在场: false, 好感度: 50 };
    sixAbsentStat.事件.群像助手.活跃[`离场${i}`] = {
      类型: '定居', 地点: `城${i}`, 阶段: 1, 目标: `G${i}`, 现状: `S${i}`, 上次推进日: '复兴纪元488年-4月-20日', 已获知: true,
    };
  }
  const softRes = renderBoth({ statData: sixAbsentStat, nonSysCount: 4 });
  assert.match(softRes.update, /\* 新在场队友（/);
  assert.doesNotMatch(softRes.update, /\* 新离场候选（/);

  // 去掉在场候选后，6 离场时离场侧死守 maxActive=6 不多招
  const noPresentSix = structuredClone(sixAbsentStat);
  delete noPresentSix.关系列表.新在场队友;
  assert.equal(renderBoth({ statData: noPresentSix, nonSysCount: 4 }).update, '');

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

  // 2) 第二层满 7 席三级腾挪（仅 remove、绝不写冷却）
  const makeFull7 = (activeOverride) => ({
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
    },
    事件: { 群像助手: { 版本: 1, 活跃: activeOverride } },
  });
  const baseRec = (stage, known) => ({
    类型: '定居', 地点: '港城', 阶段: stage, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-20日', 已获知: known,
  });

  const t1Res = renderBoth({
    statData: makeFull7({
      一顺位甲: baseRec(1, true),
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
    }),
    nonSysCount: 4,
  });
  assert.match(t1Res.update, /满池腾位/);
  assert.doesNotMatch(t1Res.update, /写入退池冷却/);
  assert.deepEqual(extractJsonPatches(t1Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/一顺位甲' }]);

  const t2Res = renderBoth({
    statData: makeFull7({
      二顺位乙: baseRec(1, false),
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t2Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/二顺位乙' }]);

  const t3Res = renderBoth({
    statData: makeFull7({
      三顺位丙: baseRec(4, false),
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
      一顺位甲: baseRec(2, true),
    }),
    nonSysCount: 4,
  });
  assert.deepEqual(extractJsonPatches(t3Res.update), [{ op: 'remove', path: '/事件/群像助手/活跃/三顺位丙' }]);

  const noKillRes = renderBoth({
    statData: makeFull7({
      翻脸宿敌: baseRec(1, true),
      契约老友: baseRec(4, false),
      中段弧光1: baseRec(2, true),
      中段弧光2: baseRec(3, false),
      中段弧光3: baseRec(2, false),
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
  assert.match(res.update, /保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称/);
  assert.match(res.update, /\* 停滞角色（[^）]*｜上轮偏停滞，本轮务必落子产出具体行动结果）/);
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
  assert.match(advOut, /核心依赖的公共事态已在正文了结/);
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
  assert.match(enrollOut, /不以小队眼下共行的委托、即时日程，或当地正在发酵的突发案情与公共悬赏代充/);
});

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

  // 原地暂停角色仍计入 _curPresentInPool（不误算入 _curAbsentInPool，满在场 1 席时不误招第 2 名在场）
  const quotaCheck = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-20日', 地点: '风车镇' },
      关系列表: {
        羁绊同伴: { 在场: true, 好感度: 100, 命定契约: true },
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
          },
        },
        任务情报板: {
          羁绊: { 进行中: { 角色: '羁绊同伴', 档位: 50 } },
        },
      },
    },
    nonSysCount: 8,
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
            旧存印记: { 事: '买下旧书肆', 向: '筹建抄书工坊', 日: '复兴纪元488年-3月-1日' },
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

  // 2) 满 7 席 tier3 腾挪（4 阶未超期被腾位）绝不写入印记
  const rels = { 新在场队友: { 在场: true, 命定契约: true, 好感度: 60, 身份: '法师' } };
  const active = {};
  for (let i = 1; i <= 7; i += 1) {
    const k = `离场角${i}`;
    rels[k] = { 在场: false, 命定契约: i <= 6, 好感度: 40 + i, 身份: '冒险者' };
    active[k] = {
      类型: '定居',
      地点: '远城',
      阶段: i === 7 ? 4 : 2,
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
  assert.ok(evictPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/活跃/离场角7'));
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

test('47. I-8 本地印记满 10 条淘汰顺位与有效条目计数防脏键误踢', () => {
  const mkFull = ({ dirtyExtra = false } = {}) => {
    const rels = {
      新入柜甲: { 在场: false, 命定契约: true, 好感度: 80, 身份: '剑圣' },
      新入柜乙: { 在场: false, 好感度: 70, 身份: '炼金师' },
    };
    const imprints = {};
    const count = dirtyExtra ? 9 : 10;
    for (let i = 1; i <= count; i += 1) {
      const k = `印记${i}`;
      // 印记1~8 契约或高好感；印记9 非契约好感 35 日 4月5日；印记10 非契约好感 35 日 4月1日（最旧低优先应被淘汰）
      rels[k] = {
        在场: false,
        命定契约: i <= 6,
        好感度: i >= 9 ? 35 : 50 + i,
        身份: '旅人',
      };
      imprints[k] = {
        事: `完成事${i}`,
        向: `前往向${i}`,
        日: i === 10 ? '复兴纪元488年-4月-1日' : `复兴纪元488年-4月-${String(i + 2).padStart(2, '0')}日`,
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

  // 1) 真实满 10 条：限流 1 人入柜，并精准选出最旧低优先非契约「印记10」附带 remove
  const fullPatches = extractJsonPatches(mkFull().update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(fullPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(!fullPatches.some((p) => p.path === '/事件/群像助手/印记/新入柜乙'));
  assert.ok(fullPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/印记10'));

  // 2) 9 条有效 + 1 条脏键：实际有效计数 9 < 10，只清理脏键，绝不误淘汰有效印记
  const dirtyPatches = extractJsonPatches(mkFull({ dirtyExtra: true }).update).filter((p) => p.path.startsWith('/事件/群像助手/印记/'));
  assert.ok(dirtyPatches.some((p) => p.op === 'insert' && p.path === '/事件/群像助手/印记/新入柜甲'));
  assert.ok(dirtyPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/无效脏键'));
  assert.ok(!dirtyPatches.some((p) => p.op === 'remove' && p.path === '/事件/群像助手/印记/印记9'));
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
  checkSpan('复兴纪元488年-5月-1日', '复兴纪元488年-4月-20日', /别后约 11 天，后续方向初见端倪/);
  checkSpan('复兴纪元488年-8月-1日', '复兴纪元488年-4月-20日', /别后约 103 天，沿既定方向已有阶段性进展/);
  checkSpan('复兴纪元489年-5月-1日', '复兴纪元488年-4月-20日', /别后约 376 天，允许沿既定方向产生显著的处境/);
  checkSpan('复兴纪元488年-4月-10日', '复兴纪元488年-4月-20日', /距上次记档已过一段时日/);
  checkSpan('无历法之日', '复兴纪元488年-4月-20日', /距上次记档已过一段时日/);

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
  // 1) 有效 id + 结局：离场 30 天（远超 14 天）仍留虚拟冷冻不入普通离场池（+0 Token）
  const frozenStory = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-20日', 地点: '风车镇' },
      关系列表: { 独行侠: { 在场: false, 好感度: 60, 身份: '剑客' } },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [{ id: 'arc_1', 标题: '霜刃初鸣', 主角名: '独行侠', 季数: 1, 结局: '击退寒潮后独自北上寻师', 结案日: '复兴纪元488年-4月-16日', 结案消息数: 10 }],
          },
        },
        群像助手: { 版本: 1, 活跃: {} },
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
  assert.match(noCal.plot, /距上次记档已过一段时日/);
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
  assert.match(fallback10.plot, /若该角色自上次篇章落幕后一直与 <user> 同行未曾分开，则跳过久别演化/);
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
  assert.match(c1.update, /将对应 `已解冻篇章` 数组一并写入此建根对象/);
  assert.match(c1.update, /并入上方建根对象 `已解冻篇章: \["arc_u1"\]`/);
  const p1 = extractJsonPatches(c1.update);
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
