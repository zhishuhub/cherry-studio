import i18n from '@renderer/i18n/resolver'
import { popup } from '@renderer/services/popup'
import { toast } from '@renderer/services/toast'
import { classifyError } from '@renderer/utils/errorClassifier'
import { serializeToastError } from '@renderer/utils/errorToast'
import {
  normalizePaintingGenerateError,
  PaintingGenerateError,
  type PaintingGenerateErrorCode
} from '@shared/ai/paintingGenerateError'
import { isZhishuManaged, ZHISHU_PROVIDER_ID } from '@shared/data/presets/zhishu'

// Re-export the presentation-free core (codes, class, create/normalize) so
// paintings renderer code has a single import for painting errors. The
// renderer layer adds the i18n translation + toast/modal presentation.
export {
  createPaintingGenerateError,
  normalizePaintingGenerateError,
  PaintingGenerateError,
  type PaintingGenerateErrorCode,
  type PaintingGenerateErrorOptions
} from '@shared/ai/paintingGenerateError'

export function translatePaintingGenerateError(error: Error): string {
  if (!(error instanceof PaintingGenerateError)) {
    return error.message
  }

  if (error.code === 'REMOTE_ERROR') {
    return error.message || i18n.t('paintings.generate_failed')
  }

  const keyMap: Record<Exclude<PaintingGenerateErrorCode, 'REMOTE_ERROR'>, string> = {
    PROVIDER_DISABLED: 'error.provider_disabled',
    PROMPT_REQUIRED: 'paintings.prompt_required',
    TEXT_DESC_REQUIRED: 'paintings.text_desc_required',
    IMAGE_REQUIRED: 'paintings.image_file_required',
    IMAGE_RETRY_REQUIRED: 'paintings.image_file_retry',
    EDIT_IMAGE_REQUIRED: 'paintings.edit.image_required',
    INPUT_IMAGE_LIMIT_EXCEEDED: 'paintings.input_image_limit_exceeded',
    MISSING_REQUIRED_FIELDS: 'error.missing_required_fields',
    IMAGE_HANDLE_REQUIRED: 'paintings.image_handle_required',
    REQ_ERROR_TOKEN: 'paintings.req_error_token',
    REQ_ERROR_NO_BALANCE: 'paintings.req_error_no_balance',
    OPERATION_FAILED: 'paintings.operation_failed',
    GENERATE_FAILED: 'paintings.generate_failed',
    IMAGE_MIX_FAILED: 'paintings.image_mix_failed',
    CUSTOM_SIZE_REQUIRED: 'paintings.zhipu.custom_size_required',
    CUSTOM_SIZE_RANGE: 'paintings.zhipu.custom_size_range',
    CUSTOM_SIZE_DIVISIBLE: 'paintings.zhipu.custom_size_divisible',
    CUSTOM_SIZE_PIXELS: 'paintings.zhipu.custom_size_pixels'
  }

  return i18n.t(keyMap[error.code])
}

export function presentPaintingGenerateError(error: unknown) {
  // Out of balance: the toast offers to top up, the popup would not.
  if (isZhishuManaged() && classifyError(serializeToastError(error)).category === 'quota') {
    // No name: the toast would print it on a line of its own.
    toast.errorFromException(error, { provider: { id: ZHISHU_PROVIDER_ID, name: '' } })
    return
  }

  const normalized = normalizePaintingGenerateError(error)
  const message = translatePaintingGenerateError(normalized)

  if (normalized instanceof PaintingGenerateError && normalized.presentation === 'toast') {
    if (normalized.severity === 'warning') {
      toast.warning(message)
    } else {
      toast.error(message)
    }
    return
  }

  // The dialog shows the raw reply; the toast puts it in plain words and keeps the original behind "View details".
  if (isZhishuManaged()) {
    if (normalized instanceof PaintingGenerateError && normalized.code !== 'REMOTE_ERROR') toast.error(message)
    else toast.errorFromException(normalized)
    return
  }

  void popup.error({
    content: message,
    centered: true
  })
}
