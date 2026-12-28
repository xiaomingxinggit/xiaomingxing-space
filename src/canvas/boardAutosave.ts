import type { CanvasDocument, CanvasState } from '../../shared/board-types'
import { emptyBoard } from './boardModel'

type History = { past: CanvasDocument[]; current: CanvasDocument; future: CanvasDocument[] }
const start = (current = emptyBoard()): History => ({ past: [], current, future: [] })
type Access = {
  token: string; homeVersion: string; disabled: boolean
  refresh: (force: boolean) => void; notify: (message: string) => void; onLoad: (doc: CanvasDocument) => void
}
class Conflict extends Error {}
class UnknownResult extends Error {}

// 输入结束时编辑器可能重新生成同一份快照，仅比较变化的元素，避免再写一次预览。
const sameItems = (a: object[], b: object[]) => a === b || (a.length === b.length &&
  a.every((item, i) => item === b[i] || JSON.stringify(item) === JSON.stringify(b[i])))
const sameDocument = (a: CanvasDocument, b: CanvasDocument) => a === b ||
  (sameItems(a.nodes, b.nodes) && sameItems(a.edges, b.edges))

async function request(path: string, signal?: AbortSignal, write?: {
  token: string; homeVersion: string; version: string | null; document: CanvasDocument
}): Promise<CanvasState> {
  const response = await fetch('/api/vault?canvas=' + encodeURIComponent(path), {
    method: write ? 'POST' : 'GET', signal, cache: 'no-store',
    headers: { 'X-Space': write?.token ?? 'vault', 'Content-Type': 'application/json' },
    body: write && JSON.stringify({ homeVersion: write.homeVersion, version: write.version, document: write.document }),
  })
  const result = await response.json()
  if (write && response.status >= 500) throw new UnknownResult(result.error || '服务端未确认写入。')
  if (response.status === 409) throw new Conflict(result.error || '画板已被修改，请重新读取。')
  if (!response.ok) throw new Error(result.error || '暂时无法访问画板。')
  if (write && (typeof result?.version !== 'string' || !result.version)) throw new TypeError('缺少画板版本。')
  return result
}

