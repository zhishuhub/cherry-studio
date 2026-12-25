/**
 * Zhishu Workbench (智枢工作台): this build is the official desktop client of the Zhishu
 * website. The user signs in with their website account in the browser; the app then
 * talks to that site only, through a single locked provider.
 *
 * Every Zhishu-specific behavior is gated by `isZhishuManaged()`. Builds define
 * `__ZHISHU_MANAGED__` (see electron.vite.config.ts); tests leave it undefined, so the
 * upstream Cherry Studio behavior and its tests keep working unchanged.
 */

import { LOCAL_EMBEDDING_PROVIDER_ID } from '@shared/data/presets/localEmbedding'

declare const __ZHISHU_MANAGED__: boolean | undefined

export function isZhishuManaged(): boolean {
  return typeof __ZHISHU_MANAGED__ !== 'undefined' && __ZHISHU_MANAGED__
}

/** Product name in text users and models read. */
export const APP_DISPLAY_NAME = isZhishuManaged() ? '智枢工作台' : 'Cherry Studio'
/** Product name where only Latin-1 is allowed (HTTP headers) or other software reads it (MCP client info). */
export const APP_LATIN_NAME = isZhishuManaged() ? 'Zhishu Workbench' : 'Cherry Studio'
/**
 * How backup files start, so the user knows whose they are. Clean-up only counts files starting with it; restore takes
 * any name, so backups made under the upstream name stay where they are and can still be restored.
 */
export const BACKUP_FILE_PREFIX = isZhishuManaged() ? '智枢工作台备份' : 'cherry-studio'

/** The built-in assistant's name and avatar in the Zhishu build, both when seeded and when its package is read. */
export const ZHISHU_ASSISTANT_NAME = { 'en-US': 'Zhishu Assistant', 'zh-CN': '智枢助手' } as const
export const ZHISHU_ASSISTANT_AVATAR = '🤖'

/** UI languages the Zhishu build ships. */
export const ZHISHU_LANGUAGES: readonly string[] = ['zh-CN', 'en-US']

/** Chinese variants use Simplified Chinese, every other language English. */
export function toZhishuLanguage(language: string): 'zh-CN' | 'en-US' {
  return language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** The single provider row that holds the signed-in account. */
export const ZHISHU_PROVIDER_ID = 'zhishu' as const
export const ZHISHU_PROVIDER_NAME = '智枢' as const
/** The provider row reuses the New API preset so per-model protocol routing keeps working. */
export const ZHISHU_PRESET_PROVIDER_ID = 'new-api' as const
/** Local, keyless providers that stay usable next to the Zhishu provider. */
export const ZHISHU_KEPT_PROVIDER_IDS: ReadonlySet<string> = new Set([ZHISHU_PROVIDER_ID, LOCAL_EMBEDDING_PROVIDER_ID])

/**
 * The main site. Users of other sites sign in with a login code copied on their own site, which the main site
 * forwards there, so nothing the user can see or click points here before the app knows the user's site.
 */
export const ZHISHU_DEFAULT_SITE = 'https://zhishuhub.com' as const
/** App Square listing of this app on the website: version check and download page. */
export const ZHISHU_APP_KEY = 'zsgzt262' as const
/** The user manual, the same path on every site. */
export const ZHISHU_MANUAL_PATH = '/docs/workbench/' as const
/** The app's own page, which belongs to no site: names the app where no site should show (headers, OAuth info). */
export const ZHISHU_REPO_URL = 'https://github.com/zhishuhub/cherry-studio' as const
/** Where the installers are published; the link for when the app does not know the user's site yet. */
export const ZHISHU_RELEASES_URL = `${ZHISHU_REPO_URL}/releases/latest` as const

/** Normalizes what the user typed as their site into an http(s) origin, or null when it is not one. */
export function normalizeZhishuSite(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username) return null
  return url.origin
}

/**
 * A login code copied on the website's 工作台 page: `WB-`, the one-character mark of the site that issued it,
 * then a one-time token. Codes always go to the main site, which hands another site's code on to that site,
 * so the app never needs to know or show which site an account belongs to. Same pattern as the website's.
 */
const ZHISHU_LOGIN_CODE = /^WB-[2-9A-Z][A-Za-z0-9_-]{43}$/

/** The login code in what the user copied or pasted (surrounding whitespace ignored), or null when it is not one. */
export function findZhishuLoginCode(text: string): string | null {
  const code = text.trim()
  return ZHISHU_LOGIN_CODE.test(code) ? code : null
}

type SkillText = { name: string; description: string }

/**
 * What the bundled skills are called in the Zhishu build's UI. Their folder names and SKILL.md stay as shipped:
 * the folder name is the skill's id across the app, and the model reads SKILL.md.
 */
