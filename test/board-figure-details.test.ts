import { describe, expect, it } from 'vitest'
import type { CanvasNode, Shape } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { presetNode } from '../src/canvas/boardGesture'
import { quickShape } from '../src/canvas/boardCommands'
import { convertFigure } from '../src/canvas/figurePaint'
import { scaleSelection } from '../src/canvas/boardGeometry'
import { nodePath, endpoint, textArea } from '../src/canvas/drawing'
import { routeCache } from '../src/canvas/routeCache'
import { figureDefaults } from '../src/canvas/shapes'

const create = (shape:Shape) => presetNode({tool:shape}, {x:20,y:30})!
const read = (node:CanvasNode, patch:object) => readCanvas({spaceBoard:1, nodes:[{...node,...patch}],edges:[]},'项目/项目主页.md').nodes[0]
const palettes: [string,string,Shape[]][] = [
  ['#E1EAFF','#4E83FD',['round','rect','swallowArrow','pentagonArrow']],
  ['#FEEAD2','#FFA53D',['diamond']],
  ['#D9F5D6','#62D256',['cylinder','parallelogram']],
  ['#FDE2E2','#F76964',['trapezoid','rightTriangle','triangle']],
  ['#ECE2FE','#935AF6',['cloudCallout','roundCallout','star','pentagon','octagon']],
  ['#EFF0F1','#BBBFC4',['capsule','ellipse','hexagon','leftArrow','rightArrow','doubleArrow','cloud','plus','cube']],
  ['transparent','#000000',['leftBrace','rightBrace']],
]
describe('常用图形',()=>{
  it('拖动后刷新轮廓、正文、两侧连线和跨线缓存', () => {
    const a = { ...create('trapezoid'), id: 'a', width: 120, height: 80, adjust: { x: 0, y: .25 } }
    const b = { ...create('rect'), id: 'b', x: 270 }
    const changed = { ...a, adjust: { x: .375, y: .25 } }
    expect(nodePath(a)).not.toBe(nodePath(changed))
    expect(textArea(changed).width).toBeLessThan(textArea(a).width)
    expect(endpoint(a, 'right')).toEqual({ x: 140, y: 70 })
    expect(endpoint(changed, 'right')).toEqual({ x: 110, y: 70 })
    expect(endpoint(changed, 'left')).toEqual({ x: 50, y: 70 })
    const line = { id: 'line', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', jump: true } as const
    const routes = routeCache()
    const path = (node: CanvasNode) => routes([line, { ...line, id: 'other' }], new Map<string, CanvasNode>([['a', node], ['b', b]]))?.get('line')?.path
    expect(path(a)).not.toBe(path(changed))
    for (const shape of ['cloudCallout', 'roundCallout'] as const) {
      const n = { ...a, shape, adjust: { x: .2, y: 2 } }
      expect(endpoint(n, 'bottom').y).toBe(n.y + n.height)
      expect(endpoint({ ...n, adjust: undefined }, 'bottom').y).toBeLessThan(n.y + n.height)
    }
  })
  it('放大极长尖角时保持文件可保存', () => {
    const node = { ...create('roundCallout'), width: 1000, adjust: { x: -10_000, y: .5 } }
    const resized = scaleSelection({ spaceBoard: 1, nodes: [node], edges: [] }, [node.id], node, { ...node, width: 1083 }).nodes[0]
    expect(read(resized, {})).toEqual(resized)
    expect(resized.adjust!.x * resized.width).toBeCloseTo(-10_000_000)
  })
  it('26 个入口和转换后的默认颜色一致，保留用户自己修改的通道',()=>{
    const star = create('star')
    expect(star).toMatchObject({width:104,height:100})
    for (const [fill,color,shapes] of palettes) for (const shape of shapes) {
      expect(figureDefaults(shape),shape).toMatchObject({fill,color})
      expect(convertFigure(star,shape),shape).toMatchObject({id:star.id,width:104,height:100,fill,color})
    }
    expect(convertFigure({...star, fill:'#123456',color:'#234567',stroke:5},'round')).toMatchObject({fill:'#123456',color:'#234567',stroke:5})
    expect(convertFigure({...star,color:'#234567'},'rect')).toMatchObject({color:'#234567',fill:'#E1EAFF'})
  })
  it('控制点仅允许出现在对应图形上，转换清除原控制点，快捷创建保留同形状的自定义坐标',()=>{
    const callout=create('roundCallout')
    const adjusted = {...callout,adjust:{x:-.5,y:2}}
    expect(read(adjusted,{})).toEqual(adjusted)
    expect(convertFigure(adjusted,'round').adjust).toBeUndefined()
    expect(convertFigure(adjusted,'cube').adjust).toEqual(create('cube').adjust)
    expect(quickShape({spaceBoard:1,nodes:[adjusted],edges:[]},adjusted,'right').nodes[1].adjust).toEqual(adjusted.adjust)
    for (const adjust of [null,[],{x:false,y:0},{x:0,y:Infinity},{x:0,y:2,other:1},{x:-10001,y:0}])
      expect(()=>read(callout,{adjust})).toThrow()
    for (const shape of ['rect','table','emoji','text','mind','round'] as const)
      expect(()=>read(create(shape),{adjust:{x:0,y:.25}})).toThrow()
    expect(()=>read(create('trapezoid'),{adjust:{x:.39,y:.25}})).toThrow()
    expect(()=>read(create('trapezoid'),{adjust:{x:.12,y:.3}})).toThrow()
    expect(()=>read(create('cube'),{adjust:{x:1.01,y:.23}})).toThrow()
    const legacy = {...create('roundCallout'),adjust:undefined}
    expect(read(legacy,{})).toEqual(legacy)
  })
})
