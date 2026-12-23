import test from 'node:test';
import assert from 'node:assert/strict';

import { isHostGenerating } from '../frontend/src/host.js';
import { buildEnsembleViewModel } from '../frontend/src/reader.js';
import {
  COMMIT_QUEUE_KEY,
  createCommitter,
  sanitizeEnsembleRoot,
} from '../frontend/src/commit.js';
import { createEnsembleActions } from '../frontend/src/actions.js';
import { makeChat } from './helpers.mjs';

function createMockHarness({
  statData = {},
  chat = makeChat(6),
  chatId = 'chat-001',
  swipeId = 0,
  generating = false,
  mvuAvailable = true,
  mvuWriteDelayMs = 0,
  onBeforeReplace = null,
} = {}) {
  const win = {};
  let frame = {
    stat_data: JSON.parse(JSON.stringify(statData)),
    display_data: { preserved: true },
    delta_data: { kept: 1 },
  };
  let curChat = chat;
  let curChatId = chatId;
  let curSwipeId = swipeId;
  let isGen = generating;
  let saveCalls = 0;
  let replaceCalls = 0;
  let afterCommitCalls = 0;

  const mvu = {
    getMvuData(opt) {
      assert.deepEqual(opt, { type: 'message', message_id: 'latest' });
      return frame;
    },
    async replaceMvuData(nextData, opt) {
      assert.deepEqual(opt, { type: 'message', message_id: 'latest' });
      if (onBeforeReplace) await onBeforeReplace(nextData);
      if (mvuWriteDelayMs > 0) {
        await new Promise((r) => setTimeout(r, mvuWriteDelayMs));
      }
      replaceCalls += 1;
      frame = JSON.parse(JSON.stringify(nextData));
    },
  };

  const getFloorSignature = () => {
    let msgId = -1;
    for (let i = curChat.length - 1; i >= 0; i -= 1) {
      if (curChat[i] && !curChat[i].is_system) {
        msgId = i;
        break;
      }
    }
    return {
      chatId: curChatId,
      msgId,
      swipeId: msgId >= 0 ? curSwipeId : null,
      chatCount: curChat.length,
    };
  };

  const committer = createCommitter({
    getParentWindow: () => win,
    getMvuApi: () => (mvuAvailable ? mvu : null),
    isGenerating: () => isGen,
    getFloorSignature,
    saveChat: async () => { saveCalls += 1; },
    getChatArray: () => curChat,
    getEventHooks: () => ({}),
    replySettleMs: 0,
    onAfterCommit: () => { afterCommitCalls += 1; },
  });

  const actions = createEnsembleActions({ committer });

  return {
    win,
    committer,
    actions,
    getFrame: () => frame,
    getStat: () => frame.stat_data,
    getRoot: () => frame.stat_data?.事件?.群像助手,
    getCounts: () => ({ saveCalls, replaceCalls, afterCommitCalls }),
    setGenerating: (v) => { isGen = v; },
    setChatId: (v) => { curChatId = v; },
    setSwipeId: (v) => { curSwipeId = v; },
    setChat: (v) => { curChat = v; },
  };
}

function baseStat() {
  return {
    世界: { 时间: '历120年-5月-18日', 地点: '银穗镇·旅店大厅' },
    关系列表: {
      艾琳: { 在场: true, 好感度: 80, 身份: '弓手', 地点: '银穗镇' },
      布兰: { 在场: false, 好感度: 60, 身份: '铁匠', 地点: '白霜城' },
      凯尔: { 在场: false, 好感度: 55, 身份: '商队护卫' },
      露娜: { 在场: false, 好感度: 70, 身份: '学者', 地点: '迷雾海峡' },
      米拉: { 在场: false, 好感度: 45, 身份: '药师', 地点: '青松村' },
      隐身人: { _隐藏: true, 在场: false, 好感度: 90 },
    },
    事件: {
      任务情报板: { 委托: [{ id: 'q1', 标题: '护送商队' }] },
      群像助手: {
        版本: 1,
        活跃: {
          艾琳: { 类型: '流动', 地点: '银穗镇', 阶段: 2, 目标: '修补旧弓', 现状: '打磨弦扣', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: true },
          布兰: { 类型: '定居', 地点: '白霜城', 阶段: 2, 目标: '打造短剑', 现状: '挑拣矿石', 上次推进日: '历120年-5月-16日', 上次推进轮: 2, 已获知: false },
          露娜: { 类型: '远征', 地点: '迷雾海峡', 阶段: 3, 目标: '寻访古谱', 现状: '登船北上', 上次推进日: '历120年-5月-15日', 上次推进轮: 2, 已获知: false },
        },
        冷却: {
          凯尔: { 日: '历120年-5月-17日', 轮: 2 },
        },
        印记: {
          米拉: { 事: '采草归来', 向: '研究新药', 日: '历120年-5月-10日' },
        },
      },
    },
  };
}

