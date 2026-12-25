/** Zhishu account IpcApi error codes. Import directly on both sides of the IPC boundary. */
export const zhishuErrorCodes = {
  /** What the user typed is not a website address. */
  INVALID_SITE: 'ZHISHU_INVALID_SITE',
  /** What the user pasted is not a login code from the website. */
  INVALID_LOGIN_CODE: 'ZHISHU_INVALID_LOGIN_CODE',
  /** The user clicked Cancel on the site, or cancelled in the app. */
  LOGIN_CANCELLED: 'ZHISHU_LOGIN_CANCELLED',
  /** Nobody came back from the browser within the time limit. */
  LOGIN_TIMEOUT: 'ZHISHU_LOGIN_TIMEOUT',
  /** No browser could be opened for the browser sign-in. */
  BROWSER_UNAVAILABLE: 'ZHISHU_BROWSER_UNAVAILABLE',
  /** The site could not be reached. */
  NETWORK: 'ZHISHU_NETWORK',
  /** The site's rate limit kicked in (repeated attempts). */
  TOO_MANY_ATTEMPTS: 'ZHISHU_TOO_MANY_ATTEMPTS',
  /** The account uses two-step verification, which only the browser sign-in supports. */
  TWO_FACTOR_REQUIRED: 'ZHISHU_TWO_FACTOR_REQUIRED',
  /** The site refused; the message is the site's own text, shown as is (empty when the site gave none). */
  REJECTED: 'ZHISHU_REJECTED',
  /** The site has not been updated with this feature yet (the endpoint is missing). */
  UNSUPPORTED: 'ZHISHU_UNSUPPORTED',
  /** The app is not signed in to the site (any more), or the site refuses its key. */
  SIGNED_OUT: 'ZHISHU_SIGNED_OUT'
} as const
