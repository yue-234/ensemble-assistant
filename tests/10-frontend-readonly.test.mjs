import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DIST_SCRIPT_PATH,
  OFFLINE_DEV_SCRIPT_ID,
  OFFLINE_STABLE_SCRIPT_ID,
  REMOTE_DEV_SCRIPT_ID,
  REMOTE_STABLE_SCRIPT_ID,
  VERSION,
  buildFrontendBundle,
  buildOfflineScriptJson,
  buildRemoteScriptJson,
  isPrereleaseVersion,
  offlineScriptFilename,
  remoteScriptFilename,
} from '../build.mjs';
import { createReadOnlyActions } from '../frontend/src/config.js';
import {
  buildEnsembleViewModel,
  buildSafeDiagnosticSnapshot,
  formatActivityTimeText,
  formatCompactLocation,
  formatRecordStamp,
  isReunionActive,
  isRumorIsolatedLocation,
  normalizeMainLoc,
} from '../frontend/src/reader.js';
import {
  batchReadIdbPartnerAvatars,
  createAvatarResolver,
  readChatPartnerAvatarFromStatus,
  sanitizeAvatarUrl,
} from '../frontend/src/avatar.js';
import { mountPanel } from '../frontend/src/render.js';
import { makeChat } from './helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/** 构造模拟 IndexedDB（可精确验证只读事务次数、关闭次数、查询键、挂起超时与 onupgradeneeded 中止不建库）。 */
function makeMockIdb({ records = {}, triggerUpgrade = false, hasStore = true, hang = false, delayMs = 0 } = {}) {
  let openCount = 0;
  let txCount = 0;
  let closeCount = 0;
  let aborted = false;
  const queriedKeys = [];
  const schedule = (fn) => (delayMs > 0 ? setTimeout(fn, delayMs) : queueMicrotask(fn));
  const idb = {
    open() {
      openCount += 1;
      const req = {};
      if (hang) return req;
      schedule(() => {
        if (triggerUpgrade) {
          req.transaction = { abort() { aborted = true; } };
          req.onupgradeneeded?.();
          return;
        }
        req.result = {
          objectStoreNames: { contains: (n) => hasStore && n === 'avatars' },
          close() { closeCount += 1; },
          transaction(storeName, mode) {
            assert.equal(storeName, 'avatars');
            assert.equal(mode, 'readonly');
            txCount += 1;
            return {
              objectStore() {
                return {
                  get(key) {
                    queriedKeys.push(key);
                    const getReq = {};
                    schedule(() => {
                      getReq.result = Object.prototype.hasOwnProperty.call(records, key) ? records[key] : undefined;
                      getReq.onsuccess?.();
                    });
                    return getReq;
                  },
                };
              },
            };
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  return {
    idb,
    stats: () => ({ openCount, txCount, closeCount, aborted, queriedKeys }),
  };
}

test('reader：三组分轨、删隐实时过滤、同地归一化与手动推进态对齐世界书口径', () => {
  const statData = {
    世界: { 时间: '历120年-5月-18日', 地点: '银穗镇·旅店大厅' },
    关系列表: {
      艾琳: { 在场: true, 好感度: 55, 命定契约: true, 身份: '游侠' },
      布兰: { 在场: false, 好感度: 30, 身份: '铁匠' },
      凯尔: { 在场: false, 好感度: 22, 身份: '商队护卫' },
      露娜: { 在场: false, 好感度: 65, 命定契约: true, 身份: '吟游诗人' },
      隐身人: { _隐藏: true, 在场: false, 好感度: 80, 身份: '秘客' },
    },
    事件: {
      群像助手: {
        版本: 1,
        配置: {
          锁定: ['艾琳', '已删角色', '隐身人'],
          屏蔽: ['已删角色'],
          远征上限: 2,
          印记上限: 120,
          推进: { 布兰: 3 },
          预约: { 凯尔: '远征' },
        },
        活跃: {
          艾琳: { 类型: '流动', 地点: '银穗镇·旅店大厅', 阶段: 2, 目标: '修补旧弓', 现状: '正在打磨弦扣', 上次推进日: '历120年-5月-18日', 上次推进轮: 3, 已获知: true },
          布兰: { 类型: '定居', 地点: '北方领·白霜城·铁匠铺门口', 阶段: 2, 目标: '打造短剑', 现状: '挑拣矿石', 上次推进日: '历120年-5月-16日', 上次推进轮: 2, 已获知: false },
          凯尔: { 类型: '流动', 地点: '北方领·白霜城·市场', 阶段: 1, 目标: '护送商队', 现状: '清点货箱', 上次推进日: '历120年-5月-17日', 上次推进轮: 2, 已获知: false },
          露娜: { 类型: '远征', 地点: '迷雾海峡', 阶段: 3, 目标: '寻访古谱', 现状: '登船北上', 上次推进日: '历120年-5月-15日', 上次推进轮: 2, 已获知: false },
          已删角色: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: '残留条目', 现状: '应被实时隐藏', 上次推进日: '历120年-5月-18日', 上次推进轮: 3, 已获知: true },
          隐身人: { 类型: '定居', 地点: '王都', 阶段: 1, 目标: '隐藏条目', 现状: '应被实时隐藏', 上次推进日: '历120年-5月-18日', 上次推进轮: 3, 已获知: true },
        },
      },
    },
  };

  const vm = buildEnsembleViewModel({ statData, chat: makeChat(8) }); // 4 轮
  assert.equal(vm.counts.present, 1);
  assert.equal(vm.counts.absent, 2);
  assert.equal(vm.counts.expedition, 1);
  assert.equal(vm.counts.expeditionMax, 2);
  assert.equal(vm.counts.locked, 1, '已删与 _隐藏 角色不占锁定名额');
  assert.equal(vm.counts.blockedCount, 0, '已删角色不占屏蔽名额');
  assert.equal(vm.counts.imprintMax, 120);

  const bran = vm.groups.absent.find((e) => e.name === '布兰');
  assert.ok(bran);
  assert.equal(bran.manualAdvance, true);
  assert.equal(bran.known, false);
  assert.equal(bran.mainLoc, '北方领·白霜城');
  assert.deepEqual(bran.sameLocPeers, ['凯尔'], '同主地名角色应互相识别为同地同伴');
  assert.equal(vm.waiting.reserves.length, 1);
  assert.equal(vm.waiting.reserves[0].name, '凯尔');
});

test('reader：诊断复算覆盖战斗静默、终局高潮礼让、据点信息隔绝与传闻冷却', () => {
  assert.equal(normalizeMainLoc('北方领·白霜城·东市门口'), '北方领·白霜城');
  assert.equal(
    formatCompactLocation('阿斯塔利亚大陆中东部-奥古斯提姆帝国-驰原省-红叶镇-商业区旁-梦境神爱梅斯教堂-礼拜堂净水池旁'),
    '红叶镇 · 礼拜堂净水池旁',
  );
  assert.equal(isRumorIsolatedLocation('银穗镇·酒馆'), false);
  assert.equal(
    isRumorIsolatedLocation('阿斯塔利亚大陆中东部-奥古斯提姆帝国-驰原省-红叶镇-商业区旁-梦境神爱梅斯教堂-礼拜堂净水池旁'),
    false,
    '含梦境神头衔的城镇教堂不得被误判为信息隔绝',
  );
  assert.equal(
    isRumorIsolatedLocation('阿斯塔利亚大陆中东部-奥古斯提姆帝国-驰原省-红叶镇-商业区旁-梦境神爱梅斯教堂-礼拜堂净水池旁（梦境）'),
    true,
    '明确标注括号独立段（梦境）应判为信息隔绝',
  );
  assert.equal(isRumorIsolatedLocation('卢泰西亚'), false, '官方无后缀大都市应放行');
  assert.equal(isRumorIsolatedLocation('埋骨圣所'), true, '官方高危野外应拦截');
  assert.equal(isRumorIsolatedLocation('古代机关'), true, '含机关地名不得被关隘白名单误判为安全据点');
  assert.equal(isRumorIsolatedLocation('星辰殿', { godNationName: '星辰殿' }), true, '玩家个人神国应拦截');
  assert.equal(isRumorIsolatedLocation('银穗镇·旅店卧室'), true);
  assert.equal(isRumorIsolatedLocation('黑森林深处'), true);
  assert.equal(formatActivityTimeText({ present: true, elapsed: 1, turnsElapsed: 1, isClockUnusable: false }), '此刻正同行');
  assert.equal(formatActivityTimeText({ present: true, elapsed: 1, turnsElapsed: 6, isClockUnusable: false }), '同行中 · 昨日记下');
  assert.equal(formatActivityTimeText({ present: false, elapsed: 1, turnsElapsed: 1, isClockUnusable: false }), '不久前刚有动静');
  assert.equal(formatActivityTimeText({ present: false, elapsed: 1, turnsElapsed: 6, isClockUnusable: false }), '昨日有动静');
  assert.equal(formatActivityTimeText({ present: false, elapsed: 3, turnsElapsed: 10, isClockUnusable: false }), '约 3 天前有动静');
  assert.equal(
    formatRecordStamp({ present: true, lastDay: '复兴纪元488年-12月-4日', currentDay: '复兴纪元488年-12月-5日', lastTurn: 12 }),
    '12月4日更新',
  );
  assert.equal(
    formatRecordStamp({ present: false, lastDay: '复兴纪元488年-12月-4日', currentDay: '复兴纪元488年-12月-5日', lastTurn: 12 }),
    '12月4日更新',
  );
  assert.equal(
    formatRecordStamp({ present: false, lastDay: '复兴纪元487年-12月-30日', currentDay: '复兴纪元488年-1月-2日', lastTurn: 12 }),
    '487年12月30日更新',
  );
  assert.equal(
    formatRecordStamp({ present: false, lastDay: '', currentDay: '', lastTurn: 14 }),
    '第 14 回合更新',
  );

  const statData = {
    世界: { 时间: '历120年-5月-18日', 地点: '黑森林·地下遗迹' },
    主角: { 状态效果: { 激战: { 剩余时间: '直至战斗结束' } } },
    关系列表: { 艾琳: { 在场: true, 好感度: 80, 身份: '游侠' } },
    事件: {
      开启: true,
      结束: false,
      任务情报板: {
        剧情: { 进行中: { 标题: '灰塔终幕', 阶段: '终局', 主角: { 姓名: '艾琳' } } },
      },
      群像助手: {
        版本: 1,
        活跃: {},
        上次传闻: { 日: '历120年-5月-17日', 轮: 3 },
      },
    },
  };
  const vm = buildEnsembleViewModel({ statData, chat: makeChat(8) });
  assert.equal(vm.diagnostics.inCombat, true);
  assert.equal(vm.diagnostics.mainEventActive, true);
  assert.equal(vm.diagnostics.rumorIsolatedLoc, true);
  assert.equal(vm.diagnostics.rumorCooldownBlocked, true);
  assert.equal(vm.roster[0].isStoryBusy, true);
});

test('reader：脱敏状态摘要严格白名单，绝不泄露角色名/目标/现状/地点', () => {
  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '秘密基地·暗室' },
      关系列表: { 机密角色名: { 在场: false, 好感度: 50 } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            机密角色名: { 类型: '定居', 地点: '秘密基地', 阶段: 2, 目标: '机密目标文案', 现状: '机密现状文案', 已获知: false },
          },
        },
      },
    },
    chat: makeChat(4),
  });
  const text = JSON.stringify(buildSafeDiagnosticSnapshot(vm));
  assert.equal(text.includes('机密角色名'), false);
  assert.equal(text.includes('机密目标文案'), false);
  assert.equal(text.includes('机密现状文案'), false);
  assert.equal(text.includes('秘密基地'), false);

  // 含敏感文本的冷却/印记/预约/身份均不得泄露，且包含 config.manualAdvanceCount
  const vm2 = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '隐秘峡谷' },
      关系列表: {
        隐秘熟人: { 在场: false, 好感度: 60, 身份: '暗影密探' },
        冷却密友: { 在场: false, 好感度: 40, 身份: '绝密身份' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            隐秘熟人: { 类型: '定居', 地点: '隐秘峡谷', 阶段: 1, 目标: '绝密计划', 现状: '潜伏观察', 上次推进日: '历120年-5月-18日', 上次推进轮: 1, 已获知: false },
          },
          冷却: { 冷却密友: { 日: '历120年-5月-18日', 轮: 1 } },
          印记: { 冷却密友: { 事: '机密旧事', 向: '机密去向', 日: '历120年-4月-1日' } },
          配置: { 预约: { 冷却密友: '远征' }, 推进: { 隐秘熟人: 1 } },
        },
      },
    },
    chat: makeChat(4), // turnIndex = 2
  });
  const snap2 = buildSafeDiagnosticSnapshot(vm2);
  const text2 = JSON.stringify(snap2);
  for (const secret of ['隐秘熟人', '冷却密友', '暗影密探', '绝密身份', '绝密计划', '潜伏观察', '机密旧事', '机密去向', '隐秘峡谷']) {
    assert.equal(text2.includes(secret), false, `脱敏摘要不得泄露：${secret}`);
  }
  assert.equal(snap2.config.manualAdvanceCount, 1);
});

