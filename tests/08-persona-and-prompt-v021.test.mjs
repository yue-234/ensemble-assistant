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
  上次推进轮: 2,
  已获知: true,
  ...overrides,
});

const renderPersonaInAdvance = (personaVal, overrides = {}) => renderBoth({
  statData: {
    世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
    关系列表: {
      测试熟人: {
        在场: false,
        命定契约: false,
        好感度: 25,
        身份: '工匠',
        性格: personaVal,
        ...overrides,
      },
    },
    事件: {
      群像助手: {
        版本: 1,
        活跃: {
          测试熟人: mkRec(),
        },
      },
    },
  },
  nonSysCount: 10,
});

test('87. I-12 性情清洗与格式化：字符串/管道符/换行、数组、对象（键值与数值权重）、空串、_隐藏与 16 字标点边界截断', () => {
  // 1) 普通字符串正常透传
  const plain = renderPersonaInAdvance('外冷内热、讲究分寸');
  assert.match(plain.update, /｜已过 9 天｜性情：外冷内热、讲究分寸/);

  // 2) 首尾/连缀管道符、空格夹顿号与换行/制表符清洗，不产生前导顿号、双顿号或空格夹顿号
  const dirty = renderPersonaInAdvance('｜外冷内热、 | 护短\n\t｜');
  assert.match(dirty.update, /｜性情：外冷内热、护短/);
  assert.doesNotMatch(dirty.update, /性情：、|、、|、\s+、/);

  // 3) 数组型（含数字、空串、null、字符串假值、带管道符元素）
  const arr = renderPersonaInAdvance([80, '  沉稳｜', '', null, 'false', '0', '｜护短', '讲信用']);
  assert.match(arr.update, /｜性情：沉稳、护短、讲信用）/);
  assert.doesNotMatch(arr.update, /性情：[^）\n]*(?:80|false|0)/);

  // 3.5) 顶层纯数字与字符串假值均拦截
  assert.doesNotMatch(renderPersonaInAdvance(0).update, /性情：/);
  assert.doesNotMatch(renderPersonaInAdvance(99).update, /性情：/);
  assert.doesNotMatch(renderPersonaInAdvance('false').update, /性情：/);

  // 4) 对象型：字符串键值描述优先取值，空串/字符串假值不漏键名，嵌套数组扁平提取，嵌套对象/空容器/_隐藏/原型键全部拦截
  const objComplex = Object.assign(Object.create(null), {
    表象: '嘴硬冷淡',
    内里: '暗中照应',
    特征: ['讲分寸', 'false', 12],
    空项: '   ',
    急躁: 'false',
    鲁莽: '0',
    怯懦: '否',
    秘密面: { _隐藏: true, 内心: '不应泄出' },
    表里: { 外: '不展开' },
    空对象: {},
    空数组: [],
    _隐藏: '不该出现',
    ['__proto__']: '原型污染',
    constructor: '构造器污染',
  });
  const objDesc = renderPersonaInAdvance(objComplex);
  assert.match(objDesc.update, /｜性情：嘴硬冷淡、暗中照应、讲分寸/);
  assert.doesNotMatch(objDesc.update, /特征|空项|急躁|鲁莽|怯懦|秘密面|表里|空对象|空数组|不该出现|_隐藏|原型污染|构造器污染|12/);

  // 5) 对象型：数值权重与布尔集合，跳过 0/负数/false/NaN，绝不把数字或反向负权重当作性情值输出
  const objWeight = renderPersonaInAdvance({
    冷静: 90,
    护短: 70,
    细心: true,
    急躁: 0,
    阴险: -30,
    鲁莽: false,
    异常: Number.NaN,
  });
  assert.match(objWeight.update, /｜性情：冷静、护短、细心/);
  assert.doesNotMatch(objWeight.update, /90|70|急躁|阴险|-30|鲁莽|异常|性情：0/);

  // 6) 超 16 字截断：第 16 位落在顿号/开括号剥离残标点；全开括号剥空回退；Emoji 代理对按完整码点切片不产生孤立代理项
  const cutComma = renderPersonaInAdvance('外冷内热讲究体面重诺爱算账细心、还很护短');
  assert.match(cutComma.update, /｜性情：外冷内热讲究体面重诺爱算账细心…/);
  assert.doesNotMatch(cutComma.update, /、…/);

  const cutBracket = renderPersonaInAdvance('沉稳寡言极重情义凡事总留有余地（其实很嘴硬）');
  assert.match(cutBracket.update, /｜性情：沉稳寡言极重情义凡事总留有余地…/);
  assert.doesNotMatch(cutBracket.update, /（…/);

  const cutAllPunct = renderPersonaInAdvance('（（（（（（（（（（（（（（（（护短');
  assert.match(cutAllPunct.update, /｜性情：（（（（（（（（（（（（（（（（…/);

  const cutEmoji = renderPersonaInAdvance('一二三四五六七八九十一二三四五😊护短');
  assert.match(cutEmoji.update, /｜性情：一二三四五六七八九十一二三四五😊…/);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cutEmoji.update), false);
});

