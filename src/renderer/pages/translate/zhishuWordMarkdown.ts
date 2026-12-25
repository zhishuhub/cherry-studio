const FENCE = /^\s*(?:```|~~~)/
const LIST_ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\S/
const QUOTE = /^\s*>/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/

type LineKind = 'plain' | 'list' | 'quote' | 'table'

/**
 * Translated text as Markdown for the Word export, which reads a single line break as a space and an indented line as
 * code. Every plain line becomes its own paragraph, as on screen; lists, tables, quotes and code stay together.
 */
export function toWordMarkdown(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const result: string[] = []
  let inFence = false
  /** The line above, or null after an empty line, a code block or at the start. */
  let above: LineKind | null = null
  let inList = false
  let inTable = false

  lines.forEach((line, index) => {
    if (FENCE.test(line)) {
      if (!inFence && above) result.push('')
      inFence = !inFence
      above = null
      result.push(line)
      return
    }
    if (inFence) {
      result.push(line)
      return
    }
    if (!line.trim()) {
      above = null
      inTable = false
      result.push('')
      return
    }

    // A table starts with its header row, the line above the |---|---| one.
    if (!inTable) inTable = line.includes('|') && TABLE_SEPARATOR.test(lines[index + 1] ?? '')
    else if (!line.includes('|')) inTable = false

    const kind: LineKind = inTable ? 'table' : LIST_ITEM.test(line) ? 'list' : QUOTE.test(line) ? 'quote' : 'plain'
    const continuesList = kind === 'plain' && inList && /^(?: {2}|\t)/.test(line)
    if (above && !continuesList && (kind === 'plain' || kind !== above)) result.push('')
    inList = kind === 'list' || continuesList
    above = kind
    result.push(kind === 'plain' && !continuesList ? line.replace(/^[ \t]+/, '') : line)
  })

  return result.join('\n')
}
