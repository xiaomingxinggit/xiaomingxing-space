import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'

const check = (patch: object) => readCanvas({ spaceBoard: 1, edges: [], nodes: [{
  id: 'a', type: 'text', text: '', shape: 'table', rows: 4, cols: 3, width: 960, height: 440, x: 0, y: 0, ...patch,
}] }, '03_Projects/拍摄/项目主页.md')

describe('表格区域存储', () => {
  it('允许独立标题、泳道方向和多个不重叠合并区域', () => {
    const table = { tableTitle: '秋季安排', swimlane: 'vertical', merges: { '0,0': [2, 2], '0,2': [3, 1], '3,1': [1, 2] } }
    expect(check(table).nodes[0]).toMatchObject(table)
    expect(check({ swimlane: 'horizontal' }).nodes).toHaveLength(1)
  })
  it('只为剩下一条的泳道记录总标题，其他结构拒绝孤立的标题标记', () => {
    const horizontal = { swimlane:'horizontal', singleLaneTitle:true, rows:1 }
    const vertical = { swimlane:'vertical', singleLaneTitle:true, cols:1 }
    expect(check(horizontal).nodes[0]).toMatchObject(horizontal)
    expect(check(vertical).nodes[0]).toMatchObject(vertical)
    for (const patch of [{ singleLaneTitle:true }, { ...horizontal, rows:2 }, { ...vertical, singleLaneTitle:false },
      { ...vertical, rows:1 }, { ...horizontal, cols:1 }]) expect(() => check(patch)).toThrow()
  })
  it('拒绝越界、重叠、错误跨度、额外字段或非表格上的相关属性', () => {
    for (const merges of [null, [], { '1,1': [0, 2] }, { '0,1': [1, 1] }, { '0,2': [1, 2] }, { '0,0': [4, 3, 4] },
      { '03,0': [1, 2] }, { '0,2': '21' }, { '0,0': [2, 2], '1,1': [2, 2] }]) expect(() => check({ merges })).toThrow()
    for (const patch of [{ tableTitle: false }, { tableTitle: '\u0000' }, { tableTitle: 'a\nb' }, { swimlane: 'other' },
      { shape: 'text', rows: undefined, cols: undefined, tableTitle: '抬头' }]) expect(() => check(patch)).toThrow()
  })
})
