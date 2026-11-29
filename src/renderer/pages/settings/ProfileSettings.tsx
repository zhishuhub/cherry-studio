import { AccountSignOutButton } from '@renderer/components/AccountSignOutButton'
import { SettingsContentColumn } from '@renderer/components/SettingsPrimitives'
import { UserProfileEditor } from '@renderer/components/UserProfileEditor'
import { isZhishuManaged } from '@shared/data/presets/zhishu'

import { SubscriptionSettings } from './SubscriptionSettings'

export function ProfileSettings() {
  return (
    <SettingsContentColumn>
      <div className="space-y-6">
        <div id="setting-profile-profile">
          <UserProfileEditor />
        </div>
        {/* The Cherry account and subscription do not exist in Zhishu Workbench. */}
        {!isZhishuManaged() && <SubscriptionSettings />}
        {!isZhishuManaged() && <AccountSignOutButton />}
      </div>
    </SettingsContentColumn>
  )
}
