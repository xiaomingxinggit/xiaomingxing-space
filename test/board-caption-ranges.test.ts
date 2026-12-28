import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import type { CanvasDocument, CanvasEdge, TextRange } from '../shared/board-types'
import { connect } from '../src/canvas/boardGesture'
import { replaceText } from '../src/canvas/boardFind'
import { applyEditing, editingFor } from '../src/canvas/BoardEditor'
import { textFormat } from '../src/canvas/boardShortcuts'
import { captionLayout } from '../src/canvas/edgeCaption'

const home = '03_Projects/连线/项目主页.md'
const edge: CanvasEdge = { id:'line',fromNode:'a',toNode:'b',label:'abcd',
  runs:[{from:2,to:4,bold:true,size:32,href:'https://example.com/a'}] }
const doc = (patch: Partial<CanvasEdge> = {}): CanvasDocument => ({
  spaceBoard: 1, edges: [{...edge,...patch}],
  nodes:['a','b'].map((id,i)=>({id,x:i*200,y:10,type:'text',shape:'anchor',text:'',width:1,height:1})),
})
const selection = (from:number,to:number):TextRange=>({from,to})

describe('连线文字的选区格式', ()=>{
  it('允许原文内分段样式，拒绝不安全链接、重叠、截断代理对或无原文的区间',()=>{
    expect(readCanvas(doc(),home)).toEqual(doc())
    expect(readCanvas(doc({runs:undefined,href:'https://example.com'}),home).edges[0].href).toBe('https://example.com')
    for (const runs of [
      [{...selection(0,1),href:'javascript:1'}], [selection(1,5)],
      [selection(0,2),selection(1,3)], [{...selection(0,3),className:'no'}],
    ]) expect(()=>readCanvas(doc({runs}),home)).toThrow()
    expect(()=>readCanvas(doc({label:'😀ab',runs:[selection(1,3)]}),home)).toThrow()
    expect(()=>readCanvas(doc({label:undefined}),home)).toThrow()
  })
  it('输入或查找替换后，原文中的链接和加粗跟随文字，清空后删除格式', ()=>{
    const original = doc()
    const first = editingFor(original,'line')
    for (const next of [
      applyEditing({...first,value:'甲乙丙abcd'},original),
      replaceText(original,'ab','甲乙丙ab'),
    ]) {
      expect(next.edges[0].runs).toEqual([{...edge.runs![0],from:5,to:7}])
      expect(()=>readCanvas(next,home)).not.toThrow()
    }
    for (const next of [applyEditing({...first,value:''},original), replaceText(original,'abcd','')]) {
      expect(next.edges[0].runs).toBeUndefined()
      expect(next.edges[0].href).toBeUndefined()
    }
  })
  it('整段加粗不遗留反向片段，字号和链接不变',()=>{
    const next = textFormat(doc(),['line'],'bold').edges[0]
    expect(next.bold).toBe(true)
    expect(next.runs).toEqual([{...selection(2,4),size:32,href:'https://example.com/a'}])
  })
  it('导出的边界和拖拽热区含局部大号字高度和第二行',()=>{
    const ctx = {save(){},restore(){},font:'',measureText(t:string){return {width:t.length*8}}}
    const {box} = captionLayout({...edge,label:'abcd\nef'},{x:0,y:0},ctx as CanvasRenderingContext2D)
    expect(box.height).toBeCloseTo((32+14)*1.4+8)
    expect(box.width).toBe(48)
    expect(box.y).toBeCloseTo(-box.height/2)
  })
})

it('改接一个端点不改变交叉线的层序或说明样式',()=>{
  const start=doc()
  const next=connect({...start,edges:[...start.edges,{...edge,id:'cd'}]},{
    start:start.nodes[0],replace:start.edges[0],
  },{x:205,y:10})
  expect(next.edges.map(e=>e.id)).toEqual(['line','cd'])
  expect(next.edges[0].runs).toEqual(edge.runs)
  expect(next.edges[0].toNode).not.toBe('b')
})

it('编辑 Windows 说明前同步换行和格式区间，表情不会被截断',()=>{
  const original=doc({label:'甲\r\n😀乙',runs:[{from:3,to:5,bold:true}]})
  const state=editingFor(original,'line')
  expect(state.value).toBe('甲\n😀乙')
  expect(state.original.edges[0].runs).toEqual([{from:2,to:4,bold:true}])
  expect(()=>readCanvas(state.original,home)).not.toThrow()
})