test('冷启动补根与结构级写隔离：自动补齐且绝不覆写同级 任务情报板 与 /关系列表', async () => {
  const h = createMockHarness({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: { 艾琳: { 在场: true, 好感度: 60 } },
      事件: { 任务情报板: { 委托: ['保留项'] } },
    },
  });

  // 冷启动保存默认值 100 时应短路跳过，不白建空根
  const noopLimit = await h.actions.setImprintLimit(100);
  assert.equal(noopLimit.ok, true);
  assert.equal(noopLimit.skipped, true);
  assert.equal(h.getRoot(), undefined);

  const res = await h.actions.toggleLock('艾琳', true);
  assert.equal(res.ok, true);
  assert.deepEqual(h.getStat().事件.任务情报板, { 委托: ['保留项'] });
  assert.deepEqual(h.getStat().关系列表, { 艾琳: { 在场: true, 好感度: 60 } });
  assert.deepEqual(h.getRoot(), {
    版本: 1,
    活跃: {},
    配置: { 锁定: ['艾琳'] },
  });
  assert.deepEqual(h.getFrame().display_data, { preserved: true });
  assert.deepEqual(h.getFrame().delta_data, { kept: 1 });
  assert.equal(h.getCounts().saveCalls, 1);
  assert.equal(h.getCounts().afterCommitCalls, 1);

  // 结构级隔离验证：即便 mutator 尝试修改 ctx.statData.关系列表，也不得写回真源
  const iso = await h.committer.commit((root, ctx) => {
    ctx.statData.关系列表.艾琳.好感度 = 999;
    root.配置 = { 远征上限: 2 };
    return { ok: true, message: 'ok' };
  });
  assert.equal(iso.ok, true);
  assert.equal(h.getStat().关系列表.艾琳.好感度, 60, 'mutator 对 ctx.statData 的修改绝不得穿透回写');
});

test('真 +0 Token：配置 8 键归默认自动删键，随行阈值 0/4 保留、5 删除，全空时删除整个 配置 节点', async () => {
  const h = createMockHarness({ statData: baseStat(), chat: makeChat(6) }); // turnIndex = 3

  await h.actions.setExpeditionQuota(3);
  await h.actions.setImprintLimit(250);
  await h.actions.setSplitThreshold(0);
  await h.actions.toggleReunion('布兰', true);
  await h.actions.toggleLock('艾琳', true);
  assert.deepEqual(h.getRoot().配置, {
    远征上限: 3,
    印记上限: 250,
    随行阈值: 0,
    汇合: { 布兰: 3 },
    锁定: ['艾琳'],
  });

  await h.actions.setExpeditionQuota(1);
  assert.equal('远征上限' in h.getRoot().配置, false);

  await h.actions.setImprintLimit(100);
  assert.equal('印记上限' in h.getRoot().配置, false);

  await h.actions.setSplitThreshold(4);
  assert.equal(h.getRoot().配置.随行阈值, 4, '非默认随行阈值 4 必须保留');

  await h.actions.setSplitThreshold(5);
  assert.equal('随行阈值' in h.getRoot().配置, false, '随行阈值归默认 5 必须删键');

  await h.actions.toggleReunion('布兰', false);
  assert.equal('汇合' in h.getRoot().配置, false, '汇合清空后必须删键');

  await h.actions.toggleLock('艾琳', false);
  assert.equal('配置' in h.getRoot(), false, '配置全 8 键归默认后必须彻底删除 配置 键');

  const cleaned = sanitizeEnsembleRoot({
    版本: 1,
    活跃: {},
    冷却: {},
    印记: {},
    配置: { 锁定: [], 屏蔽: [], 预约: {}, 推进: {}, 远征上限: 1, 印记上限: 100, 随行阈值: 5, 汇合: {} },
  });
  assert.deepEqual(cleaned, { 版本: 1, 活跃: {} });

  // 随行阈值 = 0 严禁被 falsy 吞掉；null/""/false/[]/1/2 必须删除
  assert.deepEqual(
    sanitizeEnsembleRoot({ 版本: 1, 活跃: {}, 配置: { 随行阈值: 0 } }).配置,
    { 随行阈值: 0 },
  );
  for (const bad of [null, '', false, [], 1, 2, 9, 3.5, '0', '5']) {
    const out = sanitizeEnsembleRoot({ 版本: 1, 活跃: {}, 配置: { 随行阈值: bad } });
    assert.equal('配置' in out, false, `非法随行阈值 ${JSON.stringify(bad)} 必须删除`);
  }
});

