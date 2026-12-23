#!/usr/bin/env node
// 刷新 jsDelivr 上群像助手前端脚本与 package.json 的边缘缓存。
// 用法：
//   node tools/purge-cdn.mjs [ref] [--verify]
//   不传 ref 时自动检测当前 Git 分支（默认 main）。

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CDN_ORIGINS,
  DEFAULT_SCRIPT_REF,
  SCRIPT_ASSET_PATH,
  SCRIPT_REPO,
} from '../shared/cdn.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function detectBranch() {
  try {
    const out = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (out && out !== 'HEAD') return out;
  } catch {
    /* 忽略 */
  }
  return DEFAULT_SCRIPT_REF;
}

function readLocalVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  return `v${String(pkg.version || '').replace(/^v/i, '')}`;
}

async function purgeUrl(assetPath, ref) {
  const url = `https://purge.jsdelivr.net/gh/${SCRIPT_REPO}@${encodeURIComponent(ref)}/${assetPath}`;
  const res = await fetch(url, { method: 'GET' });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Purge HTTP ${res.status} (${url}): ${text.slice(0, 120)}`);
  }
  console.log(`[purge-cdn] OK ${url}`);
}

async function verifyOrigins(ref, expectedVersion) {
  console.log(`[purge-cdn] 校验 @version === ${expectedVersion} (ref=${ref})...`);
  let okCount = 0;
  for (const origin of CDN_ORIGINS) {
    const url = `${origin}/gh/${SCRIPT_REPO}@${encodeURIComponent(ref)}/${SCRIPT_ASSET_PATH}?_t=${Date.now()}`;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        console.warn(`[purge-cdn] WARN ${origin}: HTTP ${res.status}`);
        continue;
      }
      const head = (await res.text()).slice(0, 600);
      const m = head.match(/\/\/\s*@version\s+([^\s\r\n]+)/i);
      const got = m ? m[1] : '(未找到 @version)';
      const match = got === expectedVersion;
      if (match) okCount += 1;
      console.log(`[purge-cdn] ${match ? 'PASS' : 'STALE'} ${origin} -> ${got}`);
    } catch (err) {
      console.warn(`[purge-cdn] ERR ${origin}: ${err?.message || err}`);
    }
  }
  if (okCount === 0) {
    process.exitCode = 1;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const verify = args.includes('--verify');
  const positional = args.filter((a) => !a.startsWith('--'));
  const ref = positional[0] || detectBranch();
  const expectedVersion = readLocalVersion();

  await purgeUrl(SCRIPT_ASSET_PATH, ref);
  await purgeUrl('package.json', ref);

  if (verify) {
    await verifyOrigins(ref, expectedVersion);
  }
}

main().catch((err) => {
  console.error('[purge-cdn] 失败:', err?.message || err);
  process.exit(1);
});
