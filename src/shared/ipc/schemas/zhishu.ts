import * as z from 'zod'

import { AbsoluteFilePathSchema } from '@shared/types/file'
import type { SkillSearchResult } from '@shared/types/skill'

import { defineRoute } from '../define'

/**
 * Zhishu Workbench account IPC. The main process owns the browser sign-in (PKCE with a
 * loopback callback) and the single locked `zhishu` provider row that stores the account.
 */

const zhishuStatusSchema = z.object({
  /** False in upstream builds; the renderer then keeps the original Cherry Studio flows. */
  managed: z.boolean(),
  loggedIn: z.boolean(),
  /** Site the account belongs to, or the default site before the first sign-in. */
  site: z.string(),
  /** False until the first sign-in on this computer: `site` is then only a placeholder and is not shown or linked. */
  siteKnown: z.boolean(),
  userName: z.string(),
  /** Signed in, but the spending limit of the account's key is used up: the site refuses every request until it is raised. */
  spendLimitReached: z.boolean()
})

const zhishuLoginResultSchema = z.object({
  status: zhishuStatusSchema,
  /** The site's recommended chat model id, empty when the site has none. */
  defaultModel: z.string()
})

const zhishuUpdateInfoSchema = z.object({
  current: z.string(),
  /** Empty when the site could not be reached. */
  latest: z.string(),
  updateAvailable: z.boolean(),
  /** What the newer version changed, as listed on the site; empty when there is none. */
  changelog: z.string(),
  /** App page on the site where the new installer is downloaded. */
  pageUrl: z.string()
})

const zhishuBalanceSchema = z.object({
  /** What the account can still spend, in the site's own currency or points; empty when it could not be read. */
  display: z.string(),
  /** The site says the balance is running low (under about one US dollar). */
  low: z.boolean(),
  /** Image vouchers left (team members see the main account's); null when the site does not report them. */
  imageCredits: z.number().nullable(),
  /** The site has image vouchers turned on. */
  imageCreditsEnabled: z.boolean(),
  /**
   * Image models this account can use whose pictures are paid with vouchers first (empty when vouchers are off);
   * null on an older site that does not report them.
   */
  imageCreditModels: z.array(z.string()).nullable(),
  /** A team member: the balance and vouchers belong to the main account, and only its owner tops up. */
  teamMember: z.boolean()
})

/** What the app needs of the site's top-up info. */
const zhishuTopUpInfoSchema = z.object({
  /** Image models whose pictures are paid with vouchers first. */
  imageCreditModels: z.array(z.string())
})

/** A value the user fills in before installing; `token` (`__NAME__`) marks where it goes in the install text. */
const zhishuSkillInputSchema = z.object({
  token: z.string(),
  label: z.string(),
  placeholder: z.string().nullish(),
  required: z.boolean().nullish(),
  secret: z.boolean().nullish(),
  help: z.string().nullish(),
  empty_fallback: z.string().nullish(),
  auto_provision: z.string().nullish()
})

/** What the app installs directly: GitHub skill folders for a Skill card, the server for an MCP card. */
const zhishuDesktopInstallSchema = z.object({
  skill_dirs: z.array(z.string()).nullish(),
  mcp: z
    .object({
      type: z.enum(['stdio', 'streamable_http']),
      command: z.string().nullish(),
      args: z.array(z.string()).nullish(),
      env: z.record(z.string(), z.string()).nullish(),
      url: z.string().nullish(),
      headers: z.record(z.string(), z.string()).nullish(),
      timeout_sec: z.number().nullish()
    })
    .nullish()
})

