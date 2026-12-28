import { createHash } from 'node:crypto'
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { vaultHandler } from '../server/api'
import type { CanvasDocument, CanvasState } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { groupProjects } from '../shared/projects'
import type { Snapshot } from '../shared/vault'

const dir = '03_Projects/小屋'
const home = dir + '/项目主页.md'
const board = dir + '/项目画板.canvas'
const legacy = dir + '/项目画布.canvas'
const original = '---\nstatus: active\n---\n# 小屋\n- [ ] 铺地板'
const blank: CanvasDocument = { spaceBoard: 1, nodes: [], edges: [] }
const note = { id: 'a', type: 'text', shape: 'sticky', text: '灵感', x: -50, y: 10, width: 160, height: 128 } as const
let root: string, tmp: string, origin: string, close: () => Promise<void>, snapshot: Snapshot

async function getSnapshot(): Promise<Snapshot> {
  return (await fetch(origin + '/api/vault', { headers: { 'X-Space': 'vault' } })).json()
}
function request(payload?: unknown, path = home) {
  return fetch(origin + '/api/vault?canvas=' + encodeURIComponent(path), {
    method: payload ? 'POST' : 'GET', body: payload ? JSON.stringify(payload) : undefined,
    headers: { Origin: origin, 'X-Space': payload ? snapshot.token : 'vault', 'Content-Type': 'application/json' },
  })
}
function prepare(document: CanvasDocument = blank) {
  const project = groupProjects(snapshot.files, snapshot.attachments, '03_Projects')[0]
  return { homeVersion: project.home.version, version: null, document }
}
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'space-canvas-'))
  root = join(tmp, 'Vault')
  await mkdir(join(root, dir), { recursive: true })
  await writeFile(join(root, home), original)
  const server = createServer(vaultHandler(root, join(tmp, 'backup'), { indexDir: join(tmp, 'index'), displayName: '测试' }))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('端口不可用')
  origin = 'http://127.0.0.1:' + address.port
  close = () => new Promise(resolve => server.close(() => resolve()))
  snapshot = await getSnapshot()
})
afterEach(async () => {
  await close?.()
  await rm(tmp, { recursive: true, force: true })
})

it('有任务和旧文件的项目也从空白画板开始，浏览无写入，首次保存允许空白，修改有库外备份', async () => {
  const old = Buffer.from([0, 255, 1])
  await writeFile(join(root, legacy), old)
  const empty = await request()
  expect(await empty.json()).toEqual({ version: null, document: blank, readOnly: false })
  expect((await readdir(join(root, dir))).sort()).toEqual(['项目主页.md', '项目画布.canvas'])
  const prior = await getSnapshot()
  const [project] = groupProjects(prior.files, prior.attachments, '03_Projects')
  expect(project.attachments).toEqual([])
  expect(project.canvas).toBeUndefined()
  const data = prepare()
  const res = await request(data)
  expect(res.status).toBe(200)
  const saved: CanvasState = await res.json()
  expect(saved.version).toBeTruthy()
  expect(saved.document).toEqual(data.document)
  const path = join(root, board)
  const raw = await readFile(path, 'utf8')
  expect(JSON.parse(raw)).toEqual(data.document)
  expect(await (await request()).json()).toEqual(saved)
  const document: CanvasDocument = { ...blank, nodes: [note] }
  const revised = await request({ ...data, version: saved.version, document })
  expect(revised.status).toBe(200)
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(document)
  const [id] = await readdir(join(tmp, 'backup'))
  expect(await readFile(join(tmp, 'backup', id, board), 'utf8')).toBe(raw)
  expect(await readFile(join(root, home), 'utf8')).toBe(original)
  expect(await readFile(join(root, legacy))).toEqual(old)
  await writeFile(join(root, dir, '草图.canvas'), '自定义文件')
  const next = await getSnapshot()
  expect(next.files).toHaveLength(1)
  expect(next.attachments.map(item => item.path).sort()).toEqual([legacy, board, dir + '/草图.canvas'].sort())
  const [updated] = groupProjects(next.files, next.attachments, '03_Projects')
  expect(updated.canvas?.path).toBe(board)
  expect(updated.attachments.map(item => item.path)).toEqual([dir + '/草图.canvas'])
})

