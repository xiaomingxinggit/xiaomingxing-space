import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import type { TreeItem, TreeOp } from '../shared/project-tree'
import { Icon } from './Icon'

type Move = Extract<TreeOp, { kind: 'move' }>
type Props = {
  tree: TreeItem[]
  version: string | undefined
  locked: boolean
  details: boolean
  today: string
  folds: Set<number>
  setFolds: (next: Set<number>) => void
  change: (op: Exclude<TreeOp, { kind: 'import' }>) => void
  add: (item: TreeItem) => void
  edit: (item: TreeItem) => void
  remove: (item: TreeItem) => void
}

function Attributes({ item, today }: { item: TreeItem; today: string }) {
  if (!item.priority && !item.start && !item.due) return null
  return <span className="pt-attributes">
    {item.priority && <span data-priority={item.priority}>
      {{ high: '高', medium: '中', low: '低' }[item.priority]}优先级
    </span>}
    {item.start && <time dateTime={item.start}>{item.start}{item.due ? ' 至 ' : ' 开始'}</time>}
    {item.due && <time dateTime={item.due} data-late={!item.done && item.due < today || undefined}>
      {item.due}{!item.start && ' 截止'}
    </time>}
  </span>
}

function RowMenu({ item, tree, change, close, remove }: Pick<Props, 'tree' | 'change' | 'remove'> & { item: TreeItem; close: () => void }) {
  const popup = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // 使用顶层浮层，以免被任务列表的滚动边界裁切。
    const menu = popup.current!
    menu.showPopover()
    const { top, bottom, right } = menu.parentElement!.getBoundingClientRect()
    const y = bottom + 6 + menu.offsetHeight <= innerHeight - 8 ? bottom + 6 : top - 6 - menu.offsetHeight
    menu.style.top = Math.max(8, y) + 'px'
    menu.style.left = Math.max(8, right - menu.offsetWidth) + 'px'
  }, [item.line])
  const siblings = tree.filter(n => n.parent === item.parent)
  const index = siblings.indexOf(item)
  const prev = siblings[index - 1], next = siblings[index + 1]
  function move(target: number, position: Move['position']) {
    close()
    change({ kind: 'move', line: item.line, target, position })
  }
  return <div ref={popup} popover="manual" className="pt-menu" role="group" aria-label="调整任务">
    <button disabled={!prev} onClick={() => move(prev.line, 'before')}>上移</button>
    <button disabled={!next} onClick={() => move(next.line, 'after')}>下移</button>
    <button disabled={!prev} onClick={() => move(prev.line, 'inside')}>增加缩进</button>
    <button disabled={!item.parent} onClick={() => move(item.parent!, 'after')}>减少缩进</button>
    <button onClick={() => { close(); remove(item) }}>删除任务</button>
  </div>
}

export function TreeRows({ tree, version, details, locked, today, folds, setFolds, change, add, edit, remove }: Props) {
  const [menu, setMenu] = useState<number>()
  const [drop, setDrop] = useState<Move>()
  const drag = useRef<TreeItem | undefined>(undefined)
  // 文件被外部编辑后，同一行号可能已经指向另一项任务。
  useLayoutEffect(() => { setMenu(undefined) }, [version, locked])
  useEffect(() => {
    if (!menu) return
    function outside(event: PointerEvent) {
      if (!(event.target as Element).closest('.pt-actions')) setMenu(undefined)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenu(undefined)
    }
    function dismiss(event: Event) {
      if (!(event.target instanceof Element && event.target.closest('.pt-menu'))) setMenu(undefined)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [menu])
  function fold(line: number) {
    const next = new Set(folds)
    if (folds.has(line)) next.delete(line)
    else next.add(line)
    setFolds(next)
  }
  function target(e: DragEvent, item: TreeItem): Move | undefined {
    const source = drag.current
    if (locked || !source || source === item || !tree.includes(source)) return
    // 不能移入自己的后代。节点按前序排列，检查两行之间是否已退出当前分支。
    if (source.line < item.line && !tree.some(n => n.line > source.line && n.line <= item.line && n.depth <= source.depth)) return
    const box = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - box.top) / box.height
    return { kind: 'move', line: source.line, target: item.line, position: y < .27 ? 'before' : y > .73 ? 'after' : 'inside' }
  }
  function endDrag() {
    drag.current = undefined
    setDrop(undefined)
  }
  let hidden = Infinity
  return <ul className="pt-list" onDragLeave={e => {
    if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrop(undefined)
  }}>
    {tree.map((item, index) => {
      const { title, line, depth, done, completed, total } = item
      if (depth > hidden) return null
      const branch = tree[index + 1]?.parent === line
      const folded = branch && folds.has(line)
      hidden = folded ? depth : Infinity
      const mixed = !done && completed > 0
      const foldLabel = (folded ? '展开' : '折叠') + '「' + title + '」'
      const action = '更多操作「' + title + '」'
      return <li key={line} className="pt-row" data-branch={branch || undefined} data-done={done || undefined}
        style={{ '--level': depth } as CSSProperties} data-drop={drop?.target === line ? drop.position : undefined}
        onDragOver={e => {
          const to = target(e, item)
          if (to) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }
          if (drop?.target !== to?.target || drop?.position !== to?.position) setDrop(to)
        }}
        onDrop={e => {
          e.preventDefault()
          const to = target(e, item)
          endDrag()
          if (to) change(to)
        }}>
        {!locked && <span className="pt-grab" draggable title="拖到任务上可设为子任务，拖到上下边缘可排序"
          onDragStart={e => {
            setMenu(undefined)
            drag.current = item
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', title)
            e.dataTransfer.setDragImage(e.currentTarget.parentElement!, 15, 18)
          }} onDragEnd={endDrag} />}
        {branch ? <button className="pt-fold" title={foldLabel} aria-label={foldLabel} aria-expanded={!folded}
          onClick={() => fold(line)}><Icon name={folded ? 'right' : 'down'} /></button> : <span className="pt-fold" />}
        <button className={'check' + (done || mixed ? ' selected' : '')} disabled={locked} role="checkbox"
          aria-label={title} aria-checked={mixed ? 'mixed' : done}
          title={branch ? done ? '重新打开全部子任务' : '完成全部子任务' : undefined}
          onClick={() => change({ kind: 'toggle', line, done: !done })}>
          {mixed ? <span className="pt-dash" /> : done && <Icon name="check" />}
        </button>
        <button className="pt-name" disabled={locked} aria-label={'编辑「' + title + '」'} onClick={() => edit(item)}>
          <span>{title}</span>
          {details && <Attributes item={item} today={today} />}
        </button>
        {branch && <span className="pt-count" title={'已完成 ' + completed + ' / ' + total}>
          <i><i style={{ width: completed / total * 100 + '%' }} /></i>{completed} / {total}
        </span>}
        {!locked && <div className="pt-actions">
          <button title="添加子任务" aria-label={'为「' + title + '」添加子任务'} onClick={() => { setMenu(undefined); add(item) }}>
            <Icon name="plus" />
          </button>
          <button title="更多操作" aria-label={action} aria-expanded={menu === line} onClick={() => setMenu(menu === line ? undefined : line)}>
            <Icon name="more" />
          </button>
          {menu === line && <RowMenu {...{ item, tree, change, remove }} close={() => setMenu(undefined)} />}
        </div>}
      </li>
    })}
  </ul>
}
