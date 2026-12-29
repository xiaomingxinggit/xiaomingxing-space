import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, isAbsolute } from 'node:path'
import type { DeleteDaily, DeleteProject, Folders, Mutation, Note, Snapshot, SourceFile } from '../shared/vault'
import { readCanvas, type CanvasState } from '../shared/canvas-format.ts'
import { canTrashDaily, entryDate } from '../shared/daily.ts'
import { addProgress, appendDailyTodo, editMilestone, updateProperty, updateSection } from '../shared/project-markdown.ts'
import { containingProjectFolder, isClosed, isProjectAttachment, projectDirectory, projectHome, projectStatuses } from '../shared/projects.ts'
import { changeProjectStatus, deleteTask, makeNote, moveTask, parseNote, taskLine, toggleTask } from './markdown.ts'
import { conflict, readText, safeName, StorageError, validate, VaultStorage } from './storage.ts'
import { projectRecord } from '../shared/project-files.ts'
import { writeProject } from './project-actions.ts'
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

async function readBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readText(req)
  try {
    return JSON.parse(raw)
  } catch {
    throw new StorageError(400, '请检查提交的文件和内容。')
  }
}

async function readMutation(req: IncomingMessage): Promise<Mutation | DeleteProject | DeleteDaily> {
  const m = await readBody(req) as Mutation | DeleteProject | DeleteDaily
  const bad = new StorageError(400, '请检查提交的文件和内容。')
  const validState = (state: unknown) => state === 'todo' || state === 'doing' || state === 'done'
  if (m?.action === 'create') {
    if (!m.input || typeof m.input.kind !== 'string') throw bad
    if (m.input.day !== undefined && typeof m.input.day !== 'string') throw bad
    if (m.input.state !== undefined && !validState(m.input.state)) throw bad
    return m
  }
  if (typeof m?.path !== 'string' || typeof m.version !== 'string') throw bad
  if (m.action === 'deleteDaily' && Number.isFinite(m.mtime)) return m
  if (m.action === 'deleteProject' && Number.isFinite(m.mtime) && (m.scope === 'folder' || m.scope === 'file')) return m
  if (m.action === 'projectStatus' && typeof m.status === 'string' && Object.hasOwn(projectStatuses, m.status)
    && (m.reason === undefined || typeof m.reason === 'string')) return m
  if (m.action === 'projectInfo' && (m.mode === undefined || m.mode === 'goal' || m.mode === 'ongoing')
    && (m.goal === undefined || typeof m.goal === 'string') && (m.goal !== undefined || m.mode !== undefined)) return m
  if (m.action === 'projectProgress' && typeof m.message === 'string' && m.message.length <= 500) return m
  if (m.action === 'projectTree' || m.action === 'importProjectTasks') {
    if (m.progressVersion !== null && typeof m.progressVersion !== 'string') throw bad
    if (m.action === 'projectTree') {
      const kind: unknown = m.op?.kind
      if (typeof kind !== 'string' || kind === 'import') throw bad
    } else if (!Array.isArray(m.sources) || !m.sources.length
      || m.sources.some(file => typeof file?.path !== 'string' || typeof file.version !== 'string')) throw bad
    return m
  }
  if (m.action === 'milestone' && typeof m.milestone?.name === 'string' && m.milestone.name.length <= 120
    && typeof m.milestone.date === 'string' && typeof m.milestone.done === 'boolean'
    && (m.record !== undefined
      ? m.index === undefined && typeof m.record?.path === 'string' && typeof m.record.version === 'string'
      : m.index === undefined ? !m.milestone.done : Number.isInteger(m.index) && m.index >= 0)) return m
  if (m.action === 'toggle' && Number.isInteger(m.line) && typeof m.done === 'boolean') return m
  if (m.action === 'deleteTask' && Number.isInteger(m.line) && m.line > 0) return m
  if (m.action === 'move' && Number.isInteger(m.line) && validState(m.state)) return m
  if (m.action === 'append' && typeof m.title === 'string' && (m.state === undefined || validState(m.state))
    && (m.day === undefined || typeof m.day === 'string')) return m
  if (m.action === 'save' && typeof m.raw === 'string' && !m.raw.includes('\0')) return m
  throw bad
}

function appendTask(before: Note, line: string) {
  const { raw } = before
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const next = before.kind === 'daily' ? appendDailyTodo(raw, line)
    : raw + (raw && !raw.endsWith('\n') ? eol : '') + line.replace(/\n/g, eol)
  if (parseNote({ ...before, raw: next }, folders).tasks.length !== before.tasks.length + 1) {
    throw new Error('任务未能写入，请先检查 Markdown 的代码块、注释或属性。')
  }
  return next
}

