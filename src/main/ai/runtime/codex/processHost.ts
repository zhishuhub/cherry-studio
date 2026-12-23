import type { CodexProcessHost } from '@cherrystudio/agent-runtime-codex/launcher'
import { APP_LATIN_NAME } from '@shared/data/presets/zhishu'
import { isSensitiveKey, redactLiteral, redactSecretText, redactSecretTokens } from '@shared/utils/redaction'

import { spawnLocalAgentStdio } from '../stdioProcess'

export const codexProcessHost: CodexProcessHost = {
  spawnStdio: spawnLocalAgentStdio,
  clientInfo: { name: 'cherry_studio', title: APP_LATIN_NAME, version: '1' },
  redactDiagnostic(text, env) {
    for (const [key, value] of Object.entries(env)) {
      if (value && isSensitiveKey(key)) text = redactLiteral(text, value)
    }
    return redactSecretTokens(redactSecretText(text))
  }
}
