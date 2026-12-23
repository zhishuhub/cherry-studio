import { afterEach, describe, expect, it, vi } from 'vitest'

import { findZhishuLoginCode, isZhishuManaged, normalizeZhishuSite, zhishuSkillText } from '@shared/data/presets/zhishu'

describe('findZhishuLoginCode', () => {
  const token = 'Ab3_-'.repeat(8) + 'xyz'

  it('takes the code copied on the website, with or without surrounding whitespace', () => {
    expect(findZhishuLoginCode(`WB-2${token}`)).toBe(`WB-2${token}`)
    expect(findZhishuLoginCode(`  WB-K${token}\n`)).toBe(`WB-K${token}`)
  })

  it('ignores other clipboard text, connect codes and cut-off codes', () => {
    expect(findZhishuLoginCode('')).toBeNull()
    expect(findZhishuLoginCode('hello world')).toBeNull()
    expect(findZhishuLoginCode('APP-K234-5678-9ABC')).toBeNull()
    expect(findZhishuLoginCode(`WB-2${token.slice(1)}`)).toBeNull()
    expect(findZhishuLoginCode(`my code is WB-2${token}`)).toBeNull()
  })
})

describe('normalizeZhishuSite', () => {
  it('turns what users type for their site into its https origin', () => {
    expect(normalizeZhishuSite('zhishuhub.com')).toBe('https://zhishuhub.com')
    expect(normalizeZhishuSite('  https://sub.example.com/console/keys  ')).toBe('https://sub.example.com')
    expect(normalizeZhishuSite('http://192.168.1.10:3000/')).toBe('http://192.168.1.10:3000')
  })

  it('rejects input that is not a website address', () => {
    expect(normalizeZhishuSite('')).toBeNull()
    expect(normalizeZhishuSite('ftp://example.com')).toBeNull()
    expect(normalizeZhishuSite('https://user:pass@example.com')).toBeNull()
    expect(normalizeZhishuSite('not a site')).toBeNull()
  })
})

describe('isZhishuManaged', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the upstream behavior when the build does not define the switch', () => {
    expect(isZhishuManaged()).toBe(false)
  })

  it('turns on in Zhishu builds', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(isZhishuManaged()).toBe(true)
  })
})

describe('zhishuSkillText', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const toolGuide = { folderName: 'cherry-tool-guide', source: 'builtin', name: 'cherry-tool-guide', description: 'x' }

  it('shows bundled skills under Zhishu names in the UI language', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(zhishuSkillText(toolGuide, 'zh-CN').name).toBe('工具使用指南')
    expect(zhishuSkillText(toolGuide, 'fr-FR').name).toBe('Tool guide')
    expect(zhishuSkillText(toolGuide, 'zh-CN').folderName).toBe('cherry-tool-guide')
  })

  it('leaves installed skills and upstream builds as they are', () => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    expect(zhishuSkillText({ ...toolGuide, source: 'marketplace' }, 'zh-CN').name).toBe('cherry-tool-guide')
    vi.unstubAllGlobals()
    expect(zhishuSkillText(toolGuide, 'zh-CN').name).toBe('cherry-tool-guide')
  })
})
