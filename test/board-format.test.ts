import { describe, expect, it } from 'vitest'
import { formatPosition } from '../src/canvas/boardGeometry'

const viewport = { x: 1440, y: 900 }
const toolbar = { width: 530, height: 44 }
const box = { x: 650, y: 418, width: 140, height: 64 }
const above = { x: 476, y: 330, width: 120, height: 54 }
const below = { ...above, y: 516 }

describe('画板选区浮动编辑条', () => {
  it('优先靠近选区，不遮住其上方和下方的导图主题', () => {
    const empty = formatPosition(box, [], toolbar, viewport)
    expect(empty.x).toBe(720)
    expect(empty.y + toolbar.height).toBeLessThan(box.y)
    expect(empty.y).toBeGreaterThan(320)
    const busy = formatPosition(box, [above, below], toolbar, viewport)
    expect(busy.y + toolbar.height).toBeLessThan(above.y)
    expect(busy.y).toBeGreaterThan(240)
    expect(formatPosition(box, [below, above], toolbar, viewport)).toEqual(busy)
  })

  it('桌面多选在上半屏仍优先贴近选区上沿，空间不足时避让', () => {
    const selected = { ...box, y: 250 }
    const size = { ...toolbar, height: 40, multi: true }
    const pos = formatPosition(selected, [], size, viewport)
    expect(selected.y - pos.y - size.height).toBe(17)
    expect(formatPosition(selected, [{ ...above, y: 185 }], size, viewport).y).toBeGreaterThan(314)
  })

  it('上方紧凑时尽量就近移到下方，越过页面边缘时停在可见区域', () => {
    const pos = formatPosition(box, [above], toolbar, viewport)
    expect(pos.y).toBeGreaterThan(box.y + box.height + 23)
    const right = formatPosition({ ...box, x: 1410, y: 40 }, [], toolbar, viewport)
    expect(right.x + toolbar.width / 2).toBeLessThan(1440)
    expect(right.y).toBeGreaterThan(104)
    const left = formatPosition({ ...box, x: -70, y: 820 }, [], toolbar, viewport)
    expect(left.x - toolbar.width / 2).toBeGreaterThan(74)
    expect(left.y + toolbar.height).toBeLessThan(820)
  })

  it('手机上避开顶部选区和底部缩放条，完全占满时仍能操作', () => {
    const screen = { x: 390, y: 844 }
    const size = { width: 365, height: 44 }
    const pos = formatPosition({ x: 78, y: 62, width: 100, height: 61 }, [], size, screen)
    expect(pos.x).toBe(195)
    expect(pos.y).toBeGreaterThan(123)
    expect(pos.y + size.height).toBeLessThan(780)
    const huge = formatPosition({ x: 0, y: 0, width: 5000, height: 5000 }, [], size, screen)
    expect(huge.y).toBeGreaterThanOrEqual(60)
    expect(huge.y + size.height).toBeLessThan(780)
  })
})
