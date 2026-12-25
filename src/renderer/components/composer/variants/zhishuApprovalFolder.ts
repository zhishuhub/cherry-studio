import { createContext } from 'react'

/** Zhishu build: the folder the surrounding task works in, to tell files outside it apart in an approval. */
export const ZhishuApprovalFolderContext = createContext<string | undefined>(undefined)
