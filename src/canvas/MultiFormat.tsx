import { Fragment, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import type { Point, Shape } from '../../shared/board-types'
import type { Align } from './boardCommands'
import type { StylePatch } from './boardShortcuts'
import type { Command } from './useBoardKeys'
import { batchNodes } from './batchLayout'
import { Btn } from './BoardControls'
import { BoardIcon } from './BoardIcon'
import { FigureControls, FigureOptions, FontSizeOptions, type FigureMenu } from './FigureOptions'
import { ShapePaint, type PaintPreview } from './ShapePaint'
import { Paragraph, TextColors } from './TextOptions'
import { clamp } from './boardModel'
import { nodeStyle } from './drawing'
import { multiStyleTargets } from './multiAppearance'
import { multiMenuPosition, type MultiSelection } from './multiSelection'
import { ShapeIcon } from './PaletteIcon'
import { isFigure } from './shapes'
import './multiFormat.css'

type Props = {
  multi: MultiSelection; bar: RefObject<HTMLDivElement | null>
  run: (command: Command) => void; context: (point: Point) => void; select: (ids: string[]) => void
  arrange: (align: Align) => void; frame: () => void; change: (patch: StylePatch) => void
  changeShape?: (shape: Shape) => void; previewStyle?: (preview?: PaintPreview) => void
  Colors: ComponentType<{ value: string; transparent: boolean; apply: (value: string) => void }>
}

type Menu = 'filter' | 'arrange' | 'extra' | FigureMenu
const alignment: [Align, string, string][] = [
  ['left', '向左对齐', 'Alt A'], ['center', '居中对齐', 'Alt H'], ['right', '向右对齐', 'Alt D'],
  ['top', '顶部对齐', 'Alt W'], ['middle', '垂直居中', 'Alt V'], ['bottom', '底部对齐', 'Alt S'],
  ['spaceX', '水平平均分布', 'Alt Ctrl Shift H'], ['spaceY', '垂直均匀分布', 'Alt Ctrl Shift V'],
]
const paths = [
  'M4 3V21M8 5H20V10H8ZM8 14H16V19H8Z', 'M12 2V5M12 10V14M12 19V22M3 5H21V10H3ZM7 14H17V19H7Z',
  'M20 3V21M4 5H16V10H4ZM8 14H16V19H8Z', 'M3 3V21M21 3V21M7 5H10V19H7ZM14 8H17V16H14Z',
]

function AlignIcon({ index }: { index: number }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
    <path d={paths[index >= 6 ? 3 : index % 3]} transform={index >= 3 && index !== 6 ? 'rotate(90 12 12)' : undefined} />
  </svg>
}

function FilterIcon({ kind }: { kind: MultiSelection['filters'][number]['kind'] }) {
  switch (kind) {
    case 'material': return <BoardIcon name="emoji" />
    case 'all': return <BoardIcon name="precise" />
    case 'line': return <BoardIcon name="arrow" />
    case 'highlighter': return <BoardIcon name="marker" />
    case 'audio': return <BoardIcon name="attach" />
    case 'group': case 'image': case 'video': case 'file': case 'text': case 'sticky': case 'frame':
    case 'table': case 'pen': case 'mind': case 'emoji': return <BoardIcon name={kind} />
    default: return <ShapeIcon shape={kind} size={17} />
  }
}

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === ' ' || event.key === 'Enter') { event.stopPropagation(); return }
  if (!event.key.startsWith('Arrow') || !(event.target instanceof HTMLButtonElement)) return
  event.preventDefault()
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1
  buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length]?.focus()
}

