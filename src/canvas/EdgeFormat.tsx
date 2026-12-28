import { useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { lineEnds, lineTypes, type CanvasEdge, type LineEnd, type Point, type TextRange } from '../../shared/board-types'
import { connectorStyle, endMark } from './edgeStyle'
import { captionSelection, formatCaption } from './captionStyle'
import { edgeStyle } from './drawing'
import { Btn } from './BoardControls'
import { BoardIcon } from './BoardIcon'
import { AlongIcon, EdgeLink, EdgeTextOptions } from './EdgeText'
import { TextPalette } from './TextOptions'
import { clamp } from './boardModel'
import type { Command } from './useBoardKeys'
import './edgeFormat.css'

type End = 'fromEnd' | 'toEnd'
type Menu = End | 'line' | 'color' | 'extra' | 'fill' | 'ink' | 'extraSize' | 'palette' | 'size' | 'text' | 'link'
type Choice = {
  edge: CanvasEdge
  apply: (patch: Partial<CanvasEdge>, keep?: boolean) => void
  preview: (patch?: Partial<CanvasEdge>) => void
}
type Props = {
  edge: CanvasEdge; bar: RefObject<HTMLDivElement | null>; targetY: number; writing?: boolean; range?: TextRange
  run: (command: Command) => void; edit: () => void; context: (point: Point) => void
  changeEdge: (patch: Partial<CanvasEdge>) => void; previewEdge?: (edge?: CanvasEdge) => void
  Colors: ComponentType<{
    value: string; transparent: boolean; apply: (value: string) => void; preview?: (value?: string) => void
  }>
}

const names: Record<LineEnd, string> = {
  none: '无箭头', openArrow: '箭头', arrow: '实心三角形', hollowArrow: '空心三角形', diamond: '实心菱形',
  hollowDiamond: '空心菱形', circle: '实心圆', cross: '叉号', hollowCircle: '空心圆', bar: '竖线',
  many: '多个', oneOrMany: '一个或多个', one: '有且仅有一个', zeroOrMany: '零个或多个', zeroOrOne: '零个或一个',
}
const paths = {
  rounded: 'M2 17H6Q9 17 9 14V7Q9 4 12 4H22',
  elbow: 'M2 17H9V4H22', straight: 'M3 18L21 3', curve: 'M2 17C16 17 6 4 22 4',
}

function EndIcon({ end, type, compact }: { end: End; type: LineEnd; compact?: boolean }) {
  const { path, filled, inset } = endMark(type, 2)
  const length = compact ? 26 : 58
  return <svg className="wb-edge-end-icon" width={compact ? 24 : length} height="18" viewBox={'0 -9 ' + length + ' 18'} aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <g transform={end === 'toEnd' ? 'translate(' + (length - 2) + ' 0)' : 'translate(2 0) scale(-1 1)'}>
      <path d={'M-' + (length - 4) + ' 0H-' + inset} />
      {path && <path d={path} fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} />}
    </g>
  </svg>
}

function PathIcon({ line }: { line: keyof typeof paths }) {
  return <svg width="23" height="20" viewBox="0 0 24 21" stroke="currentColor" fill="none" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[line]} /></svg>
}

function Option({ title, active, choose, preview, children }: {
  title: string; active: boolean; choose: () => void; preview: (active: boolean) => void; children: ReactNode
}) {
  return <button aria-label={title} title={title} aria-pressed={active} onClick={choose}
    onPointerEnter={e => { if (e.pointerType !== 'touch') preview(true) }} onPointerLeave={() => preview(false)}
    onFocus={e => { if (e.currentTarget.matches(':focus-visible')) preview(true) }} onBlur={() => preview(false)}>
    {children}
  </button>
}

function EndOptions({ edge, end, apply, preview }: Choice & { end: End }) {
  const current = connectorStyle(edge)[end]
  const [more, expand] = useState(lineEnds.indexOf(current) >= 7)
  function mark(type: LineEnd) {
    const patch = { [end]: type }
    return <Option key={type} title={names[type]} active={current === type}
      choose={() => apply(patch)} preview={on => preview(on ? patch : undefined)}>
      <EndIcon end={end} type={type} />
      {current === type && <BoardIcon name="check" />}
    </Option>
  }
  return <div className="wb-edge-ends">
    {lineEnds.slice(0, 7).map(mark)}
    <button className="wb-edge-more" onClick={() => expand(!more)} aria-expanded={more}>
      {more ? '收起' : '更多'}<BoardIcon name={more ? 'up' : 'down'} />
    </button>
    {more && lineEnds.slice(7).map(mark)}
  </div>
}

