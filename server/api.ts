import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, isAbsolute } from 'node:path'
import type { Folders, Mutation, Snapshot } from '../shared/vault'
import { makeNote, parseNote, toggleTask } from './markdown.ts'
import { StorageError, VaultStorage } from './storage.ts'
import { Catalog, indexWarning, outside } from './catalog.ts'

const folders: Folders = {
  inbox: '00_Inbox',
  daily: '01_Daily',
  dailyFormat: 'YYYY/MM/YYYY-MM-DD',
  notes: '02_Knowledge',
  projects: '03_Projects',
  bookmarks: '04_Resources/Articles',
}

function allowed(req: IncomingMessage, token: string) {
  const { host, origin } = req.headers
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
  const expected = ['localhost', '127.0.0.1', '[::1]'].map(h => h + ':' + req.socket.localPort)
  if (!local || !host || !expected.includes(host) || (origin && origin !== 'http://' + host)) return false
  if (req.method === 'GET') return req.headers['x-space'] === 'vault'
  return req.method === 'POST' && origin === 'http://' + host && req.headers['x-space'] === token
    && req.headers['content-type']?.split(';')[0] === 'application/json'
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
  if (m?.action === 'create') {
    if (!m.input || typeof m.input.kind !== 'string') throw bad
    return m
  }
  if (typeof m?.path !== 'string' || typeof m.version !== 'string') throw bad
  if (m.action === 'toggle' && Number.isInteger(m.line) && typeof m.done === 'boolean') return m
  if (m.action === 'append' && typeof m.title === 'string') return m
  if (m.action === 'save' && typeof m.raw === 'string' && !m.raw.includes('\0')) return m
  throw bad
}

async function write(store: VaultStorage, m: Mutation, today: string) {
  if (m.action === 'create') {
    const { path, raw } = validate(() => makeNote(m.input, folders, today))
    return store.create(path, raw, m.input.kind !== 'daily')
  }
  return store.update(m.path, m.version, original => validate(() => {
    if (m.action === 'toggle') return toggleTask(original, m.line, m.done)
    const eol = original.includes('\r\n') ? '\r\n' : '\n'
    if (m.action === 'save') {
      // textarea 会把 CRLF 标准化为 LF，编码标记和换行风格沿用原件。
      const bom = original.startsWith('\uFEFF') ? '\uFEFF' : ''
      return bom + m.raw.replace(/^\uFEFF/, '').replace(/\r?\n/g, eol)
    }
    const { raw } = makeNote({ kind: 'tasks', title: m.title }, folders, today)
    const separator = original && !original.endsWith('\n') ? eol : ''
    const next = original + separator + raw.replace(/\n/g, eol)
    const note = parseNote({ raw: next, path: m.path, readOnly: false, version: '', mtime: 0 }, folders)
    if (note.tasks.at(-1)?.line !== next.split('\n').length - 1) {
      throw new Error('文件末尾处于代码块或属性区中，请先检查 Markdown。')
    }
    return next
  }))
}

export function validBackup(dir: string) {
  return outside(process.cwd(), dir)
}

export function vaultHandler(root: string, backup: string, config: { indexDir: string; displayName: string }) {
  const token = randomBytes(32).toString('hex')
  const store = root && isAbsolute(root) ? new VaultStorage(root, backup) : null
  const index = new Catalog(root, config.indexDir, folders)

  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      if (!allowed(req, token)) throw new StorageError(403, '请在本机刷新工作台后重试。')
      if (!store) throw new StorageError(503, '请在 .env.local 中设置 SPACE_VAULT 的绝对路径并重启服务。')
      if (!validBackup(backup)) throw new StorageError(503, '请将 SPACE_BACKUP 设为仓库外的绝对路径。')
      const today = new Date().toLocaleDateString('sv-SE')
      if (req.method === 'GET') {
        const query = new URL(req.url ?? '/', 'http://localhost').searchParams.get('q')?.trim()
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
          ...scan, ...result, name: basename(root), displayName: config.displayName, folders, today, token,
        }
        res.end(JSON.stringify(snapshot))
      } else {
        const saved = await write(store, await readMutation(req), today)
        res.end(JSON.stringify(index.update(saved)))
      }
    } catch (error) {
      const problem = error instanceof StorageError ? error : new StorageError(503, '无法访问本地资产库。')
      res.statusCode = problem.status
      res.end(JSON.stringify({ error: problem.message }))
    }
  }
}