test('12 动作闭环：锁定/屏蔽互斥、删隐孤儿 GC、下回推进同轮可见、预约/清除与直入活跃池', async () => {
  const stat = baseStat();
  stat.事件.群像助手.配置 = {
    锁定: ['已删孤儿', '隐身人', '布兰'],
    屏蔽: ['已删孤儿'],
  };
  const h = createMockHarness({ statData: stat, chat: makeChat(8) }); // turnIndex = 4

  // 1) 锁定先 GC 掉 2 个孤儿，仅占 1 席，允许再锁 1 人
  assert.equal((await h.actions.toggleLock('凯尔', true)).ok, true);
  assert.deepEqual(h.getRoot().配置.锁定, ['布兰', '凯尔']);
  assert.equal((await h.actions.toggleLock('米拉', true)).ok, false);

  // 2) 屏蔽自动清锁定/预约/推进，但不强删活跃卡；再开启锁定自动解除屏蔽
  const blk = await h.actions.toggleBlock('布兰', true);
  assert.equal(blk.ok, true);
  assert.equal(typeof blk.undoFn, 'function');
  assert.ok(h.getRoot().活跃.布兰, '屏蔽不强删已在活跃池的卡');
  assert.equal(h.getRoot().配置.锁定.includes('布兰'), false);
  assert.equal((await h.actions.reserveTrack('布兰', '远征')).ok, false, '被屏蔽角色预约应提示先恢复登场');

  const relock = await h.actions.toggleLock('布兰', true);
  assert.equal(relock.ok, true);
  assert.equal((h.getRoot().配置.屏蔽 || []).includes('布兰'), false, '开启锁定自动移出屏蔽');

  // 3) 下回推进：仅允许离场/非4阶，写入 turnIndex，且同轮 reader 立即识别 manualAdvance=true
  assert.equal((await h.actions.toggleManualAdvance('艾琳', true)).ok, false, '在场角色不可排入离场推进');
  const adv = await h.actions.toggleManualAdvance('布兰', true);
  assert.equal(adv.ok, true);
  assert.equal(h.getRoot().配置.推进.布兰, 4);
  const vmSameTurn = buildEnsembleViewModel({ statData: h.getStat(), chat: makeChat(8) });
  const branCard = vmSameTurn.groups.absent.find((c) => c.name === '布兰');
  assert.equal(branCard?.manualAdvance, true, '同轮点击排入下回推进后，reader 应立刻高亮');

  assert.equal((await h.actions.toggleManualAdvance('布兰', false)).ok, true);
  assert.equal(h.getRoot().配置.推进, undefined);

  // 4) 预约与取消预约
  assert.equal((await h.actions.reserveTrack('米拉', '常规')).ok, true);
  assert.equal(h.getRoot().配置.预约.米拉, '常规');
  assert.equal((await h.actions.clearReserve('米拉')).ok, true);
  assert.equal(h.getRoot().配置.预约, undefined);

  // 5) 直入活跃池：清理旧冷却/印记，离场无地点落「未知地点」（不误用主角地点），在场禁远征、满席拦住
  const ins = await h.actions.directInsertActive('凯尔', '常规', '护送新一批冬麦\n回镇');
  assert.equal(ins.ok, true);
  assert.equal(h.getRoot().活跃.凯尔.目标, '护送新一批冬麦 回镇');
  assert.equal(h.getRoot().活跃.凯尔.地点, '未知地点', '离场无地点记录时不得误落主角当前位置');
  assert.equal(h.getRoot().活跃.凯尔.阶段, 1);
  assert.equal(h.getRoot().活跃.凯尔.已获知, false);
  assert.equal(h.getRoot().冷却, undefined, '直入活跃池应清理原冷却');

  assert.equal((await h.actions.directInsertActive('米拉', '远征', '北境采冰莲')).ok, false);
  await h.actions.setExpeditionQuota(2);
  const insExp = await h.actions.directInsertActive('米拉', '远征', '北境采冰莲');
  assert.equal(insExp.ok, true);
  assert.equal(h.getRoot().活跃.米拉.类型, '远征');
  assert.equal(h.getRoot().印记, undefined, '直入活跃池应清理原印记');
});