export function MultiStyles({ multi, change, Colors }: Pick<Props, 'multi' | 'change' | 'Colors'>) {
  type Option = 'fill' | 'color' | 'ink' | 'border' | 'text' | 'size' | 'opacity'
  const [option, setOption] = useState<Option>()
  const { text: [text], first, icons } = multiStyleTargets(multi)
  if (!first || multi.locked) return null
  const style = nodeStyle(first)
  const pen = first.shape === 'pen'
  function toggle(key: Option) {
    return { active: key === option, onClick: () => setOption(key === option ? undefined : key) }
  }
  return <>
    <div className="wb-multi-tools" role="group" aria-label="批量样式">
      {text && <Btn name="填充颜色" icon="marker" {...toggle('fill')} />}
      {first.type === 'text' && !first.material ? <>
        <Btn name={pen ? '线条颜色' : '边框颜色'} icon="stroke" {...toggle('color')} />
        <Btn name={pen ? '线条样式' : '边框样式'} {...toggle('border')}>
          <svg width="18" height="14" viewBox="0 0 20 14" stroke="currentColor" aria-hidden="true">
            <path d="M2 2H18M2 7H18" strokeWidth="1.5" /><path d="M2 12H18" strokeWidth="3" />
          </svg>
        </Btn>
      </> : <>
        {!!icons.length && <Btn name="图标颜色" icon="stroke" {...toggle('color')} />}
        <Btn name="不透明度" icon="opacity" {...toggle('opacity')} />
      </>}
      {text && <>
        <Btn name="文字颜色" icon="font" {...toggle('ink')} />
        <Btn name="字号" {...toggle('size')}>{style.size}</Btn>
        <Btn name="加粗" icon="bold" active={style.bold} onClick={() => change({ bold: !style.bold })} />
        <Btn name="倾斜" icon="italic" active={style.italic} onClick={() => change({ italic: !style.italic })} />
        <Btn name="段落与文字样式" icon="align" {...toggle('text')} />
      </>}
    </div>
    {option && <hr />}
    {(option === 'ink' || option === 'fill' || option === 'color') && <Colors value={style[option]} transparent={option === 'fill'}
      apply={value => change({ [option]: value, ...(option === 'color' && !style.stroke && { stroke: 2 }) })} />}
    {option === 'size' && <>
      <input aria-label="自定义字号" type="number" min="8" max="128" defaultValue={style.size}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          change({ size: clamp(Math.round(e.currentTarget.valueAsNumber || style.size), 8, 128) })
        }} />
      <div className="wb-inline">{[10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96].map(size =>
        <button key={size} aria-pressed={style.size === size} onClick={() => change({ size })}>{size}</button>)}</div>
    </>}
    {option === 'text' && <>
      <div className="wb-multi-tools">
        <Btn name="下划线" icon="underline" active={style.underline} onClick={() => change({ underline: !style.underline })} />
        <Btn name="删除线" icon="strike" active={style.strike} onClick={() => change({ strike: !style.strike })} />
        {(['left', 'center', 'right'] as const).map((align, i) => <Btn key={align} name={['左对齐', '水平居中', '右对齐'][i]}
          icon={align === 'left' ? 'align' : align === 'center' ? 'alignCenter' : 'alignRight'} active={style.align === align}
          onClick={() => change({ align })} />)}
      </div>
      {(['quote', 'bullet', 'number'] as const).map((list, i) => <button key={list} aria-pressed={first.list === list}
        onClick={() => change({ list: first.list === list ? undefined : list })}>
        <BoardIcon name="list" />{['引用段落', '无序列表', '有序列表'][i]}</button>)}
    </>}
    {option === 'border' && <>
      {!pen && <button onClick={() => change({ stroke: 0 })}>无边框</button>}
      {(['solid', 'dashed', 'dotted'] as const).map((dash, i) => <button key={dash} aria-pressed={style.dash === dash && !!style.stroke}
        onClick={() => change({ dash, stroke: style.stroke || 2 })}>
        <svg width="48" height="8" aria-hidden="true"><path d="M2 4H46" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeDasharray={['none', '7 5', '0 5'][i]} /></svg>{['实线', '虚线', '点线'][i]}</button>)}
      <small>粗细</small>
      <div className="wb-inline">{[1, 2, 3, 5, 8, 12, 16, ...(pen ? [20, 24, 32, 48] : [])].map(stroke =>
        <button key={stroke} aria-label={stroke + ' 像素'} aria-pressed={style.stroke === stroke}
          onClick={() => change({ stroke })}>{stroke}</button>)}</div>
    </>}
    {(option === 'border' || option === 'opacity') && <>
      <small>不透明度</small>
      <div className="wb-inline">{[0.1, 0.25, 0.5, 0.75, 1].map(opacity => <button key={opacity}
        aria-pressed={opacity === style.opacity} onClick={() => change({ opacity })}>{Math.round(opacity * 100)}%</button>)}</div>
    </>}
    <hr />
  </>
}

