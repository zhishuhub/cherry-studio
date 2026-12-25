/**
 * Main-process defaults for agent task runs. Kept out of the shared layer:
 * no renderer code consumes them, and shared modules are cross-process.
 */

import { isZhishuManaged } from '@shared/data/presets/zhishu'

/** Run timeout for an agent task turn. Two minutes cut most Zhishu users' tasks off halfway, already paid for. */
export const DEFAULT_AGENT_TASK_TIMEOUT_MINUTES = isZhishuManaged() ? 30 : 2