test('5 秒撤回与跨楼/重 roll 失效：retireActive / switchTrack / removeImprint / toggleBlock', async () => {
  const h = createMockHarness({ statData: baseStat(), chat: makeChat(6) });

  // 1) retireActive -> 写入冷却 -> 同楼撤回完整复原
  const ret = await h.actions.retireActive('布兰');
  assert.equal(ret.ok, true);
  assert.equal('布兰' in h.getRoot().活跃, false);
  assert.ok(h.getRoot().冷却.布兰);
  const undoRet = await ret.undoFn();
  assert.equal(undoRet.ok, true);
  assert.equal(h.getRoot().活跃.布兰.目标, '打造短剑');
  assert.equal('布兰' in (h.getRoot().冷却 || {}), false);

  // 2) switchTrack -> 不写冷却且写预约 -> 同楼撤回完整复原
  const sw = await h.actions.switchTrack('布兰', '远征');
  assert.equal(sw.ok, true);
  assert.equal('布兰' in h.getRoot().活跃, false);
  assert.equal('布兰' in (h.getRoot().冷却 || {}), false, '免冷却换轨不得写入冷却');
  assert.equal(h.getRoot().配置.预约.布兰, '远征');
  const undoSw = await sw.undoFn();
  assert.equal(undoSw.ok, true);
  assert.equal(h.getRoot().活跃.布兰.目标, '打造短剑');
  assert.equal(h.getRoot().配置, undefined);

  // 3) toggleBlock -> 清理锁定/预约/推进 -> 同楼撤回完整复原
  await h.actions.toggleLock('布兰', true);
  await h.actions.toggleManualAdvance('布兰', true);
  const blk = await h.actions.toggleBlock('布兰', true);
  assert.equal(blk.ok, true);
  assert.equal(h.getRoot().配置.锁定, undefined);
  assert.equal(h.getRoot().配置.推进, undefined);
  const undoBlk = await blk.undoFn();
  assert.equal(undoBlk.ok, true);
  assert.deepEqual(h.getRoot().配置.锁定, ['布兰']);
  assert.equal(h.getRoot().配置.推进.布兰, 3);
  assert.equal(h.getRoot().配置.屏蔽, undefined);
  await h.actions.toggleLock('布兰', false);
  await h.actions.toggleManualAdvance('布兰', false);

  // 4) removeImprint -> 清空印记节点 -> 撤回还原；若楼层推进/重 roll 则撤回失效
  const rm = await h.actions.removeImprint('米拉');
  assert.equal(rm.ok, true);
  assert.equal('印记' in h.getRoot(), false);
  const undoRm = await rm.undoFn();
  assert.equal(undoRm.ok, true);
  assert.equal(h.getRoot().印记.米拉.事, '采草归来');

  const rm2 = await h.actions.removeImprint('米拉');
  assert.equal(rm2.ok, true);
  h.setSwipeId(1);
  const blockedUndo = await rm2.undoFn();
  assert.equal(blockedUndo.ok, false);
  assert.equal(blockedUndo.code, 'FLOOR_DRIFT');
  assert.match(blockedUndo.message, /无法撤回/);
  assert.equal('印记' in h.getRoot(), false, '跨 swipe 撤回不得回写旧状态');

  // 5) clearCooldown
  const cc = await h.actions.clearCooldown('凯尔');
  assert.equal(cc.ok, true);
  assert.equal('冷却' in h.getRoot(), false);
});

