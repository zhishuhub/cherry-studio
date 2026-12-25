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
import { zhishuAccountEpoch } from './zhishuAccountEpoch'

const logger = loggerService.withContext('ZhishuBalanceReminderService')
const FIRST_CHECK_DELAY_MS = 3 * 60 * 1000
/** Scheduled tasks end without the events below, and one task can run for hours. */
const CHECK_INTERVAL_MS = 30 * 60 * 1000
/** Answers often end together, and the site books the last one a moment after it. */
const AFTER_ANSWER_DELAY_MS = 5_000

/**
 * Zhishu Workbench: reads the balance after every answer in a chat or a task, shows it in all windows
 * (`zhishu.balance_changed`), and when the site says it is running low tells the user once a day (a usage
 * notification: a toast while the app is in front, a system notification otherwise). Not while a new user gift is
 * still to be claimed: the app offers that instead, and nobody is asked to pay before it.
 */
@Injectable('ZhishuBalanceReminderService')
@ServicePhase(Phase.WhenReady)
@DependsOn(['NotificationService', 'AiStreamManager'])
@Conditional(when(() => isZhishuManaged(), 'Zhishu Workbench only'))
export class ZhishuBalanceReminderService extends BaseService {
  private afterAnswerTimer?: ReturnType<typeof setTimeout>
  private warnedDay = ''

  protected onReady(): void {
    const timer = setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS)
    this.registerDisposable(() => clearTimeout(timer))
    this.registerInterval(() => this.check(), CHECK_INTERVAL_MS)
    const streams = application.get('AiStreamManager')
    this.registerDisposable(streams.onConversationCompleted(() => this.checkAfterAnswer()))
    // A failed or stopped answer has often spent something too.
    this.registerDisposable(streams.onConversationUnsuccessful(() => this.checkAfterAnswer()))
    this.registerDisposable(() => clearTimeout(this.afterAnswerTimer))
  }

  private checkAfterAnswer(): void {
    clearTimeout(this.afterAnswerTimer)
    this.afterAnswerTimer = setTimeout(() => void this.check(), AFTER_ANSWER_DELAY_MS)
  }

  private async check(): Promise<void> {
    try {
      if (!zhishuAccountService.getStatus().loggedIn) return
      const epoch = zhishuAccountEpoch()
      const balance = await zhishuAccountService.getBalance()
      // Another account signed in while the site was answering, or the site would not tell.
      if (zhishuAccountEpoch() !== epoch || !balance.display) return
      application.get('IpcApiService').broadcast('zhishu.balance_changed', balance)
      if (!balance.low) return
      const now = new Date()
      const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
      if (day === this.warnedDay) return
      if (!balance.teamMember) {
        const gift = await zhishuAccountService.getSetupGift()
        if (gift.status === 'available' || zhishuAccountEpoch() !== epoch) return
      }
      // Team members can't top up; the main account's owner does.
      const message = t(
        balance.teamMember ? 'notification.zhishu.low_balance_team_message' : 'notification.zhishu.low_balance_message',
        { balance: balance.display }
      )
      // One record per day: a second publish with the same key is ignored. The notification center puts a
      // top-up button on the normal kind (see NotificationCenter), so the record carries no website link;
      // a team member's kind gets no top-up button.
      const told = await application.get('NotificationService').publish({
        eventKey: `zhishu:low-balance:${day}`,
        category: 'usage',
        kind: balance.teamMember ? ZHISHU_LOW_BALANCE_TEAM_NOTIFICATION_KIND : ZHISHU_LOW_BALANCE_NOTIFICATION_KIND,
        createdAt: now.getTime(),
        title: t('notification.zhishu.low_balance_title'),
        message,
        target: { kind: 'announcement', content: message }
      })
      if (told) this.warnedDay = day
    } catch (error) {
      logger.warn('Checking the Zhishu balance failed', error as Error)
    }
  }
}
