import { describe, expect, it } from 'vitest'
import type { CanvasEdge } from '../shared/board-types'
import { captionText } from '../src/canvas/captionStyle'
import { captionLayout } from '../src/canvas/edgeCaption'
import { measureRichRows, measureRichText, paintRichText } from '../src/canvas/richLayout'

const edge: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b', size: 14 }
const center = { x: 0, y: 0 }

// 在 224px 的说明正文区，每行能放 16 个 14px 等宽字。
function canvas() {
  const draws: { text: string; x: number; y: number; font: string }[] = []
  let measured = 0
  const ctx = {
    font: '',
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, fillRect() {},
    measureText(text: string) {
      measured += text.length
      return { width: text.length * Number(this.font.match(/(\d+)px/)?.[1]) }
    },
    fillText(text: string, x: number, y: number) { draws.push({ text, x, y, font: this.font }) },
  }
  const lines = () => Array.from(new Set(draws.map(d => d.y)), y => draws.filter(d => d.y === y).map(d => d.text).join(''))
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws, lines, measured: () => measured }
}

describe('连线说明的富文本换行', () => {
  it('保留每个连续空格，居中导出的首字和末字都在裁剪区内', () => {
    const { ctx, draws, lines } = canvas()
    const plain = { ...edge, label: 'A' + ' '.repeat(40) + 'B' }
    const rich = { ...plain, runs: [{ from: 0, to: 1, bold: true }] }
    const node = captionText(rich, 224, 60)
    const expected = ['A' + ' '.repeat(15), ' '.repeat(16), ' '.repeat(9) + 'B']
    const normal = captionLayout(plain, center, ctx)
    expect(normal.lines).toEqual(expected)
    expect.soft(captionLayout(rich, center, ctx).box.height).toBeCloseTo(normal.box.height)
    paintRichText(ctx, node)
    expect.soft(draws[0]).toMatchObject({ text: 'A', x: 0 })
    expect(lines()).toEqual(expected)
    const last = draws.at(-1)!
    expect(last.x + last.text.length * 14).toBe(182)
  })

  it.each([
    ['1234567890 hello!', 11, 13, ['1234567890 ', 'hello!']],
    ['1234567890 café! ', 12, 13, ['1234567890 ', 'café! ']],
    ['1234567890 hello，', 16, 17, ['1234567890 ', 'hello，']],
    ['1234567890 hello x', 13, 17, ['1234567890 ', 'hello x']],
  ] as const)('局部加粗不改变整词、标点与词后空格的断点 %s', (label, from, to, expected) => {
    const { ctx, lines } = canvas()
    const node = captionText({ ...edge, label, runs: [{ from, to, bold: true }] }, 224, 60)
    paintRichText(ctx, node)
    expect(lines()).toEqual(expected)
  })

  it('为跨样式的单词预留实际宽度，大号字只增加所在行的高度', () => {
    const { ctx, lines } = canvas()
    const node = captionText({ ...edge, label: '12345678 abcdef', runs: [{ from: 11, to: 13, size: 28 }] }, 224, 70)
    expect.soft(measureRichText(ctx, node, 224).height).toBeCloseTo(58.8)
    paintRichText(ctx, node)
    expect(lines()).toEqual(['12345678 ', 'abcdef'])
  })

  it('制表位从换行后的行首重算，列表标记只在手动换行后递增', () => {
    const { ctx, draws, lines } = canvas()
    const node = captionText({ ...edge, label: 'A\t\t\tB\r\nC', runs: [{ from: 0, to: 5, bold: true }] }, 224, 70)
    paintRichText(ctx, { ...node, list: 'number', align: 'left' })
    expect(lines()).toEqual(['1. A', 'B', '2. C'])
    expect(draws.find(d => d.text === 'B')).toMatchObject({ x: 112, font: expect.stringContaining('700') })
  })

  it('长段落检测到超出行数上限的第一行就停止，复用重复字素的宽度', () => {
    const { ctx, measured } = canvas()
    const node = captionText({ ...edge, label: 'A' + ' '.repeat(100_000) + 'B', runs: [{ from: 0, to: 1, bold: true }] })
    const result = measureRichRows(ctx, node, 224, 3)
    expect(result.count).toBe(4)
    expect(result.height).toBeCloseTo(78.4)
    expect(measured()).toBeLessThan(100)
  })

  it('超长单词按字素拆行，局部改色不改变相同字体的字距', () => {
    const { ctx, lines } = canvas()
    // 字宽 80，相邻字距缩短 7。首行只能放两个字，后续行每字占 73，恰好放三个。
    ctx.measureText = text => ({ width: text.length * 80 - Math.max(0, text.length - 1) * 7 }) as TextMetrics
    const node = captionText({ ...edge, size: 80, label: 'AB'.repeat(1024),
      runs: [{ from: 2, to: 4, ink: '#3370FF' }] }, 224, 224)
    expect.soft(measureRichRows(ctx, node, 224, 1000).count).toBe(683)
    paintRichText(ctx, node)
    expect(lines()).toEqual(['AB', 'ABA'])
  })
})
