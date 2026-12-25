import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ButtonHTMLAttributes } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@cherrystudio/ui', () => ({
  Button: ({ children, onClick, disabled }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}))
vi.mock('@renderer/ipc', () => ({ ipcApi: { request: mocks.request } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

import { toast } from '@renderer/services/toast'

import { ZhishuSaveAsWord } from '../ZhishuSaveAsWord'

const save = async () => {
  const user = userEvent.setup()
  render(<ZhishuSaveAsWord text={'第一段\n第二段'} disabled={false} />)
  await user.click(screen.getByRole('button', { name: 'zhishu.translate.save_word' }))
}

describe('ZhishuSaveAsWord', () => {
  beforeEach(() => vi.clearAllMocks())

  it('exports the lines as separate paragraphs and says when it is saved', async () => {
    mocks.request.mockResolvedValue(true)
    await save()

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('common.saved'))
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('export.word.from_markdown', {
      markdown: '第一段\n\n第二段',
      fileName: 'zhishu.translate.word_file_name'
    })
  })

  it('stays quiet when the user closes the save dialog', async () => {
    mocks.request.mockResolvedValue(false)
    await save()

    await waitFor(() => expect(screen.getByRole('button')).toBeEnabled())
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('tells the user what to do when the file cannot be written', async () => {
    mocks.request.mockRejectedValue(new Error('EBUSY'))
    await save()

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('zhishu.translate.word_save_failed'))
  })
})
