import { useEffect, useRef, useState } from 'react'
import type { CanvasNode, Point, Shape } from '../../shared/board-types'
import { Btn } from './BoardControls'
import { BoardIcon, type SymbolName } from './BoardIcon'
import type { Command } from './useBoardKeys'
import type { Preferences } from './boardPreferences'
import { ShapeIcon } from './PaletteIcon'
import { basicShapes, isFigure } from './shapes'
import { NodeActions } from './NodeActions'
import { AtPoint } from './AtPoint'

export { AtPoint }

type Pref = keyof Preferences
const rows: [Pref, SymbolName, string, string?][] = [
  ['quick', 'quick', '快捷创建', 'Shift Q'], ['grid', 'grid', '网格背景', 'Shift G'],
  ['precise', 'precise', '精准框选'], ['dimensions', 'size', '显示尺寸'], ['toolbar', 'toolbar', '显示工具栏', 'Ctrl \\'],
]

export function MoreMenu(props: {
  prefs: Preferences; set: (name: Pref) => void; locked: boolean; blank: boolean; loading: boolean
  files: () => void; save: () => void; reload: () => void; clear: () => void; fit: () => void
  importBoard: () => void; exportBoard: () => void; copyImage: () => void; exporting: boolean
}) {
  const [flyout, show] = useState<Point>()
  const timer = useRef<number | undefined>(undefined)
  const stop = () => clearTimeout(timer.current)
  const hide = () => { stop(); timer.current = window.setTimeout(() => show(undefined), 170) }
  useEffect(() => stop, [])
  function open(button: HTMLElement) {
    const { left, top } = button.getBoundingClientRect()
    if (left < 210) return
    stop()
    timer.current = window.setTimeout(() => show({ x: left - 201, y: top }), 125)
  }
  return <div className="wb-more-wrap" data-popup="">
    <div className="wb-menu wb-more wb-float" onScroll={() => { stop(); show(undefined) }}>
      {rows.map(([key, icon, name, hint]) => <Btn key={key} name={name} icon={icon}
        active={props.prefs[key]} onClick={() => props.set(key)} title={hint ? name + ' (' + hint + ')' : name}>
        {name}<span aria-hidden="true" className="wb-switch" /></Btn>)}
      <hr />
      {!props.locked && <Btn icon="upload" name="导入" title="导入本地 .canvas 或 Draw.io 文件（.drawio、.xml）" onClick={props.importBoard}>导入</Btn>}
      <button aria-label="导出" aria-expanded={!!flyout} aria-haspopup="menu" onClick={props.exportBoard}
        onPointerEnter={e => { if (e.pointerType === 'mouse') open(e.currentTarget) }}
        onPointerLeave={hide} onFocus={e => { if (e.currentTarget.matches(':focus-visible')) open(e.currentTarget) }}>
        <BoardIcon name="download" />导出<BoardIcon name="right" />
      </button>
      <hr />
      {!props.locked && <Btn icon="attach" name="插入已有附件" onClick={props.files}>插入已有附件</Btn>}
      <Btn icon="fit" name="适应内容" onClick={props.fit}>画布全览<kbd>Shift 1</kbd></Btn>
      {!props.locked && <Btn icon="save" name="保存到项目" onClick={props.save}>立即保存<kbd>Ctrl S</kbd></Btn>}
      <Btn icon="reload" name="重新读取" disabled={props.loading} onClick={props.reload}>重新读取</Btn>
      {!props.locked && <Btn icon="trash" className="wb-danger" name="清空画板" disabled={props.blank} onClick={props.clear}>清空画板</Btn>}
    </div>
    {flyout && <div onPointerEnter={stop} onPointerLeave={hide}>
      <AtPoint name="导出操作" point={flyout} className="wb-menu wb-export-actions">
        <Btn name="下载为图片" onClick={props.exportBoard}>下载为图片</Btn>
        <Btn name="复制图片到粘贴板" disabled={props.blank || props.exporting} onClick={props.copyImage}>复制图片到粘贴板</Btn>
      </AtPoint>
    </div>}
  </div>
}

const insertNames = new Map<Shape, string>(basicShapes.map(({ shape, name }) => [shape, name]))
insertNames.set('text', '文字')
insertNames.set('sticky', '便签')
const insertShapes: Shape[] = [
  'text', 'sticky', 'round', 'capsule', 'diamond',
  'rect', 'ellipse', 'cylinder', 'swallowArrow', 'pentagonArrow',
  'parallelogram', 'roundCallout', 'rightTriangle', 'triangle', 'trapezoid',
  'star', 'hexagon', 'pentagon', 'octagon', 'rightArrow',
  'doubleArrow', 'cloud', 'cloudCallout', 'leftBrace', 'plus',
]

export function QuickMenu({ point, create, line, preview }: {
  point: Point; create: (shape: Shape) => void; line?: () => void; preview?: (shape?: Shape) => void
}) {
  return <AtPoint name={line ? '快捷创建' : '插入图形'} toolbar className="wb-quick" point={point}>
    <span>插入图形</span>
    {insertShapes.map(shape => <button key={shape} onClick={() => create(shape)}
      onMouseEnter={() => preview?.(shape)} onMouseLeave={() => preview?.()}
      onFocus={() => preview?.(shape)} onBlur={() => preview?.()} title={insertNames.get(shape)} aria-label={insertNames.get(shape)}>
      {shape === 'text' || shape === 'sticky' ? <BoardIcon name={shape} /> :
        <ShapeIcon shape={shape} size={20} />}</button>)}
    {line && <Btn className="wb-loose-line" name="只保留连线" icon="arrow" onClick={line}>只保留连线</Btn>}
  </AtPoint>
}