const ZHISHU_BUILTIN_SKILL_TEXT: Record<string, Record<'zh-CN' | 'en-US', SkillText>> = {
  'cherry-agent-collaboration': {
    'zh-CN': { name: '智能体协作', description: '让智能体查看其他任务，把一部分活交给别的智能体并跟进结果。' },
    'en-US': {
      name: 'Agent teamwork',
      description: 'Lets the agent read other tasks, hand work to other agents and follow it up.'
    }
  },
  'cherry-agent-management': {
    'zh-CN': { name: '管理智能体', description: '让智能体按你的要求新建助手、调整智能体的设置。' },
    'en-US': {
      name: 'Agent management',
      description: 'Lets the agent create assistants and change agent settings when you ask.'
    }
  },
  'cherry-browser': {
    'zh-CN': {
      name: '操作浏览器',
      description: '让智能体用内置浏览器打开网页、点击、输入、截图。'
    },
    'en-US': {
      name: 'Browser control',
      description: 'Lets the agent open pages, click, type and take screenshots in the built-in browser.'
    }
  },
  'cherry-cli-manager': {
    'zh-CN': { name: '命令行工具', description: '让智能体找到、装好和检查干活要用的命令行工具。' },
    'en-US': {
      name: 'Command-line tools',
      description: 'Lets the agent find, install and check the command-line tools it needs.'
    }
  },
  'cherry-computer': {
    'zh-CN': {
      name: '电脑操作',
      description: '让智能体打开电脑上的软件，查看、输入、点击、截图。需要系统授权，你随时可以叫停。'
    },
    'en-US': {
      name: 'Computer Use',
      description: 'Lets the agent open apps on this computer and look, type, click and take screenshots.'
    }
  },
  'cherry-notifications': {
    'zh-CN': { name: '发消息', description: '你让它发时，把消息或文件发给指定的人。' },
    'en-US': {
      name: 'Notifications',
      description: 'Sends a message or file to the people you name when you ask.'
    }
  },
  'cherry-schedules': {
    'zh-CN': { name: '定时任务', description: '让智能体按你说的时间自动干活，也能改时间、暂停。' },
    'en-US': {
      name: 'Scheduled tasks',
      description: 'Lets the agent work on a schedule you set, and change or pause it.'
    }
  },
  // No longer bundled; older conversations still show it.
  'cherry-tool-guide': {
    'zh-CN': {
      name: '工具使用指南',
      description: '告诉智能体做什么事该用哪个内置工具，比如记忆、定时任务、技能、联网。'
    },
    'en-US': {
      name: 'Tool guide',
      description: 'Tells the agent which built-in tool fits each job, like memory, schedules, skills and the web.'
    }
  },
  'cherry-web-search': {
    'zh-CN': { name: '上网查资料', description: '让智能体上网搜索、读网页，回答时附上来源。' },
    'en-US': {
      name: 'Web research',
      description: 'Lets the agent search the web, read pages and cite its sources.'
    }
  },
  'find-skills': {
    'zh-CN': { name: '找技能', description: '你想让智能体做一件新的事时，帮你找到合适的技能并装好。' },
    'en-US': {
      name: 'Find skills',
      description: 'Finds and installs a fitting skill when you ask the agent for something new.'
    }
  },
  'office-transform': {
    'zh-CN': {
      name: '整理办公文档',
      description: '从 Word、Excel、PPT、PDF 里摘出或改写一部分内容，存成新文件，原文件不动。'
    },
    'en-US': {
      name: 'Office documents',
      description:
        'Pulls out or edits part of a Word, Excel, PowerPoint or PDF file into a new file; the original stays as is.'
    }
  },
  'skill-creator': {
    'zh-CN': { name: '做技能', description: '帮你新建或修改技能，并试一试效果好不好。' },
    'en-US': { name: 'Skill creator', description: 'Helps you create or improve a skill and test how well it works.' }
  }
}

type SkillLike = { folderName: string; source: string; name: string; description: string | null }

/** A bundled skill's name and description as the Zhishu build shows them; other skills and builds keep their own. */
export function zhishuSkillText<T extends SkillLike>(skill: T, language: string): T {
  const text = isZhishuManaged() && skill.source === 'builtin' ? ZHISHU_BUILTIN_SKILL_TEXT[skill.folderName] : undefined
  return text ? { ...skill, ...text[toZhishuLanguage(language)] } : skill
}

/** A skill name as the model passes it; bundled folder names are unique in the library, so they mean the builtin. */
export function zhishuSkillDisplayName(skillName: string, language: string): string {
  return zhishuSkillText({ folderName: skillName, source: 'builtin', name: skillName, description: null }, language)
    .name
}
