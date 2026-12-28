import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CanvasDocument } from '../../shared/board-types'
import { BoardArt } from './BoardArt'
import { BoardDialog, Btn } from './BoardControls'
import { bounds } from './boardModel'
import { edgeLabelPoint } from './drawing'
import { textWidth } from './codeDiagramLayout'
import { parseDiagram, type DiagramKind } from './codeDiagramParser'
import { classicDiagram } from './codeDiagramClassic'
import { examples } from './codeDiagramExamples'
import type { DiagramSource } from '../../shared/diagram-source'
import { useNativeDiagram, type DiagramImage } from './nativeDiagram'
import './diagram.css'

export { examples }

// 回边和时序自调用可以超出节点范围，适应预览时连同它们的说明文字一起计算。
function previewBox(doc: CanvasDocument) {
  const byId = new Map(doc.nodes.map(n => [n.id, n]))
  const labels = doc.edges.map(edge => {
    const point = edgeLabelPoint(edge, byId.get(edge.fromNode)!, byId.get(edge.toNode)!)
    const lines = (edge.label ?? '').split('\n')
    const width = Math.min(240, Math.max(...lines.map(textWidth)) + 12), height = lines.length * 22
    return { x: point.x - width / 2, y: point.y - height / 2, width, height }
  })
  return bounds([...doc.nodes, ...labels])!
}

const assets = new Map()
function Preview({ doc, picture }: { doc?: CanvasDocument; picture?: DiagramImage }) {
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | undefined>(undefined)
  const box = useMemo(() => picture ? { ...picture, x: 0, y: 0 } : previewBox(doc!), [doc, picture])
  const [fit, setFit] = useState(1)
  const [level, setLevel] = useState<number>()
  const scale = level ?? fit
  useLayoutEffect(() => {
    const viewport = area.current!
    const resize = () => {
      const x = (viewport.clientWidth - 48) / Math.max(box.width, 1)
      const y = (viewport.clientHeight - 68) / Math.max(box.height, 1)
      setFit(Math.max(.001, Math.min(1, x, y)))
    }
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setLevel(last => Math.min(4, Math.max(.01, (last ?? fit) * Math.exp(-e.deltaY * .004))))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(viewport)
    viewport.addEventListener('wheel', wheel, { passive: false })
    return () => { observer.disconnect(); viewport.removeEventListener('wheel', wheel) }
  }, [box, fit])
  useLayoutEffect(() => {
    const el = area.current!
    el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2)
  }, [scale])
  return <>
    <div className="wb-diagram-preview" ref={area} aria-label="图形预览"
      onPointerDown={e => {
        if (e.pointerType === 'touch' || e.button) return
        const el = e.currentTarget
        drag.current = { x: el.scrollLeft + e.clientX, y: el.scrollTop + e.clientY }
        el.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        if (drag.current && e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY)
      }} onLostPointerCapture={() => { drag.current = undefined }}>
      <div style={{ width: box.width * scale + 48, height: box.height * scale + 68 }}>
        <div className="wb-plane" style={{ transform: 'translate(24px,20px) scale(' + scale +
          ') translate(' + -box.x + 'px,' + -box.y + 'px)' }}>
          {picture ? <img src={picture.url} alt="原生图表预览" draggable={false}
            style={{ width: picture.width, height: picture.height, maxWidth: 'none' }} />
            : <BoardArt doc={doc!} assets={assets} selection={[]} />}
        </div>
      </div>
    </div>
    <div className="wb-diagram-zoom">
      <Btn icon="minus" name="缩小预览" disabled={scale <= .01} onClick={() => setLevel(Math.max(.01, scale / 1.25))} />
      <Btn name="适应预览" onClick={() => setLevel(undefined)}>{Math.max(1, Math.round(scale * 100))}%</Btn>
      <Btn icon="plus" name="放大预览" disabled={scale >= 4} onClick={() => setLevel(Math.min(4, scale * 1.25))} />
    </div>
  </>
}