test('reader：删隐全键不占额、无效推进不挤占上限、已解冻篇章放行与无日期纯轮数降级', () => {
  // 1) 无效推进（删楼回档 reqTurn >= turnIndex、幂等自失效 lastTurn > reqTurn、在场/4阶/删隐）不挤占 2 人上限
  const vmAdv = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: {
        回档角: { 在场: false, 好感度: 50 },
        已推角: { 在场: false, 好感度: 50 },
        在场角: { 在场: true, 好感度: 50 },
        四阶角: { 在场: false, 好感度: 50 },
        有效甲: { 在场: false, 好感度: 50 },
        有效乙: { 在场: false, 好感度: 50 },
        已解冻主角: { 在场: false, 好感度: 40, 身份: '骑士' },
      },
      事件: {
        任务情报板: {
          剧情: {
            已完结: [
              { id: 'arc_done_1', 标题: '北行记', 主角名: '已解冻主角', 季数: 1, 结局: '归乡', 结案日: '历120年-5月-12日', 结案消息数: 1 },
            ],
          },
        },
        群像助手: {
          版本: 1,
          已解冻篇章: ['arc_done_1'],
          活跃: {
            回档角: { 类型: '定居', 地点: '港城', 阶段: 1, 上次推进日: '历120年-5月-18日', 上次推进轮: 1, 已获知: false },
            已推角: { 类型: '定居', 地点: '港城', 阶段: 2, 上次推进日: '历120年-5月-18日', 上次推进轮: 5, 已获知: false },
            在场角: { 类型: '流动', 地点: '银穗镇', 阶段: 1, 上次推进日: '历120年-5月-18日', 上次推进轮: 1, 已获知: true },
            四阶角: { 类型: '定居', 地点: '港城', 阶段: 4, 上次推进日: '历120年-5月-18日', 上次推进轮: 1, 已获知: false },
            有效甲: { 类型: '定居', 地点: '王都', 阶段: 1, 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false },
            有效乙: { 类型: '定居', 地点: '雪原', 阶段: 1, 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false },
          },
          冷却: { 已删冷却: { 日: '历120年-5月-18日', 轮: 4 } },
          印记: { 已删印记: { 事: '旧事', 向: '旧向', 日: '历120年-5月-1日' } },
          配置: {
            预约: { 已删预约: '远征', 有效甲: '远征' },
            推进: { 已删推进: 2, 回档角: 50, 已推角: 3, 在场角: 2, 四阶角: 2, 有效甲: 3, 有效乙: 3 },
          },
        },
      },
    },
    chat: makeChat(12), // turnIndex = 6
  });
  assert.equal(vmAdv.counts.cooldownCount, 0);
  assert.equal(vmAdv.counts.imprintCount, 0);
  assert.equal(vmAdv.waiting.reserves.length, 1);
  assert.equal(vmAdv.waiting.reserves[0].name, '有效甲');
  assert.equal(vmAdv.counts.manualAdvanceCount, 2);
  assert.equal(vmAdv.groups.absent.find((e) => e.name === '回档角').manualAdvance, false);
  assert.equal(vmAdv.groups.absent.find((e) => e.name === '已推角').manualAdvance, false);
  assert.equal(vmAdv.groups.absent.find((e) => e.name === '有效甲').manualAdvance, true);
  assert.equal(vmAdv.groups.absent.find((e) => e.name === '有效乙').manualAdvance, true);
  assert.equal(vmAdv.roster.find((r) => r.name === '已解冻主角').isStoryBusy, false, '已消费且过余韵的已完结篇章应放行');

  // 2) 无日期降级纯轮数冷却不产生 NaN
  const vmNoDate = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '未知日期', 地点: '银穗镇·酒馆' },
      关系列表: { 旅伴甲: { 在场: false, 好感度: 50 } },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          冷却: { 旅伴甲: { 日: '未知日期', 轮: 3 } },
          上次传闻: { 日: '未知日期', 轮: 4 },
        },
      },
    },
    chat: makeChat(12), // turnIndex = 6
  });
  assert.equal(vmNoDate.counts.cooldownCount, 1);
  assert.equal(vmNoDate.diagnostics.rumorCooldownBlocked, true);
  assert.equal(Number.isNaN(vmNoDate.diagnostics.rumorTurnsElapsed), false);

  // 3) 对齐世界书边界：cur.retiring 保留预约、canLegacyNullRetire 每轮限 1 人、本轮在场非远征退池触发喘息、sameLocPeers 剔除 retiring、无日期传闻 14 拦截 / 15 放行
  const vmBoundary = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '未知日期', 地点: '银穗镇·广场' },
      关系列表: {
        在场结案者: { 在场: true, 好感度: 50 },
        无日甲: { 在场: false, 好感度: 50 },
        无日乙: { 在场: false, 好感度: 50 },
        同地正常: { 在场: false, 好感度: 50 },
        同地屏蔽: { 在场: false, 好感度: 50 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            在场结案者: { 类型: '流动', 地点: '银穗镇·广场', 阶段: 4, 已获知: true },
            无日甲: { 类型: '定居', 地点: '白霜城·市场', 阶段: 4, 已获知: false },
            无日乙: { 类型: '定居', 地点: '白霜城·酒馆', 阶段: 4, 已获知: false },
            同地正常: { 类型: '定居', 地点: '白霜城·广场', 阶段: 2, 已获知: false },
            同地屏蔽: { 类型: '定居', 地点: '白霜城·码头', 阶段: 2, 已获知: false },
          },
          上次传闻: { 日: '未知日期', 轮: 6 },
          配置: {
            预约: { 无日甲: '常规' },
            屏蔽: ['同地屏蔽'],
          },
        },
      },
    },
    chat: makeChat(40), // turnIndex = 20 -> turnsElapsed = 14 (< 15 拦截)
  });
  assert.equal(vmBoundary.diagnostics.inPresentTeamGap, true, '本轮在场非远征退池应触发全队喘息');
  const legacyA = vmBoundary.groups.absent.find((e) => e.name === '无日甲');
  const legacyB = vmBoundary.groups.absent.find((e) => e.name === '无日乙');
  const normalC = vmBoundary.groups.absent.find((e) => e.name === '同地正常');
  assert.equal(legacyA.retiring, true, '首个无日期无轮次离场4阶角色应触发 canLegacyNullRetire');
  assert.equal(legacyB.retiring, false, 'canLegacyNullRetire 每轮限 1 人');
  assert.deepEqual(normalC.sameLocPeers, ['无日乙'], 'sameLocPeers 应剔除 retiring（无日甲）与 blocked（同地屏蔽）');
  assert.deepEqual(vmBoundary.waiting.reserves.map((r) => r.name), ['无日甲'], 'cur.retiring 时同轨预约不应被误清除');
  assert.equal(vmBoundary.diagnostics.rumorCooldownBlocked, true, '无日期传闻间隔 14 轮仍应拦截');

  const vmBoundaryPass = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '未知日期', 地点: '银穗镇·广场' },
      关系列表: { 旅伴甲: { 在场: false, 好感度: 50 } },
      事件: { 群像助手: { 版本: 1, 活跃: {}, 上次传闻: { 日: '未知日期', 轮: 5 } } },
    },
    chat: makeChat(40), // turnIndex = 20 -> turnsElapsed = 15 (>= 15 放行)
  });
  assert.equal(vmBoundaryPass.diagnostics.rumorCooldownBlocked, false, '无日期传闻间隔 15 轮应放行');
});

