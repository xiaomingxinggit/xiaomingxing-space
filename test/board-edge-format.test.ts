import { expect, test } from 'vitest'
import type { CanvasDocument } from '../shared/board-types'
import { copyAppearance, pasteAppearance } from '../src/canvas/boardShortcuts'
import { replaceText } from '../src/canvas/boardFind'
import { applyEditing, editingFor } from '../src/canvas/BoardEditor'
import { createNode } from '../src/canvas/boardModel'

const doc: CanvasDocument = {
  spaceBoard: 1, nodes: ['a','b','c'].map((id,i)=>({...createNode('rect',{x:i*200,y:0}),id})),
  edges: [
    {id:'one', fromNode:'a',toNode:'b', label:'详情',href:'https://example.com/a',labelAlong:true,
      strike:true,underline:true,align:'right',labelAt:0.3},
    {id:'two', fromNode:'b',toNode:'c',label:'示例',labelAt:0.9,href:'https://example.org'},
  ],
}
test('样式刷传递连线说明格式，不带走内容、链接和具体位置', ()=>{
  const next = pasteAppearance(doc,['two'],copyAppearance(doc.edges[0]))
  expect(next.edges[1]).toMatchObject({label:'示例',labelAt:0.9,href:'https://example.org',
    align:'right',labelAlong:true,strike:true,underline:true})
})
test('查找替换清空说明后不把旧链接继承给下次输入，部分替换仍保留',()=>{
  expect(replaceText(doc,'详情','').edges[0].href).toBeUndefined()
  expect(replaceText(doc,'情','细').edges[0].href).toBe(doc.edges[0].href)
})

test('打开已有说明保留首尾空格和空行，只输入空白时清除链接',()=>{
  const old = { ...doc,edges:[{...doc.edges[0],label:'  继续  \n'}] }
  const editor = editingFor(old,'one')
  expect(applyEditing(editor,old)).toBe(old)
  expect(applyEditing({...editor,value:'  \n'},old).edges[0].href).toBeUndefined()
})
