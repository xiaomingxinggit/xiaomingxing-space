import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { CanvasNode, Point } from '../../shared/board-types'
import type { Command } from './useBoardKeys'
import { AtPoint } from './AtPoint'
import { BoardIcon } from './BoardIcon'

type Props = {
  node?: CanvasNode; groupActions?: ReactNode; rotateGroup?: () => void; cell?: string; hasStyle: boolean; children?: ReactNode
  act: (command: Command) => void; replace: (node: CanvasNode) => void
}

export function NodeActions({ node, groupActions, rotateGroup, cell, hasStyle, children, act, replace }: Props) {
  const [layer, setLayer] = useState<Point>()
  const [tip, setTip] = useState<Point>()
  const layerButton = useRef<HTMLButtonElement>(null)
  const delay = useRef<number | undefined>(undefined)
  const hide = () => { clearTimeout(delay.current); setLayer(undefined); setTip(undefined) }
  useEffect(() => () => clearTimeout(delay.current), [])
  useEffect(() => {
    if (!layer && !tip) return
    const dismiss = () => { setLayer(undefined); setTip(undefined) }
    window.addEventListener('resize', dismiss)
    document.addEventListener('scroll', dismiss, true)
    return () => {
      window.removeEventListener('resize', dismiss)
      document.removeEventListener('scroll', dismiss, true)
    }
  }, [layer, tip])
  function explain(button: HTMLButtonElement) {
    hide()
    const r = button.getBoundingClientRect()
    const x = innerWidth - r.right >= 294 ? r.right + 12 : r.left - 286
    if (x >= 8 && innerHeight >= 260) {
      delay.current = window.setTimeout(() => setTip({ x, y: Math.max(8, Math.min(r.top - 98, innerHeight - 228)) }), 280)
    }
  }
  function command(key: Command, name: string, hint = '', disabled = false) {
    return <button onPointerEnter={hide} onClick={() => act(key)} disabled={disabled}
      aria-label={name}>{name}{hint && <kbd>{hint}</kbd>}</button>
  }
  function show(button: HTMLButtonElement) {
    hide()
    const r = button.getBoundingClientRect()
    const left = r.left >= 206, right = innerWidth - r.right >= 206
    setLayer({ x: right ? r.right + 8 : left ? r.left - 200 : r.left,
      y: left || right ? r.top - 6 : r.top >= 170 ? r.top - 156 : r.bottom + 4 })
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLButtonElement)) return
    // 菜单内的方向键只移动焦点，不移动选中的图形。
    if (e.key === 'Enter' || e.key === ' ') return e.stopPropagation()
    const levels = e.target.closest('.wb-node-levels')
    if (layer && (e.key === 'Escape' || e.key === 'ArrowLeft')) {
      hide()
      layerButton.current?.focus()
    } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      if (!levels) hide()
      const buttons = Array.from((levels ?? e.currentTarget).querySelectorAll<HTMLButtonElement>('button:enabled'))
        .filter(b => !!b.closest('.wb-node-levels') === !!levels)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      const index = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
        : (buttons.indexOf(e.target) + delta + buttons.length) % buttons.length
      buttons[index]?.focus()
    } else if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.stopPropagation()
    e.preventDefault()
  }
  return <div className="wb-node-actions" onKeyDown={navigate}>
    {command('copy', '复制', 'Ctrl + C')}
    {command('copyImage', '复制为图片', 'Ctrl + Shift + C')}
    {command('paste', '粘贴', 'Ctrl + V')}
    {!cell && command('duplicate', '创建副本', 'Ctrl + D')}
    <hr />
    {groupActions && <>{groupActions}<hr /></>}
    {!cell && <>
      <button ref={layerButton} aria-label="层级" aria-haspopup="menu" onKeyDown={e => {
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          e.stopPropagation()
          show(e.currentTarget)
          const parent = e.currentTarget.parentElement
          requestAnimationFrame(() => parent?.querySelector<HTMLButtonElement>('.wb-node-levels button')?.focus())
        }
      }} aria-expanded={!!layer} onPointerEnter={e => {
        if (e.pointerType === 'mouse') show(e.currentTarget)
      }} onClick={e => show(e.currentTarget)}>层级<BoardIcon name="right" /></button>
      {layer && <AtPoint name="层级" point={layer} className="wb-menu wb-styles wb-node-levels">
        <button aria-label="上移一层" onClick={() => act('up')}>上移一层<kbd>Ctrl + Alt + ]</kbd></button>
        <button aria-label="下移一层" onClick={() => act('down')}>下移一层<kbd>Ctrl + Alt + [</kbd></button>
        <button aria-label="置顶" onClick={() => act('front')}>置于顶层<kbd>Ctrl + ]</kbd></button>
        <button aria-label="置底" onClick={() => act('back')}>置于底层<kbd>Ctrl + [</kbd></button>
      </AtPoint>}
      <hr />
    </>}
    {node?.type !== 'file' && <>
      {command('copyStyle', '复制样式', 'Ctrl + Alt + C')}
      {command('pasteStyle', '粘贴样式', 'Ctrl + Alt + V', !hasStyle)}
      <hr />
    </>}
    {!cell && (node && node.shape !== 'frame' || rotateGroup) && <>
      {node && <>
        <button onPointerEnter={hide} aria-label="水平翻转" onClick={() => replace({ ...node, flipX: !node.flipX })}>水平翻转<kbd>Shift + H</kbd></button>
        <button onPointerEnter={hide} aria-label="垂直翻转" onClick={() => replace({ ...node, flipY: !node.flipY })}>垂直翻转<kbd>Shift + V</kbd></button>
      </>}
      <button aria-label="顺时针旋转" onPointerEnter={e => { if (e.pointerType === 'mouse') explain(e.currentTarget) }}
        onPointerLeave={hide} onFocus={e => { if (e.currentTarget.matches(':focus-visible')) explain(e.currentTarget) }}
        onBlur={hide} onClick={() => node ? replace({ ...node, angle: ((node.angle ?? 0) + 90) % 360 }) : rotateGroup?.()}>旋转</button>
      {tip && <div className="wb-turn-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
        <div aria-hidden="true"><i><BoardIcon name="rotate" /></i></div>
        顺时针旋转 90°，或拖拽图形左下角的箭头调整你想要的角度
      </div>}
      <hr />
    </>}
    {children}
    {!cell && command('lock', '锁定', 'Ctrl + Alt + L')}
    {command('delete', cell ? '清空内容' : '删除', '⌫')}
  </div>
}