test('reader & actions：特殊字符同地 JSON 往返与 Phase C 12 动作只读契约完整', async () => {
  const specialA = '艾"琳|<script>';
  const specialB = "布'兰]角色";
  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: {
        [specialA]: { 在场: false, 好感度: 40 },
        [specialB]: { 在场: false, 好感度: 40 },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            [specialA]: { 类型: '定居', 地点: '白霜城·市场', 阶段: 1, 目标: 'a', 现状: 'b', 已获知: false },
            [specialB]: { 类型: '定居', 地点: '白霜城·酒馆', 阶段: 1, 目标: 'c', 现状: 'd', 已获知: false },
          },
        },
      },
    },
    chat: makeChat(4),
  });
  const entryA = vm.groups.absent.find((e) => e.name === specialA);
  assert.deepEqual(JSON.parse(JSON.stringify(entryA.sameLocPeers)), [specialB]);

  const notes = [];
  const actions = createReadOnlyActions((m) => notes.push(m));
  for (const key of [
    'toggleLock', 'toggleManualAdvance', 'reserveTrack', 'directInsertActive',
    'switchTrack', 'clearReserve', 'retireActive', 'clearCooldown',
    'toggleBlock', 'setExpeditionQuota', 'setImprintLimit', 'removeImprint',
    'setSplitThreshold', 'toggleReunion',
  ]) {
    assert.equal(typeof actions[key], 'function', `缺少 Phase C 契约方法：${key}`);
  }
  const r1 = await actions.directInsertActive('艾琳', '远征', '寻访北境');
  assert.equal(r1.ok, false);
  assert.equal(r1.readonly, true);
  assert.match(r1.message, /寻访北境/);
  assert.doesNotMatch(r1.message, /Phase C/);
});

