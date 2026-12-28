import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import type { CanvasDocument, CanvasState } from '../shared/board-types'
import { groupProjects } from '../shared/projects'
import { createBoardFile } from '../src/canvas/boardAutosave'
import { useBoardFile } from '../src/canvas/useBoardFile'

const blank: CanvasDocument = { spaceBoard: 1, nodes: [], edges: [] }
const board = (text: string): CanvasDocument => ({
  ...blank, nodes: [{ id: 'n', type: 'text', text, x: 0, y: 0, width: 160, height: 80 }],
})
const initial: CanvasState = { version: null, readOnly: false, document: blank }
type Write = { homeVersion: string; version: string | null; document: CanvasDocument }

function pending() {
  let resolve!: (response: Response) => void
  const response = new Promise<Response>(done => { resolve = done })
  return { response, resolve }
}

async function open(state = initial) {
  vi.useFakeTimers()
  const writes: Write[] = []
  const read = vi.fn(async () => Response.json(state))
  const write = vi.fn(async (body: Write) => {
    return Response.json({ ...state, document: body.document, version: 'v' + writes.length })
  })
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'GET') return read()
    const payload = JSON.parse(String(init.body)) as Write
    writes.push(payload)
    return write(payload)
  })
  const messages: string[] = []
  const access = {
    disabled: false, token: 'token', homeVersion: 'home', refresh: () => {}, onLoad: () => {},
    notify: (message: string) => { messages.push(message) },
  }
  const session = createBoardFile('03_Projects/草图/项目主页.md', access, () => {})
  await session.load()
  return { session, file: session.snapshot, writes, read, write, access, messages }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('读取完成前不允许保存或向退出操作报成功', async () => {
  const [project] = groupProjects([{ path: '03_Projects/草图/项目主页.md', version: 'home', title: '草图', raw: '',
    mtime: 1, readOnly: false, kind: 'projects', tasks: [] }], [], '03_Projects')
  let file!: ReturnType<typeof useBoardFile>
  function LoadingBoard() {
    file = useBoardFile(project, 'token', false, async () => undefined, () => {}, () => {})
    return null
  }
  renderToStaticMarkup(createElement(LoadingBoard))
  expect(file.loading && file.locked).toBe(true)
  expect(await file.save()).toBe(false)
})

