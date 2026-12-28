import { describe, expect, it } from 'vitest'
import { cellTextBox, condensedTitle } from '../src/canvas/cellTextBox'
import { copyTableSlice, pasteTableSlice, tableTextNode } from '../src/canvas/boardTable'
import { formatEditing } from '../src/canvas/editingStyle'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'

const box = { x: 22, y: 36, width: 240, height: 64 }
const node: CanvasNode = { id:'t', type:'text', shape:'table', width:480, height:128, rows:2, cols:2,
  x:0, y:0, size:14, vertical:'top', align:'left', text:'一\t二\n三\tABC' }
const doc: CanvasDocument = { spaceBoard:1, nodes:[node], edges:[] }

describe('单元格文字与导出共用局部坐标',()=>{
  it('默认内边距 8，旋转后文字框仍居中，狭窄格保留可见内容',()=>{
    const text = tableTextNode(node,'1,1')
    expect(cellTextBox(text,box)).toEqual({x:8,y:8,width:224,height:48})
    expect(cellTextBox({...text,textAngle:270},box)).toEqual({x:96,y:-80,width:48,height:224})
    expect(cellTextBox(text,{width:12,height:8})).toEqual({x:3,y:2,width:6,height:4})
  })
  it('局部样式针对编辑中的格子，不偏移到表格字符串开头',()=>{
    const next = formatEditing(doc,node,{from:1,to:3},{bold:true},'1,1')
    expect(next.nodes[0].cellStyles).toEqual({'1,1':{runs:[{from:1,to:3,bold:true}]}})
    expect(tableTextNode(next.nodes[0],'0,0').bold).toBeFalsy()
  })
  it('长标题只在完整字形后省略，短标题保持原样',()=>{
    const measure = (s:string)=>Array.from(s).length
    expect(condensedTitle('一👋🏽中文',4,measure)).toEqual('一👋🏽…')
    expect(condensedTitle('一👋🏽中文',3,measure)).toEqual('一…')
    expect(condensedTitle('一👋🏽中文',5,measure)).toEqual('一👋🏽中文')
  })
})

it.each([true,false])('整列粘贴保留源表正文隐式对齐，源表头为 %s',headerRow=>{
  const original:CanvasNode={...node,cols:1,text:'head\nbody',align:undefined,headerRow}
  const destination:CanvasNode={...original,text:'',headerRow:!headerRow}
  const next = pasteTableSlice(destination,'0,0',copyTableSlice(original,'0,0:1,0'))
  expect(tableTextNode(next,'1,0').text).toBe('body')
  expect(tableTextNode(next,'1,0').align).toBe(tableTextNode(original,'1,0').align)
})
