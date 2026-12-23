---
name: skills-manager
description: '搜索、安装或创建 Agent Skill；用户说“find a skill”“搜索技能”“帮我做个 skill”或想扩展能力时使用。'
---

# Skills Manager

## 搜索和安装

**优先复用**: `find-skills` 可用时先调用它完成搜索、质量检查和安装确认；不可用时按下面的流程直接用技能工具。

**只用技能工具**: 搜索和安装都走 `extensions` 服务的 `search_skills` → `install_skill`，搜的是智枢技能广场（用户也可以在侧边栏「技能广场」里自己看）。不要运行 `npx skills`、`git clone` 或任何包管理器，那样装的技能不会登记到应用里。

**搜索**: 理解需求→提取关键词→`search_skills`→展示名称/功能/来源。用户给了 GitHub 上某个 `SKILL.md` 的链接时，把链接直接传给 `search_skills`。

**安装**: Skills 是第三方代码有完整权限，必须: 展示安全警告→提供源码链接→用户确认→把所选结果的 `install_source` 原样传给 `install_skill`

**无结果**: 告知→先尝试直接完成→可复用流程再建议创建自定义 Skill

## 创建 Skills

1. 先确认现有 Skill 无法满足需求，并判断这是不是值得复用的流程；一次性任务直接完成，不强行创建 Skill。
2. 检查可用 Skill 列表。`skill-creator` 可用时必须调用它，并完整遵循其需求澄清、初始化、编辑、验证和迭代流程；不要绕过它直接手写 `SKILL.md`。
3. `skill-creator` 不可用时，告诉用户可以在设置的技能页打开「做技能」后再来，不要用 `npx skills init` 等命令行工具代替。
4. 创建后至少验证 frontmatter、触发描述和一个真实用例；验证失败就修正后重跑。
