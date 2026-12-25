import { describe, expect, it } from 'vitest'

import { rememberZhishuSkillExample, takeZhishuSkillExample } from '@renderer/services/zhishuSkillExample'
import type { InstalledSkill } from '@shared/data/types/agent'
import { zhishuSkillCardSchema } from '@shared/ipc/schemas/zhishu'

import { installedCardSkill } from '../zhishuSkillTry'

const packCard = zhishuSkillCardSchema.parse({
  id: 'skill-short-drama-studio',
  kind: 'skill',
  configuration_name: 'short-drama、short-drama- 开头的技能',
  category: 'video',
  title: '短剧工作室',
  summary: '写短剧',
  repo_url: 'https://github.com/owner/kit',
  install_prompt: 'install it',
  desktop_install: {
    skill_dirs: [
      'https://github.com/owner/kit/tree/main/skills/short-drama-edit',
      'https://github.com/owner/kit/tree/main/skills/short-drama'
    ]
  }
})

const skill = (folderName: string, sourceUrl: string | null = null): InstalledSkill => ({
  id: `id-${folderName}`,
  name: folderName,
  description: null,
  folderName,
  source: 'marketplace',
  sourceUrl,
  namespace: null,
  author: null,
  version: null,
  sourceTags: [],
  contentHash: 'hash',
  isGlobalEnabled: true,
  mirrorEnabled: false,
  isEnabled: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
})

describe('installedCardSkill', () => {
  it('tries a pack with its lead skill, not with whichever folder is listed first', () => {
    expect(installedCardSkill(packCard, [skill('short-drama-edit'), skill('short-drama')])?.folderName).toBe(
      'short-drama'
    )
  })

  it('is not installed while one skill of the pack is missing', () => {
    expect(installedCardSkill(packCard, [skill('short-drama')])).toBeUndefined()
  })

  it('prefers the folder installed from the card over another skill with the same folder name', () => {
    const single = {
      ...packCard,
      configuration_name: 'demo',
      desktop_install: { skill_dirs: ['https://github.com/owner/kit/tree/main/skills/demo'] }
    }
    const other = { ...skill('demo', 'https://github.com/someone/else/blob/main/demo/SKILL.md'), id: 'other' }
    const own = { ...skill('demo_2', 'https://github.com/owner/kit/blob/main/skills/demo/SKILL.md'), id: 'own' }

    expect(installedCardSkill(single, [other, own])?.id).toBe('own')
  })

  it('has nothing to try for a card that cannot be installed in one click', () => {
    const manual = { ...packCard, configuration_name: 'demo', desktop_install: null, repo_url: 'https://example.com' }

    expect(installedCardSkill(manual, [skill('demo')])).toBeUndefined()
  })
})

describe('zhishu skill example', () => {
  it('hands the example over once', () => {
    rememberZhishuSkillExample('skill-1', ' 帮我把这段话改得像人写的 ')

    expect(takeZhishuSkillExample('skill-1')).toBe('帮我把这段话改得像人写的')
    expect(takeZhishuSkillExample('skill-1')).toBeUndefined()
  })

  it('keeps nothing for a card without an example', () => {
    rememberZhishuSkillExample('skill-1', '旧的例句')
    rememberZhishuSkillExample('skill-1', null)

    expect(takeZhishuSkillExample('skill-1')).toBeUndefined()
  })
})
