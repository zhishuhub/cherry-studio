import type { TFunction } from 'i18next'

import type { ZhishuBalance } from '@shared/ipc/schemas/zhishu'

/**
 * Zhishu build: what the site's image models are called and in which order they are listed. Same names and same
 * "less used" rule as the site's image page (`image-model-names.ts` there), so both show one name for one model. A
 * model nobody named yet keeps its id.
 */

/** Google's names have nothing to do with the ids; `version` only sorts old and new. */
const GOOGLE_MODELS: Readonly<Record<string, { name: string; version: number }>> = {
  'gemini-3.1-flash-image': { name: 'Nano Banana 2', version: 2 },
  'gemini-3.1-flash-lite-image': { name: 'Nano Banana 2 Lite', version: 2 },
  'gemini-3-pro-image': { name: 'Nano Banana Pro', version: 1.5 },
  'gemini-2.5-flash-image': { name: 'Nano Banana', version: 1 }
}

/** The previous generation and near twins of a common one: listed last. A new model needs no entry here. */
const LESS_USED: ReadonlySet<string> = new Set([
  'gpt-image-2.6',
  'gpt-image-2.6-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-1.5',
  'gemini-nano-banana-2.1',
  ...Object.keys(GOOGLE_MODELS)
])

const PREVIEW = /-preview$/
/** A dated id is a frozen copy of the same model, such as gpt-image-2.5-flare-2026-09-08. */
const SNAPSHOT = /-(\d{4}-\d{2}-\d{2})$/

function isPreview(model: string): boolean {
  return PREVIEW.test(model.toLowerCase().replace(SNAPSHOT, ''))
}

/** Without the date and `-preview`: which model it is. */
function baseModel(model: string): string {
  return model.toLowerCase().replace(SNAPSHOT, '').replace(PREVIEW, '')
}

export function zhishuImageModelName(model: string, t: TFunction): string {
  const base = baseModel(model)
  const gpt = /^gpt-image-(\d+(?:\.\d+)?)(?:-(sunburst|flare))?$/.exec(base)
  const banana = /^gemini-nano-banana-(\d+(?:\.\d+)?)$/.exec(base)
  let name: string
  if (gpt?.[2] === 'sunburst') {
    name = t('zhishu.paintings.model_high_quality', { model: `GPT ${gpt[1]}` })
  } else if (base === 'gpt-image-2.6-flare') {
    // Flare is meant to be the fast one, but on the site both 2.6 take equally long, so it is not called fast.
    name = 'GPT 2.6'
  } else if (gpt?.[2] === 'flare') {
    name = t('zhishu.paintings.model_fast', { model: `GPT ${gpt[1]}` })
  } else if (gpt) {
    name = `GPT Image ${gpt[1]}`
  } else if (banana) {
    name = `Nano Banana ${banana[1]}`
  } else if (GOOGLE_MODELS[base]) {
    name = GOOGLE_MODELS[base].name
  } else {
    return model
  }
  if (isPreview(model)) name = t('zhishu.paintings.model_preview', { model: name })
  const date = SNAPSHOT.exec(model)?.[1]
  return date ? `${name} ${date}` : name
}

/** Nano Banana 2 is 3.1 in its id, so the number in the id alone would sort it wrong. */
function modelVersion(model: string): number {
  const base = baseModel(model)
  return GOOGLE_MODELS[base]?.version ?? Number(/\d+(?:\.\d+)?/.exec(base)?.[0] ?? 0)
}

/**
 * The picker's list: the site's own default first, then the common ones (GPT before Google, newest first), then the
 * less used. A dated copy is left out while its model is listed, unless it is the default or the one in use; a model
 * in use that the site no longer lists stays (at the end), so it is never swapped without the user noticing.
 */
export function listZhishuImageModels(models: readonly string[], recommended: string, current?: string): string[] {
  const listed = models.filter(
    (model) =>
      model === current ||
      model === recommended ||
      !SNAPSHOT.test(model) ||
      !models.includes(model.replace(SNAPSHOT, ''))
  )
  const rank = (model: string): number => {
    if (model === recommended) return 0
    const id = model.toLowerCase()
    return LESS_USED.has(id) || SNAPSHOT.test(id) || isPreview(id) ? 2 : 1
  }
  const series = (model: string): number => (/^gpt-/i.test(model) ? 0 : 1)
  listed.sort((a, b) => rank(a) - rank(b) || series(a) - series(b) || modelVersion(b) - modelVersion(a))
  return current && !models.includes(current) ? [...listed, current] : listed
}

/**
 * What a run of this model is paid with. Undefined unless the account holds vouchers and the site said which models
 * take them: without both, every model is simply paid from the balance and a tag would only mislead.
 */
export function zhishuImageModelPayment(
  balance: Pick<ZhishuBalance, 'imageCredits' | 'imageCreditsEnabled' | 'imageCreditModels'> | undefined,
  model: string
): 'vouchers' | 'balance' | undefined {
  if (!balance?.imageCreditsEnabled || !balance.imageCredits || !balance.imageCreditModels?.length) return undefined
  return balance.imageCreditModels.includes(model) ? 'vouchers' : 'balance'
}