/** One card of the site's skill square (`GET /api/skill/catalog`): a Skill or an MCP server. */
export const zhishuSkillCardSchema = z.object({
  id: z.string(),
  kind: z.enum(['skill', 'mcp']),
  configuration_name: z.string(),
  category: z.string(),
  title: z.string(),
  highlight: z.string().nullish(),
  summary: z.string(),
  example: z.string().nullish(),
  necessity: z.string().nullish(),
  prerequisite: z.string().nullish(),
  repo_url: z.string(),
  source_owner: z.string().nullish(),
  license: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  estimated_minutes_min: z.number().nullish(),
  estimated_minutes_max: z.number().nullish(),
  inputs: z.array(zhishuSkillInputSchema).nullish(),
  /** Step-by-step install text written for an AI agent; the site has already filled in its own address. */
  install_prompt: z.string(),
  // A format this build does not know leaves the card to its install prompt instead of dropping it.
  desktop_install: zhishuDesktopInstallSchema.nullish().catch(null),
  is_new: z.boolean().nullish(),
  is_hot: z.boolean().nullish()
})

/**
 * The one-time gift for finishing a one-click setup (or signing in here) within 7 days of registering.
 * `unavailable` when the site could not be asked or does not have the gift.
 */
const zhishuSetupGiftSchema = z.object({
  status: z.enum(['pending', 'available', 'claimed', 'expired', 'unavailable']),
  /** The gift as the site shows money, e.g. "$5.00"; empty when unknown. */
  amountDisplay: z.string(),
  /** Unix seconds after which the gift can no longer be claimed; 0 when unknown. */
  deadline: z.number()
})
export type ZhishuSetupGift = z.infer<typeof zhishuSetupGiftSchema>

/**
 * The site's daily check-in: rewards grow over a round of 7 days in a row. Amounts are formatted by the site, empty
 * for a day without one. `enabled` is false when the site has no check-in or could not be asked.
 */
const zhishuCheckinSchema = z.object({
  enabled: z.boolean(),
  /** Seconds until the site's next day, when today's check-in opens again; the computer's clock may be off. */
  nextDayIn: z.number(),
  checkedInToday: z.boolean(),
  /** Days in a row, today included once checked in. */
  streak: z.number(),
  /** Which day of the round (1–7) today's check-in is. */
  cycleDay: z.number(),
  rewards: z.array(z.string()),
  /** What today's check-in added to the balance. */
  todayReward: z.string(),
  /** Why today's check-in got no reward: `repeat`, `budget`, `unverified`, or empty. */
  blockReason: z.string()
})
export type ZhishuCheckin = z.infer<typeof zhishuCheckinSchema>

/** What the account spent today and this month, formatted by the site; empty when it could not be read. */
const zhishuSpendSchema = z.object({ today: z.string(), month: z.string() })

/** What came of copying a file to the desktop; `name` is the file name there. */
const zhishuDesktopCopySchema = z.object({
  /** `already`: the file is on the desktop itself; `not_file`: a folder or a link. */
  status: z.enum(['saved', 'already', 'missing', 'not_file']),
  name: z.string()
})
export type ZhishuDesktopCopy = z.infer<typeof zhishuDesktopCopySchema>

const zhishuImageKeySchema = z.object({ apiKey: z.string(), baseUrl: z.string(), model: z.string() })

// `search` and `image` are not CLIs: the keys Zhishu Search and the painting page run on.
const zhishuToolKeyInputSchema = z.object({
  tool: z.enum(['codex', 'claude', 'gemini', 'deepseek', 'grok', 'search', 'image'])
})

/**
 * The site's per-tool key, bound to that model family's group (the one its one-click setup writes); spend is split
 * per tool.
 */
const zhishuToolKeySchema = z.object({
  apiKey: z.string(),
  baseUrl: z.string(),
  /** The model the site's one-click setup writes for this tool. */
  model: z.string(),
  /** Enabled models of the tool key's group, the ones this key can call. */
  models: z.array(z.string()),
  /** Claude only: the model behind each Claude Code tier. */
  roles: z
    .object({ opus: z.string(), sonnet: z.string(), haiku: z.string(), fable: z.string(), default: z.string() })
    .optional(),
  /** Codex only: the site lets it talk over WebSocket, so each turn sends just what is new. */
  responsesWebSocket: z.boolean().optional()
})

