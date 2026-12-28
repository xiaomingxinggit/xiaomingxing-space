import { iconParkIndex } from '../../shared/board-materials'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import { avatarArt } from './avatarArt'
import { uid } from './boardModel'
import { markerGroups, markerTitle } from './markerCatalog'
import { prototypeMaterials } from './prototypeCatalog'
import type { LibraryItem } from './shapeCatalog'

export type MaterialItem = {
  key: string; name: string; keywords: string; color?: string; prototype?: LibraryItem
}
export type MaterialGroup = { name: string; items: MaterialItem[] }
type Category = { name: string; groups: MaterialGroup[]; count: number; preview: MaterialItem[] }
const normal = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\ufe0f/g, '').trim()
const compact = (value: string) => value.replace(/[\s_-]/g, '')
const aliases = new Map([
  ['chart-histogram', '柱状图 柱形图 bar chart barchart'], ['chart-pie', '饼状图 piechart'],
  ['chart-line', '折线图 趋势图 linechart'], ['chart-ring', '圆环图 donut'],
  ['two-dimensional-code', '二维码 qr qrcode'], ['shopping-cart', '购物车 cart'],
  ['degree-hat', '学士帽 毕业 graduation'], ['map-distance', '测距 路线 里程'],
  ['online-meeting', '视频会议 远程会议'], ['cloud-storage', '云盘 网盘 对象存储'],
  ['data-server', '服务器 主机 server'], ['address-book', '联系人 通讯簿 contacts'],
])

function item(key: string, name: string, extra: string, color?: string): MaterialItem {
  return { key, name, keywords: normal([name, key, compact(key), extra].join(' ')), color }
}

const park = new Map<string, MaterialItem[]>([['用户', []], ['交流沟通', []], ['基础', []], ['箭头方向', []],
  ['编辑', []], ['界面组件', []], ['时间日期', []], ['天气', []], ['办公文档', []], ['硬件', []]])
for (const [key, title, group, extra] of iconParkIndex) {
  if (!park.has(group)) park.set(group, [])
  const entry = item('iconpark:' + key, key === 'avatar' ? '人像' : title,
    [title, extra, compact(key), aliases.get(key)].join(' '), '#4E83FD')
  park.get(group)!.push(entry)
}
const parkGroups = Array.from(park, ([name, items]) => ({ name, items }))
// 与第一排常用人物对齐，新增的婴儿图标放在这一组的末尾。
const people = parkGroups[0].items
const baby = people.findIndex(entry => entry.key === 'iconpark:baby')
if (baby >= 0) people.push(...people.splice(baby, 1))

const allIcons = parkGroups.flatMap(g => g.items)
function icons(name: string, filter: RegExp, color: string): MaterialGroup {
  return { name, items: allIcons.filter(i => filter.test(i.key.slice(9))).map(i => ({ ...i, color })) }
}
function theme(name: string, group: string, color: string): MaterialGroup {
  return { name, items: park.get(group)!.map(entry => ({ ...entry, color })) }
}
function category(name: string, groups: MaterialGroup[]): Category {
  const entries = groups.flatMap(g => g.items)
  return { name, groups, preview: entries.slice(0, 8), count: entries.length }
}

const marks = markerGroups.map(({ name, items, keys, category }) => ({
  name, category, items: items.map((symbol, i) => item((category === '项目管理' ? 'marker:' : 'emoji:') + symbol, markerTitle(symbol), keys[i])),
}))
const prototypes = prototypeMaterials.map(proto =>
  ({ ...item('prototype:' + proto.name, proto.name, proto.keywords), prototype: proto }))

export const materialCategories = [
  category('IconPark', parkGroups),
  category('通用图标', ['基础', '界面组件', '编辑', '箭头方向'].map(name =>
    ({ name, items: park.get(name)!.map(entry => ({ ...entry, color: '#1F2329' })) }))),
  category('原型图', [{ name: '原型图', items: prototypes }]),
  category('用户头像', [{ name: '头像', items: avatarArt.map(a => item('avatar:' + a.id, a.name, a.keywords + ' avatar')) }]),
  category('项目管理', marks.filter(g => g.category === '项目管理')),
  category('云计算图标', [
    icons('计算与存储', /^(cloud-storage|link-cloud|data-server|server$|hard-disk|solid-state-disk|disk|network-drive|chip|cpu|memory|terminal)/, '#3370FF'),
    icons('数据库', /^database/, '#14A588'),
    icons('数据分析', /^data-(?!server)/, '#7F56D9'),
  ]),
  category('网络架构图', [
    icons('网络设备', /^(router|ethernet|wifi|close-wifi|network-tree|signal-tower|webcam|computer|laptop|monitor|phone|ipad|mac-pro)/, '#1570A6'),
    icons('拓扑与连接', /^(connection|branch|four-point-connection|.*-branch|.*-connection)/, '#3779D7'),
    { name: '安全防护', items: park.get('安全 & 防护')!.map(entry => ({ ...entry, color: '#0E906F' })) },
  ]),
  category('系统表情', marks.filter(g => g.category !== '项目管理')),
  // 按画图用途重排本地 IconPark 目录。分类的颜色只影响新插入的图标，保存仍用原来的素材键。
  category('数据可视化', [
    theme('图表与趋势', '数据图表', '#385ED3'), theme('数据与存储', '数据', '#14856F'),
  ]),
  category('办公协作', [
    theme('沟通与会议', '交流沟通', '#2572D9'), theme('日程', '时间日期', '#137F75'),
    theme('文档与文件', '办公文档', '#465C85'),
  ]),
  category('商业金融', [
    theme('购物与支付', '电商财产', '#A26310'),
    icons('商务往来', /^(cooperative-handshake|agreement|audit|certificate|market-analysis|order|target|permissions)$/, '#536BD4'),
  ]),
  category('教育科研', [
    icons('课堂与阅读', /^(blackboard|classroom|degree-hat|school|bachelor-cap|book|book-open|bookshelf|read-book|notebook-and-pen|pencil|chinese|english)$/, '#4068CB'),
    theme('测量与实验', '测量 & 试验', '#118A88'),
  ]),
  category('旅行地图', [
    theme('交通与景点', '交通旅游', '#167C9C'), theme('城市与建筑', '建筑', '#5B62AF'),
  ]),
  category('自然生态', [
    theme('天气与季节', '天气', '#277AC3'), theme('动物', '动物', '#AD5B27'),
    theme('植物与能源', '能源 & 生命', '#158764'),
  ]),
  category('生活美食', [
    theme('食物与饮品', '食品', '#B85A2E'), theme('家居用品', '生活', '#785AC0'),
  ]),
  category('运动健康', [
    theme('运动与健身', '体育运动', '#237AC9'), theme('医疗与健康', '医疗健康', '#11856D'),
  ]),
]

