import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Point } from '../../shared/board-types'

export function AtPoint({ point, children, name, className, toolbar, anchorY }: {
  point: Point; children: ReactNode; name: string; className?: string; toolbar?: boolean; anchorY?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    function place() {
      el.style.left = Math.max(8, Math.min(point.x, innerWidth - el.offsetWidth - 8)) + 'px'
      const y = point.y + el.offsetHeight > innerHeight - 8 && anchorY !== undefined && anchorY >= el.offsetHeight + 8
        ? anchorY - el.offsetHeight : point.y
      el.style.top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(el)
    window.addEventListener('resize', place)
    return () => { observer.disconnect(); window.removeEventListener('resize', place) }
  }, [point.x, point.y, anchorY])
  return <div ref={ref} role={toolbar ? 'toolbar' : 'menu'} data-popup="" aria-label={name}
    onContextMenu={e => e.preventDefault()} className={'wb-float wb-at ' + (className ?? '')}>{children}</div>
}
