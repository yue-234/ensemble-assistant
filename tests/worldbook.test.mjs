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

function makeChat(nonSysCount, sysCount = 0, lastMes = '') {
  const list = [];
  for (let i = 0; i < sysCount; i += 1) {
    list.push({ is_system: true, mes: `sys-${i}` });
  }
  for (let i = 0; i < nonSysCount; i += 1) {
    const isLast = i === nonSysCount - 1;
    list.push({ is_system: false, is_user: i % 2 === 1, mes: isLast && lastMes ? lastMes : `msg-${i}` });
  }
  return list;
}

function renderBoth({ statData = {}, nonSysCount = 2, sysCount = 0, lastMes = '', noST = false } = {}) {
  const ctx = {
    getvar: (key, opts) => {
      if (key === 'stat_data') return statData;
      return opts && 'defaults' in opts ? opts.defaults : undefined;
    },
    SillyTavern: noST
      ? undefined
      : {
          getContext: () => ({ chat: makeChat(nonSysCount, sysCount, lastMes) }),
        },
  };
  return {
    plot: ejs.render(PLOT_TPL, ctx),
    update: ejs.render(UPDATE_TPL, ctx),
  };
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

  // 非节拍轮（nonSysCount=4 -> turn 2），满 4 人，全已获知，无到期，在场角色已到阶段 4 但未结案不成立 -> 用全离场未到期测真 +0 Token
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

test('3. 开局首次初始化合并单次 insert，单轮限流 1 人且优先在场高优先级角色', () => {
  const { plot, update } = renderBoth({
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
    nonSysCount: 2, // 第 1 轮节拍命中
  });

  assert.match(plot, /^<群像动态>[\s\S]*<\/群像动态>$/);
  assert.match(plot, /同场多名角色时/);
  assert.match(plot, /领队式交互/);
  assert.match(plot, /也不刻意用生硬反问收尾/);

  assert.match(update, /^<群像状态更新协议>[\s\S]*<\/群像状态更新协议>$/);
  assert.match(update, /首次初始化：直接用 1 条 `insert` 创建 `\/事件\/群像助手`/);
  assert.match(update, /\* 契约在场（建议类型：流动｜参考地点：银松镇｜身份：游侠｜固定 `已获知`: `true`）/);
  assert.doesNotMatch(update, /普通在场/);
  assert.doesNotMatch(update, /高好感离场/);
  assert.doesNotMatch(update, /隐藏角色/);
});

test('4. 4 人共用池硬配额（2 在场上限 + 2 离场保底）与无离场时临时借位', () => {
  // 已有 2 在场在池，且存在离场候选与第 3 名在场候选 -> 强制补离场
  const resQuota = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '银松镇' },
      关系列表: {
        在场1: { 在场: true, 好感度: 60 },
        在场2: { 在场: true, 好感度: 55 },
        在场3: { 在场: true, 命定契约: true, 好感度: 95 },
        离场1: { 在场: false, 好感度: 10, 职业: '行商' },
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
  assert.match(resQuota.update, /\* 离场1（建议类型：流动/);
  assert.doesNotMatch(resQuota.update, /\* 在场3/);

  // 全场无离场候选时，允许第 3 名在场临时借位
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
  assert.match(resBorrow.update, /\* 在场3（建议类型：定居｜参考地点：银松镇/);
});

test('5. 离场非契约角色首次入池透传喜爱/短背景/非隐藏资产位置，且绝不泄露 _隐藏 资产', () => {
  const longBg = '一二三四五六七八九十'.repeat(8); // 80 字，应被截断到 60 字加省略号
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
            炉火工坊: { 位置: '黑沼镇东街', _隐藏: false },
            旧马车: { 位置: '' },
            第三项资产: { 位置: '港城' },
          },
        },
      },
      事件: {},
    },
    nonSysCount: 4,
  });

  assert.match(update, /参考地点：黑沼镇东街/);
  assert.match(update, /喜爱：红酒、锻造古谱/);
  assert.match(update, /背景摘录：.{60}…/);
  assert.match(update, /名下资产：炉火工坊（黑沼镇东街）、旧马车/);
  assert.doesNotMatch(update, /秘密金库/);
  assert.doesNotMatch(update, /地下密室/);
  assert.doesNotMatch(update, /第三项资产/);
  assert.match(update, /固定 `已获知`: `false`/);

  // 已缔结契约的离场角色不重复透传摘要（原卡已完整展示）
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
            流动到期A: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '找船', 现状: '打听', 上次推进日: '复兴纪元488年-4月-18日', 已获知: true }, // 2 天，ratio=1.0
            流动未满: { 类型: '流动', 地点: '港城', 阶段: 1, 目标: '买药', 现状: '比价', 上次推进日: '复兴纪元488年-4月-19日', 已获知: true }, // 1 天不推
            定居到期B: { 类型: '定居', 地点: '黑沼镇', 阶段: 2, 目标: '修坊', 现状: '备料', 上次推进日: '复兴纪元488年-4月-10日', 已获知: true }, // 10 天，ratio=1.43
            流动超久C: { 类型: '流动', 地点: '边城', 阶段: 2, 目标: '寻人', 现状: '追踪', 上次推进日: '复兴纪元488年-4月-14日', 已获知: true }, // 6 天，ratio=3.0
            跨纪元D: { 类型: '流动', 地点: '古遗迹', 阶段: 1, 目标: '考古', 现状: '待定', 上次推进日: '旧神纪元488年-4月-01日', 已获知: true },
            倒退E: { 类型: '流动', 地点: '边城', 阶段: 1, 目标: '休整', 现状: '待定', 上次推进日: '复兴纪元488年-4月-25日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });

  assert.match(update, /本轮离场到期推进/);
  assert.match(update, /\* 流动超久C（流动｜当前地点：边城｜阶段 2 → 3｜.*｜已过 6 天）/);
  assert.match(update, /\* 定居到期B（定居｜当前地点：黑沼镇｜阶段 2 → 3｜.*｜已过 10 天）/);
  // 单轮最多 2 节点，流动到期A 顺延下一轮
  assert.doesNotMatch(update, /\* 流动到期A/);
  assert.doesNotMatch(update, /流动未满/);
  assert.doesNotMatch(update, /跨纪元D/);
  assert.doesNotMatch(update, /倒退E/);
  // 铁律：离场推进严禁包含“观望/暂缓”
  assert.doesNotMatch(update, /观望|暂缓/);
});

