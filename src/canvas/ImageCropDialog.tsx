import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { cropModes, type CanvasNode, type CropMode, type Point } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import { center, clamp, nodeText, screenPoint, type Box, type View } from './boardModel'
import { nodeTransform } from './drawing'
import { rotatedBox } from './boardGeometry'
import { isPicture, usePictureSource } from './boardPictures'
import { BoardIcon } from './BoardIcon'
import { changeCropScene, cropScenePatch, openCropScene, presetCropScene, resetCropScene, rotateSource, sourceNode, sourcePosition,
  type CropHandle, type CropScene } from './cropGeometry'
import './crop.css'

const grips = [
  ['nw', '左上角'], ['n', '上边'], ['ne', '右上角'], ['e', '右边'],
  ['se', '右下角'], ['s', '下边'], ['sw', '左下角'], ['w', '左边'],
] as const
const labels = { custom: '自定义', square: '正方形', circle: '圆形', '4:3': '4 : 3',
  '3:4': '3 : 4', '16:9': '16 : 9', '9:16': '9 : 16' }
type Mode = CropMode | 'custom'
const ratios = { custom: 0, square: 1, circle: 1, '4:3': 4/3, '3:4': 3/4, '16:9': 16/9, '9:16': 9/16 }
type Grip = { part: 'image' | 'frame'; handle: CropHandle | 'rotate' }
type Drag = Grip & { moved?: boolean; id: number; start: Point; before: CropScene; zoom: number }
type Size = { width: number; height: number }

// 保持原位。只有原图太大、太小或超出屏幕时，才临时挪到可操作的范围。
function cropView(scene: CropScene, node: CanvasNode, view: View, size: Size) {
  const bounds = rotatedBox({ ...sourceNode(node, scene.rotation), ...scene.image })
  const mid = center(bounds)
  const fit = Math.min((size.width - 72) / bounds.width, (size.height - 158) / bounds.height)
  const zoom = Math.max(.0001, Math.min(Math.max(view.zoom, 80 / Math.min(bounds.width, bounds.height)), fit))
  const at = screenPoint(view, mid)
  const x = 32 + bounds.width * zoom / 2, y = 50 + bounds.height * zoom / 2
  return { zoom, x: clamp(at.x, x, size.width - x) - mid.x * zoom,
    y: clamp(at.y, y, size.height - y - 24) - mid.y * zoom }
}

function sameScene(a: CropScene, b: CropScene) {
  return (a.rotation ?? 0) === (b.rotation ?? 0) &&
    (['x', 'y', 'width', 'height'] as const).every(key => Math.abs(a.frame[key] - b.frame[key]) < 1e-7 &&
      Math.abs(a.image[key] - b.image[key]) < 1e-7)
}

