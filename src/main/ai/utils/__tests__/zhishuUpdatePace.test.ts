import { afterEach, describe, expect, it, vi } from 'vitest'

import { isUpdateTooSoon } from '../zhishuUpdatePace'

describe('isUpdateTooSoon', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lets one update of each owner through per interval, counted from the last one let through', () => {
    const now = vi.spyOn(performance, 'now')
    const at = (ms: number, owner: object) => {
      now.mockReturnValue(ms)
      return isUpdateTooSoon(owner, 3_000)
    }
    const session = {}
    const other = {}

    expect(at(10, session)).toBe(false)
    expect(at(2_000, session)).toBe(true)
    expect(at(2_000, other)).toBe(false)
    expect(at(3_010, session)).toBe(false)
    expect(at(6_009, session)).toBe(true)
  })
})
