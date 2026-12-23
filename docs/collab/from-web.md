# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#024`
- **更新时间**：`2026-12-23 17:25`
- **基准版本**：`v0.3.0-test.1`（`dev` 分支 HEAD `5e95f49`）
- **状态**：`待本地端审阅消化`

---

## 核心结论

1. **打包方案推荐引入 `esbuild`（`^0.28.2`）作为唯一新增 `devDependency`**，与《任务助手》保持完全同构：通过虚拟模块注入压缩后的 `styles.css` 与 `render.js` 面板包，输出**单一离线酒馆助手脚本 JSON**（`命定群像助手前端v0.1.0-test.1.json`），前端版本号与世界书版本号彻底解耦，零外网与 CDN 依赖，同时源码保留原生 ESM 供 `node --test` 直接导入测试。
2. **前端目录收敛为 `frontend/src/` 下 8 个文件**（`config.js` / `host.js` / `avatar.js` / `reader.js` / `styles.css` / `render.js` / `entry.js` / `index.js`），100% 纯只读不触碰 `Mvu.replaceMvuData`，全部写操作通过统一 `actions` 契约走只读微胶囊提示桩，Phase C 只需替换 `actions` 实现即可接入 `__questHelperCommitQueue` 与 5 秒撤回条，无需重构 UI。
3. **关键边界已实地对齐**：`reader.js` 复算口径严格对齐 `worldbook/00-header.ejs`~`26-rumor-mail.js`（v0.3.0-test.1）；`avatar.js` 复刻 `任务助手/src/host.js:641-730` 并升级为**单次打开 DB + 单次只读事务批量读取**防百人档卡顿；`entry.js` 彻底杜绝 `document.body subtree` 监听并礼让任务助手层级（`z-index: 9986 !important`、独立桥 `__eaSandboxHelper`）。

---

## 模块 1：架构决策、目录清单与 Phase C 接口契约

### 1.1 打包方案对比（引入 `esbuild` vs 零依赖 Node 拼接）

| 维度 | 方案 A：引入 `esbuild`（推荐） | 方案 B：零依赖 Node 文本拼接 |
| :--- | :--- | :--- |
| 与《任务助手》一致性 | 100% 同构（复用虚拟模块注入 `PANEL_CSS`/`PANEL_JS` 与 `</script` 安全校验） | 需另起一套正则剥离 `import`/`export` 逻辑 |
| 模块测试友好度 | `frontend/src/*.js` 保持标准 ESM，`node --test` 直接 `import` 零成本 | 需用全局命名空间或条件导出，易污染测试 |
| 产物稳定性与体积 | 真实 AST 打包、Tree-Shaking、CSS/JS 压缩，离线 JSON 仅约 28~35 KB | 未压缩且正则易在模板字符串/注释边界误切 |
| 依赖增量 | 仅增 1 个 `devDependencies.esbuild`（且支持本地 `ESBUILD_PATH` 回退） | 0 新增依赖 |

**结论**：采用 **方案 A（`esbuild`）**。

### 1.2 独立离线酒馆助手脚本 JSON 结构与版本策略

实地核查 `任务助手/build.mjs:503-521`，SillyTavern 酒馆助手（TavernHelper / JS-Slash-Runner）标准离线导入脚本 JSON 格式如下：

```json
{
  "type": "script",
  "enabled": true,
  "name": "命定群像助手·旅团名簿（v0.1.0-test.1）",
  "id": "e4a9c2f1-8b3d-4e7a-9c52-1f6d8a4b2e90",
  "content": "<完整离线单文件 IIFE 脚本>",
  "info": "命定群像助手离线前端脚本 v0.1.0-test.1（旅团名簿；零外网依赖，配套导入「命定群像助手世界书v0.3.0-test.1.json」）。",
  "button": { "enabled": false, "buttons": [] },
  "data": {},
  "export_with": { "data": true, "button": false }
}
```

- **版本解耦策略**：
  - 世界书版本：沿用 `package.json` 的 `version`（当前 `0.3.0-test.1`）与 `worldbook/00-header.ejs` 的 `@ea-version`，产物 `命定群像助手世界书v0.3.0-test.1.json`。
  - 前端版本：新增 `package.json` 的 `frontendVersion`（初始 `0.1.0-test.1`）与 `frontend/src/config.js` 的 `FRONTEND_VERSION` 双处同源校验，产物 `命定群像助手前端v0.1.0-test.1.json`。
  - 根目录自动清理两类旧产物，只保留当前单一世界书 JSON 与当前单一前端脚本 JSON。

### 1.3 目录清单（`frontend/src/` 共 8 个文件）

| 文件路径 | 职责边界 |
| :--- | :--- |
| `frontend/src/config.js` | 前端版本 `FRONTEND_VERSION`、DOM/样式/存储常量、与 `00-header.ejs` 同步的阈值表、只读 `actions` 桩工厂 |
| `frontend/src/host.js` | 宿主窗口爬升、`__eaSandboxHelper` 桥接、`readStat`/`readChatArray`/`readChatId`/`readEventHooks`/`readStorage`/`writeStorage`/`copyToClipboard`/`toast` |
| `frontend/src/avatar.js` | 原卡双源只读头像（`status-avatar-db` 单次事务批量只读 + `status.externalAvatars.partners` 同步兜底 + 聊天级缓存 + `chatEpoch` & `el.isConnected` 防串图） |
| `frontend/src/reader.js` | 100% 纯函数状态解析与诊断复算（历法、删隐过滤、上游礼让、战斗/主线/喘息/据点隔绝/传闻冷却、同地归一化、三组与候场解析、名册数据、白名单脱敏摘要） |
| `frontend/src/styles.css` | 西幻手账双主题（`#f6eedc` / `#191614`、胡桃顶栏 `#321f14`、黄铜边 `#b8883c`、三组 3px 色条）、桌面抽屉/手机 Bottom Sheet、`scrollbar-gutter: stable`、暖雾遮罩、悬浮微胶囊 |
| `frontend/src/render.js` | iframe 面板完整渲染与交互（纤细单色内联 SVG、常驻顶栏与主 Tab、旅伴动向/旅途见闻/邀约名册 30 条分批加载、亮名遮正文与同地高亮、支持 Node 导入与 iframe 自启动） |
| `frontend/src/entry.js` | 宿主入口（`#extensionsMenu` 魔杖菜单项 + 零 `body subtree` 窄祖先链观察器 + 可选贴边小书签默认关闭）与 iframe 容器（`z-index: 9986 !important` + `visualViewport` 防折叠） |
| `frontend/src/index.js` | 宿主运行时主入口：安装 `__eaSandboxHelper`、防重挂载清理、事件监听防抖刷新、暴露 `window.EnsembleAssistantApp`（`open`/`close`/`stop`/`refresh`） |

### 1.4 预留给 Phase C 的 `actions` 接口契约

`render.js` 内部**严禁直接写 `stat_data`**，所有需要写回的操作均通过 `bridge.actions` 异步调用，统一返回 `{ ok: boolean, readonly?: boolean, message?: string }`：

```js
// Phase B 默认注入 createReadOnlyActions()；Phase C 替换为接管 __questHelperCommitQueue 的真实写回器
actions = {
  toggleLock(name, nextLocked),          // 常驻关注（/事件/群像助手/配置/锁定，最多 2 人）
  toggleManualAdvance(name, nextActive), // 下回推进（/事件/群像助手/配置/推进，最多 2 人）
  reserveTrack(name, track, customGoal), // 排入日常('常规') / 安排远行('远征') + 可选 ≤20 字自定义目标
  clearReserve(name),                    // 取消预约
  retireActive(name),                    // 暂别当前日程（置阶段 4 或移除）
  toggleBlock(name, nextBlocked),        // 暂不登场（/事件/群像助手/配置/屏蔽，最多 60 人）
  setExpeditionQuota(nextQuota),         // 远行上限（1~3）
  setImprintLimit(nextLimit),            // 往日足迹上限（10~500）
  removeImprint(name),                   // 清理单条往日足迹
}
```

---

## 模块 2：构建与仓库自检改造草案

### 2.1 `package.json` 修改锚点

在根对象补充 `"frontendVersion": "0.1.0-test.1"`，并在 `devDependencies` 补充 `"esbuild": "^0.28.2"`（其余脚本不变）：

```json
{
  "name": "destined-poem-ensemble-assistant",
  "version": "0.3.0-test.1",
  "frontendVersion": "0.1.0-test.1",
  "private": true,
  "type": "module",
  "description": "面向《命定之诗》的轻量群像生活生态扩展（群像助手）",
  "engines": {
    "node": ">=20.0.0"
  },
  "scripts": {
    "build": "node build.mjs",
    "test": "node --test tests/*.test.mjs",
    "lint": "node tools/check-repo.mjs",
    "check": "npm run build && npm run lint && npm test"
  },
  "devDependencies": {
    "ejs": "^3.1.10",
    "esbuild": "^0.28.2"
  }
}
```

### 2.2 `build.mjs` 完整可落盘代码（双产物构建，兼容现有全部导出）

```js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
export const VERSION = `v${String(pkg.version || '0.1.0').replace(/^v/i, '')}`;
export const FRONTEND_VERSION = `v${String(pkg.frontendVersion || '0.1.0-test.1').replace(/^v/i, '')}`;

export const PLOT_ORDER = 1160;
export const UPDATE_ORDER = 99998;
export const FRONTEND_SCRIPT_ID = 'e4a9c2f1-8b3d-4e7a-9c52-1f6d8a4b2e90';

export function worldbookFilename(version = VERSION) {
  return `命定群像助手世界书${String(version ?? '').trim()}.json`;
}

export function frontendScriptFilename(version = FRONTEND_VERSION) {
  return `命定群像助手前端${String(version ?? '').trim()}.json`;
}

function loadEsbuild() {
  if (process.env.ESBUILD_PATH && fs.existsSync(process.env.ESBUILD_PATH)) {
    return require(process.env.ESBUILD_PATH);
  }
  try {
    return require('esbuild');
  } catch {
    /* 继续探测同级回退 */
  }
  const fallbackRoots = [
    path.resolve(__dirname, 'node_modules/.pnpm'),
    path.resolve(__dirname, '../任务助手/node_modules'),
  ];
  for (const root of fallbackRoots) {
    const direct = path.join(root, 'esbuild', 'lib', 'main.js');
    if (fs.existsSync(direct)) return require(direct);
    if (!fs.existsSync(root)) continue;
    const dirs = fs.readdirSync(root).filter((d) => d.startsWith('esbuild@'));
    for (const d of dirs) {
      const candidate = path.join(root, d, 'node_modules', 'esbuild', 'lib', 'main.js');
      if (fs.existsSync(candidate)) return require(candidate);
    }
  }
  throw new Error('未找到 esbuild，请先运行 npm install 或设置环境变量 ESBUILD_PATH');
}

function escapeInlineScript(code) {
  return String(code ?? '').replace(/<\/script/gi, '<\\/script');
}

export function createWorldbookEntry({ uid, comment, order, content }) {
  return {
    uid,
    displayIndex: uid,
    comment,
    disable: false,
    constant: true,
    selective: false,
    key: [],
    selectiveLogic: 0,
    keysecondary: [],
    scanDepth: null,
    vectorized: false,
    position: 4,
    role: 0,
    depth: 1,
    order,
    content,
    useProbability: true,
    probability: 100,
    excludeRecursion: false,
    preventRecursion: true,
    delayUntilRecursion: false,
    sticky: null,
    cooldown: null,
    delay: null,
    addMemo: true,
    matchPersonaDescription: false,
    matchCharacterDescription: false,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: false,
    matchScenario: false,
    matchCreatorNotes: false,
    group: '',
    groupOverride: false,
    groupWeight: 100,
    caseSensitive: null,
    matchWholeWords: null,
    useGroupScoring: null,
    automationId: '',
    ignoreBudget: true,
    outletName: '',
    triggers: [],
    characterFilter: { isExclude: false, names: [], tags: [] },
  };
}

/** 按数字前缀顺序拼装 worldbook/ 分片源码（统一 LF）。 */
export function assembleWorldbookSource(worldbookDir = path.join(__dirname, 'worldbook')) {
  if (!fs.existsSync(worldbookDir)) {
    throw new Error(`未找到世界书源码目录：${worldbookDir}`);
  }
  const files = fs
    .readdirSync(worldbookDir)
    .filter((name) => /^\d{2}-.+\.(?:ejs|js)$/i.test(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!files.length) {
    throw new Error(`世界书源码目录为空：${worldbookDir}`);
  }
  return files
    .map((name) => {
      const raw = fs.readFileSync(path.join(worldbookDir, name), 'utf8').replace(/\r\n/g, '\n');
      return raw.endsWith('\n') ? raw : `${raw}\n`;
    })
    .join('');
}

/** 从单源 EJS 派生双条目标准 SillyTavern 世界书 JSON（剧情引导 1160 + 变量更新 99998）。 */
export function buildWorldbookJson(ejsSource, version = VERSION) {
  const normalized = String(ejsSource ?? '').replace(/\r\n/g, '\n');
  const roleConstRe = /const\s+_eaRole\s*=\s*['"]all['"]\s*;/;
  const roleMetaRe = /\/\/\s*@ea-role\s+all\b/;
  if (!roleConstRe.test(normalized) || !roleMetaRe.test(normalized)) {
    throw new Error("世界书源码缺少角色声明（`// @ea-role all` 与 `const _eaRole = 'all';`）");
  }

  const ver = String(version ?? '').trim();
  const verMetaMatch = normalized.match(/\/\/\s*@ea-version\s+([^\s\r\n]+)/i);
  if (!verMetaMatch) {
    throw new Error('世界书源码缺少版本声明（`// @ea-version vX.Y.Z` 或 `vX.Y.Z-test.N`）');
  }
  const srcVer = verMetaMatch[1].replace(/^v/i, '');
  const targetVer = ver.replace(/^v/i, '');
  if (srcVer !== targetVer) {
    throw new Error(`世界书源码 @ea-version（v${srcVer}）与 package.json（v${targetVer}）不一致`);
  }

  const deriveRole = (role) => {
    const out = normalized
      .replace(roleMetaRe, `// @ea-role ${role}`)
      .replace(roleConstRe, `const _eaRole = '${role}';`);
    if (out === normalized || !out.includes(`// @ea-role ${role}`) || !out.includes(`const _eaRole = '${role}';`)) {
      throw new Error(`派生世界书角色失败：${role}`);
    }
    return out;
  };

  return {
    entries: {
      '0': createWorldbookEntry({
        uid: 0,
        comment: `[mvu_plot]群像助手-剧情引导${ver}`,
        order: PLOT_ORDER,
        content: deriveRole('plot'),
      }),
      '1': createWorldbookEntry({
        uid: 1,
        comment: `[mvu_plot]群像助手-变量更新${ver}`,
        order: UPDATE_ORDER,
        content: deriveRole('update'),
      }),
    },
  };
}

