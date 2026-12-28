import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { CanvasDocument, Point } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import { BoardArt } from './BoardArt'
import { BoardIcon } from './BoardIcon'
import { bounds, center, clamp, zoomAt, type View } from './boardModel'
import { rotatedBox } from './boardGeometry'

const assets = new Map<string, Attachment>()
const selection: string[] = []
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))

function cursor(area: HTMLElement, event: { clientX: number; clientY: number }) {
  const rect = area.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

// 缩略图、主题示例和详情共用实际画板渲染器。视图只属于当前预览，插入时另建文档。
export function BoardPreview({ doc, interactive = false }: { doc: CanvasDocument; interactive?: boolean }) {
  const area = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const points = useRef(new Map<number, Point>())
  const box = useMemo(() => bounds(doc.nodes.map(rotatedBox))!, [doc])
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const fit = useRef(view)
  useLayoutEffect(() => {
    const element = area.current!
    const origin = center(box)
    const resize = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      // 横屏时缩放条占据明显高度，完整预览要避开它。
      const bottom = controls.current ? controls.current.offsetTop - 8 : height
      const zoom = Math.min(2, width * .9 / box.width, height * .86 / box.height,
        controls.current ? Math.max(1, bottom - 12) / box.height : Infinity)
      const y = Math.min(height / 2, bottom - box.height * zoom / 2)
      fit.current = { x: width / 2 - origin.x * zoom, y: y - origin.y * zoom, zoom }
      setView(fit.current)
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const at = cursor(element, event)
      const ratio = Math.exp(-clamp(event.deltaY * (event.ctrlKey ? .01 : .0018), -.4, .4))
      setView(v => zoomAt(v, at, v.zoom * ratio))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    if (interactive) element.addEventListener('wheel', wheel, { passive: false })
    return () => { observer.disconnect(); element.removeEventListener('wheel', wheel) }
  }, [box, interactive])

  function zoom(ratio: number) {
    const el = area.current!
    setView(v => zoomAt(v, { x: el.clientWidth / 2, y: el.clientHeight / 2 }, v.zoom * ratio))
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button > 1 || points.current.size >= 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    points.current.set(event.pointerId, cursor(event.currentTarget, event))
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const last = points.current.get(event.pointerId)
    if (!last) return
    const next = cursor(event.currentTarget, event)
    const other = [...points.current.values()].find(point => point !== last)
    points.current.set(event.pointerId, next)
    // 双指手势同时平移和缩放，始终把手指间的内容留在两指中心。
    const from = other ? middle(last, other) : last
    const to = other ? middle(next, other) : next
    const ratio = other ? distance(next, other) / distance(last, other) : 1
    setView(v => {
      const at = zoomAt(v, from, v.zoom * ratio)
      return { ...at, x: at.x + to.x - from.x, y: at.y + to.y - from.y }
    })
  }
  return <>
    <div ref={area} className="wb-gallery-art" aria-hidden={!interactive}
      role={interactive ? 'group' : undefined} aria-label={interactive ? '模板预览' : undefined}
      onPointerDown={interactive ? start : undefined} onPointerMove={interactive ? move : undefined}
      onLostPointerCapture={e => points.current.delete(e.pointerId)}>
      <div className="wb-plane" aria-hidden="true"
        style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.zoom + ')' }}>
        <BoardArt doc={doc} assets={assets} selection={selection} />
      </div>
    </div>
    {interactive && <div ref={controls} className="wb-gallery-zoom">
      <button aria-label="缩小预览" title="缩小预览" disabled={view.zoom <= .05} onClick={() => zoom(.8)}>
        <BoardIcon name="minus" />
      </button>
      <button aria-label="适应预览" title="适应预览" onClick={() => setView(fit.current)}>
        {Math.round(view.zoom * 100)}%
      </button>
      <button aria-label="放大预览" title="放大预览" disabled={view.zoom >= 5} onClick={() => zoom(1.25)}>
        <BoardIcon name="plus" />
      </button>
    </div>}
  </>
}
