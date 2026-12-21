import ejs from 'ejs';
import {
  PLOT_ORDER,
  UPDATE_ORDER,
  VERSION,
  assembleWorldbookSource,
  buildWorldbookJson,
} from '../build.mjs';

export { PLOT_ORDER, UPDATE_ORDER, VERSION };
export const SOURCE = assembleWorldbookSource();
export const WB_JSON = buildWorldbookJson(SOURCE, VERSION);
export const PLOT_TPL = WB_JSON.entries['0'].content;
export const UPDATE_TPL = WB_JSON.entries['1'].content;

/**
 * 构造符合 SillyTavern 真实结构的聊天记录：
 * - hasGreeting=true 时，索引 0 为开场白 AI0（is_user:false），后续按 U1, AI1, U2, AI2... 交替；
 * - 首 roll 生成第 k 轮时，nonSysCount = 2k（末尾为 Uk, is_user:true）；
 * - Swipe 重 roll 第 k 轮时，nonSysCount = 2k + 1（末尾为旧 AIk, is_user:false）。
 */
export function makeChat(nonSysCount, { sysCount = 0, lastUserMes = '', lastAiMes = '', hasGreeting = true } = {}) {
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

export function renderBoth({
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
export function extractJsonPatches(text) {
  const matches = [...text.matchAll(/`(\{"op":[^`\r\n]+\})`/g)];
  return matches.map((m) => JSON.parse(m[1]));
}