const widths = [1, 2, 3, 5]
function LineOptions({ edge, apply, preview }: Choice) {
  const { line, jump } = connectorStyle(edge)
  const { stroke, dash } = edgeStyle(edge)
  const [expanded, expand] = useState(!widths.includes(stroke))
  const choice = (title: string, active: boolean, value: Partial<CanvasEdge>, icon: ReactNode) =>
    <Option key={title} title={title} active={active} choose={() => apply(value, true)}
      preview={on => preview(on ? value : undefined)}>{icon}</Option>
  const width = (size: number) => choice(size + ' 像素', size === stroke, { stroke: size },
    <svg width="29" height="20" viewBox="0 0 29 20" aria-hidden="true">
      <path d="M2 10H27" stroke="currentColor" strokeWidth={size} /></svg>)
  return <div className="wb-edge-lines">
    <div role="group" aria-label="连线路径">
      {lineTypes.map((next, index) => choice(['圆角折线', '折线', '直线', '曲线'][index], next === line,
        { line: next }, <PathIcon line={next} />))}
    </div>
    <hr />
    <div role="group" aria-label="虚实">
      {(['solid', 'dashed', 'dotted'] as const).map((next, i) => choice(['实线', '虚线', '点线'][i], next === dash,
        { dash: next }, <svg width="44" height="12" aria-hidden="true">
          <path d="M2 6H42" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeDasharray={['none', '6 5', '0 5'][i]} /></svg>))}
    </div>
    <hr />
    <div role="group" aria-label="粗细">
      {widths.map(width)}
      <button aria-label="更多粗细" title="更多粗细" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <BoardIcon name={expanded ? 'up' : 'down'} />
      </button>
    </div>
    {expanded && <div className="wb-edge-widths" role="group" aria-label="其他粗细">
      {Array.from({ length: 16 }, (_, i) => i + 1).filter(n => !widths.includes(n)).map(width)}
    </div>}
    <hr />
    <button role="switch" aria-checked={jump} className="wb-edge-jump" onClick={() => apply({ jump: !jump }, true)}>
      <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round">
        <path d="M11 2V18" opacity=".6" /><path d="M1 11H7A4 4 0 0 1 15 11H21" />
      </svg>
      跨线<span />
    </button>
  </div>
}

// 在菜单中使用方向键和空格时不移动画板内容，也不触发全局 Enter 编辑。
function navigate(e: KeyboardEvent<HTMLDivElement>) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); return }
  if (!e.key.startsWith('Arrow') || (e.target as HTMLElement).tagName !== 'BUTTON') return
  e.stopPropagation()
  e.preventDefault()
  const items = Array.from(e.currentTarget.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[]
  const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1
  const next = (items.indexOf(e.target as HTMLButtonElement) + step + items.length) % items.length
  items[next].focus()
}