it('保留用户创建的图形、笔迹、表格、连线和样式，读取时不补项目节点', async () => {
  const document: CanvasDocument = {
    spaceBoard: 1,
    nodes: [
      { ...note, x: -10_000_000, y: 10_000_000, width: 10_000, height: 10_000,
        fill: 'transparent', ink: '#aBc123', bold: false, size: 8, align: 'right', stroke: 0 },
      { ...note, id: 'b', shape: 'anchor', text: '', width: 1, height: 1 },
      { ...note, id: 'c', shape: 'pen', text: '', points: [[0, 1], [0.25, 0.75]], color: '#123ABC', stroke: 16 },
      { ...note, id: 'dot', shape: 'pen', text: '', points: [[0.5, 0.5]] },
      { ...note, id: 'd', shape: 'table', rows: 2, cols: 2, text: '日程\t准备\n周日\t🌱', size: 128 },
      { ...note, id: 'e', shape: 'table', rows: 24, cols: 24, text: '' },
    ],
    edges: [
      { id: 'ab', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', fromEnd: 'none',
        toEnd: 'arrow', label: '下一步', color: '#643EFF', line: 'elbow', mind: false },
    ],
  }
  expect((await request(prepare(document))).status).toBe(200)
  expect((await (await request()).json()).document).toEqual(document)
  expect(JSON.parse(await readFile(join(root, board), 'utf8'))).toEqual(document)
})

it('拒绝越界尺寸、无效样式、非规范笔迹和超出表格范围的单元格', async () => {
  const pen = { shape: 'pen', text: '' }
  const table = { shape: 'table', rows: 2, cols: 2 }
  for (const change of [
    { id: '' }, { id: '无效/标识' }, { id: 'x'.repeat(161) }, { type: 'link' }, { file: home },
    { extra: true }, { text: null }, { text: '\0' }, { text: '\ud800' }, { shape: 'other' },
    { x: 10_000_001 }, { y: -10_000_001 }, { x: NaN }, { width: 0 }, { width: 10_001 }, { height: 2.5 },
    { shape: 'anchor', width: 2, height: 1 }, { shape: 'anchor', width: 1, height: 3 },
    { size: 7 }, { size: 129 }, { size: '20' }, { stroke: -1 }, { stroke: 17 }, { stroke: 0.5 },
    { color: '3' }, { color: 'transparent' }, { fill: 'url(#pattern)' }, { ink: '#ff0' }, { ink: null },
    { bold: 1 }, { align: 'start' }, { points: [[0, 1]] }, { rows: 1 }, { cols: 1 },
    pen, { ...pen, points: [] }, { ...pen, points: [[0, 0, 0]] }, { ...pen, points: [['0', 1]] },
    { ...pen, points: [[0, 1.01]] }, { ...pen, points: [[-1, 0]] }, { ...pen, points: [[0, Infinity]] },
    { shape: 'table' }, { ...table, rows: 0 }, { ...table, cols: 25 }, { ...table, rows: 1.5 },
    { ...table, text: '1\n2\n3' }, { ...table, text: '1\t2\t3' },
  ]) {
    const document = { ...blank, nodes: [{ ...note, ...change }] }
    expect.soft(() => readCanvas(document, home), JSON.stringify(change)).toThrow()
  }
  const bad = { ...blank, nodes: [{ ...note, fill: 'url(https://example.com)' }] }
  expect((await request(prepare(bad))).status).toBe(400)
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})

it('拒绝重复标识、悬空、自连和不支持的连线属性', () => {
  const nodes = [note, { ...note, id: 'b' }]
  const edge = { id: 'ab', fromNode: 'a', toNode: 'b' }
  for (const change of [
    { id: 'a' }, { fromNode: 'b' }, { toNode: 'none' }, { line: 'custom' }, { fromSide: 'middle' },
    { toEnd: 'dot' }, { mind: 'yes' }, { color: 'blue' }, { label: false }, { label: '\0' }, { extra: 'custom' },
  ]) {
    const document = { ...blank, nodes, edges: [{ ...edge, ...change }] }
    expect.soft(() => readCanvas(document, home), JSON.stringify(change)).toThrow()
  }
  expect(() => readCanvas({ ...blank, nodes: [note, note] }, home)).toThrow()
  expect(() => readCanvas({ ...blank, nodes, edges: [edge, edge] }, home)).toThrow()
})