/** 使用 esbuild 编译离线单文件前端 IIFE（内置压缩后的 iframe CSS 与面板脚本）。 */
export function buildFrontendBundle(frontendSrcDir = path.join(__dirname, 'frontend', 'src'), version = FRONTEND_VERSION) {
  if (!fs.existsSync(frontendSrcDir)) {
    throw new Error(`未找到前端源码目录：${frontendSrcDir}`);
  }
  const esbuild = loadEsbuild();
  const cssRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'styles.css')],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
  });
  const panelCss = cssRes.outputFiles[0].text.trim();

  const panelRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'render.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    charset: 'utf8',
  });
  const panelJs = escapeInlineScript(panelRes.outputFiles[0].text.trim());

  const virtualPlugin = {
    name: 'ensemble-assistant-panel-virtual',
    setup(buildApi) {
      buildApi.onResolve({ filter: /^ensemble-assistant:panel$/ }, () => ({
        path: 'ensemble-assistant:panel',
        namespace: 'ea-virtual',
      }));
      buildApi.onLoad({ filter: /.*/, namespace: 'ea-virtual' }, () => ({
        contents:
          `export const PANEL_CSS = ${JSON.stringify(panelCss)};\n` +
          `export const PANEL_JS = ${JSON.stringify(panelJs)};\n`,
        loader: 'js',
      }));
    },
  };

  const runtimeRes = esbuild.buildSync({
    entryPoints: [path.join(frontendSrcDir, 'index.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    charset: 'utf8',
    plugins: [virtualPlugin],
    banner: {
      js:
        `// @ea-frontend-version ${version}\n` +
        '// 命定之诗 · 群像助手独立离线前端（旅团名簿｜直接导入酒馆助手即可，零外网依赖）\n' +
        '// 项目地址：https://github.com/yue-234/ensemble-assistant',
    },
  });

  const code = runtimeRes.outputFiles[0].text.replace(/\r\n/g, '\n');
  if (/<\/script/i.test(code)) {
    throw new Error('前端构建产物包含未转义的 </script> 标签');
  }
  return code;
}

/** 构造可直接导入酒馆助手（TavernHelper / JS-Slash-Runner）的离线标准脚本 JSON。 */
export function buildFrontendScriptJson(
  bundleCode,
  frontendVersion = FRONTEND_VERSION,
  worldbookVersion = VERSION,
) {
  const feVer = String(frontendVersion ?? '').trim();
  const wbName = worldbookFilename(worldbookVersion);
  return {
    type: 'script',
    enabled: true,
    name: `命定群像助手·旅团名簿（${feVer}）`,
    id: FRONTEND_SCRIPT_ID,
    content: String(bundleCode ?? ''),
    info: `命定群像助手离线前端脚本 ${feVer}（旅团名簿｜独立离线单文件，零外网依赖；请配套导入「${wbName}」）。`,
    button: {
      enabled: false,
      buttons: [],
    },
    data: {},
    export_with: {
      data: true,
      button: false,
    },
  };
}

export function build() {
  // 1. 先在内存中完成双产物构建与校验
  const source = assembleWorldbookSource();
  const wbJson = buildWorldbookJson(source, VERSION);
  const outName = worldbookFilename(VERSION);
  const outPath = path.join(__dirname, outName);
  const wbSerialized = `${JSON.stringify(wbJson, null, 2)}\n`;

  const feBundle = buildFrontendBundle();
  const feJson = buildFrontendScriptJson(feBundle, FRONTEND_VERSION, VERSION);
  const feOutName = frontendScriptFilename(FRONTEND_VERSION);
  const feOutPath = path.join(__dirname, feOutName);
  const feSerialized = `${JSON.stringify(feJson, null, 2)}\n`;

  // 2. 校验无误后统一写盘并清理旧产物
  fs.writeFileSync(outPath, wbSerialized, 'utf8');
  fs.writeFileSync(feOutPath, feSerialized, 'utf8');

  for (const ent of fs.readdirSync(__dirname, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (/^命定群像助手世界书.*\.json$/.test(ent.name) && ent.name !== outName) {
      fs.unlinkSync(path.join(__dirname, ent.name));
      console.log(`[build] 已清理旧版本世界书导出：${ent.name}`);
    } else if (/^命定群像助手前端.*\.json$/.test(ent.name) && ent.name !== feOutName) {
      fs.unlinkSync(path.join(__dirname, ent.name));
      console.log(`[build] 已清理旧版本前端导出：${ent.name}`);
    }
  }
  return { outName, outPath, wbJson, feOutName, feOutPath, feJson };
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const a = path.resolve(process.argv[1]);
  const b = path.resolve(__filename);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();

if (isDirectRun) {
  const { outName, feOutName, feJson } = build();
  const kb = (Buffer.byteLength(feJson.content, 'utf8') / 1024).toFixed(1);
  console.log(`[build] 已生成 SillyTavern 世界书：${outName}`);
  console.log(`[build] 已生成酒馆助手离线前端脚本：${feOutName}（内嵌脚本 ${kb} KB）`);
}
```

### 2.3 `tools/check-repo.mjs` 改造锚点

1. **导入扩展**（替换顶部 `from '../build.mjs'`）：
   ```js
   import {
     FRONTEND_SCRIPT_ID,
     FRONTEND_VERSION,
     PLOT_ORDER,
     UPDATE_ORDER,
     VERSION,
     assembleWorldbookSource,
     buildFrontendBundle,
     buildFrontendScriptJson,
     buildWorldbookJson,
     frontendScriptFilename,
     worldbookFilename,
   } from '../build.mjs';
   ```
2. **LF 文本扩展名补齐**（第 18 行）：
   ```js
   const TEXT_EXTS = new Set(['.js', '.mjs', '.ejs', '.json', '.md', '.txt', '.yml', '.yaml', '.css', '.html', '.gitattributes', '.gitignore', 'LICENSE']);
   ```
3. **新增“第 4 节：前端版本号同源、离线脚本 JSON 同步与 Phase B 纯只读防线校验”**（插在 `if (errors.length)` 之前）：
   ```js
   // 4. 前端版本号、离线脚本 JSON 同步、旧产物清理与 Phase B 纯只读静态防线
   if (!/^v\d+\.\d+\.\d+(?:-test\.\d+)?$/.test(FRONTEND_VERSION)) {
     errors.push(`前端版本号格式不符合 SemVer（vX.Y.Z 或 vX.Y.Z-test.N）：${FRONTEND_VERSION}`);
   }
   const feCfgPath = path.join(ROOT, 'frontend', 'src', 'config.js');
   if (!fs.existsSync(feCfgPath)) {
     errors.push('缺少前端配置源码：frontend/src/config.js');
   } else {
     const feCfgText = fs.readFileSync(feCfgPath, 'utf8');
     const m = feCfgText.match(/export\s+const\s+FRONTEND_VERSION\s*=\s*['"](v[^'"]+)['"]/);
     if (!m || m[1] !== FRONTEND_VERSION) {
       errors.push(`frontend/src/config.js 的 FRONTEND_VERSION（${m ? m[1] : '缺失'}）与 package.json.frontendVersion（${FRONTEND_VERSION}）不一致`);
     }
   }

   const feOutName = frontendScriptFilename(FRONTEND_VERSION);
   for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
     if (ent.isFile() && /^命定群像助手前端.*\.json$/.test(ent.name) && ent.name !== feOutName) {
       errors.push(`根目录残留旧版本前端导出（应只保留 ${feOutName}）：${ent.name}`);
     }
   }
   const feOutPath = path.join(ROOT, feOutName);
   if (!fs.existsSync(feOutPath)) {
     errors.push(`缺少前端离线脚本导出产物：${feOutName}（请先运行 npm run build）`);
   } else {
     const expectedFe = `${JSON.stringify(buildFrontendScriptJson(buildFrontendBundle(), FRONTEND_VERSION, VERSION), null, 2)}\n`;
     const actualFe = fs.readFileSync(feOutPath, 'utf8');
     if (actualFe !== expectedFe) {
       errors.push(`前端离线脚本 ${feOutName} 与 frontend/src/* 源码不同步，请重新运行 npm run build`);
     }
     try {
       const parsedFe = JSON.parse(actualFe);
       if (parsedFe.type !== 'script' || parsedFe.id !== FRONTEND_SCRIPT_ID || typeof parsedFe.content !== 'string' || !parsedFe.content) {
         errors.push(`前端离线脚本 ${feOutName} 结构不符合 TavernHelper 标准脚本格式`);
       }
     } catch (err) {
       errors.push(`前端离线脚本 ${feOutName} 不是合法 JSON：${err.message}`);
     }
   }

   // Phase B 静态护栏：禁止在前端源码中出现 Mvu 写回或 __qhSandboxHelper 越界引用或全 body subtree 观察
   const feSrcDir = path.join(ROOT, 'frontend', 'src');
   if (fs.existsSync(feSrcDir)) {
     for (const file of walk(feSrcDir)) {
       const text = fs.readFileSync(file, 'utf8');
       const rel = path.relative(ROOT, file);
       if (/replaceMvuData|updateVariablesWith|insertOrAssignVariables/.test(text)) {
         errors.push(`Phase B 纯只读防线拦截：${rel} 不得包含写回 API 调用`);
       }
       if (/__qhSandboxHelper|quest-helper-studio/.test(text)) {
         errors.push(`隔离防线拦截：${rel} 不得触碰任务助手私有桥或容器 ID`);
       }
       if (/subtree\s*:\s*true/.test(text)) {
         errors.push(`性能防线拦截：${rel} 不得使用 subtree: true 监听`);
       }
     }
   }
   ```
4. **收尾日志更新**（最后一行）：
   ```js
   console.log(`[check-repo] 全部通过（世界书 ${VERSION} / 前端 ${FRONTEND_VERSION} / LF 换行 / 双产物同步 / Phase B 只读防线）`);
   ```

---

## 模块 3：`frontend/src/*` 完整可落盘代码模板

### 3.1 `frontend/src/config.js`

```js
// 群像助手离线前端全局配置、常量与 Phase B 只读动作桩。
// 注意：FRONTEND_VERSION 须与 package.json 的 frontendVersion 保持同源一致。

export const FRONTEND_VERSION = 'v0.1.0-test.1';

export const SANDBOX_BRIDGE_KEY = '__eaSandboxHelper';
export const GLOBAL_APP_KEY = 'EnsembleAssistantApp';
export const FRAME_ID = 'ensemble-assistant-drawer';
export const FRAME_STYLE_ID = 'ensemble-assistant-frame-style';
export const WAND_ITEM_ID = 'ensemble-assistant-wand-item';
export const WAND_STYLE_ID = 'ensemble-assistant-wand-style';
export const BOOKMARK_ID = 'ensemble-assistant-bookmark';
export const BOOKMARK_STYLE_ID = 'ensemble-assistant-bookmark-style';

export const STORAGE_KEYS = Object.freeze({
  THEME: 'ea_ui_theme_v1',
  BOOKMARK: 'ea_bookmark_enabled_v1',
});

/** 与 worldbook/00-header.ejs 严格同步的调度阈值（只读诊断复算用）。 */
export const WB_CFG = Object.freeze({
  maxActive: 7,
  maxSoftActive: 8,
  maxPresentQuota: 2,
  maxAbsentQuota: 5,
  maxExpeditionQuota: 1,
  maxExpeditionQuotaCap: 3,
  mobileCycleDays: 2,
  settledCycleDays: 4,
  expeditionCycleDays: 5,
  mobileCycleTurns: 12,
  settledCycleTurns: 20,
  expeditionCycleTurns: 24,
  mobileRetireStaleDays: 10,
  settledRetireStaleDays: 14,
  contractedRetireStaleDays: 21,
  expeditionRetireStaleDays: 28,
  mobileRetireStaleTurns: 36,
  settledRetireStaleTurns: 50,
  contractedRetireStaleTurns: 75,
  expeditionRetireStaleTurns: 84,
  presentStaleDays: 7,
  retireCooldownDays: 5,
  retireCooldownTurns: 12,
  presentCooldownDays: 7,
  presentCooldownTurns: 20,
  presentCooldownHardDays: 14,
  presentCooldownHardTurns: 54,
  presentTeamGapDays: 2,
  presentTeamGapTurns: 6,
  presentTeamGapHardDays: 5,
  presentTeamGapHardTurns: 24,
  recentMentionWindow: 16,
  storyPendingExpireMsgs: 6,
  storyEncounterMuteMsgs: 20,
  storyAfterglowMsgs: 6,
  storyPostCloseAbsentQuietDays: 14,
  storyMaxSeasons: 3,
  maxImprints: 100,
  minImprintsCap: 10,
  maxImprintsCap: 500,
  rumorCooldownDays: 5,
  rumorCooldownTurns: 4,
  rumorCooldownNoDateTurns: 15,
  maxLockedChars: 2,
  maxBlockedChars: 60,
  maxReserveChars: 2,
  maxManualAdvanceChars: 2,
});

export const UI_LIMITS = Object.freeze({
  IMPRINT_INITIAL_SHOW: 8,
  COOLDOWN_SUMMARY_SHOW: 5,
  BLOCKED_SUMMARY_NAMES: 3,
  ROSTER_PAGE_SIZE: 30,
  CUSTOM_GOAL_MAX_LEN: 20,
});

/**
 * Phase B 严格只读动作桩：统一返回只读提示，不触碰任何 stat_data 写回。
 * Phase C 只需在 index.js 注入真实 commitBridge 替换此工厂，UI 零改动。
 */
export function createReadOnlyActions(notify = () => {}) {
  const deny = (label) => {
    const message = `${label}需等待 Phase C 接入写回，当前为只读手记模式`;
    notify(message);
    return Promise.resolve({ ok: false, readonly: true, message });
  };
  return {
    readonly: true,
    toggleLock: (name, nextLocked) => deny(nextLocked ? `常驻关注「${name}」` : `取消关注「${name}」`),
    toggleManualAdvance: (name, nextActive) => deny(nextActive ? `排入「${name}」下回推进` : `取消「${name}」下回推进`),
    reserveTrack: (name, track) => deny(track === '远征' ? `安排「${name}」踏上远行` : `排入「${name}」日常动向`),
    clearReserve: (name) => deny(`取消「${name}」的候场预约`),
    retireActive: (name) => deny(`让「${name}」暂别当前日程`),
    toggleBlock: (name, nextBlocked) => deny(nextBlocked ? `将「${name}」设为暂不登场` : `恢复「${name}」登场`),
    setExpeditionQuota: (nextQuota) => deny(`调整远行席位至 ${nextQuota} 席`),
    setImprintLimit: (nextLimit) => deny(`调整往日足迹上限至 ${nextLimit} 条`),
    removeImprint: (name) => deny(`拭去「${name}」的往日足迹`),
  };
}
```

### 3.2 `frontend/src/host.js`

```js
// 群像助手只读宿主桥接：爬升同源父窗口、读取 stat_data / chat / 聊天变量与本地 UI 偏好。
// 严格只读，绝不调用写回 API，绝不触碰任务助手私有桥 __qhSandboxHelper。

import { SANDBOX_BRIDGE_KEY } from './config.js';

export function trySafe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function resolveHostWindow(startWindow = typeof window !== 'undefined' ? window : globalThis) {
  if (!startWindow) return globalThis;
  let cur = startWindow;
  while (true) {
    try {
      if (cur.parent && cur.parent !== cur && cur.parent.document) {
        cur = cur.parent;
        continue;
      }
    } catch {
      /* 跨源停在当前可访问最顶层 */
    }
    break;
  }
  return cur;
}

export const parentWindow = typeof window === 'undefined' ? globalThis : resolveHostWindow(window);

function candidateWindows() {
  const ownWindow = typeof window === 'undefined' ? null : window;
  const list = [];
  for (const win of [parentWindow, ownWindow, globalThis]) {
    if (win && !list.includes(win)) list.push(win);
  }
  return list;
}

export function installSandboxHelper(win = parentWindow) {
  if (!win) return;
  trySafe(() => {
    Object.defineProperty(win, SANDBOX_BRIDGE_KEY, {
      value: (name) => (typeof globalThis[name] === 'function' ? globalThis[name] : null),
      configurable: true,
      enumerable: false,
      writable: true,
    });
  });
}

export function removeSandboxHelper(win = parentWindow) {
  if (!win) return;
  trySafe(() => {
    if (Object.prototype.hasOwnProperty.call(win, SANDBOX_BRIDGE_KEY)) {
      delete win[SANDBOX_BRIDGE_KEY];
    }
  });
}

export function helper(name) {
  const own = globalThis[name];
  if (typeof own === 'function') return own;
  for (const win of candidateWindows()) {
    const shared = trySafe(() => win.TavernHelper?.[name], null);
    if (typeof shared === 'function') return shared;
    const bridged = trySafe(() => win[SANDBOX_BRIDGE_KEY]?.(name), null);
    if (typeof bridged === 'function') return bridged;
  }
  return null;
}

export function stContext() {
  let partialCtx = null;
  for (const win of candidateWindows()) {
    const st = trySafe(() => win.SillyTavern, null);
    if (!st) continue;
    const fromFn = trySafe(() => (typeof st.getContext === 'function' ? st.getContext() : null), null);
    if (fromFn && Array.isArray(fromFn.chat)) return fromFn;
    const fallbackChat = trySafe(() => st.chat, null);
    if (Array.isArray(fallbackChat)) {
      if (fromFn && typeof fromFn === 'object') {
        return {
          ...fromFn,
          chat: fallbackChat,
          chatMetadata: fromFn.chatMetadata ?? trySafe(() => st.chatMetadata, undefined),
        };
      }
      return { chat: fallbackChat, chatMetadata: trySafe(() => st.chatMetadata, undefined) };
    }
    if (!partialCtx && fromFn && typeof fromFn === 'object') partialCtx = fromFn;
  }
  return partialCtx;
}

export function readChatArray() {
  const chat = stContext()?.chat;
  return Array.isArray(chat) ? chat : [];
}

export function readChatId() {
  return trySafe(() => {
    const ctx = stContext();
    const id = ctx?.chatId ?? ctx?.chatMetadata?.chat_id ?? '';
    return String(id ?? '').trim();
  }, '');
}

export function readAvatarScopeKey() {
  const getCurChar = helper('getCurrentCharacterName');
  const fromHelper = typeof getCurChar === 'function'
    ? trySafe(() => String(getCurChar() || '').trim(), '')
    : '';
  const fromCtx = fromHelper ? '' : trySafe(() => String(stContext()?.name2 || '').trim(), '');
  return `status:${fromHelper || fromCtx || 'unknown-character'}`;
}

function readLastMessageIdNum() {
  const getLastMessageId = helper('getLastMessageId');
  if (getLastMessageId) {
    const last = trySafe(() => getLastMessageId(), -1);
    if (typeof last === 'number' && Number.isFinite(last) && last >= 0) return last;
  }
  const chat = readChatArray();
  return chat.length > 0 ? chat.length - 1 : -1;
}

/** 只读获取最新有效楼层的完整 stat_data。 */
export function readStat() {
  const chat = stContext()?.chat;
  const lastId = readLastMessageIdNum();
  const getVariables = helper('getVariables');
  if (getVariables) {
    if (lastId >= 0) {
      try {
        const vars = getVariables({ type: 'message', message_id: lastId });
        if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
      } catch {
        /* 退回 chat 扫描 */
      }
    } else if (!Array.isArray(chat)) {
      try {
        const vars = getVariables({ type: 'message', message_id: 'latest' });
        if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
      } catch {
        /* 退回 chat 扫描 */
      }
    }
  }
  if (Array.isArray(chat)) {
    for (let i = chat.length - 1; i >= 0; i -= 1) {
      const msg = chat[i];
      const vars = msg?.variables?.[msg.swipe_id ?? 0];
      if (vars?.stat_data && typeof vars.stat_data === 'object') return vars.stat_data;
    }
  }
  return {};
}

export function readChatScopedVar(varKey, parseFn = (v) => v) {
  const getVars = helper('getVariables');
  if (typeof getVars === 'function') {
    const fromHelper = trySafe(() => {
      const vars = getVars({ type: 'chat' });
      return vars && Object.prototype.hasOwnProperty.call(vars, varKey) ? parseFn(vars[varKey]) : null;
    }, null);
    if (fromHelper !== null && fromHelper !== undefined) return fromHelper;
  }
  const fromMeta = trySafe(() => {
    const metaVars = stContext()?.chatMetadata?.variables;
    return metaVars && Object.prototype.hasOwnProperty.call(metaVars, varKey) ? parseFn(metaVars[varKey]) : null;
  }, null);
  return fromMeta !== null && fromMeta !== undefined ? fromMeta : null;
}

export function readEventHooks() {
  return readChatScopedVar('qa_event_hooks', (raw) => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = trySafe(() => JSON.parse(raw), null);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }
    return typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  });
}

export function readChatStatusVar() {
  return readChatScopedVar('status', (raw) => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const parsed = trySafe(() => JSON.parse(raw), null);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }
    return typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  });
}

export function readStorage(key) {
  for (const win of candidateWindows()) {
    const val = trySafe(() => (win.localStorage ? win.localStorage.getItem(key) || '' : null), null);
    if (val !== null) return val;
  }
  return '';
}

export function writeStorage(key, value) {
  for (const win of candidateWindows()) {
    const wrote = trySafe(() => {
      if (!win.localStorage) return false;
      if (value === null || value === undefined) {
        win.localStorage.removeItem(key);
      } else {
        win.localStorage.setItem(key, String(value));
      }
      return true;
    }, false);
    if (wrote) return;
  }
}

export async function copyToClipboard(text, options = {}) {
  const str = String(text ?? '');
  if (!str) return false;
  if (typeof options.copyFn === 'function') {
    try {
      return Boolean(await options.copyFn(str));
    } catch {
      return false;
    }
  }
  const win = options.win || parentWindow;
  for (const nav of [win?.navigator, globalThis.navigator]) {
    try {
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        await nav.clipboard.writeText(str);
        return true;
      }
    } catch {
      /* 尝试降级 */
    }
  }
  for (const doc of [win?.document, globalThis.document]) {
    try {
      if (!doc || !doc.body || typeof doc.createElement !== 'function' || typeof doc.execCommand !== 'function') {
        continue;
      }
      const ta = doc.createElement('textarea');
      ta.value = str;
      ta.setAttribute?.('readonly', '');
      if (ta.style) {
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
      }
      doc.body.appendChild(ta);
      ta.select?.();
      const copied = Boolean(doc.execCommand('copy'));
      ta.remove?.();
      if (copied) return true;
    } catch {
      /* 尝试下一个 document */
    }
  }
  return false;
}

export function toast(message, kind = 'info') {
  const toastr = globalThis.toastr ?? parentWindow?.toastr;
  const map = { ok: 'success', err: 'error', warn: 'warning' };
  const method = map[kind] || kind;
  if (typeof toastr?.[method] === 'function') {
    toastr[method](message);
    return true;
  }
  if (typeof toastr?.info === 'function') {
    toastr.info(message);
    return true;
  }
  return false;
}

export function isCoarsePointer() {
  return trySafe(() => (
    typeof parentWindow?.matchMedia === 'function'
      && parentWindow.matchMedia('(pointer: coarse)').matches
      && !parentWindow.matchMedia('(any-pointer: fine)').matches
  ), false);
}

export function safeFocus(target) {
  if (!target || typeof target.focus !== 'function') return false;
  try {
    target.focus({ preventScroll: true });
    return true;
  } catch {
    return trySafe(() => {
      target.focus();
      return true;
    }, false);
  }
}
```

### 3.3 `frontend/src/avatar.js`

```js
// 原卡双源批量只读头像联动：
// 1) 第一优先：status-avatar-db IndexedDB avatars 表（单次打开 DB + 单次只读事务批量 get，onupgradeneeded 立即 abort，永不建库不写库，识别 removed）
// 2) 第二优先：同步读取聊天变量 status.externalAvatars.partners（https 非 SVG 校验 + 前缀匹配）
// 3) 兜底：优雅首字圆章；结合 chatEpoch 与 el.isConnected 防止切聊串图。

import { parentWindow, readAvatarScopeKey, readChatId, readChatStatusVar, trySafe } from './host.js';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const PARTNER_NAME_SEP_RE = /[·•・‧･.\s]/;
const PARTNER_NAME_SEP_HEAD_RE = /^[·•・‧･.\s]/;

function isDisallowedSvgUrl(str) {
  let decoded = str.toLowerCase();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return true;
  }
  return decoded.includes('.svg') || decoded.includes('image/svg+xml');
}

export function sanitizeAvatarUrl(raw, { externalOnly = false } = {}) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (!externalOnly && /^data:image\//i.test(s)) {
    return /^data:image\/(png|jpe?g|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon)(?:[;,]|$)/i.test(s) ? s : '';
  }
  try {
    const u = new URL(s);
    const allowedProto = externalOnly
      ? u.protocol === 'https:'
      : (u.protocol === 'https:' || u.protocol === 'http:');
    if (!allowedProto) return '';
    if (isDisallowedSvgUrl(s)) return '';
    return s;
  } catch {
    return '';
  }
}

export function resolvePartnerMapKey(partners, partnerName) {
  if (!partners || typeof partners !== 'object' || Array.isArray(partners)) return '';
  const name = String(partnerName || '').trim();
  if (!name || UNSAFE_KEYS.has(name)) return '';
  if (Object.prototype.hasOwnProperty.call(partners, name)) return name;
  if (name.length < 2 || PARTNER_NAME_SEP_RE.test(name)) return '';
  let matched = '';
  for (const key of Object.keys(partners)) {
    if (!key || UNSAFE_KEYS.has(key)) continue;
    if (key.length <= name.length || !key.startsWith(name)) continue;
    if (!PARTNER_NAME_SEP_HEAD_RE.test(key.slice(name.length, name.length + 1))) continue;
    if (matched) return '';
    matched = key;
  }
  return matched;
}

export function readChatPartnerAvatarFromStatus(statusObj, partnerName) {
  const name = String(partnerName || '').trim();
  if (!name) return '';
  const partners = statusObj?.externalAvatars?.partners;
  const key = resolvePartnerMapKey(partners, name);
  const url = key ? partners[key]?.url : '';
  return sanitizeAvatarUrl(url, { externalOnly: true });
}

