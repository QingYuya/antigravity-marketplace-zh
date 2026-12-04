# Antigravity Chinese Plugin Marketplace (`marketplace-zh`)

<p align="center">
  <a href="./README.md">简体中文</a> | <strong>English</strong>
</p>

An official-spec **MCP App (SEP-1865)** plugin for **Google Antigravity** that provides a clean, interactive **Chinese / Bilingual Plugin Marketplace & Installed Plugin Manager UI** — accessible both from the left sidebar (full-page view) and the right auxiliary pane (side pane), without modifying or patching the desktop client.

---

## Screenshots

### Chinese Plugin Marketplace Home (Featured Spotlight, Categories & Bilingual Cards)

![Marketplace Home](./docs/screenshots/marketplace-dark.png)

### Instant Bilingual Search & Filtering

![Search & Filter](./docs/screenshots/search-filter.png)

### Installed Plugins Manager & Quick Translate / Add Modal

| Installed Plugins Manager | Quick Translate / Add New Plugin |
| :---: | :---: |
| ![Installed Plugins](./docs/screenshots/installed-tab.png) | ![Quick Translator Modal](./docs/screenshots/translator-modal.png) |

---

## Why This Plugin?

Even when Antigravity's local UI is localized, the built-in `Customizations / Marketplace` catalog fetches English plugin metadata dynamically from remote servers. Furthermore, official Antigravity plugins run in isolated sandboxes and cannot inject scripts into the host's native UI.

`antigravity-marketplace-zh` solves this cleanly within Antigravity's official architecture:
- **Zero client patching**: Survives every Antigravity update safely.
- **Native look & feel**: Uses `@modelcontextprotocol/ext-apps` host theming (`applyDocumentTheme` & `applyHostStyleVariables`) to automatically match Antigravity's light and dark themes.
- **Visual browsing + Agent workflow**: Browse plugins visually in Chinese/English, and trigger official `<plugin-card>` one-click installation directly in chat.

---

## Key Features

- **77+ Official & Partner Plugins (Bilingual Catalog)**: Organized into 10 categories matching the official Marketplace shelves (Google Workspace, Build with Google, Productivity, Design & Media, Cloud Hosting, Developer Tools, Data & Databases, Security & Auth, Science, Business & Legal).
- **Instant Bilingual Search & Filtering**: Filter in real time by Chinese name, English name, description, tags, or catalog ID. Toggle **Bilingual / Chinese-only** mode, **Official Only**, and **Not Installed Only**.
- **Live Local Installed Plugin Scanner**: Automatically scans user-installed and built-in Antigravity plugins on disk, showing enabled/disabled status, bundled Skills / MCP servers / Hooks / Rules, and real installation paths.
- **On-Demand Translation & Persistent Cache**:
  - One-click online translation for newly installed English plugins, cached persistently in `${PLUGIN_DATA}/translations.json`.
  - Built-in **Quick Translate / Add Plugin** modal: paste English descriptions of newly released Marketplace plugins to translate and permanently save them to `${PLUGIN_DATA}/custom_catalog.json`.
  - Edit custom Chinese display names, descriptions, and personal notes for any plugin.
- **Companion Chat Skill (`marketplace-zh`)**: Ask the agent in chat to search, compare, translate Marketplace plugins, or translate screenshots of the native Marketplace page with clickable install cards.

---

## Requirements

- **Google Antigravity** `2.0+` (with Plugin & MCP App support)
- **Node.js** `v18.0.0` or higher (`v20+` / `v24+` recommended)

---

## Installation

### Option 1: Install Directly into Global Plugins Directory (Recommended)

#### Windows (PowerShell)

```powershell
# 1. Clone into Antigravity's global plugins folder (auto-discovered, no manual registration needed)
git clone https://github.com/QingYuya/antigravity-marketplace-zh.git "$env:USERPROFILE\.gemini\config\plugins\marketplace-zh"

# 2. Install runtime dependencies (ui/dist/app.html is pre-built)
Set-Location "$env:USERPROFILE\.gemini\config\plugins\marketplace-zh"
npm install --omit=dev
```

#### macOS / Linux (Bash / Zsh)

```bash
# 1. Clone into Antigravity's global plugins folder
git clone https://github.com/QingYuya/antigravity-marketplace-zh.git ~/.gemini/config/plugins/marketplace-zh

# 2. Install runtime dependencies
cd ~/.gemini/config/plugins/marketplace-zh
npm install --omit=dev
```

### Verify Installation

