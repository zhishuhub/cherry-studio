import { createHash } from 'node:crypto'

import { net } from 'electron'
import * as z from 'zod'

import { application } from '@application'
import { loggerService } from '@logger'
import type { CreateNotificationRecordInput } from '@main/data/services/NotificationRecordService'
import { t } from '@main/i18n'

import { zhishuAccountService } from './ZhishuAccountService'

const logger = loggerService.withContext('zhishuAnnouncements')
const REQUEST_TIMEOUT_MS = 15_000

const NoticeResponseSchema = z.object({ success: z.boolean(), data: z.string() })
const StatusResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    announcements_enabled: z.boolean().optional(),
    announcements: z.array(z.unknown()).optional()
  })
})
const AnnouncementSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  content: z.string().trim().min(1),
  publishDate: z.iso.datetime({ offset: true }),
  extra: z.string().optional()
})

type Source = (site: string, signal: AbortSignal, cutoff: number) => Promise<CreateNotificationRecordInput[]>

/**
 * The signed-in site's announcements as notification records: the site notice (the text in the website's bell)
 * and the dated announcement list. Records published before `cutoff` are left out.
 */
export async function fetchZhishuAnnouncements(
  signal: AbortSignal,
  cutoff: number
): Promise<CreateNotificationRecordInput[]> {
  const site = zhishuAccountService.getStatus().site
  const sources: Source[] = [noticeRecords, announcementRecords]
  const results = await Promise.allSettled(sources.map((source) => source(site, signal, cutoff)))
  return results.flatMap((result) => {
    if (result.status === 'fulfilled') return result.value
    if (!signal.aborted) logger.warn('Reading Zhishu announcements failed', { error: result.reason })
    return []
  })
}

const noticeRecords: Source = async (site, signal, cutoff) => {
  const { success, data } = NoticeResponseSchema.parse(await getJson(`${site}/api/notice`, signal))
  const content = data.trim()
  if (!success || !content) return []
  // The notice has no date: it counts from when this device first saw the text, so it ages out like the rest.
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 16)
  const cache = application.get('CacheService')
  const seen = cache.getPersist('zhishu.notice.first_seen')
  const seenAt = seen?.hash === hash ? seen.seenAt : Date.now()
  if (seen?.hash !== hash) cache.setPersist('zhishu.notice.first_seen', { hash, seenAt })
  if (seenAt <= cutoff) return []
  return [record(`announcement:zhishu:notice:${hash}`, content, seenAt)]
}

const announcementRecords: Source = async (site, signal, cutoff) => {
  const { success, data } = StatusResponseSchema.parse(await getJson(`${site}/api/status`, signal))
  if (!success || data.announcements_enabled === false) return []
  const now = Date.now()
  return (data.announcements ?? []).flatMap((item) => {
    const parsed = AnnouncementSchema.safeParse(item)
    if (!parsed.success) return []
    const { id, content, publishDate, extra } = parsed.data
    const createdAt = Date.parse(publishDate)
    // A future date schedules the announcement; it shows once that time has come.
    if (createdAt <= cutoff || createdAt > now) return []
    const body = extra?.trim() ? `${content}\n\n${extra.trim()}` : content
    return [record(`announcement:zhishu:${JSON.stringify([id ?? null, publishDate])}`, body, createdAt)]
  })
}

/**
 * The site writes Markdown and HTML; the notification row shows plain text inside a button, so links cannot be
 * clicked there. The first https link becomes the row's Open action instead.
 */
function record(eventKey: string, content: string, createdAt: number): CreateNotificationRecordInput {
  const text = plainText(content) || content
  const link = /https:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&*+,;=%]+/.exec(content)?.[0]
  const url = link && URL.canParse(link) ? link : undefined
  return {
    eventKey,
    category: 'official',
    kind: 'announcement',
    title: t('notification.zhishu.announcement'),
    message: Array.from(text.replace(/\s+/gu, ' ')).slice(0, 240).join(''),
    createdAt,
    target: { kind: 'announcement', content: text, ...(url ? { url } : {}) }
  }
}

function plainText(content: string): string {
  return content
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await net.fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
  })
  if (!response.ok) throw new Error(`Zhishu announcement request failed with HTTP ${response.status}`)
  return response.json()
}
