import type { ReactNode } from 'react'
import type { CanvasNode, Shape } from '../../shared/board-types'
import { Btn } from './BoardControls'
import { BoardIcon, type SymbolName } from './BoardIcon'
import { clamp } from './boardModel'
import { topicShape } from './mindLayout'
import { nodeStyle } from './drawing'
import type { StylePatch } from './boardShortcuts'
import { ShapeIcon } from './PaletteIcon'
import { basicShapes, isFigure, moreShapes } from './shapes'

export type FigureMenu = 'shapes' | 'fill' | 'border' | 'ink' | 'size' | 'text'

export function FigureControls({ node, nodes, cell, tableFonts, writing, button }: {
  node: CanvasNode; nodes?: CanvasNode[]; cell?: string; tableFonts?: boolean; writing?: boolean
  button: (name: FigureMenu, title: string, icon: SymbolName | undefined, children: ReactNode) => ReactNode
}) {
  if (node.type !== 'text') return null
  const { shape } = node
  const plain = shape === 'text', sticky = shape === 'sticky'
  const fill = !plain && shape !== 'pen' && shape !== 'leftBrace' && shape !== 'rightBrace' && (shape !== 'mind' || topicShape(node) !== 'text')
  const border = !plain && !sticky && !cell
  const fonts = shape === 'table' ? tableFonts : shape !== 'pen' && shape !== 'frame'
    && (writing || plain || sticky || shape === 'mind' || !!node.text || nodes?.some(n => n.type === 'text' && !!n.text))
  const style = nodeStyle(node)
  const size = node.autoSize ? '自动' : style.size
  const mixedSize = fonts && nodes?.some(n => (n.autoSize ? '自动' : n.size ?? nodeStyle(n).size) !== size)
  const caret = <BoardIcon name="down" />
  return <>
    {(plain || sticky) && button('shapes', '更换形状', plain ? 'text' : 'sticky', caret)}
    {isFigure(shape) && button('shapes', '更换形状', undefined, <><ShapeIcon shape={shape} size={18} />{caret}</>)}
    {!cell && (fill || plain || shape === 'mind') && <i />}
    {fill && button('fill', '填充颜色', undefined, <>
      <span className={'wb-dot-swatch' + (style.fill === 'transparent' ? ' wb-transparent' : '')} style={{ background: style.fill }} />{caret}</>)}
    {border && button('border', shape === 'pen' ? '线条样式' : '边框样式', undefined, <>
      <span className={'wb-dot-swatch' + (style.stroke ? '' : ' wb-transparent')}
        style={{ border: style.stroke ? '4px solid ' + style.color : undefined }} />{caret}</>)}
    {fonts && <>
      {(fill || shape === 'mind') && <i />}
      {button('ink', '文字颜色', undefined, <><span className="wb-letter" style={{
        color: style.ink, backgroundColor: node.highlight }}>A</span>{caret}</>)}
      {button('size', '字号', undefined, <span className="wb-font-value">{mixedSize ? '—' : size}{caret}</span>)}
      {button('text', '段落与文字样式', 'paragraph', caret)}
    </>}
  </>
}

export function FigureOptions({ node, choose }: { node: CanvasNode; choose: (shape: Shape) => void }) {
  return <>
    <div className="wb-shape-label">更改图形</div>
    <div className="wb-shape-switch">
      {(['text', 'sticky'] as const).map(type =>
        <Btn key={type} name={type === 'text' ? '文字' : '便签'} icon={type} active={type === node.shape}
          onClick={() => choose(type)} />)}
      {[...basicShapes, ...moreShapes.filter(s => s.shape === 'cube')].map(item =>
        <button key={item.shape} title={item.name} aria-label={item.name} aria-pressed={item.shape === node.shape}
          onClick={() => choose(item.shape)}>
          <ShapeIcon shape={item.shape} size={20} /></button>)}
    </div>
  </>
}

type FontProps = { node: CanvasNode; patch: (value: StylePatch) => void }

export function StickyFontSize({ node, patch, children }: FontProps & { children: ReactNode }) {
  const value = node.autoSize ? '' : nodeStyle(node).size
  return <span className="wb-font-value wb-sticky-size">
    <input key={value} aria-label="自定义字号" type="number" min="8" max="128" placeholder="自动" defaultValue={value}
      onFocus={e => e.currentTarget.select()} onBlur={e => { e.currentTarget.value = String(value) }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
        e.preventDefault()
        e.stopPropagation()
        const size = e.currentTarget.valueAsNumber
        e.currentTarget.blur()
        if (e.key === 'Enter' && Number.isFinite(size)) patch({ size: clamp(Math.round(size), 8, 128) })
        else document.querySelector<HTMLElement>('.wb-editing')?.focus({ preventScroll: true })
      }} />
    {children}
  </span>
}

export function FontSizeOptions({ node, patch, compact }: FontProps & { compact?: boolean }) {
  const current = nodeStyle(node).size
  if (compact) return <>{(['自动', 12, 14, 18, 24, 36, 48, 72, 96] as const).map(size => {
    const active = size === '自动' ? !!node.autoSize : !node.autoSize && current === size
    return <button key={size} aria-pressed={active} onClick={() => patch(size === '自动' ? { autoSize: true } : { size })}>
      {size}{active && <BoardIcon name="check" />}</button>
  })}</>
  return <>
    {node.shape === 'sticky' && <button aria-pressed={!!node.autoSize} onClick={() => patch({ autoSize: true })}>自动</button>}
    <input aria-label="自定义字号" type="number" min="8" max="128" defaultValue={current}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
        e.preventDefault()
        patch({ size: clamp(Math.round(e.currentTarget.valueAsNumber || current), 8, 128) })
      }} />
    {[10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96].map(size => <button key={size}
      aria-pressed={!node.autoSize && size === current} onClick={() => patch({ size })}>{size}</button>)}
  </>
}
