import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'marketplace-zh', version: '1.0.0' }, {});

const uiState = {
  data: null,
  tab: 'marketplace',
  category: 'all',
  query: '',
  bilingual: true,
  onlyOfficial: false,
  onlyUninstalled: false,
  featuredIndex: 0,
  canSendMessage: false,
  loading: true,
  translatingKey: null,
};

let toastTimer = null;

function showToast(msg, duration = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), duration);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function applyStatePayload(payload) {
  if (!payload || !Array.isArray(payload.catalog)) return;
  uiState.data = payload;
  uiState.loading = false;
  if (payload.initialOptions) {
    if (payload.initialOptions.tab) uiState.tab = payload.initialOptions.tab;
    if (payload.initialOptions.category) uiState.category = payload.initialOptions.category;
    if (typeof payload.initialOptions.query === 'string' && payload.initialOptions.query) {
      uiState.query = payload.initialOptions.query;
      const input = document.getElementById('search-input');
      if (input) input.value = uiState.query;
    }
  }
  render();
}

async function refreshState(silent = false) {
  try {
    const res = await app.callServerTool({ name: 'get_catalog_state', arguments: {} });
    if (res?.structuredContent) {
      applyStatePayload(res.structuredContent);
      if (!silent) showToast('已刷新插件列表与本地安装状态');
    }
  } catch (err) {
    showToast(`刷新失败：${err?.message || '未知错误'}`);
  }
}

async function handleInstallAction(plugin) {
  const prompt = `请给我插件 ${plugin.name}（${plugin.zhName}，catalog-id: ${plugin.id}）的一键安装卡片。`;
  if (uiState.canSendMessage) {
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: prompt }],
      });
      showToast(`已在对话中请求 ${plugin.zhName} 的安装卡片`);
      return;
    } catch {
      // fallback to copy
    }
  }
  const copied = await copyText(prompt);
  if (copied) {
    showToast('已复制安装口令！粘贴到对话发送即可弹出官方一键安装卡片', 3400);
  } else {
    openDetailModal(plugin, false);
  }
}

async function handleManageInstalled(item) {
  const prompt = `请给我已安装插件 ${item.zhName || item.name}（安装目录：${item.dir}）的 customization://${item.dir} 管理跳转链接。`;
  if (uiState.canSendMessage) {
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: prompt }],
      });
      showToast(`已在对话中生成 ${item.zhName || item.name} 的管理链接`);
      return;
    } catch {
      // fallback
    }
  }
  const copied = await copyText(prompt);
  if (copied) {
    showToast('已复制管理跳转指令，在对话中发送即可直达插件管理页', 3200);
  }
}

async function handleAutoTranslateInstalled(item) {
  if (!item.enDesc) {
    showToast('该插件没有英文描述可翻译，你可以点击“编辑中文”手动填写');
    return;
  }
  uiState.translatingKey = item.dir;
  render();
  try {
    const res = await app.callServerTool({
      name: 'translate_text',
      arguments: {
        text: item.enDesc,
        targetLang: 'zh-CN',
        pluginKey: item.dir,
        field: 'zhDesc',
      },
    });
    if (res?.structuredContent?.state) {
      applyStatePayload(res.structuredContent.state);
      showToast(`已完成翻译并缓存：${item.name}`);
    } else if (res?.structuredContent?.translatedText) {
      await refreshState(true);
      showToast(`已完成翻译：${item.name}`);
    }
  } catch (err) {
    showToast(err?.message || '翻译失败，请稍后重试', 3600);
  } finally {
    uiState.translatingKey = null;
    render();
  }
}

