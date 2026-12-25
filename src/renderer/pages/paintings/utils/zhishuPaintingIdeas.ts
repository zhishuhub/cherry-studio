import { type LucideIcon, Mountain, Newspaper, PartyPopper, ShoppingBag, SmilePlus, Smartphone } from 'lucide-react'

import { isZhishuManaged } from '@shared/data/presets/zhishu'

export interface ZhishuPaintingIdea {
  id: string
  icon: LucideIcon
  labelKey: string
  /**
   * The parts to change sit in `${…}`, which the input box turns into fields. Each holds a real example, not the name
   * of what goes there, so a run nobody edited still gives a sensible picture.
   */
  promptKey: string
  /** Works on a picture of the user's own, so choosing it also opens the file picker. */
  needsPhoto: boolean
}

/** Everyday jobs shown on an empty painting page: selling things, posts, covers, posters. */
export const ZHISHU_PAINTING_IDEAS: readonly ZhishuPaintingIdea[] = [
  {
    id: 'white_background',
    icon: ShoppingBag,
    labelKey: 'zhishu.paintings.ideas.white_background.label',
    promptKey: 'zhishu.paintings.ideas.white_background.prompt',
    needsPhoto: true
  },
  {
    id: 'product_scene',
    icon: Mountain,
    labelKey: 'zhishu.paintings.ideas.product_scene.label',
    promptKey: 'zhishu.paintings.ideas.product_scene.prompt',
    needsPhoto: true
  },
  {
    id: 'cartoon_avatar',
    icon: SmilePlus,
    labelKey: 'zhishu.paintings.ideas.cartoon_avatar.label',
    promptKey: 'zhishu.paintings.ideas.cartoon_avatar.prompt',
    needsPhoto: true
  },
  {
    id: 'post_cover',
    icon: Smartphone,
    labelKey: 'zhishu.paintings.ideas.post_cover.label',
    promptKey: 'zhishu.paintings.ideas.post_cover.prompt',
    needsPhoto: false
  },
  {
    id: 'article_cover',
    icon: Newspaper,
    labelKey: 'zhishu.paintings.ideas.article_cover.label',
    promptKey: 'zhishu.paintings.ideas.article_cover.prompt',
    needsPhoto: false
  },
  {
    id: 'event_poster',
    icon: PartyPopper,
    labelKey: 'zhishu.paintings.ideas.event_poster.label',
    promptKey: 'zhishu.paintings.ideas.event_poster.prompt',
    needsPhoto: false
  }
]

/** Whether the input box holds the user's own words, which a picked idea must not wipe without asking. */
export function isOwnPaintingPrompt(prompt: string, presetPrompts: readonly string[]): boolean {
  return prompt.trim() !== '' && !presetPrompts.includes(prompt)
}

/**
 * Zhishu build: a field the user left alone goes out as the example inside it. Sent as is, the picture would show the
 * `${ }` around it and the run would be paid for all the same.
 */
export function fillZhishuPromptBlanks(prompt: string): string {
  return isZhishuManaged() ? prompt.replace(/\$\{([^}\r\n]+)\}/g, (_, example: string) => example.trim()) : prompt
}
