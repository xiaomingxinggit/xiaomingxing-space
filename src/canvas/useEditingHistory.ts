import { useLayoutEffect, useRef, useState } from 'react'
import type { TextRange } from '../../shared/board-types'
import type { Editing } from './BoardEditor'

type Entry = { state: Editing; range?: TextRange }
type History = { back: Entry[]; next: Entry[]; current?: Entry; typingUntil: number }

function history(): History {
  return { back: [], next: [], typingUntil: 0 }
}

// 只合并相邻的连续输入。粘贴、换行、选择替换、改变格式、输入法确认均各占一步。
function continues(previous: Entry, next: Entry) {
  const a = previous.range, b = next.range
  if (!a || !b || a.from !== a.to || b.from !== b.to) return false
  const old = previous.state.value, value = next.state.value
  const length = value.length - old.length
  return (length === 1 || length === 2 && (value.codePointAt(a.from) ?? 0) > 0xffff) && b.from === a.from + length
    && !value.slice(a.from, b.from).includes('\n')
    && value.slice(0, a.from) === old.slice(0, a.from) && value.slice(b.from) === old.slice(a.from)
}

// 富文本编辑会重建 DOM，浏览器的原生撤销栈随之失效。只在本次编辑内保留不可变草稿的引用。
export function useEditingHistory(state: Editing | undefined, range: TextRange | undefined, restore: (entry: Entry) => void) {
  const ref = useRef<History>(history())
  const [flags, setFlags] = useState({ undo: false, redo: false })
  const separate = useRef(false)
  useLayoutEffect(() => {
    const h = ref.current
    if (state?.composing) { separate.current = true; return }
    const previous = h.current
    if (!state || previous?.state.id !== state.id || previous.state.cell !== state.cell) {
      ref.current = { ...history(), current: state && { state, range } }
    } else if (state === previous.state) {
      if (previous.range?.from !== range?.from || previous.range?.to !== range?.to) h.typingUntil = 0
      previous.range = range
    } else {
      const entry = { state, range }
      if (previous.state.value !== state.value || previous.state.original !== state.original) {
        const now = performance.now()
        const typing = !separate.current && continues(previous, entry)
        if (!typing || now > h.typingUntil) h.back.push(previous)
        if (h.back.length > 80) h.back.shift()
        h.next = []
        h.typingUntil = typing ? now + 900 : 0
      }
      h.current = entry
    }
    if (state !== previous?.state) separate.current = false
    const undo = !!ref.current.back.length, redo = !!ref.current.next.length
    if (flags.undo !== undo || flags.redo !== redo) setFlags({ undo, redo })
  }, [state, range, flags])

  function travel(forward: boolean) {
    const h = ref.current
    if (!state || state.composing || !h.current) return false
    const entry = (forward ? h.next : h.back).pop()
    if (!entry) return false
    const target = forward ? h.back : h.next
    target.push(h.current)
    h.typingUntil = 0
    // 第一次应用局部样式时 textarea 切换为富文本。回退到无样式正文仍在同一编辑器中恢复光标。
    if (state.rich) entry.state = { ...entry.state, rich: true }
    h.current = entry
    restore(entry)
    return true
  }
  return { ...flags, travel, breakTyping: () => { separate.current = true } }
}
