/**
 * Zhishu Workbench (智枢工作台) packaging, used by .github/workflows/zhishu-release.yml.
 *
 * Starts from the upstream electron-builder.yml and overrides its identity so it installs and stores
 * data next to, never on top of, an installed Cherry Studio: a different appId, NSIS GUID, program
 * name, userData directory (from the packaged `name` / `productName`) and URL scheme.
 * Builds installers only (NSIS exe, dmg): Windows unsigned, macOS ad-hoc signed, nothing notarized. Nothing is uploaded to an update feed: on Windows the app
 * asks the Zhishu site for the newest installer (see AppUpdaterService), macOS users download from the site.
 *
 * The base file is read and spread here instead of `extends`, because electron-builder merges
 * arrays across `extends` (it would keep the `cherrystudio` scheme and the portable / zip targets).
 */
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const { parse } = require('yaml')

const base = parse(readFileSync(join(__dirname, 'electron-builder.yml'), 'utf8'))
// The upstream release notes describe Cherry Studio releases; the installers carry none.
delete base.releaseInfo

const MAC_USAGE = {
  NSSpeechRecognitionUsageDescription: '智枢工作台在本机把语音转成文字。',
  NSCalendarsUsageDescription: '智枢工作台允许本地 MCP 服务读取和管理你的日历。',
  NSCalendarsFullAccessUsageDescription: '智枢工作台允许本地 MCP 服务读取和管理你的日历。',
  NSCalendarsWriteOnlyAccessUsageDescription: '智枢工作台允许本地 MCP 服务创建日历事件。',
  NSRemindersUsageDescription: '智枢工作台允许本地 MCP 服务读取和管理你的提醒事项。',
  NSRemindersFullAccessUsageDescription: '智枢工作台允许本地 MCP 服务读取和管理你的提醒事项。',
  NSAppleEventsUsageDescription: '智枢工作台允许本地 MCP 服务用 AppleScript 控制其他应用。'
}

module.exports = {
  ...base,
  appId: 'com.zhishuhub.studio',
  productName: 'ZhishuStudio',
  extraMetadata: {
    name: 'ZhishuStudio',
    productName: 'ZhishuStudio',
    desktopName: 'ZhishuStudio.desktop',
    author: 'Zhishu',
    homepage: 'https://github.com/zhishuhub/cherry-studio',
    cherryEdition: 'global'
  },
  protocols: [{ name: 'ZhishuStudio', schemes: ['zhishustudio'] }],
  electronLanguages: ['zh-CN', 'en-US', 'zh_CN', 'en'],
  files: [...base.files, '!electron-builder.zhishu.config.cjs'],
  win: {
    ...base.win,
    executableName: 'ZhishuStudio',
    artifactName: '${productName}-${version}-win-${arch}.${ext}',
    target: [{ target: 'nsis' }]
  },
  nsis: {
    ...base.nsis,
    guid: '842119f6-3012-468e-84d1-37044b039e72',
    artifactName: '${productName}-${version}-win-${arch}.${ext}',
    shortcutName: '智枢工作台',
    uninstallDisplayName: '智枢工作台',
    // 2052 = Simplified Chinese installer pages
    language: '2052',
    // Same checks as upstream; the wrong-architecture message points at the app page on the Zhishu site.
    include: 'build/zhishu-nsis-installer.nsh',
    differentialPackage: false
  },
  mac: {
    ...base.mac,
    // No Apple certificate, so sign ad-hoc ('-') with the upstream signer. Skipping signing leaves Electron's own
    // signature broken by packaging, and a downloaded app with a broken signature is reported as "damaged";
    // an ad-hoc signed one only asks the user to allow it once in System Settings → Privacy & Security.
    // The entitlements keep disable-library-validation, which ad-hoc signing with the hardened runtime needs.
    identity: '-',
    notarize: false,
    artifactName: '${productName}-${version}-mac-${arch}.${ext}',
    target: [{ target: 'dmg' }],
    extendInfo: { ...base.mac.extendInfo, ...MAC_USAGE }
  },
  linux: {
    ...base.linux,
    executableName: 'ZhishuStudio',
    artifactName: '${productName}-${version}-linux-${arch}.${ext}',
    desktop: { entry: { Name: '智枢工作台', StartupWMClass: 'ZhishuStudio' } },
    mimeTypes: ['x-scheme-handler/zhishustudio']
  },
  // Only so the package carries resources/app-update.yml, which electron-updater needs for its download cache;
  // the feed itself is set at check time and the workflow builds with --publish never.
  publish: { provider: 'generic', url: 'https://zhishuhub.com/apps/zsgzt262' }
}
