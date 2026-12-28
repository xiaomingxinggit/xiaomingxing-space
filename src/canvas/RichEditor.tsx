import { useLayoutEffect, useRef, type CSSProperties, type FocusEventHandler, type KeyboardEventHandler } from 'react'
import type { CanvasNode, TextRange } from '../../shared/board-types'
import { mindText } from './mindWriting'
import { RichText } from './RichText'

export function editorRange(el: HTMLDivElement | HTMLTextAreaElement): TextRange | undefined {
  if (el instanceof HTMLTextAreaElement) return { from: el.selectionStart, to: el.selectionEnd }
  const selection = el.ownerDocument.getSelection()
  if (!selection?.rangeCount || !el.contains(selection.anchorNode) || !el.contains(selection.focusNode)) return
  const range = selection.getRangeAt(0)
  return offsets(el, range)
}

function offsets(el: HTMLDivElement, range: AbstractRange) {
  const left = el.ownerDocument.createRange()
  left.selectNodeContents(el)
  left.setEnd(range.startContainer, range.startOffset)
  const from = left.toString().length
  left.setEnd(range.endContainer, range.endOffset)
  return { from, to: range.collapsed ? from : left.toString().length }
}

function restoreRange(el: HTMLDivElement, { from, to }: TextRange) {
  const selection = el.ownerDocument.getSelection()
  if (!selection) return
  const range = el.ownerDocument.createRange()
  range.selectNodeContents(el)
  const walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let offset = 0, start = false
  while (walk.nextNode()) {
    const text = walk.currentNode as Text
    const end = offset + text.length
    if (!start && end >= from) { range.setStart(text, from - offset); start = true }
    if (end >= to) { range.setEnd(text, to - offset); break }
    offset = end
  }
  if (!start) range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

// 编辑域由浏览器维护。只从 React 渲染的文本节点重建格式，不解析用户粘贴的 HTML。
export function RichEditor({ node, caption, style, range, composing, onText, onRange, onBlur, onKeyDown, paste }: {
  node: CanvasNode; caption?: boolean; style: CSSProperties; range?: TextRange; composing?: boolean
  paste: (text: string, range: TextRange) => boolean
  onText: (text: string, composing: boolean, edit?: TextRange) => void; onRange: (range?: TextRange) => void
  onBlur: FocusEventHandler<HTMLDivElement>; onKeyDown: KeyboardEventHandler<HTMLDivElement>
}) {
  const source = useRef<HTMLSpanElement>(null)
  const edit = useRef<HTMLDivElement>(null)
  const caret = useRef<TextRange | undefined>(range)
  const last = useRef<CanvasNode | undefined>(undefined)
  const replacing = useRef<TextRange | undefined>(undefined)
  useLayoutEffect(() => {
    const el = edit.current!
    // 浏览器提供按退格、Delete 或输入法替换的真实区间，避免在重复文字中猜错发生变化的位置。
    function before(event: InputEvent) {
      if (event.isComposing && replacing.current) return
      const target = event.getTargetRanges?.()[0]
      replacing.current = target && el.contains(target.startContainer) && el.contains(target.endContainer)
        ? offsets(el, target) : editorRange(el)
    }
    el.addEventListener('beforeinput', before)
    return () => el.removeEventListener('beforeinput', before)
  }, [])
  const value = node.type === 'text' ? mindText(node).text : ''
  useLayoutEffect(() => {
    const el = edit.current!
    if (composing) return
    const first = !last.current || last.current.id !== node.id
    // 选区可由工具栏显式指定。selectionchange 回传的是原对象，不打断浏览器的连续框选。
    const requested = range && range !== caret.current
    if (last.current === node && !requested) return
    const pos = range ?? (first ? { from: 0, to: value.length } : caret.current)
    if (last.current !== node) {
      last.current = node
      const copy = el.ownerDocument.createRange()
      copy.selectNodeContents(source.current!)
      el.replaceChildren(copy.cloneContents())
    }
    caret.current = pos
    if (first) el.focus({ preventScroll: true })
    if (document.activeElement === el) restoreRange(el, pos ?? { from: value.length, to: value.length })
  }, [node, composing, value, range])
  useLayoutEffect(() => {
    function changed() {
      if (composing || !edit.current) return
      const next = editorRange(edit.current)
      if (next) { caret.current = next; onRange(next) }
    }
    document.addEventListener('selectionchange', changed)
    return () => document.removeEventListener('selectionchange', changed)
  }, [composing, onRange])
  function input(isComposing: boolean) {
    const el = edit.current!
    caret.current = editorRange(el)
    onRange(caret.current)
    const text = el.textContent ?? ''
    let span = replacing.current
    if (span && span.from === span.to && caret.current && text.length < value.length) {
      const from = caret.current.from
      span = { from, to: from + value.length - text.length }
    }
    if (!isComposing) replacing.current = undefined
    onText(text, isComposing, span)
  }
  function replace(text: string, pasted = false) {
    const sel = editorRange(edit.current!) ?? { from: value.length, to: value.length }
    // 只有图片的剪贴板没有文字，不能把空串当作删除当前选区。
    if (pasted && (!text || paste(text, sel))) return
    const next = value.slice(0, sel.from) + text + value.slice(sel.to)
    const offset = sel.from + text.length
    caret.current = { from: offset, to: offset }
    onRange(caret.current)
    if (next === value) restoreRange(edit.current!, caret.current)
    else onText(next, false, sel)
  }
  return <>
    <span hidden aria-hidden="true" ref={source}>
      <RichText node={node} editing />
      {/* 末尾空行需要光标落点，否则浏览器下一次输入会吞掉最后一个换行。导图描述已有自己的占位。 */}
      {node.description === undefined && value.endsWith('\n') && <br />}
    </span>
    <div ref={edit} contentEditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="编辑内容"
      data-inline={caption ? undefined : ''} data-described={node.description !== undefined || undefined}
      data-caption={caption || undefined} className="wb-editing wb-rich-edit" style={style} spellCheck={false}
      onBlur={onBlur} onCompositionStart={() => { replacing.current = editorRange(edit.current!); onText(value, true) }} onCompositionEnd={() => input(false)}
      onInput={e => input(!!(e.nativeEvent as InputEvent).isComposing)}
      onPaste={e => { e.preventDefault(); if (!composing) replace(e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'), true) }}
      onKeyDown={e => {
        onKeyDown(e)
        if (e.key === 'Enter' && !composing && !e.nativeEvent.isComposing && !e.defaultPrevented) {
          e.preventDefault()
          replace('\n')
        }
      }} />
  </>
}
