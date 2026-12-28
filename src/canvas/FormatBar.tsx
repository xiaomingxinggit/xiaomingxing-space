import { figureBounds, figureHandle } from './figureBounds'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CanvasEdge, CanvasNode, Point, Shape, TextRange } from '../../shared/board-types'
import { assetUrl, isPicture } from './boardPictures'
import { Btn } from './BoardControls'
import { BoardIcon, type SymbolName } from './BoardIcon'
import { MindContent, MindShapePicker, PeerOffer, TopicShape } from './MindTools'
import { MaterialBrowser } from './MaterialBrowser'
import { swapMaterial } from './materialCatalog'
import { MindMarkers } from './MindMarkers'
import { mindShapePatch, topicShape, type MindChange } from './mindLayout'
import { MindOptions } from './MindOptions'
import { AtPoint } from './BoardMenus'
import { nodeStyle } from './drawing'
import { EdgeFormat } from './EdgeFormat'
import { convertFigure } from './figurePaint'
import { FigureControls, FigureOptions, FontSizeOptions, StickyFontSize } from './FigureOptions'
import { ShapePaint, type PaintPreview } from './ShapePaint'
import { NodeActions } from './NodeActions'
import type { Align } from './boardCommands'
import { Paragraph, TextColors } from './TextOptions'
import { MultiFormat } from './MultiFormat'
import type { MultiSelection } from './multiSelection'
import type { TableChange, TrackMove } from './swimlane'
import { TableActions, changeTracks } from './TableActions'
import { tableTextNode, tableCellNode, canInsertTable, tableSelection } from './boardTable'
import { screenPoint, tableRange, type Box, type View } from './boardModel'
import { formatPosition, rotatedBox } from './boardGeometry'
import { selectedTextStyle, type TextPatch as StylePatch } from './editingStyle'
import type { Command } from './useBoardKeys'
import './format.css'

const swatches = [
  ['#FFFFFF', '白色'], ['#F2F3F5', '浅灰色'], ['#BBBFC4', '灰色'], ['#646A73', '深灰色'], ['#1F2329', '黑色'],
  ['#FDE2E2', '浅红色'], ['#FEE7CB', '浅橙色'], ['#FFF2CA', '浅黄色'], ['#DDF6E8', '浅绿色'], ['#D5F6F2', '浅青色'],
  ['#DBEDFF', '浅蓝色'], ['#D8DDF8', '浅靛色'], ['#EBE2FF', '浅紫色'], ['#F5D3EF', '浅粉色'], ['#FADDE4', '浅玫红色'],
  ['#F54A45', '红色'], ['#FF8800', '橙色'], ['#FFC60A', '黄色'], ['#34C724', '绿色'], ['#14C0B6', '青色'],
  ['#3370FF', '蓝色'], ['#4E56E5', '靛色'], ['#7F3BF5', '紫色'], ['#DF58BA', '粉色'], ['#F14E80', '玫红色'],
] as const
type Key = 'fill' | 'ink' | 'color'
type Popup = Key | 'material' | 'mind' | 'topic' | 'content' | 'icons' | 'border' | 'size' | 'text' | 'extra' | 'table' | 'shapes' | 'opacity'
type ChangeNode = TableChange
function Colors({ value, apply, transparent, preview }: {
  value: string; apply: (value: string) => void; transparent: boolean; preview?: (value?: string) => void
}) {
  return <div className="wb-colors">
    {swatches.map(([color, name]) => <button title={name} aria-label={name} key={color}
      onPointerEnter={e => { if (e.pointerType !== 'touch') preview?.(color) }}
      onPointerLeave={() => preview?.()}
      style={{ background: color }} onClick={() => apply(color)}>
      {color === value.toUpperCase() && <BoardIcon name="check" />}</button>)}
    {transparent && <button onClick={() => apply('transparent')} className="wb-no-fill">无填充</button>}
    <label>自定义颜色<input type="color" aria-label="自定义颜色" value={value === 'transparent' ? '#ffffff' : value}
      onChange={e => apply(e.target.value)} /></label>
  </div>
}

