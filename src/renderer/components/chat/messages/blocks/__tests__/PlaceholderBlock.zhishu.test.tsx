import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import PlaceholderBlock from '../PlaceholderBlock'

vi.mock('@shared/data/presets/zhishu', () => ({ isZhishuManaged: () => true }))

const translations: Record<string, string> = {
  'message.tools.placeholder.elapsed.minutes': '{{minutes}} minutes {{seconds}} seconds',
  'message.tools.placeholder.elapsed.seconds': '{{seconds}} seconds',
  'stream.thinking': 'Thinking',
  'zhishu.message.slow_start': 'Still thinking ({{elapsed}} so far)',
  'zhishu.message.slow_start_spoken': 'Spoken: still thinking',
  'zhishu.message.very_slow_spoken': 'Spoken: still waiting',
  'zhishu.message.very_slow': 'Still waiting ({{elapsed}}). Keep waiting, or stop and change the model'
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, number | string>) => {
      const template = translations[key] ?? key
      if (!options) return template
      return Object.entries(options).reduce(
        (result, [name, value]) => result.replace(`{{${name}}}`, String(value)),
        template
      )
    }
  })
}))

const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString()

const waitSeconds = (seconds: number) =>
  act(() => {
    vi.advanceTimersByTime(seconds * 1000)
  })

describe('PlaceholderBlock in the Zhishu build', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the usual label for a reply that has only just started', () => {
    render(<PlaceholderBlock isProcessing createdAt={secondsAgo(0)} status="preparing" />)
    waitSeconds(3)

    expect(screen.getByTestId('message-status-text')).toHaveTextContent('Thinking')
  })

  it('says the model is still thinking and counts the wait once nothing has arrived for a while', () => {
    render(<PlaceholderBlock isProcessing createdAt={secondsAgo(0)} status="preparing" />)
    waitSeconds(45)

    expect(screen.getByTestId('message-status-text')).toHaveTextContent('Still thinking (45 seconds so far)')
  })

  it('says what the user can do once the wait passes a minute', () => {
    render(<PlaceholderBlock isProcessing createdAt={secondsAgo(0)} status="preparing" />)
    waitSeconds(65)

    expect(screen.getByTestId('message-status-text')).toHaveTextContent(
      'Still waiting (1 minutes 5 seconds). Keep waiting, or stop and change the model'
    )
  })

  // The status is a live region: a count in what it says would be read out every second.
  it('gives screen readers each stage once, without the running count', () => {
    render(<PlaceholderBlock isProcessing createdAt={secondsAgo(0)} status="preparing" />)
    const spoken = () => {
      const status = screen.getByRole('status').cloneNode(true) as HTMLElement
      status.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
      return status.textContent
    }

    waitSeconds(12)
    expect(spoken()).toBe('Spoken: still thinking')
    waitSeconds(30)
    expect(spoken()).toBe('Spoken: still thinking')
    waitSeconds(30)
    expect(spoken()).toBe('Spoken: still waiting')
  })

  // A failed reply retried in place keeps its row and the first send's timestamp: the count starts from this wait
  it('counts from when this wait began, not from the message timestamp', () => {
    render(<PlaceholderBlock isProcessing createdAt={secondsAgo(80)} status="preparing" />)
    waitSeconds(1)

    expect(screen.getByTestId('message-status-text')).toHaveTextContent('Thinking')

    waitSeconds(11)
    expect(screen.getByTestId('message-status-text')).toHaveTextContent('Still thinking (12 seconds so far)')
  })

  it('stops counting once the reply has started', () => {
    const { rerender } = render(<PlaceholderBlock isProcessing createdAt={secondsAgo(0)} status="preparing" />)
    waitSeconds(20)
    rerender(<PlaceholderBlock isProcessing createdAt={secondsAgo(20)} status="generating" />)

    expect(screen.getByTestId('message-status-text')).toHaveTextContent('Thinking')
  })
})
