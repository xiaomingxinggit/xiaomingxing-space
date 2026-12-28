import { expect, test } from 'vitest'
import type { CanvasEdge } from '../shared/board-types'
import { createNode } from '../src/canvas/boardModel'
import { crossedEdges } from '../src/canvas/drawing'
import { routeCache } from '../src/canvas/routeCache'

const nodes = new Map([[0,90],[200,90],[100,0],[100,180]].map(([x,y],i)=>
  [String(i),{...createNode('anchor',{x,y}),id:String(i)}]))
const edges: CanvasEdge[] = [
  {id:'one',fromNode:'0',toNode:'1',jump:true,label:'流程'},
  {id:'two',fromNode:'2',toNode:'3'},
]
test('修改文字、样式或移动说明时保留跨线计算结果，只有文字的位置变化',()=>{
  const routes = routeCache()
  const first = routes(edges,nodes)!
  const typed = edges.map(edge=>({...edge,label:'调整中',size:32,color:'#556688'}))
  expect(routes(typed,nodes)).toBe(first)
  const moved = [{...typed[0],labelAt:0.7,labelOffset:10},typed[1]]
  const second = routes(moved,nodes)!
  expect(second.get('two')).toBe(first.get('two'))
  expect(second.get('one')!.path).toBe(first.get('one')!.path)
  expect(second.get('one')!.label).not.toEqual(first.get('one')!.label)
  expect(second).toEqual(crossedEdges(moved,nodes))
})
test('改交叉节点、端点、线宽、透明度或层序不会命中过期路径',()=>{
  const routes = routeCache()
  const original = routes(edges,nodes)!
  const next = new Map(nodes)
  next.set('2',{...nodes.get('2')!,x:139})
  expect(routes(edges,next)).toEqual(crossedEdges(edges,next))
  for (const change of [{opacity:0},{stroke:11},{line:'curve' as const},{toEnd:'diamond' as const},
    {control:{x:21,y:31}},{fromSide:'right' as const, gap:20},{jump:true}]) {
    const edited = [edges[0],{...edges[1],...change}]
    expect(routes(edited,nodes)).toEqual(crossedEdges(edited,nodes))
    expect(routes(edited.toReversed(),nodes)).toEqual(crossedEdges(edited.toReversed(),nodes))
    expect(routes(edges,nodes)).toEqual(original)
  }
  expect(routes([],nodes)).toBeUndefined()
})