export function CodeDiagram({ kind, close, insert, initial, renderFile, locked }: {
  locked?: boolean; initial?: DiagramSource; renderFile?: (image: DiagramImage, diagram: DiagramSource) => Promise<void | string>
  kind: DiagramKind; close: () => void; insert: (doc: CanvasDocument) => void
}) {
  const title = kind === 'mermaid' ? 'Mermaid 绘图' : 'PlantUML 绘图'
  const [index, setIndex] = useState(() => initial ? -1 : examples[kind].findIndex(ex => ex.title === '流程图'))
  const [drafts, setDrafts] = useState<Record<string, string>>(() => initial ? { [kind + index]: initial.code } : {})
  const [native, setNative] = useState(!!initial)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [isClassic, setClassic] = useState(false)
  const editorLines = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const key = kind + index
  const original = index === -1 ? initial!.code : examples[kind][index].code
  const code = drafts[key] ?? original
  const rendered = useNativeDiagram(kind, code, native)
  const result = useMemo(() => {
    if (native) return { message: rendered?.error }
    try { return { doc: parseDiagram(kind, code) } }
    catch (error) { return { message: error instanceof Error ? error.message : '无法识别这段代码。' } }
  }, [kind, code, native, rendered])
  const { message } = result
  const doc = useMemo(() => result.doc && isClassic ? classicDiagram(result.doc, kind) : result.doc, [result.doc, kind, isClassic])
  const valid = !!(native ? rendered?.preview : doc)
  const lineCount = Math.min(code.split('\n').length, 2000)
  async function commit() {
    if (saving || locked) return
    if (!native && doc) return insert(doc)
    if (!rendered?.preview || !renderFile) return
    setSaveError('')
    setSaving(true)
    try {
      const issue = await renderFile(rendered.preview, { kind, code })
      if (issue) setSaveError(issue)
    } catch {
      setSaveError('图表写入失败，请重试。')
    } finally { setSaving(false) }
  }
  function locate() {
    const line = Number(message?.match(/^第 (\d+) 行/)?.[1] ?? 1)
    const input = editor.current!
    const rows = input.value.split('\n')
    const start = rows.slice(0, line - 1).reduce((n, row) => n + row.length + 1, 0)
    input.focus()
    input.setSelectionRange(start, start + (rows[line - 1]?.length ?? 0))
  }
  return <BoardDialog name="diagram" title={title} close={() => { if (!saving) close() }}>
    <div className="wb-diagram-content" inert={saving}>
      <section className="wb-diagram-art">
        <div className="wb-diagram-bar">
          <select aria-label="切换示例" value={index}
            onChange={e => { setSaveError(''); setIndex(Number(e.target.value)) }}>
            {initial && <option value="-1">自定义</option>}
            {examples[kind].map(({ title }, i) => <option key={title} value={i}>{title}</option>)}
          </select>
          {!native && <div role="group" aria-label="图表样式">
            <Btn name="画板样式" active={!isClassic} onClick={() => setClassic(false)}>画板样式</Btn>
            <Btn name="经典样式" active={isClassic} onClick={() => setClassic(true)}>经典样式</Btn>
          </div>}
        </div>
        {native && rendered?.preview ? <Preview picture={rendered.preview} /> : native && !message
          ? <div className="wb-diagram-error" role="status">正在本机渲染…</div> : doc ? <Preview key={key} doc={doc} /> : <div className="wb-diagram-error" role="status">
          <p>{message}</p>
          <button onClick={locate}>定位到代码</button>
        </div>}
      </section>
      <section className="wb-diagram-source">
        <div className="wb-diagram-bar">
          <strong>{kind === 'mermaid' ? 'Mermaid' : 'PlantUML'}</strong>
          {renderFile && !initial && <Btn name="原生渲染" active={native} onClick={() => setNative(!native)}>原生渲染</Btn>}
          <button aria-label="重置当前示例" disabled={code === original}
            onClick={() => setDrafts({ ...drafts, [key]: original })}>{index === -1 ? '还原代码' : '重置示例'}</button>
        </div>
        <div className="wb-source-lines">
          <div key={'line-' + key} aria-hidden="true" ref={editorLines}>
            {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
          </div>
          <textarea key={key} ref={editor} aria-label={title + '代码'} spellCheck={false} wrap="off"
            autoComplete="off" autoCorrect="off" autoCapitalize="off" value={code} aria-invalid={!valid}
            onScroll={e => { if (editorLines.current) editorLines.current.scrollTop = e.currentTarget.scrollTop }}
            onChange={e => { setSaveError(''); setDrafts({ ...drafts, [key]: e.target.value }) }} />
        </div>
      </section>
    </div>
    <footer>
      {saveError ? <p role="alert">{saveError}</p> : <p>{saving ? '正在写入项目附件…' :
        locked ? '当前不可写，已保留本次输入。' : native ? '图片存入项目附件，选中后可编辑代码。' : '仅在本机解析，插入后可编辑图形和连线。'}</p>}
      <button disabled={saving} onClick={close}>取消</button>
      <button aria-label={initial ? '更新图表' : '插入画板'} disabled={!valid || saving || locked} onClick={commit}>{initial ? '更新' : '插入'}</button>
    </footer>
  </BoardDialog>
}