/** Whether the daily backup was turned on, or why the folder can't hold it. */
const zhishuAutoBackupResultSchema = z.enum(['ok', 'app_data', 'install_dir', 'unwritable'])
export type ZhishuAutoBackupResult = z.infer<typeof zhishuAutoBackupResultSchema>

const zhishuSkillCatalogSchema = z.object({
  cards: z.array(zhishuSkillCardSchema),
  categories: z.array(z.object({ id: z.string(), name: z.string() }))
})

export type ZhishuStatus = z.infer<typeof zhishuStatusSchema>
export type ZhishuLoginResult = z.infer<typeof zhishuLoginResultSchema>
export type ZhishuUpdateInfo = z.infer<typeof zhishuUpdateInfoSchema>
export type ZhishuBalance = z.infer<typeof zhishuBalanceSchema>
export type ZhishuSkillInput = z.infer<typeof zhishuSkillInputSchema>
export type ZhishuSkillCard = z.infer<typeof zhishuSkillCardSchema>
export type ZhishuSkillCatalog = z.infer<typeof zhishuSkillCatalogSchema>
export type ZhishuImageKey = z.infer<typeof zhishuImageKeySchema>
export type ZhishuSpend = z.infer<typeof zhishuSpendSchema>
export type ZhishuTool = z.infer<typeof zhishuToolKeyInputSchema>['tool']
export type ZhishuToolKey = z.infer<typeof zhishuToolKeySchema>
export type ZhishuTopUpInfo = z.infer<typeof zhishuTopUpInfoSchema>

