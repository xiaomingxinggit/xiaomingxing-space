import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mindLayouts, type CanvasDocument, type CanvasNode, type MindLayout } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { branch, showDocument, toggleBranch } from '../src/canvas/boardCommands'
import { center } from '../src/canvas/boardModel'
import { changeMind, isAutoMind, mindPreset, mindSides, reflowMind } from '../src/canvas/mindLayout'
import { presetNode } from '../src/canvas/boardGesture'
import { MindOptions, MindPalette } from '../src/canvas/MindOptions'
import { BoardArt } from '../src/canvas/BoardArt'
import { descriptionArea, nodeStyle } from '../src/canvas/drawing'

const home = '项目/测试/主页.md'
function diagram(layout: MindLayout = 'mind-right'): CanvasDocument {
  return { spaceBoard: 1, nodes: [{ id: 'root', type: 'text', shape: 'mind', text: '',
    x: 100, y: 100, width: 104, height: 48, size: 16, layout, mindLine: 'rounded' }], edges: [] }
}

describe('可变方向的思维导图', () => {
  it('画板往返保留布局和分支方式，避免把导图属性写到普通节点上', () => {
    const doc = diagram()
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), home)).toEqual(doc)
    const badNode = (patch: object) => ({ ...doc, nodes: [{ ...doc.nodes[0], ...patch }] })
    expect(() => readCanvas(badNode({ shape: 'text', layout: undefined }), home)).toThrow()
    expect(() => readCanvas(badNode({ layout: 'tree-down' }), home)).toThrow()
    expect(() => readCanvas(badNode({ mindLine: 'straight' }), home)).toThrow()
  })

  it('按 Tab 插入空白主题并居中，回车插入同级后上下各移 26 像素', () => {
    const doc = diagram()
    const first = branch(doc, doc.nodes[0], 'child')
    expect(first.nodes[1]).toMatchObject({ x: 264, y: 110, width: 72, height: 28, text: '', size: 14,
      shape: 'mind', stroke: 0, fill: 'transparent', bold: false })
    expect(first.edges[0]).toMatchObject({ fromSide: 'right', toSide: 'left', mind: true, line: 'rounded',
      stroke: 2, color: '#5281ee', toEnd: 'none' })
    const two = branch(first, first.nodes[1], 'sibling')
    expect(two.nodes).toMatchObject([{ x: 100, y: 100 }, { x: 264, y: 84 }, { x: 264, y: 136 }])
    const three = branch(two, two.nodes[2], 'child')
    expect(three.nodes[3]).toMatchObject({ x: 396, y: 136 })
    expect(readCanvas(JSON.parse(JSON.stringify(three)), home)).toEqual(three)
  })

  it('左右镜像的边缘相隔 60，双向导图可选侧，新增的同级主题跟随原分支', () => {
    const left = diagram('mind-left')
    const mirrored = branch(left, left.nodes[0], 'child')
    expect(mirrored.nodes[1]).toMatchObject({ x: -32, y: 110 })
    expect(mirrored.edges[0]).toMatchObject({ fromSide: 'left', toSide: 'right' })
    let both = diagram('mind-both')
    both = branch(both, both.nodes[0], 'child', 'left')
    both = branch(both, both.nodes[0], 'child', 'right')
    both = branch(both, both.nodes[1], 'sibling')
    both = branch(both, both.nodes[3], 'child')
    expect(both.nodes.slice(1)).toMatchObject([
      { x: -32, y: 84 }, { x: 264, y: 110 }, { x: -32, y: 136 }, { x: -164, y: 136 },
    ])
  })

  it.each(['mind-right', 'mind-left'] as const)('%s 的根两侧都可添加，指定反向后不改变默认 Tab 朝向', layout => {
    let doc = diagram(layout)
    const defaultSide = layout === 'mind-right' ? 'right' : 'left'
    const reverse = defaultSide === 'right' ? 'left' : 'right'
    expect(mindSides(doc, doc.nodes[0])).toEqual([defaultSide, reverse])
    doc = branch(doc, doc.nodes[0], 'child', reverse)
    expect(doc.edges[0].fromSide).toBe(reverse)
    expect(mindSides(doc, doc.nodes[0])).toEqual([defaultSide, reverse])
    expect(mindSides(doc, doc.nodes[1])).toEqual([reverse])
    doc = branch(doc, doc.nodes[1], 'child')
    doc = branch(doc, doc.nodes[0], 'child')
    doc = branch(doc, doc.nodes[0], 'child')
    expect(doc.edges.map(e => e.fromSide)).toEqual([reverse, reverse, defaultSide, defaultSide])
    const other = changeMind(doc, doc.nodes[1].id, { layout: 'mind-down' })
    const converted = changeMind(other, doc.nodes[0].id, { layout })
    expect(converted.edges.every(e => e.fromSide === defaultSide)).toBe(true)
  })

  it('垂直导图居中排列，每个分支保留完整子树的横向宽度', () => {
    let doc = diagram('mind-down')
    for (const parent of [0, 0, 1, 1, 1]) doc = branch(doc, doc.nodes[parent], 'child')
    const [root, a, b, d, e, f] = doc.nodes
    expect(a.y).toBeGreaterThan(root.y + root.height)
    expect([a.y, d.y, f.y]).toEqual([b.y, e.y, e.y])
    expect(center(a).x).toBe(center(e).x)
    expect(b.x).toBeGreaterThan(f.x + f.width)
    expect((d.x + b.x + b.width) / 2).toBe(center(root).x)
    expect(doc.edges.every(e => e.fromSide === 'bottom' && e.toSide === 'top')).toBe(true)
  })

  it('按子树完整高度预留间距，折叠只收回不可见的空间，往折叠主题插入会展开', () => {
    let doc = diagram()
    for (const parent of [0, 0, 1, 1, 1, 3]) doc = branch(doc, doc.nodes[parent], 'child')
    const [, a, b, , , last] = doc.nodes
    expect(b.y).toBe(last.y + last.height + 24)
    const folded = toggleBranch(doc, a)
    expect(showDocument(folded).nodes).toMatchObject([{ x: 100 }, { y: 84 }, { y: 136 }])
    expect(folded.nodes.slice(3)).toEqual(doc.nodes.slice(3))
    expect(branch(folded, folded.nodes[3], 'child')).toBe(folded)
    const opened = toggleBranch(folded, folded.nodes[1])
    expect(opened.nodes[2]).toEqual(b)
    const more = branch(folded, folded.nodes[1], 'child')
    expect(showDocument(more).nodes).toHaveLength(8)
    expect(more.nodes[2].y).toBeGreaterThan(b.y)
  })

  it('同级紧随当前主题插入，父主题替换原分支位置，仍连接原来的子树', () => {
    let doc = diagram('mind-left')
    for (const parent of [0, 0, 1]) doc = branch(doc, doc.nodes[parent], 'child')
    doc = branch(doc, doc.nodes[1], 'sibling')
    const [, a, b, c, inserted] = doc.nodes
    expect(inserted.y).toBeGreaterThan(a.y)
    expect(inserted.y).toBeLessThan(b.y)
    const withParent = branch(doc, a, 'parent')
    const parent = withParent.nodes.at(-1)!
    expect(parent).toMatchObject({ x: a.x, y: a.y, text: '' })
    expect(withParent.edges.find(e => e.toNode === a.id)).toMatchObject({ fromNode: parent.id })
    expect(withParent.edges.find(e => e.toNode === c.id)).toMatchObject({ fromNode: a.id })
    expect(withParent.nodes[1].x).toBeLessThan(parent.x)
    expect(withParent.nodes[0]).toEqual(doc.nodes[0])
  })

  it('不移动锁定节点、连线或组合成员，循环和多个父节点不会导致改写', () => {
    const base = diagram()
    const first = branch(base, base.nodes[0], 'child')
    const [root, child] = first.nodes
    const peer: CanvasNode = { ...child, id: 'peer', group: 'g', locked: true }
    const edge = first.edges[0]
    const blocked = [
      { ...first, nodes: [root, { ...child, locked: true }] },
      { ...first, nodes: [{ ...root, group: 'g' }, child, peer] },
      { ...first, edges: [{ ...edge, locked: true }] },
      { ...first, edges: [edge, { ...edge, id: 'cycle', fromNode: child.id, toNode: root.id }] },
      { ...first, nodes: [root, child, peer], edges: [edge, { ...edge, id: 'two', fromNode: peer.id }] },
    ]
    for (const doc of blocked) {
      expect(branch(doc, doc.nodes[0], 'child')).toBe(doc)
      expect(branch(doc, doc.nodes[1], 'parent')).toBe(doc)
      expect(toggleBranch(doc, doc.nodes[0])).toBe(doc)
      expect(reflowMind(doc)).toBe(doc)
    }
  })

  it('输入时主题宽度随字数伸缩，根的左上角不漂移，描述和多行正文各自留足高度', () => {
    const doc = diagram()
    const initial = branch(doc, doc.nodes[0], 'child')
    const typed = reflowMind({ ...initial, nodes: initial.nodes.map((node, i) => ({ ...node, text: i ? 'b' : 'a' })) })
    expect(typed.nodes[0]).toMatchObject({ x: 100, y: 100, width: 50, height: 48 })
    expect(typed.nodes[1]).toMatchObject({ x: 210, y: 110, width: 24, height: 28 })
    const [root, child] = typed.nodes
    if (root.type !== 'text' || child.type !== 'text') throw new Error('导图仅包含文字主题')
    const edited = reflowMind({ ...typed, nodes: [root, { ...child, text: '甲乙丙丁\n戊己', description: '描述' }] }, child.id)
    expect(edited.nodes[1].width).toBe(72)
    expect(edited.nodes[1].height).toBeGreaterThanOrEqual(68)
    expect(center(edited.nodes[1]).y).toBeCloseTo(124, 0)
    expect(reflowMind(edited)).toBe(edited)
    const long = reflowMind({ ...typed, nodes: [{ ...root, text: '世界'.repeat(400) }, child] })
    expect(long.nodes[0].height).toBeGreaterThan(100)
    expect(long.nodes[0].width).toBeLessThan(600)
    expect(readCanvas(long, home)).toEqual(long)
  })

  it('单字短标题的说明文字也能读全，移去说明后恢复紧凑宽度', () => {
    const base = diagram()
    const doc = branch(base, base.nodes[0], 'child')
    const [root, child] = doc.nodes
    if (child.type !== 'text') throw new Error('子主题应为文字节点')
    const notes = reflowMind({ ...doc, nodes: [root, { ...child, text: 'b', description: '试拍与选片' }] })
    expect(descriptionArea(notes.nodes[1]).width).toBeGreaterThanOrEqual(60)
    const cleared = reflowMind({ ...notes, nodes: [root, { ...notes.nodes[1], description: undefined }] })
    expect(cleared.nodes[1]).toMatchObject({ width: 24, height: 28 })
  })

  it('连续的长英文单词按词换行，每行只能容纳一个单词时保留所有行', () => {
    const base = diagram()
    const doc = branch(base, base.nodes[0], 'child')
    const [root, child] = doc.nodes
    if (child.type !== 'text') throw new Error('子主题应为文字节点')
    const text = Array(8).fill('W'.repeat(25)).join(' ')
    const next = reflowMind({ ...doc, nodes: [root, { ...child, text }] })
    expect(next.nodes[1].height).toBeGreaterThanOrEqual(157)
    expect(next.nodes[1].width).toBeLessThan(400)
  })

  it.each(['tree-right', 'tree-left', 'tree-both'] as const)('%s 从底部引出竖向树干，叶节点逐次下移', layout => {
    let doc = diagram(layout)
    for (const parent of [0, 0, 1]) doc = branch(doc, doc.nodes[parent], 'child')
    const [root, a, b, child] = doc.nodes
    const left = layout === 'tree-left'
    expect(a.y).toBeGreaterThan(root.y + root.height)
    expect(b.y).toBeGreaterThan(child.y + child.height)
    expect(center(a).x < center(root).x).toBe(left)
    expect(center(b).x < center(root).x).toBe(layout !== 'tree-right')
    expect(center(child).x < center(a).x).toBe(left)
    expect(doc.edges.every(e => e.fromSide === 'bottom')).toBe(true)
    expect(doc.edges[0].toSide).toBe(left ? 'right' : 'left')
  })

  it.each(['timeline-horizontal', 'timeline-vertical'] as const)('%s 各阶段分列轴线两侧，子节点向外展开', layout => {
    let doc = diagram(layout)
    for (const parent of [0, 0, 0, 1, 2]) doc = branch(doc, doc.nodes[parent], 'child')
    const horizontal = layout === 'timeline-horizontal'
    const along = horizontal ? 'x' : 'y', across = horizontal ? 'y' : 'x'
    const [root, a, b, c, first, second] = doc.nodes.map(center)
    expect(a[along]).toBeGreaterThan(root[along])
    expect(b[along]).toBeGreaterThan(a[along])
    expect(c[along]).toBeGreaterThan(b[along])
    expect(Math.sign(a[across] - root[across])).toBe(-Math.sign(b[across] - root[across]))
    expect(Math.abs(first[across] - root[across])).toBeGreaterThan(Math.abs(a[across] - root[across]))
    expect(Math.abs(second[across] - root[across])).toBeGreaterThan(Math.abs(b[across] - root[across]))
    expect(doc.edges.slice(0, 3).every(e => e.fromSide === (horizontal ? 'right' : 'bottom'))).toBe(true)
  })

  it.each(mindLayouts)('%s 对多级分支及不同长度的文字重排后不覆盖，重复排版保持稳定', layout => {
    let doc = diagram(layout)
    for (const parent of [0, 0, 1, 1, 2, 5, 5, 4, 4, 0, 2, 2, 3, 10]) doc = branch(doc, doc.nodes[parent], 'child')
    doc = reflowMind({ ...doc, nodes: doc.nodes.map((node, i) => ({ ...node,
      text: '想法'.repeat((i * 7) % 16) + (i % 3 ? '' : '\n第二行') })) })
    for (const [i, a] of doc.nodes.entries()) {
      for (const b of doc.nodes.slice(i + 1)) {
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true)
      }
    }
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), home)).toEqual(doc)
    expect(reflowMind(doc)).toBe(doc)
  })

  it('默认预设按指针位置插入，正文不写入占位文案，单个主题也能先设置分支样式', () => {
    const node = presetNode(mindPreset(), { x: 100, y: 100 })!
    expect(node).toMatchObject({ x: 100, y: 100, width: 104, height: 48, fill: '#5281ee', ink: '#ffffff',
      size: 16, bold: true, align: 'center', text: '', layout: 'mind-right' })
    expect(isAutoMind(node)).toBe(true)
    const next = changeMind({ spaceBoard: 1, nodes: [node], edges: [] }, node.id, { mindLine: 'curve' })
    const doc = branch(readCanvas(JSON.parse(JSON.stringify(next)), home), node, 'child')
    expect(doc.edges[0]).toMatchObject({ line: 'curve', fromSide: 'right' })
    expect(mindSides(doc, doc.nodes[1])).toEqual(['right'])
  })

  it('透明子主题默认采用画布文字色，跟随深色主题，手动指定的字色保持不变', () => {
    const root = presetNode(mindPreset(), { x: 0, y: 0 })!
    const doc = branch({ spaceBoard: 1, nodes: [root], edges: [] }, root, 'child')
    const child = doc.nodes[1]
    expect(nodeStyle(child).ink.toLowerCase()).toBe('#1f2329')
    const render = (node: CanvasNode) => renderToStaticMarkup(createElement(BoardArt, {
      doc: { ...doc, nodes: [root, node] }, assets: new Map(), selection: [],
    }))
    expect(render(child)).toContain('data-unfilled="true"')
    expect(render({ ...child, ink: '#5588aa' })).not.toContain('data-unfilled="true"')
  })

  it('折叠中的后代不消耗空间，重新展开前也不会改写宽高和位置', () => {
    let doc = diagram()
    for (const parent of [0, 1]) doc = branch(doc, doc.nodes[parent], 'child')
    const [root, a, b] = doc.nodes
    const hidden = { ...b, x: -123, y: 234, width: 136, height: 82 }
    const folded = { ...doc, nodes: [root, { ...a, collapsed: true }, hidden] }
    const more = branch(folded, root, 'child')
    expect(more.nodes[2]).toBe(hidden)
    const expanded = toggleBranch(more, more.nodes[1])
    expect(expanded.nodes[2]).toMatchObject({ x: 396, y: 84, width: 72, height: 28 })
  })

  it.each(['tree', 'timeline', 'mind'] as const)('旧 %s 布局增添分支时沿用手动选择的分支线型', layout => {
    const node: CanvasNode = { id: 'old', type: 'text', shape: 'mind', text: '根主题', x: 0, y: 0,
      width: 160, height: 70, layout }
    const doc = changeMind({ spaceBoard: 1, nodes: [node], edges: [] }, node.id, { mindLine: 'rounded' })
    const first = branch(doc, doc.nodes[0], 'child')
    const second = branch(first, first.nodes[1], 'child')
    expect(second.edges.map(e => e.line)).toEqual(['rounded', 'rounded'])
    expect(second.nodes.every(n => n.mindLine === 'rounded')).toBe(true)
    expect(reflowMind(second)).toBe(second)
  })

  it('从任意主题更改布局，重算整棵树并保留原点、分支文字和普通连线', () => {
    let doc = diagram('mind-right')
    for (const parent of [0, 0, 1]) doc = branch(doc, doc.nodes[parent], 'child')
    const [root, first, second, last] = doc.nodes
    const external: CanvasNode = { ...root, id: 'another', x: 500 }
    const link = { id: 'shape-link', fromNode: external.id, toNode: last.id }
    doc.nodes.push(external)
    doc.edges.push(link)
    doc.edges[1] = { ...doc.edges[1], label: '说明', color: '#44aacc', control: { x: 700, y: 10 } }
    const changed = changeMind(doc, first.id, { layout: 'mind-both', mindLine: 'curve' })
    expect(changed.nodes.slice(0, 3)).toMatchObject([{ x: 100, y: 100 }, { x: 264 }, { x: -32 }])
    expect(changed.nodes[3].x).toBeGreaterThan(changed.nodes[1].x)
    expect(changed.nodes[4]).toBe(external)
    expect(changed.edges[3]).toBe(link)
    expect(changed.edges[1]).toMatchObject({ line: 'curve', label: '说明', color: '#44aacc' })
    expect(changed.edges[1].control).toBeUndefined()
    expect(changed.nodes.slice(0, 4).every(n => n.layout === 'mind-both')).toBe(true)
    expect(mindSides(changed, changed.nodes[0])).toEqual(['right', 'left'])
    expect(mindSides(changed, changed.nodes[2])).toEqual(['left'])
    expect(changeMind(changed, second.id, { layout: 'mind-both' })).toBe(changed)
    const child = branch(changed, changed.nodes[2], 'child')
    expect(child.nodes.at(-1)!.x).toBeLessThan(-32)
    expect(child.edges.at(-1)).toMatchObject({ line: 'curve' })
    const locked = { ...child, nodes: child.nodes.map(n => n.id === first.id ? { ...n, locked: true } : n) }
    expect(changeMind(locked, root.id, { layout: 'mind-down' })).toBe(locked)
  })

  it('旧图默认沿用原位置，手动改线条也不重排，只有明确选择新布局才启用自动排版', () => {
    const legacy: CanvasNode = { id: 'old', type: 'text', shape: 'mind', text: '旧主题', layout: 'tree',
      x: 340, y: 42, width: 200, height: 93, fill: '#fecc22' }
    const doc = branch({ spaceBoard: 1, nodes: [legacy], edges: [] }, legacy, 'child')
    expect(reflowMind(doc)).toBe(doc)
    const styled = changeMind(doc, legacy.id, { mindLine: 'curve' })
    expect(styled.edges[0].line).toBe('curve')
    expect(styled.nodes[0]).toMatchObject(legacy)
    expect(isAutoMind(styled.nodes[1])).toBe(false)
    const next = changeMind(styled, legacy.id, { layout: 'mind-left' })
    expect(next.nodes[0]).toMatchObject({ x: 340, y: 42, text: '旧主题', fill: '#fecc22' })
    expect(next.nodes[1].x).toBeLessThan(340)
    expect(next.edges[0]).toMatchObject({ line: 'curve', fromSide: 'left', toSide: 'right' })
    expect(mindSides(next, next.nodes[0])).toEqual(['left', 'right'])
  })

  it('所有九种预设都能通过名称定位，工具栏分别标记当前布局和分支线型', () => {
    const palette = renderToStaticMarkup(createElement(MindPalette, {
      bind: name => ({ 'aria-label': name }), active: 'tree-both',
    }))
    expect(palette.match(/<button /g)).toHaveLength(9)
    expect(palette).toContain('aria-label="向左思维导图"')
    expect(palette).toContain('aria-label="纵向时间线"')
    expect(palette.match(/aria-pressed="true"/g)).toHaveLength(1)
    const node = presetNode(mindPreset('tree-both'), { x: 0, y: 0 })!
    const menu = renderToStaticMarkup(createElement(MindOptions, { node, change: () => {} }))
    const selected = menu.match(/<button [^>]*aria-pressed="true"[^>]*>/g) ?? []
    expect(selected).toHaveLength(2)
    expect(selected[0]).toContain('双向树状图')
    expect(selected[1]).toContain('圆角折线')
  })
})