export function MultiFormat({ multi, bar, run, arrange, frame, select, change, changeShape, previewStyle, Colors, context }: Props) {
  const { grouped, locked, units, nodes, filters } = multi
  const first = nodes[0]
  // 类型筛选还包括选区内的连线和组合。仅有一个普通图形类别时展示共用的格式工具。
  const direct = !locked && units > 1 && filters.length === 2 && changeShape && first?.type === 'text'
    && filters[1].kind === first.shape && (isFigure(first.shape) || first.shape === 'text' || first.shape === 'sticky')
    && nodes.every(n => n.shape === first.shape)
  const [menu, setMenu] = useState<Menu>()
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const keyboard = useRef(false)
  const hover = useRef<number | undefined>(undefined)
  // 调整透明度或输入自定义颜色会更新文档，但仍在编辑同一批图形。
  const selection = filters.map(f => f.kind + ':' + f.ids.join(',')).join('|')
  useLayoutEffect(() => {
    setMenu(undefined)
    return () => clearTimeout(hover.current)
  }, [selection, locked, direct])
  function close() {
    clearTimeout(hover.current)
    setMenu(undefined)
    if (keyboard.current) trigger.current?.focus({ preventScroll: true })
  }
  function patch(value: StylePatch) { close(); change(value) }
  function act(command: Command) { close(); run(command) }
  useLayoutEffect(() => {
    const popup = panel.current, anchor = trigger.current, toolbar = bar.current
    if (!popup || !anchor || !toolbar) return
    const position = () => {
      const rect = anchor.getBoundingClientRect()
      const barBox = toolbar.getBoundingClientRect()
      const left = menu === 'arrange' ? Math.min(rect.left, barBox.right - popup.offsetWidth)
        : Math.max(barBox.left, Math.round(rect.x + (rect.width - popup.offsetWidth) / 2))
      const { x, y, maxHeight } = multiMenuPosition(
        { x: left, y: rect.y, width: rect.width, height: rect.height },
        { width: popup.offsetWidth, height: popup.scrollHeight + 2 }, { x: innerWidth, y: innerHeight })
      Object.assign(popup.style, { left: x + 'px', top: y + 'px', maxHeight: maxHeight + 'px' })
    }
    function outside(e: PointerEvent) {
      const target = e.target as Node
      if (!panel.current?.contains(target) && !bar.current?.contains(target)) setMenu(undefined)
    }
    function escape(e: globalThis.KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
    }
    position()
    if (keyboard.current) popup.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const observer = new ResizeObserver(position)
    observer.observe(popup)
    const reposition = new MutationObserver(position)
    reposition.observe(toolbar, { attributes: true, attributeFilter: ['style'] })
    toolbar.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      observer.disconnect()
      reposition.disconnect()
      toolbar.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu, bar])
  function toggle(name: Menu, label: string, icon: ReactNode) {
    const active = menu === name
    function open(el: HTMLButtonElement, fromKeyboard: boolean) {
      keyboard.current = fromKeyboard
      trigger.current = el
      setMenu(name)
    }
    return <button aria-label={label} title={label} aria-pressed={active} aria-expanded={active}
      onPointerEnter={e => {
        if (e.pointerType !== 'mouse' || !menu || active) return
        const el = e.currentTarget
        clearTimeout(hover.current)
        hover.current = window.setTimeout(() => { if (el.isConnected && el.matches(':hover')) open(el, false) }, 145)
      }} onPointerLeave={() => clearTimeout(hover.current)}
      aria-haspopup="menu" onClick={e => {
        clearTimeout(hover.current)
        if (active) close()
        else open(e.currentTarget, e.detail === 0)
      }}>{icon}{(name === 'arrange' || name === 'filter') && <BoardIcon name="down" />}</button>
  }
  const createFrame = <Btn name="创建分区" icon="frame" disabled={!multi.frameBox}
    title={multi.frameBox ? '创建分区' : '选区超出分区尺寸限制'} onClick={() => { close(); frame() }}>{direct && '创建分区'}</Btn>
  return <>
    <div className="wb-format wb-float wb-multi-format" role="toolbar" aria-label="编辑所选内容"
      data-direct={direct || undefined} ref={bar} onKeyDown={navigate} onMouseDown={e => e.preventDefault()}>
      {direct ? <FigureControls node={first} nodes={nodes} button={(name, label, icon, children) =>
        toggle(name, label, <>{icon && <BoardIcon name={icon} />}{children}</>)} />
        : toggle('filter', '筛选', <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor"
        strokeLinejoin="round" strokeWidth="1.8" fill="none" aria-hidden="true">
        <path d="M3 4H21L14 12.5V19L10 21V12.5Z" />
      </svg>)}
      <i />
      {locked ? <Btn name="解锁" icon="unlock" onClick={() => act('lock')}>解锁</Btn> : <>
        {units > 1 && toggle('arrange', '对齐与分布', <AlignIcon index={0} />)}
        {multi.canGroup && <Btn name={grouped ? '取消组合' : '组合'} icon={grouped ? 'ungroup' : 'group'}
          title={grouped ? '取消组合 (Ctrl + Shift + G)' : '组合 (Ctrl + G)'} onClick={() => act(grouped ? 'ungroup' : 'group')} />}
        {batchNodes(multi.nodes, multi).length > 0 && <Btn name="批量排版" title="批量排版" onClick={() => act('batch')}>
          <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 2h6v5H2zM2 10h6v8H2zM11 2h7v16h-7z" />
          </svg>
        </Btn>}
        {!direct && createFrame}
        <i />
        {toggle('extra', '更多操作', <BoardIcon name="more" />)}
      </>}
    </div>
    {menu && <div key={menu} ref={panel} className={'wb-menu wb-styles wb-float wb-at'
      + (menu === 'extra' || menu === 'arrange' || menu === 'filter' ? ' wb-multi-menu' : '')}
      data-align-menu={menu === 'arrange' ? '' : undefined} data-popup="" role="menu" aria-label="格式选项" onKeyDown={navigate} onContextMenu={e => e.preventDefault()}>
      {direct && <>
        {menu === 'shapes' && <FigureOptions node={first} choose={shape => { close(); changeShape(shape) }} />}
        {(menu === 'fill' || menu === 'border') &&
          <ShapePaint mode={menu} node={first} patch={patch} change={change} preview={previewStyle} />}
        {menu === 'ink' && <TextColors node={first} patch={patch} />}
        {menu === 'size' && <FontSizeOptions node={first} patch={patch} />}
        {menu === 'text' && <Paragraph node={first} patch={patch} />}
      </>}
      {menu === 'filter' && multi.filters.map(({ kind, name, count, ids }) => <button key={kind}
        aria-label={name + ' ' + count} onClick={() => { close(); select(ids) }}>
        <FilterIcon kind={kind} />{name}<span className="wb-multi-count">{count}</span>
      </button>)}
      {menu === 'arrange' && alignment.map(([value, name, key], index) => <Fragment key={value}>
        {(index === 3 || index === 6) && <hr />}
        <button aria-label={name} disabled={index >= 6 && units < 3} onClick={() => { close(); arrange(value) }}>
          <AlignIcon index={index} /><span>{name}</span><kbd>{key.replaceAll(' ', ' + ')}</kbd>
        </button>
      </Fragment>)}
      {menu === 'extra' && <>
        {direct ? createFrame : <MultiStyles multi={multi} Colors={Colors} change={patch} />}
        <Btn name="创建副本" icon="duplicate" onClick={() => act('duplicate')}>创建副本<kbd>Ctrl D</kbd></Btn>
        <Btn name="锁定" icon="lock" onClick={() => act('lock')}>锁定<kbd>Ctrl Alt L</kbd></Btn>
        <Btn name="置顶" icon="front" onClick={() => act('front')}>置于顶层</Btn>
        <Btn name="置底" icon="back" onClick={() => act('back')}>置于底层</Btn>
        <Btn name="复制为图片" icon="copyImage" onClick={() => act('copyImage')}>复制为图片</Btn>
        <Btn name="删除" icon="trash" className="wb-danger" onClick={() => act('delete')}>删除<kbd>Delete</kbd></Btn>
        <Btn name="全部操作" icon="more" onClick={() => {
          const box = bar.current!.getBoundingClientRect()
          close()
          context({ x: box.left, y: box.bottom + 6 })
        }}>全部操作</Btn>
      </>}
    </div>}
  </>
}