export function ImageCropDialog({ node, asset, locked, view = { x: 0, y: 0, zoom: 1 }, close, apply }: {
  node: CanvasNode; asset: Attachment; locked?: boolean; view?: View; close: () => void; apply: (patch: Partial<CanvasNode>) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const drag = useRef<Drag | null>(null)
  const turnBase = useRef<CropScene | null>(null)
  const [gestureStart, setGestureStart] = useState<CropScene>()
  const [size, setSize] = useState<Size>({ width: 1, height: 1 })
  const [mode, setMode] = useState<Mode>(node.cropMode ?? 'custom')
  const [menu, setMenu] = useState(false)
  const [image, setImage] = useState<Size>()
  const [initial, setInitial] = useState<CropScene>()
  const [scene, setScene] = useState<CropScene>()
  const [failed, setFailed] = useState(false)
  const valid = node.type === 'file' && node.file === asset.path && isPicture(node)
  const src = usePictureSource(valid ? asset : undefined, !!node.svgPreview, setFailed)
  const reference = gestureStart ?? scene
  const camera = reference ? cropView(reference, node, view, size) : view
  const zoom = camera.zoom
  const mask = scene && sourcePosition(scene, node)
  const rotation = scene?.rotation ?? 0
  const box = scene && rotatedBox({ ...node, ...scene.frame })
  const mid = box ? screenPoint(camera, center(box)) : { x: size.width / 2, y: size.height / 2 }
  const bottom = mid.y + (box?.height ?? 0) * zoom / 2 + 16
  const y = clamp(bottom < size.height - 46 ? bottom : mid.y - (box?.height ?? 0) * zoom / 2 - 56, 8, size.height - 48)
  const x = clamp(mid.x, 106, size.width - 106)
  const circle = mode === 'circle'
  const untouched = !scene || initial && sameScene(scene, initial) && mode === (node.cropMode ?? 'custom')
  const reset = scene && (mode !== 'custom' || !!rotation || scene.frame.width < scene.image.width || scene.frame.height < scene.image.height)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    const resize = () => setSize({ width: innerWidth, height: innerHeight })
    resize()
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); el.close() }
  }, [])

  function finish() {
    if (!scene || untouched || failed) return close()
    if (locked) return
    const patch = cropScenePatch(scene, node)
    if (!patch.cropAngle && mode === 'custom' && patch.crop?.width === 1 && patch.crop.height === 1) patch.crop = undefined
    apply({ ...patch, cropMode: mode === 'custom' ? undefined : mode })
  }
  function choose(mode: Mode) {
    if (!scene) return
    turnBase.current = null
    setScene(presetCropScene(scene, node, ratios[mode]))
    setMode(mode)
    setMenu(false)
    dialog.current?.focus()
  }
  function turn(degrees: number) {
    if (!scene) return
    setMenu(false)
    turnBase.current ??= scene
    setScene(rotateSource(turnBase.current, node, degrees))
  }
  function start(e: PointerEvent, part: Grip['part'], rotate = false) {
    if (!image || !scene || drag.current || !e.isPrimary || e.button) return
    e.preventDefault()
    setMenu(false)
    const handle = (e.target as HTMLElement).closest<HTMLElement>('[data-grip]')?.dataset.grip as CropHandle | undefined
    setGestureStart(scene)
    if (rotate) turnBase.current ??= scene
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, start: { x: e.clientX, y: e.clientY }, before: scene, part, handle: rotate ? 'rotate' : handle ?? 'move', zoom }
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (!d || !image || d.id !== e.pointerId) return
    const delta = { x: (e.clientX - d.start.x) / d.zoom, y: (e.clientY - d.start.y) / d.zoom }
    if (d.handle === 'rotate') {
      const p = screenPoint(camera, center(d.before.frame))
      const a = Math.atan2(e.clientY - p.y, e.clientX - p.x) - Math.atan2(d.start.y - p.y, d.start.x - p.x)
      const degrees = (d.before.rotation ?? 0) + a * 180 / Math.PI * (!!node.flipX === !!node.flipY ? 1 : -1)
      if (Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) >= 3) d.moved = true
      setScene(rotateSource(turnBase.current ?? d.before, node, !d.moved && e.type === 'pointerup' ? (d.before.rotation ?? 0) + 90
        : e.shiftKey ? Math.round(degrees / 15) * 15 : degrees))
      return
    }
    const min = Math.max(1, 18 / d.zoom, d.before.image.width / image.width)
    const next = changeCropScene(d.before, node, d.part, d.handle, delta, ratios[mode], min)
    if (e.type === 'pointerup' && !sameScene(next, d.before)) turnBase.current = null
    setScene(next)
  }
  function end(e: PointerEvent) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    if (e.type === 'pointerup') move(e)
    else setScene(d.before)
    drag.current = null
    setGestureStart(undefined)
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'Enter' && !(e.target as Element).closest('button:not([data-grip])')) {
      e.preventDefault()
      if (drag.current) { setScene(drag.current.before); drag.current = null; setGestureStart(undefined) }
      else if (menu) setMenu(false)
      else if (e.shiftKey) close()
      else finish()
    } else if (menu && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      const items = Array.from(dialog.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      const i = items.indexOf(document.activeElement as HTMLButtonElement)
      items[(i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length]?.focus()
    } else if (scene && image && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const target = e.target as HTMLElement
      if (target.closest('.wb-crop-turn')) {
        turn(rotation + (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1) * (e.shiftKey ? 15 : 1))
        return
      }
      const handle = (target.dataset.grip ?? 'move') as CropHandle
      const part = target.closest('[data-source]') ? 'image' : 'frame'
      const step = scene.image.width / image.width * (e.shiftKey ? 10 : 1)
      const next = changeCropScene(scene, node, part, handle, {
        x: e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0,
        y: e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0,
      }, ratios[mode], scene.image.width / image.width)
      if (!sameScene(scene, next)) turnBase.current = null
      setScene(next)
    }
  }
  function rect(b: Box, original = false) {
    const p = screenPoint(camera, b)
    return { left: p.x, top: p.y, width: b.width * zoom, height: b.height * zoom, transform: nodeTransform(original ? sourceNode(node, rotation) : node) }
  }
  function controls(original: boolean) {
    return grips.map(([grip, label]) => (!original || grip.length === 2) && <button key={grip}
      data-grip={grip} aria-label={(original ? '缩放原图' : '调整') + label} title={label + '，可使用方向键'}
      style={{ left: grip.includes('w') ? 0 : grip.includes('e') ? '100%' : '50%',
        top: grip.includes('n') ? 0 : grip.includes('s') ? '100%' : '50%', cursor: grip + '-resize' }} />)
  }
  const events = { onPointerMove: move, onPointerCancel: end, onLostPointerCapture: end, onPointerUp: end }
  return <dialog className="wb-cropping" ref={dialog} aria-label="裁剪图片" onKeyDown={key}
    onCancel={e => { e.preventDefault(); if (menu) setMenu(false); else finish() }}
    onClick={e => { if (e.target === dialog.current) finish() }}>
    {!valid || failed ? <button className="wb-crop-error wb-float" onClick={close}>无法读取原图，请检查图片附件。关闭</button> :
      <div className="wb-crop-original" data-source="" style={scene ? rect(scene.image, true) : { visibility: 'hidden' }}
        onPointerDown={e => start(e, 'image')} {...events}>
        {src && <img alt={nodeText(node)} src={src} draggable={false} onError={() => setFailed(true)}
          onLoad={({ currentTarget: img }) => {
            const natural = { width: img.naturalWidth, height: img.naturalHeight }
            const state = openCropScene(node, natural)
            turnBase.current = null
            setImage(natural)
            setInitial(state)
            setScene(state)
          }} />}
        {scene && controls(true)}
      </div>}
    {scene && mask && image && !failed && <>
      <div className="wb-crop-frame" tabIndex={0} role="group" aria-label="裁剪选区" style={rect(scene.frame)}
        onPointerDown={e => start(e, 'frame')} {...events}>
        <div className="wb-crop-mask" style={{ borderRadius: circle ? '50%' : undefined }}>
          <img draggable={false} alt="" src={src} style={{ left: mask.x * zoom, top: mask.y * zoom, transform: 'rotate(' + rotation + 'deg)',
            width: scene.image.width * zoom, height: scene.image.height * zoom }} />
        </div>
        {controls(false)}
      </div>
      <button className="wb-crop-turn" aria-label="旋转原图" data-angle={rotation}
        title="拖动旋转原图，单击转 90°，方向键微调，按住 Shift 对齐 15°"
        style={{ left: clamp(mid.x, 20, size.width - 20), top: Math.max(16, mid.y - (box?.height ?? 0) * zoom / 2 - 34) }}
        onPointerDown={e => start(e, 'image', true)} {...events} onClick={e => { if (!e.detail) turn(rotation + 90) }}>
        <BoardIcon name="rotate" />{rotation !== 0 && <span>{rotation}°</span>}
      </button>
      {locked && <button className="wb-crop-error wb-float" onClick={close}>当前不可写，点击放弃裁剪</button>}
      <div className="wb-crop-bar wb-float" style={{ left: x, top: y }} role="toolbar" aria-label="图片取景">
        <button aria-label="裁剪比例" aria-expanded={menu} onClick={() => setMenu(!menu)}>{labels[mode]}<BoardIcon name="down" /></button>
        <i />
        <button aria-label="重置图片" disabled={!reset} title="重置图片" onClick={() => {
          turnBase.current = null; setMenu(false); setScene(resetCropScene(scene)); setMode('custom'); dialog.current?.focus()
        }}><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M3 2v5h5 M3.5 6.5A7 7 0 0 1 17 9 M3 10v7h14v-6" />
          <path d="m5 15 3-4 2 2 3-4 2 2v4Z" fill="currentColor" stroke="none" />
        </svg></button>
        <i />
        <button disabled={locked} title="完成裁剪，Shift + Esc 取消" onClick={finish}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2">
          <circle cx="8" cy="8" r="6.4" /><path d="m4.6 8 2.3 2.4 4.6-4.7" />
        </svg>完成</button>
        <output className="sr-only">{Math.round(scene.frame.width * image.width / scene.image.width)} × {Math.round(scene.frame.height * image.height / scene.image.height)} px</output>
        {menu && <div className="wb-crop-options wb-float" role="menu" style={y + 312 > size.height
          ? { bottom: 48, maxHeight: Math.max(90, y - 18) } : { top: 48 }}>
          {(['custom', ...cropModes] as const).map(m => {
            const r = ratios[m] || 1
            return <button key={m} role="menuitem" onClick={() => choose(m)} aria-label={labels[m]} aria-current={mode === m}>
              <span><b style={{ width: Math.min(16, 16*r), height: Math.min(16, 16/r),
                borderStyle: m === 'custom' ? 'dashed' : 'solid', borderRadius: m === 'circle' ? '50%' : 2 }} /></span>
              {labels[m]}{m === mode && <BoardIcon name="check" />}
            </button>
          })}
        </div>}
      </div>
    </>}
  </dialog>
}
