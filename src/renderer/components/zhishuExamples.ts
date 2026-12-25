import {
  FileSearch,
  FileSpreadsheet,
  FolderOpen,
  ImageIcon,
  type LucideIcon,
  MessageSquareText,
  NotebookPen,
  PenLine,
  Presentation,
  Reply
} from 'lucide-react'

/**
 * One example a beginner can start from. The texts are i18n keys. A prompt is written so that sending it unchanged
 * works: whatever is missing, the model asks for first, so there is no blank to forget.
 */
export interface ZhishuExample {
  id: string
  icon: LucideIcon
  title: string
  description: string
  prompt: string
  /** The work happens in a folder on this computer, so a pick asks which one before it fills in the text. */
  needsFolder?: boolean
}

/** On an empty task of the built-in assistant. */
export const ZHISHU_AGENT_EXAMPLES: readonly ZhishuExample[] = [
  {
    id: 'organize',
    icon: FolderOpen,
    title: 'zhishu.examples.agent.organize.title',
    description: 'zhishu.examples.agent.organize.description',
    prompt: 'zhishu.examples.agent.organize.prompt',
    needsFolder: true
  },
  {
    id: 'merge_tables',
    icon: FileSpreadsheet,
    title: 'zhishu.examples.agent.merge_tables.title',
    description: 'zhishu.examples.agent.merge_tables.description',
    prompt: 'zhishu.examples.agent.merge_tables.prompt',
    needsFolder: true
  },
  {
    id: 'minutes',
    icon: NotebookPen,
    title: 'zhishu.examples.agent.minutes.title',
    description: 'zhishu.examples.agent.minutes.description',
    prompt: 'zhishu.examples.agent.minutes.prompt'
  },
  {
    id: 'slides',
    icon: Presentation,
    title: 'zhishu.examples.agent.slides.title',
    description: 'zhishu.examples.agent.slides.description',
    prompt: 'zhishu.examples.agent.slides.prompt'
  }
]

const CHAT_EXAMPLES: readonly ZhishuExample[] = [
  {
    id: 'post',
    icon: PenLine,
    title: 'zhishu.examples.chat.post.title',
    description: 'zhishu.examples.chat.post.description',
    prompt: 'zhishu.examples.chat.post.prompt'
  },
  {
    id: 'reply',
    icon: Reply,
    title: 'zhishu.examples.chat.reply.title',
    description: 'zhishu.examples.chat.reply.description',
    prompt: 'zhishu.examples.chat.reply.prompt'
  },
  {
    id: 'contract',
    icon: FileSearch,
    title: 'zhishu.examples.chat.contract.title',
    description: 'zhishu.examples.chat.contract.description',
    prompt: 'zhishu.examples.chat.contract.prompt'
  }
]

const DRAW_EXAMPLE: ZhishuExample = {
  id: 'draw',
  icon: ImageIcon,
  title: 'zhishu.examples.chat.draw.title',
  description: 'zhishu.examples.chat.draw.description',
  prompt: 'zhishu.examples.chat.draw.prompt'
}

const REWRITE_EXAMPLE: ZhishuExample = {
  id: 'rewrite',
  icon: MessageSquareText,
  title: 'zhishu.examples.chat.rewrite.title',
  description: 'zhishu.examples.chat.rewrite.description',
  prompt: 'zhishu.examples.chat.rewrite.prompt'
}

/** On an empty chat. An assistant that may not draw offers a rewrite in place of the picture. */
export function zhishuChatExamples(canDraw: boolean): readonly ZhishuExample[] {
  return [...CHAT_EXAMPLES, canDraw ? DRAW_EXAMPLE : REWRITE_EXAMPLE]
}
