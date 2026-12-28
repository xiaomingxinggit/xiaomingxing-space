import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import { CaptionLimitError } from './edgeCaption'
import { readCanvas } from '../../shared/canvas-format'
import type { Project } from '../../shared/projects'
import type { Attachment } from '../../shared/vault'
import { BoardDialog } from './BoardControls'
import { BoardIcon } from './BoardIcon'
import { expandSelection } from './boardCommands'
import { exceedsBoardLimit } from './boardPayload'
import { sliceTable } from './boardTable'
import { emptyBoard, frameContents, selectionContent, tableCell } from './boardModel'
import type { ExportOptions } from './exportBoard'
import './transfer.css'

type Config = {
  doc: CanvasDocument; visible: CanvasDocument; selection: string[]; cell?: string; isolated?: CanvasNode
  project: Project; locked?: boolean; active?: () => boolean
  notify: (text: string) => void; append: (part: CanvasDocument) => void; close: () => void
}
type Target = Pick<Config, 'project' | 'locked' | 'append'>
type Output = 'png' | 'copy' | 'print'

export const editableBoard = (doc: CanvasDocument) => new Blob([JSON.stringify(doc), '\n'], { type: 'application/json' })

export function insertionError(document: CanvasDocument, home: string) {
  if (exceedsBoardLimit(document)) return '合并后将超出画板的 4 MB 上限，未插入内容。'
  try { readCanvas(document, home) }
  catch { return '合并后的图形超出画板范围或格式不受支持，未插入内容。' }
}

export async function readBoardFile(file: File, home: string, assets: Attachment[]) {
  const drawio = /\.(drawio|xml)$/i.test(file.name)
  if (!drawio && !/\.canvas$/i.test(file.name)) throw new Error('请选择 .canvas 画板或 Draw.io 文件（.drawio、.xml）。')
  if (file.size > 4 * 1024 * 1024) throw new Error('画板超过 4 MB，无法导入。')
  let doc: CanvasDocument
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    const data = drawio ? await (await import('./drawio')).parseDrawio(text) : JSON.parse(text)
    doc = readCanvas(data, home)
  } catch (error) {
    if (error instanceof TypeError) throw new Error('请使用 UTF-8 编码的画板文件。')
    if (drawio && error instanceof Error) throw error
    throw new Error('画板格式不受支持，或文件引用不属于当前项目。')
  }
  checkFiles(doc, assets)
  return doc
}

function checkFiles(doc: CanvasDocument, assets: Attachment[]) {
  const available = new Set(assets.map(asset => asset.path))
  if (doc.nodes.some(node => node.type === 'file' ? !available.has(node.file)
    : node.mindMedia?.kind === 'image' && !available.has(node.mindMedia.file))) {
    throw new Error('画板引用的附件缺失，请把附件放回项目原位置后再导入。')
  }
}

export async function appendBoardFile(file: File, home: string, current: () => Target | undefined) {
  function destination() {
    const target = current()
    if (!target || target.project.home.path !== home) return
    const { project, locked } = target
    if (locked || project.closed || project.home.readOnly || !project.dir) throw new Error('当前画板只读，已暂停导入。')
    return target
  }
  const before = destination()
  if (!before) return
  const part = await readBoardFile(file, home, before.project.attachments)
  const after = destination()
  if (!after) return
  if (!part.nodes.length) throw new Error('这份画板没有可导入的内容。')
  if (after.project.attachments !== before.project.attachments) checkFiles(part, after.project.attachments)
  after.append(part)
}

type PictureOptions = Pick<Config, 'cell' | 'isolated'> & { expandGroups?: boolean }

