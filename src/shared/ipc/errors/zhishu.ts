/** Zhishu account IpcApi error codes. Import directly on both sides of the IPC boundary. */
export const zhishuErrorCodes = {
  /** What the user typed is not a website address. */
  INVALID_SITE: 'ZHISHU_INVALID_SITE',
  /** The user clicked Cancel on the site, or cancelled in the app. */
  LOGIN_CANCELLED: 'ZHISHU_LOGIN_CANCELLED',
  /** Nobody came back from the browser within the time limit. */
  LOGIN_TIMEOUT: 'ZHISHU_LOGIN_TIMEOUT',
  /** The site could not be reached. */
  NETWORK: 'ZHISHU_NETWORK',
  /** The site's rate limit kicked in (repeated attempts). */
  TOO_MANY_ATTEMPTS: 'ZHISHU_TOO_MANY_ATTEMPTS',
  /** The account uses two-step verification, which only the browser sign-in supports. */
  TWO_FACTOR_REQUIRED: 'ZHISHU_TWO_FACTOR_REQUIRED',
  /** The site refused; the message is the site's own text, shown as is. */
  REJECTED: 'ZHISHU_REJECTED'
} as const
