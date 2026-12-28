import { boardByteLimit, exceedsBoardLimit } from './boardPayload'
import type { CanvasDocument, CanvasNode, TextRange } from '../../shared/board-types'
import { boardItems, nodeText, tableCells, type TextNode } from './boardModel'
import { cellParts, setCellRuns, tableCellNode, withCellStyles } from './tableText'
import { mergeIndex } from './tableSelection'
import { growText } from './boardText'
import { listPrefix } from './drawing'
import { reflowMind } from './mindLayout'
import { replaceRuns } from './textRuns'

// from、to 始终指向原文。displayFrom 指向画面正文或所在格，包含自动生成的列表前缀。
export type BoardMatch = TextRange & {
  id: string; field: 'text' | 'tableTitle' | 'description' | 'label' | 'file'
  text: string; replaceable: boolean; cell?: string; displayFrom: number
}

function protectedItems(doc: CanvasDocument) {
  const items = boardItems(doc)
  const groups = new Set(items.filter(n => n.locked && n.group).map(n => n.group))
  return new Set(items.filter(n => n.locked || (n.group && groups.has(n.group))).map(n => n.id))
}

function searchText(text: string) {
  const lower = text.toLowerCase()
  if (lower.length === text.length) return lower
  // 少数大写字母转为小写后会多出组合字符，保留这些字母，确保位置仍对应原文。
  return text.replace(/\p{Uppercase}/gu, c => {
    const letter = c.toLowerCase()
    return letter.length === c.length ? letter : c
  })
}

// 合并后的显示文字由各个非空格按行拼成。仅映射高亮，替换仍使用原表格里的 UTF-16 位置。
function mergedOffsets(node: CanvasNode) {
  const cells = tableCells(node)
  const positions = new Map<string, { cell: string; offset: number }>()
  for (const region of mergeIndex(node).regions) {
    const cell = region.top + ',' + region.left
    for (const part of cellParts(node, cells, region.top, region.left)) {
      positions.set(part.id, { cell, offset: part.from })
    }
  }
  return positions
}

export function findOccurrences(doc: CanvasDocument, query: string) {
  const needle = searchText(query.trim())
  const matches: BoardMatch[] = []
  if (!needle || /[\ud800-\udfff]/u.test(needle)) return matches
  const locked = protectedItems(doc)

  function scan(id: string, field: BoardMatch['field'], text: string, writable: number, node?: CanvasNode) {
    const table = node?.shape === 'table'
    if (text.length < needle.length || (table && /[\t\r\n]/.test(needle))) return
    const content = searchText(text)
    const breaks = table ? text.matchAll(/\t|\r\n?|\n/g)
      : node?.list || node?.shape === 'mind' || field === 'description' ? text.matchAll(/\r\n?|\n/g) : undefined
    let split = breaks?.next().value
    const merged = table && node.merges ? mergedOffsets(node) : undefined
    let original: string | undefined, cell: string | undefined, prefix = 0
    let row = 0, col = 0, shift = table ? 0 : listPrefix(node?.list, 0).length
    for (let from = content.indexOf(needle); from >= 0; from = content.indexOf(needle, from + needle.length)) {
      const to = from + needle.length
      while (split && split.index < from) {
        if (split[0] === '\t') col++
        else { row++; col = 0 }
        if (table) shift = -split.index - split[0].length
        else shift += listPrefix(node?.list, row).length + 1 - split[0].length
        split = breaks?.next().value
      }
      if (table && original !== row + ',' + col) {
        original = row + ',' + col
        const position = merged?.get(original)
        cell = position?.cell ?? original
        prefix = (position?.offset ?? 0) + listPrefix(tableCellNode(node, cell).list, 0).length
      }
      matches.push({ id, field, text, from, to, cell, displayFrom: from + shift + prefix, replaceable: to <= writable })
    }
  }
  for (const n of doc.nodes) {
    if (n.shape === 'anchor' || n.shape === 'pen') continue
    if (n.type === 'file') scan(n.id, 'file', nodeText(n), 0)
    else {
      const editable = !n.material && !locked.has(n.id)
      if (n.tableTitle) scan(n.id, 'tableTitle', n.tableTitle, editable ? n.tableTitle.length : 0)
      // 旧批注的回复仅供查阅，正文之后的命中不允许写入。
      scan(n.id, 'text', nodeText(n), editable ? n.text.length : 0, n)
      if (n.description) scan(n.id, 'description', n.description, editable ? n.description.length : 0)
    }
  }
  for (const e of doc.edges) {
    if (e.label) scan(e.id, 'label', e.label, e.locked || locked.has(e.id) ? 0 : e.label.length)
  }
  return matches
}

// 兼容原来按元素列举的调用者。
export function matchItems(doc: CanvasDocument, query: string) {
  const found = new Map<string, boolean>()
  for (const hit of findOccurrences(doc, query)) found.set(hit.id, hit.replaceable || !!found.get(hit.id))
  return [...doc.nodes, ...doc.edges].filter(n => found.has(n.id)).map(n => ({
    id: n.id, text: 'type' in n ? [n.tableTitle, nodeText(n), n.description].filter(Boolean).join(' · ') : n.label!,
    replaceable: found.get(n.id)!,
  }))
}

