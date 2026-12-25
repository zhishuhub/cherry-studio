/** Scheduled tasks in the Zhishu Workbench: what both sides need to tell its own skips and notices apart. */

/** Why a run did not start; stored as the run's reason code. */
export const ZHISHU_SIGNED_OUT_SKIP_REASON = 'signed-out'
export const ZHISHU_ACCOUNT_CHANGED_SKIP_REASON = 'account-changed'
/** The app's spending limit on the site is used up, so the site would refuse every request of the run. */
export const ZHISHU_SPEND_LIMIT_SKIP_REASON = 'spend-limit'
/** A missed run waiting to be made up, but the user paused the task or ran it by hand meanwhile. */
export const ZHISHU_CATCH_UP_SKIP_REASON = 'catch-up-not-needed'
export type ZhishuTaskSkipReason =
  | typeof ZHISHU_SIGNED_OUT_SKIP_REASON
  | typeof ZHISHU_ACCOUNT_CHANGED_SKIP_REASON
  | typeof ZHISHU_SPEND_LIMIT_SKIP_REASON
  | typeof ZHISHU_CATCH_UP_SKIP_REASON

/** Why a run was cancelled when another account signed in; stored inside the run's error text. */
export const ZHISHU_ACCOUNT_CHANGED_CANCEL_REASON = 'Another account signed in'

export const ZHISHU_TASK_PAUSED_NOTIFICATION_KIND = 'zhishu-task-paused'
export const ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND = 'zhishu-tasks-account-changed'
/** Tasks were skipped over the spending limit. It names no task to open: a click goes to where the limit is raised. */
export const ZHISHU_TASKS_SPEND_LIMIT_NOTIFICATION_KIND = 'zhishu-tasks-spend-limit'
/**
 * Notices whose target task is only what a click opens. The notification center shows their own title and text;
 * a task result would show the task's name and outcome instead.
 */
export const ZHISHU_TASK_NOTICE_KINDS: ReadonlySet<string> = new Set([
  ZHISHU_TASK_PAUSED_NOTIFICATION_KIND,
  ZHISHU_TASKS_ACCOUNT_CHANGED_NOTIFICATION_KIND
])