1. Open Antigravity and go to **Customizations → Installed**. Confirm **中文插件市场 (`marketplace-zh`)** appears and is enabled.
2. If the MCP server has not started automatically, open **More Options (`...`) → MCP Servers** and refresh `marketplace-zh_zh_market` (or restart Antigravity once).

---

## Usage Guide

### 1. Three Ways to Open the Marketplace UI

| Entrypoint | How to Open | Behavior & Recommended Use |
| :--- | :--- | :--- |
| **Auxiliary Side Pane (Recommended)** | Click the **`+`** menu in the right side pane → select **「中文插件市场」** | Connected to the active conversation: clicking **`+ 安装` (Install)** sends a message to the agent to immediately render the official one-click `<plugin-card>` in chat. |
| **Left Sidebar (Full-Page View)** | Click **「中文插件市场」** in Antigravity's left sidebar | Spacious full-window browsing. Since global views have no active conversation, clicking **`+ 获取安装`** copies a ready-to-paste install prompt to your clipboard. |
| **Via Chat** | Type `打开中文插件市场` (or ask to open the Chinese plugin marketplace) | The agent calls `open_zh_marketplace` to launch the UI. |

### 2. Browsing, Searching & Installing

- Use the top-right segmented control to switch between **插件市场 (Marketplace)** and **已安装 (Installed)**.
- Click **双语对照 (Bilingual)** to toggle showing original English descriptions alongside Chinese translations.
- Click any plugin's **详情 (Details)** button to view its full bilingual description, official Catalog ID, edit custom Chinese text, or add personal notes.
- Click **刷新 (Refresh)** after installing new plugins to immediately sync local installation status.

### 3. Translating Locally Installed or Newly Released Plugins

- **Installed tab**: Click **一键翻译 (Translate)** on any newly installed English plugin to translate and cache its Chinese description automatically.
- **Quick Translator modal**: Click **翻译 / 收录 (Translate / Add)** in the top bar, paste any English plugin name and description from the native Marketplace, translate with one click, and optionally save it permanently into your local catalog.

---

## Development & Building from Source

If you modify the UI source (`ui/src/main.js`, `ui/src/styles.css`) or catalog data (`server/catalog.mjs`):

```bash
# Install all dependencies (including esbuild and @modelcontextprotocol/ext-apps)
npm install

# Bundle the self-contained single-file HTML into ui/dist/app.html
npm run build:ui
```

Because the server reads `ui/dist/app.html` on demand, rebuilding the UI takes effect the next time you reopen the pane without restarting the MCP server. After editing `server/*.mjs`, refresh `marketplace-zh_zh_market` under **MCP Servers** settings.

---

## FAQ

<details>
<summary><strong>Q1: The sidebar / side pane entrypoint does not appear right away.</strong></summary>

1. Verify `npm install --omit=dev` completed and `node_modules/@modelcontextprotocol/sdk` exists inside the plugin folder.
2. Make sure `node` (v18+) is available in your system `PATH`.
3. Refresh `marketplace-zh_zh_market` in Antigravity's **MCP Servers** settings or restart the client.
</details>

<details>
<summary><strong>Q2: One-click online translation fails in an offline or restricted network.</strong></summary>

The MCP server calls public translation endpoints (Google Translate with MyMemory fallback). If offline, you can still edit and save custom Chinese descriptions manually via **编辑中文**, or ask the agent in chat to translate using the bundled `marketplace-zh` skill.
</details>

---

## Project Structure

```text
antigravity-marketplace-zh/
├── plugin.json              # Antigravity plugin manifest
├── mcp_config.json          # MCP server launch config (${PLUGIN_ROOT} / ${PLUGIN_DATA})
├── package.json             # Dependencies & build scripts
├── assets/
│   └── logo.svg             # Plugin icon
├── server/
│   ├── index.mjs            # MCP App server (UI resource, plugin scanner, translator & cache)
│   └── catalog.mjs          # Bilingual catalog of 77+ official & partner plugins
├── ui/
│   ├── src/
│   │   ├── main.js          # App frontend built with @modelcontextprotocol/ext-apps
│   │   └── styles.css       # Theme-aware CSS using Antigravity host variables
│   └── dist/
│       └── app.html         # Pre-built single-file HTML (CSP compliant)
├── scripts/
│   └── build-ui.mjs         # esbuild single-file HTML bundler
└── skills/
    └── marketplace-zh/
        └── SKILL.md         # Companion conversational marketplace guide skill
```

---

## License

Released under the [MIT License](./LICENSE). Contributions and PRs for new plugin translations are welcome!