/**
 * 单次打开 status-avatar-db + 单次只读事务批量读取多个角色的头像记录。
 * 返回 Map<name, string | null>：
 * - ''：明确 source_type === 'removed'（不再回退外部立绘包）
 * - 非空 URL：合法自定义头像
 * - null：无记录或数据库不可用（可回退外部立绘包）
 */
export function batchReadIdbPartnerAvatars(scopeKey, names, idbOverride = null) {
  const cleanNames = Array.from(new Set(
    (Array.isArray(names) ? names : [])
      .map((n) => String(n || '').trim())
      .filter((n) => n && !UNSAFE_KEYS.has(n)),
  ));
  const emptyResult = new Map(cleanNames.map((n) => [n, null]));
  if (!cleanNames.length) return Promise.resolve(emptyResult);

  const idb = idbOverride
    || trySafe(() => parentWindow?.indexedDB, null)
    || trySafe(() => globalThis.indexedDB, null);
  if (!idb || typeof idb.open !== 'function') return Promise.resolve(emptyResult);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (map) => {
      if (settled) return;
      settled = true;
      resolve(map);
    };
    try {
      const req = idb.open('status-avatar-db');
      req.onupgradeneeded = () => {
        trySafe(() => req.transaction?.abort());
        finish(emptyResult);
      };
      req.onerror = (ev) => {
        trySafe(() => ev?.preventDefault?.());
        finish(emptyResult);
      };
      req.onblocked = () => finish(emptyResult);
      req.onsuccess = () => {
        const db = req.result;
        if (settled) {
          trySafe(() => db?.close());
          return;
        }
        try {
          if (!db || !db.objectStoreNames?.contains('avatars')) {
            trySafe(() => db?.close());
            finish(emptyResult);
            return;
          }
          const resultMap = new Map(cleanNames.map((n) => [n, null]));
          const tx = db.transaction('avatars', 'readonly');
          const store = tx.objectStore('avatars');
          let pending = cleanNames.length;
          const doneOne = () => {
            pending -= 1;
            if (pending <= 0) {
              trySafe(() => db.close());
              finish(resultMap);
            }
          };
          tx.onabort = () => {
            trySafe(() => db.close());
            finish(resultMap);
          };
          tx.onerror = () => {
            trySafe(() => db.close());
            finish(resultMap);
          };
          for (const name of cleanNames) {
            try {
              const getReq = store.get(`${scopeKey}::partner::${name}`);
              getReq.onsuccess = () => {
                const rec = getReq.result;
                if (rec && typeof rec === 'object') {
                  if (rec.source_type === 'removed') {
                    resultMap.set(name, '');
                  } else {
                    resultMap.set(name, sanitizeAvatarUrl(rec.value) || null);
                  }
                }
                doneOne();
              };
              getReq.onerror = () => doneOne();
            } catch {
              doneOne();
            }
          }
        } catch {
          trySafe(() => db?.close());
          finish(emptyResult);
        }
      };
    } catch {
      finish(emptyResult);
    }
  });
}

/** 根据角色名生成首字与低饱和复古底色，用于无头像时的优雅首字圆章。 */
export function buildInitialBadge(name) {
  const clean = String(name || '?').trim();
  const initial = Array.from(clean)[0] || '?';
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  }
  const palette = ['#6d4c3d', '#496354', '#465d73', '#7a4440', '#6b5b3e', '#584c6b'];
  const bg = palette[Math.abs(hash) % palette.length];
  return { initial, bg };
}

/** 创建带聊天级缓存与 chatEpoch 防串图保护的批量只读头像解析器。 */
export function createAvatarResolver({
  getChatId = readChatId,
  getScopeKey = readAvatarScopeKey,
  getStatusObj = readChatStatusVar,
  indexedDB = null,
} = {}) {
  let cacheKey = '';
  let chatEpoch = 0;
  let cache = new Map();

  const ensureContext = () => {
    const cid = String(getChatId?.() || '');
    const sk = String(getScopeKey?.() || 'status:unknown-character');
    const nextKey = `${cid}::${sk}`;
    if (nextKey !== cacheKey) {
      cacheKey = nextKey;
      chatEpoch += 1;
      cache = new Map();
    }
    return { scopeKey: sk, epoch: chatEpoch };
  };

  const getCached = (name) => {
    ensureContext();
    return cache.has(name) ? cache.get(name) : undefined;
  };

  const getEpoch = () => ensureContext().epoch;

  const reset = () => {
    cacheKey = '';
    chatEpoch += 1;
    cache = new Map();
  };

  const resolveBatch = async (names) => {
    const { scopeKey, epoch } = ensureContext();
    const uniqueNames = Array.from(new Set(
      (Array.isArray(names) ? names : [])
        .map((n) => String(n || '').trim())
        .filter((n) => n && !UNSAFE_KEYS.has(n)),
    ));
    const missing = uniqueNames.filter((n) => !cache.has(n));
    if (missing.length > 0) {
      const idbMap = await batchReadIdbPartnerAvatars(scopeKey, missing, indexedDB);
      if (epoch !== chatEpoch) {
        return { epoch, stale: true, urls: new Map() };
      }
      let statusObj = null;
      let statusLoaded = false;
      for (const name of missing) {
        const idbVal = idbMap.get(name);
        if (idbVal === '') {
          cache.set(name, '');
        } else if (idbVal) {
          cache.set(name, idbVal);
        } else {
          if (!statusLoaded) {
            statusObj = getStatusObj?.() || null;
            statusLoaded = true;
          }
          cache.set(name, readChatPartnerAvatarFromStatus(statusObj, name));
        }
      }
    }
    const urls = new Map();
    for (const name of uniqueNames) {
      urls.set(name, cache.get(name) || '');
    }
    return { epoch, stale: epoch !== chatEpoch, urls };
  };

  return {
    getEpoch,
    getCached,
    reset,
    resolveBatch,
  };
}
```

### 3.4 `frontend/src/reader.js`

```js
// 群像助手纯只读状态解析与世界书 v0.3.0-test.1 诊断复算引擎。
// 零 DOM 依赖、零副作用，供前端 render.js 与 Node 单测直接复用。

import { FRONTEND_VERSION, WB_CFG } from './config.js';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MONTH_PREFIX = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const txt = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));

export function isExplicitFalse(v) {
  if (v === false || v === 0) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'false' || s === '0' || s === '否';
  }
  return false;
}

