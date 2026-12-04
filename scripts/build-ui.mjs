import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const jsOut = await esbuild.build({
  entryPoints: [path.join(ROOT, 'ui', 'src', 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
});

const cssRaw = fs.readFileSync(path.join(ROOT, 'ui', 'src', 'styles.css'), 'utf8');
const cssOut = await esbuild.transform(cssRaw, { loader: 'css', minify: true });

const jsCode = jsOut.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const cssCode = cssOut.code.replace(/<\/style>/gi, '<\\/style>');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>中文插件市场</title>
  <style>${cssCode}</style>
</head>
<body>
  <div class="app-shell">
    <header class="top-bar">
      <div class="brand-block">
        <div class="brand-icon">译</div>
        <div>
          <h1 class="brand-title">中文插件市场</h1>
          <div class="brand-sub" id="brand-sub">加载中...</div>
        </div>
      </div>
      <div class="top-actions">
        <div class="segmented" role="tablist">
          <button class="seg-btn active" data-tab="marketplace">插件市场</button>
          <button class="seg-btn" data-tab="installed">已安装</button>
        </div>
        <button class="icon-btn active" id="btn-bilingual" title="切换中英对照显示">双语对照</button>
        <button class="icon-btn" id="btn-translator" title="粘贴任意英文简介快速翻译或收录新插件">翻译 / 收录</button>
        <button class="icon-btn" id="btn-refresh" title="重新扫描本地已安装插件">刷新</button>
      </div>
    </header>

    <div class="search-row">
      <div class="search-box">
        <input id="search-input" type="search" placeholder="搜索插件中文名、英文名、用途或标签（例如：文档、数据库、设计、部署、Figma）..." autocomplete="off" />
        <button class="clear-search" id="clear-search" aria-label="清空搜索">✕</button>
      </div>
    </div>

    <div class="chips-bar" id="chips-bar"></div>
    <div class="surface-tip" id="surface-tip"></div>
    <main id="content-area">
      <div class="empty-state">正在连接中文插件市场服务...</div>
    </main>
  </div>

  <div class="modal-backdrop hidden" id="modal-backdrop">
    <div class="modal" id="modal-body"></div>
  </div>
  <div class="toast" id="toast"></div>

  <script>${jsCode}</script>
</body>
</html>`;

const distDir = path.join(ROOT, 'ui', 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, 'app.html');
fs.writeFileSync(outFile, html, 'utf8');

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built single-file MCP App UI: ${outFile} (${sizeKb} KB)`);
