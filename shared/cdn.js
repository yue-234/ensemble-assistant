// 群像助手远程脚本 CDN 与本地存储契约（Node 构建端与浏览器运行端共享）。
// 严格与任务助手隔离：独立仓库、独立产物路径、独立 localStorage Key、独立历史基线 Tag。

export const DEFAULT_SCRIPT_REF = 'main';
export const BASELINE_SCRIPT_TAG = 'v0.3.0';

export const SCRIPT_REF_KEY = 'ea_script_ref_v1';
export const CDN_ORIGIN_KEY = 'ea_cdn_origin_v1';
export const PERSIST_NOTICE_KEY = 'ea_persist_notice_v1';

export const SCRIPT_REPO = 'yue-234/ensemble-assistant';
export const SCRIPT_ASSET_PATH = 'dist/ensemble-assistant.js';

export const IMPORT_CDN_ORIGIN = 'https://gcore.jsdelivr.net';

export const CDN_ORIGINS = [
  'https://fastly.jsdelivr.net',
  'https://cdn.jsdelivr.net',
  'https://gcore.jsdelivr.net',
  'https://testingcf.jsdelivr.net',
];

export const JSDELIVR_VERSIONS_URL = `https://data.jsdelivr.com/v1/packages/gh/${SCRIPT_REPO}`;
export const GITHUB_TAGS_URL = `https://api.github.com/repos/${SCRIPT_REPO}/tags?per_page=100`;