test('avatar：双源批量只读（单次事务）、removed 不回退、安全 URL 过滤与永不建库', async () => {
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/a.webp', { externalOnly: true }), 'https://cdn.example.com/a.webp');
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/x.svg', { externalOnly: true }), '');
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/x%252esvg', { externalOnly: true }), '', '双重编码 .svg 必须被拦截');
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), '', 'data:image/svg+xml 必须被拦截');
  assert.equal(sanitizeAvatarUrl('http://cdn.example.com/a.png', { externalOnly: true }), '');
  assert.equal(sanitizeAvatarUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');

  const statusObj = {
    externalAvatars: {
      partners: {
        '布兰·铁锤': { url: 'https://img.example.com/bran.png' },
        凯尔: { url: 'https://img.example.com/kyle.png' },
      },
    },
  };
  assert.equal(readChatPartnerAvatarFromStatus(statusObj, '布兰'), 'https://img.example.com/bran.png');

  // 1) 未建库触发 onupgradeneeded 时立即 abort 且返回全 null；缺少 avatars 表时返回全 null 且关闭 DB；挂起超时兜底
  const upgradeMock = makeMockIdb({ triggerUpgrade: true });
  const upRes = await batchReadIdbPartnerAvatars('status:card', ['艾琳', '布兰'], upgradeMock.idb);
  assert.equal(upgradeMock.stats().aborted, true);
  assert.equal(upRes.get('艾琳'), null);

  const noStoreMock = makeMockIdb({ hasStore: false });
  const noStoreRes = await batchReadIdbPartnerAvatars('status:card', ['艾琳'], noStoreMock.idb);
  assert.equal(noStoreRes.get('艾琳'), null);
  assert.equal(noStoreMock.stats().closeCount, 1, '缺少 avatars 表时必须关闭 DB');

  const hangMock = makeMockIdb({ hang: true });
  const hangRes = await batchReadIdbPartnerAvatars('status:card', ['艾琳'], hangMock.idb, { timeoutMs: 30 });
  assert.equal(hangRes.get('艾琳'), null, 'IDB 挂起时应按超时返回全 null 防止永久卡死');

  // 2) 批量 3 人仅打开 1 次 DB、1 次 readonly 事务；removed 不回退外部立绘
  const normalMock = makeMockIdb({
    records: {
      'status:card::partner::艾琳': { source_type: 'custom', value: 'data:image/webp;base64,BBB' },
      'status:card::partner::凯尔': { source_type: 'removed', value: '' },
    },
  });
  const resolver = createAvatarResolver({
    getChatId: () => 'chat-1',
    getScopeKey: () => 'status:card',
    getStatusObj: () => statusObj,
    indexedDB: normalMock.idb,
  });
  const res = await resolver.resolveBatch(['艾琳', '布兰', '凯尔']);
  assert.equal(normalMock.stats().openCount, 1);
  assert.equal(normalMock.stats().txCount, 1);
  assert.equal(res.urls.get('艾琳'), 'data:image/webp;base64,BBB');
  assert.equal(res.urls.get('布兰'), 'https://img.example.com/bran.png');
  assert.equal(res.urls.get('凯尔'), '', 'source_type=removed 时禁止回退外部立绘包');
  assert.equal(resolver.getCached(' 艾琳 '), 'data:image/webp;base64,BBB', 'getCached 应对角色名 trim');

  // 3) inFlight 部分重叠并发去重（艾琳仅查 1 次 DB）+ 跨聊同名 inFlight 互不误删
  let currentCid = 'chat-A';
  const overlapMock = makeMockIdb({
    records: {
      'status:card::partner::艾琳': { source_type: 'custom', value: 'data:image/png;base64,CCC' },
      'status:card::partner::布兰': { source_type: 'custom', value: 'data:image/png;base64,EEE' },
    },
  });
  const overlapResolver = createAvatarResolver({
    getChatId: () => currentCid,
    getScopeKey: () => 'status:card',
    getStatusObj: () => ({}),
    indexedDB: overlapMock.idb,
  });
  const [p1, p2] = await Promise.all([
    overlapResolver.resolveBatch(['艾琳']),
    overlapResolver.resolveBatch(['艾琳', '布兰']),
  ]);
  const ailinQueries = overlapMock.stats().queriedKeys.filter((k) => k.endsWith('::艾琳'));
  assert.equal(ailinQueries.length, 1, '部分重叠批量并发时艾琳仅应查询 1 次 DB');
  assert.equal(p1.urls.get('艾琳'), 'data:image/png;base64,CCC');
  assert.equal(p2.urls.get('艾琳'), 'data:image/png;base64,CCC');
  assert.equal(p2.urls.get('布兰'), 'data:image/png;base64,EEE');

  const crossChatMock = makeMockIdb({
    delayMs: 25,
    records: { 'status:card::partner::露娜': { source_type: 'custom', value: 'data:image/png;base64,DDD' } },
  });
  const staleResolver = createAvatarResolver({
    getChatId: () => currentCid,
    getScopeKey: () => 'status:card',
    getStatusObj: () => ({}),
    indexedDB: crossChatMock.idb,
  });
  const oldPending = staleResolver.resolveBatch(['露娜']);
  currentCid = 'chat-B';
  const newPending1 = staleResolver.resolveBatch(['露娜']);
  const newPending2 = staleResolver.resolveBatch(['露娜']);
  const [oldRes, newRes1, newRes2] = await Promise.all([oldPending, newPending1, newPending2]);
  assert.equal(oldRes.stale, true);
  assert.equal(newRes1.stale, false);
  assert.equal(newRes2.stale, false);
  assert.equal(crossChatMock.stats().openCount, 2, '新聊两次并发请求应复用同一 inFlight，不被旧聊 finally 误删');
  assert.equal(staleResolver.getCached('露娜'), 'data:image/png;base64,DDD');
});