export function ContextMenu({ point, isolated, run, prefs, selected, canGroup, node, locked, protectedItem, grouped, copy, paste, edit, branches, hasStyle, replace, frame, rotateGroup }: {
  hasStyle: boolean; replace: (node: CanvasNode) => void; frame?: () => void; rotateGroup?: () => void
  point: Point; run: (command: Command) => void; prefs: Preferences; canGroup: boolean; selected: number; node?: CanvasNode
  locked: boolean; protectedItem: boolean; grouped: boolean; copy: (cut: boolean) => void; paste: () => void
  edit: () => void; branches: boolean; isolated?: boolean
}) {
  const action = (cmd: Command, name: string, hint = '', icon?: SymbolName) =>
    <Btn name={name} onClick={() => run(cmd)} icon={icon}>{name}{hint && <kbd>{hint.replaceAll(' ', ' + ')}</kbd>}</Btn>
  const view = <>
    {action('zoomIn', '放大')}
    {action('zoomOut', '缩小')}
    {action('resetZoom', '缩放至 100%', 'Ctrl 0')}
    {action('fit', '画布全览', 'Shift 1')}
  </>
  const at = { ...point, y: point.y + 4 }
  if (!isolated && !locked && !protectedItem && (node && (isFigure(node.shape) || node.shape === 'text' || node.shape === 'sticky') || selected > 1)) {
    const groupActions = (canGroup || frame) && <>
      {canGroup && action(grouped ? 'ungroup' : 'group', grouped ? '取消组合' : '组合', grouped ? 'Ctrl Shift G' : 'Ctrl G')}
      {frame && <Btn name="创建分区" onClick={frame}>创建分区</Btn>}
    </>
    return <AtPoint point={at} name="画板菜单" className="wb-menu wb-context wb-styles">
      <NodeActions {...{ node, groupActions, hasStyle, replace, rotateGroup }}
        act={command => command === 'paste' ? paste() : command === 'copy' ? copy(false) : run(command)} />
      <div className="wb-local-actions" role="group" aria-label="其他操作">
        <Btn name="剪切" title="剪切 (Ctrl + X)" icon="cut" onClick={() => copy(true)} />
        {node && !node.material && <Btn name="编辑文字" title="编辑文字 (F2)" icon="edit" onClick={edit} />}
        {node && <Btn name={node.linkTo ? '编辑关联' : '关联画板内容'} icon="share" onClick={() => run('link')} />}
        <Btn name="选区全览" title="选区全览 (Shift + 2)" icon="fit" onClick={() => run('fitSelection')} />
      </div>
    </AtPoint>
  }
  return <AtPoint point={at} name="画板菜单" className="wb-menu wb-context">
    {selected ? <>
      {!locked && !protectedItem && !isolated && node?.shape === 'mind' && <>
        {action('child', '添加子节点', 'Tab')}
        {action('sibling', '添加兄弟节点', 'Enter')}
        {action('parent', '添加父节点', 'Shift Tab')}
        {action('description', '添加描述', 'Shift Enter')}
        {branches && action('fold', node.collapsed ? '展开子节点' : '收起子节点', 'Alt .')}
        <hr />
      </>}
      {!locked && !protectedItem && <Btn name="剪切" onClick={() => copy(true)}>剪切<kbd>Ctrl X</kbd></Btn>}
      <Btn name="复制" onClick={() => copy(false)}>复制<kbd>Ctrl C</kbd></Btn>
      {!locked && <Btn name="粘贴" onClick={paste}>粘贴<kbd>Ctrl V</kbd></Btn>}
      {action('copyImage', '复制为图片', 'Ctrl Shift C')}
      {!isolated && action('copyStyle', '复制样式', 'Ctrl Alt C')}
      {!locked && !protectedItem && !isolated && action('pasteStyle', '粘贴样式', 'Ctrl Alt V')}
      {!locked && !protectedItem && action('duplicate', '创建副本', 'Ctrl D')}
      {!isolated && <>
      <hr />
      {node?.type === 'file' && <Btn name="预览附件" onClick={edit}>预览附件</Btn>}
      {!locked && !protectedItem && <>
        {node?.type === 'text' && !node.material && node.shape !== 'pen' && <Btn name="编辑文字" onClick={edit}>编辑文字<kbd>F2</kbd></Btn>}
        {node && action('link', node.linkTo ? '编辑关联' : '关联画板内容', 'Ctrl K')}
        {canGroup && action(grouped ? 'ungroup' : 'group', grouped ? '取消组合' : '组合', grouped ? 'Ctrl Shift G' : 'Ctrl G')}
        {action('front', '置于顶层', 'Ctrl ]')}
        {action('back', '置于底层', 'Ctrl [')}
        {action('up', '上移一层', 'Ctrl Alt ]')}
        {action('down', '下移一层', 'Ctrl Alt [')}
      </>}
      {!locked && !protectedItem && node?.shape === 'frame' && action('removeFrame', '移除分区')}
      {!locked && action('lock', protectedItem ? '解锁' : '锁定', 'Ctrl Alt L')}
      {action('fitSelection', '选区全览', 'Shift 2')}
      </>}
      {!locked && !protectedItem && <><hr />{action('delete', '删除', 'Delete')}</>}
    </> : <>
      {!locked && <><Btn name="粘贴" onClick={paste}>粘贴<kbd>Ctrl + V</kbd></Btn><hr /></>}
      {action('quick', prefs.quick ? '隐藏快捷创建' : '显示快捷创建', 'Shift Q')}
      {action('grid', prefs.grid ? '隐藏网格' : '显示网格', 'Shift G')}
      <hr />{view}
    </>}
  </AtPoint>
}