export function createBoardFile(path: string, access: Access, changed: () => void) {
  let history = start()
  let draft: CanvasDocument | undefined
  let stored: (CanvasState & { document: CanvasDocument }) | undefined
  let problem = ''
  let loading = true
  let dirty = false
  let conflict = false
  let unconfirmed = false
  let writing: Promise<boolean> | undefined
  let idle: ReturnType<typeof setTimeout> | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined
  const locked = () => access.disabled || !stored || stored.readOnly || loading || !controller
  const current = () => draft ?? history.current

  // 平移和缩放也会触发 React 渲染，只有文档或保存结果变化时才比较快照。
  function checkDirty() {
    dirty = unconfirmed || (!!stored && !sameDocument(current(), stored.document))
  }

  function unschedule() {
    clearTimeout(idle)
    clearTimeout(deadline)
    idle = deadline = undefined
  }
  function schedule() {
    if (locked() || problem || (!dirty && !writing)) return unschedule()
    clearTimeout(idle)
    idle = setTimeout(() => void flush(false), 700)
    deadline ??= setTimeout(() => void flush(false), 4000)
  }

  function close() {
    unschedule()
    controller?.abort()
    controller = undefined
    writing = undefined
    loading = true
  }
  async function load() {
    close()
    controller = new AbortController()
    const { signal } = controller
    changed()
    try {
      const result = await request(path, signal)
      if (signal.aborted) return
      const document = result.document ?? emptyBoard()
      history = start(document)
      draft = undefined
      stored = { ...result, document }
      problem = ''
      conflict = false
      unconfirmed = false
      dirty = false
      access.onLoad(document)
    } catch (e) {
      if (!signal.aborted) {
        controller = undefined
        problem = e instanceof TypeError ? '未能连接到本地服务。' : (e as Error).message
      }
    } finally {
      if (!signal.aborted) {
        loading = false
        changed()
      }
    }
  }
  async function reload() {
    if (writing || loading) return
    access.refresh(true)
    await load()
  }
  function update(next?: CanvasDocument) {
    draft = next
    checkDirty()
    schedule()
    changed()
  }
  function preview(next?: CanvasDocument) {
    if (controller && draft !== next) update(next)
  }
  function recordDraft(next: CanvasDocument) {
    if (!controller) return
    if (next !== history.current) history = { past: [...history.past.slice(-59), history.current], current: next, future: [] }
    update()
  }
  function travel(forward: boolean) {
    if (locked()) return
    const source = forward ? history.future : history.past
    const current = source.at(-1)
    if (!current) return preview()
    const rest = source.slice(0, -1)
    const more = [...(forward ? history.past : history.future), history.current]
    history = { current, past: forward ? more : rest, future: forward ? rest : more }
    update()
  }
  async function write(document: CanvasDocument, version: string | null, signal: AbortSignal) {
    try {
      const { token, homeVersion } = access
      const result = await request(path, undefined, { token, homeVersion, version, document })
      if (signal.aborted) return false
      stored = { ...result, document }
      unconfirmed = false
      access.refresh(true)
      return true
    } catch (e) {
      if (!signal.aborted) {
        unschedule()
        conflict = e instanceof Conflict
        // 响应可能在服务端写完之后才丢失。撤销回之前的内容也需按原版本再确认。
        unconfirmed ||= e instanceof TypeError || e instanceof SyntaxError || e instanceof UnknownResult
        problem = e instanceof UnknownResult ? e.message + ' 请核对本地文件。'
          : unconfirmed && !conflict ? '未收到保存结果，请核对本地文件。' : (e as Error).message
      }
      return false
    } finally {
      if (!signal.aborted) {
        writing = undefined
        checkDirty()
        changed()
      }
    }
  }
  async function flush(manual: boolean): Promise<boolean> {
    // 所有调用共用在途请求。等到版本号更新后再取快照，期间的多次修改只需写最后一版。
    while (true) {
      unschedule()
      if (!stored || !controller || locked() || conflict || (problem && !manual)) return false
      if (!writing) {
        if (!dirty) {
          if (problem) {
            problem = ''
            changed()
          }
          return true
        }
        problem = ''
        writing = write(current(), stored.version, controller.signal)
        changed()
        if (!manual) return writing
      }
      if (!await writing) return false
    }
  }
  async function save(document?: CanvasDocument, silent = false) {
    if (document && (draft || document !== history.current) && !locked()) recordDraft(document)
    const session = controller
    if (!await flush(true) || session !== controller) return false
    if (!silent) access.notify('画板已保存')
    return true
  }
  return {
    load, close,
    background: () => flush(false),
    configure(next: Access) {
      const before = access.disabled
      access = next
      if (before !== next.disabled) {
        schedule()
        changed()
      }
    },
    snapshot() {
      const disabled = locked()
      const session = controller
      const active = () => !!session && controller === session && !session.signal.aborted && !loading
      return {
        doc: history.current, canUndo: history.past.length > 0, canRedo: history.future.length > 0,
        dirty, locked: disabled, saving: !!writing, loading, problem,
        canRetry: !!problem && !disabled && !conflict,
        active,
        matches: (base: CanvasDocument) => active() && current() === base,
        edit(next: CanvasDocument) { if (active() && !locked()) recordDraft(next) },
        preview(next?: CanvasDocument) { if (active()) preview(next) },
        recordDraft(next: CanvasDocument) { if (active()) recordDraft(next) },
        travel(forward: boolean) { if (active()) travel(forward) },
        save(next?: CanvasDocument, silent?: boolean) {
          return active() ? save(next, silent) : Promise.resolve(false)
        },
        reload,
      }
    },
  }
}