test('render：轻量 DOM 行为回归（菜单挂载 .ea-card-top、切聊/收起清撤回条、重入锁、防抖切筛选与 NaN 防护）', async () => {
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (x, force) => {
        const next = force === undefined ? !set.has(x) : Boolean(force);
        if (next) set.add(x); else set.delete(x);
        return next;
      },
      contains: (x) => set.has(x),
    };
  };
  const makeNode = (tag = 'div', attrs = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const listeners = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      classList: makeClassList(),
      textContent: '',
      value: '',
      scrollTop: 0,
      isConnected: true,
      children,
      _html: '',
      _htmlWrites: 0,
      get innerHTML() { return this._html; },
      set innerHTML(v) { this._html = String(v ?? ''); this._htmlWrites += 1; },
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      appendChild(c) { children.push(c); return c; },
      remove() { this.isConnected = false; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, ev) {
        for (const fn of listeners.get(type) || []) fn(ev);
      },
      closest(sel) {
        if (sel.includes('[data-action]') && attrMap.has('data-action')) return this;
        if (sel.includes('[data-tab]') && attrMap.has('data-tab')) return this;
        return null;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return node;
  };

  const bodyEl = makeNode('main');
  const capsuleEl = makeNode('div');
  const settingsBtn = makeNode('button');
  const settingsDotEl = makeNode('span');
  const rosterBtn = makeNode('button');
  const rosterListEl = makeNode('div');
  const rosterCountEl = makeNode('span');
  const searchInputEl = makeNode('input', { 'data-role': 'roster-search' });
  const imprintInputEl = makeNode('input', { 'data-role': 'imprint-limit-input' });

  bodyEl.querySelector = (sel) => {
    if (sel === '[data-role="roster-list"]') return rosterListEl;
    if (sel === '[data-role="roster-count"]') return rosterCountEl;
    if (sel === '[data-role="roster-search"]') return searchInputEl;
    if (sel === '[data-role="imprint-limit-input"]') return imprintInputEl;
    return null;
  };

  let rootEl = null;
  const mockDoc = {
    documentElement: makeNode('html'),
    body: { appendChild(el) { rootEl = el; return el; } },
    createElement(tag) {
      const n = makeNode(tag);
      if (!rootEl && tag === 'div') {
        n.querySelector = (sel) => ({
          '[data-role="body"]': bodyEl,
          '[data-role="capsule"]': capsuleEl,
          '[data-role="settings-btn"]': settingsBtn,
          '[data-role="settings-dot"]': settingsDotEl,
          '[data-action="toggle-roster"]': rosterBtn,
        }[sel] || null);
      }
      return n;
    },
  };
  const mockWin = {
    setTimeout,
    clearTimeout,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  };

  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: {
        艾琳: { 在场: false, 好感度: 55, 身份: '游侠' },
        布兰: { 在场: false, 好感度: 30, 身份: '铁匠' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            艾琳: { 类型: '定居', 地点: '白霜城', 阶段: 2, 目标: '修弓', 现状: '选木', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false },
          },
        },
      },
    },
    chat: makeChat(6),
  });

  let chatId = 'chat-1';
  let lockCalls = 0;
  let undoCalls = 0;
  let limitCalls = 0;
  let releaseLock = null;
  const fakeActions = {
    toggleLock() {
      lockCalls += 1;
      return new Promise((resolve) => {
        releaseLock = () => resolve({
          ok: true,
          message: '已关注艾琳',
          undoFn: () => { undoCalls += 1; return Promise.resolve({ ok: true, message: '已撤回' }); },
        });
      });
    },
    setImprintLimit() {
      limitCalls += 1;
      return Promise.resolve({ ok: true });
    },
  };

  const panel = mountPanel(mockWin, mockDoc, {
    getChatId: () => chatId,
    readViewModel: () => vm,
    getActions: () => fakeActions,
    readStorage: () => '',
    writeStorage() {},
    queryRemoteTags: async () => ({ ok: true, tags: [], noSupportedReleaseYet: true }),
  });
  panel.open();

  // 1) H1: 展开 ⋯ 菜单后，.ea-more-menu 必须位于 .ea-card-top 内部（且在卡片正文/迷雾条之前）
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-more', 'data-name': '艾琳' }) });
  const topStart = bodyEl.innerHTML.indexOf('<div class="ea-card-top">');
  const menuPos = bodyEl.innerHTML.indexOf('<div class="ea-more-menu"');
  const fogPos = bodyEl.innerHTML.indexOf('<div class="ea-fog-strip');
  assert.ok(topStart >= 0 && menuPos > topStart && menuPos < fogPos, '.ea-more-menu 必须挂载于 .ea-card-top 内');
  const betweenTopAndBody = bodyEl.innerHTML.slice(topStart, fogPos);
  assert.ok(betweenTopAndBody.indexOf('<div class="ea-more-menu"') < betweenTopAndBody.lastIndexOf('</div>'));

  // 2) M3: runAction 异步防重入 + 切聊销毁撤回条防跨聊误撤 + pending 反馈态
  const lockBtn = makeNode('button', { 'data-action': 'toggle-lock', 'data-name': '艾琳', 'data-locked': '0' });
  rootEl.dispatch('click', { target: lockBtn });
  rootEl.dispatch('click', { target: lockBtn });
  assert.equal(lockCalls, 1, '异步执行期间重复点击必须被重入锁拦截');
  assert.equal(rootEl.classList.contains('is-busy'), true);
  assert.equal(lockBtn.classList.contains('is-pending'), true, '异步提交期间按钮须展示 is-pending 反馈态');
  releaseLock();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rootEl.classList.contains('is-busy'), false);
  assert.equal(lockBtn.classList.contains('is-pending'), false, '提交结束后按钮须移除 is-pending');
  assert.equal(capsuleEl.classList.contains('has-undo'), true);

  chatId = 'chat-2';
  panel.refresh();
  assert.equal(capsuleEl.classList.contains('has-undo'), false, '切聊后必须销毁撤回胶囊');
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'capsule-undo' }) });
  assert.equal(undoCalls, 0, '切聊后点击失效撤回不得触发旧聊 undoFn');

  // 2b) M3: 忙态点击 capsule-undo 不得吞掉待撤回操作，空闲后仍可撤回
  panel.showCapsule('已暂别', {
    durationMs: 5000,
    onUndo: () => { undoCalls += 1; return Promise.resolve({ ok: true, message: '已撤回' }); },
  });
  rootEl.dispatch('click', { target: lockBtn }); // 进入忙态
  assert.equal(rootEl.classList.contains('is-busy'), true);
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'capsule-undo' }) });
  assert.equal(capsuleEl.classList.contains('has-undo'), true, '忙态点撤回不得销毁撤回胶囊');
  releaseLock();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rootEl.classList.contains('is-busy'), false);
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'capsule-undo' }) });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(undoCalls, 1, '空闲后点击撤回应正常执行');

  // 3) save-imprint-limit 遇非法 NaN 不得提交 10
  imprintInputEl.value = 'not-a-number';
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'save-imprint-limit' }) });
  assert.equal(limitCalls, 0, '非法印记上限不得触发提交');

  // 4) M4: 防抖期间点击 roster-filter 应同步当前输入并仅局部更新 roster-list，不重建 input
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-roster' }) });
  const writesBeforeFilter = bodyEl._htmlWrites;
  searchInputEl.value = '布';
  rootEl.dispatch('input', { target: searchInputEl });
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'roster-filter', 'data-filter': 'all' }) });
  assert.equal(bodyEl._htmlWrites, writesBeforeFilter, '切筛选不应全量重写 bodyEl 导致搜索框失焦');
  assert.ok(rosterListEl.innerHTML.includes('布兰'));
  assert.equal(rosterListEl.innerHTML.includes('艾琳'), false, '切筛选前应同步未触发防抖的当前搜索值');

  panel.destroy();
});