async function write(store: VaultStorage, m: Mutation, today: string) {
  if (m.action === 'create') {
    const { path, raw } = validate(() => makeNote(m.input, folders, today))
    if (m.input.kind === 'tasks') {
      return store.upsertDaily(path, raw, files => {
        const matches = files.filter(f => !f.path.startsWith(folders.projects + '/') && entryDate(f.path) === today
          && parseNote(f, folders).kind === 'daily')
        if (matches.length > 1) throw new StorageError(409, '今天有多篇日记，请先将主日记放到 ' + path + '。')
        return matches[0]
      }, file => validate(() => {
        const diary = parseNote(file, folders)
        if (diary.kind !== 'daily') throw new Error('今日日记路径已被其他类型的文件占用，请先检查原文。')
        return appendTask(diary, taskLine(m.input, today))
      }))
    }
    if (m.input.kind === 'projects') return store.createProject(path, raw)
    return store.create(path, raw, m.input.kind !== 'daily')
  }
  const dir = projectDirectory(m.path, folders.projects)
  const folder = containingProjectFolder(m.path, folders.projects)
  const attachment = isProjectAttachment(m.path, folders.projects)
  if (attachment && m.action !== 'save') throw new StorageError(400, '项目附件不能作为任务或项目记录修改。')
  const managed = projectRecord(m.path, folder)
  if (m.action === 'projectTree' || m.action === 'importProjectTasks' || m.action === 'milestone'
    || m.action === 'projectProgress' || m.action === 'projectStatus') {
    if (dir) return writeProject(store, dir, m, today, folders)
    if (m.action === 'projectTree' || m.action === 'importProjectTasks' || (m.action === 'milestone' && m.record)) {
      throw new StorageError(400, '请选择有效的项目文件夹。')
    }
  }
  const isTask = m.action === 'toggle' || m.action === 'move' || m.action === 'append' || m.action === 'deleteTask'
  return store.update(m.path, m.version, (original, owner) => validate(() => {
    const eol = original.includes('\r\n') ? '\r\n' : '\n'
    if ((managed || attachment) && (!owner || owner.readOnly)) throw new Error('项目主页已移走或只读，请重新检查。')
    if (owner && isClosed(parseNote(owner, folders).status)) throw new Error('项目已结束，请先恢复为进行中。')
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
    if (before.kind === 'projects' || m.path.startsWith(folders.projects + '/')) {
      throw new Error('请在项目详情中管理项目进度。')
    }
    if (m.action === 'toggle') return toggleTask(original, m.line, m.done)
    if (m.action === 'move') return moveTask(original, m.line, m.state)
    if (m.action === 'deleteTask') return deleteTask(original, m.line)
    return appendTask(before, taskLine(m, today))
  }), folder && (managed || attachment) ? folder + '/' + projectHome : undefined)
}

function checkProjectOpen(home: SourceFile) {
  if (isClosed(parseNote(home, folders).status)) throw new StorageError(403, '项目已结束，请先恢复为进行中。')
}

async function canvasRequest(store: VaultStorage, path: string, req: IncomingMessage): Promise<CanvasState> {
  if (!projectDirectory(path, folders.projects)) throw new StorageError(400, '请选择有效的项目文件夹。')
  const parse = (raw: string) => validate(() => {
    let source: unknown
    try { source = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch {
      throw new Error('同名画板格式无法读取，原文件已保留。')
    }
    return readCanvas(source, path, safeName)
  })
  let save
  if (req.method === 'POST') {
    const body = await readBody(req) as { homeVersion: string; version: string | null; document: unknown }
    if (typeof body?.homeVersion !== 'string' || (body.version !== null && typeof body.version !== 'string')) {
      throw new StorageError(400, '缺少画板版本。')
    }
    const raw = JSON.stringify(validate(() => readCanvas(body.document, path, safeName))) + '\n'
    save = {
      raw, homeVersion: body.homeVersion, version: body.version,
      check(home: SourceFile, previous?: SourceFile) {
        checkProjectOpen(home)
        if (previous) parse(previous.raw)
      },
    }
  }
  const { file, home } = await store.projectCanvas(path, save)
  return {
    version: file?.version ?? null, document: file ? parse(file.raw) : { spaceBoard: 1, nodes: [], edges: [] },
    readOnly: home.readOnly || !!file?.readOnly || isClosed(parseNote(home, folders).status),
  }
}

export function validBackup(dir: string) {
  return outside(process.cwd(), dir)
}

export function vaultHandler(root: string, backup: string, config: { indexDir: string; displayName: string }) {
  const token = randomBytes(32).toString('hex')
  const store = root && isAbsolute(root) ? new VaultStorage(root, backup, folders.projects) : null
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
      const canvas = params.get('canvas')
      if (canvas !== null) {
        if (params.size !== 1) throw new StorageError(400, '画板请求参数无效。')
        return res.end(JSON.stringify(await canvasRequest(store, canvas, req)))
      }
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
        const version = params.get('version')
        if (path === null ? params.size !== 1 : (params.size !== 3 || !version)) throw new StorageError(400, '附件请求参数无效。')
        const project = path === null ? undefined : { path, version: version!, check: checkProjectOpen }
        const saved = await store.upload(params.get('upload')!, req, project)
        res.end(JSON.stringify({ path: saved }))
      } else {
        const mutation = await readMutation(req)
        if (mutation.action === 'deleteProject' || mutation.action === 'deleteDaily') {
          const { path, version, mtime } = mutation
          const target = { path, version, check(file: SourceFile) {
            // 同名文件重建时，新旧文件可能使用完全相同的模板。
            if (file.mtime !== mtime) throw conflict()
            const note = parseNote(file, folders)
            if (mutation.action === 'deleteDaily') {
              if (!canTrashDaily(note, folders.projects)) throw new StorageError(400, '只能删除项目和附件目录以外的日记。')
            } else if (note.kind !== 'projects') throw new StorageError(400, '只能删除项目主页或独立项目。')
          } }
          const moved = mutation.action === 'deleteDaily'
            ? await store.trashDaily(target)
            : await store.trashProject(target, mutation.scope)
          index.invalidate()
          return res.end(JSON.stringify(moved))
        }
        const saved = await write(store, mutation, today)
        const affected = Array.isArray(saved) ? saved : [saved]
        try {
          updates.sync(affected, today, true)
        } catch {
          // 文件已保存，下一次完整扫描会重试记录并提示持续故障。
        }
        const [primary, ...related] = affected.map(file => index.update(file))
        res.end(JSON.stringify(related.length ? { ...primary, related } : primary))
      }
    } catch (error) {
      if (res.headersSent || res.destroyed) return
      const problem = error instanceof StorageError ? error : new StorageError(503, '无法访问本地资产库。')
      res.statusCode = problem.status
      res.end(JSON.stringify({ error: problem.message }))
    }
  }
}
