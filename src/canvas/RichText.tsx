import type { CanvasNode, InlineStyle } from '../../shared/board-types'
import { nodeText } from './boardModel'
import { displayText } from './drawing'
import { descriptionNode } from './mindGeometry'
import { normalizeMind } from './mindWriting'
import { richParts } from './richLayout'

function span(text: string, style: InlineStyle, key: number, offset?: number) {
  const { ink, highlight, bold, italic, size, underline, strike } = style
  const href = offset === undefined ? undefined : style.href
  const line = [underline && 'underline', strike && 'line-through'].filter(Boolean).join(' ')
  if (!line && !ink && !highlight && bold === undefined && italic === undefined && !size) return text
  return <span key={key} data-href={href} data-offset={href ? offset : undefined} style={{
    color: ink, backgroundColor: highlight, fontSize: size,
    fontWeight: bold === undefined ? undefined : bold ? 700 : 400,
    fontStyle: italic === undefined ? undefined : italic ? 'italic' : 'normal',
    textDecoration: line || undefined, pointerEvents: href ? 'auto' : undefined, cursor: href ? 'pointer' : undefined,
  }}>{text}</span>
}

export function RichText({ node, editing }: { node: CanvasNode; editing?: boolean }) {
  if (node.type === 'text' && node.shape === 'mind') {
    node = normalizeMind(node)
    if (node.description === undefined) return content(node, editing)
    return <>{content(node, editing)}{'\n'}<span className="wb-description-text">
      {content(descriptionNode(node), editing, node.text.length + 1)}
      {(!node.description || node.description.endsWith('\n')) && <br />}
    </span></>
  }
  return content(node, editing)
}

function content(node: CanvasNode, editing?: boolean, start = 0) {
  if (!node.runs?.length) {
    const text = displayText(nodeText(node), editing ? undefined : node.list)
    if (!text || (!node.underline && !node.strike && !node.highlight)) return text
    return span(text, { underline: node.underline, strike: node.strike, highlight: node.highlight }, 0)
  }
  return Array.from(richParts(node, editing ? 'edit' : 'read'),
    ({ text, style, offset }, i) => span(text, style, i, editing ? undefined : start + offset))
}