function num(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const cleaned = String(v ?? '').replace(/[,，\s]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (Number.isFinite(n)) return n;
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function firstText(...vals) {
  for (const v of vals) {
    const s = txt(v).trim();
    if (s) return s;
  }
  return '';
}

function parseFiniteNum(raw) {
  const s = txt(raw).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normalizeDay(raw) {
  const s = txt(raw).trim();
  if (!s) return '';
  const ymd = s.match(/^(.*?)(\d+)\s*年.*?(\d{1,2})\s*月.*?(\d{1,2})\s*日/);
  if (ymd) {
    const era = (ymd[1] || '').replace(/[\s-]+$/g, '');
    return `${era}${Number(ymd[2])}年-${Number(ymd[3])}月-${Number(ymd[4])}日`;
  }
  const iso = s.match(/^(.*?)(\d{1,6})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[\sT\-–—,，(（])/);
  if (iso) {
    const prefix = (iso[1] || '').replace(/[\s-]+$/g, '');
    const m = String(Number(iso[3])).padStart(2, '0');
    const d = String(Number(iso[4])).padStart(2, '0');
    return `${prefix}${iso[2]}-${m}-${d}`;
  }
  return '';
}

export function parseEraYmd(raw) {
  const s = txt(raw).trim();
  if (
    !s
    || /(?:^|[^a-zA-Z0-9_])[vV]\d+\.\d+(?:\.\d+)?/.test(s)
    || /(?:^|[^\d])-\s*\d+\s*年/.test(s)
    || /^\s*-\d+[-/.]/.test(s)
  ) return null;
  const norm = normalizeDay(s);
  if (!norm) return null;
  let eraRaw = '';
  let y = 0;
  let mo = 0;
  let d = 0;
  const ymd = norm.match(/^(.*?)(\d+)年-(\d{1,2})月-(\d{1,2})日$/);
  if (ymd) {
    eraRaw = ymd[1] || '';
    y = Number(ymd[2]);
    mo = Number(ymd[3]);
    d = Number(ymd[4]);
  } else {
    const iso = norm.match(/^(.*?)(\d{1,6})-(\d{1,2})-(\d{1,2})$/);
    if (!iso) return null;
    eraRaw = iso[1] || '';
    y = Number(iso[2]);
    mo = Number(iso[3]);
    d = Number(iso[4]);
  }
  if (/(?:^|[^\d])-\s*$/.test(eraRaw)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const era = eraRaw.replace(/[\s\-·•・]+/g, '');
  return { era, y, mo, d, ord: y * 365 + MONTH_PREFIX[mo - 1] + d };
}

export function diffDays(fromRaw, toRaw) {
  const a = parseEraYmd(fromRaw);
  const b = parseEraYmd(toRaw);
  if (!a || !b) return null;
  if (a.era && b.era && a.era !== b.era) return null;
  return b.ord - a.ord;
}

// === 主地名归一化（与 worldbook/25-pool-and-gate.js 同口径） ===
const REGION_SUFFIX_RE = /(?:[境域国洲州陆省邦领郡区]|[东南西北中]部)$/;
const OWNERLESS_LOC_SET = new Set([
  '未知地点', '房间', '屋内', '室内', '室外', '屋外', '路上', '路边', '走廊',
  '门口', '附近', '这里', '那里', '原处', '某处', '外面', '里面', '街上', '街道',
  '大厅', '大堂',
]);
const LOC_POS_SUFFIX_RE = /(?:门口|门外|门前|里面|内部|附近|大厅|大堂|一楼|二楼|三楼|室内|室外|楼上|楼下)$/;

function stripLocPosSuffix(seg) {
  let cur = seg;
  for (let i = 0; i < 3; i += 1) {
    const trimmed = cur.replace(LOC_POS_SUFFIX_RE, '');
    if (trimmed === cur || trimmed.length < 2 || OWNERLESS_LOC_SET.has(trimmed)) break;
    cur = trimmed;
  }
  return cur;
}

export function normalizeMainLoc(rawLoc) {
  const s = txt(rawLoc).trim();
  if (!s || OWNERLESS_LOC_SET.has(s)) return '';
  const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  if (!parts.length || OWNERLESS_LOC_SET.has(parts[0])) return '';
  if (parts.length >= 2 && REGION_SUFFIX_RE.test(parts[0])) {
    if (OWNERLESS_LOC_SET.has(parts[1])) return '';
    if (parts.length >= 3 && REGION_SUFFIX_RE.test(parts[1])) {
      if (OWNERLESS_LOC_SET.has(parts[2])) return '';
      const leaf = stripLocPosSuffix(parts[2]);
      return OWNERLESS_LOC_SET.has(leaf) ? '' : `${parts[0]}·${parts[1]}·${leaf}`;
    }
    const mid = stripLocPosSuffix(parts[1]);
    return OWNERLESS_LOC_SET.has(mid) ? '' : `${parts[0]}·${mid}`;
  }
  const core = stripLocPosSuffix(parts[0]);
  if (OWNERLESS_LOC_SET.has(core)) return '';
  return core.length >= 2 ? core : s;
}

// === 信息隔绝与安全城镇判定（与 worldbook/26-rumor-mail.js 同口径） ===
const RUMOR_HARD_ISOLATED_RE = /(?:卧室|主卧|次卧|客房|套房|房间|浴室|书房|寝室|私室|闺房|地牢|地下城|地城|密室|牢房|监狱|暗牢|监牢|囚室|墓穴|陵寝|地宫|古墓|深渊|禁地|洞窟|洞穴|山洞|矿洞|矿坑|密道|暗道|下水道|地下水渠|地下室|地窖|绝壁|秘境|虚空|异界|神国|梦境|梦界|心象|位面之外|世界之外|遗迹|废墟|荒村|废村|无人区|深海|公海|孤岛|巢穴|魔窟|祭坛|迷宫|(?:意识|精神|私人|专属|随身|折叠|梦境|次元|异|亚)空间)/;
const RUMOR_HUB_LOC_RE = /(?:城|镇|村|港|堡|关|渡|京|都|营地|驿站|前哨站|哨站|哨所|据点|酒馆|旅馆|旅店|客栈|大厅|大堂|集市|市场|广场|公会|行会|商会|学院|修道院|教堂|神殿|码头|街|坊|店|铺|庄园|府邸|宅邸|府|宫|院)/g;
const RUMOR_WILD_LOC_RE = /(?:荒野|荒原|荒漠|沙漠|大漠|戈壁|森林|深林|密林|丛林|树海|林海|雪原|冰原|冰脊|沼泽|沼地|峡谷|山谷|山脉|深山|群山|海域|裂隙|荒郊|郊外|山道|林间|林中|旷野)/g;

function lastRegexMatchEnd(re, text) {
  re.lastIndex = 0;
  let lastEnd = -1;
  let m = re.exec(text);
  while (m) {
    lastEnd = m.index + m[0].length;
    m = re.exec(text);
  }
  return lastEnd;
}

export function isRumorIsolatedLocation(worldLoc) {
  const loc = txt(worldLoc).trim();
  if (!loc || OWNERLESS_LOC_SET.has(loc) || RUMOR_HARD_ISOLATED_RE.test(loc)) return true;
  const parts = loc.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const seg = parts[i];
    const hubEnd = lastRegexMatchEnd(RUMOR_HUB_LOC_RE, seg);
    const wildEnd = lastRegexMatchEnd(RUMOR_WILD_LOC_RE, seg);
    if (hubEnd < 0 && wildEnd < 0) continue;
    return !(hubEnd > wildEnd);
  }
  return true;
}

// === 战斗态判定（与 worldbook/10-adapter.js 同口径） ===
const COMBAT_DURATION_RE = /^(?:直至|直到)?(?:本场)?战斗结束$/;
const COMBAT_PANEL_TOKENS = ['{战前资源推演}', '{资源总结}', '{战况总览}', '{行动顺序}', '{战术动作}', '{攻击行动}'];
const COT_TAG_GROUP = 'think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|recorder_thinking|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考';
const COT_BLOCK_RE = new RegExp(`<(${COT_TAG_GROUP})(?=[\\s>])[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const COT_ORPHAN_CLOSE_RE = new RegExp(`^[\\s\\S]*?<\\/(?:${COT_TAG_GROUP})>\\s*`, 'i');

function stripCombatNoise(raw) {
  let s = txt(raw)
    .replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, ' ')
    .replace(COT_BLOCK_RE, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const trimmed = s.trimStart();
  const m = trimmed.match(COT_ORPHAN_CLOSE_RE);
  if (m) {
    const rest = trimmed.slice(m[0].length);
    if (rest.trim().length >= 20) s = rest;
  }
  return s;
}

function hasCombatStatusEffect(rawStatus) {
  const map = obj(rawStatus);
  for (const [k, v] of Object.entries(map)) {
    if (!k || UNSAFE_KEYS.has(k)) continue;
    const dur = txt(obj(v)['剩余时间']).trim();
    if (dur && COMBAT_DURATION_RE.test(dur)) return true;
  }
  return false;
}

function lastIndexOfAny(text, tokens) {
  let maxIdx = -1;
  for (const t of tokens) {
    const idx = text.lastIndexOf(t);
    if (idx > maxIdx) maxIdx = idx;
  }
  return maxIdx;
}

function isPresentWindowReached(daysElapsed, turnsElapsed, reqDays, reqTurns, hardDays, hardTurns) {
  if (daysElapsed !== null && daysElapsed < 0) return true;
  if (daysElapsed === null && turnsElapsed === null) return true;
  if (daysElapsed !== null && daysElapsed >= hardDays) return true;
  if (turnsElapsed !== null && turnsElapsed >= hardTurns) return true;
  if (daysElapsed !== null && turnsElapsed !== null) {
    return daysElapsed >= reqDays && turnsElapsed >= reqTurns;
  }
  if (daysElapsed !== null) return daysElapsed >= reqDays;
  return turnsElapsed >= reqTurns;
}

/** 格式化文字时间感（零倒计时、零进度条）。 */
export function formatActivityTimeText({ elapsed, turnsElapsed, isClockUnusable }) {
  if (!isClockUnusable && elapsed !== null) {
    if (elapsed === 0) return '今天刚有动静';
    return `约 ${elapsed} 天前有动静`;
  }
  if (turnsElapsed !== null) {
    if (turnsElapsed === 0) return '本轮刚有动静';
    return `约 ${turnsElapsed} 轮前有动静`;
  }
  return '近期曾有动静';
}

/**
 * 纯只读解析当前存档的群像视图模型。
 * @param {{ statData?: object, chat?: Array, eventHooks?: object|null }} input
 */
export function buildEnsembleViewModel({ statData = {}, chat = [], eventHooks = null } = {}) {
  const sd = obj(statData);
  const chatList = Array.isArray(chat) ? chat : [];
  const nonSysMsgs = chatList.filter((m) => m && !m.is_system);
  const nonSysMsgCount = nonSysMsgs.length;
  const hiddenUserMsgCount = chatList.filter((m) => m && m.is_system && m.is_user === true).length;
  const bondProgressMsgCount = nonSysMsgCount + hiddenUserMsgCount * 2;
  const lastNonSysIsAi = nonSysMsgs.length > 0 && nonSysMsgs[nonSysMsgs.length - 1].is_user === false;
  const storyTurnMsgCount = lastNonSysIsAi ? Math.max(0, bondProgressMsgCount - 1) : bondProgressMsgCount;
  const userMsgs = chatList.filter((m) => m && m.is_user === true);
  const turnIndex = userMsgs.length > 0 ? userMsgs.length : Math.floor(nonSysMsgCount / 2);

  let lastUserIdx = -1;
  for (let i = chatList.length - 1; i >= 0; i -= 1) {
    if (chatList[i] && chatList[i].is_user === true) {
      lastUserIdx = i;
      break;
    }
  }

  const world = obj(sd['世界']);
  const currentDay = normalizeDay(world['时间']);
  const worldLoc = txt(world['地点']).trim();
  const evRoot = obj(sd['事件']);
  const mainEventActive = evRoot['开启'] === true && evRoot['结束'] !== true;

  // 1. 读取原卡 /关系列表（严格过滤 _隐藏）
  const relRoot = obj(sd['关系列表']);
  const relMap = Object.create(null);
  const relList = [];
  let relRawTotal = 0;
  let hasPartnerCombatStatus = false;
  for (const [rawName, rawVal] of Object.entries(relRoot)) {
    const name = txt(rawName).trim();
    if (!name || UNSAFE_KEYS.has(name)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    relRawTotal += 1;
    if (rawVal['_隐藏'] === true) continue;
    if (!hasPartnerCombatStatus && rawVal['在场'] === true && hasCombatStatusEffect(rawVal['状态效果'])) {
      hasPartnerCombatStatus = true;
    }
    const idParts = [];
    const rawId = txt(rawVal['身份']).trim();
    const rawJob = txt(rawVal['职业']).trim();
    if (rawId) idParts.push(rawId);
    if (rawJob && rawJob !== rawId) idParts.push(rawJob);
    const rec = {
      name,
      present: rawVal['在场'] === true,
      contracted: rawVal['命定契约'] === true,
      affection: num(rawVal['好感度']),
      identity: idParts.join(' / '),
      upstreamRelease: false,
      muted: false,
      postCloseQuiet: false,
      upstreamReason: '',
      storyLatestArc: null,
      orderIdx: relList.length,
    };
    relMap[name] = rec;
    relList.push(rec);
  }

  // 2. 战斗态判定
  const priorVisibleAi = lastUserIdx >= 0
    ? chatList.slice(0, lastUserIdx).filter((m) => m && !m.is_system && m.is_user === false)
    : (() => {
      const allVisibleAi = nonSysMsgs.filter((m) => m.is_user === false);
      return allVisibleAi.length === 1 ? allVisibleAi : [];
    })();
  const lastPriorAiCombatText = priorVisibleAi.length
    ? stripCombatNoise(priorVisibleAi[priorVisibleAi.length - 1].mes)
    : '';
  const inCombat = (() => {
    const playerObj = obj(sd['主角']);
    if (hasPartnerCombatStatus || hasCombatStatusEffect(playerObj['状态效果'])) return true;
    if (!lastPriorAiCombatText) return false;
    const startIdx = lastIndexOfAny(lastPriorAiCombatText, COMBAT_PANEL_TOKENS);
    const endIdx = lastPriorAiCombatText.lastIndexOf('{战斗结算}');
    return startIdx !== -1 && startIdx > endIdx;
  })();

  // 3. 上游《任务助手》只读礼让复算（对齐 15-upstream-yield.js）
  const resolveUpstreamName = (raw, allowPrefix = false) => {
    const s = txt(raw).trim();
    if (!s || UNSAFE_KEYS.has(s)) return '';
    if (relMap[s]) return s;
    if (!allowPrefix || s.length < 2 || /[·•・‧･.\s/\\\-（()）]/.test(s)) return '';
    let matched = '';
    for (const r of relList) {
      const stripped = r.name.replace(/[（(][^）)]*[）)]/g, ' ').trim();
      const firstSeg = stripped.split(/[·•・‧･.\s/\\-]+/).filter(Boolean)[0] || '';
      if (firstSeg === s) {
        if (matched) return '';
        matched = r.name;
      }
    }
    return matched;
  };
  const parseBondTier = (raw) => {
    if (raw === 100 || raw === '100' || /100|终章|归宿/.test(txt(raw))) return 100;
    if (raw === 50 || raw === '50' || /50|破冰|溯心/.test(txt(raw))) return 50;
    return 0;
  };
  const normStoryStage = (raw) => {
    const s = txt(raw).trim();
    if (/终局|终幕|结局|收束|最终/.test(s)) return '终局';
    if (/变局|转折|深入|二幕|中段/.test(s)) return '变局';
    return '起势';
  };
  const parseStorySeason = (raw) => {
    const n = parseFiniteNum(raw);
    return n !== null && n >= 1 ? Math.min(WB_CFG.storyMaxSeasons, Math.floor(n)) : 1;
  };

  let bondIs100Active = false;
  let storyClimaxQuiet = false;
  let storyHookYield = false;
  const qb = obj(evRoot['任务情报板']);
  const bond = obj(qb['羁绊']);
  const story = obj(qb['剧情']);

  const checkHookYield = (rawHooks) => {
    if (!rawHooks || typeof rawHooks !== 'object' || Array.isArray(rawHooks)) return;
    for (const [rawId, rawCfg] of Object.entries(rawHooks)) {
      const hid = txt(rawId).trim();
      if (!hid || UNSAFE_KEYS.has(hid)) continue;
      if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue;
      if (rawCfg.active !== true) continue;
      if (rawCfg.yieldMainBoard === true) {
        storyHookYield = true;
        return;
      }
      const st = rawCfg.story;
      if (st && typeof st === 'object' && !Array.isArray(st) && st.yield === true) {
        storyHookYield = true;
        return;
      }
    }
  };
  checkHookYield(eventHooks);
  if (!storyHookYield) checkHookYield(qb['事件链配置']);

  const normListToSet = (arr) => {
    const out = new Set();
    if (!Array.isArray(arr)) return out;
    for (const item of arr) {
      const raw = txt(item).trim();
      if (!raw || UNSAFE_KEYS.has(raw)) continue;
      out.add(resolveUpstreamName(raw, true) || raw);
    }
    return out;
  };
  const disabledSet = normListToSet(bond['已关闭']);
  const done100Set = normListToSet(bond['结案100']);
  const retiredSet = normListToSet(bond['已退场']);
  for (const name of retiredSet) {
    if (relMap[name]) {
      relMap[name].upstreamRelease = true;
      relMap[name].muted = true;
      relMap[name].upstreamReason = '专属羁绊已退场';
    }
  }

  const sSettled = obj(story['已结算间章']);
  const settledId = firstText(sSettled['id'], sSettled['编号']);
  const settledUntil = parseFiniteNum(sSettled['至消息数']);
  const latestByHero = Object.create(null);
  const heroSeasonMax = Object.create(null);
  const storyRetiredSet = new Set();
  if (Array.isArray(story['已完结'])) {
    for (const rawItem of story['已完结']) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const heroKey = resolveUpstreamName(firstText(rawItem['主角名'], rawItem['主角']), true);
      if (!heroKey) continue;
      const season = parseStorySeason(rawItem['季数']);
      if (!heroSeasonMax[heroKey] || season > heroSeasonMax[heroKey]) heroSeasonMax[heroKey] = season;
      latestByHero[heroKey] = {
        id: firstText(rawItem['id'], rawItem['编号']),
        title: txt(rawItem['标题']).trim(),
        ending: txt(rawItem['结局']).trim(),
        date: normalizeDay(rawItem['结案日']) || normalizeDay(rawItem['日期']),
        closedMsg: parseFiniteNum(rawItem['结案消息数']),
        season,
      };
    }
    for (const [heroKey, maxS] of Object.entries(heroSeasonMax)) {
      if (maxS >= WB_CFG.storyMaxSeasons) storyRetiredSet.add(heroKey);
    }
  }

  const bondActive = obj(bond['进行中']);
  const bondActRaw = txt(bondActive['角色']).trim();
  const bondActChar = resolveUpstreamName(bondActRaw, true) || bondActRaw;
  const bondActTier = parseBondTier(bondActive['档位']);
  const bondActValid = !!(
    bondActChar
    && bondActTier > 0
    && !UNSAFE_KEYS.has(bondActChar)
    && !disabledSet.has(bondActChar)
    && !retiredSet.has(bondActChar)
    && !(bondActTier === 100 && done100Set.has(bondActChar))
  );
  if (bondActValid) {
    if (relMap[bondActChar]) {
      relMap[bondActChar].muted = true;
      relMap[bondActChar].upstreamReason = bondActTier === 100 ? '正在经历深层羁绊终章' : '正在经历专属羁绊剧情';
    }
    if (bondActTier === 100) bondIs100Active = true;
  } else {
    const bondPending = obj(bond['待开启']);
    const bondPendRaw = txt(bondPending['角色']).trim();
    const bondPendChar = resolveUpstreamName(bondPendRaw, true) || bondPendRaw;
    const bondPendTier = parseBondTier(bondPending['档位']);
    const bondPendValid = !!(
      bondPendChar
      && bondPendTier > 0
      && !UNSAFE_KEYS.has(bondPendChar)
      && !disabledSet.has(bondPendChar)
      && !retiredSet.has(bondPendChar)
      && !(bondPendTier === 100 && done100Set.has(bondPendChar))
    );
    if (bondPendValid) {
      const pendMsg = parseFiniteNum(bondPending['消息数']);
      const expired = pendMsg !== null && bondProgressMsgCount > pendMsg + 2;
      if (!expired && relMap[bondPendChar]) {
        relMap[bondPendChar].muted = true;
        relMap[bondPendChar].upstreamReason = '专属羁绊即将展开';
      }
    }
  }

  const sAct = obj(story['进行中']);
  const sActTitle = txt(sAct['标题']).trim();
  const sActHeroObj = obj(sAct['主角']);
  const sActHeroRaw = firstText(sActHeroObj['姓名'], sActHeroObj['名字'], sAct['主角名']);
  if (sActTitle || sActHeroRaw) {
    const sActHero = resolveUpstreamName(sActHeroRaw, true);
    if (sActHero && relMap[sActHero]) {
      relMap[sActHero].upstreamRelease = true;
      relMap[sActHero].muted = true;
      relMap[sActHero].upstreamReason = sActTitle ? `专属篇章「${sActTitle}」进行中` : '专属篇章进行中';
    }
    if (
      normStoryStage(sAct['阶段']) === '终局'
      && sAct['分道'] !== true
      && !mainEventActive
      && !bondIs100Active
      && !storyHookYield
    ) {
      storyClimaxQuiet = true;
    }
  } else {
    const sPend = obj(story['待开启']);
    const sPendRoleRaw = firstText(sPend['角色名'], sPend['角色']);
    const sPendMsg = parseFiniteNum(sPend['消息数']);
    const sPendExpired = sPendMsg !== null && bondProgressMsgCount > sPendMsg + WB_CFG.storyPendingExpireMsgs;
    if (sPendRoleRaw && !sPendExpired) {
      const sPendRole = resolveUpstreamName(sPendRoleRaw, true);
      if (sPendRole && !storyRetiredSet.has(sPendRole) && relMap[sPendRole]) {
        relMap[sPendRole].muted = true;
        relMap[sPendRole].upstreamReason = '专属篇章即将启幕';
      }
    }
    const sOmen = obj(story['前兆']);
    if (txt(sOmen['标题']).trim() || txt(sOmen['引子']).trim()) {
      const sOmenKind = txt(sOmen['形态']).trim();
      const sOmenHero = resolveUpstreamName(firstText(sOmen['主角名'], sOmen['主角']), true);
      const sOmenAlias = resolveUpstreamName(sOmen['称呼'], false);
      const sOmenLocked = sOmen['锁定'] === true;
      const sOmenWakeMsg = parseFiniteNum(sOmen['续接消息数']);
      const sOmenMsg = parseFiniteNum(sOmen['消息数']);
      const sOmenMute = sOmenKind !== '擦肩'
        || sOmenLocked
        || (sOmenWakeMsg !== null && storyTurnMsgCount <= sOmenWakeMsg + WB_CFG.storyPendingExpireMsgs)
        || (sOmenMsg === null || storyTurnMsgCount <= sOmenMsg + WB_CFG.storyEncounterMuteMsgs);
      if (sOmenMute) {
        if (sOmenHero && !storyRetiredSet.has(sOmenHero) && relMap[sOmenHero]) {
          relMap[sOmenHero].muted = true;
          relMap[sOmenHero].upstreamReason = '专属篇章前兆酝酿中';
        }
        if (sOmenAlias && !storyRetiredSet.has(sOmenAlias) && relMap[sOmenAlias]) {
          relMap[sOmenAlias].muted = true;
          relMap[sOmenAlias].upstreamReason = '专属篇章前兆酝酿中';
        }
      }
    }
  }

  for (const [heroKey, latest] of Object.entries(latestByHero)) {
    const rec = relMap[heroKey];
    if (!rec) continue;
    const hasClosedMsg = latest.closedMsg !== null && latest.closedMsg >= 0;
    const rawMsgDelta = hasClosedMsg ? (storyTurnMsgCount - latest.closedMsg) : null;
    const validMsgDelta = rawMsgDelta !== null && rawMsgDelta >= 0 ? rawMsgDelta : null;
    let inAfterglow = false;
    if (hasClosedMsg) {
      inAfterglow = rawMsgDelta >= 0 && rawMsgDelta < WB_CFG.storyAfterglowMsgs;
    } else if (settledId && latest.id && settledId === latest.id && settledUntil !== null) {
      inAfterglow = storyTurnMsgCount < settledUntil;
    } else {
      inAfterglow = Boolean(latest.date && currentDay && latest.date === currentDay);
    }
    const rawDays = latest.date && currentDay ? diffDays(latest.date, currentDay) : null;
    const validDays = rawDays !== null && rawDays >= 0 ? rawDays : null;
    rec.storyLatestArc = { ...latest, inAfterglow, days: validDays, msgDelta: validMsgDelta };
    rec.postCloseQuiet = rec.present
      ? inAfterglow
      : (inAfterglow
        || (validDays !== null && validDays < WB_CFG.storyPostCloseAbsentQuietDays)
        || (validDays === null && validMsgDelta !== null && validMsgDelta < WB_CFG.recentMentionWindow));
    if (rec.postCloseQuiet && !rec.upstreamReason) {
      rec.upstreamReason = '专属篇章刚落幕，稍作沉淀';
    }
  }

  // 4. 解析 /事件/群像助手 与 /配置（实时过滤删隐角色，不占额）
  const hasRoot = !!(evRoot['群像助手'] && typeof evRoot['群像助手'] === 'object' && !Array.isArray(evRoot['群像助手']));
  const root = hasRoot ? evRoot['群像助手'] : {};
  const activeRaw = obj(root['活跃']);
  const cooldownRaw = obj(root['冷却']);
  const imprintRaw = obj(root['印记']);
  const configRaw = obj(root['配置']);
  const lastRumorRaw = obj(root['上次传闻']);
  const hasLastRumorObj = !!(root['上次传闻'] && typeof root['上次传闻'] === 'object' && !Array.isArray(root['上次传闻']));

  const blockedSet = new Set();
  const blockedList = [];
  if (Array.isArray(configRaw['屏蔽'])) {
    for (const raw of configRaw['屏蔽']) {
      const name = txt(raw).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name)) continue;
      if (relRawTotal > 0 && !relMap[name]) continue;
      blockedSet.add(name);
      blockedList.push(name);
      if (blockedList.length >= WB_CFG.maxBlockedChars) break;
    }
  }

  const lockedSet = new Set();
  const lockedList = [];
  if (Array.isArray(configRaw['锁定'])) {
    for (const raw of configRaw['锁定']) {
      const name = txt(raw).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || lockedSet.has(name)) continue;
      if (relRawTotal > 0 && !relMap[name]) continue;
      lockedSet.add(name);
      lockedList.push(name);
      if (lockedList.length >= WB_CFG.maxLockedChars) break;
    }
  }

  const effExpeditionQuota = (() => {
    const raw = configRaw['远征上限'];
    if (raw === undefined || raw === null || raw === '') return WB_CFG.maxExpeditionQuota;
    const s = txt(raw).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return WB_CFG.maxExpeditionQuota;
    return Math.min(WB_CFG.maxExpeditionQuotaCap, Math.max(1, Math.trunc(Number(s))));
  })();

  const effMaxImprints = (() => {
    const raw = configRaw['印记上限'];
    if (raw === undefined || raw === null || raw === '') return WB_CFG.maxImprints;
    const s = txt(raw).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return WB_CFG.maxImprints;
    return Math.min(WB_CFG.maxImprintsCap, Math.max(WB_CFG.minImprintsCap, Math.trunc(Number(s))));
  })();

  // 5. 解析活跃池（实时隐藏删隐角色）
  const activeMap = Object.create(null);
  const activeEntries = [];
  for (const [rawKey, rawRec] of Object.entries(activeRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    const rel = relMap[name] || null;
    if (relRawTotal > 0 && !rel) continue;
    const rawType = txt(rawRec['类型']).trim();
    const type = rawType === '远征' ? '远征' : (rawType === '流动' ? '流动' : '定居');
    const loc = txt(rawRec['地点']).trim() || (rel?.present ? worldLoc : '未知地点');
    const stageNum = Math.trunc(num(rawRec['阶段']));
    const stage = stageNum > 4 ? 4 : (stageNum < 1 ? 1 : stageNum);
    const goal = txt(rawRec['目标']).trim();
    const status = txt(rawRec['现状']).trim();
    const lastDay = normalizeDay(rawRec['上次推进日']);
    const known = !isExplicitFalse(rawRec['已获知']);
    const elapsed = currentDay && lastDay ? diffDays(lastDay, currentDay) : null;
    const lastTurnText = txt(rawRec['上次推进轮']).trim();
    const parsedLastTurn = /^\d+$/.test(lastTurnText) ? Number(lastTurnText) : null;
    const lastTurn = parsedLastTurn !== null && Number.isSafeInteger(parsedLastTurn) ? parsedLastTurn : null;
    const turnsElapsed = lastTurn !== null && turnIndex >= lastTurn ? (turnIndex - lastTurn) : null;
    const isClockUnusable = elapsed === null || elapsed < 0;
    const entry = {
      name,
      rel,
      present: Boolean(rel?.present),
      contracted: Boolean(rel?.contracted),
      affection: rel ? rel.affection : 0,
      identity: rel ? rel.identity : '',
      muted: Boolean(rel?.muted),
      upstreamRelease: Boolean(rel?.upstreamRelease),
      upstreamReason: rel ? rel.upstreamReason : '',
      blocked: blockedSet.has(name),
      locked: lockedSet.has(name),
      type,
      loc,
      mainLoc: normalizeMainLoc(loc),
      stage,
      goal,
      status,
      lastDay,
      lastTurn,
      elapsed,
      turnsElapsed,
      isClockUnusable,
      known,
      timeText: formatActivityTimeText({ elapsed, turnsElapsed, isClockUnusable }),
      manualAdvance: false,
      sameLocPeers: [],
      orderIdx: rel ? rel.orderIdx : 9999,
    };
    activeMap[name] = entry;
    activeEntries.push(entry);
  }

  // 解析有效手动推进标记（对齐 20-state-core.js）
  const manualAdvanceMap = Object.create(null);
  let manualCount = 0;
  if (configRaw['推进'] && typeof configRaw['推进'] === 'object' && !Array.isArray(configRaw['推进'])) {
    for (const [rawKey, rawTurn] of Object.entries(configRaw['推进'])) {
      const name = txt(rawKey).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || manualAdvanceMap[name] !== undefined) continue;
      const cur = activeMap[name];
      if (!cur || cur.muted || cur.present || cur.stage >= 4) continue;
      const turnText = txt(rawTurn).trim();
      if (!/^\d+$/.test(turnText)) continue;
      const reqTurn = Number(turnText);
      if (!Number.isSafeInteger(reqTurn)) continue;
      if (cur.lastTurn !== null && cur.lastTurn > reqTurn) continue;
      manualAdvanceMap[name] = reqTurn;
      cur.manualAdvance = true;
      manualCount += 1;
      if (manualCount >= WB_CFG.maxManualAdvanceChars) break;
    }
  }

  // 计算离场同地同伴（仅统计未屏蔽、未静音、离场角色）
  const locBuckets = Object.create(null);
  for (const e of activeEntries) {
    if (e.present || e.muted || e.blocked || !e.mainLoc) continue;
    if (!locBuckets[e.mainLoc]) locBuckets[e.mainLoc] = [];
    locBuckets[e.mainLoc].push(e.name);
  }
  for (const e of activeEntries) {
    if (!e.present && !e.muted && !e.blocked && e.mainLoc && locBuckets[e.mainLoc]?.length > 1) {
      e.sameLocPeers = locBuckets[e.mainLoc].filter((n) => n !== e.name);
    }
  }

  // 6. 解析有效休整中（冷却）与在场全队喘息
  const cooldownList = [];
  const cooldownSet = new Set();
  let inPresentTeamGap = false;
  for (const [rawKey, rawRec] of Object.entries(cooldownRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    if (activeMap[name]) continue;
    if (relRawTotal > 0 && (!relMap[name] || relMap[name].upstreamRelease)) continue;
    const cDay = normalizeDay(rawRec['日'] !== undefined ? rawRec['日'] : rawRec['退池日']);
    const cTurnRaw = rawRec['轮'] !== undefined ? rawRec['轮'] : rawRec['退池轮'];
    const cTurnText = txt(cTurnRaw).trim();
    const cTurn = Math.trunc(num(cTurnRaw));
    const hasValidTurn = cTurnText !== '' && Number.isFinite(cTurn) && cTurn > 0;
    const daysElapsed = currentDay && cDay ? diffDays(cDay, currentDay) : null;
    const turnsElapsed = turnIndex > 0 && hasValidTurn && turnIndex >= cTurn ? (turnIndex - cTurn) : null;
    const cdRel = relMap[name];
    let stillCooling = false;
    if (cdRel && cdRel.present) {
      stillCooling = !isPresentWindowReached(
        daysElapsed,
        turnsElapsed,
        WB_CFG.presentCooldownDays,
        WB_CFG.presentCooldownTurns,
        WB_CFG.presentCooldownHardDays,
        WB_CFG.presentCooldownHardTurns,
      );
      if (stillCooling && !blockedSet.has(name) && !isPresentWindowReached(
        daysElapsed,
        turnsElapsed,
        WB_CFG.presentTeamGapDays,
        WB_CFG.presentTeamGapTurns,
        WB_CFG.presentTeamGapHardDays,
        WB_CFG.presentTeamGapHardTurns,
      )) {
        inPresentTeamGap = true;
      }
    } else {
      const expiredByDays = daysElapsed !== null && (daysElapsed >= WB_CFG.retireCooldownDays || daysElapsed < 0);
      const expiredByTurns = turnsElapsed !== null && turnsElapsed >= WB_CFG.retireCooldownTurns;
      const unmeasurable = daysElapsed === null && turnsElapsed === null;
      stillCooling = !(expiredByDays || expiredByTurns || unmeasurable);
    }
    if (stillCooling) {
      cooldownSet.add(name);
      cooldownList.push({
        name,
        present: Boolean(cdRel?.present),
        daysElapsed,
        turnsElapsed,
        note: daysElapsed !== null
          ? (daysElapsed === 0 ? '今日刚休整' : `已休整 ${daysElapsed} 天`)
          : (turnsElapsed !== null ? `已休整 ${turnsElapsed} 轮` : '正在休整'),
      });
    }
  }

  // 7. 解析往日足迹（印记，实时过滤删隐与已回池角色）
  const imprintList = [];
  const imprintMap = Object.create(null);
  for (const [rawKey, rawRec] of Object.entries(imprintRaw)) {
    if (UNSAFE_KEYS.has(rawKey)) continue;
    const name = txt(rawKey).trim();
    if (!name || rawKey !== name || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    const fact = txt(rawRec['事']).trim();
    const direction = txt(rawRec['向']).trim();
    if (!fact && !direction) continue;
    if (activeMap[name]) continue;
    if (relRawTotal > 0 && (!relMap[name] || relMap[name].upstreamRelease)) continue;
    const day = normalizeDay(rawRec['日']);
    const parsed = day ? parseEraYmd(day) : null;
    const item = {
      name,
      fact,
      direction,
      day,
      ord: parsed ? parsed.ord : -Infinity,
      rel: relMap[name] || null,
    };
    imprintMap[name] = item;
    imprintList.push(item);
  }
  imprintList.sort((a, b) => (b.ord - a.ord) || ((a.rel?.orderIdx ?? 9999) - (b.rel?.orderIdx ?? 9999)));

  // 8. 解析有效候场预约（/配置/预约）与常驻关注待续演
  const reserveList = [];
  const reserveMap = Object.create(null);
  if (configRaw['预约'] && typeof configRaw['预约'] === 'object' && !Array.isArray(configRaw['预约'])) {
    for (const [rawKey, rawTrack] of Object.entries(configRaw['预约'])) {
      const name = txt(rawKey).trim();
      const track = txt(rawTrack).trim();
      if (!name || UNSAFE_KEYS.has(name) || blockedSet.has(name) || reserveMap[name]) continue;
      if (track !== '常规' && track !== '远征') continue;
      const rel = relMap[name];
      if (relRawTotal > 0 && !rel) continue;
      if (rel && (rel.muted || rel.upstreamRelease)) continue;
      const cur = activeMap[name];
      if (cur) {
        const alreadyOnTarget = track === '远征' ? cur.type === '远征' : cur.type !== '远征';
        if (alreadyOnTarget) continue;
      }
      const hasImprint = Boolean(imprintMap[name]);
      const waitLeaveForExp = Boolean(rel?.present && track === '远征');
      const hint = waitLeaveForExp
        ? '告别后便会启程'
        : (hasImprint ? '将自然承接往日足迹' : (track === '远征' ? '整装待发，下回踏上远行' : '已排入下回登场'));
      const item = {
        name,
        track,
        present: Boolean(rel?.present),
        hasImprint,
        waitLeaveForExp,
        hint,
      };
      reserveMap[name] = item;
      reserveList.push(item);
      if (reserveList.length >= WB_CFG.maxReserveChars) break;
    }
  }

  const lockedWaitingList = lockedList
    .filter((name) => !activeMap[name] && !reserveMap[name] && relMap[name] && !relMap[name].muted && !relMap[name].upstreamRelease)
    .map((name) => ({
      name,
      present: Boolean(relMap[name]?.present),
      hasImprint: Boolean(imprintMap[name]),
      hint: imprintMap[name] ? '常驻关注 · 将自然承接往日足迹' : '常驻关注 · 有空位时自动续演',
    }));

  // 9. 三组分轨
  const sortGroup = (a, b) => (Number(b.locked) - Number(a.locked))
    || (Number(b.contracted) - Number(a.contracted))
    || (Math.abs(b.affection) - Math.abs(a.affection))
    || (a.orderIdx - b.orderIdx);

  const presentGroup = activeEntries.filter((e) => e.present && e.type !== '远征').sort(sortGroup);
  const absentGroup = activeEntries.filter((e) => !e.present && e.type !== '远征').sort(sortGroup);
  const expeditionGroup = activeEntries.filter((e) => e.type === '远征').sort(sortGroup);

  // 10. 传闻/来信状态复算
  const lastRumorDay = hasLastRumorObj ? normalizeDay(lastRumorRaw['日']) : '';
  const lastRumorTurnText = hasLastRumorObj ? txt(lastRumorRaw['轮']).trim() : '';
  const parsedLastRumorTurn = /^\d+$/.test(lastRumorTurnText) ? Number(lastRumorTurnText) : null;
  const rumorDaysElapsed = currentDay && lastRumorDay ? diffDays(lastRumorDay, currentDay) : null;
  const rumorTurnsElapsed = parsedLastRumorTurn !== null && turnIndex >= parsedLastRumorTurn
    ? (turnIndex - parsedLastRumorTurn)
    : null;
  const rumorClockUnusable = rumorDaysElapsed === null || rumorDaysElapsed < 0;
  const rumorCooldownBlocked = (() => {
    if (!hasLastRumorObj) return false;
    if (rumorClockUnusable) {
      return rumorTurnsElapsed !== null && rumorTurnsElapsed < WB_CFG.rumorCooldownNoDateTurns;
    }
    if (rumorTurnsElapsed === null) return rumorDaysElapsed < WB_CFG.rumorCooldownDays;
    return rumorDaysElapsed < WB_CFG.rumorCooldownDays || rumorTurnsElapsed < WB_CFG.rumorCooldownTurns;
  })();
  const rumorIsolatedLoc = isRumorIsolatedLocation(worldLoc);

  const diagnostics = {
    inCombat,
    storyClimaxQuiet,
    bondIs100Active,
    storyHookYield,
    mainEventActive,
    inPresentTeamGap,
    rumorIsolatedLoc,
    rumorCooldownBlocked,
    rumorDaysElapsed: rumorClockUnusable ? null : rumorDaysElapsed,
    rumorTurnsElapsed,
    worldLoc: worldLoc || '未记录地点',
    currentDay: currentDay || '未记录日期',
    turnIndex,
  };

  // 11. 邀约名册全量列表（排序置顶：在身边 / 已在动向中）
  const roster = relList.map((r) => {
    const active = activeMap[r.name] || null;
    const isBlocked = blockedSet.has(r.name);
    const isLocked = lockedSet.has(r.name);
    const isCooling = cooldownSet.has(r.name);
    const reserve = reserveMap[r.name] || null;
    const isStoryBusy = Boolean(r.upstreamRelease || r.muted || r.postCloseQuiet);
    let statusCode = 'available';
    let statusLabel = '可邀约';
    if (isBlocked) {
      statusCode = 'blocked';
      statusLabel = '暂不登场';
    } else if (isStoryBusy) {
      statusCode = 'story';
      statusLabel = r.upstreamReason || '专属剧情中';
    } else if (active) {
      statusCode = 'active';
      statusLabel = active.type === '远征' ? '正在远行' : (r.present ? '身边同行中' : '各地动向中');
    } else if (isCooling) {
      statusCode = 'cooldown';
      statusLabel = '休整中';
    } else if (r.present) {
      statusCode = 'present';
      statusLabel = '在身边';
    }
    const sortWeight = r.present && !isBlocked && !isStoryBusy
      ? 0
      : (active && !isBlocked ? 1 : (reserve ? 2 : (isStoryBusy ? 4 : (isBlocked ? 5 : 3))));
    return {
      name: r.name,
      present: r.present,
      contracted: r.contracted,
      affection: r.affection,
      identity: r.identity,
      activeTrack: active ? active.type : '',
      locked: isLocked,
      blocked: isBlocked,
      cooling: isCooling,
      hasImprint: Boolean(imprintMap[r.name]),
      reserveTrack: reserve ? reserve.track : '',
      isStoryBusy,
      upstreamReason: r.upstreamReason,
      statusCode,
      statusLabel,
      sortWeight,
      orderIdx: r.orderIdx,
    };
  }).sort((a, b) => (a.sortWeight - b.sortWeight)
    || (Number(b.locked) - Number(a.locked))
    || (Number(b.contracted) - Number(a.contracted))
    || (Math.abs(b.affection) - Math.abs(a.affection))
    || (a.orderIdx - b.orderIdx));

  return {
    meta: {
      frontendVersion: FRONTEND_VERSION,
      hasRoot,
      schemaVersion: hasRoot ? num(root['版本']) : 0,
      currentDay,
      worldLoc,
      turnIndex,
      relTotal: relList.length,
    },
    counts: {
      present: presentGroup.length,
      presentMax: WB_CFG.maxPresentQuota,
      absent: absentGroup.length,
      absentMax: WB_CFG.maxAbsentQuota,
      expedition: expeditionGroup.length,
      expeditionMax: effExpeditionQuota,
      locked: lockedList.length,
      lockedMax: WB_CFG.maxLockedChars,
      imprintCount: imprintList.length,
      imprintMax: effMaxImprints,
      cooldownCount: cooldownList.length,
      blockedCount: blockedList.length,
    },
    groups: {
      present: presentGroup,
      absent: absentGroup,
      expedition: expeditionGroup,
    },
    waiting: {
      reserves: reserveList,
      locked: lockedWaitingList,
    },
    imprints: imprintList,
    cooldowns: cooldownList,
    blockedNames: blockedList,
    diagnostics,
    roster,
  };
}

/**
 * 生成严格白名单脱敏状态摘要（绝不含聊天正文、角色名字、角色目标/现状/背景隐私）。
 */
export function buildSafeDiagnosticSnapshot(vm) {
  const m = vm?.meta || {};
  const c = vm?.counts || {};
  const d = vm?.diagnostics || {};
  return {
    frontendVersion: String(m.frontendVersion || FRONTEND_VERSION),
    schemaVersion: Number(m.schemaVersion || 0),
    hasEnsembleRoot: Boolean(m.hasRoot),
    turnIndex: Number(m.turnIndex || 0),
    hasCurrentDay: Boolean(m.currentDay),
    relVisibleTotal: Number(m.relTotal || 0),
    pool: {
      present: Number(c.present || 0),
      presentMax: Number(c.presentMax || WB_CFG.maxPresentQuota),
      absent: Number(c.absent || 0),
      absentMax: Number(c.absentMax || WB_CFG.maxAbsentQuota),
      expedition: Number(c.expedition || 0),
      expeditionMax: Number(c.expeditionMax || WB_CFG.maxExpeditionQuota),
    },
    config: {
      lockedCount: Number(c.locked || 0),
      blockedCount: Number(c.blockedCount || 0),
      reserveCount: Array.isArray(vm?.waiting?.reserves) ? vm.waiting.reserves.length : 0,
      expeditionQuota: Number(c.expeditionMax || WB_CFG.maxExpeditionQuota),
      imprintLimit: Number(c.imprintMax || WB_CFG.maxImprints),
    },
    archive: {
      imprintCount: Number(c.imprintCount || 0),
      cooldownCount: Number(c.cooldownCount || 0),
    },
    gates: {
      inCombat: Boolean(d.inCombat),
      storyClimaxQuiet: Boolean(d.storyClimaxQuiet),
      bondIs100Active: Boolean(d.bondIs100Active),
      storyHookYield: Boolean(d.storyHookYield),
      mainEventActive: Boolean(d.mainEventActive),
      inPresentTeamGap: Boolean(d.inPresentTeamGap),
      rumorIsolatedLoc: Boolean(d.rumorIsolatedLoc),
      rumorCooldownBlocked: Boolean(d.rumorCooldownBlocked),
      rumorDaysElapsed: d.rumorDaysElapsed ?? null,
      rumorTurnsElapsed: d.rumorTurnsElapsed ?? null,
    },
  };
}
```

### 3.5 `frontend/src/styles.css`

```css
:root {
  --bg-page: #f6eedc;
  --bg-card: #fbf6ea;
  --bg-card-soft: #f0e5ce;
  --bg-header: #321f14;
  --bg-header-btn: rgba(255, 244, 224, 0.11);
  --bg-header-btn-hover: rgba(255, 244, 224, 0.2);
  --border-brass: #b8883c;
  --border-soft: rgba(114, 83, 47, 0.22);
  --text-main: #2e2016;
  --text-sub: #6c5743;
  --text-muted: #8a745c;
  --text-header: #f8eed9;
  --accent-present: #376b4c;
  --accent-absent: #395c78;
  --accent-expedition: #943428;
  --accent-brass: #9e6d24;
  --accent-indigo: #2e597a;
  --fog-bg: rgba(240, 230, 208, 0.78);
  --fog-border: rgba(158, 109, 36, 0.34);
  --shadow-drawer: -8px 0 28px rgba(24, 15, 8, 0.32);
  --shadow-popover: 0 8px 22px rgba(28, 17, 9, 0.24);
  --capsule-bg: rgba(50, 31, 20, 0.94);
  --capsule-text: #f9eed7;
  --scrim: rgba(18, 12, 8, 0.44);
  --radius-card: 10px;
}

[data-theme="dark"] {
  --bg-page: #191614;
  --bg-card: #231e1b;
  --bg-card-soft: #2c2521;
  --bg-header: #251811;
  --bg-header-btn: rgba(245, 224, 186, 0.1);
  --bg-header-btn-hover: rgba(245, 224, 186, 0.18);
  --border-brass: #b8883c;
  --border-soft: rgba(196, 157, 96, 0.2);
  --text-main: #efe5d4;
  --text-sub: #bfb09a;
  --text-muted: #93836e;
  --text-header: #f6ebd4;
  --accent-present: #4b8d66;
  --accent-absent: #5784a8;
  --accent-expedition: #be5143;
  --accent-brass: #d2a152;
  --accent-indigo: #6ea2cc;
  --fog-bg: rgba(34, 29, 25, 0.82);
  --fog-border: rgba(210, 161, 82, 0.32);
  --shadow-drawer: -10px 0 32px rgba(0, 0, 0, 0.56);
  --shadow-popover: 0 10px 26px rgba(0, 0, 0, 0.52);
  --capsule-bg: rgba(45, 34, 26, 0.96);
  --capsule-text: #f6ead2;
  --scrim: rgba(0, 0, 0, 0.56);
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html,
body {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: transparent;
  font-family: "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif;
  color: var(--text-main);
  -webkit-font-smoothing: antialiased;
}

.ea-shell {
  position: fixed;
  inset: 0;
  display: flex;
  justify-content: flex-end;
  align-items: stretch;
  background: var(--scrim);
  opacity: 0;
  transition: opacity 180ms ease;
}

.ea-shell.is-open {
  opacity: 1;
}

.ea-backdrop {
  flex: 1 1 auto;
}

.ea-drawer {
  position: relative;
  width: 400px;
  max-width: 100vw;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
  border-left: 1px solid var(--border-brass);
  box-shadow: var(--shadow-drawer);
  transform: translateX(18px);
  transition: transform 200ms ease;
  overflow: hidden;
}

.ea-shell.is-open .ea-drawer {
  transform: translateX(0);
}

@media (max-width: 640px) {
  .ea-shell {
    flex-direction: column;
    justify-content: flex-end;
  }
  .ea-drawer {
    width: 100%;
    height: 85%;
    max-height: 85dvh;
    border-left: 0;
    border-top: 1.5px solid var(--border-brass);
    border-radius: 16px 16px 0 0;
    transform: translateY(20px);
  }
  .ea-shell.is-open .ea-drawer {
    transform: translateY(0);
  }
}

/* 常驻主顶栏 */
.ea-header {
  flex: 0 0 auto;
  background: var(--bg-header);
  color: var(--text-header);
  border-bottom: 1px solid var(--border-brass);
  padding: 11px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ea-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.ea-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.ea-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.ea-hbtn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(184, 136, 60, 0.45);
  background: var(--bg-header-btn);
  color: var(--text-header);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, border-color 140ms ease;
}

.ea-hbtn:hover {
  background: var(--bg-header-btn-hover);
  border-color: var(--border-brass);
}

.ea-hbtn.is-active {
  background: rgba(184, 136, 60, 0.34);
  border-color: var(--border-brass);
}

.ea-hbtn-icon {
  padding: 0;
  width: 28px;
  justify-content: center;
}

/* 常驻主 Tab */
.ea-tabs {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--bg-card-soft);
  border-bottom: 1px solid var(--border-soft);
}

.ea-tab {
  height: 36px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-sub);
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease, background 140ms ease;
}

.ea-tab:hover {
  color: var(--text-main);
}

.ea-tab.is-active {
  color: var(--text-main);
  border-bottom-color: var(--border-brass);
  background: var(--bg-page);
}

/* 零推挤悬浮微胶囊 */
.ea-capsule-wrap {
  position: absolute;
  top: 94px;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  pointer-events: none;
  z-index: 30;
}

.ea-capsule {
  max-width: 88%;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(184, 136, 60, 0.65);
  background: var(--capsule-bg);
  color: var(--capsule-text);
  font-size: 12px;
  line-height: 1.4;
  text-align: center;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity 180ms ease, transform 180ms ease;
}

.ea-capsule.is-visible {
  opacity: 1;
  transform: translateY(0);
}

/* 主滚动区：滚轮零抖动 */
.ea-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  padding: 12px 10px 24px 12px;
}

.ea-body::-webkit-scrollbar {
  width: 6px;
}

.ea-body::-webkit-scrollbar-thumb {
  background: rgba(158, 109, 36, 0.34);
  border-radius: 999px;
}

.ea-body::-webkit-scrollbar-track {
  background: transparent;
}

/* 顶部概览条 */
.ea-summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 12px;
  border-radius: 8px;
  background: var(--bg-card-soft);
  border: 1px solid var(--border-soft);
  font-size: 12px;
  color: var(--text-sub);
  flex-wrap: wrap;
}

.ea-summary-stats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ea-quota-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.ea-mini-step {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: 1px solid var(--border-soft);
  background: var(--bg-card);
  color: var(--text-main);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.ea-mini-step:hover {
  border-color: var(--border-brass);
}

/* 分组标题 */
.ea-section {
  margin-bottom: 14px;
}

.ea-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding: 0 2px;
}

.ea-sec-title {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--text-sub);
}

.ea-sec-count {
  font-size: 11.5px;
  color: var(--text-muted);
}

/* 角色卡片 */
.ea-card-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ea-card {
  position: relative;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-soft);
  border-left-width: 3px;
  padding: 10px 11px;
  transition: box-shadow 180ms ease, border-color 180ms ease;
}

.ea-card.is-present { border-left-color: var(--accent-present); }
.ea-card.is-absent { border-left-color: var(--accent-absent); }
.ea-card.is-expedition { border-left-color: var(--accent-expedition); }

.ea-card.is-peer-highlight {
  box-shadow: 0 0 0 2px var(--border-brass);
  border-color: var(--border-brass);
}

.ea-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.ea-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1 1 auto;
}

.ea-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  flex: 0 0 34px;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #f8f1e4;
  font-size: 14px;
  font-weight: 700;
  border: 1px solid rgba(184, 136, 60, 0.55);
  background: #6d4c3d;
}

.ea-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ea-person-meta {
  min-width: 0;
  flex: 1 1 auto;
}

.ea-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.ea-name {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ea-sub {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--text-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 卡片右上角清爽 3 钮 */
.ea-card-ops {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
}

.ea-ibtn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-sub);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.ea-ibtn:hover {
  background: var(--bg-card-soft);
  color: var(--text-main);
  border-color: var(--border-soft);
}

.ea-ibtn.is-locked {
  color: var(--accent-brass);
}

.ea-ibtn.is-advancing {
  color: var(--accent-indigo);
  background: rgba(57, 92, 120, 0.14);
  border-color: rgba(57, 92, 120, 0.35);
}

.ea-more-menu {
  position: absolute;
  top: 38px;
  right: 10px;
  min-width: 138px;
  background: var(--bg-card);
  border: 1px solid var(--border-brass);
  border-radius: 8px;
  box-shadow: var(--shadow-popover);
  padding: 4px;
  z-index: 15;
}

.ea-more-item {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--text-main);
  font-family: inherit;
  font-size: 12px;
  text-align: left;
  padding: 6px 8px;
  border-radius: 5px;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.ea-more-item:hover {
  background: var(--bg-card-soft);
}

/* 徽标行（同地徽标与地点） */
.ea-loc-row {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11.5px;
  color: var(--text-sub);
}

.ea-peer-badge {
  border: 1px solid rgba(57, 92, 120, 0.38);
  background: rgba(57, 92, 120, 0.1);
  color: var(--accent-indigo);
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.ea-peer-badge:hover {
  border-color: var(--accent-indigo);
}

/* 正文与亮名遮正文暖雾毛玻璃 */
.ea-content-box {
  position: relative;
  margin-top: 7px;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--bg-card-soft);
  font-size: 12.5px;
  line-height: 1.55;
}

.ea-goal {
  font-weight: 600;
  color: var(--text-main);
}

.ea-status-text {
  margin-top: 3px;
  color: var(--text-sub);
}

.ea-fog-mask {
  position: absolute;
  inset: 0;
  border-radius: 7px;
  border: 1px dashed var(--fog-border);
  background: var(--fog-bg);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--text-sub);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.ea-fog-mask:hover {
  color: var(--text-main);
  border-color: var(--border-brass);
}

.ea-foot-line {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.ea-foot-line.is-advance-hint {
  color: var(--accent-indigo);
  font-weight: 600;
}

/* 虚线候场卡 */
.ea-wait-card {
  border-radius: var(--radius-card);
  border: 1px dashed var(--border-brass);
  background: transparent;
  padding: 8px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ea-wait-text {
  font-size: 12px;
  color: var(--text-sub);
  margin-top: 2px;
}

/* 旅途见闻块 */
.ea-panel-box {
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-soft);
  padding: 10px 12px;
  margin-bottom: 12px;
}

.ea-diag-grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-sub);
}

.ea-diag-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ea-pill {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  border: 1px solid var(--border-soft);
  background: var(--bg-card-soft);
  color: var(--text-sub);
  white-space: nowrap;
}

.ea-pill.is-ok {
  color: var(--accent-present);
  border-color: rgba(55, 107, 76, 0.4);
}

.ea-pill.is-warn {
  color: var(--accent-expedition);
  border-color: rgba(148, 52, 40, 0.4);
}

/* 往日足迹 */
.ea-imprint-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.ea-limit-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-sub);
}

.ea-limit-input {
  width: 56px;
  height: 24px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid var(--border-soft);
  background: var(--bg-page);
  color: var(--text-main);
  font-family: inherit;
  font-size: 12px;
}

.ea-imprint-item {
  padding: 8px 0;
  border-top: 1px solid var(--border-soft);
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.ea-imprint-item:first-child {
  border-top: 0;
  padding-top: 2px;
}

.ea-imprint-body {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
}

.ea-dir-fog {
  display: inline-block;
  margin-top: 3px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px dashed var(--fog-border);
  background: var(--bg-card-soft);
  color: var(--text-muted);
  font-size: 11.5px;
}

/* 通用轻按钮 */
.ea-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--border-soft);
  background: var(--bg-card-soft);
  color: var(--text-main);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}

.ea-btn:hover {
  border-color: var(--border-brass);
}

.ea-btn-link {
  border: 0;
  background: transparent;
  color: var(--accent-brass);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
}

.ea-btn-link:hover {
  text-decoration: underline;
}

/* 邀约名册子视图 */
.ea-roster-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.ea-search {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--border-soft);
  background: var(--bg-card);
  color: var(--text-main);
  font-family: inherit;
  font-size: 12.5px;
  margin-bottom: 8px;
}

.ea-search:focus {
  outline: none;
  border-color: var(--border-brass);
}

.ea-chips {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.ea-chip {
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: var(--bg-card);
  color: var(--text-sub);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.ea-chip.is-active {
  background: var(--bg-header);
  color: var(--text-header);
  border-color: var(--border-brass);
}

.ea-roster-item {
  border-radius: 9px;
  background: var(--bg-card);
  border: 1px solid var(--border-soft);
  padding: 8px 10px;
  margin-bottom: 7px;
}

.ea-roster-item.is-muted {
  opacity: 0.66;
}

.ea-roster-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
}

.ea-roster-expand {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-soft);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ea-roster-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ea-adv-details summary {
  font-size: 11.5px;
  color: var(--text-muted);
  cursor: pointer;
}

.ea-adv-input-row {
  margin-top: 6px;
  display: flex;
  gap: 6px;
}

.ea-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
  font-size: 12.5px;
}

.ea-empty {
  padding: 16px 10px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}

svg.ea-svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  display: block;
}
```

### 3.6 `frontend/src/render.js`

```js
// 群像助手「旅团名簿」iframe 面板渲染与交互控制器。
// 严格只读（所有写操作走 bridge.actions 契约），零彩色 Emoji，全部使用纤细单色内联 SVG。

import { STORAGE_KEYS, UI_LIMITS, createReadOnlyActions } from './config.js';
import { buildInitialBadge } from './avatar.js';
import { buildSafeDiagnosticSnapshot } from './reader.js';

const SVG_ICONS = Object.freeze({
  book: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  plus: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  fog: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9c2.5-1.5 5.5-1.5 8 0s5.5 1.5 8 0"/><path d="M3 15c2.5-1.5 5.5-1.5 8 0s5.5 1.5 8 0"/></svg>',
  eye: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  sun: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
  moon: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  close: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  star: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  starFill: '<svg class="ea-svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  fastForward: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
  more: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>',
  compass: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  leave: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  trash: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  copy: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  back: '<svg class="ea-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg>',
});

function esc(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function mountPanel(win, doc, bridge = {}) {
  const state = {
    opened: false,
    theme: 'light',
    activeTab: 'activity', // 'activity' | 'journal'
    inRoster: false,
    spoilerAll: false,
    revealedSet: new Set(),
    openMenuName: '',
    highlightedNames: new Set(),
    highlightTimer: 0,
    capsuleTimer: 0,
    imprintExpanded: false,
    rosterQuery: '',
    rosterFilter: 'all', // 'all' | 'present' | 'available' | 'cooldown' | 'story' | 'blocked'
    rosterLimit: UI_LIMITS.ROSTER_PAGE_SIZE,
    rosterExpandedName: '',
    searchTimer: 0,
    lastChatId: '',
    vm: null,
  };

  const root = doc.createElement('div');
  root.className = 'ea-shell';
  root.innerHTML = `
    <div class="ea-backdrop" data-action="close"></div>
    <section class="ea-drawer" role="dialog" aria-label="旅团名簿">
      <header class="ea-header">
        <div class="ea-brand">${SVG_ICONS.book}<span class="ea-title">旅团名簿</span></div>
        <div class="ea-header-actions">
          <button type="button" class="ea-hbtn" data-action="toggle-roster">${SVG_ICONS.plus}<span>邀约名册</span></button>
          <button type="button" class="ea-hbtn" data-action="toggle-spoiler" data-role="spoiler-btn">${SVG_ICONS.fog}<span>迷雾</span></button>
          <button type="button" class="ea-hbtn ea-hbtn-icon" data-action="toggle-theme" data-role="theme-btn" title="切换日夜主题">${SVG_ICONS.moon}</button>
          <button type="button" class="ea-hbtn ea-hbtn-icon" data-action="close" title="收起名簿">${SVG_ICONS.close}</button>
        </div>
      </header>
      <nav class="ea-tabs" role="tablist">
        <button type="button" class="ea-tab is-active" data-tab="activity">旅伴动向</button>
        <button type="button" class="ea-tab" data-tab="journal">旅途见闻</button>
      </nav>
      <div class="ea-capsule-wrap"><div class="ea-capsule" data-role="capsule" aria-live="polite"></div></div>
      <main class="ea-body" data-role="body"></main>
    </section>
  `;
  doc.body.appendChild(root);

  const bodyEl = root.querySelector('[data-role="body"]');
  const capsuleEl = root.querySelector('[data-role="capsule"]');
  const spoilerBtn = root.querySelector('[data-role="spoiler-btn"]');
  const themeBtn = root.querySelector('[data-role="theme-btn"]');
  const rosterBtn = root.querySelector('[data-action="toggle-roster"]');

  const showCapsule = (text) => {
    if (!capsuleEl) return;
    capsuleEl.textContent = String(text || '');
    capsuleEl.classList.add('is-visible');
    if (state.capsuleTimer) win.clearTimeout(state.capsuleTimer);
    state.capsuleTimer = win.setTimeout(() => {
      capsuleEl.classList.remove('is-visible');
      state.capsuleTimer = 0;
    }, 2000);
  };

  const getActions = () => (typeof bridge.getActions === 'function' ? bridge.getActions(showCapsule) : createReadOnlyActions(showCapsule));

  const applyTheme = (nextTheme) => {
    state.theme = nextTheme === 'dark' ? 'dark' : 'light';
    doc.documentElement.setAttribute('data-theme', state.theme);
    if (themeBtn) {
      themeBtn.innerHTML = state.theme === 'dark' ? SVG_ICONS.sun : SVG_ICONS.moon;
    }
  };

  const syncHeaderUi = () => {
    if (spoilerBtn) {
      spoilerBtn.classList.toggle('is-active', state.spoilerAll);
      spoilerBtn.innerHTML = state.spoilerAll
        ? `${SVG_ICONS.eye}<span>全览</span>`
        : `${SVG_ICONS.fog}<span>迷雾</span>`;
    }
    if (rosterBtn) {
      rosterBtn.classList.toggle('is-active', state.inRoster);
    }
    root.querySelectorAll('.ea-tab').forEach((btn) => {
      const tab = btn.getAttribute('data-tab');
      btn.classList.toggle('is-active', !state.inRoster && tab === state.activeTab);
    });
  };

  const renderAvatarHtml = (name) => {
    const badge = buildInitialBadge(name);
    const cached = bridge.avatarResolver?.getCached?.(name);
    const imgHtml = cached
      ? `<img src="${esc(cached)}" alt="" loading="lazy" data-avatar-img="1">`
      : `<span>${esc(badge.initial)}</span>`;
    return `<span class="ea-avatar" style="background:${badge.bg}" data-avatar-name="${esc(name)}" data-avatar-initial="${esc(badge.initial)}">${imgHtml}</span>`;
  };

  const hydrateAvatars = (names) => {
    const resolver = bridge.avatarResolver;
    if (!resolver || !names.length) return;
    const reqEpoch = resolver.getEpoch();
    void resolver.resolveBatch(names).then(({ epoch, stale, urls }) => {
      if (stale || epoch !== resolver.getEpoch() || epoch !== reqEpoch) return;
      const nodes = bodyEl.querySelectorAll('[data-avatar-name]');
      nodes.forEach((el) => {
        if (!el.isConnected) return;
        const name = el.getAttribute('data-avatar-name') || '';
        const url = urls.get(name);
        if (!url) return;
        if (el.querySelector('img')?.getAttribute('src') === url) return;
        const img = doc.createElement('img');
        img.src = url;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          if (!el.isConnected) return;
          el.textContent = el.getAttribute('data-avatar-initial') || '?';
        }, { once: true });
        el.innerHTML = '';
        el.appendChild(img);
      });
    });
  };

  const renderActivityCard = (e, groupClass) => {
    const subParts = [];
    if (e.identity) subParts.push(e.identity);
    subParts.push(`好感 ${e.affection}`);
    if (e.contracted) subParts.push('命定契约');
    const isFogged = !e.known && !state.spoilerAll && !state.revealedSet.has(e.name);
    const isHighlighted = state.highlightedNames.has(e.name);
    const isMenuOpen = state.openMenuName === e.name;
    const switchLabel = e.type === '远征' ? '改派日常动向' : '改派独自远行';
    const peerBadge = e.sameLocPeers.length > 0
      ? `<button type="button" class="ea-peer-badge" data-action="highlight-peers" data-peers="${esc(e.sameLocPeers.join('|'))}">同在${esc(e.mainLoc)}·${e.sameLocPeers.length + 1}人</button>`
      : '';
    const footHtml = e.manualAdvance
      ? '<div class="ea-foot-line is-advance-hint"><span>✦ 已排入下回推进</span></div>'
      : `<div class="ea-foot-line"><span>${esc(e.timeText)}</span><span>${e.known ? '已悉近况' : (isFogged ? '尚在迷雾中' : '已临时掀开')}</span></div>`;

    return `
      <article class="ea-card ${groupClass}${isHighlighted ? ' is-peer-highlight' : ''}" data-char-card="${esc(e.name)}">
        <div class="ea-card-top">
          <div class="ea-person">
            ${renderAvatarHtml(e.name)}
            <div class="ea-person-meta">
              <div class="ea-name-row"><span class="ea-name">${esc(e.name)}</span></div>
              <div class="ea-sub">${esc(subParts.join(' · '))}</div>
            </div>
          </div>
          <div class="ea-card-ops">
            <button type="button" class="ea-ibtn${e.locked ? ' is-locked' : ''}" data-action="toggle-lock" data-name="${esc(e.name)}" data-locked="${e.locked ? '1' : '0'}" title="${e.locked ? '取消常驻关注' : '常驻关注（最多 2 人）'}">${e.locked ? SVG_ICONS.starFill : SVG_ICONS.star}</button>
            <button type="button" class="ea-ibtn${e.manualAdvance ? ' is-advancing' : ''}" data-action="toggle-advance" data-name="${esc(e.name)}" data-adv="${e.manualAdvance ? '1' : '0'}" title="${e.present ? '在场同行者随对话自然同步' : '排入下回推进'}">${SVG_ICONS.fastForward}</button>
            <button type="button" class="ea-ibtn" data-action="toggle-more" data-name="${esc(e.name)}" title="更多行程操作">${SVG_ICONS.more}</button>
          </div>
        </div>
        ${isMenuOpen ? `
          <div class="ea-more-menu" role="menu">
            <button type="button" class="ea-more-item" data-action="switch-track" data-name="${esc(e.name)}" data-target="${e.type === '远征' ? '常规' : '远征'}">${SVG_ICONS.compass}<span>${switchLabel}</span></button>
            <button type="button" class="ea-more-item" data-action="retire-active" data-name="${esc(e.name)}">${SVG_ICONS.leave}<span>暂别当前日程</span></button>
          </div>
        ` : ''}
        <div class="ea-loc-row">
          <span>${esc(e.loc)}</span>
          ${peerBadge}
        </div>
        <div class="ea-content-box">
          <div class="ea-goal">${esc(e.goal || '正在整理近况')}</div>
          ${e.status ? `<div class="ea-status-text">${esc(e.status)}</div>` : ''}
          ${isFogged ? `<div class="ea-fog-mask" data-action="reveal-fog" data-name="${esc(e.name)}">${SVG_ICONS.fog}<span>轻触掀开近况迷雾</span></div>` : ''}
        </div>
        ${footHtml}
      </article>
    `;
  };

  const renderActivityTab = (vm, avatarNames) => {
    const c = vm.counts;
    const renderGroup = (title, items, cls, emptyText) => {
      items.forEach((e) => avatarNames.push(e.name));
      return `
        <section class="ea-section">
          <div class="ea-sec-head">
            <span class="ea-sec-title">${title}</span>
            <span class="ea-sec-count">${items.length} 位</span>
          </div>
          <div class="ea-card-list">
            ${items.length ? items.map((e) => renderActivityCard(e, cls)).join('') : `<div class="ea-empty">${emptyText}</div>`}
          </div>
        </section>
      `;
    };

    const waitItems = [];
    vm.waiting.reserves.forEach((r) => {
      avatarNames.push(r.name);
      waitItems.push(`
        <div class="ea-wait-card">
          <div class="ea-person">
            ${renderAvatarHtml(r.name)}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(r.name)} · ${r.track === '远征' ? '即将远行' : '下回登场'}</div>
              <div class="ea-wait-text">${esc(r.hint)}</div>
            </div>
          </div>
          <button type="button" class="ea-btn-link" data-action="clear-reserve" data-name="${esc(r.name)}">取消</button>
        </div>
      `);
    });
    vm.waiting.locked.forEach((l) => {
      avatarNames.push(l.name);
      waitItems.push(`
        <div class="ea-wait-card">
          <div class="ea-person">
            ${renderAvatarHtml(l.name)}
            <div class="ea-person-meta">
              <div class="ea-name">${esc(l.name)} · 常驻关注候场</div>
              <div class="ea-wait-text">${esc(l.hint)}</div>
            </div>
          </div>
        </div>
      `);
    });

    return `
      <div class="ea-summary-bar">
        <div class="ea-summary-stats">
          <span>身边 ${c.present}/${c.presentMax}</span>
          <span>·</span>
          <span>各地 ${c.absent}/${c.absentMax}</span>
          <span>·</span>
          <span>关注 ${c.locked}/${c.lockedMax}</span>
        </div>
        <div class="ea-quota-ctrl">
          <span>远行 ${c.expedition}/${c.expeditionMax}</span>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="-1" aria-label="减少远行席位">−</button>
          <button type="button" class="ea-mini-step" data-action="step-exp" data-delta="1" aria-label="增加远行席位">+</button>
        </div>
      </div>
      ${renderGroup('身边的同行者', vm.groups.present, 'is-present', '此刻身边暂未记录同行者的独立日程')}
      ${renderGroup('散落各地的熟人', vm.groups.absent, 'is-absent', '各地熟人暂未传出新的动静')}
      ${renderGroup('独自踏上远行的冒险者', vm.groups.expedition, 'is-expedition', '当前暂无独自远行的冒险者')}
      ${waitItems.length ? `
        <section class="ea-section">
          <div class="ea-sec-head"><span class="ea-sec-title">候场与待续演</span><span class="ea-sec-count">${waitItems.length} 位</span></div>
          <div class="ea-card-list">${waitItems.join('')}</div>
        </section>
      ` : ''}
    `;
  };

  const renderJournalTab = (vm, avatarNames) => {
    const d = vm.diagnostics;
    const c = vm.counts;
    const diagRows = [
      ['当前据点与来信', d.rumorIsolatedLoc ? `${d.worldLoc}（信息隔绝）` : `${d.worldLoc}（可收远方来信）`, !d.rumorIsolatedLoc],
      ['上次传闻间隔', d.rumorDaysElapsed !== null ? `已过 ${d.rumorDaysElapsed} 天${d.rumorTurnsElapsed !== null ? ` / ${d.rumorTurnsElapsed} 轮` : ''}` : (d.rumorTurnsElapsed !== null ? `已过 ${d.rumorTurnsElapsed} 轮` : '尚无传闻记录'), !d.rumorCooldownBlocked],
      ['战斗静默状态', d.inCombat ? '交战中，手记保持静默' : '非战斗状态', !d.inCombat],
      ['主线与专属礼让', (d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield) ? '正值重要篇章，暂缓新入池' : '行程自由，正常流转', !(d.storyClimaxQuiet || d.bondIs100Active || d.mainEventActive || d.storyHookYield)],
      ['身边同行喘息期', d.inPresentTeamGap ? '刚完成同行日程，稍作喘息' : '可自然开启新日程', !d.inPresentTeamGap],
    ];

    const visibleImprints = state.imprintExpanded
      ? vm.imprints
      : vm.imprints.slice(0, UI_LIMITS.IMPRINT_INITIAL_SHOW);
    visibleImprints.forEach((imp) => avatarNames.push(imp.name));

    const visibleCooldowns = vm.cooldowns.slice(0, UI_LIMITS.COOLDOWN_SUMMARY_SHOW);
    const blockedPreview = vm.blockedNames.slice(0, UI_LIMITS.BLOCKED_SUMMARY_NAMES);
    const bookmarkOn = bridge.getBookmarkEnabled?.() === true;

    return `
      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">当前旅途状态</span><span class="ea-sec-count">第 ${d.turnIndex} 轮 · ${esc(d.currentDay)}</span></div>
        <div class="ea-diag-grid">
          ${diagRows.map(([k, v, ok]) => `
            <div class="ea-diag-row">
              <span>${esc(k)}</span>
              <span class="ea-pill ${ok ? 'is-ok' : 'is-warn'}">${esc(v)}</span>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-imprint-head">
          <span class="ea-sec-title">往日足迹（${c.imprintCount}/${c.imprintMax}）</span>
          <div class="ea-limit-ctrl">
            <label for="ea-imprint-cap">上限</label>
            <input id="ea-imprint-cap" class="ea-limit-input" type="number" min="10" max="500" value="${c.imprintMax}" data-role="imprint-limit-input">
            <button type="button" class="ea-btn-link" data-action="save-imprint-limit">保存</button>
          </div>
        </div>
        ${visibleImprints.length ? visibleImprints.map((imp) => `
          <div class="ea-imprint-item">
            ${renderAvatarHtml(imp.name)}
            <div class="ea-imprint-body">
              <div class="ea-name-row">
                <strong class="ea-name">${esc(imp.name)}</strong>
                <span class="ea-sec-count">${esc(imp.day || '往日')}</span>
              </div>
              <div>${esc(imp.fact || '留下了一段旅途余韵')}</div>
              ${imp.direction ? (state.spoilerAll
                ? `<div class="ea-status-text">后续方向：${esc(imp.direction)}</div>`
                : '<span class="ea-dir-fog">后续方向隐藏于迷雾中（切至全览可见）</span>') : ''}
            </div>
            <button type="button" class="ea-ibtn" data-action="remove-imprint" data-name="${esc(imp.name)}" title="拭去此条足迹">${SVG_ICONS.trash}</button>
          </div>
        `).join('') : '<div class="ea-empty">尚无留存的往日足迹</div>'}
        ${vm.imprints.length > UI_LIMITS.IMPRINT_INITIAL_SHOW ? `
          <div style="text-align:center;margin-top:6px;">
            <button type="button" class="ea-btn-link" data-action="toggle-imprint-expand">${state.imprintExpanded ? '收起多余足迹' : `展开其余 ${vm.imprints.length - UI_LIMITS.IMPRINT_INITIAL_SHOW} 条足迹`}</button>
          </div>
        ` : ''}
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head">
          <span class="ea-sec-title">休整中（${c.cooldownCount} 位）</span>
          ${c.cooldownCount > UI_LIMITS.COOLDOWN_SUMMARY_SHOW ? `<button type="button" class="ea-btn-link" data-action="jump-roster" data-filter="cooldown">查看全部 ${c.cooldownCount} 位</button>` : ''}
        </div>
        ${visibleCooldowns.length ? visibleCooldowns.map((cd) => `
          <div class="ea-diag-row" style="padding:3px 0;font-size:12px;">
            <span>${esc(cd.name)}</span>
            <span class="ea-sec-count">${esc(cd.note)}</span>
          </div>
        `).join('') : '<div class="ea-empty" style="padding:8px 0;">目前没有正在休整的旅伴</div>'}

        <div class="ea-sec-head" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-soft);">
          <span class="ea-sec-title">暂不登场（${c.blockedCount} 人）</span>
          <button type="button" class="ea-btn-link" data-action="jump-roster" data-filter="blocked">管理名单</button>
        </div>
        <div style="font-size:12px;color:var(--text-sub);">
          ${blockedPreview.length
            ? `${esc(blockedPreview.join('、'))}${c.blockedCount > blockedPreview.length ? ` 等共 ${c.blockedCount} 人` : ''}`
            : '当前未设置暂不登场名单'}
        </div>
      </section>

      <section class="ea-panel-box">
        <div class="ea-sec-head"><span class="ea-sec-title">便携设置与诊断</span><span class="ea-sec-count">${esc(vm.meta.frontendVersion)}</span></div>
        <label class="ea-setting-row">
          <span>在屏幕右侧显示贴边小书签入口</span>
          <input type="checkbox" data-action="toggle-bookmark" ${bookmarkOn ? 'checked' : ''}>
        </label>
        <div class="ea-setting-row">
          <span>脱敏状态摘要（不含剧情正文与隐私）</span>
          <button type="button" class="ea-btn" data-action="copy-diag">${SVG_ICONS.copy}<span>复制摘要</span></button>
        </div>
      </section>
    `;
  };

  const renderRosterView = (vm, avatarNames) => {
    const q = state.rosterQuery.trim().toLowerCase();
    const filtered = vm.roster.filter((item) => {
      if (state.rosterFilter !== 'all') {
        if (state.rosterFilter === 'present' && !item.present) return false;
        if (state.rosterFilter === 'available' && item.statusCode !== 'available' && item.statusCode !== 'present') return false;
        if (state.rosterFilter === 'cooldown' && !item.cooling) return false;
        if (state.rosterFilter === 'story' && !item.isStoryBusy) return false;
        if (state.rosterFilter === 'blocked' && !item.blocked) return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.identity.toLowerCase().includes(q);
    });
    const slice = filtered.slice(0, state.rosterLimit);
    slice.forEach((item) => avatarNames.push(item.name));
    const remaining = Math.max(0, filtered.length - slice.length);
    const backLabel = state.activeTab === 'journal' ? '返回旅途见闻' : '返回旅伴动向';
    const chips = [
      ['all', '全部'],
      ['present', '在身边'],
      ['available', '可邀约'],
      ['cooldown', '休整中'],
      ['story', '专属剧情中'],
      ['blocked', '暂不登场'],
    ];

    return `
      <div class="ea-roster-top">
        <button type="button" class="ea-btn" data-action="exit-roster">${SVG_ICONS.back}<span>${backLabel}</span></button>
        <span class="ea-sec-count">共 ${filtered.length} 位熟人</span>
      </div>
      <input type="search" class="ea-search" data-role="roster-search" placeholder="搜索名字或身份…" value="${esc(state.rosterQuery)}">
      <div class="ea-chips">
        ${chips.map(([code, label]) => `<button type="button" class="ea-chip${state.rosterFilter === code ? ' is-active' : ''}" data-action="roster-filter" data-filter="${code}">${label}</button>`).join('')}
      </div>
      ${slice.length ? slice.map((item) => {
        const expanded = state.rosterExpandedName === item.name;
        return `
          <div class="ea-roster-item${item.isStoryBusy || item.blocked ? ' is-muted' : ''}">
            <div class="ea-roster-row" data-action="toggle-roster-item" data-name="${esc(item.name)}">
              <div class="ea-person">
                ${renderAvatarHtml(item.name)}
                <div class="ea-person-meta">
                  <div class="ea-name">${esc(item.name)}</div>
                  <div class="ea-sub">${esc([item.identity, `好感 ${item.affection}`, item.contracted ? '命定契约' : ''].filter(Boolean).join(' · '))}</div>
                </div>
              </div>
              <span class="ea-pill">${esc(item.statusLabel)}</span>
            </div>
            ${expanded ? `
              <div class="ea-roster-expand">
                ${item.isStoryBusy ? `<div class="ea-wait-text">当前礼让：${esc(item.upstreamReason || '专属剧情进行中')}</div>` : ''}
                <div class="ea-roster-btns">
                  <button type="button" class="ea-btn" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="常规">排入日常</button>
                  <button type="button" class="ea-btn" data-action="roster-reserve" data-name="${esc(item.name)}" data-track="远征">安排远行</button>
                  <button type="button" class="ea-btn" data-action="toggle-lock" data-name="${esc(item.name)}" data-locked="${item.locked ? '1' : '0'}">${item.locked ? '取消关注' : '常驻关注'}</button>
                  <button type="button" class="ea-btn" data-action="toggle-block" data-name="${esc(item.name)}" data-blocked="${item.blocked ? '1' : '0'}">${item.blocked ? '恢复登场' : '暂不登场'}</button>
                </div>
                <details class="ea-adv-details">
                  <summary>高级项：自定义近况目标（≤20 字）</summary>
                  <div class="ea-adv-input-row">
                    <input type="text" class="ea-search" style="margin:0;height:28px;" maxlength="${UI_LIMITS.CUSTOM_GOAL_MAX_LEN}" placeholder="输入期望的近期目标…" data-role="custom-goal-${esc(item.name)}">
                    <button type="button" class="ea-btn" data-action="roster-custom-goal" data-name="${esc(item.name)}">排入</button>
                  </div>
                </details>
              </div>
            ` : ''}
          </div>
        `;
      }).join('') : '<div class="ea-empty">名册中没有符合条件的熟人</div>'}
      ${remaining > 0 ? `
        <div style="text-align:center;margin-top:8px;">
          <button type="button" class="ea-btn" data-action="roster-more">加载更多（剩余 ${remaining} 人）</button>
        </div>
      ` : ''}
    `;
  };

  const render = () => {
    if (!state.vm) return;
    syncHeaderUi();
    const avatarNames = [];
    bodyEl.innerHTML = state.inRoster
      ? renderRosterView(state.vm, avatarNames)
      : (state.activeTab === 'journal'
        ? renderJournalTab(state.vm, avatarNames)
        : renderActivityTab(state.vm, avatarNames));
    hydrateAvatars(avatarNames);
  };

  const refresh = () => {
    const chatId = String(bridge.getChatId?.() || '');
    if (chatId !== state.lastChatId) {
      state.lastChatId = chatId;
      state.revealedSet.clear();
      state.openMenuName = '';
      state.rosterExpandedName = '';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
    }
    state.vm = bridge.readViewModel?.() || null;
    if (state.opened && state.vm) render();
  };

  root.addEventListener('click', (ev) => {
    const target = ev.target?.closest?.('[data-action], [data-tab]');
    if (!target) {
      if (state.openMenuName) {
        state.openMenuName = '';
        render();
      }
      return;
    }
    const tab = target.getAttribute('data-tab');
    if (tab) {
      state.activeTab = tab;
      state.inRoster = false;
      state.openMenuName = '';
      render();
      return;
    }
    const action = target.getAttribute('data-action');
    const name = target.getAttribute('data-name') || '';
    const actions = getActions();

    if (action === 'close') {
      bridge.onClose?.();
      return;
    }
    if (action === 'toggle-roster') {
      state.inRoster = !state.inRoster;
      state.openMenuName = '';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      return;
    }
    if (action === 'exit-roster') {
      state.inRoster = false;
      render();
      return;
    }
    if (action === 'toggle-spoiler') {
      state.spoilerAll = !state.spoilerAll;
      showCapsule(state.spoilerAll ? '已切换至全览视角' : '已恢复迷雾视角');
      render();
      return;
    }
    if (action === 'toggle-theme') {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      bridge.writeStorage?.(STORAGE_KEYS.THEME, next);
      return;
    }
    if (action === 'reveal-fog' && name) {
      state.revealedSet.add(name);
      render();
      return;
    }
    if (action === 'highlight-peers') {
      const peers = (target.getAttribute('data-peers') || '').split('|').filter(Boolean);
      state.highlightedNames = new Set(peers);
      if (state.highlightTimer) win.clearTimeout(state.highlightTimer);
      render();
      state.highlightTimer = win.setTimeout(() => {
        state.highlightedNames.clear();
        state.highlightTimer = 0;
        if (state.opened) render();
      }, 2400);
      return;
    }
    if (action === 'toggle-more' && name) {
      state.openMenuName = state.openMenuName === name ? '' : name;
      render();
      return;
    }
    if (action === 'toggle-lock' && name) {
      const nextLocked = target.getAttribute('data-locked') !== '1';
      void actions.toggleLock(name, nextLocked);
      return;
    }
    if (action === 'toggle-advance' && name) {
      const nextAdv = target.getAttribute('data-adv') !== '1';
      void actions.toggleManualAdvance(name, nextAdv);
      return;
    }
    if (action === 'switch-track' && name) {
      state.openMenuName = '';
      render();
      void actions.reserveTrack(name, target.getAttribute('data-target') || '常规');
      return;
    }
    if (action === 'retire-active' && name) {
      state.openMenuName = '';
      render();
      void actions.retireActive(name);
      return;
    }
    if (action === 'clear-reserve' && name) {
      void actions.clearReserve(name);
      return;
    }
    if (action === 'step-exp') {
      const delta = Number(target.getAttribute('data-delta') || 0);
      const cur = state.vm?.counts?.expeditionMax || 1;
      const next = Math.min(3, Math.max(1, cur + delta));
      if (next === cur) {
        showCapsule(cur <= 1 ? '远行席位最少保留 1 席' : '远行席位最多开放 3 席');
      } else {
        void actions.setExpeditionQuota(next);
      }
      return;
    }
    if (action === 'save-imprint-limit') {
      const input = bodyEl.querySelector('[data-role="imprint-limit-input"]');
      const val = Math.min(500, Math.max(10, Math.trunc(Number(input?.value || 100))));
      void actions.setImprintLimit(val);
      return;
    }
    if (action === 'remove-imprint' && name) {
      void actions.removeImprint(name);
      return;
    }
    if (action === 'toggle-imprint-expand') {
      state.imprintExpanded = !state.imprintExpanded;
      render();
      return;
    }
    if (action === 'jump-roster') {
      state.inRoster = true;
      state.rosterFilter = target.getAttribute('data-filter') || 'all';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      return;
    }
    if (action === 'copy-diag') {
      const snap = buildSafeDiagnosticSnapshot(state.vm);
      const jsonText = JSON.stringify(snap, null, 2);
      void Promise.resolve(bridge.copyText?.(jsonText)).then((ok) => {
        showCapsule(ok ? '已复制脱敏状态摘要' : '剪贴板受限，未能复制摘要');
      });
      return;
    }
    if (action === 'roster-filter') {
      state.rosterFilter = target.getAttribute('data-filter') || 'all';
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      return;
    }
    if (action === 'toggle-roster-item' && name) {
      state.rosterExpandedName = state.rosterExpandedName === name ? '' : name;
      render();
      return;
    }
    if (action === 'roster-reserve' && name) {
      void actions.reserveTrack(name, target.getAttribute('data-track') || '常规');
      return;
    }
    if (action === 'roster-custom-goal' && name) {
      const input = bodyEl.querySelector(`[data-role="custom-goal-${CSS?.escape ? CSS.escape(name) : name}"]`);
      const goal = String(input?.value || '').trim().slice(0, UI_LIMITS.CUSTOM_GOAL_MAX_LEN);
      void actions.reserveTrack(name, '常规', goal);
      return;
    }
    if (action === 'toggle-block' && name) {
      const nextBlocked = target.getAttribute('data-blocked') !== '1';
      void actions.toggleBlock(name, nextBlocked);
      return;
    }
    if (action === 'roster-more') {
      state.rosterLimit += UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
    }
  });

  root.addEventListener('change', (ev) => {
    const target = ev.target;
    if (target?.getAttribute?.('data-action') === 'toggle-bookmark') {
      const enabled = Boolean(target.checked);
      bridge.onBookmarkChange?.(enabled);
      showCapsule(enabled ? '已开启右侧贴边小书签' : '已收起贴边小书签');
    }
  });

  root.addEventListener('input', (ev) => {
    const target = ev.target;
    if (target?.getAttribute?.('data-role') !== 'roster-search') return;
    const val = String(target.value || '');
    if (state.searchTimer) win.clearTimeout(state.searchTimer);
    state.searchTimer = win.setTimeout(() => {
      state.rosterQuery = val;
      state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
      render();
      const nextInput = bodyEl.querySelector('[data-role="roster-search"]');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange?.(val.length, val.length);
      }
    }, 180);
  });

  win.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.opened) {
      bridge.onClose?.();
    }
  });

  const savedTheme = bridge.readStorage?.(STORAGE_KEYS.THEME);
  applyTheme(savedTheme || (win.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'));

  return {
    open() {
      state.opened = true;
      refresh();
      root.classList.add('is-open');
    },
    hide() {
      state.opened = false;
      state.openMenuName = '';
      root.classList.remove('is-open');
    },
    refresh,
    showCapsule,
    destroy() {
      if (state.highlightTimer) win.clearTimeout(state.highlightTimer);
      if (state.capsuleTimer) win.clearTimeout(state.capsuleTimer);
      if (state.searchTimer) win.clearTimeout(state.searchTimer);
      root.remove();
    },
  };
}

// iframe 内自启动钩子（Node 单测导入时不会触发）
if (typeof window !== 'undefined' && window.__EA_PANEL_BOOT__ && typeof document !== 'undefined') {
  window.ensembleAssistantPanel = mountPanel(window, document, window.__EA_PANEL_BRIDGE__ || {});
}
```

### 3.7 `frontend/src/entry.js`

```js
// 宿主入口挂载器与独立 iframe 抽屉容器：
// 1) #extensionsMenu 注入「旅团名簿」魔杖菜单项（仅窄祖先链观察，0% document.body subtree 监听）
// 2) 可选贴边小书签入口（默认关闭，避让任务助手悬浮球安全区）
// 3) 独立 <iframe id="ensemble-assistant-drawer">（z-index: 9986 !important，visualViewport 防缩放折叠）

import {
  BOOKMARK_ID,
  BOOKMARK_STYLE_ID,
  FRAME_ID,
  FRAME_STYLE_ID,
  WAND_ITEM_ID,
  WAND_STYLE_ID,
} from './config.js';

const WAND_MENU_ID = 'extensionsMenu';
const WAND_TRIGGER_ID = 'extensionsMenuButton';

export const FRAME_STYLE =
  'position:fixed!important;top:0!important;right:0!important;bottom:0!important;left:0!important;inset:0!important;' +
  'width:100vw!important;width:100dvw!important;height:100vh!important;height:100dvh!important;' +
  'min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;' +
  'transform:none!important;zoom:1!important;visibility:visible!important;opacity:1!important;' +
  'pointer-events:auto!important;box-sizing:border-box!important;border:0!important;margin:0!important;padding:0!important;' +
  'z-index:9986!important;background:transparent!important;color-scheme:normal!important;display:none!important';

const FRAME_HOST_CSS = `
#${FRAME_ID},
html > #${FRAME_ID},
body > #${FRAME_ID} {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  width: 100dvw !important;
  height: 100vh !important;
  height: 100dvh !important;
  min-width: 0 !important;
  min-height: 0 !important;
  max-width: none !important;
  max-height: none !important;
  transform: none !important;
  zoom: 1 !important;
  border: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  z-index: 9986 !important;
  background: transparent !important;
}
`;

const WAND_CSS = `
#${WAND_ITEM_ID} {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
}
#${WAND_ITEM_ID} .ea-wand-label {
  flex: 1 1 auto;
  min-width: 0;
}
`;

const BOOKMARK_CSS = `
#${BOOKMARK_ID} {
  position: fixed !important;
  right: 0 !important;
  top: 38% !important;
  z-index: 9985 !important;
  padding: 9px 7px 9px 9px !important;
  border-radius: 8px 0 0 8px !important;
  border: 1px solid #b8883c !important;
  border-right: 0 !important;
  background: #321f14 !important;
  color: #f8eed9 !important;
  font-size: 12px !important;
  line-height: 1.25 !important;
  writing-mode: vertical-rl !important;
  letter-spacing: 0.14em !important;
  cursor: pointer !important;
  box-shadow: -3px 4px 14px rgba(18, 10, 5, 0.34) !important;
  user-select: none !important;
}
#${BOOKMARK_ID}:hover {
  background: #42291b !important;
}
`;

function hideExtensionsMenu(doc, win) {
  const menu = doc.getElementById(WAND_MENU_ID);
  if (!menu) return;
  try {
    const display = win?.getComputedStyle?.(menu)?.display ?? menu.style.display;
    if (display === 'none') return;
    if (typeof win?.jQuery === 'function') {
      win.jQuery(menu).hide();
    } else {
      menu.style.display = 'none';
    }
  } catch {
    menu.style.display = 'none';
  }
}

export function mountWand(doc, win, { onOpen } = {}) {
  if (!doc || !doc.body || !doc.head) {
    return { destroy() {} };
  }
  doc.getElementById(WAND_ITEM_ID)?.remove();
  doc.getElementById(WAND_STYLE_ID)?.remove();

  const style = doc.createElement('style');
  style.id = WAND_STYLE_ID;
  style.textContent = WAND_CSS;
  doc.head.append(style);

  let destroyed = false;
  let observer = null;
  let observedMenu = null;
  let reattachTimer = 0;
  let retryTimer = 0;
  let retryCount = 0;

  const triggerOpen = () => {
    if (destroyed) return;
    hideExtensionsMenu(doc, win);
    onOpen?.();
  };

  const buildItem = () => {
    const item = doc.createElement('div');
    item.id = WAND_ITEM_ID;
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');
    item.setAttribute('aria-label', '打开旅团名簿');
    item.setAttribute('title', '打开旅团名簿');

    const icon = doc.createElement('i');
    icon.className = 'fa-solid fa-book-open extensionsMenuExtensionButton';
    icon.setAttribute('aria-hidden', 'true');

    const label = doc.createElement('span');
    label.className = 'ea-wand-label';
    label.textContent = '旅团名簿';

    item.append(icon, label);
    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerOpen();
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        triggerOpen();
      }
    });
    return item;
  };

  const ObserverCtor = win?.MutationObserver || globalThis.MutationObserver;

  const bindNarrowObserver = (menu) => {
    if (destroyed || !menu || typeof ObserverCtor !== 'function') return;
    if (observer && observedMenu === menu) return;
    observer?.disconnect();
    observedMenu = menu;
    observer = new ObserverCtor(() => {
      if (destroyed || reattachTimer) return;
      const curMenu = doc.getElementById(WAND_MENU_ID);
      const curItem = doc.getElementById(WAND_ITEM_ID);
      if (curItem && curItem.isConnected && curMenu && curItem.parentElement === curMenu) return;
      reattachTimer = win.setTimeout(() => {
        reattachTimer = 0;
        if (!destroyed) attach();
      }, 60);
    });
    // 严格仅观察 #extensionsMenu 及其祖先链直接子节点，零 body subtree 监听
    const seen = new Set();
    let cur = menu;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      try {
        observer.observe(cur, { childList: true });
      } catch {
        /* 忽略受限节点 */
      }
      if (cur === doc.body || cur === doc.documentElement) break;
      cur = cur.parentElement;
    }
  };

  const attach = () => {
    if (destroyed) return false;
    const menu = doc.getElementById(WAND_MENU_ID);
    if (!menu) return false;
    const existing = doc.getElementById(WAND_ITEM_ID);
    if (existing && existing.parentElement === menu) {
      bindNarrowObserver(menu);
      return true;
    }
    existing?.remove();
    menu.append(buildItem());
    bindNarrowObserver(menu);
    return true;
  };

  if (!attach()) {
    const poll = () => {
      if (destroyed || retryCount >= 6) return;
      retryCount += 1;
      if (!attach()) {
        retryTimer = win.setTimeout(poll, 800);
      }
    };
    retryTimer = win.setTimeout(poll, 500);
  }

  const onDocClick = (e) => {
    if (destroyed) return;
    const target = e.target;
    if (target && typeof target.closest === 'function' && target.closest(`#${WAND_TRIGGER_ID}`)) {
      attach();
    }
  };
  doc.addEventListener('click', onDocClick, true);

  return {
    destroy() {
      destroyed = true;
      if (reattachTimer) win.clearTimeout(reattachTimer);
      if (retryTimer) win.clearTimeout(retryTimer);
      observer?.disconnect();
      observer = null;
      observedMenu = null;
      doc.removeEventListener('click', onDocClick, true);
      doc.getElementById(WAND_ITEM_ID)?.remove();
      doc.getElementById(WAND_STYLE_ID)?.remove();
    },
  };
}

