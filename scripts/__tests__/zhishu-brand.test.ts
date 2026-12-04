import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { encodeIcns, encodeIco, ICNS_TYPES, rebrandText, trayMarkSvg } from '../zhishu-brand.mjs'

const root = path.resolve(__dirname, '../..')
const rebrandedFile = (file: string) => rebrandText(readFileSync(path.join(root, file), 'utf8'))

describe('rebrandText', () => {
  it('renames what users see and the identities that keep the two apps apart', () => {
    expect(rebrandText("isZhishuManaged() ? '智枢工作台' : 'Cherry Studio'")).toBe(
      "isZhishuManaged() ? '灵枢工作台' : 'Cherry Studio'"
    )
    expect(rebrandText('https://zhishuhub.com/apps/zsgzt262')).toBe('https://lingshu.yituohub.com/apps/lsgzt262')
    expect(rebrandText("'Zhishu Workbench' 'Zhishu Assistant' 'ZhishuStudio' '.zhishustudio'")).toBe(
      "'Lingshu Workbench' 'Lingshu Assistant' 'LingshuStudio' '.lingshustudio'"
    )
  })

  it('leaves identifiers, module paths and the source repository alone', () => {
    const code = [
      "import { ZhishuGate } from './zhishu/ZhishuGate'",
      'loginToZhishu(site)',
      "const ZHISHU_PROVIDER_ID = 'zhishu'",
      "homepage: 'https://github.com/zhishuhub/cherry-studio'"
    ].join('\n')
    expect(rebrandText(code)).toBe(code)
  })

  it('gives the Lingshu build its own site, app key, id, scheme and installer GUID', () => {
    const builder = rebrandedFile('electron-builder.zhishu.config.cjs')
    const preset = rebrandedFile('src/shared/data/presets/zhishu.ts')
    const edition = rebrandedFile('src/main/utils/appEdition.ts')

    for (const zhishuOnly of ['https://zhishuhub.com', 'zhishustudio', 'com.zhishuhub.studio', '842119f6-3012', '智枢']) {
      expect(builder).not.toContain(zhishuOnly)
    }
    expect(preset).toContain("ZHISHU_DEFAULT_SITE = 'https://lingshu.yituohub.com'")
    expect(preset).toContain("ZHISHU_APP_KEY = 'lsgzt262'")
    // Windows groups windows and notifications by this id, so the app and its installer must agree.
    const builderAppId = builder.match(/appId: '([^']+)'/)?.[1]
    expect(builderAppId).toBeTruthy()
    expect(edition).toContain(`ZHISHU_APPLICATION_ID = '${builderAppId}'`)
  })
})

describe('icon files', () => {
  const fakePng = (size: number) => Buffer.from(`png-${size}`)

  it('writes an .ico whose directory points at each PNG', () => {
    const sizes = [16, 32, 256]
    const ico = encodeIco(sizes.map((size) => ({ size, png: fakePng(size) })))
    expect(ico.readUInt16LE(2)).toBe(1)
    expect(ico.readUInt16LE(4)).toBe(sizes.length)
    sizes.forEach((size, index) => {
      const entry = 6 + index * 16
      expect(ico.readUInt8(entry)).toBe(size === 256 ? 0 : size)
      const length = ico.readUInt32LE(entry + 8)
      const offset = ico.readUInt32LE(entry + 12)
      expect(ico.subarray(offset, offset + length)).toEqual(fakePng(size))
    })
  })

  it('writes an .icns whose chunks hold the PNG for each type', () => {
    const icns = encodeIcns(new Map(ICNS_TYPES.map(([, size]) => [size, fakePng(size)])))
    expect(icns.toString('latin1', 0, 4)).toBe('icns')
    expect(icns.readUInt32BE(4)).toBe(icns.length)
    let offset = 8
    for (const [type, size] of ICNS_TYPES) {
      expect(icns.toString('latin1', offset, offset + 4)).toBe(type)
      const length = icns.readUInt32BE(offset + 4)
      expect(icns.subarray(offset + 8, offset + length)).toEqual(fakePng(size))
      offset += length
    }
    expect(offset).toBe(icns.length)
  })

  it('turns the logo into a one-color menu bar mark without its background tile', () => {
    const logo =
      '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0F1F1B"/>' +
      '<path d="M32 13a19 19 0 0 1 19 19" stroke="#34C8A4"/><circle cx="32" cy="32" r="6.5" fill="#E6FBF4"/></svg>'
    expect(trayMarkSvg(logo, '#000')).toBe(
      '<svg viewBox="0 0 64 64"><path d="M32 13a19 19 0 0 1 19 19" stroke="#000"/>' +
        '<circle cx="32" cy="32" r="6.5" fill="#000"/></svg>'
    )
  })
})
