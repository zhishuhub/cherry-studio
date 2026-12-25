import { describe, expect, it } from 'vitest'

import { toWordMarkdown } from '../zhishuWordMarkdown'

describe('toWordMarkdown', () => {
  it('makes every line of plain text its own paragraph, so Word does not run them together', () => {
    expect(toWordMarkdown('第一段\n第二段\r\n\r\n第三段')).toBe('第一段\n\n第二段\n\n第三段')
  })

  it('keeps an indented paragraph a paragraph instead of a code block', () => {
    expect(toWordMarkdown('    甲方应当\n\t乙方应当')).toBe('甲方应当\n\n乙方应当')
  })

  it.each([
    ['a list', '- 一\n- 二\n  接着写\n\n1. 甲\n2. 乙'],
    ['a table', '| 名称 | 价格 |\n| --- | ---: |\n| 茶 | 3 |'],
    ['a table without outer bars', '名称 | 价格\n--- | ---\n茶 | 3'],
    ['a quote', '> 第一行\n> 第二行'],
    ['code', '```\n  a\nb\n```']
  ])('leaves %s together', (_kind, markdown) => {
    expect(toWordMarkdown(markdown)).toBe(markdown)
  })

  it('separates text from the list or table next to it', () => {
    expect(toWordMarkdown('清单：\n2. 乙\n3. 丙\n以上')).toBe('清单：\n\n2. 乙\n3. 丙\n\n以上')
    expect(toWordMarkdown('如下\n| a | b |\n|---|---|\n| 1 | 2 |\n完')).toBe(
      '如下\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n完'
    )
  })

  it('does not turn a line above a rule into a heading', () => {
    expect(toWordMarkdown('合同\n---')).toBe('合同\n\n---')
  })
})
