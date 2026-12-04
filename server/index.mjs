import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  BUILTIN_LOCAL_TRANSLATIONS,
  BUILTIN_MARKETPLACE_CATALOG,
  CATEGORIES,
} from './catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const APP_URI = 'ui://marketplace-zh/app.html';
const APP_MIME = 'text/html;profile=mcp-app';

function parseArgs(argv) {
  let dataDir = path.join(PLUGIN_ROOT, '.data');
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir' && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    }
  }
  return { dataDir };
}

const { dataDir: DATA_DIR } = parseArgs(process.argv.slice(2));
const TRANSLATIONS_FILE = path.join(DATA_DIR, 'translations.json');
const CUSTOM_CATALOG_FILE = path.join(DATA_DIR, 'custom_catalog.json');

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function stripJsonc(text) {
  let out = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(stripJsonc(raw));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function getTranslations() {
  return readJsonSafe(TRANSLATIONS_FILE, {});
}

function saveTranslationEntry(key, patch) {
  const all = getTranslations();
  all[key] = {
    ...(all[key] || {}),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(TRANSLATIONS_FILE, all);
  return all[key];
}

function getCustomCatalog() {
  const list = readJsonSafe(CUSTOM_CATALOG_FILE, []);
  return Array.isArray(list) ? list : [];
}

function getGeminiDir() {
  return process.env.ANTIGRAVITY_GEMINI_DIR || path.join(os.homedir(), '.gemini');
}

function readConfigDisabledMap() {
  const geminiDir = getGeminiDir();
  const candidates = [
    path.join(geminiDir, 'config', 'config.json'),
    path.join(os.homedir(), '.gemini', 'config', 'config.json'),
  ];
  for (const p of candidates) {
    const cfg = readJsonSafe(p, null);
    if (cfg && typeof cfg === 'object' && cfg.plugins && typeof cfg.plugins === 'object') {
      return cfg.plugins;
    }
  }
  return {};
}

function listSubdirs(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return [];
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((d) => d.isDirectory() || d.isSymbolicLink())
      .map((d) => path.join(dirPath, d.name));
  } catch {
    return [];
  }
}

function scanPluginDir(pluginDir, isBuiltin, configPluginsMap, translations) {
  const manifestPath = path.join(pluginDir, 'plugin.json');
  const altManifest1 = path.join(pluginDir, '.antigravity-plugin', 'plugin.json');
  const altManifest2 = path.join(pluginDir, '.gemini-plugin', 'plugin.json');
  const actualManifest = [manifestPath, altManifest1, altManifest2].find((p) =>
    fs.existsSync(p)
  );
  if (!actualManifest) return null;

  const manifest = readJsonSafe(actualManifest, {});
  const dirName = path.basename(pluginDir);
  const name = manifest.name || dirName;
  const displayName = manifest.displayName || name;
  const enDesc = manifest.description || '';

  // Determine enabled/disabled state (config.json wins over plugin.json)
  let disabled = Boolean(manifest.disabled);
  const cfgEntry = configPluginsMap[dirName];
  if (cfgEntry && typeof cfgEntry.enabled === 'boolean') {
    disabled = !cfgEntry.enabled;
  }

  // Discover bundled skills
  const skillsDir = path.join(pluginDir, 'skills');
  const skills = listSubdirs(skillsDir)
    .filter((sd) => fs.existsSync(path.join(sd, 'SKILL.md')))
    .map((sd) => path.basename(sd));

  // Discover bundled MCP servers
  const mcpCfg = readJsonSafe(path.join(pluginDir, 'mcp_config.json'), null);
  const mcpServers =
    mcpCfg && mcpCfg.mcpServers && typeof mcpCfg.mcpServers === 'object'
      ? Object.keys(mcpCfg.mcpServers)
      : [];

  // Match translation priority: user saved > builtin catalog > builtin local map
  const catalogMatch = BUILTIN_MARKETPLACE_CATALOG.find(
    (c) =>
      c.slug === dirName ||
      c.slug === name ||
      c.name.toLowerCase() === displayName.toLowerCase()
  );
  const userTrans =
    translations[dirName] ||
    (catalogMatch ? translations[catalogMatch.id] : null) ||
    translations[name] ||
    null;
  const builtinLocal = BUILTIN_LOCAL_TRANSLATIONS[dirName] || BUILTIN_LOCAL_TRANSLATIONS[name];

  const zhName =
    userTrans?.zhName ||
    catalogMatch?.zhName ||
    builtinLocal?.zhName ||
    displayName;
  const zhDesc =
    userTrans?.zhDesc ||
    catalogMatch?.zhDesc ||
    builtinLocal?.zhDesc ||
    '';

  let realPath = pluginDir;
  try {
    realPath = fs.realpathSync(pluginDir);
  } catch {
    // keep pluginDir
  }

  return {
    dir: dirName,
    name,
    displayName,
    zhName,
    enDesc,
    zhDesc,
    notes: userTrans?.notes || '',
    version: manifest.version || '',
    disabled,
    isBuiltin,
    skills,
    mcpServers,
    hasHooks: fs.existsSync(path.join(pluginDir, 'hooks.json')),
    hasRules: fs.existsSync(path.join(pluginDir, 'rules')),
    path: realPath,
    catalogId: catalogMatch?.id || null,
    color: catalogMatch?.color || (isBuiltin ? '#6366F1' : '#3B82F6'),
    shortCode:
      catalogMatch?.shortCode ||
      name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() ||
      'PLG',
  };
}

function scanInstalledPlugins(translations) {
  const geminiDir = getGeminiDir();
  const userPluginsRoot = path.join(geminiDir, 'config', 'plugins');
  const builtinPluginsRoot = path.join(geminiDir, 'antigravity', 'builtin', 'plugins');
  const configPluginsMap = readConfigDisabledMap();

  const seenDirs = new Set();
  const results = [];

  for (const dir of listSubdirs(userPluginsRoot)) {
    const item = scanPluginDir(dir, false, configPluginsMap, translations);
    if (item && !seenDirs.has(item.dir)) {
      seenDirs.add(item.dir);
      results.push(item);
    }
  }
  for (const dir of listSubdirs(builtinPluginsRoot)) {
    const item = scanPluginDir(dir, true, configPluginsMap, translations);
    if (item && !seenDirs.has(item.dir)) {
      seenDirs.add(item.dir);
      results.push(item);
    }
  }

  return results.sort((a, b) => Number(a.isBuiltin) - Number(b.isBuiltin) || a.name.localeCompare(b.name));
}

function buildFullState(initialOptions = {}) {
  const translations = getTranslations();
  const customCatalog = getCustomCatalog();
  const installed = scanInstalledPlugins(translations);

  const installedKeys = new Set();
  for (const item of installed) {
    installedKeys.add(item.dir.toLowerCase());
    installedKeys.add(item.name.toLowerCase());
    if (item.catalogId) installedKeys.add(item.catalogId.toLowerCase());
  }

  // Merge builtin + custom catalog (deduplicate by id)
  const mergedMap = new Map();
  for (const item of BUILTIN_MARKETPLACE_CATALOG) {
    mergedMap.set(item.id, item);
  }
  for (const item of customCatalog) {
    if (item && item.id) {
      mergedMap.set(item.id, { ...(mergedMap.get(item.id) || {}), ...item });
    }
  }

  const catalog = Array.from(mergedMap.values()).map((item) => {
    const userTrans = translations[item.id] || translations[item.slug] || null;
    const isInstalled =
      installedKeys.has(item.id.toLowerCase()) ||
      (item.slug && installedKeys.has(item.slug.toLowerCase())) ||
      installedKeys.has(item.name.toLowerCase());
    const installedMatch = installed.find(
      (ins) =>
        ins.catalogId === item.id ||
        ins.dir.toLowerCase() === (item.slug || '').toLowerCase() ||
        ins.name.toLowerCase() === item.name.toLowerCase()
    );
    return {
      ...item,
      zhName: userTrans?.zhName || item.zhName || item.name,
      zhDesc: userTrans?.zhDesc || item.zhDesc || item.enDesc,
      notes: userTrans?.notes || '',
      installed: isInstalled,
      installedDir: installedMatch?.dir || null,
      disabled: installedMatch?.disabled || false,
    };
  });

  return {
    categories: CATEGORIES,
    catalog,
    installed,
    stats: {
      catalogCount: catalog.length,
      installedCount: installed.length,
      enabledCount: installed.filter((i) => !i.disabled).length,
      customTranslationsCount: Object.keys(translations).length,
    },
    initialOptions,
    dataDir: DATA_DIR,
    updatedAt: new Date().toISOString(),
  };
}

async function translateViaWeb(text, targetLang = 'zh-CN') {
  const clean = String(text || '').trim();
  if (!clean) return { translatedText: '', provider: 'empty' };

  // Primary: Google Translate public gtx endpoint
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(clean)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = json[0].map((seg) => (Array.isArray(seg) ? seg[0] : '')).join('');
        if (translated) {
          return { translatedText: translated, provider: 'google-gtx' };
        }
      }
    }
  } catch {
    // fallback below
  }

  // Fallback: MyMemory API
  try {
    const langPair = `en|${targetLang}`;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      clean.slice(0, 480)
    )}&langpair=${encodeURIComponent(langPair)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      const translated = json?.responseData?.translatedText;
      if (translated) {
        return { translatedText: translated, provider: 'mymemory' };
      }
    }
  } catch {
    // exhausted
  }

  throw new Error('在线翻译请求失败（可能处于离线环境或网络受限），你也可以手动编辑保存中文说明，或在对话中让助手协助翻译。');
}