test('mountPanel：邀约名册按钮激活变色、状态胶囊同步与已预约再点取消', async () => {
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...xs) => xs.forEach((x) => set.add(x)),
      remove: (...xs) => xs.forEach((x) => set.delete(x)),
      toggle: (x, force) => (force === undefined ? (set.has(x) ? set.delete(x) : set.add(x)) : (force ? set.add(x) : set.delete(x))),
      contains: (x) => set.has(x),
    };
  };
  const makeNode = (tag = 'div', attrs = {}) => {
    const listeners = new Map();
    const map = new Map(Object.entries(attrs));
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      classList: makeClassList(),
      innerHTML: '',
      textContent: '',
      scrollTop: 0,
      value: '',
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of (listeners.get(type) || [])) fn(ev);
      },
      setAttribute(k, v) { map.set(k, String(v)); },
      getAttribute(k) { return map.has(k) ? map.get(k) : null; },
      closest(sel) {
        if (sel.includes('[data-action]') && (map.has('data-action') || map.has('data-tab'))) return node;
        return null;
      },
      appendChild() {},
      remove() {},
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return node;
  };

  let rootEl = null;
  const rosterListEl = makeNode('div', { 'data-role': 'roster-list' });
  const rosterCountEl = makeNode('span', { 'data-role': 'roster-count' });
  const searchInputEl = makeNode('input', { 'data-role': 'roster-search' });
  const bodyEl = makeNode('main', { 'data-role': 'body' });
  bodyEl.querySelector = (sel) => ({
    '[data-role="roster-list"]': rosterListEl,
    '[data-role="roster-count"]': rosterCountEl,
    '[data-role="roster-search"]': searchInputEl,
  }[sel] || null);
  const capsuleEl = makeNode('div', { 'data-role': 'capsule' });

  const mockDoc = {
    documentElement: makeNode('html'),
    body: { appendChild(el) { rootEl = el; } },
    createElement(tag) {
      const n = makeNode(tag);
      if (tag === 'div' && !rootEl) {
        n.querySelector = (sel) => ({
          '[data-role="body"]': bodyEl,
          '[data-role="capsule"]': capsuleEl,
        }[sel] || null);
      }
      return n;
    },
  };
  const mockWin = {
    setTimeout,
    clearTimeout,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  };

  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: {
        爱梅斯: { 在场: false, 好感度: 26, 身份: '梦境神' },
        布兰: { 在场: false, 好感度: 30, 身份: '铁匠' },
        赛琳: { 在场: false, 好感度: 12, 身份: '学者' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {},
          配置: {
            锁定: ['爱梅斯'],
            预约: { 爱梅斯: '常规', 布兰: '远征' },
            屏蔽: ['赛琳'],
          },
        },
      },
    },
    chat: makeChat(6),
  });

  const reserveCalls = [];
  const clearReserveCalls = [];
  const fakeActions = {
    reserveTrack(name, track) {
      reserveCalls.push([name, track]);
      return Promise.resolve({ ok: true, message: `已预约${name}` });
    },
    clearReserve(name) {
      clearReserveCalls.push(name);
      return Promise.resolve({ ok: true, message: `已取消${name}` });
    },
  };

  const panel = mountPanel(mockWin, mockDoc, {
    getChatId: () => 'chat-roster-feedback',
    readViewModel: () => vm,
    getActions: () => fakeActions,
    readStorage: () => '',
    writeStorage() {},
    queryRemoteTags: async () => ({ ok: true, tags: [], noSupportedReleaseYet: true }),
  });
  panel.open();
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-roster' }) });

  // 展开爱梅斯（已排日常 + 常驻关注）
  rootEl.dispatch('click', { target: makeNode('div', { 'data-action': 'toggle-roster-item', 'data-name': '爱梅斯' }) });
  assert.ok(rosterListEl.innerHTML.includes('class="ea-pill is-absent">已排日常</span>'), '已排日常角色行胶囊须高亮显示');
  assert.ok(rosterListEl.innerHTML.includes('class="ea-pill is-expedition">已排远行</span>'), '已排远行角色行胶囊须高亮显示');
  assert.ok(rosterListEl.innerHTML.includes('class="ea-avatar-star"'), '已关注角色在名册头像须显示星标');
  assert.ok(rosterListEl.innerHTML.includes('class="ea-btn is-active-absent" data-action="roster-reserve" data-name="爱梅斯" data-track="常规" data-reserved="1"'), '已排日常按钮须呈现高亮变色态');
  assert.ok(rosterListEl.innerHTML.includes('class="ea-btn is-active-brass" data-action="toggle-lock" data-name="爱梅斯" data-locked="1"'), '已关注按钮须呈现黄铜高亮变色态');

  // 展开赛琳（暂不登场）
  rootEl.dispatch('click', { target: makeNode('div', { 'data-action': 'toggle-roster-item', 'data-name': '赛琳' }) });
  assert.ok(rosterListEl.innerHTML.includes('class="ea-btn is-active-danger" data-action="toggle-block" data-name="赛琳" data-blocked="1"'), '已暂不登场按钮须呈现警示高亮变色态');

  // 点击未预约按钮走 reserveTrack，点击已预约按钮走 clearReserve
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'roster-reserve', 'data-name': '布兰', 'data-track': '常规', 'data-reserved': '0' }) });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(reserveCalls, [['布兰', '常规']]);

  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'roster-reserve', 'data-name': '爱梅斯', 'data-track': '常规', 'data-reserved': '1' }) });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(clearReserveCalls, ['爱梅斯']);

  panel.destroy();
});

