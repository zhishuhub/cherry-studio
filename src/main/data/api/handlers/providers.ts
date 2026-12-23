/**
 * Provider API Handlers
 *
 * Implements all provider-related API endpoints including:
 * - Provider CRUD operations
 * - Listing with filters
 */

import { providerRegistryService } from '@data/services/ProviderRegistryService'
import { providerService } from '@data/services/ProviderService'
import { DataApiErrorFactory } from '@shared/data/api/errors'
import { OrderBatchRequestSchema, OrderRequestSchema } from '@shared/data/api/schemas/_endpointHelpers'
import {
  AddProviderApiKeySchema,
  CreateProviderSchema,
  ListProviderApiKeysQuerySchema,
  ListProvidersQuerySchema,
  ProviderPresetQuerySchema,
  type ProviderSchemas,
  ReplaceProviderApiKeysSchema,
  UpdateApiKeySchema,
  UpdateProviderSchema
} from '@shared/data/api/schemas/providers'
import type { HandlersFor } from '@shared/data/api/types'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** Zhishu Workbench: only the main-process sign-in writes providers; the renderer may read them. */
function assertProviderWritable(operation: string): void {
  if (isZhishuManaged()) {
    throw DataApiErrorFactory.invalidOperation(operation, 'providers are managed by the Zhishu account')
  }
}

export const providerHandlers: HandlersFor<ProviderSchemas> = {
  '/providers': {
    GET: async ({ query }) => {
      const parsed = ListProvidersQuerySchema.parse(query ?? {})
      return providerService.list(parsed)
    },

    POST: async ({ body }) => {
      assertProviderWritable('create provider')
      const parsed = CreateProviderSchema.parse(body)
      return providerService.create(parsed)
    }
  },

  '/providers/:providerId': {
    GET: async ({ params }) => {
      return providerService.getByProviderId(params.providerId)
    },

    PATCH: async ({ params, body }) => {
      assertProviderWritable(`update provider ${params.providerId}`)
      const parsed = UpdateProviderSchema.parse(body)
      return providerService.update(params.providerId, parsed)
    },

    DELETE: async ({ params }) => {
      assertProviderWritable(`delete provider ${params.providerId}`)
      providerService.delete(params.providerId)
      return undefined
    }
  },

  '/providers/:providerId/api-keys': {
    GET: async ({ params, query }) => {
      const parsed = ListProviderApiKeysQuerySchema.parse(query ?? {})
      const keys = providerService.getApiKeys(params.providerId, parsed)
      return { keys }
    },

    POST: async ({ params, body }) => {
      assertProviderWritable(`add API key to provider ${params.providerId}`)
      const parsed = AddProviderApiKeySchema.parse(body)
      return providerService.addApiKey(params.providerId, parsed.key, parsed.label)
    },

    PUT: async ({ params, body }) => {
      assertProviderWritable(`replace API keys for provider ${params.providerId}`)
      const parsed = ReplaceProviderApiKeysSchema.parse(body)
      return providerService.replaceApiKeys(params.providerId, parsed.keys)
    }
  },

  '/providers/:providerId/auth-config': {
    GET: async ({ params }) => {
      const authConfig = providerService.getAuthConfig(params.providerId)
      // OAuth secrets never need to leave the main process — the renderer uses
      // `oauth.has_token` for the signed-in boolean. Whitelist only the
      // non-secret metadata (deny-by-default, so a future field can't leak a
      // secret by accident), while other auth kinds (iam-gcp/aws) still return
      // their config for the settings UI that edits them.
      if (authConfig?.type === 'oauth') {
        const { type, clientId, accountId, expiresAt } = authConfig
        return { type, clientId, accountId, expiresAt }
      }
      return authConfig
    }
  },

  '/providers/:providerId/preset': {
    GET: async ({ params, query }) => {
      const parsed = ProviderPresetQuerySchema.parse(query ?? {})
      const provider = providerService.getByProviderId(params.providerId)
      const fields = Array.isArray(parsed.fields) ? parsed.fields : [parsed.fields]
      return providerRegistryService.getProviderPreset(provider.id, fields, provider.presetProviderId ?? null)
    }
  },

  '/providers/:providerId/api-keys/:keyId': {
    PATCH: async ({ params, body }) => {
      assertProviderWritable(`update API key of provider ${params.providerId}`)
      const parsed = UpdateApiKeySchema.parse(body)
      return providerService.updateApiKey(params.providerId, params.keyId, parsed)
    },

    DELETE: async ({ params }) => {
      assertProviderWritable(`delete API key of provider ${params.providerId}`)
      return providerService.deleteApiKey(params.providerId, params.keyId)
    }
  },

  '/providers/:id/order': {
    PATCH: async ({ params, body }) => {
      const parsed = OrderRequestSchema.parse(body)
      providerService.move(params.id, parsed)
      return undefined
    }
  },

  '/providers/order:batch': {
    PATCH: async ({ body }) => {
      const parsed = OrderBatchRequestSchema.parse(body)
      providerService.reorder(parsed.moves)
      return undefined
    }
  }
}
