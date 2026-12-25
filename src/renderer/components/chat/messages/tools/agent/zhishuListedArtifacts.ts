import { createContext } from 'react'

/**
 * Zhishu build: what the block of files under the last answer takes over from the messages, so each file shows up
 * once.
 */
export interface ZhishuListedArtifacts {
  /** Ids of the `report_artifacts` calls whose files it already lists. */
  callIds?: ReadonlySet<string>
  /** It stands in for the lists of edited files as well: only people who use a coding tool look for those. */
  replacesFileChanges: boolean
}

export const ZhishuListedArtifactsContext = createContext<ZhishuListedArtifacts | null>(null)