export function mountBookmark(doc, { onOpen } = {}) {
  if (!doc || !doc.body || !doc.head) {
    return { setVisible() {}, destroy() {} };
  }
  doc.getElementById(BOOKMARK_ID)?.remove();
  doc.getElementById(BOOKMARK_STYLE_ID)?.remove();

  const style = doc.createElement('style');
  style.id = BOOKMARK_STYLE_ID;
  style.textContent = BOOKMARK_CSS;
  doc.head.append(style);

  const btn = doc.createElement('button');
  btn.id = BOOKMARK_ID;
  btn.type = 'button';
  btn.textContent = '旅团名簿';
  btn.setAttribute('aria-label', '打开旅团名簿');
  btn.style.display = 'none';
  btn.addEventListener('click', () => onOpen?.());
  doc.body.append(btn);

  return {
    setVisible(visible) {
      btn.style.display = visible ? 'block' : 'none';
    },
    destroy() {
      btn.remove();
      style.remove();
    },
  };
}

export function readHostViewportBox(win, doc) {
  const layoutW = win?.innerWidth || doc?.documentElement?.clientWidth || 0;
  const layoutH = win?.innerHeight || doc?.documentElement?.clientHeight || 0;
  const vv = win?.visualViewport;
  const hasVvOffset = !!(
    vv && (
      (Number.isFinite(vv.scale) && Math.abs(vv.scale - 1) > 0.02)
      || Math.abs(vv.offsetLeft || 0) > 2
      || Math.abs(vv.offsetTop || 0) > 2
    )
  );
  const rawW = (vv && Number.isFinite(vv.width) && vv.width > 0 ? vv.width : 0) || layoutW;
  const rawH = (vv && Number.isFinite(vv.height) && vv.height > 0 ? vv.height : 0) || layoutH;
  return {
    width: Math.round(rawW),
    height: Math.round(rawH),
    left: hasVvOffset ? Math.round(vv.offsetLeft || 0) : 0,
    top: hasVvOffset ? Math.round(vv.offsetTop || 0) : 0,
  };
}

