import { describe, expect, it } from 'vitest'

import { zhishuSkillCardSchema } from '@shared/ipc/schemas/zhishu'
import { githubSkillDirTarget, zhishuSkillTargets } from '@shared/utils/zhishuSkillCard'

const card = (skillDirs: string[]) =>
  zhishuSkillCardSchema.parse({
    id: 'skill-demo',
    kind: 'skill',
    configuration_name: 'demo',
    category: 'video',
    title: 'Demo',
    summary: 'Demo skill',
    repo_url: 'https://github.com/owner/demo',
    install_prompt: 'install it',
    desktop_install: { skill_dirs: skillDirs }
  })

describe('githubSkillDirTarget', () => {
  it('installs a skill folder under its own folder name', () => {
    expect(githubSkillDirTarget('https://github.com/owner/repo/tree/main/skills/seedance-tvc')).toEqual({
      installSource: 'github:https://github.com/owner/repo/blob/main/skills/seedance-tvc/SKILL.md',
      sourceUrl: 'https://github.com/owner/repo/blob/main/skills/seedance-tvc/SKILL.md',
      folderName: 'seedance-tvc'
    })
  })

  it('installs a repository-root skill under the repository name', () => {
    expect(githubSkillDirTarget('https://github.com/owner/short-drama-factory/tree/master')).toEqual({
      installSource: 'github:https://github.com/owner/short-drama-factory/blob/master/SKILL.md',
      sourceUrl: 'https://github.com/owner/short-drama-factory/blob/master/SKILL.md',
      folderName: 'short-drama-factory'
    })
  })

  it('rejects links that are not a GitHub folder', () => {
    expect(githubSkillDirTarget('https://github.com/owner/repo')).toBeNull()
    expect(githubSkillDirTarget('https://example.com/owner/repo/tree/main/skill')).toBeNull()
  })
})

describe('zhishuSkillTargets', () => {
  it('installs every folder the site lists, root skills included', () => {
    const targets = zhishuSkillTargets(
      card(['https://github.com/owner/demo/tree/main', 'https://github.com/owner/kit/tree/main/agents/skills/a'])
    )

    expect(targets.map((target) => target.installSource)).toEqual([
      'github:https://github.com/owner/demo/blob/main/SKILL.md',
      'github:https://github.com/owner/kit/blob/main/agents/skills/a/SKILL.md'
    ])
  })
})
