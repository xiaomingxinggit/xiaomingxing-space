import { useState } from 'react'
import type { CanvasEdge } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import { Btn } from './BoardControls'

export function AlongIcon() {
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-32 9 9)">
      <path d="M1 11 3.2 5.2 5.4 11M1.7 9.3H4.7M7 5.2H9.1a1.4 1.4 0 0 1 0 2.8H7Zm0 2.8h2.3a1.5 1.5 0 0 1 0 3H7Z" />
      <path d="M16.7 6Q16.1 5.2 15 5.2C12 5.2 12 11 15 11Q16.1 11 16.7 10.2" />
      <path d="M.5 13.6H17.5" strokeDasharray="1.4 2.4" />
    </g>
  </svg>
}

export function EdgeTextOptions({ edge, patch, link }: {
  edge: CanvasEdge; patch: (value: Partial<CanvasEdge>) => void; link: () => void
}) {
  return <div className="wb-paragraph wb-edge-paragraph">
    <div>
      <Btn name="加粗" icon="bold" active={!!edge.bold} onClick={() => patch({ bold: !edge.bold })} />
      <Btn name="删除线" icon="strike" active={!!edge.strike} onClick={() => patch({ strike: !edge.strike })} />
      <Btn name="下划线" icon="underline" active={!!edge.underline} onClick={() => patch({ underline: !edge.underline })} />
      <Btn name="倾斜" icon="italic" active={!!edge.italic} onClick={() => patch({ italic: !edge.italic })} />
      <Btn name={edge.href ? '编辑链接' : '添加链接'} icon="share" active={!!edge.href} disabled={!edge.label?.trim()} onClick={link} />
    </div>
    <hr />
    <div>
      {(['left', 'center', 'right'] as const).map((align, i) =>
        <Btn key={align} name={['左对齐', '水平居中', '右对齐'][i]} active={(edge.align ?? 'center') === align}
          icon={align === 'left' ? 'align' : align === 'center' ? 'alignCenter' : 'alignRight'} onClick={() => patch({ align })} />)}
    </div>
  </div>
}

export function EdgeLink({ href, close, save }: {
  href?: string; close: () => void; save: (href?: string) => void
}) {
  const [input, setInput] = useState(href ?? '')
  const next = input.trim()
  const valid = validBoardLink(next)
  return <div className="wb-edge-link">
    <input type="url" aria-label="链接地址" placeholder="输入或粘贴链接" autoFocus value={input} maxLength={4096}
      autoComplete="off" spellCheck={false} onFocus={e => e.target.select()} onChange={e => setInput(e.target.value)}
      aria-invalid={!!next && !valid} onKeyDown={e => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
        e.preventDefault()
        if (valid) save(next)
      }} />
    {next && !valid && <p role="alert">请填写完整的 http 或 https 网址，不要包含账号和密码。</p>}
    <footer>
      {href && <Btn name="取消链接" className="wb-danger" onClick={() => save()}>取消链接</Btn>}
      <Btn name="取消" onClick={close}>取消</Btn>
      <Btn name="确定" className="wb-confirm" disabled={!valid} onClick={() => save(next)}>确定</Btn>
    </footer>
  </div>
}
