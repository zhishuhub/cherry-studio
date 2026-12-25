import { describe, expect, it } from 'vitest'

import { isPathInFolder, toComparablePath } from '../zhishuFilePath'

describe('isPathInFolder', () => {
  it.each([
    ['notes.md', '/work', true],
    ['/work/out/a.pdf', '/work', true],
    ['/work/../etc/hosts', '/work', false],
    ['../secret.txt', '/work', false],
    ['/workshop/a.pdf', '/work', false],
    ['/work (2026)/a.pdf', '/work (2026)', true],
    ['C:\\Users\\me\\Task\\a.xlsx', 'c:/users/me/task', true],
    ['C:/Users/me/Desktop/a.xlsx', 'C:\\Users\\me\\Task', false],
    ['D:\\a.xlsx', 'D:\\', true]
  ])('%s in %s: %s', (path, folder, expected) => {
    expect(isPathInFolder(path, folder)).toBe(expected)
  })
})

describe('toComparablePath', () => {
  it('spells one file one way', () => {
    expect(toComparablePath('out/Report.xlsx', 'C:\\Work')).toBe(toComparablePath('c:/work/OUT/report.xlsx', undefined))
    expect(toComparablePath('/work/e\u0301.pdf', undefined)).toBe(toComparablePath('/work/\u00e9.pdf', undefined))
  })
})
