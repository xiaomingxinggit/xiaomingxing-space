import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import { expandSelection, lockedTargets } from './boardCommands'
import { copySelection, cutSelection, protectedMind, selectionContent } from './boardModel'
import { copyTableSlice, separateTable, setTableCell } from './boardTable'
import { independentMedia } from './mindMedia'
import { reflowMind } from './mindLayout'
import { exceedsBoardLimit } from './boardPayload'

// 按剪贴板的实际内容一次剪切。锚点可能由多条线共用，交给 cutSelection 回收。
export function cutItems(doc: CanvasDocument, selection: string[]): CanvasDocument | undefined {
  const part = selectionContent(doc, expandSelection(doc, selection, true))
  const protectedIds = protectedMind(doc)
  for (const id of lockedTargets(doc)) protectedIds.add(id)
  const items = [...part.nodes, ...part.edges]
  if (!items.length || items.some(item => item.locked || protectedIds.has(item.id))) return
  const removed = new Set(items.map(item => item.id))
  if (selection.some(id => !removed.has(id))) return
  for (const node of part.nodes) if (node.shape === 'anchor') removed.delete(node.id)

  // 未选的跨界线保留在原画板。导图子树只需断开父边，带说明的父边转为普通线。
  const detached: string[] = []
  for (const edge of doc.edges) {
    if (removed.has(edge.id) || !(removed.has(edge.fromNode) || removed.has(edge.toNode))) continue
    if (edge.locked) return
    if (!edge.mind || edge.label || edge.href) detached.push(edge.id)
  }
  let rest = doc
  if (detached.length) {
    // 复用复制单条线时的端点位置、旋转和留白。画板文件中的锚点必须是整数坐标。
    const kept = new Set(doc.nodes.filter(n => !removed.has(n.id)).map(n => n.id))
    rest = selectionContent(doc, [...kept, ...detached])
    for (const node of rest.nodes) {
      if (kept.has(node.id)) continue
      node.x = Math.round(node.x)
      node.y = Math.round(node.y)
      if (Math.abs(node.x) > 10_000_000 || Math.abs(node.y) > 10_000_000) return
    }
  }
  const result = cutSelection(rest, [...removed])
  // 补出的锚点和新标识可能让原地粘贴超限，剪切前先为选区留下容量。
  const copy = copySelection(part, part.nodes.map(n => n.id), { x: 0, y: 0 })
  if (exceedsBoardLimit({ ...result, nodes: [...result.nodes, ...copy.nodes], edges: [...result.edges, ...copy.edges] })) return
  return result
}

// 剪单元格或主题插图时，原表和主题留在画板上。为将内容粘到空白处生成的新图形预留容量。
export function cutDetail(doc: CanvasDocument, node: CanvasNode, cell?: string) {
  if (node.locked || node.type !== 'text' || !doc.nodes.includes(node)) return
  const slice = cell && node.shape === 'table' ? copyTableSlice(node, cell) : undefined
  const separate = slice ? separateTable(slice) : node.shape === 'mind' && !cell ? independentMedia(node) : undefined
  if (!separate) return
  const changed = cell ? setTableCell(node, cell, '') : { ...node, mindMedia: undefined }
  const rest = { ...doc, nodes: doc.nodes.map(n => n === node ? changed : n) }
  const next = cell ? rest : reflowMind(rest, node.id)
  const part = copySelection({ spaceBoard: 1, nodes: [separate], edges: [] }, [separate.id], { x: 0, y: 0 })
  if (exceedsBoardLimit({ ...next, nodes: [...next.nodes, ...part.nodes] })) return
  return next
}