export function EdgeFormat({ edge: source, range, bar, targetY, writing, changeEdge, previewEdge, Colors, edit, context, run }: Props) {
  const [menu, setMenu] = useState<Menu>()
  const panel = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const keyboard = useRef(false)
  const edge = captionSelection(source,range)
  const style = edgeStyle(edge)
  const { fromEnd, toEnd, line } = connectorStyle(edge)
  const caption = !edge.locked && !!(edge.label || writing)
  const preview = (patch?: Partial<CanvasEdge>) => previewEdge?.(patch && formatCaption(source,patch,range))
  function editor() { return document.querySelector<HTMLElement>('.wb-editing') }
  function keepEditing(e: MouseEvent) {
    if (!writing || (e.target as Element).closest('input')) return
    e.preventDefault()
    editor()?.focus({ preventScroll: true })
  }
  function close(restore = true) {
    setMenu(undefined)
    preview()
    if (restore) (writing ? editor() : anchor.current)?.focus({ preventScroll: true })
  }
  const apply: Choice['apply'] = (patch, keep) => {
    if (!keep) close()
    else preview()
    if (source.runs?.length || Object.entries(patch).some(([k, v]) => edge[k as keyof CanvasEdge] !== v)) changeEdge(patch)
  }
  useLayoutEffect(() => () => previewEdge?.(), [previewEdge, source, menu])
  useLayoutEffect(() => {
    const popup = panel.current, trigger = anchor.current
    if (!popup || !trigger) return
    function place() {
      if (!popup || !trigger) return
      const box = trigger.getBoundingClientRect()
      const below = innerHeight - box.bottom - 17, above = box.top - 17
      popup.style.maxHeight = Math.max(64, Math.min(410, Math.max(above, below))) + 'px'
      const { offsetWidth: w, offsetHeight: h } = popup
      const x = clamp(box.left, 8, innerWidth - w - 8)
      // 优先朝连线的另一侧展开，预览时保留当前线条的可见区域。
      const openAbove = (above >= h && targetY > box.bottom) || (below < h && above > below)
      const y = openAbove ? box.top - h - 9 : box.bottom + 9
      popup.style.left = x + 'px'
      popup.style.top = clamp(y, 8, innerHeight - h - 8) + 'px'
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node
      if (panel.current?.contains(target) || bar.current?.contains(target)) return
      if (writing && panel.current?.contains(document.activeElement)) editor()?.focus({ preventScroll: true })
      setMenu(undefined)
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(popup)
    if (keyboard.current && menu !== 'link') {
      const current = popup.querySelector<HTMLButtonElement>('button[aria-pressed=true]') ?? popup.querySelector('button')
      current?.focus()
    }
    window.addEventListener('resize', place)
    document.addEventListener('pointerdown', outside)
    // 输入中的 Esc 先收起菜单，下一次才由说明编辑器处理。
    document.addEventListener('keydown', escape, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [menu, bar, targetY, writing])

  function toggle(name: Menu, title: string, icon: ReactNode, dropdown = true) {
    const active = menu === name || (name === 'text' && menu === 'link')
      || (name === 'extra' && (menu === 'fill' || menu === 'ink' || menu === 'extraSize'))
    return <button aria-label={title} title={title} aria-pressed={active} aria-expanded={active} aria-haspopup="menu"
      onClick={e => {
        keyboard.current = e.detail === 0
        anchor.current = e.currentTarget
        setMenu(active ? undefined : name)
      }}>{icon}{dropdown && <BoardIcon name="down" />}</button>
  }
  function action(command: Command) { close(false); run(command) }
  function text() {
    close(false)
    if (writing) editor()?.focus({ preventScroll: true })
    else edit()
  }
  const editTitle = caption ? '编辑文字' : '编辑内容'
  return <>
    <div className="wb-format wb-float wb-edge-format" role="toolbar" aria-label="编辑所选内容" ref={bar}
      data-caption={caption || undefined} onKeyDown={navigate} onMouseDown={keepEditing}>
      {edge.locked ? <Btn name="解锁" icon="unlock" onClick={() => action('lock')}>解锁</Btn> : <>
        {toggle('fromEnd', '起点样式', <EndIcon end="fromEnd" type={fromEnd} compact />)}
        <Btn name="交换端点" icon="swap" onClick={() => { close(false); apply({ fromEnd: toEnd, toEnd: fromEnd }, true) }} />
        {toggle('toEnd', '终点样式', <EndIcon end="toEnd" type={toEnd} compact />)}
        <i />
        {toggle('color', '线条颜色', <span className="wb-edge-color" style={{ background: style.color }} />)}
        {toggle('line', '连线样式', <PathIcon line={line} />)}
        <i />
        {caption ? <>
          <Btn name="沿线文字方向" active={!!edge.labelAlong}
            onClick={() => { close(false); apply({ labelAlong: !edge.labelAlong }, true) }}><AlongIcon /></Btn>
          {toggle('palette', menu === 'extra' ? '说明文字颜色' : '文字颜色',
            <span className="wb-letter" style={{ color: style.ink, backgroundColor: style.fill }}>A</span>)}
          {toggle('size', menu === 'extra' ? '说明字号' : '字号',
            <span className="wb-font-value">{style.size}<BoardIcon name="down" /></span>, false)}
          {toggle('text', '文字样式', <BoardIcon name="paragraph" />)}
        </> : <button aria-label="添加文字" title="添加文字 (Enter)" onClick={text}>
          <svg width="21" height="20" stroke="currentColor" viewBox="0 0 21 20" strokeWidth="1.6" strokeLinecap="round"
            strokeLinejoin="round" fill="none" aria-hidden="true">
            <path d="M8 6V4H19V6M13.5 4V16M11 16H16M2 10H8M5 7V13" />
          </svg>
        </button>}
        {toggle('extra', '更多操作', <BoardIcon name="more" />, false)}
      </>}
    </div>
    {menu && !edge.locked && <div key={menu} ref={panel} className="wb-menu wb-styles wb-float wb-at wb-edge-menu"
      data-popup="" role="menu" aria-label="格式选项" onKeyDown={navigate} onMouseDown={keepEditing}
      onContextMenu={e => { if (!(e.target as Element).closest('input')) e.preventDefault() }}>
      {(menu === 'fromEnd' || menu === 'toEnd') && <EndOptions end={menu} {...{ edge, apply, preview }} />}
      {menu === 'line' && <LineOptions {...{ edge, apply, preview }} />}
      {(menu === 'ink' || menu === 'fill' || menu === 'color') && <Colors value={style[menu]} transparent={menu === 'fill'}
        apply={value => apply({ [menu]: value })} preview={value => preview(value ? { [menu]: value } : undefined)} />}
      {menu === 'palette' && <TextPalette ink={style.ink} highlight={style.fill}
        patch={value => apply('ink' in value ? value : { fill: value.highlight })} />}
      {menu === 'text' && <EdgeTextOptions edge={edge} patch={value => apply(value, true)} link={() => setMenu('link')} />}
      {menu === 'link' && <EdgeLink href={edge.href} close={close} save={href => apply({ href })} />}
      {(menu === 'size' || menu === 'extraSize') && <>
        <input aria-label="自定义字号" type="number" min="8" max="128" defaultValue={style.size}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            // 回到工具条后，这次回车不能再次激活刚获得焦点的“更多操作”按钮。
            e.preventDefault()
            apply({ size: clamp(Math.round(e.currentTarget.valueAsNumber || style.size), 8, 128) })
          }} />
        {[10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96].map(size =>
          <button key={size} aria-pressed={size === style.size} onClick={() => apply({ size })}>{size}</button>)}
      </>}
      {menu === 'extra' && <>
        <div className="wb-edge-fonts">
          <Btn name="说明背景" icon="marker" onClick={() => setMenu('fill')} />
          <Btn name="文字颜色" icon="font" onClick={() => setMenu('ink')} />
          <Btn name="字号" onClick={() => setMenu('extraSize')}>{style.size}<BoardIcon name="down" /></Btn>
          <Btn name="加粗" icon="bold" active={style.bold} onClick={() => apply({ bold: !style.bold }, true)} />
          <Btn name="倾斜" icon="italic" active={style.italic} onClick={() => apply({ italic: !style.italic }, true)} />
        </div>
        <small>不透明度</small>
        <div className="wb-inline">{[0.1, 0.25, 0.5, 0.75, 1].map(opacity => <button key={opacity}
          aria-pressed={style.opacity === opacity} onClick={() => apply({ opacity })}>{Math.round(opacity * 100)}%</button>)}</div>
        <hr />
        <Btn name={editTitle} icon="edit" onClick={text}>{editTitle}<kbd>F2</kbd></Btn>
        <Btn name="锁定" icon="lock" onClick={() => action('lock')}>锁定</Btn>
        <Btn name="置顶" icon="front" onClick={() => action('front')}>置于顶层</Btn>
        <Btn name="置底" icon="back" onClick={() => action('back')}>置于底层</Btn>
        <Btn name="复制为图片" icon="copyImage" onClick={() => action('copyImage')}>复制为图片</Btn>
        <Btn name="删除" icon="trash" className="wb-danger" onClick={() => action('delete')}>删除<kbd>Delete</kbd></Btn>
        <Btn name="全部操作" icon="more" onClick={() => {
          const box = bar.current!.getBoundingClientRect()
          close(false)
          context({ x: box.left, y: box.bottom + 6 })
        }}>全部操作</Btn>
      </>}
    </div>}
  </>
}
