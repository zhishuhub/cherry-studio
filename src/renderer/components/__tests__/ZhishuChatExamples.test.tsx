import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Assistant } from '@shared/data/types/assistant'

import ZhishuChatExamples from '../ZhishuChatExamples'

const mocks = vi.hoisted(() => ({ prefill: vi.fn(), openRoute: vi.fn() }))

vi.mock('@renderer/services/mainWindowNavigation', () => ({ openRoute: mocks.openRoute }))
vi.mock('@renderer/components/composer/variants/shared/useComposerPrefill', () => ({
  requestComposerPrefill: mocks.prefill
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const assistantWith = (prompt: string, enableGenerateImage: boolean) =>
  ({ id: 'a1', prompt, settings: { enableGenerateImage } }) as Assistant

const card = (id: string) => screen.queryByRole('button', { name: new RegExp(`zhishu.examples.chat.${id}.title`) })

describe('ZhishuChatExamples', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    MockUsePreferenceUtils.resetMocks()
    MockUsePreferenceUtils.setPreferenceValue('feature.paintings.default_model_id', 'zhishu::gpt-image')
  })
  afterEach(cleanup)

  it('offers a picture only when the assistant may draw one', () => {
    const { rerender } = render(<ZhishuChatExamples topicId="t" assistantId="a1" assistant={assistantWith('', true)} />)
    expect(card('draw')).toBeInTheDocument()
    expect(card('rewrite')).not.toBeInTheDocument()

    rerender(<ZhishuChatExamples topicId="t" assistantId="a1" assistant={assistantWith('', false)} />)
    expect(card('draw')).not.toBeInTheDocument()
    expect(card('rewrite')).toBeInTheDocument()
  })

  it('offers no picture when the site has no model to draw one with', () => {
    MockUsePreferenceUtils.setPreferenceValue('feature.paintings.default_model_id', null)
    render(<ZhishuChatExamples topicId="t" assistantId="a1" assistant={assistantWith('', true)} />)
    expect(card('draw')).not.toBeInTheDocument()
    expect(card('rewrite')).toBeInTheDocument()
  })

  it('leaves an assistant with its own instructions, or one still loading, without examples', () => {
    const { container, rerender } = render(<ZhishuChatExamples topicId="t1" assistantId="a1" />)
    expect(container).toBeEmptyDOMElement()

    rerender(<ZhishuChatExamples topicId="t1" assistantId="a1" assistant={assistantWith('You translate.', true)} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('fills in the text of the picked card and links to the agents', async () => {
    render(<ZhishuChatExamples topicId="t1" />)
    await userEvent.click(card('reply')!)
    expect(mocks.prefill).toHaveBeenCalledExactlyOnceWith('t1', 'zhishu.examples.chat.reply.prompt')

    await userEvent.click(screen.getByRole('button', { name: 'zhishu.examples.chat.to_agent' }))
    expect(mocks.openRoute).toHaveBeenCalledExactlyOnceWith('/app/agents')
  })
})
