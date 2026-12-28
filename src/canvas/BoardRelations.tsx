import { useState } from 'react'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import { nodeText } from './boardModel'
import { BoardDialog, Btn } from './BoardControls'
import { BoardIcon } from './BoardIcon'
import { basicShapes, moreShapes } from './shapes'

const categories = new Map([...basicShapes, ...moreShapes].map(item => [item.shape, item.name]))
function titleOf(n: CanvasNode) {
  const label = nodeText(n).trim().replace(/\s+/g, ' ')
  if (label) return label
  if (n.shape === 'mind') return '主题'
  if (n.shape === 'sticky') return '便签'
  if (n.shape === 'frame') return '分区'
  if (n.shape === 'table') return '表格'
  if (n.shape === 'pen') return '笔迹'
  return n.shape && categories.get(n.shape) || '未命名图形'
}

type Props = {
  doc: CanvasDocument; node: CanvasNode
  apply: (patch: Partial<CanvasNode>) => void; close: () => void
}

export function BoardRelations({ doc, node, apply, close }: Props) {
  const [value, set] = useState('')
  const targets = doc.nodes.filter(n => n.shape !== 'anchor' && n.id !== node.id)
  const items = targets.filter(n => titleOf(n).toLowerCase().includes(value.trim().toLowerCase()))
  return <BoardDialog name="relations" title="关联画板内容" close={close}>
    <input type="search" aria-label="搜索画板元素" placeholder="搜索当前画板中的内容" value={value}
      onChange={e => set(e.target.value)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && items[0]) apply({ linkTo: items[0].id })
      }} />
    <section>{items.map(n => <button key={n.id} aria-label={titleOf(n)} aria-pressed={node.linkTo === n.id}
      onClick={() => apply({ linkTo: n.id })}>
      <BoardIcon name={n.type === 'file' ? 'file' : n.shape === 'mind' ? 'mind' : n.shape === 'table' ? 'table' : 'text'} />
      <span className="ellipsis">{titleOf(n)}</span>
      {node.linkTo === n.id && <BoardIcon name="check" />}
    </button>)}
    {!items.length && <p>{targets.length ? '没有找到内容' : '添加其他图形、文字或附件后即可关联。'}</p>}</section>
    {node.linkTo && <footer><Btn name="取消关联" onClick={() => apply({ linkTo: undefined })}>取消关联</Btn></footer>}
  </BoardDialog>
}