test('build：前端四产物强断言（dist / 远程加载器 / 本地离线版同步、无危险转义、Phase C 写回安全与无 subtree: true）', () => {
  const code = buildFrontendBundle();
  assert.equal(/<\/script/i.test(code), false);
  assert.equal(/<!--/.test(code), false);
  assert.equal(/[\u2028\u2029]/.test(code), false);
  const styleCloseMatches = code.match(/<\/style/gi) || [];
  assert.equal(styleCloseMatches.length, 1, '产物中仅允许 buildSrcdoc 的唯一 </style></head> 闭合标签');
  assert.ok(code.includes('</style></head>'));
  assert.equal(/replaceVariables|updateVariablesWith|insertOrAssignVariables/.test(code), false);
  assert.equal(/replaceMvuData/.test(code), true, 'Phase C 产物须包含唯一 MVU 写回入口');
  assert.equal(/__qhSandboxHelper|quest-helper-studio|__questHelperReplySettle|__questHelperMvuSettle/.test(code), false);
  assert.equal(/subtree\s*:\s*true/.test(code), false);

  const isPre = isPrereleaseVersion(VERSION);
  const remoteJson = buildRemoteScriptJson(VERSION);
  assert.equal(remoteJson.type, 'script');
  assert.equal(remoteJson.enabled, true);
  assert.equal(remoteJson.id, isPre ? REMOTE_DEV_SCRIPT_ID : REMOTE_STABLE_SCRIPT_ID);
  assert.equal(
    remoteJson.content,
    `import 'https://gcore.jsdelivr.net/gh/yue-234/ensemble-assistant@${isPre ? 'dev' : VERSION}/dist/ensemble-assistant.js'`,
  );

  const offlineJson = buildOfflineScriptJson(code, VERSION);
  assert.equal(offlineJson.type, 'script');
  assert.equal(offlineJson.enabled, true);
  assert.equal(offlineJson.id, isPre ? OFFLINE_DEV_SCRIPT_ID : OFFLINE_STABLE_SCRIPT_ID);
  assert.ok(offlineJson.content.includes('__eaOfflineBundle=true'));
  assert.ok(offlineJson.content.includes('EnsembleAssistantApp'));

  assert.equal(fs.existsSync(DIST_SCRIPT_PATH), true, `缺少远程分发构建产物：${DIST_SCRIPT_PATH}`);
  assert.equal(fs.readFileSync(DIST_SCRIPT_PATH, 'utf8'), code);

  const remotePath = path.join(ROOT, remoteScriptFilename(VERSION));
  assert.equal(fs.existsSync(remotePath), true, `缺少落盘远程脚本产物：${remotePath}`);
  assert.deepEqual(JSON.parse(fs.readFileSync(remotePath, 'utf8')), remoteJson);

  const offlinePath = path.join(ROOT, offlineScriptFilename(VERSION));
  assert.equal(fs.existsSync(offlinePath), true, `缺少落盘本地离线脚本产物：${offlinePath}`);
  assert.deepEqual(JSON.parse(fs.readFileSync(offlinePath, 'utf8')), offlineJson);
});