const byId = new Map<string, MaterialItem>()
function recentId(entry: MaterialItem) {
  return entry.color && entry.color !== '#4E83FD' ? entry.key + entry.color : entry.key
}
for (const c of materialCategories) for (const g of c.groups) for (const entry of g.items) {
  byId.set(recentId(entry), entry)
}

export function materialByKey(key: string): MaterialItem | undefined {
  // 最近使用还会记录分类颜色，画板文件中的素材键不包含该后缀。
  const entry = byId.get(key)
  return entry?.key === key ? entry : undefined
}

export function materialGroups(query: string, scope?: string, replacing = false): MaterialGroup[] {
  const words = normal(query).split(/\s+/).filter(Boolean).map(word => compact(word) || word)
  const found = new Set<string>()
  const matches: MaterialGroup[] = []
  for (const c of materialCategories) {
    if ((scope && c.name !== scope) || (replacing && c.name === '原型图')) continue
    const visible: MaterialItem[] = []
    for (const g of c.groups) {
      const rest = words.filter(word => !normal(c.name + ' ' + g.name).includes(word))
      const items = g.items.filter(entry => {
        if (found.has(entry.key) || !rest.every(word => /^\d/.test(word) && entry.key.startsWith('marker:')
          ? entry.name.split(' ')[1]?.startsWith(word) : entry.keywords.includes(word))) return false
        found.add(entry.key)
        return true
      })
      if (scope && items.length) matches.push({ name: g.name, items })
      else visible.push(...items)
    }
    if (!scope && visible.length) matches.push({ name: c.name, items: visible })
  }
  if (words.length) {
    // 回车直接使用首项。完整图标名或标识比其他图标的关键词优先，分数相同保持原目录顺序。
    const key = words.join('')
    const priority = new Map<MaterialItem, number>()
    const compare = (a: MaterialItem, b: MaterialItem) => priority.get(a)! - priority.get(b)!
    for (const group of matches) {
      for (const entry of group.items) {
        const name = compact(normal(entry.name))
        const slug = compact(entry.key.slice(entry.key.indexOf(':') + 1))
        priority.set(entry, slug === key || name === key ? 0 : name.startsWith(key) || slug.startsWith(key) ? 1 : 2)
      }
      group.items.sort(compare)
    }
    matches.sort((a, b) => compare(a.items[0], b.items[0]))
  }
  return matches
}

export function materialPart(entry: MaterialItem): CanvasDocument {
  if (entry.prototype) return entry.prototype.create()
  const text = entry.key.startsWith('emoji:') ? entry.key.slice(6) : entry.name
  return { spaceBoard: 1, edges: [], nodes: [{ type: 'text', shape: 'emoji', text, id: uid(), x: 0, y: 0, width: 48, height: 48,
    material: entry.key, ...(entry.color && { color: entry.color }) }] }
}

export function swapMaterial(node: CanvasNode, entry: MaterialItem): CanvasNode {
  if (entry.prototype || node.locked || !node.material || node.type !== 'text') return node
  const text = entry.key.startsWith('emoji:') ? entry.key.slice(6) : entry.name
  return { ...node, material: entry.key, text, ...(entry.color && { color: node.color ?? entry.color }) }
}

const recentKey = 'space.board.materials.v1'
export function recentMaterials(keys: unknown, replacing = false): MaterialItem[] {
  if (!Array.isArray(keys)) return []
  const entries = new Map<string, MaterialItem>()
  for (const key of keys) {
    const entry = byId.get(key)
    if (entry && !(replacing && entry.prototype) && !entries.has(entry.key)) entries.set(entry.key, entry)
    if (entries.size === 10) break
  }
  return [...entries.values()]
}

export function updateRecent(keys: unknown, entry: MaterialItem) {
  return recentMaterials([recentId(entry), ...(Array.isArray(keys) ? keys : [])]).map(recentId)
}

export function readRecent() {
  try { return recentMaterials(JSON.parse(localStorage.getItem(recentKey) ?? '[]')) }
  catch { return [] }
}
export function rememberMaterial(entry: MaterialItem) {
  const keys = updateRecent(readRecent().map(recentId), entry)
  try { localStorage.setItem(recentKey, JSON.stringify(keys)) } catch { /* 浏览器禁用存储时仍可画图。 */ }
  return recentMaterials(keys)
}
