/**
 * Zhishu Workbench: counts sign-ins and sign-outs. Whatever was started on one account's key compares the count to see
 * that the account has changed since. A plain counter without imports, so the upstream runtime code that reads it
 * (and its tests, where it never moves) loads nothing of the account service.
 */
let epoch = 0

export function zhishuAccountEpoch(): number {
  return epoch
}

/** Called by `ZhishuAccountService` after every sign-in and sign-out. */
export function bumpZhishuAccountEpoch(): void {
  epoch += 1
}
