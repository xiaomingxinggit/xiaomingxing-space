import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, isAbsolute } from 'node:path'
import type { Folders, Mutation, Snapshot } from '../shared/vault'
import { addProgress, editMilestone, updateProperty, updateSection } from '../shared/project-markdown.ts'
import { containingProjectFolder, isClosed, projectDirectory, projectHome, projectStatuses } from '../shared/projects.ts'
import { changeProjectStatus, makeNote, moveTask, parseNote, toggleTask } from './markdown.ts'
import { StorageError, VaultStorage } from './storage.ts'
import { Catalog, indexWarning, outside } from './catalog.ts'
import { ActivityLog } from './activity.ts'
import { AttachmentLibrary } from './attachments.ts'

const folders: Folders = {
  inbox: '00_Inbox',
  daily: '01_Daily',
  dailyFormat: 'YYYY/MM/YYYY-MM-DD',
  notes: '02_Knowledge',
  projects: '03_Projects',
  bookmarks: '04_Resources/Articles',
}

function allowed(req: IncomingMessage, token: string, params: URLSearchParams) {
  const { host, origin } = req.headers
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
  const expected = ['localhost', '127.0.0.1', '[::1]'].map(h => h + ':' + req.socket.localPort)
  if (!local || !host || !expected.includes(host) || (origin && origin !== 'http://' + host)) return false
  if (req.method === 'GET') return req.headers['x-space'] === 'vault'
    || (params.has('asset') && req.headers['sec-fetch-site'] === 'same-origin')
  return req.method === 'POST' && origin === 'http://' + host && req.headers['x-space'] === token
    && req.headers['content-type']?.split(';')[0] === (params.has('upload') ? 'application/octet-stream' : 'application/json')
}

function validate<T>(fn: () => T) {
  try {
    return fn()
  } catch (error) {
    throw new StorageError(400, error instanceof Error ? error.message : '请检查输入内容')
  }
}

async function readMutation(req: IncomingMessage): Promise<Mutation> {
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4 * 1024 * 1024) throw new StorageError(400, '本次提交超过 4 MB，请在 Obsidian 中编辑。')
    buffers.push(chunk)
  }
  const bad = new StorageError(400, '请检查提交的文件和内容。')
  let m: Mutation
  try {
    m = JSON.parse(Buffer.concat(buffers).toString())
  } catch {
    throw bad
  }
  const validState = (state: unknown) => state === 'todo' || state === 'doing' || state === 'done'
  if (m?.action === 'create') {
    if (!m.input || typeof m.input.kind !== 'string') throw bad
    if (m.input.state !== undefined && !validState(m.input.state)) throw bad
    return m
  }
  if (typeof m?.path !== 'string' || typeof m.version !== 'string') throw bad
  if (m.action === 'projectStatus' && typeof m.status === 'string' && Object.hasOwn(projectStatuses, m.status)
    && (m.reason === undefined || typeof m.reason === 'string')) return m
  if (m.action === 'projectInfo' && (m.mode === undefined || m.mode === 'goal' || m.mode === 'ongoing')
    && (m.goal === undefined || typeof m.goal === 'string') && (m.goal !== undefined || m.mode !== undefined)) return m
  if (m.action === 'projectProgress' && typeof m.message === 'string' && m.message.length <= 500) return m
  if (m.action === 'milestone' && typeof m.milestone?.name === 'string' && m.milestone.name.length <= 120
    && typeof m.milestone.date === 'string' && typeof m.milestone.done === 'boolean'
    && (m.index === undefined ? !m.milestone.done : Number.isInteger(m.index) && m.index >= 0)) return m
  if (m.action === 'projectDocument' && typeof m.title === 'string' && typeof m.body === 'string') return m
  if (m.action === 'toggle' && Number.isInteger(m.line) && typeof m.done === 'boolean') return m
  if (m.action === 'move' && Number.isInteger(m.line) && validState(m.state)) return m
  if (m.action === 'append' && typeof m.title === 'string' && (m.state === undefined || validState(m.state))) return m
  if (m.action === 'save' && typeof m.raw === 'string' && !m.raw.includes('\0')) return m
  throw bad
}