function TableOptions({ node, cell, patch }: { node: CanvasNode; cell?: string; patch: ChangeNode }) {
  if (node.type !== 'text' || !node.rows || !node.cols) return null
  const range = tableRange(node, cell ?? '0,0')
  if (!range) return null
  const { top, bottom, left, right } = range
  const { rows, cols } = tableSelection(node, cell ?? '0,0')
  const span = (a: number, b: number, ids: number[]) => a === b ? a + 1 : b - a + 1 === ids.length
    ? (a + 1) + ' 至 ' + (b + 1) : ids.map(i => i + 1).join('、')
  return <>
    <button aria-pressed={!!node.headerRow} onClick={() => patch({ ...node, headerRow: !node.headerRow })}>首行作为表头</button>
    <hr />
    <button disabled={!canInsertTable(node, 'row')} onClick={() => changeTracks(node, cell, 'row', 'before', patch)}>上方插入行</button>
    <button disabled={!canInsertTable(node, 'row')} onClick={() => changeTracks(node, cell, 'row', 'after', patch)}>下方插入行</button>
    <button disabled={!canInsertTable(node, 'col')} onClick={() => changeTracks(node, cell, 'col', 'before', patch)}>左侧插入列</button>
    <button disabled={!canInsertTable(node, 'col')} onClick={() => changeTracks(node, cell, 'col', 'after', patch)}>右侧插入列</button>
    <hr />
    <button disabled={node.rows <= rows.length} onClick={() => changeTracks(node, cell, 'row', 'delete', patch)}>删除第 {span(top, bottom, rows)} 行</button>
    <button disabled={node.cols <= cols.length} onClick={() => changeTracks(node, cell, 'col', 'delete', patch)}>删除第 {span(left, right, cols)} 列</button>
  </>
}

type Props = {
  hasStyle?: boolean; content: CanvasNode[]; view: View
  box: Box; nodes: CanvasNode[]; edge?: CanvasEdge; cell?: string; run: (command: Command) => void
  change: (style: StylePatch) => void; changeNode: ChangeNode; changeEdge: (patch: Partial<CanvasEdge>) => void; arrange: (align: Align) => void
  range?: TextRange; writing?: boolean
  signature?: string; multi?: MultiSelection; select: (ids: string[]) => void; frame: () => void
  changeShape?: (shape: Shape) => void
  mindRoot?: boolean; syncPeers?: () => void; pickTopicPhoto?: () => void
  changeMindOptions?: (patch: MindChange) => void
  previewStyle?: (preview?: PaintPreview) => void
  previewEdge?: (edge?: CanvasEdge) => void
  editDiagram?: () => void; openCrop: () => void; edit: () => void; editTitle?: () => void; context: (point: Point) => void; imageAssetId?: string; branches: boolean
}

