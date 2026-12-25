import type { SerializedError } from '@renderer/types/error'
import { providerErrorText } from '@renderer/utils/error'
import { getClaudeCodeExitInfo, getErrorHttpStatus } from '@renderer/utils/errorClassifier'
import { redactSecretTokens } from '@shared/utils/redaction'

const MAX_ERROR_WORDS = 2000

// Errors that quote what was sent or answered: keep what went wrong, drop the quote.
const QUOTED_CONTENT: readonly [RegExp, string][] = [
  [/(JSON parsing failed)[\s\S]*/i, '$1'],
  [/(Type validation failed): Value: [\s\S]*?(?=\bError message:|$)/i, '$1. '],
  [/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, '[data]']
]

// The account name in a home folder path, on Windows (also JSON-escaped), macOS and Linux.
const HOME_FOLDER_USER =
  /((?:\b[a-z]:)?[\\/]+(?:Users|home|Documents and Settings)[\\/]+)(?:[^\\/\r\n"'<>|:*?]+(?=[\\/])|[^\\/\s"'<>|:*?]+)/gi

/** The error's own words without what the user sent, keys, or the computer's user name. */
export function cleanErrorWords(text: string): string {
  const unquoted = QUOTED_CONTENT.reduce((result, [pattern, kept]) => result.replace(pattern, kept), text)
  const cleaned = redactSecretTokens(unquoted).replace(HOME_FOLDER_USER, '$1***').trim()
  return cleaned.length > MAX_ERROR_WORDS ? `${cleaned.slice(0, MAX_ERROR_WORDS)}…` : cleaned
}

// Where an error starts quoting data in any other wording: the request, an answer, a web page.
const QUOTED_DATA = /\{|\[\s*["'{[]|<(?:!doctype|html)\b/i

/** `providerErrorText` gives up on errors that quote data; of those only the words before the quote are taken. */
function errorWords(error: SerializedError): string {
  const words = providerErrorText(error)
  if (words) return cleanErrorWords(words)
  return cleanErrorWords(error.message ?? '').split(QUOTED_DATA, 1)[0].trim() || error.name || ''
}

interface ZhishuErrorReportInput {
  /** What the error card says. */
  heading: string
  error?: SerializedError
  modelId?: string
  labels: { model: string; status: string }
}

/**
 * The text the user sends to us or copies, shown to them word for word first. It holds the error, the model and the
 * status only; the request, the stack trace and the conversation stay on this computer.
 */
export function buildZhishuErrorReport({ heading, error, modelId, labels }: ZhishuErrorReportInput): string {
  const words = error ? errorWords(error) : ''
  const status = error && getErrorHttpStatus(error)
  const reference = getClaudeCodeExitInfo(error)?.reference
  return [
    heading,
    words !== heading && words,
    modelId && `${labels.model}: ${modelId}`,
    status !== undefined && `${labels.status}: ${status}`,
    reference && `ref: ${reference}`
  ]
    .filter(Boolean)
    .join('\n')
}
