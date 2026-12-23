import type { CustomPublishOptions, UpdateFileInfo } from 'builder-util-runtime'
import { type AppUpdater, Provider, type UpdateInfo } from 'electron-updater'
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider'

import type { ZhishuInstallerUpdate } from './ZhishuAccountService'

/**
 * An electron-updater feed holding the one installer the Zhishu site offered at check time. The link is signed
 * and expires within minutes, so the download starts right after the check.
 */
export function createZhishuUpdateProvider(update: ZhishuInstallerUpdate): CustomPublishOptions {
  // The site verifies SHA-256 only; with `sha2` set and no `sha512`, the download is checked against it.
  const file = { url: update.url, sha2: update.sha256, size: update.size } as unknown as UpdateFileInfo
  const info = {
    version: update.version,
    files: [file],
    path: update.url,
    releaseDate: new Date().toISOString(),
    releaseNotes: update.changelog || null
  } as unknown as UpdateInfo

  return {
    provider: 'custom',
    updateProvider: class extends Provider<UpdateInfo> {
      constructor(_options: CustomPublishOptions, _updater: AppUpdater, runtime: ProviderRuntimeOptions) {
        super(runtime)
      }

      async getLatestVersion() {
        return info
      }

      resolveFiles() {
        return [{ url: new URL(file.url), info: file }]
      }
    }
  }
}