test('reader & render (I-16 Slice 2)：同行只读清洗防 _隐藏 泄密、名册归类、isReunionActive 边界与 UI 回归', async () => {
  // 1) reader.js 同口径只读清洗：_隐藏 不泄密、独立槽优先、待退槽释放占坑不误伤后续正常槽、截断 2 人、名册归类
  const vm = buildEnsembleViewModel({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇·广场' },
      关系列表: {
        待退甲: { 在场: false, 好感度: 40, 身份: '游侠' },
        领衔乙: { 在场: false, 好感度: 55, 身份: '骑士' },
        独立丙: { 在场: false, 好感度: 50, 身份: '铁匠' },
        同行丁: { 在场: false, 好感度: 60, 身份: '药师' },
        同行戊: { 在场: false, 好感度: 45, 身份: '学者' },
        超额己: { 在场: false, 好感度: 30, 身份: '行商' },
        隐身鬼: { _隐藏: true, 在场: false, 好感度: 90, 身份: '秘客' },
      },
      事件: {
        群像助手: {
          版本: 1,
          活跃: {
            待退甲: { 类型: '流动', 地点: '港城', 阶段: 4, 目标: '完结任务', 现状: '已落定', 上次推进日: '历120年-5月-18日', 上次推进轮: 5, 已获知: true, 同行: ['同行丁'] },
            领衔乙: { 类型: '流动', 地点: '白霜城', 阶段: 2, 目标: '护送补给', 现状: '沿途核对清单', 上次推进日: '历120年-5月-18日', 上次推进轮: 5, 已获知: false, 同行: ['隐身鬼', '独立丙', '同行丁', '同行戊', '超额己'] },
            独立丙: { 类型: '定居', 地点: '风车镇', 阶段: 3, 目标: '修缮风车', 现状: '更换主轴', 上次推进日: '历120年-5月-18日', 上次推进轮: 5, 已获知: true },
          },
          上次传闻: { 日: '历120年-5月-18日', 轮: 4 },
          配置: {
            随行阈值: 6,
            推进: { 领衔乙: 5 },
            汇合: { 领衔乙: 0, 独立丙: 2 }, // 独立丙 known=true 且 lastRumorTurn(4) > reqTurn(2) -> 不亮假灯；领衔乙 known=false 且 diff=5 -> 亮灯
          },
        },
      },
    },
    chat: makeChat(10), // turnIndex = 5
  });

  const leaderB = vm.groups.absent.find((e) => e.name === '领衔乙');
  const soloC = vm.groups.absent.find((e) => e.name === '独立丙');
  assert.deepEqual(leaderB.peers, ['同行丁', '同行戊'], '应过滤 _隐藏 与独立槽、接管待退槽释放的 同行丁、并截断 2 人');
  assert.equal(leaderB.reunionActive, true, 'reqTurn=0 且未获知在 12 轮窗口内应亮灯');
  assert.equal(soloC.reunionActive, false, '合并传信后 lastRumorTurn > reqTurn 且 known=true 不得亮假灯');
  assert.equal(vm.counts.splitThreshold, 6);
  assert.equal(vm.counts.peerGroupCount, 1);
  assert.equal(vm.counts.activeReunionCount, 1);

  const rosterDing = vm.roster.find((r) => r.name === '同行丁');
  assert.equal(rosterDing.statusCode, 'active');
  assert.equal(rosterDing.statusLabel, '随领衔乙同行');
  assert.equal(rosterDing.peerOwner, '领衔乙');

  // 2) isReunionActive 首轮 reqTurn = 0、边界 12 轮与超期 13 轮
  const dummyCard = { retiring: false, muted: false, present: false, blocked: false, known: false };
  assert.equal(isReunionActive(dummyCard, 0, 0), true, '首轮 reqTurn=0 当轮必须亮灯');
  assert.equal(isReunionActive(dummyCard, 0, 12), true, 'diff=12 仍在窗口内');
  assert.equal(isReunionActive(dummyCard, 0, 13), false, 'diff=13 超期必须熄灯');
  assert.equal(isReunionActive(dummyCard, 5, 4), false, '删楼回档 reqTurn > turnIndex 必须熄灯');

  // 3) 脱敏诊断快照仅含安全标量，绝不泄露同行者名
  const snap = buildSafeDiagnosticSnapshot(vm);
  const snapText = JSON.stringify(snap);
  assert.equal(snap.config.splitThreshold, 6);
  assert.equal(snap.config.activeReunionCount, 1);
  assert.equal(snap.pool.peerGroupCount, 1);
  for (const secret of ['隐身鬼', '同行丁', '同行戊', '领衔乙']) {
    assert.equal(snapText.includes(secret), false, `脱敏快照不得泄露：${secret}`);
  }

  // 4) render.js DOM 回归：迷雾卡替换式短文案（并存与单亮）、副标签不泄密、名册隐藏折叠直插区、<select> 写回失败回滚
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...xs) => xs.forEach((x) => set.add(x)),
      remove: (...xs) => xs.forEach((x) => set.delete(x)),
      toggle: (x, force) => (force === undefined ? (set.has(x) ? set.delete(x) : set.add(x)) : (force ? set.add(x) : set.delete(x))),
      contains: (x) => set.has(x),
    };
  };
  const makeNode = (tag = 'div', attrs = {}) => {
    const listeners = new Map();
    const map = new Map(Object.entries(attrs));
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      classList: makeClassList(),
      innerHTML: '',
      textContent: '',
      scrollTop: 0,
      value: '',
      disabled: false,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of (listeners.get(type) || [])) fn(ev);
      },
      setAttribute(k, v) { map.set(k, String(v)); },
      getAttribute(k) { return map.has(k) ? map.get(k) : null; },
      closest(sel) {
        if (sel.includes('[data-action]') && (map.has('data-action') || map.has('data-tab'))) return node;
        return null;
      },
      appendChild() {},
      remove() {},
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return node;
  };

  let rootEl = null;
  const rosterListEl = makeNode('div', { 'data-role': 'roster-list' });
  const rosterCountEl = makeNode('span', { 'data-role': 'roster-count' });
  const searchInputEl = makeNode('input', { 'data-role': 'roster-search' });
  const bodyEl = makeNode('main', { 'data-role': 'body' });
  bodyEl.querySelector = (sel) => ({
    '[data-role="roster-list"]': rosterListEl,
    '[data-role="roster-count"]': rosterCountEl,
    '[data-role="roster-search"]': searchInputEl,
  }[sel] || null);
  const capsuleEl = makeNode('div', { 'data-role': 'capsule' });

  const mockDoc = {
    documentElement: makeNode('html'),
    body: { appendChild(el) { rootEl = el; } },
    createElement(tag) {
      const n = makeNode(tag);
      if (tag === 'div' && !rootEl) {
        n.querySelector = (sel) => ({
          '[data-role="body"]': bodyEl,
          '[data-role="capsule"]': capsuleEl,
        }[sel] || null);
      }
      return n;
    },
  };
  const mockWin = {
    setTimeout,
    clearTimeout,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  };

  let curVm = vm;
  const splitCalls = [];
  const fakeActions = {
    setSplitThreshold(v) {
      splitCalls.push(v);
      return Promise.resolve({ ok: false, message: 'AI 正在生成回复，请稍候再操作' });
    },
    toggleReunion() {
      return Promise.resolve({ ok: true, message: '已切换汇合' });
    },
  };

  const panel = mountPanel(mockWin, mockDoc, {
    getChatId: () => 'chat-i16-ui',
    readViewModel: () => curVm,
    getActions: () => fakeActions,
    readStorage: () => '',
    writeStorage() {},
    queryRemoteTags: async () => ({ ok: true, tags: [], noSupportedReleaseYet: true }),
  });
  panel.open();

  // 4a) 迷雾态隐藏领衔乙顶部同行副标签防剧透（且绝不泄露 隐身鬼），迷雾卡与 manualAdvance 并存时缩写为「✦ 推进 · 待汇合」
  const getLeaderBCardHtml = () => {
    const m = bodyEl.innerHTML.match(/<article[^>]*data-char-card="领衔乙"[\s\S]*?<\/article>/);
    return m ? m[0] : '';
  };
  assert.equal(getLeaderBCardHtml().includes('ea-peer-subtag'), false, '迷雾态须隐藏领衔乙同行副标签防剧透');
  assert.equal(getLeaderBCardHtml().includes('同行丁'), false, '迷雾态须隐藏领衔乙同行姓名防剧透');
  assert.equal(bodyEl.innerHTML.includes('隐身鬼'), false, '渲染层绝不得泄露 _隐藏 同行角色名');
  assert.ok(bodyEl.innerHTML.includes('✦ 推进 · 待汇合'), '迷雾卡并存推进与汇合时须显示缩写文案');

  // 4a-2) 单条偷看展开后展示可点同行按钮（仍不含 隐身鬼），收起后再恢复隐藏
  rootEl.dispatch('click', { target: makeNode('div', { 'data-action': 'reveal-fog', 'data-name': '领衔乙' }) });
  assert.ok(getLeaderBCardHtml().includes('<button type="button" class="ea-peer-link" data-action="jump-roster" data-filter="all" data-query="同行丁" data-expand="同行丁"'));
  assert.ok(getLeaderBCardHtml().includes('data-query="同行戊"'));
  assert.equal(bodyEl.innerHTML.includes('隐身鬼'), false, '偷看展开后也绝不得泄露 _隐藏 同行角色名');
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'hide-fog', 'data-name': '领衔乙' }) });
  assert.equal(getLeaderBCardHtml().includes('ea-peer-subtag'), false, '收起迷雾后应再次隐藏领衔乙同行副标签');

  // 4b) 仅单亮期待汇合时迷雾卡展示「✦ 已标记期待汇合」
  leaderB.manualAdvance = false;
  panel.refresh();
  assert.ok(bodyEl.innerHTML.includes('✦ 已标记期待汇合'), '迷雾卡单亮汇合时须显示替换式短文案');

  // 4c) 切入邀约名册并展开同行者 同行丁：显示 随领衔乙同行、禁用预约按钮、隐藏 <details class="ea-adv-details">
  rootEl.dispatch('click', { target: makeNode('button', { 'data-action': 'toggle-roster' }) });
  rootEl.dispatch('click', { target: makeNode('div', { 'data-action': 'toggle-roster-item', 'data-name': '同行丁' }) });
  assert.ok(rosterListEl.innerHTML.includes('随领衔乙同行'));
  assert.ok(rosterListEl.innerHTML.includes('data-action="roster-reserve" data-name="同行丁" data-track="常规" data-reserved="0" aria-pressed="false" disabled aria-disabled="true"'));
  assert.equal(rosterListEl.innerHTML.includes('<details class="ea-adv-details">'), false, '同行者展开区必须隐藏自定义目标直插折叠区');

  // 4d) Tab 2 <select data-action="change-split-threshold"> 写回失败时立即回滚 target.value 为旧值 '6'
  const selectEl = makeNode('select', { 'data-action': 'change-split-threshold' });
  selectEl.value = '0';
  rootEl.dispatch('change', { target: selectEl });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(splitCalls, ['0']);
  assert.equal(selectEl.value, '6', 'setSplitThreshold 写回失败后 <select>.value 必须立即回滚为旧值');

  panel.destroy();
});