export function pictureSelection(doc: CanvasDocument, selection: string[],
  { cell, isolated, expandGroups = true }: PictureOptions = {}): CanvasDocument {
  // 局部选区先于容器展开处理，失效的格子或插图也不能回退成整个容器。
  if (cell !== undefined || isolated) {
    const owner = selection.length === 1 && doc.nodes.find(node => node.id === selection[0])
    if (!owner) return emptyBoard()
    if (isolated && (isolated.id !== owner.id || !owner.mindMedia)) return emptyBoard()
    if (!isolated && !tableCell(owner, cell)) return emptyBoard()
    return { ...doc, nodes: [isolated ?? sliceTable(owner, cell)], edges: [] }
  }
  const ids = expandGroups ? expandSelection(doc, selection) : selection
  return selectionContent(doc, frameContents(doc.nodes, ids))
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

export function useBoardTransfer(config: Config) {
  const { doc, visible, selection, cell, isolated, project, close } = config
  // 画板点选时已展开组合，再次展开会把 Ctrl 穿透时排除的成员带回来。
  const selectedPicture = useCallback(() => pictureSelection(visible, selection, { cell, isolated, expandGroups: false }),
    [visible, selection, cell, isolated])
  const home = project.home.path
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const latest = useRef<Config | undefined>(undefined)
  useLayoutEffect(() => {
    latest.current = config
    return () => { latest.current = undefined }
  })
  const current = () => latest.current?.project.home.path === home && config.active?.() !== false ? latest.current : undefined

  async function run(action: () => Promise<void>, failure?: string) {
    if (working.current || !current()) return
    working.current = true
    setBusy(true)
    try { await action() }
    catch (error) {
      current()?.notify(error instanceof CaptionLimitError ? error.message
        : failure ?? (error instanceof Error ? error.message : '导入失败，请重新选择画板。'))
    }
    finally {
      working.current = false
      if (latest.current) setBusy(false)
    }
  }

  function importBoard() {
    if (working.current || !current() || current()?.locked) return
    close()
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.canvas,.drawio,.xml'
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) void run(() => appendBoardFile(file, home, current))
    }
    input.click()
  }

  const filename = project.label + ' · 项目画板'
  function output(mode: Output, board: CanvasDocument, options: ExportOptions = {}) {
    close()
    void run(async () => {
      if (mode === 'print') {
        const { printBoard } = await import('./boardPrint')
        if (current()) await printBoard(board, project.attachments, () => !!current())
        return
      }
      const render = () => import('./exportBoard').then(({ exportBoard }) => exportBoard(board, project.attachments, options))
      if (mode === 'copy') {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error()
        // 在点击事件内向系统申请写入，浏览器可以随后等待图片生成。
        const png = render()
        await Promise.all([png, navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])])
        current()?.notify('图片已复制')
      } else {
        const png = await render()
        if (current()) download(png, filename + '.png')
      }
    }, mode === 'copy' ? '未能复制图片，请允许访问剪贴板或导出 PNG。'
      : mode === 'print' ? '未能打开打印窗口，请重试或导出 PNG。' : '导出失败，请检查画板尺寸后重试。')
  }
  function copyImage() {
    const part = selection.length ? selectedPicture() : visible
    if (!part.nodes.length) return config.notify('没有可以复制的可见内容。')
    output('copy', part)
  }
  function editable() {
    close()
    download(editableBoard(doc), filename + '.canvas')
  }
  return {
    busy, png: () => output('png', visible), copyImage, importBoard,
    dialog: <ExportDialog {...{ busy, visible, selectedPicture, output, editable, close }} assets={project.attachments} />,
  }
}

function Preview({ board, assets, transparent }: { board: CanvasDocument; assets: Attachment[]; transparent: boolean }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let disposed = false, url = ''
    setSrc(undefined)
    void import('./exportBoard').then(async ({ exportBoard, pngLayout }) => {
      if (disposed) return
      const box = pngLayout(board, { scale: 1 })
      const scale = box.scale * Math.min(2, 760 / box.width, 300 / box.height)
      const png = await exportBoard(board, assets, { scale, transparent: true })
      if (!disposed) {
        url = URL.createObjectURL(png)
        setSrc(url)
      }
    }).catch(() => { if (!disposed) setSrc('') })
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [board, assets])
  return <div className="wb-output-preview" data-transparent={transparent || undefined}>
    {src ? <img src={src} alt="导出预览" /> : src === '' ? '暂时无法预览' : '正在生成预览…'}
  </div>
}

function ExportDialog({ busy, visible, selectedPicture, output, editable, close, assets }: {
  busy: boolean; visible: CanvasDocument; selectedPicture: () => CanvasDocument; assets: Attachment[]
  output: (mode: Output, board: CanvasDocument, options: ExportOptions) => void; editable: () => void; close: () => void
}) {
  const [only, setOnly] = useState(false)
  const [scale, setScale] = useState(2)
  const [transparent, setTransparent] = useState(false)
  const selected = useMemo(selectedPicture, [selectedPicture])
  const board = only ? selected : visible
  const unavailable = busy || !board.nodes.length
  const send = (mode: Output) => output(mode, board, { scale, transparent: transparent && mode !== 'print' })
  return <BoardDialog title="导出" name="transfer" close={close}>
    <Preview board={board} assets={assets} transparent={transparent} />
    <section>
      <span>导出范围</span>
      <div role="group" aria-label="导出范围">
        <button aria-pressed={!only} onClick={() => setOnly(false)}>全部</button>
        <button aria-pressed={only} disabled={!selected.nodes.length} onClick={() => setOnly(true)}>仅所选</button>
      </div>
    </section>
    <section>
      <span>图片倍率</span>
      <div role="group" aria-label="图片倍率">{[1, 2, 3, 4].map(n =>
        <button key={n} aria-pressed={scale === n} onClick={() => setScale(n)}>{n}×</button>)}</div>
    </section>
    <label><input type="checkbox" checked={transparent} onChange={e => setTransparent(e.target.checked)} />透明背景</label>
    <footer>
      <button disabled={unavailable} onClick={() => send('print')}><BoardIcon name="print" />打印 / 保存为 PDF</button>
      <button disabled={unavailable} onClick={() => send('copy')}><BoardIcon name="copyImage" />复制图片</button>
      <button disabled={unavailable} onClick={() => send('png')}><BoardIcon name="download" />导出 PNG</button>
    </footer>
    <button className="wb-output-editable" disabled={busy} aria-label="导出可编辑画板" onClick={editable}>
      <BoardIcon name="board" />
      <span>导出可编辑画板<small>保留折叠内容和附件路径 · .canvas</small></span>
      <BoardIcon name="download" />
    </button>
  </BoardDialog>
}
