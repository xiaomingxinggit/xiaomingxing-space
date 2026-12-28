import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { CanvasNode, MindMedia, MindShape, Point } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import type { Command } from './useBoardKeys'
import type { View } from './boardModel'
import { center, clamp, screenPoint } from './boardModel'
import { BoardIcon } from './BoardIcon'
import { Btn } from './BoardControls'
import { AtPoint } from './BoardMenus'
import { MindMarkers } from './MindMarkers'
import { topicShape } from './mindLayout'
import { resizedMedia } from './mindMedia'
import './mindTools.css'

export const mindShapes = { text: '纯文本', capsule: '胶囊形', round: '圆角矩形' } as const

export function TopicShape({ shape }: { shape: MindShape }) {
  return shape === 'text' ? <BoardIcon name="text" /> : <svg width="19" height="19" viewBox="0 0 20 20" fill="none">
    <rect x="1" y="3" width="18" height="14" rx={shape === 'capsule' ? 7 : 3} stroke="currentColor" strokeWidth="1.7" />
  </svg>
}

export function MindShapePicker({ node, choose }: { node: CanvasNode; choose: (shape: MindShape) => void }) {
  return <div className="wb-mind-shapes">
    <small>更改图形</small>
    <div className="wb-inline">{(Object.keys(mindShapes) as MindShape[]).map(shape =>
      <button key={shape} aria-label={mindShapes[shape]} title={mindShapes[shape]} aria-pressed={topicShape(node) === shape}
        onClick={() => choose(shape)}><TopicShape shape={shape} /></button>)}</div>
  </div>
}

export function MindContent({ describe, icons, picture }: {
  describe: () => void; icons: () => void; picture: () => void
}) {
  return <div className="wb-mind-add">
    <Btn name="添加描述" icon="describe" onClick={describe}>添加描述<kbd>Shift + Enter</kbd></Btn>
    <Btn name="添加图标或贴纸" icon="emoji" onClick={icons}>添加图标或贴纸</Btn>
    <Btn name="添加图片" icon="image" onClick={picture}>添加图片</Btn>
  </div>
}

export function PeerOffer({ at, below, apply, close }: { at: Point; below: boolean; apply: () => void; close: () => void }) {
  return <div className="wb-mind-offer wb-float" style={{ left: at.x, top: below && at.y + 100 < innerHeight || at.y < 108 ? at.y + 50 : at.y - 50 }}>
    应用样式到所有同级节点
    <Btn icon="check" name="应用样式到所有同级节点" onClick={apply} />
    <Btn icon="close" name="仅修改当前节点" onClick={close} />
  </div>
}

type Drag = { id: number; x: number; y: number; sx: number; sy: number; original: MindMedia; value?: MindMedia }