test('7. 在场角色冻结后台走表 + 降频防常驻 + 末条提及唤醒极简瘦身同步', () => {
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

  // 非节拍轮且末条未提及角色名 -> 即使已过 49 天也冻结后台走表，且降频为真 +0 Token 空串
  const silentTurn = renderBoth({ statData, nonSysCount: 4, lastMes: '我先去集市买几瓶药水。' });
  assert.equal(silentTurn.plot, '');
  assert.equal(silentTurn.update, '');

  // 非节拍轮但末条消息提及该角色 -> 精准唤醒极简瘦身版在场同步，不带演进风格与离场通则
  const mentionedTurn = renderBoth({ statData, nonSysCount: 4, lastMes: '随行骑士，我们去铁匠铺看看秘银吧。' });
  assert.equal(mentionedTurn.plot, '');
  assert.doesNotMatch(mentionedTurn.update, /本轮离场到期推进/);
  assert.doesNotMatch(mentionedTurn.update, /演进风格/);
  assert.doesNotMatch(mentionedTurn.update, /公共事实一致性/);
  assert.match(mentionedTurn.update, /在场目标按需同步/);
  assert.match(mentionedTurn.update, /正文事实优先于旧状态快照/);
  assert.match(mentionedTurn.update, /上次推进日: "复兴纪元488年-5月-20日"/);
  assert.match(mentionedTurn.update, /\* 随行骑士（阶段 2\/4｜目标：重铸配剑｜现状：寻找秘银）/);

  // 节拍轮（nonSysCount=2 -> turn 1）即使未点名也正常放行极简在场同步
  const beatTurn = renderBoth({ statData, nonSysCount: 2, lastMes: '今天天气不错。' });
  assert.match(beatTurn.plot, /群像基调:/);
  assert.match(beatTurn.update, /在场目标按需同步/);
  assert.doesNotMatch(beatTurn.update, /演进风格/);
});

test('8. 重逢自然展露（以果代因、无系统阶段编号、兼容字符串 "false"、RFC 6902 路径转义）', () => {
  const specialName = '莉娜/黑猫~1';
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
    nonSysCount: 4, // 非节拍轮
  });

  assert.match(plot, /重逢自然展露（以果代因/);
  assert.match(plot, /莉娜\/黑猫~1（目标：盘下拐角店面）：已签草约正筹备招牌/);
  assert.doesNotMatch(plot, /阶段3\/4/);
  assert.doesNotMatch(plot, /群像基调:/);
  assert.doesNotMatch(plot, /在场角色手头挂念/);

  assert.match(
    update,
    /\{ "op": "replace", "path": "\/事件\/群像助手\/活跃\/莉娜~1黑猫~01\/已获知", "value": true \}/,
  );
  // 重逢轮若无起念/离场推进，同样保持瘦身不输出演进风格
  assert.doesNotMatch(update, /演进风格/);
});

