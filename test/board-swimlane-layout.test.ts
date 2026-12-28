import { expect, test } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { expandSelection } from '../src/canvas/boardCommands'
import { center, createNode, frameContents, moveSelection } from '../src/canvas/boardModel'
import { boxSelection, scaleSelection } from '../src/canvas/boardGeometry'
import { hit } from '../src/canvas/boardGesture'
import { updateSwimlane } from '../src/canvas/swimlane'

const lane: CanvasNode = { ...createNode('table',{x:300,y:300}), id:'lane', swimlane:'vertical',
  x:0,y:0,width:600,height:600,rows:3,cols:2,rowHeights:[50,50,500],merges:{'0,0':[1,2]} }
const shape = (id:string,x:number,y:number) => ({...createNode('rect',{x,y}),id,width:80,height:40,x:x-40,y:y-20})
const a = shape('a',150,200)
const b = shape('b',450,250)
const lock = {...shape('lock',150,450),locked:true}
const partial = shape('partial',20,220)
const doc: CanvasDocument = {spaceBoard:1,nodes:[a,b,lock,partial,lane],edges:[
  {id:'ab',fromNode:'a',toNode:'b',line:'elbow',control:{x:220,y:220}}]}

test('拖动泳道整体携带内部内容，跨边界图形和锁定对象留在原地，连线优先命中内容', () => {
  expect(hit(doc,center(a))?.id).toBe('a')
  expect(boxSelection(doc,{x:80,y:140,width:120,height:120},false)).toEqual(['a'])
  const ids = expandSelection(doc,['lane'],true)
  expect(ids).toContain('a')
  expect(ids).not.toContain('partial')
  const next = moveSelection(doc,ids,{x:60,y:90})
  expect(next.nodes.map(n=>n.x)).toEqual([170,470,110,-20,60])
  expect(next.edges[0].control).toEqual({x:280,y:310})
  expect(frameContents(doc.nodes.map(n=>n===lane?{...lane,angle:45}:n),['lane'])).toContain('a')
})
test('拉伸泳道时内部图形与折点同步缩放，保持为一次可撤销修改', () => {
  const next = scaleSelection(doc,['lane'],lane,{x:0,y:0,width:900,height:1200})
  expect(next.nodes[0]).toMatchObject({x:165,y:360,width:120,height:80})
  expect(next.nodes[1]).toMatchObject({x:615,y:460,width:120,height:80})
  expect(next.nodes[2]).toEqual(lock)
  expect(next.nodes[3]).toEqual(partial)
  expect(next.edges[0].control).toEqual({x:330,y:440})
})
test('交换列、插入列及调整列宽时，内部元素保持格内的位置和比例', () => {
  const moved = updateSwimlane(doc,lane,{...lane},{axis:'col',order:[1,0]})
  expect(moved.nodes.map(n=>n.x)).toEqual([410,110,110,-20,0])
  expect(moved.edges[0].control).toEqual({x:520,y:220})
  const inserted = updateSwimlane(doc,lane,{...lane,width:900,cols:3},{axis:'col',order:[0,-1,1]})
  expect(inserted.nodes.map(n=>n.x)).toEqual([110,710,110,-20,0])
  const resized = updateSwimlane(doc,lane,{...lane,colWidths:[400,200]})
  expect(center(resized.nodes[0]).x).toBe(200.5)
  expect(center(resized.nodes[1]).x).toBe(500.5)
  expect(resized.nodes[0].width).toBe(107)
  expect(resized.nodes[2]).toEqual(lock)
  const one = updateSwimlane(doc,lane,{...lane,cols:1,width:300,merges:undefined},{axis:'col',order:[1]})
  expect(one.nodes).toHaveLength(doc.nodes.length)
  expect(center(one.nodes[0]).x).toBeGreaterThanOrEqual(300)
  expect(center(one.nodes[1]).x).toBe(150)
  expect(doc.nodes[0].x).toBe(110)
})