export function MediaSelection({ node, owner, view, dragging, preview, apply, run, picture, flip, asset, clear }: {
  node: CanvasNode; owner: CanvasNode; view: View; dragging: boolean
  preview: (media?: MindMedia) => void; apply: (media: MindMedia) => void; run: (command: Command) => void
  picture: () => void; flip: (axis: 'flipX' | 'flipY') => void; asset?: Attachment; clear: () => void
}) {
  const drag = useRef<Drag | null>(null)
  const [popup, setPopup] = useState<'icons' | 'more'>()
  const media = owner.mindMedia!
  const icon = media.kind === 'icon'
  const pos = screenPoint(view, center(node))
  const width = node.width * view.zoom, height = node.height * view.zoom
  const x = clamp(pos.x, 66, innerWidth - 66)
  const top = pos.y - height / 2 - 73
  const bottom = pos.y + height / 2 + 32
  const y = clamp(top > 68 || bottom > innerHeight - 112 ? top : bottom, 62, innerHeight - 105)
  function cancel() { drag.current = null; preview() }
  function replace(next: MindMedia) { setPopup(undefined); apply(next) }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      if (drag.current) cancel()
      else if (popup) setPopup(undefined)
      else clear()
    }
    function outside(e: globalThis.PointerEvent) {
      if (!(e.target as Element).closest('.wb-media-tools,.wb-media-pop,.wb-media-outline')) setPopup(undefined)
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('blur', cancel)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('blur', cancel)
    }
  })
  function move(e: PointerEvent) {
    const t = drag.current
    if (!t || e.pointerId !== t.id) return
    const dx = (e.clientX - t.x) / view.zoom, dy = (e.clientY - t.y) / view.zoom
    const a = (node.angle ?? 0) * Math.PI / 180
    const w = t.sx * (dx * Math.cos(a) + dy * Math.sin(a)), h = t.sy * (dy * Math.cos(a) - dx * Math.sin(a))
    const m = t.original
    const dw = m.kind === 'icon' ? 1 : m.width, dh = m.kind === 'icon' ? 1 : m.height
    const delta = (w * dw + h * dh) / (dw * dw + dh * dh) * Math.max(dw, dh)
    t.value = resizedMedia(m, delta)
    preview(t.value)
  }
  return <>
    <div className="wb-media-outline" style={{ width, height, left: pos.x - width / 2, top: pos.y - height / 2,
      transform: node.angle ? 'rotate(' + node.angle + 'deg)' : undefined }}>
      {['nw', 'ne', 'se', 'sw'].map(c => <div className="wb-media-grip" key={c} data-corner={c}
        onPointerDown={e => {
          if (e.button || !e.isPrimary) return
          e.preventDefault()
          setPopup(undefined)
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: c[1] === 'w' ? -1 : 1,
            sy: c[0] === 'n' ? -1 : 1, original: media }
        }} onPointerMove={move} onPointerCancel={cancel} onLostPointerCapture={cancel}
        onPointerUp={e => {
          const t = drag.current
          if (t?.id !== e.pointerId) return
          cancel()
          if (t.value) apply(t.value)
        }} />)}
    </div>
    {!dragging && <div className="wb-float wb-format wb-media-tools" role="toolbar" aria-label={icon ? '编辑节点图标' : '编辑节点图片'}
      style={{ left: x, top: y }}>
      {icon ? <Btn icon="emoji" name="更换图标或贴纸" active={popup === 'icons'} onClick={() => setPopup(popup === 'icons' ? undefined : 'icons')}>
        <BoardIcon name="down" /></Btn> : <>
        <Btn name="替换图片" icon="image" onClick={picture} />
        {asset && <a title="下载图片" aria-label="下载图片" href={'/api/vault?asset=' + encodeURIComponent(asset.id) + '&download=1'}
          download={asset.path.split('/').at(-1)}><BoardIcon name="download" /></a>}
      </>}
      <i /><Btn icon="more" name="更多操作" active={popup === 'more'} onClick={() => setPopup(popup === 'more' ? undefined : 'more')} />
    </div>}
    {popup && <AtPoint point={{ x: x + 41 - (popup === 'icons' ? 500 : 200), y: y + 48 }} anchorY={y - 8}
      name="插图选项" className="wb-menu wb-styles wb-media-pop">
      {popup === 'icons' && icon ? <MindMarkers media={media} back={() => setPopup(undefined)} choose={apply} /> :
        <div className="wb-mind-add">
          {([['copy', '复制', 'Ctrl + C'], ['copyImage', '复制为图片', 'Ctrl + Shift + C'],
            ['paste', '粘贴', 'Ctrl + V'], ['duplicate', '创建副本', 'Ctrl + D']] as const).map(([command, name, keys]) =>
            <button key={command} aria-label={name} onClick={() => { setPopup(undefined); run(command) }}>{name}<kbd>{keys}</kbd></button>)}
          <hr />
          <button onClick={() => { flip('flipX'); setPopup(undefined) }}>水平翻转<kbd>Shift + H</kbd></button>
          <button onClick={() => { flip('flipY'); setPopup(undefined) }}>垂直翻转<kbd>Shift + V</kbd></button>
          {icon && <button onClick={() => replace({ ...media, position: media.position === 'left' ? 'bottom' : 'left' })}>
            {media.position === 'left' ? '放在文字下方' : '放在文字左侧'}</button>}
          <hr />
          <button aria-label="删除" onClick={() => run('delete')}>删除<kbd>⌫</kbd></button>
        </div>}
    </AtPoint>}
  </>
}