export const zhishuRequestSchemas = {
  /** With `verify`, a key the site has revoked is dropped and the status turns logged-out. */
  'zhishu.get_status': defineRoute({ input: z.object({ verify: z.boolean() }), output: zhishuStatusSchema }),
  /** Opens the site's authorize page in the browser and waits until the user comes back. */
  'zhishu.login': defineRoute({ input: z.object({ site: z.string() }), output: zhishuLoginResultSchema }),
  /** Signs in with the account name (or email) and password, for users who prefer not to switch to the browser. */
  'zhishu.password_login': defineRoute({
    input: z.object({ site: z.string(), username: z.string(), password: z.string() }),
    output: zhishuLoginResultSchema
  }),
  /** Signs in with a login code copied on the website; the answer names the account's own site. */
  'zhishu.code_login': defineRoute({ input: z.object({ code: z.string() }), output: zhishuLoginResultSchema }),
  /** The login code on the clipboard, or '' when there is none or already signed in; other clipboard text stays in main. */
  'zhishu.read_login_code': defineRoute({ input: z.void(), output: z.string() }),
  'zhishu.cancel_login': defineRoute({ input: z.void(), output: z.void() }),
  'zhishu.logout': defineRoute({ input: z.void(), output: zhishuStatusSchema }),
  /** Whether a restart now would interrupt a task, one waiting for the user's approval included. */
  'zhishu.has_running_tasks': defineRoute({ input: z.void(), output: z.boolean() }),
  'zhishu.check_update': defineRoute({ input: z.void(), output: zhishuUpdateInfoSchema }),
  'zhishu.get_balance': defineRoute({ input: z.void(), output: zhishuBalanceSchema }),
  'zhishu.get_spend': defineRoute({ input: z.void(), output: zhishuSpendSchema }),
  /** Which image models the vouchers pay for; throws with the site's message when refused. */
  'zhishu.get_topup_info': defineRoute({ input: z.void(), output: zhishuTopUpInfoSchema }),
  /** Whether the site offers a relay for phones, asked before the user installs the phone app. */
  'zhishu.phone_available': defineRoute({ input: z.void(), output: z.boolean() }),
  'zhishu.get_setup_gift': defineRoute({ input: z.void(), output: zhishuSetupGiftSchema }),
  /** Claims the gift; throws with the site's message when it can't be claimed. */
  'zhishu.claim_setup_gift': defineRoute({ input: z.void(), output: zhishuSetupGiftSchema }),
  'zhishu.get_checkin': defineRoute({ input: z.void(), output: zhishuCheckinSchema }),
  /** Checks in for today and returns the new state; throws with the site's message when refused. */
  'zhishu.check_in': defineRoute({ input: z.void(), output: zhishuCheckinSchema }),
  /** The site's skill square; cards that fail validation are left out. */
  'zhishu.get_skill_catalog': defineRoute({ input: z.void(), output: zhishuSkillCatalogSchema }),
  /** Counts an install (or a copied install prompt) towards the card's popularity on the site. */
  'zhishu.report_skill_install': defineRoute({ input: z.object({ id: z.string() }), output: z.void() }),
  /** Skill search in this build: the skill square's installable skills that match the keywords. */
  'zhishu.search_skills': defineRoute({
    input: z.object({ query: z.string() }),
    output: z.custom<SkillSearchResult[]>()
  }),
  /** A key for the site's image models, for skills that generate images; the site reuses one per account. */
  'zhishu.get_image_key': defineRoute({ input: z.void(), output: zhishuImageKeySchema }),
  /** The key a code tool's config is written with; cached per tool for a while and until sign-out. */
  'zhishu.get_tool_key': defineRoute({ input: zhishuToolKeyInputSchema, output: zhishuToolKeySchema }),
  /** Where the daily backup would go if the user does not pick a place; nothing is created yet. */
  'zhishu.suggest_backup_dir': defineRoute({ input: z.void(), output: z.string() }),
  /** Creates the folder and backs up into it now and every day. */
  'zhishu.turn_on_auto_backup': defineRoute({
    input: z.object({ dir: z.string().min(1) }),
    output: zhishuAutoBackupResultSchema
  }),
  /** Result files in a session's folder that changed in any of these periods (Unix ms), newest first. */
  'zhishu.list_task_files': defineRoute({
    input: z.object({
      sessionId: z.string().min(1),
      periods: z.array(z.object({ since: z.number(), until: z.number() })).min(1),
      /** Markdown, plain text and SVG as well. */
      includeText: z.boolean()
    }),
    output: z.array(z.string())
  }),
  /** Whether a write to `path` ends up in the task's folder; a link that leads out of it does not. */
  'zhishu.is_in_task_folder': defineRoute({
    input: z.object({ path: z.string().min(1), folder: z.string().min(1) }),
    output: z.boolean()
  }),
  /** Copies a file to the desktop under a free name. */
  'zhishu.save_to_desktop': defineRoute({
    input: z.object({ path: AbsoluteFilePathSchema }),
    output: zhishuDesktopCopySchema
  }),
  /** An uncaught error in a window, sent on to the site's error reports (deduplicated and capped in main). */
  'zhishu.report_error': defineRoute({
    input: z.object({ message: z.string().max(2000), detail: z.string().max(20_000) }),
    output: z.void()
  }),
  /** Why a painting failed, sent on to the site's error reports; also a repeat, up to ten an hour. */
  'zhishu.report_painting_failure': defineRoute({
    input: z.object({ message: z.string().min(1).max(2000), detail: z.string().max(10_000) }),
    output: z.void()
  }),
  /** An error the user chose to tell us about, after seeing the text; answers whether the site kept it. */
  'zhishu.send_user_report': defineRoute({
    input: z.object({ message: z.string().min(1).max(500), detail: z.string().max(10_000) }),
    output: z.boolean()
  })
}

export type ZhishuEventSchemas = {
  /** The site no longer accepts the key (for example it was revoked); windows go back to the login page. */
  'zhishu.signed_out': ZhishuStatus
  /** The spending limit was used up, or the account works again after the user raised it. */
  'zhishu.status_changed': ZhishuStatus
  /** The balance as just read from the site, after a task or by the regular check. */
  'zhishu.balance_changed': ZhishuBalance
}
