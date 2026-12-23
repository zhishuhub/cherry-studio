import { MockUseCacheUtils } from '@test-mocks/renderer/useCache'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RemoteConnectionSettings } from '../RemoteConnectionSettings'
import { RemoteRelaySettings } from '../RemoteRelaySettings'

vi.mock('@cherrystudio/ui', async (importOriginal) => await importOriginal())
vi.mock('@renderer/hooks/useCherryAccountSession', () => ({
  useCherryAccountSession: () => ({ status: undefined, loadState: 'ready', login: vi.fn(), isAuthorizing: false })
}))
vi.mock('@renderer/services/cherryCloudSubscription', () => ({ startCherryCloudSubscription: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const preferences = {
  values: { enabled: false, mode: 'auto' as const, origin: '' },
  save: vi.fn(async () => true),
  isSaving: false
}

describe('phone pairing in the Zhishu build', () => {
  beforeEach(() => {
    MockUseCacheUtils.resetMocks()
    vi.stubGlobal('__ZHISHU_MANAGED__', true)
  })
  afterEach(() => vi.stubGlobal('__ZHISHU_MANAGED__', false))

  it('goes straight to the local network while pairing, with no Cherry account step', () => {
    render(
      <RemoteRelaySettings
        directSettings={<p>local network</p>}
        preferences={preferences}
        path="lan"
        onCustomPath={vi.fn()}
        isReady={false}
        onScan={vi.fn()}
        draft={undefined}
        onDraftChange={vi.fn()}
      />
    )
    expect(screen.getByText('local network')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows only the local network switch once paired', () => {
    render(
      <RemoteConnectionSettings
        preferences={preferences}
        draft={undefined}
        onDraftChange={vi.fn()}
        isDirectReady={false}
        isLanEnabled={false}
        isGatewayAvailable={false}
        isLanBusy={false}
        onToggleLan={vi.fn()}
        lanStatusAddress={null}
        discoveryUnavailable={false}
        addressControls={null}
      />
    )
    expect(screen.getByRole('switch', { name: 'deviceConnections.lan.title' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'deviceConnections.relay.section' })).not.toBeInTheDocument()
  })
})
