import { net } from 'electron'

import { zhishuAccountService } from '@main/services/zhishu/ZhishuAccountService'
import type { WebSearchExecutionConfig, WebSearchResponse, WebSearchResult } from '@shared/data/types/webSearch'
import { isHttpUrl } from '@shared/utils/url'

import { BaseWebSearchProvider } from '../base/BaseWebSearchProvider'

// Reasoning tokens count against the cap; running out leaves an incomplete response with no answer at all.
const MAX_OUTPUT_TOKENS = 4000

interface ResponsesTextPart {
  type?: string
  text?: string
  annotations?: { type?: string; url?: string; title?: string; start_index?: number }[]
}

interface ResponsesBody {
  status?: string
  output?: { type?: string; content?: ResponsesTextPart[] }[]
}

/**
 * Zhishu Search: a GPT model on the site searches with its built-in web search (`/v1/responses` + `web_search`,
 * on the account's search key), so models without a search of their own get results with no third-party service.
 */
export class ZhishuProvider extends BaseWebSearchProvider {
  async searchKeywords(
    query: string,
    config: WebSearchExecutionConfig,
    httpOptions?: RequestInit
  ): Promise<WebSearchResponse> {
    const key = await zhishuAccountService.getToolKey('search')
    const response = await net.fetch(`${key.baseUrl.replace(/\/+$/, '')}/responses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: key.model,
        // A list of items, not a bare string: Codex-backed channels on the site reject string input with HTTP 400.
        input: [
          {
            type: 'message',
            role: 'user',
            content: [
              {
                type: 'input_text',
                text:
                  `Search the web for: ${query}\n` +
                  'Report the facts you find that bear on it, citing the source of each, in the language of the ' +
                  'search. Stay within what the sources say.'
              }
            ]
          }
        ],
        tools: [{ type: 'web_search' }],
        reasoning: { effort: 'low' },
        max_output_tokens: MAX_OUTPUT_TOKENS,
        stream: false
      }),
      signal: httpOptions?.signal ?? undefined
    })
    if (!response.ok) {
      // A key deleted or disabled on the site: ask for it afresh next time instead of reusing the cached one.
      if (response.status === 401) zhishuAccountService.forgetToolKeys()
      await this.throwHttpError('Zhishu search failed', response)
    }

    const body = (await response.json()) as ResponsesBody
    const parts = (body.output ?? [])
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === 'output_text' && part.text)
    const results: WebSearchResult[] = []
    const seen = new Set<string>()
    for (const part of parts) {
      const text = part.text ?? ''
      for (const citation of part.annotations ?? []) {
        if (citation.type !== 'url_citation' || !citation.url || !isHttpUrl(citation.url) || seen.has(citation.url)) {
          continue
        }
        seen.add(citation.url)
        // Each source carries the paragraph that cites it, so the asking model sees which claim it backs.
        const at = citation.start_index ?? 0
        const end = text.indexOf('\n', at)
        const content = text.slice(text.lastIndexOf('\n', at) + 1, end === -1 ? undefined : end).trim()
        results.push({ title: citation.title || citation.url, url: citation.url, content, sourceInput: query })
      }
    }
    const answer = parts
      .map((part) => part.text)
      .join('\n')
      .trim()
    if (!answer) throw new Error(`Zhishu search returned no answer (status: ${body.status ?? 'unknown'})`)
    if (results.length === 0) {
      results.push({ title: query, url: new URL(key.baseUrl).origin, content: answer, sourceInput: query })
    }

    return {
      query,
      providerId: this.provider.id,
      capability: 'searchKeywords',
      inputs: [query],
      results: results.slice(0, config.maxResults)
    }
  }
}