function loadAppHtml() {
  const htmlPath =
    process.env.MARKETPLACE_ZH_APP_HTML ||
    path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html');
  return fs.readFileSync(htmlPath, 'utf8');
}

const server = new McpServer({
  name: 'marketplace-zh',
  version: '1.0.0',
});

server.registerResource(
  'marketplace-zh-ui',
  APP_URI,
  {
    title: '中文插件市场界面',
    description: 'Antigravity 中文插件市场与已安装插件可视化浏览器',
    mimeType: APP_MIME,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: APP_MIME,
        text: loadAppHtml(),
      },
    ],
  })
);

server.registerTool(
  'open_zh_marketplace',
  {
    title: '中文插件市场',
    description:
      '打开中文插件市场可视化页面，按中文分类浏览官方与合作伙伴插件、查看已安装插件状态、编辑或自动翻译英文介绍，并触发一键安装。',
    inputSchema: {
      tab: z.enum(['marketplace', 'installed']).optional().describe('默认打开的标签页'),
      category: z.string().optional().describe('默认筛选分类 ID'),
      query: z.string().optional().describe('默认搜索关键词'),
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'global', title: '中文插件市场' },
          { type: 'aux_pane', title: '中文插件市场' },
        ],
      },
    },
  },
  async (args = {}) => {
    const state = buildFullState({
      tab: args?.tab || 'marketplace',
      category: args?.category || 'all',
      query: args?.query || '',
    });
    return {
      content: [
        {
          type: 'text',
          text: `已打开中文插件市场：收录 ${state.stats.catalogCount} 款中英双语插件，检测到本地已安装 ${state.stats.installedCount} 款插件（已启用 ${state.stats.enabledCount} 款）。`,
        },
      ],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'get_catalog_state',
  {
    title: '获取插件市场与已安装状态',
    description: '供界面刷新本地已安装插件、自定义目录与中文翻译缓存。',
    inputSchema: {},
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  async () => {
    const state = buildFullState();
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'save_translation',
  {
    title: '保存中文译文与备注',
    description: '将插件的自定义中文名称、中文描述或个人备注持久化保存到本地缓存。',
    inputSchema: {
      key: z.string().min(1),
      zhName: z.string().optional(),
      zhDesc: z.string().optional(),
      notes: z.string().optional(),
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  async ({ key, zhName, zhDesc, notes }) => {
    const patch = {};
    if (typeof zhName === 'string') patch.zhName = zhName.trim();
    if (typeof zhDesc === 'string') patch.zhDesc = zhDesc.trim();
    if (typeof notes === 'string') patch.notes = notes.trim();
    const saved = saveTranslationEntry(key, patch);
    const state = buildFullState();
    return {
      content: [{ type: 'text', text: `已保存 ${key} 的中文翻译缓存` }],
      structuredContent: { saved, state },
    };
  }
);

server.registerTool(
  'translate_text',
  {
    title: '在线翻译英文插件介绍',
    description: '将英文插件名称或简介翻译为中文，并可选持久化缓存。',
    inputSchema: {
      text: z.string().min(1),
      targetLang: z.string().optional(),
      pluginKey: z.string().optional(),
      field: z.enum(['zhName', 'zhDesc']).optional(),
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  async ({ text, targetLang = 'zh-CN', pluginKey, field = 'zhDesc' }) => {
    const result = await translateViaWeb(text, targetLang);
    let state = null;
    if (pluginKey) {
      saveTranslationEntry(pluginKey, { [field]: result.translatedText });
      state = buildFullState();
    }
    return {
      content: [{ type: 'text', text: result.translatedText }],
      structuredContent: {
        translatedText: result.translatedText,
        provider: result.provider,
        state,
      },
    };
  }
);

server.registerTool(
  'add_custom_catalog_item',
  {
    title: '收录新插件到中文市场目录',
    description: '将新发现的插件（含英文与中文简介）保存到本地自定义插件目录，持久化显示在中文插件市场中。',
    inputSchema: {
      id: z.string().min(1),
      name: z.string().min(1),
      zhName: z.string().min(1),
      enDesc: z.string().default(''),
      zhDesc: z.string().min(1),
      category: z.string().default('dev-tools'),
      vendor: z.enum(['official', 'partner', 'custom']).default('partner'),
      tags: z.array(z.string()).optional(),
    },
    _meta: {
      ui: { visibility: ['app', 'model'] },
    },
  },
  async ({ id, name, zhName, enDesc, zhDesc, category, vendor, tags }) => {
    const list = getCustomCatalog();
    const slug = id.split('/').pop() || name.toLowerCase().replace(/\s+/g, '-');
    const entry = {
      id: id.trim(),
      slug,
      name: name.trim(),
      zhName: zhName.trim(),
      enDesc: enDesc.trim(),
      zhDesc: zhDesc.trim(),
      category: category || 'dev-tools',
      vendor: vendor || 'partner',
      featured: false,
      color: '#3B82F6',
      shortCode: name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'NEW',
      tags: Array.isArray(tags) && tags.length > 0 ? tags : ['自定义收录'],
    };
    const next = list.filter((item) => item.id !== entry.id);
    next.unshift(entry);
    writeJsonAtomic(CUSTOM_CATALOG_FILE, next);
    const state = buildFullState();
    return {
      content: [{ type: 'text', text: `已将 ${entry.zhName} (${entry.name}) 收录到本地中文插件市场。` }],
      structuredContent: { entry, state },
    };
  }
);

async function main() {
  ensureDataDir();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[marketplace-zh] fatal error:', err);
  process.exit(1);
});
