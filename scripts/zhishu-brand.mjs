/**
 * Lingshu Workbench (灵枢工作台) is the Zhishu Workbench for users of the Lingshu site: the same code under the
 * Lingshu name, site, app key, program name, URL scheme, data directory and icon. The release workflow builds the
 * Zhishu installers first, then runs `node scripts/zhishu-brand.mjs lingshu` on its throwaway checkout and builds again.
 * The source stays Zhishu-only; never commit a checkout this script has rewritten.
 *
 *   node scripts/zhishu-brand.mjs lingshu   rewrite brand text in the checkout and draw the Lingshu icons
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(import.meta.url), '..', '..')

/** The Lingshu site publishes its logo here; the build draws every icon from it. */
const LINGSHU_LOGO_URL = 'https://lingshu.yituohub.com/lingshu-logo.svg'

/** Ordered: the site and ids go first, so the later name rules never see them half-renamed. */
const LINGSHU_REPLACEMENTS = [
  ['https://zhishuhub.com', 'https://lingshu.yituohub.com'],
  ['com.zhishuhub.studio', 'com.yituohub.lingshu.studio'],
  // NSIS GUID: a different one lets both workbenches be installed side by side.
  ['842119f6-3012-468e-84d1-37044b039e72', 'b01e4834-0147-470e-9d24-fb594a145937'],
  ['zsgzt262', 'lsgzt262'],
  ['ZhishuStudio', 'LingshuStudio'],
  ['zhishustudio', 'lingshustudio'],
  ['智枢', '灵枢'],
  // The bare English word only: identifiers such as isZhishuManaged or ZhishuGate keep their names.
  [/\bZhishu\b/g, 'Lingshu']
]

export function rebrandText(text) {
  let result = text
  for (const [from, to] of LINGSHU_REPLACEMENTS) {
    result = typeof from === 'string' ? result.replaceAll(from, to) : result.replace(from, to)
  }
  return result
}

const TEXT_FILE = /\.(?:[cm]?[jt]sx?|json|html|css|md|ya?ml|nsh|txt)$/

/** Tracked files that end up in the app or the installer: the bundled sources, packaged resources and packaging config. */
function brandedFiles() {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'src', 'resources', 'packages'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  })
    .split('\0')
    .filter((file) => TEXT_FILE.test(file))
  return [...tracked, 'electron-builder.zhishu.config.cjs', 'build/zhishu-nsis-installer.nsh']
}

function rebrandCheckout() {
  let changed = 0
  for (const file of brandedFiles()) {
    const path = join(ROOT, file)
    const text = readFileSync(path, 'utf8')
    const next = rebrandText(text)
    if (next !== text) {
      writeFileSync(path, next)
      changed++
    }
  }
  if (changed === 0) throw new Error('no Zhishu brand text found; is this the zhishu branch?')
  console.log(`rebranded ${changed} files`)
}

/** An .ico whose entries are PNG images (Windows Vista and later read them). */
export function encodeIco(images) {
  const header = Buffer.alloc(6 + images.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16
    header.writeUInt8(size >= 256 ? 0 : size, entry)
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...images.map(({ png }) => png)])
}

/** PNG-backed .icns types and the pixel size each one holds. */
export const ICNS_TYPES = [
  ['ic11', 32],
  ['ic12', 64],
  ['ic07', 128],
  ['ic13', 256],
  ['ic08', 256],
  ['ic14', 512],
  ['ic09', 512],
  ['ic10', 1024]
]

export function encodeIcns(pngBySize) {
  const chunks = ICNS_TYPES.map(([type, size]) => {
    const png = pngBySize.get(size)
    const head = Buffer.alloc(8)
    head.write(type, 0, 'latin1')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'latin1')
  head.writeUInt32BE(8 + chunks.reduce((total, chunk) => total + chunk.length, 0), 4)
  return Buffer.concat([head, ...chunks])
}

/** The macOS menu bar wants a one-color mark: the logo without its background tile, in black or white. */
export function trayMarkSvg(svg, color) {
  return svg.replace(/<rect\b[^>]*\/>/, '').replace(/#[0-9a-f]{3,8}\b/gi, color)
}

async function fetchLogo() {
  const response = await fetch(LINGSHU_LOGO_URL, { signal: AbortSignal.timeout(30_000) })
  const svg = await response.text()
  if (!response.ok || !/<svg[\s>]/.test(svg)) {
    throw new Error(`could not read the Lingshu logo from ${LINGSHU_LOGO_URL} (HTTP ${response.status})`)
  }
  return svg
}

async function drawIcons() {
  const { default: sharp } = await import('sharp')
  const svg = await fetchLogo()
  const clear = { r: 0, g: 0, b: 0, alpha: 0 }
  const render = (source, size) =>
    sharp(Buffer.from(source), { density: 72 * 16 }).resize(size, size, { fit: 'contain', background: clear })
  // App icons keep a margin around the tile, like the macOS icon grid (824 of 1024).
  const tile = await render(svg, 824)
    .extend({ top: 100, bottom: 100, left: 100, right: 100, background: clear })
    .png()
    .toBuffer()
  const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
  const pngBySize = new Map()
  for (const size of sizes) {
    pngBySize.set(size, size === 1024 ? tile : await sharp(tile).resize(size, size).png().toBuffer())
  }

  const write = (file, data) => writeFileSync(join(ROOT, file), data)
  for (const file of ['build/icon.png', 'build/logo.png', 'src/renderer/assets/images/logo.png']) write(file, tile)
  for (const size of sizes) write(`build/icons/${size}x${size}.png`, pngBySize.get(size))
  write('build/icon.ico', encodeIco([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: pngBySize.get(size) }))))
  write('build/icon.icns', encodeIcns(pngBySize))
  write('build/tray_icon.png', await render(svg, 66).png().toBuffer())
  write('build/tray_icon_dark.png', await render(trayMarkSvg(svg, '#000'), 66).png().toBuffer())
  write('build/tray_icon_light.png', await render(trayMarkSvg(svg, '#fff'), 66).png().toBuffer())
  console.log('drew the Lingshu icons')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const brand = process.argv[2]
  if (brand !== 'lingshu') {
    console.error('usage: node scripts/zhishu-brand.mjs lingshu')
    process.exit(1)
  }
  rebrandCheckout()
  await drawIcons()
}
