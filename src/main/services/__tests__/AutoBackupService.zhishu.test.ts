import { mockNotificationService } from '@test-mocks/main/application'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BaseService } from '@main/core/lifecycle/BaseService'

vi.mock('../nutstore/NutstoreService', () => ({ decryptToken: vi.fn() }))

import { AutoBackupService } from '../AutoBackupService'

type Emitter = { active: boolean; emit(event: { type: string; status: string; timestamp: number }): void }

describe('AutoBackupService in the Zhishu build', () => {
  let service: Emitter

  beforeEach(() => {
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
    mockNotificationService.publish.mockClear()
    BaseService.resetInstances()
    service = new AutoBackupService() as unknown as Emitter
    service.active = true
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    BaseService.resetInstances()
  })

  it('says nothing when the daily backup worked and still reports a problem', () => {
    service.emit({ type: 'local', status: 'succeeded', timestamp: 1 })
    expect(mockNotificationService.publish).not.toHaveBeenCalled()

    service.emit({ type: 'local', status: 'warning', timestamp: 2 })
    service.emit({ type: 'local', status: 'failed', timestamp: 3 })
    expect(mockNotificationService.publish.mock.calls.map(([notice]) => notice.kind)).toEqual([
      'backup-warning',
      'backup-failed'
    ])
  })
})