it('初次打开、撤销回初始空白和空白页立即保存都不新建文件', async () => {
  const { file, writes } = await open()
  await vi.advanceTimersByTimeAsync(5000)
  file().edit(board('临时想法'))
  file().travel(false)
  expect(file().dirty).toBe(false)
  expect(await file().save()).toBe(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toEqual([])
})

it('停笔 700 毫秒后只提交最新版，自动保存不弹通知', async () => {
  const { file, writes, messages } = await open()
  file().edit(board('第一版'))
  await vi.advanceTimersByTimeAsync(500)
  file().edit(board('第二版'))
  await vi.advanceTimersByTimeAsync(699)
  expect(writes).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(writes).toEqual([{ version: null, homeVersion: 'home', document: board('第二版') }])
  expect(file().dirty).toBe(false)
  expect(messages).toEqual([])
})

it('连续编辑满四秒保存一次，停笔后补存剩余编辑', async () => {
  const { file, writes } = await open()
  for (let i = 0; i < 8; i++) {
    file().edit(board(String(i)))
    await vi.advanceTimersByTimeAsync(500)
  }
  expect(writes.map(w => w.document)).toEqual([board('7')])
  file().edit(board('8'))
  await vi.advanceTimersByTimeAsync(700)
  expect(writes.at(-1)).toMatchObject({ version: 'v1', document: board('8') })
})

it('前一次请求未完成时仍能编辑，多次立即保存只追写最新快照，等待落盘才返回', async () => {
  const { file, write, writes, messages } = await open()
  const first = pending()
  write.mockReturnValueOnce(first.response)
  file().edit(board('正在写入'))
  await vi.advanceTimersByTimeAsync(700)
  expect(file()).toMatchObject({ saving: true, locked: false })
  file().edit(board('第二次'))
  const manual = file().save()
  file().edit(board('刚写下的内容'))
  const leaving = file().save(undefined, true)
  await vi.advanceTimersByTimeAsync(2500)
  expect(writes).toHaveLength(1)
  expect(messages).toEqual([])
  first.resolve(Response.json({ ...initial, version: 'first', document: board('正在写入') }))
  expect(await Promise.all([manual, leaving])).toEqual([true, true])
  expect(writes.slice(1)).toEqual([{ version: 'first', homeVersion: 'home', document: board('刚写下的内容') }])
  expect(file()).toMatchObject({ saving: false, dirty: false })
  expect(messages).toEqual(['画板已保存'])
})

it('在写入期间撤销到原先的保存点，等前一个版本成功后将撤销结果写回', async () => {
  const { file, write, writes } = await open()
  const first = pending()
  write.mockReturnValueOnce(first.response)
  file().edit(board('待撤销'))
  const saving = file().save()
  file().travel(false)
  expect(file().doc).toEqual(blank)
  first.resolve(Response.json({ ...initial, version: 'first', document: board('待撤销') }))
  expect(await saving).toBe(true)
  expect(writes[1]).toMatchObject({ version: 'first', document: blank })
  expect(file()).toMatchObject({ canRedo: true, dirty: false })
})

it('写入失败后保留最新快照并暂停自动重试，手动重试成功后恢复', async () => {
  const { file, write, writes, messages } = await open()
  write.mockRejectedValueOnce(new TypeError('offline'))
  file().edit(board('断线前'))
  await vi.advanceTimersByTimeAsync(700)
  expect(file()).toMatchObject({ canRetry: true, dirty: true, saving: false })
  expect(file().problem).toBeTruthy()
  file().edit(board('断线后'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toHaveLength(1)
  expect(await file().save()).toBe(true)
  expect(writes[1]).toMatchObject({ version: null, document: board('断线后') })
  expect(messages).toEqual(['画板已保存'])
  expect(file()).toMatchObject({ problem: '', dirty: false })
  file().edit(board('已恢复'))
  await vi.advanceTimersByTimeAsync(700)
  expect(writes[2]).toMatchObject({ version: 'v2', document: board('已恢复') })
})

it('409 冲突后不管自动还是手动都不能重写，读取成功才使用新的文件版本', async () => {
  const { file, write, read, writes } = await open()
  write.mockResolvedValueOnce(Response.json({ error: '文件已被修改' }, { status: 409 }))
  file().edit(board('我的草稿'))
  expect(await file().save()).toBe(false)
  expect(file()).toMatchObject({ canRetry: false, problem: '文件已被修改', dirty: true })
  file().edit(board('保留修改'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(await file().save()).toBe(false)
  expect(writes).toHaveLength(1)
  expect(file().doc).toEqual(board('保留修改'))
  read.mockResolvedValueOnce(Response.json({ ...initial, version: 'other', document: board('外部修改') }))
  await file().reload()
  expect(file()).toMatchObject({ doc: board('外部修改'), canUndo: false, dirty: false, problem: '' })
  file().edit(board('继续编辑'))
  await vi.advanceTimersByTimeAsync(700)
  expect(writes[1]).toMatchObject({ version: 'other', document: board('继续编辑') })
})

it('文字未失焦时自动保存，结束编辑只记一次撤销，等值的最终快照不重复写', async () => {
  const { file, writes } = await open()
  file().preview(board('没写完'))
  expect(file()).toMatchObject({ doc: blank, canUndo: false, dirty: true })
  await vi.advanceTimersByTimeAsync(700)
  file().preview(board('完成'))
  await vi.advanceTimersByTimeAsync(700)
  expect(file()).toMatchObject({ doc: blank, canUndo: false, dirty: false })
  file().recordDraft(board('完成'))
  expect(file()).toMatchObject({ doc: board('完成'), canUndo: true, dirty: false })
  expect(await file().save(undefined, true)).toBe(true)
  expect(writes.map(w => w.document)).toEqual([board('没写完'), board('完成')])
  file().travel(false)
  expect(file()).toMatchObject({ doc: blank, canUndo: false, canRedo: true })
  await vi.advanceTimersByTimeAsync(700)
  expect(writes[2]).toMatchObject({ version: 'v2', document: blank })
})

it('取消输入时恢复历史快照，已经在写的预览返回后也能恢复原文', async () => {
  const { file, writes, write } = await open({ ...initial, document: board('原文'), version: 'old' })
  const pendingWrite = pending()
  write.mockReturnValueOnce(pendingWrite.response)
  file().preview(board('已放弃'))
  await vi.advanceTimersByTimeAsync(700)
  file().preview()
  await vi.advanceTimersByTimeAsync(700)
  expect(writes).toHaveLength(1)
  pendingWrite.resolve(Response.json({ ...initial, version: 'draft', document: board('已放弃') }))
  await vi.advanceTimersByTimeAsync(1)
  expect(writes[1]).toMatchObject({ version: 'draft', document: board('原文') })
  expect(file()).toMatchObject({ doc: board('原文'), canUndo: false, dirty: false })
})

it('预览未落盘时取消、编辑或撤销重做都会清除预览', async () => {
  const { file, writes } = await open()
  file().preview(board('取消'))
  file().preview()
  await vi.advanceTimersByTimeAsync(1000)
  expect(writes).toHaveLength(0)
  file().preview(board('编辑前'))
  file().edit(board('新绘图'))
  await vi.advanceTimersByTimeAsync(700)
  file().preview(board('撤销前'))
  file().travel(false)
  await vi.advanceTimersByTimeAsync(700)
  file().preview(board('重做前'))
  file().travel(true)
  await vi.advanceTimersByTimeAsync(700)
  expect(writes.map(w => w.document)).toEqual([board('新绘图'), blank, board('新绘图')])
})

it('写入前断开资产库，暂停计时并保留失焦时的草稿，恢复后重新排队', async () => {
  const { file, session, writes, access } = await open()
  file().edit(board('未完成'))
  session.configure({ ...access, disabled: true })
  file().recordDraft(board('失焦'))
  expect(file()).toMatchObject({ locked: true, dirty: true })
  expect(await file().save()).toBe(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toHaveLength(0)
  session.configure({ ...access, homeVersion: 'new-home' })
  await vi.advanceTimersByTimeAsync(700)
  expect(writes).toEqual([{ homeVersion: 'new-home', version: null, document: board('失焦') }])
})

it('重新读取失败时保留草稿、禁止写入，读取到只读文件后也不能保存', async () => {
  const { file, read, writes } = await open()
  file().edit(board('本地草稿'))
  read.mockRejectedValueOnce(new TypeError('offline'))
  await file().reload()
  expect(file()).toMatchObject({ doc: board('本地草稿'), dirty: true, locked: true, canRetry: false })
  expect(await file().save()).toBe(false)
  read.mockResolvedValueOnce(Response.json({ ...initial, version: 'other', readOnly: true, document: board('只读') }))
  await file().reload()
  file().edit(board('不能提交'))
  expect(file()).toMatchObject({ doc: board('只读'), locked: true, dirty: false })
  expect(await file().save()).toBe(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toHaveLength(0)
})

it('离开后丢弃排队任务，旧请求完成时不再刷新项目或发出成功通知', async () => {
  const { file, session, access, messages, write, writes } = await open()
  const refresh = vi.fn()
  session.configure({ ...access, refresh })
  const first = pending()
  write.mockReturnValueOnce(first.response)
  file().edit(board('旧项目'))
  const result = file().save()
  file().edit(board('旧项目又改了'))
  session.close()
  first.resolve(Response.json({ ...initial, version: 'v1', document: board('旧项目') }))
  expect(await result).toBe(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toHaveLength(1)
  expect(refresh).not.toHaveBeenCalled()
  expect(messages).toEqual([])
})

it('发送后丢失响应，即使撤销回旧版，也要等重试确认磁盘状态再报成功', async () => {
  const { file, write, writes, messages } = await open({ ...initial, version: 'old', document: board('原文') })
  write.mockRejectedValueOnce(new TypeError('connection closed'))
  file().edit(board('可能已写入'))
  const first = file().save()
  file().travel(false)
  expect(await first).toBe(false)
  expect(file()).toMatchObject({ dirty: true, canRetry: true, doc: board('原文') })
  expect(messages).toEqual([])
  expect(await file().save()).toBe(true)
  expect(writes[1]).toMatchObject({ version: 'old', document: board('原文') })
  expect(file()).toMatchObject({ dirty: false, canRetry: false, problem: '' })
})

it('服务器明确拒绝后撤销回已保存版本，立即保存可以清除失败状态并继续自动保存', async () => {
  const { file, write, writes } = await open()
  write.mockResolvedValueOnce(Response.json({ error: '超出大小限制' }, { status: 400 }))
  file().edit(board('错误内容'))
  expect(await file().save()).toBe(false)
  file().travel(false)
  expect(await file().save()).toBe(true)
  expect(file()).toMatchObject({ dirty: false, canRetry: false, problem: '' })
  expect(writes).toHaveLength(1)
  file().edit(board('新的内容'))
  await vi.advanceTimersByTimeAsync(700)
  expect(writes[1]).toMatchObject({ version: null, document: board('新的内容') })
})

it('写请求在途时重新读取不丢弃刚输入的内容，不使用旧版本发起并行写入', async () => {
  const { file, write, writes } = await open()
  const first = pending()
  write.mockReturnValueOnce(first.response)
  file().edit(board('正在写入'))
  const saving = file().save()
  file().edit(board('尚未发出'))
  await file().reload()
  expect(file()).toMatchObject({ doc: board('尚未发出'), saving: true })
  expect(writes).toHaveLength(1)
  first.resolve(Response.json({ ...initial, version: 'first', document: board('正在写入') }))
  expect(await saving).toBe(true)
  expect(writes[1]).toMatchObject({ version: 'first', document: board('尚未发出') })
})

it('手动保存无需写入时，如果已经切出当前项目也不发送过期通知', async () => {
  const { file, session, messages } = await open()
  const saving = file().save()
  session.close()
  expect(await saving).toBe(false)
  expect(messages).toEqual([])
})

it('未拿到写入版本不能确认保存，重试使用原有版本', async () => {
  const { file, write, writes, messages } = await open({ ...initial, version: 'old', document: board('原文') })
  write.mockResolvedValueOnce(Response.json({ readOnly: false, document: board('新内容') }))
  file().edit(board('新内容'))
  expect(await file().save()).toBe(false)
  expect(file()).toMatchObject({ dirty: true, canRetry: true })
  expect(messages).toEqual([])
  expect(await file().save()).toBe(true)
  expect(writes[1]).toMatchObject({ version: 'old', document: board('新内容') })
})

it('重读期间触发的旧编辑和保存不得使用新文件的版本号写回', async () => {
  const { file, read, writes, session, access } = await open()
  const old = file()
  read.mockResolvedValueOnce(Response.json({ ...initial, version: 'v2', document: board('重读后') }))
  await file().reload()
  old.edit(board('剪贴板中的旧内容'))
  old.recordDraft(board('过期的上传'))
  old.preview(board('未结束的编辑'))
  expect(await old.save(board('旧稿'))).toBe(false)
  await vi.advanceTimersByTimeAsync(1500)
  expect(file().doc).toEqual(board('重读后'))
  expect(writes).toHaveLength(0)
  const active = file()
  session.configure({ ...access, disabled: true })
  active.edit(board('只读时的粘贴'))
  expect(file().doc).toEqual(board('重读后'))
})

it('服务端发布后复核可能失败，503 响应仍保留未确认状态，不能直接报告保存成功', async () => {
  const { file, write, writes } = await open({ ...initial, version: 'v0', document: board('原文') })
  write.mockResolvedValueOnce(Response.json({ error: '文件写入后复核失败' }, { status: 503 }))
  file().edit(board('新文'))
  expect(await file().save()).toBe(false)
  file().travel(false)
  expect(file().dirty).toBe(true)
  expect(await file().save()).toBe(true)
  expect(writes[1]).toMatchObject({ version: 'v0', document: board('原文') })
})

it('画板退到后台时立刻保存当前草稿，不结束文字编辑，也不自动重发失败请求', async () => {
  const { session, file, writes, messages, write } = await open()
  file().preview(board('短暂停顿'))
  expect(writes).toHaveLength(0)
  await session.background()
  expect(writes.map(w => w.document)).toEqual([board('短暂停顿')])
  expect(file().doc).toEqual(blank)
  expect(messages).toEqual([])
  file().preview(board('继续输入'))
  write.mockRejectedValueOnce(new TypeError())
  await session.background()
  expect(file().canRetry).toBe(true)
  await session.background()
  await vi.advanceTimersByTimeAsync(5000)
  expect(writes).toHaveLength(2)
  expect((await file().save())).toBe(true)
  expect(writes.at(-1)?.document).toEqual(board('继续输入'))
})
