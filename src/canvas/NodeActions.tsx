import { useState, type ReactNode } from 'react'
import type { CanvasNode, Point } from '../../shared/board-types'
import type { Command } from './useBoardKeys'
import { AtPoint } from './BoardMenus'
import { BoardIcon } from './BoardIcon'

type Props = {
  node: CanvasNode; cell?: string; hasStyle: boolean; children?: ReactNode
  act: (command: Command) => void; replace: (node: CanvasNode) => void
}

export function NodeActions({ node, cell, hasStyle, children, act, replace }: Props) {
  const [layer, setLayer] = useState<Point>()
  function command(key: Command, name: string, hint = '', disabled = false) {
    return <button onPointerEnter={() => setLayer(undefined)} onClick={() => act(key)} disabled={disabled}
      aria-label={name}>{name}{hint && <kbd>{hint}</kbd>}</button>
  }
  function show(button: HTMLButtonElement) {
    const r = button.getBoundingClientRect()
    setLayer({ x: r.right + 200 > innerWidth ? r.left - 198 : r.right + 4, y: r.top - 5 })
  }
  return <div className="wb-node-actions">
    {command('copy', '复制', 'Ctrl + C')}
    {command('copyImage', '复制为图片', 'Ctrl + Shift + C')}
    {command('paste', '粘贴', 'Ctrl + V')}
    {!cell && command('duplicate', '创建副本', 'Ctrl + D')}
    <hr />
    {!cell && <>
      <button aria-label="层级" aria-expanded={!!layer} onPointerEnter={e => {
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
    {node.type !== 'file' && <>
      {command('copyStyle', '复制样式', 'Ctrl + Alt + C')}
      {command('pasteStyle', '粘贴样式', 'Ctrl + Alt + V', !hasStyle)}
      <hr />
    </>}
    {!cell && node.shape !== 'frame' && <>
      <button aria-label="水平翻转" onClick={() => replace({ ...node, flipX: !node.flipX })}>水平翻转<kbd>Shift + H</kbd></button>
      <button aria-label="垂直翻转" onClick={() => replace({ ...node, flipY: !node.flipY })}>垂直翻转<kbd>Shift + V</kbd></button>
      <button aria-label="顺时针旋转" title="顺时针旋转 90°，也可拖动左下角手柄" onClick={() =>
        replace({ ...node, angle: ((node.angle ?? 0) + 90) % 360 })}>旋转</button>
      <hr />
    </>}
    {children}
    {!cell && command('lock', '锁定', 'Ctrl + Alt + L')}
    {command('delete', cell ? '清空内容' : '删除', '⌫')}
  </div>
}
