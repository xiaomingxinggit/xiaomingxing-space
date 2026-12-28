import { expect, test } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { insertionStop, equalTrack, trackSegments } from '../src/canvas/tableGesture'

const table: CanvasNode = {
  id: 'grid', type: 'text', shape: 'table', x: 16, y: 51, rows: 3, cols: 4, width: 400, height: 180,
  text: '', rowHeights: [40, 60, 80], colWidths: [120, 80, 120, 80], merges: { '1,0': [1,2], '0,2': [2,1] },
}
test('在不等宽列之间移动时，分隔线定位按鼠标最近的边', () => {
  const stops = [0,120,200,320,400]
  expect([-15, 59, 60, 123, 162, 255, 720].map(x => insertionStop(stops, x))).toEqual([0,0,1,1,2,2,4])
})
test('只有真实存在的边线能被拖动，合并格内不残留遮挡文字的透明手柄', () => {
  expect(trackSegments(table,'col',1)).toEqual([[0,40],[100,180]])
  expect(trackSegments(table,'row',1)).toEqual([[0,200],[320,400]])
  expect(trackSegments(table,'row',3)).toEqual([[0,400]])
  expect(trackSegments({...table,merges:{'0,0':[3,4]}},'row',2)).toEqual([])
})
test('分隔线在屏幕上距离等高位置三像素以内对齐，缩放或拖动末尾也能提示', () => {
  expect(equalTrack(table,'row',1,11,2)).toEqual({ delta:10, peer:1 })
  expect(equalTrack(table,'row',1,13,2)).toBeUndefined()
  expect(equalTrack(table,'col',2,38,1)).toEqual({delta:40,peer:0})
  expect(equalTrack(table,'row',3,-18,1)).toEqual({delta:-20,peer:1})
  expect(equalTrack(table,'row',3,0,1)).toBeUndefined()
})