export function FormatBar({ hasStyle = false, box, range, writing, signature, multi, select, frame: wrap, view, content, nodes, edge, cell, run, change, changeShape, changeNode, changeEdge, previewStyle, previewEdge, mindRoot = true, syncPeers, pickTopicPhoto, changeMindOptions, arrange, openCrop, editDiagram, edit, editTitle, context, imageAssetId, branches }: Props) {
  const bar = useRef<HTMLDivElement>(null)
  const [offer, setOffer] = useState<Point>()
  const hover = useRef<number | undefined>(undefined)
  useLayoutEffect(() => () => clearTimeout(hover.current), [])
  const [popup, setPopup] = useState<{ name: Popup; point: Point }>()
  const node = nodes.length === 1 ? nodes[0] : undefined
  const grid = useMemo(() => node?.shape === 'table' && cell ? tableSelection(node, cell) : undefined, [node, cell])
  const gridText = useMemo(() => grid && node && cell ? tableTextNode(node, cell) : undefined, [node, cell, grid])
  const current = nodes[0] && tableCellNode(nodes[0], cell)
  const styled = current && selectedTextStyle(gridText ?? current, range)
  const first = gridText ? { ...current, ...styled, shape: current.shape, ink: styled.ink } as CanvasNode : styled
  const isImage = isPicture(node)
  const locked = nodes.some(n => n.locked)
  const key = popup?.name
  const frame = node?.shape === 'frame'
  const point = () => {
    const rect = bar.current!.getBoundingClientRect()
    return { x: rect.left, y: rect.bottom + 6 }
  }
  useLayoutEffect(() => {
    const el = bar.current!
    function layout() {
      const obstacles = content.filter(n => n.shape !== 'frame' && n.shape !== 'anchor').map(n => {
        const b = figureBounds(n)
        return { ...screenPoint(view, b), width: b.width * view.zoom, height: b.height * view.zoom }
      })
      const place = formatPosition(box, obstacles, { width: el.offsetWidth, height: el.offsetHeight, multi: !!multi },
        { x: innerWidth, y: innerHeight })
      const { x } = place
      let y = place.y
      if (node?.shape === 'sticky' && innerWidth > 740) {
        const above = box.y - el.offsetHeight - 34
        if (above >= 76 && above + el.offsetHeight <= innerHeight - 70) y = above
      }
      if (isImage && innerWidth > 740) {
        const below = box.y + box.height + 34
        const room = below + el.offsetHeight < innerHeight - 66 && !obstacles.some(o =>
          o.x < x + el.offsetWidth / 2 && o.x + o.width > x - el.offsetWidth / 2 &&
          o.y < below + el.offsetHeight && o.y + o.height > below)
        if (room) y = below
      }
      // 高表格可能同时贴近窗口上下边，浮条不能挡住顶部的列选择与拖动区域。
      if (node && grid && grid.ids.size === 1 && innerWidth > 740) {
        const above = box.y - el.offsetHeight - 16
        const below = box.y + box.height + 16
        // 末行上方若已有内容，靠外显示，给 Shift 连选和阅读保留空间。
        const row = grid.rows[0]
        const aboveFilled = row > 0 && row + 1 === node.rows &&
          !!tableTextNode(node, (row - 1) + ',' + grid.cols[0]).text
        const canDrop = below <= innerHeight - 70 - el.offsetHeight
        y = above >= 76 && !(aboveFilled && canDrop) ? above : canDrop ? below : place.y
      } else if (node?.shape === 'table') {
        const top = screenPoint(view, rotatedBox(node)).y
        if (y < top + 6 && y + el.offsetHeight > top - 27) {
          const below = Math.min(innerHeight - el.offsetHeight - 70, top + 9)
          y = Math.max(62, below)
        }
      }
      const handle = node?.adjust && figureHandle(node)
      if (handle) {
        const tip = screenPoint(view, handle)
        if (Math.abs(tip.x - x) < el.offsetWidth / 2 + 12 && tip.y > y - 12 && tip.y < y + el.offsetHeight + 12) {
          const above = Math.min(box.y - 34, tip.y - 14) - el.offsetHeight
          const below = Math.max(box.y + box.height + 34, tip.y + 14)
          y = above >= 64 ? above : below + el.offsetHeight < innerHeight - 64 ? below : y
        }
      }
      setOffer(at => at && (x !== at.x || y !== at.y) ? { x, y } : at)
      el.style.left = x + 'px'
      el.style.top = y + 'px'
    }
    layout()
    const obs = new ResizeObserver(layout)
    obs.observe(el)
    return () => obs.disconnect()
  }, [box.x, box.y, box.width, box.height, content, view, node, grid, edge?.id, multi])
  useLayoutEffect(() => {
    if (!popup) return
    if (edge) { setPopup(undefined); return }
    function outside(e: PointerEvent) {
      if ((e.target as Element).closest('.wb-format,.wb-styles')) return
      if (document.activeElement?.closest('.wb-styles')) document.querySelector<HTMLElement>('.wb-editing')?.focus({ preventScroll: true })
      setPopup(undefined)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        document.querySelector<HTMLElement>('.wb-editing')?.focus({ preventScroll: true })
        setPopup(undefined)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [popup, edge])
  if (multi) return <MultiFormat {...{ multi, bar, run, arrange, select, context, Colors, change, changeShape, previewStyle }} frame={wrap} />
  if (edge) return <EdgeFormat key={edge.id} targetY={box.y + box.height / 2}
    {...{ edge, bar, changeEdge, previewEdge, run, edit, context, Colors, writing, range }} />
  const style = nodeStyle(first)
  const table = node?.shape === 'table'
  const selectedTrack = !!grid && (grid.fullRows.length === grid.rows.length || grid.fullCols.length === grid.cols.length)
  const tableFonts = table && (writing || (grid ? !selectedTrack && !!gridText?.text.trim() : node.type === 'text' && !!node.text.trim()))
  const sticky = node?.shape === 'sticky'
  const tint = node?.material?.startsWith('iconpark:')
  const isText = first.type === 'text' && first.shape !== 'pen'
  function button(name: Popup, title: string, icon?: SymbolName, children?: ReactNode) {
    const stickySize = sticky && name === 'size'
    const show = (el: HTMLElement) => {
      const r = (el.closest('.wb-sticky-size') ?? el).getBoundingClientRect(), frame = bar.current!.getBoundingClientRect()
      setOffer(undefined)
      const x = Math.max(frame.left, Math.round(r.x + r.width / 2 - (stickySize ? 37 : 102)))
      setPopup({ name, point: { x, y: frame.bottom + 8 } })
    }
    const trigger = <button aria-label={title} title={title} aria-pressed={key === name} aria-expanded={key === name}
      onPointerEnter={e => {
        if (e.pointerType !== 'mouse' || !key || name === key) return
        const el = e.currentTarget
        clearTimeout(hover.current)
        hover.current = window.setTimeout(() => { if (el.isConnected && el.matches(':hover')) show(el) }, 145)
      }} onPointerLeave={() => clearTimeout(hover.current)}
      onClick={e => {
        clearTimeout(hover.current)
        if (key === name) setPopup(undefined)
        else show(e.currentTarget)
      }}>{icon && <BoardIcon name={icon} />}{stickySize ? <BoardIcon name="down" /> : children}</button>
    return stickySize ? <StickyFontSize node={first} patch={patch}>{trigger}</StickyFontSize> : trigger
  }
  function offerPeers() {
    if (!syncPeers || mindRoot || node?.shape !== 'mind' || !bar.current) return
    const barBox = bar.current.getBoundingClientRect()
    setOffer({ x: barBox.x + barBox.width / 2, y: barBox.y })
  }
  function patch(value: StylePatch) {
    if (writing) document.querySelector<HTMLElement>('.wb-editing')?.focus({ preventScroll: true })
    setPopup(undefined)
    change(value)
    if (!range || range.from === range.to) offerPeers()
  }
  function replace(next: CanvasNode, movement?: TrackMove) { setPopup(undefined); changeNode(next, movement) }
  function act(command: Command) { setPopup(undefined); run(command) }
  return <div className="wb-format-wrap" onMouseDown={e => {
    if (!writing || !(e.target as Element).closest('button')) return
    e.preventDefault()
    document.querySelector<HTMLElement>('.wb-editing')?.focus({ preventScroll: true })
  }}>
    <div className="wb-format wb-float" data-grid={table || undefined} data-sticky={sticky && !locked || undefined}
      role="toolbar" aria-label="编辑所选内容" ref={bar}>
      {locked ? <Btn name="解锁" icon="unlock" onClick={() => act('lock')}>解锁</Btn> : <>
        {frame && <Btn icon="text" name="重命名标题" onClick={edit} />}
        {node?.type === 'file' && !isImage && <Btn name="打开附件" icon="file" onClick={edit} />}
        {isImage && node && <>
          {node.diagram && editDiagram && <Btn name="编辑图表代码" icon="edit" onClick={editDiagram} />}
          <Btn name="替换图片" icon="image" onClick={() => pickTopicPhoto?.()} />
          <i />
          {imageAssetId && <>
            <Btn name="裁剪图片" title="裁剪" icon="crop" onClick={openCrop} />
            <a className="wb-picture-download" title="下载" aria-label="下载图片" href={assetUrl(imageAssetId) + '&download=1'} download>
              <BoardIcon name="download" />
            </a>
          </>}
          {button('border', '边框样式', undefined, <>
            {node.stroke ? <span className="wb-dot-swatch" style={{ border: '4px solid ' + (node.color ?? '#1F2329') }} />
              : <svg width="20" height="20" stroke="currentColor" strokeWidth="1.6" fill="none"><circle cx="10" cy="10" r="8"/><path d="M4 4L16 16"/></svg>}
            <BoardIcon name="down" />
          </>)}
        </>}
        {node?.shape === 'mind' && <>
          {mindRoot && <>{button('mind', '导图布局', 'mind', <BoardIcon name="down" />)}<i /></>}
          {button('topic', '更改图形', undefined, <><TopicShape shape={topicShape(node)} /><BoardIcon name="down" /></>)}
        </>}
        {table && !cell && <Btn name={node.tableTitle ? '编辑标题' : '添加标题'} icon="text" onClick={() => editTitle?.()} />}
        {table && cell && <TableActions node={node} cell={cell} patch={replace} />}
        {node?.material ? <>
          {button('material', '更换素材', 'emoji', <BoardIcon name="down" />)}
          <i />
          {tint ? <>
            <button disabled aria-label="填充颜色"><span className="wb-dot-swatch wb-transparent" /><BoardIcon name="down" /></button>
            {button('border', '边框样式', undefined, <>
              <span className="wb-dot-swatch" style={{ border: '4px solid ' + (node.color ?? '#4E83FD') }} /><BoardIcon name="down" />
            </>)}
          </> : button('opacity', '不透明度', 'opacity')}
        </> : <FigureControls node={first} cell={cell} button={button} tableFonts={tableFonts} writing={writing} />}
        {table && cell && selectedTrack && <TableActions node={node} cell={cell} patch={replace} after />}
        {node?.shape === 'mind' && <><i />{button('content', '添加内容', 'addContent', <BoardIcon name="down" />)}</>}
        {!isImage && !isText && button('opacity', '不透明度', 'opacity')}
        {sticky && <><i /><Btn name={node.signature ? '隐藏署名' : '显示署名'} icon="signature" active={!!node.signature}
          onClick={() => replace({ ...node, signature: node.signature ? undefined : signature })} /></>}
        {node && !isImage && !frame && !isText && <Btn name="旋转 90 度" icon="rotate"
          onClick={() => replace({ ...node, angle: ((node.angle ?? 0) + 90) % 360 })} />}
        <i />
        {button('extra', '更多操作', 'more')}
      </>}
    </div>
    {offer && syncPeers && !locked && <PeerOffer at={offer} below={offer.y >= box.y + box.height} close={() => setOffer(undefined)}
      apply={() => { setOffer(undefined); syncPeers() }} />}
    {popup && <AtPoint anchorY={popup.point.y - 56} point={popup.point} name="格式选项"
      className={'wb-menu wb-styles' + (sticky && key === 'size' ? ' wb-sticky-sizes' : '')}>
      {key === 'material' && node && <MaterialBrowser close={() => setPopup(undefined)}
        replace={item => replace(swapMaterial(node, item))} />}
      {key === 'ink' && <TextColors node={styled} patch={patch} />}
      {(key === 'border' && node?.shape !== 'pen' || key === 'fill' && !table)
        && <ShapePaint key={key} mode={key} node={first} patch={patch} change={change} preview={previewStyle} />}
      {key === 'fill' && table && <Colors value={style.fill} transparent apply={fill => patch({ fill })} />}
      {key === 'size' && <FontSizeOptions node={first} patch={patch} compact={sticky} />}
      {key === 'text' && <Paragraph node={styled} table={table} patch={patch} link={() => act('textLink')} />}
      {key === 'topic' && node && <MindShapePicker node={node} choose={shape => {
        if (topicShape(node) === shape) return setPopup(undefined)
        replace({ ...node, ...mindShapePatch(node, shape) } as CanvasNode)
        offerPeers()
      }} />}
      {key === 'content' && node && <MindContent describe={() => act('description')}
        icons={() => setPopup({ name: 'icons', point: { ...popup.point, x: popup.point.x - 310 } })}
        picture={() => { setPopup(undefined); pickTopicPhoto?.() }} />}
      {key === 'icons' && node && <MindMarkers media={node.mindMedia} back={() => setPopup(undefined)}
        choose={mindMedia => replace({ ...node, mindMedia })} />}
      {key === 'mind' && node && changeMindOptions && <MindOptions node={node} change={patch => { setPopup(undefined); changeMindOptions(patch) }} />}
      {key === 'table' && node && <TableOptions node={node} cell={cell} patch={replace} />}
      {key === 'shapes' && node && <FigureOptions node={node} choose={shape => replace(convertFigure(node, shape, signature))} />}
      {key === 'border' && node?.shape === 'pen' && <>
        <Colors value={style.color} transparent={false} apply={color => patch({ color, stroke: style.stroke || 2 })} />
        <hr />
        {(['solid', 'dashed', 'dotted'] as const).map((dash, i) => <button key={dash} aria-pressed={style.dash === dash && !!style.stroke}
          onClick={() => patch({ dash, stroke: style.stroke || 2 })}>
          <svg width="48" height="8"><path d="M2 4H46" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeDasharray={['none', '7 5', '0 5'][i]} /></svg>{['实线', '虚线', '点线'][i]}</button>)}
        <hr />
        <small>粗细</small>
        <div className="wb-inline">{[1, 2, 3, 5, 8, 12, 16, ...(node?.shape === 'pen' ? [20, 24, 32, 48] : [])].map(stroke =>
          <button key={stroke} aria-label={stroke + ' 像素'} aria-pressed={style.stroke === stroke} onClick={() => patch({ stroke })}>{stroke}</button>)}</div>
      </>}
      {(key === 'opacity' || key === 'border' && node?.shape === 'pen') && <>
        <small>不透明度</small>
        <div className="wb-inline">{[0.1, 0.25, 0.5, 0.75, 1].map(opacity => <button key={opacity}
          aria-pressed={opacity === style.opacity} onClick={() => patch({ opacity })}>{Math.round(opacity * 100)}%</button>)}</div>
      </>}
      {key === 'extra' && node && <NodeActions {...{ node, cell, hasStyle, act, replace }}>
        {isImage && <>
          <Btn name="打开附件" icon="image" onClick={edit}>打开附件</Btn>
          <Btn name="不透明度" icon="opacity" onClick={() => setPopup({ name: 'opacity', point: popup.point })}>不透明度</Btn>
        </>}
        {table && <Btn name="编辑行列" icon="table" onClick={() => setPopup({ name: 'table', point: popup.point })}>编辑行列</Btn>}
        {table && grid && !selectedTrack && <>
          <Btn name="删除行" onClick={() => changeTracks(node, cell, 'row', 'delete', replace)}>删除行</Btn>
          <Btn name="删除列" onClick={() => changeTracks(node, cell, 'col', 'delete', replace)}>删除列</Btn>
        </>}
        {frame && <Btn name="移除分区" icon="ungroup" onClick={() => act('removeFrame')}>移除分区</Btn>}
        {node.linkTo && <Btn name="编辑关联" icon="share" onClick={() => act('link')}>编辑关联</Btn>}
        {node?.shape === 'mind' && <>
          <Btn name="添加子节点" icon="plus" onClick={() => act('child')}>添加子节点<kbd>Tab</kbd></Btn>
          <Btn name="添加兄弟节点" icon="mind" onClick={() => act('sibling')}>添加兄弟节点<kbd>Enter</kbd></Btn>
          {branches && <Btn name={node.collapsed ? '展开分支' : '收起分支'} icon={node.collapsed ? 'right' : 'down'}
            onClick={() => act('fold')}>{node.collapsed ? '展开分支' : '收起分支'}</Btn>}
          {!mindRoot && <Btn name="导图布局" icon="mind" onClick={() => setPopup({ name: 'mind', point: popup.point })}>导图布局</Btn>}
        </>}
      </NodeActions>}
    </AtPoint>}
  </div>
}
