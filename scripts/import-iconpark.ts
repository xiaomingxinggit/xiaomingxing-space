// 可选维护工具，平时开发和构建均使用已检入的静态素材。
// 官方 @icon-park/svg@1.4.2 的 npm pack 包解压到临时路径后运行
// node --experimental-strip-types scripts/import-iconpark.ts <临时路径>/package
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const folder = resolve(process.argv[2])
const read = (name: string) => readFileSync(join(folder, name), 'utf8')
const pkg = JSON.parse(read('package.json'))
if (pkg.name !== '@icon-park/svg' || pkg.version !== '1.4.2') throw new Error('需要官方 @icon-park/svg@1.4.2')
type RecordEntry = { name: string; title: string; category: string; categoryCN: string; tag: string[] }
const meta: RecordEntry[] = JSON.parse(read('icons.json'))
const source: Record<string, (options: object) => string> = createRequire(import.meta.url)(folder)
const drawings = new Map(Object.entries(source).map(([entry, draw]) => [entry.toLowerCase(), draw]))
const sheet: string[] = []
const index: string[] = []
const origin = 'Copyright 2019-present Bytedance Inc. IconPark @icon-park/svg 1.4.2. Apache-2.0.'
const changes = 'Adapted for Xiaomingxing Space. Local SVG symbols, fixed IDs, stroke width and searchable metadata.'
for (const { name, title, category, categoryCN, tag } of meta) {
  const render = drawings.get(name.replaceAll('-', ''))
  if (!render || !/^[-a-z0-9]+$/.test(name)) throw new Error(name)
  const svg = render({ size: 48, strokeWidth: 3, theme: 'outline' })
  let content = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))
  // 仅改写定义和对应的内部引用，保留所有绘图、蒙版与剪裁参数。
  for (const [, id] of content.matchAll(/ id="([^"]+)"/g)) content = content.replaceAll(id, 'mask-' + name)
  if (!content || /<script|<image|<foreignObject|href=| on\w+=|url\((?!#)/i.test(content)) throw new Error(name)
  sheet.push('<symbol id="' + name + '" viewBox="0 0 48 48" fill="none">' + content + '</symbol>')
  const group = categoryCN === '用户人名' ? '用户' : categoryCN
  index.push(JSON.stringify([name, title, group, [category, ...new Set(tag)].join(' ')]))
}
mkdirSync('src/canvas/art', { recursive: true })
mkdirSync('public/licenses', { recursive: true })
writeFileSync('src/canvas/art/iconpark.svg', [
  '<svg xmlns="http://www.w3.org/2000/svg">', '<!-- ' + origin + ' ' + changes + ' -->', ...sheet, '</svg>', '',
].join('\n'))
writeFileSync('shared/iconpark.json', '[\n' + index.join(',\n') + '\n]\n')
writeFileSync('public/licenses/IconPark.txt', [origin, changes, 'https://github.com/bytedance/IconPark', '',
  read('LICENSE').trimEnd().split(/\r?\n/).map(line => line.trimEnd()).join('\n'), ''].join('\n'))