async function write(store: VaultStorage, m: Mutation, today: string) {
  if (m.action === 'create') {
    const { path, raw } = validate(() => makeNote(m.input, folders, today))
    if (m.input.kind === 'projects') return store.createProject(path, raw)
    return store.create(path, raw, m.input.kind !== 'daily')
  }
  if (m.action === 'projectDocument') {
    const dir = projectDirectory(m.path, folders.projects)
    if (!dir) throw new StorageError(400, '请选择有效的项目文件夹。')
    const note = validate(() => makeNote({ kind: 'notes', title: m.title, body: m.body },
      { ...folders, notes: dir + '/资料' }, today))
    return store.create(note.path, note.raw, true, m)
  }
  const isTask = m.action === 'toggle' || m.action === 'move' || m.action === 'append'
  const folder = isTask && containingProjectFolder(m.path, folders.projects)
  return store.update(m.path, m.version, (original, owner) => validate(() => {
    const eol = original.includes('\r\n') ? '\r\n' : '\n'
    if (m.action === 'save') {
      // textarea 会把 CRLF 标准化为 LF，编码标记和换行风格沿用原件。
      const bom = original.startsWith('\uFEFF') ? '\uFEFF' : ''
      return bom + m.raw.replace(/^\uFEFF/, '').replace(/\r?\n/g, eol)
    }
    const before = parseNote({ path: m.path, raw: original, version: m.version, readOnly: false, mtime: 0 }, folders)
    if (!isTask) {
      if (before.kind !== 'projects') throw new Error('文件不是项目主页。')
      if (m.action === 'projectStatus') return changeProjectStatus(before, m.status, today, m.reason)
      if (m.action === 'projectInfo') {
        const next = m.mode ? updateProperty(original, 'mode', m.mode) : original
        return m.goal === undefined ? next : updateSection(next, '项目目标', m.goal)
      }
      if (isClosed(before.status)) throw new Error('项目已结束，请先恢复为进行中。')
      if (m.action === 'projectProgress') return addProgress(original, m.message, today)
      return editMilestone(original, m.milestone, today, m.index)
    }
    const project = owner ? parseNote(owner, folders) : before
    if (project.kind === 'projects' && isClosed(project.status)) throw new Error('项目已结束，请先恢复为进行中。')
    if (m.action === 'toggle') return toggleTask(original, m.line, m.done)
    if (m.action === 'move') return moveTask(original, m.line, m.state)
    const { raw } = makeNote({ kind: 'tasks', title: m.title, state: m.state, day: m.day }, folders, today)
    const separator = original && !original.endsWith('\n') ? eol : ''
    const isHome = projectDirectory(m.path, folders.projects)
    const next = isHome ? updateSection(original, '任务', raw, true) : original + separator + raw.replace(/\n/g, eol)
    const note = parseNote({ raw: next, path: m.path, readOnly: false, version: '', mtime: 0 }, folders)
    if (note.tasks.length !== before.tasks.length + 1) {
      throw new Error('文件末尾处于代码块或属性区中，请先检查 Markdown。')
    }
    return next
  }), folder ? folder + '/' + projectHome : undefined)
}

export function validBackup(dir: string) {
  return outside(process.cwd(), dir)
}

export function vaultHandler(root: string, backup: string, config: { indexDir: string; displayName: string }) {
  const token = randomBytes(32).toString('hex')
  const store = root && isAbsolute(root) ? new VaultStorage(root, backup) : null
  const index = new Catalog(root, config.indexDir, folders)
  const updates = new ActivityLog(root, config.indexDir)
  const attachments = new AttachmentLibrary()

  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const params = new URL(req.url ?? '/', 'http://localhost').searchParams
      if (!allowed(req, token, params)) throw new StorageError(403, '请在本机刷新工作台后重试。')
      if (!store) throw new StorageError(503, '请在 .env.local 中设置 SPACE_VAULT 的绝对路径并重启服务。')
      if (!validBackup(backup)) throw new StorageError(503, '请将 SPACE_BACKUP 设为仓库外的绝对路径。')
      const today = new Date().toLocaleDateString('sv-SE')
      if (req.method === 'GET') {
        const asset = params.get('asset')
        if (asset !== null) return await attachments.serve(asset, params.has('download'), store, req, res)
        const query = params.get('q')?.trim()
        if (query) {
          const indexed = index.search(query)
          if (indexed) return res.end(JSON.stringify(indexed))
        }
        const scan = await store.scan()
        const result = index.sync(scan.files)
        if (query) {
          const lower = query.toLowerCase()
          const paths = index.search(query) ?? result.files
            .filter(f => (f.path + '\n' + f.raw).toLowerCase().includes(lower)).map(f => f.path)
          return res.end(JSON.stringify(paths))
        }
        if (result.index === 'files') scan.warnings.push(indexWarning)
        const snapshot: Snapshot = {
          ...scan, ...result, attachments: attachments.sync(scan.attachments),
          name: basename(root), displayName: config.displayName, folders, today, token,
        }
        try {
          snapshot.activity = updates.sync(scan.files, today)
        } catch {
          snapshot.warnings.push('更新记录不可用，热力图暂按文件最后修改日期统计。')
        }
        res.end(JSON.stringify(snapshot))
      } else if (params.has('upload')) {
        const path = params.get('project')
        if (path !== null && !projectDirectory(path, folders.projects)) throw new StorageError(400, '请选择项目文件夹。')
        const saved = await store.upload(params.get('upload')!, req, path ? { path, version: params.get('version') ?? '' } : undefined)
        res.end(JSON.stringify({ path: saved }))
      } else {
        const saved = await write(store, await readMutation(req), today)
        try {
          updates.sync([saved], today, true)
        } catch {
          // 文件已保存，下一次完整扫描会重试记录并提示持续故障。
        }
        res.end(JSON.stringify(index.update(saved)))
      }
    } catch (error) {
      if (res.headersSent || res.destroyed) return
      const problem = error instanceof StorageError ? error : new StorageError(503, '无法访问本地资产库。')
      res.statusCode = problem.status
      res.end(JSON.stringify({ error: problem.message }))
    }
  }
}
