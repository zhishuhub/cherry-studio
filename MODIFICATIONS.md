# 智枢工作台 — 修改说明 / Modifications

本应用基于开源项目 [Cherry Studio](https://github.com/CherryHQ/cherry-studio)（AGPL-3.0）v2.2.5 修改，修改后的源码在
[zhishuhub/cherry-studio](https://github.com/zhishuhub/cherry-studio) 的 `zhishu` 分支，按 AGPL-3.0 协议分发。原项目的版权与许可证
（[LICENSE](LICENSE)）保持不变。

This app is a modified version of [Cherry Studio](https://github.com/CherryHQ/cherry-studio) (AGPL-3.0) v2.2.5. The modified
source lives on the `zhishu` branch of [zhishuhub/cherry-studio](https://github.com/zhishuhub/cherry-studio) and is
distributed under AGPL-3.0. The original copyright and [LICENSE](LICENSE) are kept.

代码里的修改由 `isZhishuManaged()`（`src/shared/data/presets/zhishu.ts`）控制：构建时定义 `__ZHISHU_MANAGED__`，测试环境不定义，
原项目的行为和测试保持不变。例外是简体中文和英文的界面文案（`src/renderer/i18n/locales/`、`src/main/i18n/locales/` 的 `zh-cn.json`、
`en-us.json`），里面的产品名直接改成了智枢工作台。

Code changes are gated by `isZhishuManaged()`. Builds define `__ZHISHU_MANAGED__`; tests leave it undefined, so the
upstream behavior and its tests are unchanged. The exception is the Simplified Chinese and English UI strings, where the
product name was replaced directly.

## 主要修改 / What changed

| 范围 | 修改 |
| --- | --- |
| 登录 | 首次打开显示登录页，用智枢网站账号在浏览器里授权（PKCE + 本机回调），也可以在应用里直接输账号密码（开了两步验证的账号走浏览器）；网站在「令牌」里建一个「智枢工作台」令牌；不再有原项目的首次引导（`src/main/services/zhishu/`、`src/renderer/windows/main/zhishu/`） |
| 登录失效 | 使用中请求被拒（401）时先向网站核对密钥，确实失效就退出并直接回到登录页，提示「登录已失效」 |
| 服务商 | 只保留一个服务商 `zhishu`（沿用 New API 预设，按模型自动选 OpenAI / Anthropic / Gemini 协议），其他服务商全部隐藏；渲染进程不能新建、修改、删除服务商；模型列表跟着网站，每次启动同步 |
| 设置 | 「模型服务」换成「智枢账号」页（账号、站点、余额、充值、令牌、刷新模型、退出登录）；「关于」换成智枢版（检查网站上的版本、问题反馈去网站应用页）；个人资料页去掉 Cherry 账号和订阅；设置搜索不再收录被替换的两页的原词条 |
| 功能 | 隐藏小程序、知识库、统一网关（API 网关）、更新日志页、设备连接（原项目手机端）；「本地智能体」（侧边栏叫「智枢编程助手」）只列 Claude Code、Codex、OpenCode（走 Gemini 分组）、Grok Build、DeepSeek Harness，启动时直接连网站、用网站给该工具发的单独令牌（绑在该系列模型分组上），不改 CLI 自己的配置文件，模型只从这个分组里选，没选时用网站一键配置的默认模型，不显示 CLI 自带账号登录；设置里少用的几页（本地模型、语音、频道、截图、依赖）收进「高级」；首次登录弹欢迎引导（Windows 上关掉引导时顺带打开划词助手；macOS 要先给辅助功能权限，仍在设置里手动打开）；账号页显示今日和本月花费；用量页和消息详情不显示按官方标价估算的金额，改去网站看实际花费；「市场」换成网站的技能广场（按网站给的 `desktop_install` 一键装 MCP 工具和技能，旧站点退回解析安装指令；装不了的复制安装指令交给智能体；生图类技能可一键领生图密钥；装好的技能对所有已有智能体直接打开，装好的 MCP 工具自动加给智枢助手）；设置里搜技能和智能体的找技能工具只搜智枢技能广场（GitHub 链接照样能装）；没有可用 git 时从 GitHub 压缩包安装技能；余额不足每天提醒一次；通知中心的「官方」公告来自网站（系统公告和公告列表）；内置助手不带诊断和问题报告工具；联网搜索不接第三方搜索服务：Claude、Gemini 模型用自带搜索，其余模型由网站上的 GPT 代为搜索（智枢联网搜索，单独一把令牌，按次扣费），读网页直接抓取；问题报告不再上传到原项目服务器，改为打开网站上的应用页；错误诊断用账号的默认模型（不受原项目的数据收集开关限制）；余额不足的提示可以直接去网站充值；绘画页固定用网站「生图一键配置」那把令牌，只列生图分组里的模型，花费单独记；账号菜单里的「使用帮助」打开网站上的应用页（原项目的帮助菜单隐藏） |
| 更新 | 不连原项目的更新源和更新日志；Windows 凭账号密钥向网站要新版安装包（`/api/apps/connect/update`），在应用里下载、按 SHA-256 校验后重启安装；macOS 在「关于」里对比网站上的版本，引导去网站下载；没登录时登录页也会比对网站上的版本，有新版就提示去网站下载 |
| 遥测 | 不初始化 Sentry，不启动 PostHog 统计，不拉取原项目公告，不同步 CherryIN 模型，模型选择器不请求 Cherry 云套餐，不查 IP 所在地（按中国大陆处理），不从原项目仓库更新模型目录（随应用更新）；崩溃和未捕获的报错改为报给智枢网站（`/api/apps/connect/error-report`，主进程崩溃下次启动再报，每次运行同一错误只报一次、最多 10 条），管理员在后台应用管理里按应用查看 |
| 品牌 | 程序名 ZhishuStudio，界面名「智枢工作台」；应用 ID、NSIS GUID、数据目录、深链协议（`zhishustudio://`）都与原版不同，可以和 Cherry Studio 同时安装；更换图标；macOS 菜单、窗口标题、内置助手（智枢助手，不带向原项目提反馈的技能，不建原项目的反馈智能体）、默认助手名、请求头、User-Agent、MCP 客户端名都换成智枢；隐藏指向原项目文档和反馈的入口 |
| 语言 | 界面只提供简体中文和英文，其他系统语言用英文 |
| 发布 | 新增 `electron-builder.zhishu.config.cjs`、`build/zhishu-nsis-installer.nsh` 和 `.github/workflows/zhishu-release.yml`：在 `zhishu` 分支上手动触发，打 Windows（NSIS）、macOS（dmg）安装程序，不签名，不带原项目的更新说明，只打包中英文语言资源；版本取 `package.json`，Release 正文取 `build/zhishu-release-notes/<版本>.md`；Windows 安装包在构建机上静默安装通过、三个平台都打包成功后才建 `v<版本>` 标签并发布；网站每小时查 GitHub 上的最新 Release，比线上新就自动上架（zsgzt262），不用再改网站代码 |

| Area | Change |
| --- | --- |
| Sign-in | The app opens on a login page; the user authorizes with their Zhishu website account in the browser (PKCE with a loopback callback) or types the account and password in the app. The upstream first-run wizard is skipped. |
| Expired sign-in | A request refused with 401 makes the app check the key with the site; when it is revoked the app signs out and returns to the login page with a notice. |
| Providers | A single `zhishu` provider (New API preset, per-model OpenAI / Anthropic / Gemini routing); every other provider is hidden; the renderer cannot create, edit or delete providers; the model list follows the site and syncs on every start. |
| Settings | Model Services becomes the Zhishu Account page (with the balance); About shows the Zhishu build (version check against the site, feedback on the site's app page); the Cherry account and subscription are removed from Profile; settings search drops the upstream rows of the two replaced pages. |
| Features | Mini apps, the knowledge base, the Unified Gateway (API gateway), release notes and device connections are hidden; Local Agents (「智枢编程助手」, Zhishu Coding Assistant, in the sidebar) lists only Claude Code, Codex, OpenCode (for the Gemini group), Grok Build and DeepSeek Harness; at launch they call the site directly on the site's token for that tool (bound to that model family's group) without touching the CLI's own config files, models are picked from that group only (the site's one-click default until one is picked), and the CLI's own account sign-in is hidden; rarely used settings pages (local models, voice, channels, screenshot, dependencies) fold into 「Advanced」; a welcome guide shows after the first sign-in (on Windows closing it also turns on the selection assistant; macOS needs the accessibility grant first, so it stays a manual switch there); the account page shows today's and this month's spend; no list-price cost estimates in usage or message details, actual spend is on the site; the marketplace becomes the site's skill square (one-click install from the site's `desktop_install`, falling back to the install prompt's config block on older sites; the rest hand their install prompt to an agent; image skills fetch an image key in one click; an installed skill is enabled for every existing agent and an installed MCP tool is added to the built-in assistant); skill search in settings and the agent's skill tool search only the Zhishu skill square (GitHub links still install); without a working git, skills install from GitHub's zip archive; a low balance is reported once a day; official announcements in the notification center come from the site; the built-in assistant has no diagnostics or report tools; web search uses no third-party search service: Claude and Gemini models use their built-in search, the rest get results from a GPT model on the site searching for them (Zhishu Search, its own site token, paid per search), and pages are fetched directly; problem reports open the app page on the site instead of uploading to the upstream service; error diagnosis uses the account's default model (not gated by the upstream data-collection switch); the insufficient-balance notice opens the site's top-up page; the painting page always paints with the site's image one-click token and lists only its image group's models, so image spend is counted apart; Help in the account menu opens the app page on the site (the upstream help menu is hidden). |
| Updates | The upstream update feed and release notes are not used. On Windows the app asks the site for the newest installer with the account key, downloads it, verifies its SHA-256 and installs on restart; on macOS About compares with the site's version and links to its download page. The login page also compares versions without a sign-in and points to the download page when a newer one is out. |
| Telemetry | Sentry, PostHog analytics, upstream announcements, CherryIN model sync, Cherry Cloud plan requests, the IP region lookup (treated as mainland China) and upstream model catalog downloads (it updates with the app) are off. Crashes and uncaught errors are reported to the Zhishu site instead (`/api/apps/connect/error-report`; a main-process crash is sent on the next start; each error once per run, at most 10), where admins see them per app. |
| Branding | Program name ZhishuStudio, UI name 智枢工作台; app id, NSIS GUID, data directory and URL scheme (`zhishustudio://`) differ from Cherry Studio so both can be installed; new icons; the macOS menu, window titles, built-in assistant, default assistant name, request headers, User-Agent and MCP client name use the Zhishu name. |
| Languages | Only Simplified Chinese and English; other system languages use English. |
| Release | `electron-builder.zhishu.config.cjs`, `build/zhishu-nsis-installer.nsh` and `.github/workflows/zhishu-release.yml` build unsigned Windows (NSIS) and macOS (dmg) installers when dispatched on the `zhishu` branch, without the upstream release notes; the version comes from `package.json` and the release text from `build/zhishu-release-notes/<version>.md`; the `v<version>` tag and release are created only after every platform packaged and the Windows installer passed a silent install. The site checks the latest GitHub Release every hour and lists a newer one by itself (zsgzt262), with no site code change. |