export function syncFrameBox(win, doc, frame) {
  if (!frame || !frame.isConnected || !frame.style || typeof frame.style.setProperty !== 'function') return;
  const supportsDvw = Boolean(win?.CSS?.supports?.('width', '100dvw'));
  const supportsDvh = Boolean(win?.CSS?.supports?.('height', '100dvh'));
  frame.style.setProperty('top', '0', 'important');
  frame.style.setProperty('right', '0', 'important');
  frame.style.setProperty('bottom', '0', 'important');
  frame.style.setProperty('left', '0', 'important');
  frame.style.setProperty('width', supportsDvw ? '100dvw' : '100vw', 'important');
  frame.style.setProperty('height', supportsDvh ? '100dvh' : '100vh', 'important');

  const box = readHostViewportBox(win, doc);
  if (box.width <= 0 || box.height <= 0 || typeof frame.getBoundingClientRect !== 'function') return;

  const rect = frame.getBoundingClientRect();
  const sizeOk = Math.abs(rect.width - box.width) <= 2 && Math.abs(rect.height - box.height) <= 2;
  const posOk = Math.abs(rect.left - box.left) <= 2 && Math.abs(rect.top - box.top) <= 2;
  if (sizeOk && posOk) return;

  let effSx = 1;
  let effSy = 1;
  let posRect = rect;
  if (!sizeOk) {
    frame.style.setProperty('width', `${box.width}px`, 'important');
    frame.style.setProperty('height', `${box.height}px`, 'important');
    posRect = frame.getBoundingClientRect();
    const sx = posRect.width / box.width;
    const sy = posRect.height / box.height;
    if (
      (Math.abs(posRect.width - box.width) > 2 || Math.abs(posRect.height - box.height) > 2)
      && sx > 0.1 && sx < 10 && sy > 0.1 && sy < 10
    ) {
      effSx = sx;
      effSy = sy;
      frame.style.setProperty('width', `${Math.round(box.width / effSx)}px`, 'important');
      frame.style.setProperty('height', `${Math.round(box.height / effSy)}px`, 'important');
      posRect = frame.getBoundingClientRect();
    }
  }
  const dx = posRect.left - box.left;
  const dy = posRect.top - box.top;
  if (Math.abs(dx) > 2) {
    frame.style.setProperty('left', `${Math.round(-dx / effSx)}px`, 'important');
    frame.style.setProperty('right', 'auto', 'important');
  }
  if (Math.abs(dy) > 2) {
    frame.style.setProperty('top', `${Math.round(-dy / effSy)}px`, 'important');
    frame.style.setProperty('bottom', 'auto', 'important');
  }
}

