import dayjs from 'dayjs'

import { ipcApi } from '@renderer/ipc'
import { BACKUP_FILE_PREFIX } from '@shared/data/presets/zhishu'

export async function createDefaultBackupFileName(): Promise<string> {
  const [deviceType, hostname] = await Promise.all([
    ipcApi.request('system.get_device_type'),
    ipcApi.request('system.get_hostname')
  ])
  const timestamp = dayjs().format('YYYYMMDDHHmmss')

  return `${BACKUP_FILE_PREFIX}.${timestamp}.${hostname}.${deviceType}.zip`
}