test('9. 结案退池（阶段 4 已获知 / 阶段 4 超 30 天归档 / 孤儿清理），同轮不既删又补超 4 人', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-6月-01日', 地点: '王都' },
      关系列表: {
        已展露完结: { 在场: false },
        超期未见完结: { 在场: false },
        未超期完结: { 在场: false },
        被隐藏角色: { 在场: false, _隐藏: true },
        排队新人: { 在场: true, 好感度: 90 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            已展露完结: { 类型: '定居', 地点: '王都', 阶段: 4, 目标: 'T1', 现状: 'S1', 上次推进日: '复兴纪元488年-5月-30日', 已获知: true },
            超期未见完结: { 类型: '流动', 地点: '北境', 阶段: 4, 目标: 'T2', 现状: 'S2', 上次推进日: '复兴纪元488年-4月-20日', 已获知: false },
            未超期完结: { 类型: '流动', 地点: '南港', 阶段: 4, 目标: 'T3', 现状: 'S3', 上次推进日: '复兴纪元488年-5月-20日', 已获知: false },
            被隐藏角色: { 类型: '定居', 地点: '王都', 阶段: 2, 目标: 'T4', 现状: 'S4', 上次推进日: '复兴纪元488年-5月-01日', 已获知: true },
          },
        },
      },
    },
    nonSysCount: 4,
  });

  assert.match(update, /"op": "remove", "path": "\/事件\/群像助手\/活跃\/已展露完结"/);
  assert.match(update, /"op": "remove", "path": "\/事件\/群像助手\/活跃\/超期未见完结"/);
  assert.match(update, /"op": "remove", "path": "\/事件\/群像助手\/活跃\/被隐藏角色"/);
  assert.doesNotMatch(update, /"path": "\/事件\/群像助手\/活跃\/未超期完结"/);
  // 池原本占满 4 槽，本轮仅做退池移除，不同轮同时塞入排队新人
  assert.doesNotMatch(update, /本轮新入池起念/);
  assert.doesNotMatch(update, /排队新人/);
  // 纯退池轮按需瘦身，不输出多余的演进风格与公共事实一致性规则
  assert.doesNotMatch(update, /演进风格/);
  assert.doesNotMatch(update, /公共事实一致性/);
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
    nonSysCount: 2, // 节拍轮
  });

  assert.match(plot, /群像基调:/);
  assert.equal(update, '');
});

test('11. 防御性只读礼让《任务助手》进行中与待开启（含 nonSysMsgCount > 消息数 + 2 过期恢复）', () => {
  const baseStat = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: {
      羁绊中角色: { 在场: true, 好感度: 80 },
      待开启角色: { 在场: true, 好感度: 60 },
    },
    事件: {
      任务情报板: {
        羁绊: {
          进行中: { 角色: '羁绊中角色', 档位: 50 },
          待开启: { 角色: '待开启角色', 档位: 50, 消息数: '10' },
        },
      },
    },
  };

  // nonSysCount = 12 <= 10 + 2 -> 两人都静音，全场无合格在场者 -> 双条严格空串 +0 Token
  const mutedRes = renderBoth({ statData: baseStat, nonSysCount: 12, sysCount: 5 });
  assert.equal(mutedRes.plot, '');
  assert.equal(mutedRes.update, '');

  // nonSysCount = 13 > 10 + 2 -> 待开启已过期失效，待开启角色恢复正常入池与在场互动；进行中角色仍静音
  const expiredRes = renderBoth({ statData: baseStat, nonSysCount: 13, sysCount: 5 });
  assert.match(expiredRes.plot, /群像基调:/);
  assert.match(expiredRes.update, /\* 待开启角色/);
  assert.doesNotMatch(expiredRes.update, /羁绊中角色/);

  // 上游任务情报板结构突变（如被改成字符串或 null）时静默降级不报错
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

test('12. 纯楼层节拍规律：每 3 轮触发 1 次（第 1、4、7 轮命中，中间轮严格空串）', () => {
  const statData = {
    世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
    关系列表: { 同伴A: { 在场: true, 好感度: 50 } },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          同伴A: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: 'G', 现状: 'S', 上次推进日: '复兴纪元488年-4月-16日', 已获知: true },
        },
      },
    },
  };

  const hits = [2, 4, 6, 8, 10, 12, 14].map((n) => renderBoth({ statData, nonSysCount: n }).plot !== '');
  assert.deepEqual(hits, [true, false, false, true, false, false, true]);
});

test('13. 根对象存在但缺失「活跃」容器时，自动提示补建 /事件/群像助手/活跃', () => {
  const { update } = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-4月-16日', 地点: '王都' },
      关系列表: { 伙伴甲: { 在场: true, 好感度: 50 } },
      事件: { 群像助手: { 版本: 1 } },
    },
    nonSysCount: 4,
  });
  assert.match(update, /补建活跃容器：用 1 条 `insert` 创建 `\/事件\/群像助手\/活跃`/);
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
  assert.match(ok.update, /\* 旅人乙（建议类型：流动/);

  const broken = renderBoth({ statData: '{bad-json', noST: true });
  assert.equal(broken.plot, '');
  assert.equal(broken.update, '');
});
