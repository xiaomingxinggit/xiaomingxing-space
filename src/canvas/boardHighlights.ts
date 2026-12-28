import type { BoardMatch } from './boardFind'

function textElement(element: HTMLElement, hit: BoardMatch) {
  if (hit.field === 'label') return element
  if (hit.field === 'file') return element.querySelector('.wb-attachment strong, .wb-video span')
  if (hit.field === 'description') return element.querySelector('.wb-description-text')
  if (hit.field === 'tableTitle') return element.querySelector('[data-table-title]')
  if (hit.cell) return element.querySelector('[data-cell="' + hit.cell + '"] > span')
  return element.querySelector('.wb-node-text, .wb-frame-title')
}

// 富文本中的一个命中可能横跨几个 span。按命中顺序前进，避免每个位置都从头遍历。
function textRanges(element: Element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text | null, offset = 0
  function point(index: number, end = false) {
    while (node) {
      const local = index - offset
      if (local < node.length || (end && local === node.length)) return { node, local }
      offset += node.length
      node = walker.nextNode() as Text | null
    }
  }
  const frame = element.hasAttribute('data-frame-title')
  return (hit: BoardMatch) => {
    if (!node) return
    // 分区标题会隐藏首尾空白，并将连续换行折成一个空格。
    const index = frame ? hit.text.slice(0, hit.from).replace(/[\r\n\t]+/g, ' ').trimStart().length : hit.displayFrom
    const start = point(index), end = point(index + hit.to - hit.from, true)
    if (!start || !end) return
    const range = new Range()
    range.setStart(start.node, start.local)
    range.setEnd(end.node, end.local)
    if (!frame || range.toString() === hit.text.slice(hit.from, hit.to)) return range
  }
}

type Pan = (dx: number, dy: number) => void

// 画板平移无法显示被单元格或标题自身裁切的文字。只临时滚动当前命中的文字容器。
function revealTableMatch(range: Range) {
  const element = range.startContainer.parentElement?.closest<HTMLElement>('[data-cell] > span, [data-table-title]')
  if (!element) return
  if (element.scrollHeight <= element.clientHeight && element.scrollWidth <= element.clientWidth) return
  const text = range.getBoundingClientRect()
  if (!text.width || !text.height) return
  const box = element.getBoundingClientRect()
  // 用两个中心点的差逆向抵消缩放、旋转、翻转。向量的 w 为零，不叠加画布平移。
  const transform = new DOMMatrix()
  for (let part: HTMLElement | null = element; part; part = part.parentElement) {
    const css = getComputedStyle(part).transform
    if (css !== 'none') transform.preMultiplySelf(new DOMMatrix(css))
    if (part.classList.contains('wb-plane')) break
  }
  const point = transform.inverse().transformPoint({
    x: (text.left + text.right - box.left - box.right) / 2, y: (text.top + text.bottom - box.top - box.bottom) / 2, w: 0,
  })
  const { scrollTop, scrollLeft } = element
  element.scrollTop += point.y
  element.scrollLeft += point.x
  return () => { element.scrollTop = scrollTop; element.scrollLeft = scrollLeft }
}

function revealText(range: Range, panel: Element, board: Element, pan: Pan) {
  const text = range.getBoundingClientRect()
  if (!text.width || !text.height) return
  const menu = panel.getBoundingClientRect()
  const rail = board.querySelector('.wb-palette-rail')?.getBoundingClientRect()
  const left = (rail?.right ?? 0) + 12
  const top = text.right > menu.left && text.left < menu.right ? menu.bottom + 12 : menu.top
  const dx = text.left < left ? left - text.left : Math.min(0, innerWidth - 12 - text.right)
  const dy = text.top < top ? top - text.top : Math.min(0, innerHeight - 76 - text.bottom)
  if (dx || dy) pan(dx, dy)
}

export function highlightMatches(panel: Element, matches: BoardMatch[], current: number, pan: Pan) {
  const board = panel.closest('.whiteboard')
  if (!board || !globalThis.CSS?.highlights || !globalThis.Highlight) return
  const elements = new Map<string, HTMLElement>()
  for (const el of board.querySelectorAll<HTMLElement>('.wb-plane .wb-node, .wb-plane .wb-line-label')) {
    elements.set(el.dataset.node ?? el.dataset.edge!, el)
  }
  const active = new Highlight(), others = new Highlight()
  let previous: BoardMatch | undefined, ranges: ReturnType<typeof textRanges> | undefined
  let restore: (() => void) | undefined
  for (const [i, hit] of matches.entries()) {
    if (hit.id !== previous?.id || hit.field !== previous.field || hit.cell !== previous.cell) {
      const item = elements.get(hit.id)
      const content = item && textElement(item, hit)
      ranges = content ? textRanges(content) : undefined
    }
    previous = hit
    const range = ranges?.(hit)
    if (!range) continue
    if (i === current) {
      active.add(range)
      restore = revealTableMatch(range)
      revealText(range, panel, board, pan)
    } else others.add(range)
  }
  CSS.highlights.set('wb-match', others)
  CSS.highlights.set('wb-current', active)
  return () => {
    restore?.()
    CSS.highlights.delete('wb-match')
    CSS.highlights.delete('wb-current')
  }
}