function substitute(text: string, matches: BoardMatch[], value: string) {
  let result = '', offset = 0
  for (const { from, to } of matches) {
    result += text.slice(offset, from) + value
    offset = to
  }
  return result + text.slice(offset)
}

// 命中按整表原文排序。重新定位到实际储存文字的格子，不把合并格的显示偏移或列表符号计入区间。
function replaceTableRuns(node: TextNode, matches: BoardMatch[], value: string) {
  if (!matches.length || !node.cellStyles) return node
  const styles = { ...node.cellStyles }
  let row = 0, col = 0, start = 0, cursor = 0
  for (const split of node.text.matchAll(/\t|\r\n?|\n|$/g)) {
    const id = row + ',' + col, runs = styles[id]?.runs
    const first = cursor
    while (cursor < matches.length && matches[cursor].from < split.index) cursor++
    if (runs && first < cursor) {
      const edits = matches.slice(first, cursor).map(m => ({ from: m.from - start, to: m.to - start }))
      setCellRuns(styles, id, replaceRuns(node.text.slice(start, split.index), edits, value, runs))
    }
    if (cursor === matches.length) break
    if (split[0] === '\t') col++
    else { row++; col = 0 }
    start = split.index + split[0].length
  }
  return withCellStyles(node, styles)
}

const tooLarge = () => new RangeError('替换后将超出画板的 4 MB 上限，未更改内容。')
const cellText = (value: string) => value.replace(/[\t\r\n]+/g, ' ')
const singleLine = (hit: BoardMatch) => !!hit.cell || hit.field === 'tableTitle'

// 新文字可能仍包含查找词，先跳过刚插入的部分，表格按实际写入长度计算。
export function nextOccurrence(remaining: BoardMatch[], item: BoardMatch, position: number, value: string) {
  const end = item.from + (singleLine(item) ? cellText(value) : value).length
  return Math.max(0, remaining.findIndex((m, i) => i >= position
    && (m.id !== item.id || m.field !== item.field || m.from >= end)))
}

export function replaceText(doc: CanvasDocument, query: string, value: string, target?: string | BoardMatch) {
  if (/[\0\ud800-\udfff]/u.test(value)) throw new RangeError('替换内容含有无效字符，未更改画板。')
  const grouped = new Map<string, BoardMatch[]>()
  const tableValue = cellText(value)
  const bytes = new Blob([JSON.stringify(value)]).size - 2
  const tableBytes = value === tableValue ? bytes : new Blob([JSON.stringify(tableValue)]).size - 2
  let inserted = 0
  for (const hit of findOccurrences(doc, query)) {
    if (!hit.replaceable || (typeof target === 'string' && target !== hit.id)) continue
    if (typeof target === 'object' && (target.id !== hit.id || target.field !== hit.field
      || target.from !== hit.from || target.to !== hit.to)) continue
    // 先按插入内容拦截成倍膨胀的文本，避免构造可能超出浏览器字符串限制的结果。
    inserted += singleLine(hit) ? tableBytes : bytes
    if (inserted > boardByteLimit) throw tooLarge()
    const matches = grouped.get(hit.id) ?? []
    matches.push(hit)
    grouped.set(hit.id, matches)
  }
  if (!grouped.size) return doc
  let changed = false, mind = false
  const nodes = doc.nodes.map(n => {
    const matches = grouped.get(n.id)
    if (!matches || n.type !== 'text') return n
    const body = matches.filter(m => m.field === 'text')
    const replacement = n.shape === 'table' ? tableValue : value
    const text = substitute(n.text, body, replacement)
    const titles = matches.filter(m => m.field === 'tableTitle')
    const title = titles.length ? substitute(n.tableTitle!, titles, tableValue) : n.tableTitle
    const tableTitle = titles.length && !title?.trim() ? undefined : title
    if (tableTitle && tableTitle.length > 512) throw new RangeError('表格标题最多支持 512 个字符，未更改内容。')
    const details = n.description ? matches.filter(m => m.field === 'description') : []
    const description = n.description && substitute(n.description, details, value)
    if (text === n.text && tableTitle === n.tableTitle && description === n.description) return n
    changed = true
    if (n.shape === 'mind') mind = true
    const styled = n.shape === 'table' && text !== n.text ? replaceTableRuns(n, body, replacement) : n
    return growText({ ...styled, text, ...(n.tableTitle && { tableTitle }), ...(n.description && { description }),
      ...(n.description && n.descriptionRuns && { descriptionRuns: replaceRuns(n.description, details, value, n.descriptionRuns) }),
      ...(n.runs && { runs: replaceRuns(n.text, body, replacement, n.runs) }) })
  })
  const edges = doc.edges.map(e => {
    const matches = grouped.get(e.id)
    if (!matches || !e.label) return e
    const label = substitute(e.label, matches, value)
    if (label === e.label) return e
    changed = true
    return { ...e, label, ...(e.runs && { runs: label.trim() ? replaceRuns(e.label, matches, value, e.runs) : undefined }),
      ...(!label.trim() && { href: undefined }) }
  })
  if (!changed) return doc
  const changedDoc = { ...doc, nodes, edges }
  const document = mind ? reflowMind(changedDoc) : changedDoc
  if (exceedsBoardLimit(document)) throw tooLarge()
  return document
}