test('并发串行队列：共享 __questHelperCommitQueue 不丢写且单次异常不毒化队列', async () => {
  const h = createMockHarness({ statData: baseStat(), mvuWriteDelayMs: 15 });

  // 模拟任务助手队列尾存在一个已 reject 的前置任务
  h.win[COMMIT_QUEUE_KEY] = Promise.reject(new Error('upstream failure'));
  h.win[COMMIT_QUEUE_KEY].catch(() => {});

  const [r1, r2, r3] = await Promise.all([
    h.actions.toggleLock('艾琳', true),
    h.actions.setExpeditionQuota(2),
    h.actions.setImprintLimit(180),
  ]);

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.deepEqual(h.getRoot().配置, {
    锁定: ['艾琳'],
    远征上限: 2,
    印记上限: 180,
  });
  assert.equal(h.getCounts().replaceCalls, 3);
});

test('竞态防线与降级：AI 生成中拦截、排队期间切聊/楼数变化拦截、Mvu 不可用降级与 DOM fail-open', async () => {
  // 1) AI 生成中拦截
  const hGen = createMockHarness({ statData: baseStat(), generating: true });
  const rGen = await hGen.actions.toggleLock('艾琳', true);
  assert.equal(rGen.ok, false);
  assert.equal(rGen.code, 'GENERATING');
  assert.equal(hGen.getCounts().replaceCalls, 0);

  // 2) isHostGenerating 在无 getComputedStyle 时必须 fail-open（不得误判死锁）
  const mockWinNoStyle = { document: { getElementById: () => ({}) } };
  assert.equal(isHostGenerating(mockWinNoStyle), false);

  // 3) 排队期间切聊拦截（第一个任务已开始写回，第二个任务等待队列期间 chatId 变化）
  let releaseFirst;
  let markFirstEntered;
  const firstGate = new Promise((r) => { releaseFirst = r; });
  const firstEntered = new Promise((r) => { markFirstEntered = r; });
  const hDrift = createMockHarness({
    statData: baseStat(),
    onBeforeReplace: async () => { markFirstEntered(); await firstGate; },
  });
  const p1 = hDrift.actions.toggleLock('艾琳', true);
  const p2 = hDrift.actions.setExpeditionQuota(3);
  await firstEntered;
  hDrift.setChatId('chat-002');
  releaseFirst();
  const [res1, res2] = await Promise.all([p1, p2]);
  assert.equal(res1.ok, true);
  assert.equal(res2.ok, false);
  assert.equal(res2.code, 'FLOOR_DRIFT');
  assert.equal(hDrift.getRoot().配置.远征上限, undefined, '切聊后排队任务绝不得写入新聊');

  // 4) 排队期间末尾新增系统消息导致 chatCount 变化也应拦截
  let releaseSys;
  let markSysEntered;
  const sysGate = new Promise((r) => { releaseSys = r; });
  const sysEntered = new Promise((r) => { markSysEntered = r; });
  const hSys = createMockHarness({
    statData: baseStat(),
    chat: makeChat(6),
    onBeforeReplace: async () => { markSysEntered(); await sysGate; },
  });
  const s1 = hSys.actions.toggleLock('艾琳', true);
  const s2 = hSys.actions.setImprintLimit(160);
  await sysEntered;
  hSys.setChat([...makeChat(6), { is_system: true, is_user: false, mes: 'sys' }]);
  releaseSys();
  const [sr1, sr2] = await Promise.all([s1, s2]);
  assert.equal(sr1.ok, true);
  assert.equal(sr2.ok, false);
  assert.equal(sr2.code, 'FLOOR_DRIFT');
  assert.equal(hSys.getRoot().配置.印记上限, undefined);

  // 5) Mvu 不可用优雅降级
  const hNoMvu = createMockHarness({ statData: baseStat(), mvuAvailable: false });
  const rNoMvu = await hNoMvu.actions.toggleLock('艾琳', true);
  assert.equal(rNoMvu.ok, false);
  assert.equal(rNoMvu.code, 'NO_MVU');
});

