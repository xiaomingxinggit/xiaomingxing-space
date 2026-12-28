import type { CanvasNode } from '../../shared/board-types'
import type { TableChange } from './swimlane'
import type { Axis } from './tableSelection'
import { Btn } from './BoardControls'
import { canMergeTable, canSplitTable, changeTableRange, distributeTable, mergeTable, splitTable, tableSelection } from './boardTable'

function TableGlyph({ path }: { path: string }) {
  return <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.55"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
}

export function changeTracks(node: CanvasNode, cell: string | undefined, axis: Axis, action: 'before' | 'after' | 'delete', patch: TableChange) {
  const next = changeTableRange(node, cell, axis, action)
  if (next === node) return
  const { rows, cols } = tableSelection(node, cell ?? '0,0')
  const selected = axis === 'row' ? rows : cols
  const count = (axis === 'row' ? node.rows : node.cols)!
  const at = action === 'after' ? selected.at(-1)! + 1 : selected[0]
  const order = Array.from({ length: count }, (_,i) => i)
  if (action !== 'delete') order.splice(at, 0, -1)
  patch(next, { axis, order: action === 'delete' ? order.filter(i => !selected.includes(i)) : order })
}

export function TableActions({ node, cell, patch, after }: { node: CanvasNode; cell: string; patch: TableChange; after?: boolean }) {
  const { fullRows, fullCols, rows, cols, ids } = tableSelection(node, cell)
  if (ids.size <= 1 && !fullRows.length && !fullCols.length) return null
  const splitting = canSplitTable(node, cell)
  const merging = canMergeTable(node, cell)
  const entireRows = !!rows.length && rows.length === fullRows.length
  const entireCols = !!cols.length && cols.length === fullCols.length
  if (after) return entireRows !== entireCols ? <Btn name={entireRows ? '删除行' : '删除列'} icon="trash" className="wb-drop-track"
    onClick={() => changeTracks(node, cell, entireRows ? 'row' : 'col', 'delete', patch)} /> : null
  return <>
    {entireRows && rows.length > 1 && <Btn name="平均分布行高" onClick={() => patch(distributeTable(node, cell, 'row'))}>
      <TableGlyph path="M3 2h14M3 18h14M3 10h14M10 4v4m-2-2 2-2 2 2m-2 6v4m-2-2 2 2 2-2" />
    </Btn>}
    {entireCols && cols.length > 1 && <Btn name="平均分布列宽" onClick={() => patch(distributeTable(node, cell, 'col'))}>
      <TableGlyph path="M2 3v14M10 3v14M18 3v14M4 10h4m-2-2-2 2 2 2m6-2h4m-2-2 2 2-2 2" />
    </Btn>}
    {ids.size > 1 && (merging || !splitting) && <Btn name="合并单元格" disabled={!merging} onClick={() => patch(mergeTable(node, cell))}>
      <TableGlyph path="M2.5 6V2.5h15V6M2.5 14v3.5h15V14M1 10h6m-2-2 2 2-2 2m14-2h-6m2 2-2-2 2-2" />
    </Btn>}
    {splitting && <Btn name="拆分单元格" onClick={() => patch(splitTable(node, cell))}>
      <TableGlyph path="M2.5 6V2.5h15V6M2.5 14v3.5h15V14M10 3v14M7 10H1l2-2m-2 2 2 2m10-2h6l-2-2m2 2-2 2" />
    </Btn>}
    <i />
  </>
}
