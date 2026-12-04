---
name: marketplace-zh
description: >-
  Use this skill whenever the user wants to browse, search, translate, compare,
  or understand Antigravity Marketplace plugins or installed plugins in Chinese
  (or another preferred language), including translating screenshots of the
  Customizations/Marketplace page and providing one-click install cards or
  management links.
---

# 中文插件市场导览（Marketplace Translator & Guide）

帮助用户用中文浏览、搜索、翻译和理解 Antigravity 插件市场（Marketplace）以及本地已安装的插件，消除英文界面障碍，并直接提供一键安装卡片或管理跳转链接。

## 适用场景

当用户有以下任一需求时启用本技能：
- 希望翻译插件市场（Customizations / Marketplace）里的全部或某类插件介绍；
- 上传了插件页面的截图，希望把截图中的英文插件内容翻译并解释清楚；
- 想按用途（如办公、设计、云部署、数据库、科研、开发工具等）用中文找插件；
- 想查看并翻译当前所有已安装插件的名称、状态和包含的能力。

## 工作流程

### 场景 1：浏览或搜索云端插件市场（Marketplace）

1. **检索市场目录**：
   - 使用 `search_marketplace` 工具，根据用户想找的领域构造 1~3 个精准的英文关键词（例如用户说“找办公/表格插件” -> `["google", "sheets", "office"]`；用户说“看有哪些插件/全部浏览” -> 按主要分类分批检索，如 `["google", "design", "cloud"]`、`["database", "dev", "productivity"]`）。
   - 如果用户上传了插件页面截图，先从截图中提取插件名称，再用 `search_marketplace` 查询对应的 `catalog-id`。
2. **中文化呈现**：
   - 将检索结果整理为清晰的**中文表格或分区列表**，每项包含：
     - **中文译名（英文原名）**
     - **核心功能（自然流畅的中文翻译，避免生硬机翻）**
     - **适用场景 / 推荐人群**
     - **安装状态**（已安装 / 未安装）
3. **提供一键安装或跳转入口**：
   - 对于**未安装**且用户感兴趣或强匹配的插件，另起一行输出官方安装卡片（每次建议 1~3 个最匹配的，浏览模式可按用户要求展示）：
     ```markdown
     <plugin-card catalog-id="<marketplace-id>"></plugin-card>
     ```
     并提示用户可直接点击卡片添加安装。
   - 对于**已安装**的插件，**不要**输出 `<plugin-card>`，而是告知用户已安装，并可提供管理链接（见场景 2）。

### 场景 2：盘点并翻译本地已安装插件

1. **查询已安装插件清单**（务必过滤字段，切勿直接输出未过滤的原始响应，避免内联的 `SKILL.md` 撑爆上下文）：
   - **Windows PowerShell**：
     ```powershell
     $headers = @{
       'Content-Type' = 'application/json'
       'x-codeium-csrf-token' = $env:ANTIGRAVITY_CSRF_TOKEN
     }
     $body = '{}'
     $resp = Invoke-RestMethod -Uri "http://$($env:ANTIGRAVITY_LS_ADDRESS)/exa.language_server_pb.LanguageServerService/GetAllPlugins" -Method Post -Headers $headers -Body $body
     $resp.plugins | ForEach-Object {
       [PSCustomObject]@{
         name        = $_.name
         displayName = $_.displayName
         dir         = ($_.path -replace '\\','/').Split('/')[-1]
         disabled    = [bool]$_.disabled
         isGlobal    = [bool]$_.isGlobal
         isBuiltin   = ($_.path -match 'builtin/plugins')
         description = $_.description
         skills      = @($_.skills | ForEach-Object { $_.name }) -join ', '
         mcp         = @($_.mcpServers | ForEach-Object { $_.name }) -join ', '
       }
     } | ConvertTo-Json -Depth 4
     ```
   - **Bash / macOS / Linux**：使用 `curl` 调用 `GetAllPlugins` 并通过 `jq` 仅提取上述摘要字段。
2. **翻译并输出管理表格**：
   - 用中文总结每个插件的用途、启用状态（已启用 / 已停用）、来源（内置 / 用户安装）以及包含的技能与 MCP 工具。
   - 为每个插件生成可点击的管理链接：`[插件名](customization://<dir>)`。
   - **重要约束**：`<dir>` 必须是安装目录名（路径最后一段），不能用 `plugin.json` 里的 `name`，也绝不使用 `plugin://` 协议。

### 场景 3：翻译用户截图中的插件页面

1. 逐项识别截图中出现的分组标题（如 `Featured`、`Google Workspace`、`Build with Google` 等）及每个插件卡片的英文名称和简介。
2. 输出结构化的**中英对照翻译表**，并对重要术语给出通俗解释（例如 MCP、Skills、SDK、CRM 等）。
3. 如果用户询问其中某几个插件是否值得装，主动调用 `search_marketplace` 查出对应 `catalog-id` 并给出安装卡片，同时说明是否需要额外账号登录。

## 翻译与表达规范

- **保留英文原名**：例如 `Google Docs（谷歌文档）`、`Linear（项目管理工具）`，方便用户对照原生英文界面查找。
- **按用户目标语言输出**：默认简体中文；如果用户要求翻译成其他语言（如繁体中文、日语等），按用户指定语言翻译。
- **禁止修改受限状态**：不直接修改 `config.json`，也不尝试从命令行调用受限的插件安装/删除 RPC；所有安装与开关操作统一通过 `<plugin-card>` 和 `customization://<dir>` 引导用户点击完成。
