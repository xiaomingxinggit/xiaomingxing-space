import { useState } from 'react'
import type { CanvasEdge, CanvasNode, Point, TextRange } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import { captionText } from './captionStyle'
import { mindText } from './mindWriting'
import { allowsInline } from './textRuns'
import { BoardDialog, Btn } from './BoardControls'
import { AtPoint } from './BoardMenus'

export type TextLink = { id: string; range: TextRange; href?: string; cell?: string }

export function textLink(item: CanvasNode, range?: TextRange): TextLink | undefined {
  const node = mindText(item)
  if (node.type !== 'text' || !node.text || !allowsInline(node)) return
  const { id, runs = [] } = node
  const full = { from: 0, to: node.text.length }
  const selected = range && range.from < range.to ? range : undefined
  const i = runs.findIndex(r => r.href && r.from <= (range?.from ?? 0) && (range?.from ?? 0) < r.to)
  if (i < 0 || !validBoardLink(runs[i].href)) return { id, range: selected ?? full }
  // 同一链接中间可有加粗或高亮，编辑时保留这些区间。
  const href = runs[i].href
  let { from, to } = runs[i]
  for (let p = i - 1; p >= 0 && runs[p].href === href && runs[p].to === from; --p) from = runs[p].from
  for (let p = i + 1; p < runs.length && runs[p].href === href && runs[p].from === to; ++p) to = runs[p].to
  if (selected && selected.to > to) return { id, range: selected }
  return { id, range: selected ?? { from, to }, href }
}

export function captionLink(edge: CanvasEdge, range?: TextRange) {
  const index = range && range.from === range.to ? Math.max(0, range.from - 1) : undefined
  const target = index === undefined ? range : { from: index, to: index }
  const link = textLink(captionText(edge), target)
  return link && edge.href ? { ...link, href: edge.href } : link
}

export function LinkPreview({ href, point, edit, remove }: {
  href: string; point: Point; edit?: () => void; remove: () => void
}) {
  if (!validBoardLink(href)) return null
  return <AtPoint name="文字链接" point={point} anchorY={point.y - 32} toolbar className="wb-link-info">
    <a className="ellipsis" title={href} href={href} target="_blank" rel="noopener noreferrer">{href}</a>
    {edit && <>
      <Btn name="编辑链接" icon="edit" onClick={edit} />
      <Btn name="取消链接" icon="close" onClick={remove} />
    </>}
  </AtPoint>
}

export function TextLinkDialog({ href, close, save }: {
  href?: string; close: () => void; save: (href?: string) => void
}) {
  const [input, setInput] = useState(href ?? '')
  const next = input.trim()
  const valid = validBoardLink(next)
  return <BoardDialog name="relations" title={href ? '编辑链接' : '添加链接'} close={close}>
    <input type="url" aria-label="链接地址" placeholder="输入或粘贴链接" value={input} maxLength={4096}
      autoComplete="off" spellCheck={false} onFocus={e => e.target.select()} onChange={e => setInput(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && valid && !e.nativeEvent.isComposing) save(next)
      }} />
    {next && !valid && <p role="alert">请填写完整的 http 或 https 网址，不要包含账号和密码。</p>}
    <footer>
      {href && <Btn name="取消链接" onClick={() => save()}>取消链接</Btn>}
      <Btn name="取消" onClick={close}>取消</Btn>
      <Btn name="确定" className="wb-confirm" disabled={!valid} onClick={() => save(next)}>确定</Btn>
    </footer>
  </BoardDialog>
}
