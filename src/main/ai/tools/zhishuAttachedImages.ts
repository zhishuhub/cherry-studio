import { application } from '@application'
import type { FileAttachmentRef } from '@main/ai/messages/attachmentTypes'
import { getTerminalModelError } from '@main/ai/utils/retryError'
import { isZhishuManaged } from '@shared/data/presets/zhishu'
import { IpcError } from '@shared/ipc/errors/IpcError'
import { FILE_TYPE } from '@shared/types/file'
import { classifyErrorCategory } from '@shared/utils/errorCategory'
import { getFileTypeByExt } from '@shared/utils/file'
import { recognizeZhishuSiteError } from '@shared/utils/zhishuSiteError'

/**
 * Zhishu build: the chat's image tool can edit the pictures a user attached. The model sees those pictures but is never
 * told their ids, so it used to redraw them from a description and the person came out as someone else. It names them
 * `attached-N`, counted back from the newest, and they are looked up here among this request's own attachments only.
 */
export const ZHISHU_IMAGE_IDS_DESCRIPTION =
  'Pictures to edit or use as references. For a picture generated in this conversation, pass its id. For a picture ' +
  'the user attached, pass attached-1 for the newest one, attached-2 for the one before it, and so on (within one ' +
  'message the last picture is the newest). When the user wants a picture changed, always pass it here instead of ' +
  'describing it. Omit to draw a new picture.'

const ATTACHED = /^attached-([1-9]\d?)$/i

/** Swaps `attached-N` for the attachment's file id. Any other id, and an N past the last picture, stays as given. */
export async function resolveZhishuAttachedImages(
  imageIds: string[] | null | undefined,
  attachments: ReadonlyArray<FileAttachmentRef> | undefined
): Promise<string[] | null | undefined> {
  if (!isZhishuManaged() || !attachments?.length || !imageIds?.some((id) => ATTACHED.test(id))) return imageIds
  const fileManager = application.get('FileManager')
  const pictures: string[] = []
  for (const { fileEntryId } of attachments.toReversed()) {
    const ext = (await fileManager.findById(fileEntryId))?.ext?.toLowerCase() ?? ''
    // In place of a BMP image the model reads a note (`zhishuBmpNote`), so it does not count that one either.
    if (getFileTypeByExt(ext) === FILE_TYPE.IMAGE && ext !== 'bmp') pictures.push(fileEntryId)
  }
  return imageIds.map((id) => {
    const position = ATTACHED.exec(id)?.[1]
    return (position && pictures[Number(position) - 1]) || id
  })
}

/**
 * What to tell the model when drawing failed, so it talks to the user instead of drawing again. The site finishes and
 * charges for a picture even when the answer never arrives, so a dropped connection, a timeout or an unknown failure is
 * the user's call too. Undefined (as always outside the Zhishu build) leaves the usual retry to failures that cost
 * nothing: a busy site, and a refused key, which the account service drops so the next try asks for a new one.
 */
export function zhishuPaintingFailureNote(error: unknown): string | undefined {
  const cause = getTerminalModelError(error)
  if (!isZhishuManaged() || typeof cause !== 'object' || cause === null) return undefined
  const { message, responseBody, statusCode } = cause as Record<string, unknown>
  const text = [message, responseBody].filter((part) => typeof part === 'string').join('\n')
  const status = typeof statusCode === 'number' ? statusCode : undefined
  const category = recognizeZhishuSiteError(text, status)?.category ?? classifyErrorCategory({ text, status })
  switch (category) {
    case 'quota':
      return 'The account balance is used up. Tell the user to top up and then ask again; do not retry.'
    case 'content':
      return 'The site refused this description because of its content rules. Ask the user to put it another way; do not retry the same description.'
    case 'payload':
      return 'The reference picture is too large. Ask the user for a smaller one; do not retry.'
    case 'permission':
      return `The site refused to draw for this account: ${text.slice(0, 300)}\nTell the user; do not retry.`
    case 'auth':
    case 'rate_limit':
      return undefined
    default:
      // A busy site or a model (its 401 reads as busy, see `watchFetch`) turned the request away; an `IpcError` comes
      // from asking for the image key, before any drawing.
      if (status === 401 || status === 503 || cause instanceof IpcError) return undefined
      return 'No picture arrived, and this try may already have been charged. Do not draw it again on your own: tell the user, and ask whether to draw it once more.'
  }
}

/** The upstream note has the model ask the user for "FileEntry ids", which no user knows. */
export const ZHISHU_INPUT_IMAGE_ERROR_NOTE =
  'One of the pictures could not be read. Check the ids you passed; if they are right, ask the user to attach the picture again.'
