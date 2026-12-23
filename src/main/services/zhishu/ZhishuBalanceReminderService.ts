import { application } from '@application'
import { loggerService } from '@logger'
import { BaseService, Conditional, DependsOn, Injectable, Phase, ServicePhase, when } from '@main/core/lifecycle'
import { t } from '@main/i18n'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import {
  ZHISHU_LOW_BALANCE_NOTIFICATION_KIND,
  ZHISHU_LOW_BALANCE_TEAM_NOTIFICATION_KIND
} from '@shared/data/presets/zhishuTopUp'

import { zhishuAccountService } from './ZhishuAccountService'

const logger = loggerService.withContext('ZhishuBalanceReminderService')
const FIRST_CHECK_DELAY_MS = 3 * 60 * 1000
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

/**
 * Zhishu Workbench: when the site says the balance is running low, the user is told once a day
 * (a usage notification: a toast while the app is in front, a system notification otherwise).
 */
@Injectable('ZhishuBalanceReminderService')
@ServicePhase(Phase.WhenReady)
@DependsOn(['NotificationService'])
@Conditional(when(() => isZhishuManaged(), 'Zhishu Workbench only'))
export class ZhishuBalanceReminderService extends BaseService {
  protected onReady(): void {
    const timer = setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS)
    this.registerDisposable(() => clearTimeout(timer))
    this.registerInterval(() => this.check(), CHECK_INTERVAL_MS)
  }

  private async check(): Promise<void> {
    try {
      const status = zhishuAccountService.getStatus()
      if (!status.loggedIn) return
      const balance = await zhishuAccountService.getBalance()
      if (!balance.low) return
      const now = new Date()
      const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
      // Team members can't top up; the main account's owner does.
      const message = t(
        balance.teamMember ? 'notification.zhishu.low_balance_team_message' : 'notification.zhishu.low_balance_message',
        { balance: balance.display }
      )
      // One record per day: a second publish with the same key is ignored. The notification center offers
      // the in-app top-up for the normal kind (see NotificationCenter), so the record carries no website link;
      // a team member's kind gets no top-up button.
      await application.get('NotificationService').publish({
        eventKey: `zhishu:low-balance:${day}`,
        category: 'usage',
        kind: balance.teamMember ? ZHISHU_LOW_BALANCE_TEAM_NOTIFICATION_KIND : ZHISHU_LOW_BALANCE_NOTIFICATION_KIND,
        createdAt: now.getTime(),
        title: t('notification.zhishu.low_balance_title'),
        message,
        target: { kind: 'announcement', content: message }
      })
    } catch (error) {
      logger.warn('Checking the Zhishu balance failed', error as Error)
    }
  }
}
