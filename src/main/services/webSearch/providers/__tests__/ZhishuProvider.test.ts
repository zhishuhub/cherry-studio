import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { WebSearchProvider } from '@shared/data/preference/preferenceTypes'
import type { WebSearchExecutionConfig } from '@shared/data/types/webSearch'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  getToolKey: vi.fn()
}))

vi.mock('electron', () => ({ net: { fetch: mocks.fetch } }))

vi.mock('@main/services/zhishu/ZhishuAccountService', () => ({
  zhishuAccountService: { getToolKey: mocks.getToolKey, forgetToolKeys: vi.fn() }
}))

import { ApiKeyRotationState } from '../../utils/provider'
import { ZhishuProvider } from '../api/ZhishuProvider'

const provider: WebSearchProvider = {
  id: 'zhishu',
  name: 'Zhishu',
  type: 'api',
  apiKeys: [],
  capabilities: [{ feature: 'searchKeywords' }],
  engines: [],
  basicAuthUsername: '',
  basicAuthPassword: ''
}

const config: WebSearchExecutionConfig = {
  maxResults: 4,
  excludeDomains: [],
  compression: { method: 'none', cutoffLimit: 2000 }
}

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json' } })
}

describe('ZhishuProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getToolKey.mockResolvedValue({ baseUrl: 'https://site.test/v1/', apiKey: 'search-key', model: 'gpt-5.5' })
  })

  it('asks with a list of input items, as Codex-backed channels require, and returns the cited sources', async () => {
    const text = 'Tonight: hotpot is popular.\nSecond fact.'
    mocks.fetch.mockResolvedValue(
      jsonResponse({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text,
                annotations: [{ type: 'url_citation', url: 'https://news.test/a', title: 'A', start_index: 3 }]
              }
            ]
          }
        ]
      })
    )

    const result = await new ZhishuProvider(provider, new ApiKeyRotationState()).searchKeywords('dinner ideas', config)

    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('https://site.test/v1/responses')
    const body = JSON.parse(init.body)
    expect(Array.isArray(body.input)).toBe(true)
    expect(body.input[0]).toMatchObject({ type: 'message', role: 'user' })
    expect(body.input[0].content[0].type).toBe('input_text')
    expect(body.input[0].content[0].text).toContain('dinner ideas')
    expect(result.results).toEqual([
      { title: 'A', url: 'https://news.test/a', content: 'Tonight: hotpot is popular.', sourceInput: 'dinner ideas' }
    ])
  })
})
