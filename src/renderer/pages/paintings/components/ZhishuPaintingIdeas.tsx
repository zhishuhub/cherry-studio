import { useTranslation } from 'react-i18next'

import { Button } from '@cherrystudio/ui'

import { ZHISHU_PAINTING_IDEAS, type ZhishuPaintingIdea } from '../utils/zhishuPaintingIdeas'

/** Zhishu build: everyday jobs under the templates; a click fills the input box, nothing is sent. */
export default function ZhishuPaintingIdeas({ onPick }: { onPick: (idea: ZhishuPaintingIdea) => void }) {
  const { t } = useTranslation()
  return (
    <div
      role="group"
      aria-label={t('zhishu.paintings.ideas.label')}
      className="mt-[clamp(4px,2cqh,10px)] flex max-w-full shrink-0 flex-wrap justify-center gap-1.5 p-[3px]">
      {ZHISHU_PAINTING_IDEAS.map((idea) => {
        const Icon = idea.icon
        return (
          <Button
            key={idea.id}
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            title={idea.needsPhoto ? t('zhishu.paintings.ideas.photo_first') : undefined}
            onClick={() => onPick(idea)}>
            <Icon className="size-3.5" aria-hidden />
            {t(idea.labelKey)}
          </Button>
        )
      })}
    </div>
  )
}