test('终审回归：postCloseQuiet 预约不误删、撤回占席拦截、冷启动清理短路、原型污染与异常后队列恢复', async () => {
  // 1) M1: 角色 A 处于结案静默期（postCloseQuiet 且非 muted/upstreamRelease）并持有预约，操作 B 时不得误删 A 的预约
  const quietStat = baseStat();
  quietStat.事件.任务情报板.剧情 = {
    已完结: [
      { id: 'arc_quiet_1', 标题: '冬日行', 主角名: '凯尔', 季数: 1, 结局: '暂别', 结案日: '历120年-5月-15日', 结案消息数: 1 },
    ],
  };
  quietStat.事件.群像助手.配置 = { 预约: { 凯尔: '常规' } };
  const hQuiet = createMockHarness({ statData: quietStat, chat: makeChat(12) });
  const rQuiet = await hQuiet.actions.reserveTrack('米拉', '远征');
  assert.equal(rQuiet.ok, true);
  assert.deepEqual(hQuiet.getRoot().配置.预约, { 凯尔: '常规', 米拉: '远征' }, 'postCloseQuiet 角色的有效预约不得被 gcReserveMap 误删');

  // 2) M2: retireActive 撤回前若外部已占满离场 5 席，撤回必须拦住且不超额写入
  const fullStat = baseStat();
  fullStat.关系列表.旅伴甲 = { 在场: false, 好感度: 50 };
  fullStat.关系列表.旅伴乙 = { 在场: false, 好感度: 50 };
  fullStat.关系列表.旅伴丙 = { 在场: false, 好感度: 50 };
  fullStat.关系列表.旅伴丁 = { 在场: false, 好感度: 50 };
  fullStat.事件.群像助手.活跃.旅伴甲 = { 类型: '定居', 地点: '甲城', 阶段: 1, 目标: 'a', 现状: 'a', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false };
  fullStat.事件.群像助手.活跃.旅伴乙 = { 类型: '定居', 地点: '乙城', 阶段: 1, 目标: 'b', 现状: 'b', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false };
  fullStat.事件.群像助手.活跃.旅伴丙 = { 类型: '定居', 地点: '丙城', 阶段: 1, 目标: 'c', 现状: 'c', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false };
  fullStat.事件.群像助手.活跃.旅伴丁 = { 类型: '定居', 地点: '丁城', 阶段: 1, 目标: 'd', 现状: 'd', 上次推进日: '历120年-5月-18日', 上次推进轮: 2, 已获知: false };
  const hFull = createMockHarness({ statData: fullStat, chat: makeChat(6) });
  const retFull = await hFull.actions.retireActive('布兰');
  assert.equal(retFull.ok, true);
  // 5 秒内外部塞入米拉占满离场 5 席
  assert.equal((await hFull.actions.directInsertActive('米拉', '常规', '补位采药')).ok, true);
  const blockedUndo = await retFull.undoFn();
  assert.equal(blockedUndo.ok, false, '席位已满时撤回必须被拦截，不得击穿上限');
  assert.match(blockedUndo.message, /席位已被占满/);
  assert.equal('布兰' in hFull.getRoot().活跃, false);

  // 3) L1: 冷启动无根时 clearReserve / clearCooldown 短路跳过，不白建空节点
  const hCold = createMockHarness({
    statData: {
      世界: { 时间: '历120年-5月-18日', 地点: '银穗镇' },
      关系列表: { 艾琳: { 在场: true, 好感度: 60 } },
    },
  });
  const cr = await hCold.actions.clearReserve('艾琳');
  const cc = await hCold.actions.clearCooldown('艾琳');
  assert.equal(cr.skipped, true);
  assert.equal(cc.skipped, true);
  assert.equal(hCold.getCounts().replaceCalls, 0);
  assert.equal(hCold.getRoot(), undefined);

  // 4) 原型污染键拒绝 + replaceMvuData 单次失败不毒化队列 + saveChat 失败不阻断成功
  assert.equal((await hCold.actions.toggleLock('__proto__', true)).ok, false);
  assert.equal((await hCold.actions.reserveTrack('constructor', '常规')).ok, false);
  assert.equal((await hCold.actions.toggleBlock('prototype', true)).ok, false);

  let failOnce = true;
  const win = {};
  let frame = { stat_data: baseStat() };
  const flakyCommitter = createCommitter({
    getParentWindow: () => win,
    getMvuApi: () => ({
      getMvuData: () => frame,
      async replaceMvuData(next) {
        if (failOnce) {
          failOnce = false;
          throw new Error('transient mvu write error');
        }
        frame = JSON.parse(JSON.stringify(next));
      },
    }),
    isGenerating: () => false,
    getFloorSignature: () => ({ chatId: 'c1', msgId: 5, swipeId: 0, chatCount: 6 }),
    saveChat: async () => { throw new Error('disk busy'); },
    getChatArray: () => makeChat(6),
    getEventHooks: () => ({}),
    replySettleMs: 0,
  });
  const flakyActions = createEnsembleActions({ committer: flakyCommitter });
  const rFail = await flakyActions.toggleLock('艾琳', true);
  assert.equal(rFail.ok, false);
  assert.equal(rFail.code, 'WRITE_FAILED');
  const rRecover = await flakyActions.toggleLock('艾琳', true);
  assert.equal(rRecover.ok, true, '一次写失败后队列应恢复正常，且 saveChat 异常不得阻断成功回执');
  assert.deepEqual(frame.stat_data.事件.群像助手.配置.锁定, ['艾琳']);
});

