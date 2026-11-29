import type { ZhishuSkillCard } from '@shared/ipc/schemas/zhishu'
import { buildGithubSkillResult } from '@shared/utils/skillMarketplace'

// A folder below the repository root: the library names the installed folder after it (a root skill gets `content`).
const GITHUB_DIR_URL = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/([^/]+)\/(.+?)\/?$/

/** One skill folder of a Zhishu skill card, ready for the skill library's `github:` install. */
export type ZhishuSkillTarget = {
  installSource: string
  /** The installed skill records this URL, so it also tells whether the folder is installed. */
  sourceUrl: string
  /** Folder name the library is expected to use (it sanitizes the same way). */
  folderName: string
}

/** A GitHub skill folder (`https://github.com/<owner>/<repo>/tree/<ref>/<path>`) as an install target. */
export function githubSkillDirTarget(dirUrl: string): ZhishuSkillTarget | null {
  const match = GITHUB_DIR_URL.exec(dirUrl.trim())
  if (!match) return null
  const [, owner, repo, ref, dir] = match
  const result = buildGithubSkillResult(`https://github.com/${owner}/${repo}/blob/${ref}/${dir}/SKILL.md`)
  if (!result?.sourceUrl) return null
  const folderName = (dir.split('/').pop() ?? dir).replace(/[^a-zA-Z0-9_-]/g, '_')
  return { installSource: result.installSource, sourceUrl: result.sourceUrl, folderName }
}

/**
 * The skill folders a Skill card installs: the site's structured list, else (sites that predate it) the one
 * folder its repository link points at, when that folder carries the card's own name and needs no input.
 */
export function zhishuSkillTargets(card: ZhishuSkillCard): ZhishuSkillTarget[] {
  if (card.kind !== 'skill') return []
  const dirs = card.desktop_install?.skill_dirs
  if (dirs?.length) return dirs.flatMap((dir) => githubSkillDirTarget(dir) ?? [])
  if (card.inputs?.length) return []
  const target = githubSkillDirTarget(card.repo_url)
  return target && target.folderName === card.configuration_name ? [target] : []
}