it('画板只能引用当前项目内的安全路径，不能越界、拼接或伪装文件节点', async () => {
  const image = { id: 'img', type: 'file', x: 0, y: 0, width: 128, height: 128, file: dir + '/附件/图片.png' }
  for (const file of ['03_Projects/小屋二/附件/a.png', '../a.png', dir + '/../a.png', dir + '/.目录/a.png',
    dir + '/附件\\a.png', dir + '//a.png', dir + '/a.png:data', dir + '/图./a.png', dir + '/NUL.png']) {
    const document = { ...blank, nodes: [{ ...image, file }] }
    expect.soft((await request({ ...prepare(), document })).status, file).toBe(400)
  }
  expect(() => readCanvas({ ...blank, nodes: [{ ...image, text: '伪装' }] }, home)).toThrow()
  expect(() => readCanvas({ ...blank, nodes: [{ ...image, shape: 'table' }] }, home)).toThrow()
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})

it('两个窗口首次保存只有一个成功，Obsidian 改动后拒绝用旧版本覆盖', async () => {
  const data = prepare()
  const results = await Promise.all([request(data), request(data)])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  const saved = await results.find(r => r.ok)!.json()
  const path = join(root, board)
  const fromObsidian = JSON.stringify(data.document) + '\n\n'
  await writeFile(path, fromObsidian)
  expect((await request({ ...data, version: saved.version })).status).toBe(409)
  expect(await readFile(path, 'utf8')).toBe(fromObsidian)
  await writeFile(join(root, home), original + '\n外部更新')
  expect((await request({ ...data, version: (await (await request()).json()).version })).status).toBe(409)
})

it('即使提交同名文件的正确版本也拒绝覆盖陌生文件、旧图和不支持的内容', async () => {
  const path = join(root, board)
  const oldGraph = { nodes: [{ id: 'sp-project', type: 'file', file: home, x: 0, y: 0, width: 100, height: 80 }], edges: [] }
  for (const raw of ['原有内容', '{"nodes":[],"edges":[]}', JSON.stringify(oldGraph),
    JSON.stringify({ ...blank, spaceBoard: 2 }), JSON.stringify({ ...blank, plugin: {} }),
    JSON.stringify({ ...blank, nodes: [{ ...note, shape: 'custom' }] })]) {
    await writeFile(path, raw)
    const version = createHash('sha256').update(raw).digest('hex')
    expect((await request()).status, raw).toBe(400)
    expect((await request({ ...prepare(), version })).status, raw).toBe(400)
    expect(await readFile(path, 'utf8')).toBe(raw)
  }
})

it('提交内容不是 UTF-8 时拒绝保存，避免无效字节被替换为乱码', async () => {
  const bytes = Buffer.from(JSON.stringify(prepare({ ...blank, nodes: [{ ...note, text: 'data' }] })))
  bytes[bytes.indexOf('"data"') + 1] = 0xff
  const reply = await fetch(origin + '/api/vault?canvas=' + encodeURIComponent(home), {
    method: 'POST', body: bytes,
    headers: { Origin: origin, 'X-Space': snapshot.token, 'Content-Type': 'application/json' },
  })
  expect(reply.status).toBe(400)
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})

it('拒绝硬链接、伪造路径、超限画板和缺失版本', async () => {
  const data = prepare()
  for (const path of ['../项目主页.md', '03_Projects/../项目主页.md', dir + '/其他.md', dir + '/资料/项目主页.md']) {
    expect((await request(undefined, path)).ok).toBe(false)
    expect((await request(data, path)).ok).toBe(false)
  }
  expect((await request({ ...data, document: { nodes: [], edges: [] } })).status).toBe(400)
  expect((await request({ ...data, version: undefined })).status).toBe(400)
  expect((await request({ ...data, homeVersion: undefined })).status).toBe(400)
  const path = join(root, board)
  const huge = { ...blank, nodes: [{ ...note, text: 'a'.repeat(4 * 1024 * 1024) }] }
  expect((await request(prepare(huge))).status).toBe(400)
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
  await writeFile(path, JSON.stringify(huge))
  expect((await request()).status).toBe(400)
  await rm(path)
  await link(join(root, home), path)
  expect((await request()).ok).toBe(false)
  expect((await request(data)).ok).toBe(false)
})