function getFilteredCatalog() {
  const catalog = uiState.data?.catalog || [];
  const q = uiState.query.trim().toLowerCase();
  return catalog.filter((item) => {
    if (uiState.category !== 'all' && item.category !== uiState.category) return false;
    if (uiState.onlyOfficial && item.vendor !== 'official') return false;
    if (uiState.onlyUninstalled && item.installed) return false;
    if (!q) return true;
    const haystack = [
      item.name,
      item.zhName,
      item.enDesc,
      item.zhDesc,
      item.id,
      item.notes || '',
      ...(item.tags || []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function getFilteredInstalled() {
  const list = uiState.data?.installed || [];
  const q = uiState.query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) => {
    const haystack = [
      item.dir,
      item.name,
      item.displayName,
      item.zhName,
      item.enDesc,
      item.zhDesc,
      item.notes || '',
      ...(item.skills || []),
      ...(item.mcpServers || []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderCatalogCard(item) {
  const vendorBadge =
    item.vendor === 'official'
      ? '<span class="badge badge-official">官方</span>'
      : '<span class="badge badge-partner">合作</span>';
  const installedBadge = item.installed
    ? `<span class="badge badge-installed">${item.disabled ? '已安装·停用' : '已安装'}</span>`
    : '';
  const enDescBlock =
    uiState.bilingual && item.enDesc
      ? `<p class="card-en-desc">${escapeHtml(item.enDesc)}</p>`
      : '';
  const tagsHtml = (item.tags || [])
    .slice(0, 3)
    .map((t) => `<span class="mini-tag">${escapeHtml(t)}</span>`)
    .join('');

  const primaryBtn = item.installed
    ? `<button class="btn" data-action="detail" data-id="${escapeHtml(item.id)}">查看详情</button>`
    : `<button class="btn btn-primary" data-action="install" data-id="${escapeHtml(item.id)}">${
        uiState.canSendMessage ? '+ 安装' : '+ 获取安装'
      }</button>`;

  return `
    <article class="plugin-card">
      <div class="card-top">
        <div class="plugin-avatar" style="background:${escapeHtml(item.color || '#3b82f6')}">${escapeHtml(
    item.shortCode || 'PLG'
  )}</div>
        <div class="card-meta">
          <div class="card-title-row">
            <span class="card-zh-name">${escapeHtml(item.zhName)}</span>
            ${vendorBadge}
            ${installedBadge}
          </div>
          <div class="card-en-name">${escapeHtml(item.name)}</div>
        </div>
      </div>
      <div>
        <p class="card-desc">${escapeHtml(item.zhDesc || item.enDesc)}</p>
        ${enDescBlock}
      </div>
      <div class="card-footer">
        <div class="tag-row">${tagsHtml}</div>
        <div class="btn-group">
          ${
            !item.installed
              ? `<button class="btn btn-ghost" data-action="detail" data-id="${escapeHtml(item.id)}">详情</button>`
              : ''
          }
          ${primaryBtn}
        </div>
      </div>
    </article>
  `;
}

function renderInstalledCard(item) {
  const statusBadge = item.disabled
    ? '<span class="badge badge-disabled">已停用</span>'
    : '<span class="badge badge-installed">已启用</span>';
  const sourceBadge = item.isBuiltin
    ? '<span class="badge badge-official">系统内置</span>'
    : '<span class="badge badge-partner">用户安装</span>';
  const hasZh = Boolean(item.zhDesc);
  const descText = hasZh
    ? item.zhDesc
    : item.enDesc || '（未填写插件简介）';
  const enDescBlock =
    uiState.bilingual && hasZh && item.enDesc && item.enDesc !== item.zhDesc
      ? `<p class="card-en-desc">${escapeHtml(item.enDesc)}</p>`
      : '';

  const comps = [
    ...(item.skills || []).map((s) => `Skill: ${s}`),
    ...(item.mcpServers || []).map((m) => `MCP: ${m}`),
    item.hasHooks ? 'Hooks' : null,
    item.hasRules ? 'Rules' : null,
  ].filter(Boolean);

  const compHtml = comps
    .slice(0, 4)
    .map((c) => `<span class="mini-tag">${escapeHtml(c)}</span>`)
    .join('');

  const isTranslating = uiState.translatingKey === item.dir;

  return `
    <article class="plugin-card">
      <div class="card-top">
        <div class="plugin-avatar" style="background:${escapeHtml(item.color || '#3b82f6')}">${escapeHtml(
    item.shortCode || 'PLG'
  )}</div>
        <div class="card-meta">
          <div class="card-title-row">
            <span class="card-zh-name">${escapeHtml(item.zhName || item.displayName)}</span>
            ${statusBadge}
            ${sourceBadge}
          </div>
          <div class="card-en-name">${escapeHtml(item.name)} · 目录: ${escapeHtml(item.dir)}</div>
        </div>
      </div>
      <div>
        <p class="card-desc">${escapeHtml(descText)}</p>
        ${enDescBlock}
        ${item.notes ? `<p class="card-en-desc">备注：${escapeHtml(item.notes)}</p>` : ''}
      </div>
      <div class="path-line">${escapeHtml(item.path)}</div>
      <div class="card-footer">
        <div class="tag-row">${compHtml || '<span class="mini-tag">无额外组件</span>'}</div>
        <div class="btn-group">
          ${
            item.enDesc && (!hasZh || item.enDesc === item.zhDesc)
              ? `<button class="btn" data-action="translate-installed" data-dir="${escapeHtml(item.dir)}" ${
                  isTranslating ? 'disabled' : ''
                }>${isTranslating ? '翻译中...' : '一键翻译'}</button>`
              : ''
          }
          <button class="btn btn-ghost" data-action="edit-installed" data-dir="${escapeHtml(item.dir)}">编辑中文</button>
          <button class="btn btn-primary" data-action="manage-installed" data-dir="${escapeHtml(item.dir)}">${
            uiState.canSendMessage ? '打开管理页' : '复制管理口令'
          }</button>
        </div>
      </div>
    </article>
  `;
}

function renderFeaturedBanner() {
  const featured = (uiState.data?.catalog || []).filter((c) => c.featured);
  if (featured.length === 0) return '';
  if (uiState.featuredIndex >= featured.length) uiState.featuredIndex = 0;
  const active = featured[uiState.featuredIndex];

  const pillsHtml = featured
    .map(
      (item, idx) => `
      <button class="feat-pill ${idx === uiState.featuredIndex ? 'active' : ''}" data-action="select-featured" data-idx="${idx}">
        <span class="feat-mini-badge" style="background:${escapeHtml(item.color)}">${escapeHtml(item.shortCode)}</span>
        <span class="feat-pill-name">${escapeHtml(item.zhName)}</span>
      </button>
    `
    )
    .join('');

  return `
    <section class="featured-card">
      <div class="featured-icons">${pillsHtml}</div>
      <div>
        <div class="featured-info-tag">精选推荐 · Featured</div>
        <h2 class="featured-title">${escapeHtml(active.zhName)}<span class="featured-en">${escapeHtml(
    active.name
  )}</span></h2>
        <p class="featured-desc">${escapeHtml(active.zhDesc)}</p>
        <div class="featured-actions">
          ${
            active.installed
              ? `<span class="badge badge-installed" style="padding:5px 12px;font-size:12.5px;">已安装</span>`
              : `<button class="btn btn-primary" data-action="install" data-id="${escapeHtml(active.id)}">${
                  uiState.canSendMessage ? '+ 一键请求安装' : '+ 复制安装口令'
                }</button>`
          }
          <button class="btn" data-action="detail" data-id="${escapeHtml(active.id)}">查看详情与原文</button>
        </div>
      </div>
    </section>
  `;
}

function render() {
  const root = document.getElementById('content-area');
  const subtitle = document.getElementById('brand-sub');
  const searchInput = document.getElementById('search-input');
  const clearBtn = document.getElementById('clear-search');
  const chipsContainer = document.getElementById('chips-bar');
  const surfaceTip = document.getElementById('surface-tip');

  // Update toggles & tabs
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === uiState.tab);
  });
  const biBtn = document.getElementById('btn-bilingual');
  if (biBtn) biBtn.classList.toggle('active', uiState.bilingual);

  if (clearBtn) {
    clearBtn.classList.toggle('visible', Boolean(uiState.query.trim()));
  }
  if (searchInput && document.activeElement !== searchInput) {
    searchInput.value = uiState.query;
  }

  if (uiState.loading || !uiState.data) {
    root.innerHTML = '<div class="empty-state">正在加载中文插件市场与本地已安装清单...</div>';
    return;
  }

  const { stats, categories, catalog } = uiState.data;
  if (subtitle) {
    subtitle.textContent = `收录 ${stats.catalogCount} 款中英双语插件 · 本地已安装 ${stats.installedCount} 款（已启用 ${stats.enabledCount} 款）`;
  }

  if (surfaceTip) {
    surfaceTip.innerHTML = uiState.canSendMessage
      ? '<span>当前位于侧边栏/对话模式：点击 <b>+ 安装</b> 可直接在当前对话弹出官方一键安装卡片。</span>'
      : '<span>当前位于全局全屏模式：点击 <b>+ 获取安装</b> 会自动复制安装口令，切回任意对话粘贴发送即可弹出官方一键安装卡片。</span>';
  }

  // Category chips (only on marketplace tab)
  if (uiState.tab === 'marketplace') {
    chipsContainer.style.display = 'flex';
    const counts = { all: catalog.length };
    for (const item of catalog) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    const catHtml = categories
      .map(
        (c) => `
        <button class="chip ${uiState.category === c.id ? 'active' : ''}" data-action="select-cat" data-cat="${escapeHtml(
          c.id
        )}">
          <span>${escapeHtml(c.label)}</span>
          <span class="chip-count">${counts[c.id] || 0}</span>
        </button>
      `
      )
      .join('');
    const filterHtml = `
      <button class="chip ${uiState.onlyOfficial ? 'active' : ''}" data-action="toggle-official">仅看官方</button>
      <button class="chip ${uiState.onlyUninstalled ? 'active' : ''}" data-action="toggle-uninstalled">仅看未安装</button>
    `;
    chipsContainer.innerHTML = catHtml + filterHtml;
  } else {
    chipsContainer.style.display = 'none';
  }

  if (uiState.tab === 'installed') {
    const installedList = getFilteredInstalled();
    if (installedList.length === 0) {
      root.innerHTML = '<div class="empty-state">没有匹配的本地已安装插件。</div>';
      return;
    }
    root.innerHTML = `
      <section class="cat-section">
        <div class="cat-header">
          <h3 class="cat-title">本地已安装插件<span class="cat-en">Installed (${installedList.length})</span></h3>
        </div>
        <div class="plugin-grid">${installedList.map(renderInstalledCard).join('')}</div>
      </section>
    `;
    return;
  }

  // Marketplace tab
  const filtered = getFilteredCatalog();
  if (filtered.length === 0) {
    root.innerHTML = `
      <div class="empty-state">
        <p style="margin:0 0 10px;">没有找到匹配 “${escapeHtml(uiState.query)}” 的插件。</p>
        <button class="btn btn-primary" data-action="open-translator">粘贴英文简介快速翻译 / 收录新插件</button>
      </div>
    `;
    return;
  }

  const showFeatured =
    !uiState.query.trim() &&
    uiState.category === 'all' &&
    !uiState.onlyOfficial &&
    !uiState.onlyUninstalled;

  let html = showFeatured ? renderFeaturedBanner() : '';

  if (uiState.category === 'all' && !uiState.query.trim()) {
    // Group by categories
    for (const cat of categories) {
      if (cat.id === 'all') continue;
      const items = filtered.filter((item) => item.category === cat.id);
      if (items.length === 0) continue;
      html += `
        <section class="cat-section">
          <div class="cat-header">
            <h3 class="cat-title">${escapeHtml(cat.label)}<span class="cat-en">${escapeHtml(
        cat.enLabel
      )} · ${items.length}</span></h3>
          </div>
          <div class="plugin-grid">${items.map(renderCatalogCard).join('')}</div>
        </section>
      `;
    }
  } else {
    html += `
      <section class="cat-section">
        <div class="cat-header">
          <h3 class="cat-title">筛选结果<span class="cat-en">共 ${filtered.length} 款</span></h3>
        </div>
        <div class="plugin-grid">${filtered.map(renderCatalogCard).join('')}</div>
      </section>
    `;
  }

  root.innerHTML = html;
}

// === Detail & Edit Modal ===
function openDetailModal(item, isInstalledItem) {
  const backdrop = document.getElementById('modal-backdrop');
  const body = document.getElementById('modal-body');
  const key = isInstalledItem ? item.dir : item.id;
  const catalogId = isInstalledItem ? item.catalogId : item.id;

  body.innerHTML = `
    <div class="modal-head">
      <div>
        <h3 class="modal-title">${escapeHtml(item.zhName || item.displayName || item.name)}</h3>
        <div class="card-en-name">${escapeHtml(item.name)}${
    isInstalledItem ? ` · 目录: ${escapeHtml(item.dir)}` : ''
  }</div>
      </div>
      <button class="btn btn-ghost" data-action="close-modal">✕</button>
    </div>

    ${
      catalogId
        ? `<div class="field">
            <label>官方目录 ID（Catalog ID）</label>
            <div class="code-box">${escapeHtml(catalogId)}</div>
          </div>`
        : ''
    }

    ${
      item.enDesc
        ? `<div class="field">
            <label>英文原文简介</label>
            <div class="code-box" style="font-family:inherit;">${escapeHtml(item.enDesc)}</div>
          </div>`
        : ''
    }

    <div class="field">
      <label>中文名称（可自定义并持久缓存）</label>
      <input id="edit-zh-name" type="text" value="${escapeHtml(item.zhName || item.name)}" />
    </div>

    <div class="field">
      <label>中文简介（可自定义或点击自动翻译）</label>
      <textarea id="edit-zh-desc">${escapeHtml(item.zhDesc || '')}</textarea>
    </div>

    <div class="field">
      <label>个人使用备注（可选）</label>
      <input id="edit-notes" type="text" placeholder="例如：团队项目必装、需要公司账号登录..." value="${escapeHtml(
        item.notes || ''
      )}" />
    </div>

    <div class="modal-foot">
      ${
        item.enDesc
          ? `<button class="btn" id="btn-modal-translate">自动翻译英文原文</button>`
          : ''
      }
      ${
        catalogId && !item.installed
          ? `<button class="btn" id="btn-modal-install">${
              uiState.canSendMessage ? '+ 请求安装卡片' : '+ 复制安装口令'
            }</button>`
          : ''
      }
      <button class="btn btn-primary" id="btn-modal-save">保存中文配置</button>
    </div>
  `;

  backdrop.classList.remove('hidden');

  const transBtn = document.getElementById('btn-modal-translate');
  if (transBtn) {
    transBtn.onclick = async () => {
      transBtn.disabled = true;
      transBtn.textContent = '翻译中...';
      try {
        const res = await app.callServerTool({
          name: 'translate_text',
          arguments: { text: item.enDesc, targetLang: 'zh-CN' },
        });
        if (res?.structuredContent?.translatedText) {
          document.getElementById('edit-zh-desc').value = res.structuredContent.translatedText;
          showToast('已生成中文译文，点击“保存中文配置”即可持久化');
        }
      } catch (err) {
        showToast(err?.message || '自动翻译失败', 3400);
      } finally {
        transBtn.disabled = false;
        transBtn.textContent = '自动翻译英文原文';
      }
    };
  }

  const instBtn = document.getElementById('btn-modal-install');
  if (instBtn) {
    instBtn.onclick = () => handleInstallAction(item);
  }

  document.getElementById('btn-modal-save').onclick = async () => {
    const zhName = document.getElementById('edit-zh-name').value.trim();
    const zhDesc = document.getElementById('edit-zh-desc').value.trim();
    const notes = document.getElementById('edit-notes').value.trim();
    try {
      const res = await app.callServerTool({
        name: 'save_translation',
        arguments: { key, zhName, zhDesc, notes },
      });
      if (res?.structuredContent?.state) {
        applyStatePayload(res.structuredContent.state);
      }
      closeModal();
      showToast('已保存到本地持久化缓存');
    } catch (err) {
      showToast(`保存失败：${err?.message || '未知错误'}`);
    }
  };
}

// === Quick Translator & Add Plugin Modal ===
function openTranslatorModal() {
  const backdrop = document.getElementById('modal-backdrop');
  const body = document.getElementById('modal-body');
  const cats = (uiState.data?.categories || []).filter((c) => c.id !== 'all');

  body.innerHTML = `
    <div class="modal-head">
      <div>
        <h3 class="modal-title">粘贴英文快速翻译 / 收录新插件</h3>
        <div class="card-en-name">遇到原生插件页的新增英文插件？粘贴进来即可翻译并永久收录</div>
      </div>
      <button class="btn btn-ghost" data-action="close-modal">✕</button>
    </div>

    <div class="field">
      <label>插件英文名称</label>
      <input id="new-en-name" type="text" placeholder="例如：Slack / GitHub / Snowflake" />
    </div>

    <div class="field">
      <label>粘贴插件英文简介</label>
      <textarea id="new-en-desc" placeholder="直接从原生 Marketplace 页面复制英文描述粘贴到这里..."></textarea>
    </div>

    <div class="field" style="display:flex;justify-content:flex-end;">
      <button class="btn btn-primary" id="btn-run-quick-trans">立即翻译成中文</button>
    </div>

    <div class="field">
      <label>中文译名（收录时必填）</label>
      <input id="new-zh-name" type="text" placeholder="例如：Slack 团队消息协作" />
    </div>

    <div class="field">
      <label>中文翻译结果</label>
      <textarea id="new-zh-desc" placeholder="点击上方“立即翻译成中文”后自动填充，也可以手工润色..."></textarea>
    </div>

    <div class="field">
      <label>分类</label>
      <select id="new-cat">
        ${cats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join('')}
      </select>
    </div>

    <div class="field">
      <label>Catalog ID（可选，不填自动生成）</label>
      <input id="new-id" type="text" placeholder="例如：antigravity-plugins-partners/plugin/slack" />
    </div>

    <div class="modal-foot">
      <button class="btn" data-action="close-modal">关闭</button>
      <button class="btn btn-primary" id="btn-save-new-plugin">永久收录到中文市场</button>
    </div>
  `;

  backdrop.classList.remove('hidden');

  document.getElementById('btn-run-quick-trans').onclick = async () => {
    const enDesc = document.getElementById('new-en-desc').value.trim();
    const enName = document.getElementById('new-en-name').value.trim();
    if (!enDesc && !enName) {
      showToast('请先输入或粘贴英文内容');
      return;
    }
    const btn = document.getElementById('btn-run-quick-trans');
    btn.disabled = true;
    btn.textContent = '翻译中...';
    try {
      const textToTranslate = enDesc || enName;
      const res = await app.callServerTool({
        name: 'translate_text',
        arguments: { text: textToTranslate, targetLang: 'zh-CN' },
      });
      if (res?.structuredContent?.translatedText) {
        document.getElementById('new-zh-desc').value = res.structuredContent.translatedText;
        if (enName && !document.getElementById('new-zh-name').value.trim()) {
          document.getElementById('new-zh-name').value = enName;
        }
        showToast('翻译完成！');
      }
    } catch (err) {
      showToast(err?.message || '翻译失败', 3600);
    } finally {
      btn.disabled = false;
      btn.textContent = '立即翻译成中文';
    }
  };

  document.getElementById('btn-save-new-plugin').onclick = async () => {
    const name = document.getElementById('new-en-name').value.trim();
    const zhName = document.getElementById('new-zh-name').value.trim() || name;
    const enDesc = document.getElementById('new-en-desc').value.trim();
    const zhDesc = document.getElementById('new-zh-desc').value.trim();
    const category = document.getElementById('new-cat').value;
    const customId =
      document.getElementById('new-id').value.trim() ||
      `custom/plugin/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || Date.now()}`;

    if (!name || !zhDesc) {
      showToast('请至少填写“插件英文名称”和“中文翻译结果”');
      return;
    }
    try {
      const res = await app.callServerTool({
        name: 'add_custom_catalog_item',
        arguments: { id: customId, name, zhName, enDesc, zhDesc, category, vendor: 'custom' },
      });
      if (res?.structuredContent?.state) {
        applyStatePayload(res.structuredContent.state);
      }
      closeModal();
      showToast(`已收录 ${zhName} 到本地中文市场`);
    } catch (err) {
      showToast(`收录失败：${err?.message || '未知错误'}`);
    }
  };
}

function closeModal() {
  document.getElementById('modal-backdrop')?.classList.add('hidden');
}

function bindEvents() {
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.tab = btn.dataset.tab;
      render();
    });
  });

  document.getElementById('btn-bilingual').addEventListener('click', () => {
    uiState.bilingual = !uiState.bilingual;
    render();
  });

  document.getElementById('btn-translator').addEventListener('click', () => {
    openTranslatorModal();
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    refreshState(false);
  });

  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', (e) => {
    uiState.query = e.target.value;
    render();
  });

  document.getElementById('clear-search').addEventListener('click', () => {
    uiState.query = '';
    searchInput.value = '';
    render();
    searchInput.focus();
  });

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });

  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'close-modal') {
      closeModal();
      return;
    }
    if (action === 'open-translator') {
      openTranslatorModal();
      return;
    }
    if (action === 'select-cat') {
      uiState.category = target.dataset.cat;
      render();
      return;
    }
    if (action === 'toggle-official') {
      uiState.onlyOfficial = !uiState.onlyOfficial;
      render();
      return;
    }
    if (action === 'toggle-uninstalled') {
      uiState.onlyUninstalled = !uiState.onlyUninstalled;
      render();
      return;
    }
    if (action === 'select-featured') {
      uiState.featuredIndex = Number(target.dataset.idx) || 0;
      render();
      return;
    }
    if (action === 'install') {
      const item = (uiState.data?.catalog || []).find((c) => c.id === target.dataset.id);
      if (item) handleInstallAction(item);
      return;
    }
    if (action === 'detail') {
      const item = (uiState.data?.catalog || []).find((c) => c.id === target.dataset.id);
      if (item) openDetailModal(item, false);
      return;
    }
    if (action === 'edit-installed') {
      const item = (uiState.data?.installed || []).find((c) => c.dir === target.dataset.dir);
      if (item) openDetailModal(item, true);
      return;
    }
    if (action === 'translate-installed') {
      const item = (uiState.data?.installed || []).find((c) => c.dir === target.dataset.dir);
      if (item) handleAutoTranslateInstalled(item);
      return;
    }
    if (action === 'manage-installed') {
      const item = (uiState.data?.installed || []).find((c) => c.dir === target.dataset.dir);
      if (item) handleManageInstalled(item);
      return;
    }
  });
}

async function bootstrap() {
  bindEvents();

  // Register MCP App handlers BEFORE connect()
  app.ontoolinput = () => {
    uiState.loading = true;
    render();
  };

  app.ontoolresult = (result) => {
    if (result?.structuredContent) {
      applyStatePayload(result.structuredContent);
    }
  };

  app.onhostcontextchanged = (ctx) => {
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  };

  await app.connect();

  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  const caps = app.getHostCapabilities();
  uiState.canSendMessage = Boolean(caps?.message);

  // If toolresult has not arrived yet (e.g., direct reload), pull live state from server
  if (!uiState.data) {
    await refreshState(true);
  } else {
    render();
  }
}

bootstrap().catch((err) => {
  const root = document.getElementById('content-area');
  if (root) {
    root.innerHTML = `<div class="empty-state">初始化失败：${escapeHtml(err?.message || String(err))}</div>`;
  }
});
