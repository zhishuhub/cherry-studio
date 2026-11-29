import { readFileSync } from 'node:fs'

import { app } from 'electron'

import { application } from '@application'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import type { AppEdition } from '@shared/types/appEdition'

const APPLICATION_IDS = {
  global: 'com.kangfenmao.CherryStudio',
  cn: 'com.cherryai.cherrystudio.cn'
} as const satisfies Record<AppEdition, string>

function parseAppEdition(value: unknown): AppEdition {
  if (value === undefined || value === 'global') {
    return 'global'
  }
  if (value === 'cn') {
    return 'cn'
  }
  throw new Error(`Unsupported application edition: ${String(value)}`)
}

function resolveAppEdition(): AppEdition {
  const developmentEdition = process.env.CHERRY_EDITION?.trim().toLowerCase()
  if (!app.isPackaged && developmentEdition) {
    return parseAppEdition(developmentEdition)
  }

  const packageMetadata = JSON.parse(readFileSync(application.getPath('app.root', 'package.json'), 'utf8')) as {
    cherryEdition?: unknown
  }

  return parseAppEdition(packageMetadata.cherryEdition)
}

let cachedAppEdition: AppEdition | undefined

export function getAppEdition(): AppEdition {
  cachedAppEdition ??= resolveAppEdition()
  return cachedAppEdition
}

/** Must match electron-builder.zhishu.config.cjs `appId` so Windows groups windows and notifications correctly. */
const ZHISHU_APPLICATION_ID = 'com.zhishuhub.studio'

export function getApplicationId(): string {
  if (isZhishuManaged()) return ZHISHU_APPLICATION_ID
  return APPLICATION_IDS[getAppEdition()]
}