it.each(['completed', 'stopped'])('已结束的项目 %s 可查看已保存的画板，拒绝修改', async status => {
  const document = { ...blank, nodes: [note] }
  const { version } = await (await request(prepare(document))).json()
  await writeFile(join(root, home), original.replace('active', status))
  snapshot = await getSnapshot()
  expect(await (await request()).json()).toEqual({ version, document, readOnly: true })
  expect((await request({ ...prepare(), version })).status).toBe(403)
  expect(JSON.parse(await readFile(join(root, board), 'utf8'))).toEqual(document)
})

it.each([home, board])('文件 %s 只读时返回画板内容且拒绝保存', async file => {
  const { version } = await (await request(prepare())).json()
  await chmod(join(root, file), 0o444)
  try {
    expect(await (await request()).json()).toEqual({ version, document: blank, readOnly: true })
    expect((await request({ ...prepare({ ...blank, nodes: [note] }), version })).status).toBe(403)
    expect(JSON.parse(await readFile(join(root, board), 'utf8'))).toEqual(blank)
  } finally {
    await chmod(join(root, file), 0o644)
  }
})

function upload(name: string, body: string, params: Record<string, string> = { project: home, version: prepare().homeVersion }) {
  return fetch(origin + '/api/vault?' + new URLSearchParams({ upload: name, ...params }), {
    method: 'POST', body, headers: { Origin: origin, 'X-Space': snapshot.token, 'Content-Type': 'application/octet-stream' },
  })
}

it('画板复用项目上传，图片、视频和文档保留原件，重名另存，不自动保存画板', async () => {
  const video = 'z'.repeat(4 * 1024 * 1024 + 1)
  for (const [name, body, actual = name] of [['图片.png', '图片\0'], ['图片.png', '另一张', '图片 (2).png'],
    ['回放.mp4', video], ['目录.pdf', '文档'], ['草稿.md', '# 草稿\n- [ ] 不应生成任务']]) {
    const result = await upload(name, body)
    const path = dir + '/附件/' + actual
    expect(result.status, name).toBe(200)
    expect(await result.json()).toEqual({ path })
    expect(await readFile(join(root, path), 'utf8')).toBe(body)
  }
  expect(await readFile(join(root, home), 'utf8')).toBe(original)
  const next = await getSnapshot()
  const [project] = groupProjects(next.files, next.attachments, '03_Projects')
  expect(project.attachments).toHaveLength(5)
  expect(project).not.toHaveProperty('files')
  expect(project.total).toBe(0)
  expect(project.legacy.flatMap(f => f.tasks.map(t => t.label))).toEqual(['铺地板'])
  expect(await (await request()).json()).toMatchObject({ document: blank, version: null })
  expect(await readdir(join(root, dir))).not.toContain('项目画板.canvas')
  const document: CanvasDocument = {
    ...blank,
    nodes: project.attachments.map(({ path }, i) =>
      ({ id: 'file-' + i, x: 160 * i, y: 0, width: 128, height: 80, type: 'file', file: path })),
  }
  expect((await request(prepare(document))).status).toBe(200)
  expect(await (await request()).json()).toMatchObject({ document })
})

it('不再接受画板专用上传地址和指定目录的请求，不误写公共附件', async () => {
  const version = prepare().homeVersion
  const invalid: Record<string, string>[] = [
    { canvasItem: home, kind: 'attachment', version, parent: '附件' }, { project: home, version, parent: '资料' }, { version },
  ]
  for (const params of invalid) {
    expect((await upload('草图.jpg', '图片', params)).status).toBe(400)
  }
  expect(await readdir(root)).toEqual(['03_Projects'])
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})

it('拒绝过期和已结束项目的上传', async () => {
  await writeFile(join(root, home), original.replace('active', 'stopped'))
  expect((await upload('过期.png', '图片')).status).toBe(409)
  snapshot = await getSnapshot()
  expect((await upload('结束.png', '图片')).status).toBe(403)
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})