test('I-16 Slice 2：同行 Layer 1 清洗、防双槽拦截、随行阈值与期待汇合全闭环（含 stage>=4 / 僵尸键 GC / 5 秒撤回防双槽与汇合还原）', async () => {
  // 1) commit.js sanitizeEnsembleRoot：活跃[*].同行 Layer 1 纯结构与跨槽去重清洗
  const s1 = sanitizeEnsembleRoot({
    版本: 1,
    活跃: {
      领衔甲: {
        类型: '流动',
        同行: ['领衔甲', '__proto__', ' ', ' 空格名 ', 123, '独立乙', '同行丙', '同行丙', '同行丁', '超额戊'],
      },
      独立乙: {
        类型: '定居',
        同行: ['同行丙'], // 已被前序领衔甲占用 -> 清空并删键
      },
      坏槽丙: {
        类型: '定居',
        同行: '非数组字符串',
      },
    },
    配置: {
      汇合: { 领衔甲: 0, 不存在槽: 5, 独立乙: -1, 坏槽丙: [3] },
    },
  });
  assert.deepEqual(s1.活跃.领衔甲.同行, ['同行丙', '同行丁']);
  assert.equal('同行' in s1.活跃.独立乙, false, '跨槽去重清空后必须删除 同行 键');
  assert.equal('同行' in s1.活跃.坏槽丙, false, '非数组 同行 必须删除');
  assert.deepEqual(s1.配置.汇合, { 领衔甲: 0 }, '汇合仅保留现存领衔与非负安全整数（含 0）');

  // 2) 同行者拦截：reserveTrack / directInsertActive / toggleManualAdvance / toggleReunion
  const stat = baseStat();
  delete stat.事件.群像助手.冷却.凯尔;
  stat.事件.群像助手.活跃.布兰.同行 = ['凯尔'];
  stat.事件.群像助手.活跃.露娜.阶段 = 4; // 用于验证 toggleReunion 明确允许 stage >= 4
  stat.事件.群像助手.配置 = {
    汇合: {
      布兰: 99, // 删楼僵尸键（reqTurn > turnIndex = 5）
      露娜: 0, // 未超期（diff = 5 <= 12）
    },
  };
  const h = createMockHarness({ statData: stat, chat: makeChat(10) }); // turnIndex = 5

  for (const [label, res] of [
    ['reserveTrack', await h.actions.reserveTrack('凯尔', '常规')],
    ['directInsertActive', await h.actions.directInsertActive('凯尔', '常规', '独自采矿')],
    ['toggleManualAdvance', await h.actions.toggleManualAdvance('凯尔', true)],
    ['toggleReunion', await h.actions.toggleReunion('凯尔', true)],
  ]) {
    assert.equal(res.ok, false, `${label} 必须拦截同行者`);
    assert.match(res.message, /随 布兰 同行中/);
  }

  // 3) setSplitThreshold：合法 0 / 3..8 生效，非法值拒绝，冷启动默认 5 短路
  assert.equal((await h.actions.setSplitThreshold(null)).ok, false);
  assert.equal((await h.actions.setSplitThreshold('')).ok, false);
  assert.equal((await h.actions.setSplitThreshold(false)).ok, false);
  assert.equal((await h.actions.setSplitThreshold([])).ok, false);
  assert.equal((await h.actions.setSplitThreshold(2)).ok, false);
  assert.equal((await h.actions.setSplitThreshold(9)).ok, false);
  assert.equal((await h.actions.setSplitThreshold('6')).ok, true);
  assert.equal(h.getRoot().配置.随行阈值, 6);
  // 写操作顺手 GC 删楼僵尸键（布兰: 99 被清，露娜: 0 保留）
  assert.deepEqual(h.getRoot().配置.汇合, { 露娜: 0 });
  assert.equal((await h.actions.setSplitThreshold(5)).ok, true);
  assert.equal('随行阈值' in h.getRoot().配置, false);

  // 4) toggleReunion：明确允许 stage >= 4，幂等开关不返回 undoFn，拒绝在场角色
  assert.equal((await h.actions.toggleReunion('艾琳', true)).ok, false, '在场角色不可标记汇合');
  const rStage4 = await h.actions.toggleReunion('露娜', true);
  assert.equal(rStage4.ok, true);
  assert.equal(rStage4.undoFn, undefined, 'toggleReunion 为幂等开关，不得抢占 5 秒撤回槽');
  assert.equal(h.getRoot().配置.汇合.露娜, 5);
  const rBran = await h.actions.toggleReunion('布兰', true);
  assert.equal(rBran.ok, true);
  assert.equal(h.getRoot().配置.汇合.布兰, 5);

  // 5) retireActive：清理 汇合、冷却仅写领衔不连坐同行者；5 秒撤销过滤已新入池的同行者防双槽并还原 汇合
  const ret = await h.actions.retireActive('布兰');
  assert.equal(ret.ok, true);
  assert.equal('布兰' in h.getRoot().活跃, false);
  assert.equal('布兰' in (h.getRoot().配置?.汇合 || {}), false, '暂别日程必须清理该领衔的 汇合');
  assert.ok(h.getRoot().冷却.布兰, '冷却仅记领衔人');
  assert.equal('凯尔' in h.getRoot().冷却, false, '暂别领衔绝不得连坐同行者写冷却');
  // 5 秒窗口内，原同行者 凯尔 被拉入独立活跃槽
  assert.equal((await h.actions.directInsertActive('凯尔', '常规', '独立护商')).ok, true);
  const undoRet = await ret.undoFn();
  assert.equal(undoRet.ok, true);
  assert.ok(h.getRoot().活跃.布兰);
  assert.equal('同行' in h.getRoot().活跃.布兰, false, 'retireActive 撤回恢复 prevActive 必须过滤已成独立槽的 凯尔，绝不造双槽');
  assert.equal(h.getRoot().配置.汇合.布兰, 5, 'retireActive 撤回必须还原原 汇合 标记');

  // 6) switchTrack：清理 汇合，5 秒撤销同样复用 restoreActiveWithPeerFilter 防双槽并还原 汇合
  h.getRoot().活跃.布兰.同行 = ['米拉'];
  const sw = await h.actions.switchTrack('布兰', '远征');
  assert.equal(sw.ok, true);
  assert.equal('布兰' in (h.getRoot().配置?.汇合 || {}), false, '换轨必须清理该领衔的 汇合');
  // 5 秒窗口内，米拉 被拉入独立活跃槽
  assert.equal((await h.actions.directInsertActive('米拉', '常规', '独自采草')).ok, true);
  const undoSw = await sw.undoFn();
  assert.equal(undoSw.ok, true);
  assert.ok(h.getRoot().活跃.布兰);
  assert.equal('同行' in h.getRoot().活跃.布兰, false, 'switchTrack 撤回恢复 prevActive 必须过滤已成独立槽的 米拉，绝不造双槽');
  assert.equal(h.getRoot().配置.汇合.布兰, 5, 'switchTrack 撤回必须还原原 汇合 标记');

  // 7) toggleBlock：屏蔽时清理 汇合，5 秒撤回还原 汇合
  const blk = await h.actions.toggleBlock('布兰', true);
  assert.equal(blk.ok, true);
  assert.equal('布兰' in (h.getRoot().配置?.汇合 || {}), false, '屏蔽领衔必须清理 汇合');
  const undoBlk = await blk.undoFn();
  assert.equal(undoBlk.ok, true);
  assert.equal(h.getRoot().配置.汇合.布兰, 5, '屏蔽撤回必须还原原 汇合 标记');
});