test('88. I-12 作用域与隔离门控：非契约普通与远征入池/推进透传、契约与在场隔离、空值不拼空标签且不干扰 hasBg', () => {
  // 1) 非契约离场普通角色首次入池：性情排在喜爱之前；同轮推进亦位于 spanText 后、sameLocPeers 前
  const enrollOrdinary = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        港城匠人: {
          在场: false,
          命定契约: false,
          好感度: 25,
          身份: '铁匠',
          性格: '嘴硬心软',
          喜爱: ['麦酒'],
          背景故事: '曾为老商队打造过防潮车轴。',
        },
      },
      事件: { 群像助手: { 版本: 1, 活跃: {} } },
    },
    nonSysCount: 6,
  });
  assert.match(enrollOrdinary.update, /\* 港城匠人（[^\n]*｜身份：铁匠｜性情：嘴硬心软｜喜爱：麦酒｜背景摘录：/);
  assert.match(enrollOrdinary.update, /Patch 模板（替换 `<...>` 占位，`类型` 仅填 `"定居"` 或 `"流动"`）：/);
  const ordPatches = extractJsonPatches(enrollOrdinary.update);
  assert.equal(ordPatches.length, 1);
  assert.equal(ordPatches[0].op, 'insert');
  assert.equal(ordPatches[0].path, '/事件/群像助手/活跃/港城匠人');

  // 2) 推进轮位置校验：spanText 之后、sameLocPeers 之前
  const advWithPeer = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        甲匠: { 在场: false, 命定契约: false, 好感度: 30, 身份: '铁匠', 性格: '细致较真' },
        乙商: { 在场: false, 命定契约: false, 好感度: 25, 身份: '行商' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            甲匠: mkRec({ 地点: '港城' }),
            乙商: mkRec({ 地点: '港城', 上次推进日: '复兴纪元488年-5月-9日', 上次推进轮: 4 }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.match(advWithPeer.update, /\* 甲匠（定居｜地点：港城｜[^）]*｜已过 9 天｜性情：细致较真｜同地活跃：乙商/);

  // 3) 非契约远征角色入池与推进均正常透传性情；契约角色（含契约远征）与在场角色绝不透传
  const expNonContractEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        独行游侠: {
          在场: false,
          命定契约: false,
          好感度: 55,
          身份: '游侠',
          性格: '桀骜寡言',
          背景故事: '常年独行北境荒原。',
        },
        在场随行: {
          在场: true,
          命定契约: false,
          好感度: 30,
          身份: '护卫',
          性格: '乐观直爽',
        },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场随行: mkRec({ 地点: '王都', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5 }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.match(expNonContractEnroll.update, /\* 独行游侠（`类型`：已锁定 `"远征"`[^\n]*｜性情：桀骜寡言/);

  // 非契约远征离场推进正常透传性情；契约角色入池严格不透传性情
  const expNonContractAdv = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        独行游侠: { 在场: false, 命定契约: false, 好感度: 55, 身份: '游侠', 性格: '桀骜寡言' },
        契约老友: { 在场: false, 命定契约: true, 好感度: 85, 身份: '药师', 性格: '温和细致' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            独行游侠: mkRec({ 类型: '远征', 地点: '北境雪原', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.match(expNonContractAdv.update, /\* 独行游侠（远征｜地点：北境雪原｜[^\n]*｜已过 9 天｜性情：桀骜寡言/);
  assert.match(expNonContractAdv.update, /\* 契约老友（/);
  assert.doesNotMatch(expNonContractAdv.update, /温和细致/);

  const contractAndPresent = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        契约远征者: { 在场: false, 命定契约: true, 好感度: 90, 身份: '骑士', 性格: '沉稳克制' },
        在场新队友: { 在场: true, 命定契约: false, 好感度: 40, 身份: '学者', 性格: '好奇心重' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            契约远征者: mkRec({ 类型: '远征', 地点: '北境' }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.match(contractAndPresent.update, /\* 契约远征者（远征｜/);
  assert.match(contractAndPresent.update, /\* 在场新队友（/);
  assert.doesNotMatch(contractAndPresent.update, /性情：/);

  // 4) 无性格字段或全空白对象绝不拼出空 ｜性情：
  const emptyPersona = renderPersonaInAdvance({ 空: '', 关: false });
  assert.match(emptyPersona.update, /\* 测试熟人（定居｜/);
  assert.doesNotMatch(emptyPersona.update, /性情：/);

  // 5) 不干扰 hasBg：仅有性格无背景故事、低好感且未被提及的普通熟人在已有 >=2 离场时不应凭性格通过入池门控
  const noBgGate = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        已活跃甲: { 在场: false, 命定契约: false, 好感度: 30, 身份: '铁匠' },
        已活跃乙: { 在场: false, 命定契约: false, 好感度: 30, 身份: '药师' },
        白板路人: { 在场: false, 命定契约: false, 好感度: 2, 身份: '镇民', 性格: '勤快老实' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            已活跃甲: mkRec({ 地点: '港城', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5 }),
            已活跃乙: mkRec({ 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5 }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.equal(noBgGate.update, '');
});

test('89. I-11 反套路三锚点、无损瘦身与红线断言（L12 / L50 / L53 锁死远征 / L66-L68 / 零观望暂缓）', () => {
  // 1) 远征入池轮：验证 L12 客观相容不洞悉私下意图、L14 瘦身仍保留日期轮次、L50 温和专属化、L53 保住远征锁死且合法 Patch
  const expEnroll = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        独行游侠: { 在场: false, 命定契约: false, 好感度: 55, 身份: '游侠', 性格: '孤傲谨慎', 背景故事: '曾追踪旧商路。' },
        随行同伴: { 在场: true, 命定契约: false, 好感度: 40, 身份: '剑士' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            随行同伴: mkRec({ 地点: '王都', 上次推进日: '复兴纪元488年-5月-10日', 上次推进轮: 5 }),
          },
        },
      },
    },
    nonSysCount: 10,
  });
  assert.match(expEnroll.update, /事实仅以客观可见动静彼此相容，不凭空洞悉彼此私下意图。/);
  assert.match(expEnroll.update, /也不得越权介入 `<user>` 当前主线委托/);
  assert.match(expEnroll.update, /`上次推进日`（固定 `"复兴纪元488年-5月-10日"`）、`上次推进轮`（固定 `5`）/);
  assert.doesNotMatch(expEnroll.update, /每次推进仅按子路径更新既有标准键/);
  assert.match(expEnroll.update, /起念贴合该角色自身性情与处境，避免泛化雷同/);
  assert.match(expEnroll.update, /`类型` 已锁定为 `"远征"`，不得改写/);
  assert.doesNotMatch(expEnroll.update, /换作他人无法照搬/);
  const patches = extractJsonPatches(expEnroll.update);
  assert.equal(patches.length, 1);
  assert.equal(patches[0].value['类型'], '远征');

  // 2) 离场推进轮（混合 day + 无可用日期）：验证 L66 推进性格滤镜与定稿精简句、不含观望/暂缓
  const mixedAdv = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        日轨熟人: { 在场: false, 命定契约: false, 好感度: 30, 身份: '药师', 性格: '耐心细腻' },
        无日熟人: { 在场: false, 命定契约: false, 好感度: 30, 身份: '游侠', 性格: '果断敏锐' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            日轨熟人: mkRec({ 地点: '港城', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
            无日熟人: mkRec({ 类型: '流动', 地点: '风车镇', 上次推进日: '非法日期', 上次推进轮: 1 }),
          },
        },
      },
    },
    nonSysCount: 30, // _turnIndex = 15 -> 无日熟人 turnsElapsed = 14 >= 12
  });
  assert.match(mixedAdv.update, /`上次推进日` 填 `复兴纪元488年-5月-10日`，`上次推进轮` 填 `15`/);
  assert.match(mixedAdv.update, /推进与应对阻力的方式贴合该角色固有性情/);
  assert.match(mixedAdv.update, /无可用日期项按局部尺度仅推进至所标阶段。/);
  assert.doesNotMatch(mixedAdv.update, /仅推进至所标阶段一格进展/);
  assert.doesNotMatch(mixedAdv.update, /观望|暂缓/);

  // 3) 纯非天数推进轮（无历法）：验证 L68 保留现代书面语“同一脉络”与推进性格滤镜
  const noDateAdv = renderBoth({
    statData: {
      世界: { 时间: '某日清晨', 地点: '王都' },
      关系列表: {
        无日熟人: { 在场: false, 命定契约: false, 好感度: 30, 身份: '游侠', 性格: '果断敏锐' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            无日熟人: mkRec({ 类型: '流动', 地点: '风车镇', 上次推进日: '某日傍晚', 上次推进轮: 1 }),
          },
        },
      },
    },
    nonSysCount: 30,
  });
  assert.match(noDateAdv.update, /沿原目标同一脉络深化转折，禁止跳往毫不相干的新事务；推进与应对阻力的方式贴合该角色固有性情/);
  assert.match(noDateAdv.update, /无可用日期项按局部尺度推进。/);
  assert.doesNotMatch(noDateAdv.update, /观望|暂缓/);

  // 4) L42 首次建根、L47 补建活跃容器精简模板行与合法 Patch 校验
  const initRootRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: { 港城铁匠: { 在场: false, 命定契约: false, 好感度: 30, 身份: '铁匠', 性格: '耿直护短' } },
      事件: {},
    },
    nonSysCount: 4,
  });
  assert.match(initRootRes.update, /Patch 模板（替换 `<...>` 占位，其中 `类型` 只能在 `"定居"` 与 `"流动"` 中二选一）：/);
  const initPatches = extractJsonPatches(initRootRes.update);
  assert.equal(initPatches.length, 1);
  assert.equal(initPatches[0].path, '/事件/群像助手');

  const initActiveRes = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: { 港城铁匠: { 在场: false, 命定契约: false, 好感度: 30, 身份: '铁匠', 性格: '耿直护短' } },
      事件: { 群像助手: { 版本: 1 } },
    },
    nonSysCount: 4,
  });
  assert.match(initActiveRes.update, /补建活跃容器：[^\n]*Patch 模板（替换 `<...>` 占位，其中 `类型` 只能在 `"定居"` 与 `"流动"` 中二选一）：/);
  const activePatches = extractJsonPatches(initActiveRes.update);
  assert.equal(activePatches.length, 1);
  assert.equal(activePatches[0].path, '/事件/群像助手/活跃');

  // 5) L66 与 L68 的 _hasTurnEarlyAdv 改动分支精简文案断言
  const dayPlusTurnEarly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        日轨甲: { 在场: false, 命定契约: false, 好感度: 30, 身份: '药师' },
        高密乙: { 在场: false, 命定契约: false, 好感度: 30, 身份: '行商' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            日轨甲: mkRec({ 地点: '港城', 上次推进日: '复兴纪元488年-5月-1日', 上次推进轮: 2 }),
            高密乙: mkRec({ 类型: '流动', 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-9日', 上次推进轮: 1 }),
          },
        },
      },
    },
    nonSysCount: 30, // _turnIndex = 15 -> 高密乙 turnsElapsed = 14 >= 12 且 elapsed = 1 < 2 -> turn_early
  });
  assert.match(dayPlusTurnEarly.update, /高密度回合提前触发项仅推进至所标阶段且不要额外跳阶，进展不超出已过天数。/);

  const onlyTurnEarly = renderBoth({
    statData: {
      世界: { 时间: '复兴纪元488年-5月-10日', 地点: '王都' },
      关系列表: {
        高密乙: { 在场: false, 命定契约: false, 好感度: 30, 身份: '行商' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            高密乙: mkRec({ 类型: '流动', 地点: '风车镇', 上次推进日: '复兴纪元488年-5月-9日', 上次推进轮: 1 }),
          },
        },
      },
    },
    nonSysCount: 30,
  });
  assert.match(onlyTurnEarly.update, /高密度回合提前触发项进展不超出已过天数。/);
});