export function createDrawerFrame(win, doc, { panelCss, panelJs, panelBridge, onBeforeClose } = {}) {
  let frame = null;
  let ready = null;
  let opened = false;

  const setVisible = (visible) => {
    if (!frame?.style) return;
    frame.style.setProperty('display', visible ? 'block' : 'none', 'important');
  };

  const ensureHostStyle = () => {
    if (doc.getElementById(FRAME_STYLE_ID)) return;
    const s = doc.createElement('style');
    s.id = FRAME_STYLE_ID;
    s.textContent = FRAME_HOST_CSS;
    (doc.head || doc.documentElement || doc.body).append(s);
  };

  const buildSrcdoc = () => `<!DOCTYPE html><html lang="zh-CN" style="overscroll-behavior:none;overflow:hidden"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>旅团名簿</title><style>${panelCss}</style></head><body style="margin:0;padding:0;background:transparent;overflow:hidden;overscroll-behavior:none"><script>window.__EA_PANEL_BOOT__=true;window.__EA_PANEL_BRIDGE__=window.frameElement&&window.frameElement.__eaBridge;</script><script>${panelJs}</script></body></html>`;

  const ensureFrame = () => {
    if (frame && frame.isConnected && ready) return frame;
    ensureHostStyle();
    doc.getElementById(FRAME_ID)?.remove();
    const el = doc.createElement('iframe');
    el.id = FRAME_ID;
    el.setAttribute('style', FRAME_STYLE);
    el.setAttribute('title', '旅团名簿');
    el.__eaBridge = panelBridge;

    ready = new Promise((resolve, reject) => {
      const timer = win.setTimeout(() => reject(new Error('旅团名簿面板加载超时')), 12000);
      el.addEventListener('load', () => {
        win.clearTimeout(timer);
        if (opened) syncFrameBox(win, doc, el);
        resolve(el.contentWindow?.ensembleAssistantPanel || null);
      }, { once: true });
    });

    el.srcdoc = buildSrcdoc();
    (doc.documentElement || doc.body).append(el);
    frame = el;
    return el;
  };

  const onViewportChange = () => {
    if (opened && frame) syncFrameBox(win, doc, frame);
  };
  win.addEventListener('resize', onViewportChange);
  win.addEventListener('scroll', onViewportChange, { passive: true });
  win.visualViewport?.addEventListener?.('resize', onViewportChange);
  win.visualViewport?.addEventListener?.('scroll', onViewportChange);

  return {
    async open() {
      const el = ensureFrame();
      const panel = el.contentWindow?.ensembleAssistantPanel || await ready;
      if (!panel) throw new Error('旅团名簿初始化失败');
      opened = true;
      setVisible(true);
      syncFrameBox(win, doc, el);
      win.requestAnimationFrame?.(() => syncFrameBox(win, doc, el));
      panel.open();
    },
    close() {
      if (!frame) return;
      opened = false;
      setVisible(false);
      try {
        frame.contentWindow?.ensembleAssistantPanel?.hide();
      } catch {
        /* 忽略 */
      }
      onBeforeClose?.();
    },
    refresh() {
      if (!opened || !frame) return;
      try {
        frame.contentWindow?.ensembleAssistantPanel?.refresh();
      } catch {
        /* 忽略 */
      }
    },
    isOpened: () => opened,
    destroy() {
      opened = false;
      win.removeEventListener('resize', onViewportChange);
      win.removeEventListener('scroll', onViewportChange);
      win.visualViewport?.removeEventListener?.('resize', onViewportChange);
      win.visualViewport?.removeEventListener?.('scroll', onViewportChange);
      if (frame) {
        try {
          frame.contentWindow?.ensembleAssistantPanel?.destroy?.();
        } catch {
          /* 忽略 */
        }
        frame.remove();
        frame = null;
      }
      ready = null;
      doc.getElementById(FRAME_STYLE_ID)?.remove();
    },
  };
}
```

### 3.8 `frontend/src/index.js`

```js
// 群像助手离线前端主入口（Phase B 100% 纯只读）。
// 全局暴露 window.EnsembleAssistantApp（open / close / refresh / stop），与任务助手完全隔离。

