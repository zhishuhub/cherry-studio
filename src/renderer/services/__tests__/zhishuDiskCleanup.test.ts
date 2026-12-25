import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, it, vi } from 'vitest'

const openRoute = vi.hoisted(() => vi.fn())
vi.mock('../mainWindowNavigation', () => ({ openRoute }))

import { openZhishuDiskCleanup } from '../zhishuDiskCleanup'

// Nothing complains when upstream gives the row another id: the page just opens at the top.
it('points at a row the data settings page has', () => {
  openZhishuDiskCleanup()

  const { focusId } = openRoute.mock.calls[0][1] as { focusId: string }
  const page = readFileSync(resolve('src/renderer/pages/settings/DataSettings/BasicDataSettings.tsx'), 'utf8')
  expect(page).toContain(`id="${focusId}"`)
})