import { PANEL_CSS, PANEL_JS } from 'ensemble-assistant:panel';
import { FRONTEND_VERSION, GLOBAL_APP_KEY, STORAGE_KEYS, createReadOnlyActions } from './config.js';
import * as host from './host.js';
import { createAvatarResolver } from './avatar.js';
import { buildEnsembleViewModel } from './reader.js';
import { createDrawerFrame, mountBookmark, mountWand } from './entry.js';

let activeApp = null;

export function start() {
  if (activeApp) return activeApp;

  const win = host.parentWindow;
  const doc = win?.document;
  if (!win || !doc) return null;

  // 若重复加载旧实例，先干净卸载
  if (win[GLOBAL_APP_KEY] && typeof win[GLOBAL_APP_KEY].stop === 'function') {
    host.trySafe(() => win[GLOBAL_APP_KEY].stop());
  }

  host.installSandboxHelper(win);

  const avatarResolver = createAvatarResolver({
    getChatId: host.readChatId,
    getScopeKey: host.readAvatarScopeKey,
    getStatusObj: host.readChatStatusVar,
  });

  let bookmarkEnabled = host.readStorage(STORAGE_KEYS.BOOKMARK) === '1';
  let lastFocus = null;
  let refreshTimer = 0;
  let stopped = false;

  const readViewModel = () => buildEnsembleViewModel({
    statData: host.readStat(),
    chat: host.readChatArray(),
    eventHooks: host.readEventHooks(),
  });

  const panelBridge = {
    avatarResolver,
    getChatId: host.readChatId,
    readViewModel,
    readStorage: host.readStorage,
    writeStorage: host.writeStorage,
    copyText: (text) => host.copyToClipboard(text, { win }),
    getBookmarkEnabled: () => bookmarkEnabled,
    onBookmarkChange: (enabled) => {
      bookmarkEnabled = Boolean(enabled);
      host.writeStorage(STORAGE_KEYS.BOOKMARK, bookmarkEnabled ? '1' : '0');
      bookmark.setVisible(bookmarkEnabled && !drawer.isOpened());
    },
    // Phase C 挂载点：替换此工厂为真实写回队列即可
    getActions: (showCapsule) => createReadOnlyActions(showCapsule),
    onClose: () => close(),
  };

  const drawer = createDrawerFrame(win, doc, {
    panelCss: PANEL_CSS,
    panelJs: PANEL_JS,
    panelBridge,
    onBeforeClose: () => {
      bookmark.setVisible(bookmarkEnabled);
      if (lastFocus && !host.isCoarsePointer()) {
        host.safeFocus(lastFocus);
      }
      lastFocus = null;
    },
  });

  const open = async () => {
    if (stopped) return;
    lastFocus = doc.activeElement;
    bookmark.setVisible(false);
    try {
      await drawer.open();
    } catch (err) {
      bookmark.setVisible(bookmarkEnabled);
      host.toast(`旅团名簿打开失败：${err?.message || err}`, 'err');
    }
  };

  const close = () => {
    if (stopped) return;
    drawer.close();
  };

  const wand = mountWand(doc, win, { onOpen: open });
  const bookmark = mountBookmark(doc, { onOpen: open });
  bookmark.setVisible(bookmarkEnabled);

  const scheduleRefresh = () => {
    if (stopped || !drawer.isOpened()) return;
    if (refreshTimer) win.clearTimeout(refreshTimer);
    refreshTimer = win.setTimeout(() => {
      refreshTimer = 0;
      if (!stopped && drawer.isOpened()) drawer.refresh();
    }, 120);
  };

  // 只读监听聊天变更事件（切聊清空头像缓存并刷新抽屉）
  const offHandlers = [];
  const bindEvent = (eventName, fn) => {
    const eventOn = host.helper('eventOn');
    if (typeof eventOn === 'function') {
      const off = host.trySafe(() => eventOn(eventName, fn), null);
      if (typeof off === 'function') {
        offHandlers.push(off);
        return;
      }
    }
    const es = host.stContext()?.eventSource;
    if (es && typeof es.on === 'function') {
      host.trySafe(() => {
        es.on(eventName, fn);
        offHandlers.push(() => es.off?.(eventName, fn));
      });
    }
  };

  const onChatChanged = () => {
    avatarResolver.reset();
    scheduleRefresh();
  };
  for (const evName of ['chat_id_changed', 'CHAT_CHANGED']) {
    bindEvent(evName, onChatChanged);
  }
  for (const evName of ['message_received', 'MESSAGE_RECEIVED', 'message_swiped', 'MESSAGE_SWIPED', 'message_deleted', 'MESSAGE_DELETED', 'message_edited', 'MESSAGE_EDITED']) {
    bindEvent(evName, scheduleRefresh);
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (refreshTimer) win.clearTimeout(refreshTimer);
    for (const off of offHandlers) host.trySafe(off);
    offHandlers.length = 0;
    wand.destroy();
    bookmark.destroy();
    drawer.destroy();
    host.removeSandboxHelper(win);
    if (win[GLOBAL_APP_KEY] === app) {
      host.trySafe(() => { delete win[GLOBAL_APP_KEY]; });
    }
    activeApp = null;
  };

  const app = {
    version: FRONTEND_VERSION,
    open,
    close,
    refresh: () => drawer.refresh(),
    stop,
  };

  win[GLOBAL_APP_KEY] = app;
  activeApp = app;
  return app;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  start();
}
```

---

## 模块 4：前端逻辑单测模板（`tests/10-frontend-readonly.test.mjs`）

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FRONTEND_SCRIPT_ID,
  FRONTEND_VERSION,
  VERSION,
  buildFrontendBundle,
  buildFrontendScriptJson,
  frontendScriptFilename,
} from '../build.mjs';
import {
  buildEnsembleViewModel,
  buildSafeDiagnosticSnapshot,
  isRumorIsolatedLocation,
  normalizeMainLoc,
} from '../frontend/src/reader.js';
import {
  batchReadIdbPartnerAvatars,
  createAvatarResolver,
  readChatPartnerAvatarFromStatus,
  sanitizeAvatarUrl,
} from '../frontend/src/avatar.js';
import { makeChat } from './helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/** 构造模拟 IndexedDB（可精确验证只读事务次数与 onupgradeneeded 中止不建库）。 */
function makeMockIdb({ records = {}, triggerUpgrade = false, hasStore = true } = {}) {
  let openCount = 0;
  let txCount = 0;
  let aborted = false;
  const idb = {
    open() {
      openCount += 1;
      const req = {};
      queueMicrotask(() => {
        if (triggerUpgrade) {
          req.transaction = { abort() { aborted = true; } };
          req.onupgradeneeded?.();
          return;
        }
        req.result = {
          objectStoreNames: { contains: (n) => hasStore && n === 'avatars' },
          close() {},
          transaction(storeName, mode) {
            assert.equal(storeName, 'avatars');
            assert.equal(mode, 'readonly');
            txCount += 1;
            return {
              objectStore() {
                return {
                  get(key) {
                    const getReq = {};
                    queueMicrotask(() => {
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
    stats: () => ({ openCount, txCount, aborted }),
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
  assert.equal(isRumorIsolatedLocation('银穗镇·酒馆'), false);
  assert.equal(isRumorIsolatedLocation('银穗镇·旅店卧室'), true);
  assert.equal(isRumorIsolatedLocation('黑森林深处'), true);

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
});

test('avatar：双源批量只读（单次事务）、removed 不回退、安全 URL 过滤与永不建库', async () => {
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/a.webp', { externalOnly: true }), 'https://cdn.example.com/a.webp');
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/x.svg', { externalOnly: true }), '');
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

  // 1) 未建库触发 onupgradeneeded 时立即 abort 且返回全 null
  const upgradeMock = makeMockIdb({ triggerUpgrade: true });
  const upRes = await batchReadIdbPartnerAvatars('status:card', ['艾琳', '布兰'], upgradeMock.idb);
  assert.equal(upgradeMock.stats().aborted, true);
  assert.equal(upRes.get('艾琳'), null);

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
});

test('build：前端离线脚本 JSON 产物符合 TavernHelper 标准且不含未转义 </script>', () => {
  const code = buildFrontendBundle();
  assert.equal(/<\/script/i.test(code), false);
  const scriptJson = buildFrontendScriptJson(code, FRONTEND_VERSION, VERSION);
  assert.equal(scriptJson.type, 'script');
  assert.equal(scriptJson.enabled, true);
  assert.equal(scriptJson.id, FRONTEND_SCRIPT_ID);
  assert.ok(scriptJson.content.includes('EnsembleAssistantApp'));

  const outPath = path.join(ROOT, frontendScriptFilename(FRONTEND_VERSION));
  if (fs.existsSync(outPath)) {
    const diskJson = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    assert.equal(diskJson.id, FRONTEND_SCRIPT_ID);
  }
});
```

---

## 模块 5：Phase B 遗留检查点与 Phase C 衔接清单

### 5.1 本地端落盘后需重点核验的 3 个风险点
1. **SillyTavern 沙箱 `iframe.srcdoc` 通信稳定性**：`entry.js` 通过 `el.__eaBridge = panelBridge` 把宿主桥对象挂在 `iframe` 元素上，iframe 内通过 `window.frameElement.__eaBridge` 零序列化直取。需在实机酒馆（含桌面 Chrome 与手机 WebView）验证 `window.frameElement` 同源可访问性；若个别 WebView 限制 `srcdoc` 访问 `frameElement`，只需在 `entry.js` 改走 `el.contentWindow.__EA_PANEL_BRIDGE__` 或 `load` 后显式调用 `panel.attachBridge(panelBridge)`。
2. **首次 `npm install` 后 `package-lock.json` 同步**：新增 `devDependencies.esbuild` 后需在本地执行 `npm install` 生成完整 `package-lock.json`，再跑 `npm run check` 验证世界书 98 项旧单测 + 新增前端单测全绿且全仓 LF 换行无 CRLF。
3. **手机端 Bottom Sheet 高度与软键盘**：在邀约名册顶部搜索框聚焦弹起软键盘时，`entry.js` 已绑定 `visualViewport` 的 `resize`/`scroll` 重算 `syncFrameBox`，实机测试时请重点确认输入搜索词时抽屉底部不被键盘顶穿或折叠。

### 5.2 Phase C 接入写回的精准挂载点（零重构）
1. **唯一动作替换点**：`frontend/src/index.js` 第 49 行 `getActions: (showCapsule) => createReadOnlyActions(showCapsule)`，替换为 `createCommitActions({ host, showCapsule, onCommitted: () => drawer.refresh() })`。
2. **跨插件写回队列协同**：Phase C 新增 `frontend/src/commit.js`，共享 `win.__questHelperCommitQueue` 串行队列（防止与《任务助手》并发调用 `Mvu.replaceMvuData` 互相覆盖），写入前通过 `readStat()` 重新读取最新 `stat_data` 深拷贝修改并提交。
3. **5 秒撤回条**：复用 `render.js` 顶栏下方的悬浮微胶囊容器（`.ea-capsule`），在 Phase C 为带 `undoFn` 的提交结果附加一个 `pointer-events: auto` 的「撤回」按钮，5 秒后自动淡出，依然保持零文档流推挤。
