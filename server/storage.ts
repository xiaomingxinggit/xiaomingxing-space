import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import type { Stats } from 'node:fs'
import * as fs from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { Attachment, SourceFile } from '../shared/vault'
import { containingProjectFolder, isProjectAttachment, projectDirectory, projectHome } from '../shared/projects.ts'
import { projectFolders, projectRecord } from '../shared/project-files.ts'
import { initialProgress, progressFile } from '../shared/project-tree.ts'
import { canvasFile } from '../shared/canvas-format.ts'

export type AssetInfo = Omit<Attachment, 'id'>
type FileVersion = Pick<SourceFile, 'path' | 'version'> & { check?: (file: SourceFile) => void }
type Change = { path: string; raw: string; previous?: SourceFile }
type ReadRecord = (path: string) => Promise<SourceFile | undefined>

export class StorageError extends Error {
  constructor(readonly status: 400 | 403 | 409 | 423 | 503, message: string) {
    super(message)
  }
}

export const conflict = () => new StorageError(409, '文件已被修改、移走或删除，请刷新并核对原文。')
export function validate<T>(fn: () => T) {
  try {
    return fn()
  } catch (error) {
    throw new StorageError(400, error instanceof Error ? error.message : '请检查输入内容')
  }
}
const denied = () => new StorageError(403, '无法安全访问此路径，请检查只读设置、链接和目录权限。')
const compress = promisify(gzip)
const interrupted = '检测到中断的写入，请核对原件、库外备份和临时文件后再恢复写入。'
const hash = (raw: string) => createHash('sha256').update(raw).digest('hex')
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code
export const safeName = (name: string) => !!name && !/^[.]|[. ]$|[<>:"/\\|?*\x00-\x1f\ud800-\udfff]/u.test(name)
  && !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(?:\.|$)/i.test(name)
  && !/^(?:\$recycle\.bin|recycler|recycled|回收站)$/i.test(name)

function validateText(raw: string) {
  if (/[\0\ud800-\udfff]/u.test(raw)) {
    throw new StorageError(400, '内容包含空字符或无法保存为 UTF-8 的字符。')
  }
}

const textLimit = 4 * 1024 * 1024

export async function readText(source: Readable) {
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of source) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > textLimit) throw new StorageError(400, '本次提交超过 4 MB，请在 Obsidian 中编辑。')
    buffers.push(bytes)
  }
  const data = Buffer.concat(buffers)
  if (!isUtf8(data) || data.includes(0)) throw new StorageError(400, '请提交不含空字符的 UTF-8 文本。')
  return data.toString('utf8')
}

async function info(file: string) {
  try {
    return await fs.lstat(file)
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') throw error
  }
}

async function writable(file: string, stat: Stats) {
  return !!(stat.mode & 0o222) && fs.access(file, fs.constants.W_OK).then(() => true, () => false)
}

// lstat 拒绝链接本身，realpath 还会解析祖先联接及 Windows 短文件名。
async function checkDirectory(dir: string, stat: Stats) {
  if (!stat.isDirectory() || relative(dir, await fs.realpath(dir))) throw denied()
  return writable(dir, stat)
}

export class VaultStorage {
  private queue = Promise.resolve()
  private unfinished?: boolean

  constructor(private root: string, private backupRoot: string, private projects: string) {
    this.root = resolve(root)
    this.backupRoot = resolve(backupRoot)
  }

  // 扫描也排队，避免将本次操作的暂存文件误报为上次中断。
  private run<T>(work: () => Promise<T>) {
    const result = this.queue.then(work).catch(error => {
      if (error instanceof StorageError) throw error
      if (['EPERM', 'EACCES', 'EROFS'].includes(codeOf(error) ?? '')) throw denied()
      throw new StorageError(503, '文件操作失败，请检查资料库和备份目录是否可用。')
    })
    // 队列只保留执行顺序，释放上一轮扫描的正文及已处理的错误。
    this.queue = result.then(() => {}, () => {})
    return result
  }

  private async backupWarning() {
    const invalid = '无法使用备份目录，请在资料库外设置可写的备份位置。'
    const rel = relative(this.root, this.backupRoot)
    if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) return invalid
    try {
      // 首次扫描时目录可能尚未创建，检查最近的现有父目录即可。
      let dir = this.backupRoot
      let stat = await info(dir)
      while (!stat && dirname(dir) !== dir) {
        dir = dirname(dir)
        stat = await info(dir)
      }
      if (!stat || !await checkDirectory(dir, stat)) return invalid
      if (dir === this.backupRoot && (await fs.readdir(dir)).some(name => name.endsWith('.pending'))) {
        return interrupted
      }
    } catch {
      return invalid
    }
  }

  private async read(path: string, parentReadOnly = false): Promise<SourceFile> {
    const file = join(this.root, path)
    const stat = await info(file)
    if (!stat) throw conflict()
    if (!stat.isFile() || stat.nlink !== 1) throw denied()
    const canonical = await fs.realpath(file)
    if (relative(file, canonical)) throw denied()
    const bytes = await fs.readFile(file)
    if (bytes.includes(0) || !isUtf8(bytes)) {
      throw new StorageError(403, '无法无损读取该文件，请检查 UTF-8 编码。')
    }
    const raw = bytes.toString('utf8')
    return {
      path: relative(this.root, canonical).split(sep).join('/'),
      raw, version: hash(raw), mtime: stat.mtimeMs,
      readOnly: parentReadOnly || !await writable(file, stat),
    }
  }

  scan() {
    return this.run(() => this.inspect())
  }

  private async inspect() {
    const files: SourceFile[] = []
    const attachments: AssetInfo[] = []
    const directories: string[] = []
    const warnings: string[] = []
    const backup = await this.backupWarning()
    if (backup) warnings.push(backup)
    const rootWritable = await checkDirectory(this.root, await fs.lstat(this.root))
    if (!rootWritable) warnings.push('资料库当前只读，请检查文件夹权限。')
    let hasTemp = false
    const visit = async (folder: string, readOnly: boolean) => {
      const entries = await fs.readdir(join(this.root, folder), { withFileTypes: true })
      if (folder) directories.push(folder)
      for (const item of entries) {
        const path = folder ? folder + '/' + item.name : item.name
        if (/^\.xiaomingxing-.*\.tmp$/.test(item.name)) hasTemp = true
        if (!safeName(item.name)) continue
        try {
          if (item.isDirectory()) {
            const dir = join(this.root, path)
            const canWrite = await checkDirectory(dir, await fs.lstat(dir))
            await visit(path, readOnly || !canWrite)
          } else if (item.isFile() && /\.md$/i.test(path)) {
            const file = await this.read(path, readOnly)
            files.push(file)
            if (isProjectAttachment(path, this.projects)) {
              attachments.push({ path, size: Buffer.byteLength(file.raw), mtime: file.mtime })
            }
          } else if (item.isFile()) {
            const { size, mtimeMs } = await this.assetStat(path)
            attachments.push({ path, size, mtime: mtimeMs })
          }
        } catch {
          warnings.push('已跳过无法安全读取的文件或目录：' + path)
        }
      }
    }
    await visit('', !rootWritable || !!backup)
    this.unfinished = hasTemp
    if (hasTemp && !backup) warnings.push(interrupted)
    if (hasTemp) for (const file of files) file.readOnly = true
    return { files, directories, attachments, warnings, readOnly: !rootWritable || !!backup || hasTemp }
  }

  private async checkPath(path: string, create = false) {
    const names = path.split('/')
    if (!names.every(safeName) || !/\.md$/i.test(path)) {
      throw new StorageError(400, '请使用库内可见的 Markdown 相对路径。')
    }
    await this.writableFolder(names.slice(0, -1), create)
  }

  private async writableFolder(names: string[], create: boolean) {
    if (!names.every(safeName)) throw denied()
    if (this.unfinished === undefined) await this.inspect()
    if (this.unfinished) throw new StorageError(403, interrupted)
    const warning = await this.backupWarning()
    if (warning) throw new StorageError(403, warning)
    let dir = this.root
    if (!await checkDirectory(dir, await fs.lstat(dir))) throw denied()
    for (const name of names) {
      dir = join(dir, name)
      let stat = await info(dir)
      if (!stat && create) {
        await fs.mkdir(dir)
        stat = await fs.lstat(dir)
      }
      if (!stat) throw conflict()
      if (!await checkDirectory(dir, stat)) throw denied()
    }
    return dir
  }

  private async checkVersion(target: FileVersion) {
    await this.checkPath(target.path)
    const file = await this.read(target.path)
    if (file.path !== target.path || file.version !== target.version) throw conflict()
    if (file.readOnly) throw denied()
    if (typeof target.check === 'function') target.check(file)
  }

  // 浏览和保存共用项目内的固定路径。不接收客户端指定的画板文件名。
  projectCanvas(homePath: string, save?: {
    homeVersion: string; version: string | null; raw: string
    check: (home: SourceFile, previous?: SourceFile) => void
  }) {
    return this.run(async () => {
      const names = homePath.split('/')
      if (!names.every(safeName) || names.pop() !== projectHome) throw denied()
      const home = await this.read(homePath)
      if (home.path !== homePath) throw conflict()
      const path = [...names, canvasFile].join('/')
      const existing = await info(join(this.root, path))
      if ((existing && existing.size > textLimit) || (save && Buffer.byteLength(save.raw) > textLimit)) {
        throw new StorageError(400, '画板超过 4 MB，已保留原文件。')
      }
      const previous = existing ? await this.read(path) : undefined
      if (previous && previous.path !== path) throw conflict()
      if (!save) return { home, file: previous }
      if ((previous?.version ?? null) !== save.version || home.version !== save.homeVersion) throw conflict()
      if (previous?.readOnly) throw denied()
      save.check(home, previous)
      validateText(save.raw)
      await this.checkVersion({ path: homePath, version: save.homeVersion })
      const file = previous?.raw === save.raw ? previous : (await this.writeMany([{ path, raw: save.raw, previous }], home))[0]
      return { home, file }
    })
  }

  private async assetStat(path: string) {
    if (!path.split('/').every(safeName) || (/\.md$/i.test(path) && !isProjectAttachment(path, this.projects))) throw denied()
    const file = join(this.root, path)
    const stat = await info(file)
    if (!stat) throw conflict()
    if (!stat.isFile() || stat.nlink !== 1 || relative(file, await fs.realpath(file))) throw denied()
    return stat
  }

  openAttachment(asset: AssetInfo) {
    return this.run(async () => {
      const stat = await this.assetStat(asset.path)
      const handle = await fs.open(join(this.root, asset.path), 'r')
      try {
        const current = await handle.stat()
        if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino) throw denied()
        if (current.mtimeMs !== asset.mtime || current.size !== asset.size) throw conflict()
        return handle
      } catch (error) {
        await handle.close()
        throw error
      }
    })
  }

  upload(name: string, source: Readable, project?: FileVersion) {
    return this.run(async () => {
      const markdown = /\.md$/i.test(name)
      if (!safeName(name) || (markdown && !project)) throw new StorageError(400, '请选择有效的附件，Markdown 只可上传到项目附件。')
      const folder = project && projectDirectory(project.path, this.projects)
      if (project && !folder) throw new StorageError(400, '请选择项目文件夹。')
      // Markdown 需要能被全文检索。其他附件（包括大视频）直接流式写入暂存文件。
      const data = markdown ? await readText(source) : source
      if (project) await this.checkVersion(project)
      const parts = folder ? [...folder.split('/'), '附件'] : ['_Attachments']
      const dir = await this.writableFolder(parts, true)
      const temp = join(dir, '.xiaomingxing-' + randomUUID() + '.tmp')
      const handle = await fs.open(temp, 'wx')
      const ownFile = async () => {
        const stat = await info(temp)
        if (!stat?.isFile() || relative(temp, await fs.realpath(temp))) return false
        const original = await handle.stat()
        return original.dev === stat.dev && original.ino === stat.ino
      }
      try {
        await handle.writeFile(data)
        await handle.sync()
        // 流式上传可能耗时较长，发布前重新核对主页和暂存文件。
        if (project) await this.checkVersion(project)
        await this.writableFolder(parts, false)
        if (!await ownFile() || (await handle.stat()).nlink !== 1) throw conflict()
        const extension = extname(name)
        const base = name.slice(0, name.length - extension.length)
        let candidate = name
        let suffix = 2
        for (;;) {
          try {
            await fs.link(temp, join(dir, candidate))
            return [...parts, candidate].join('/')
          } catch (error) {
            if (codeOf(error) !== 'EEXIST') throw error
            candidate = base + ' (' + suffix++ + ')' + extension
          }
        }
      } finally {
        try {
          if (await ownFile()) await fs.unlink(temp)
        } finally {
          await handle.close()
        }
      }
    })
  }

  createProject(path: string, raw: string): Promise<[SourceFile, SourceFile]> {
    return this.run(async () => {
      validateText(raw)
      const names = path.split('/')
      if (names.length < 3 || !names.every(safeName) || names.pop() !== projectHome) {
        throw new StorageError(400, '项目名称无效。')
      }
      const name = names.pop()!
      const base = names.join('/')
      await this.checkPath(base + '/' + projectHome, true)
      const dir = join(this.root, base)
      // 隐藏暂存目录准备好后整体发布，Obsidian 不会看到半成品。
      const staging = join(dir, '.xiaomingxing-' + randomUUID() + '.tmp')
      await fs.mkdir(staging)
      let published = false
      try {
        for (const part of projectFolders) await fs.mkdir(join(staging, part))
        await fs.writeFile(join(staging, projectHome), raw, { flag: 'wx', flush: true })
        await fs.writeFile(join(staging, progressFile), initialProgress, { flag: 'wx', flush: true })
        let candidate = name
        let suffix = 2
        while (await info(join(dir, candidate)) || await info(join(dir, candidate + '.md'))) {
          candidate = name + ' (' + suffix++ + ')'
        }
        await fs.rename(staging, join(dir, candidate))
        published = true
        const folder = base + '/' + candidate + '/'
        return await Promise.all([this.read(folder + projectHome), this.read(folder + progressFile)])
      } finally {
        if (!published) {
          await fs.unlink(join(staging, projectHome)).catch(() => {})
          await fs.unlink(join(staging, progressFile)).catch(() => {})
          for (const part of [...projectFolders, '']) await fs.rmdir(join(staging, part)).catch(() => {})
        }
      }
    })
  }

  trashDaily(file: Required<FileVersion>) {
    return this.run(async () => {
      await this.checkVersion(file)
      return this.moveToTrash(file, file.path)
    })
  }

  trashProject(project: FileVersion, scope: 'folder' | 'file') {
    return this.run(async () => {
      const { path } = project
      const dir = projectDirectory(path, this.projects)
      if (scope !== (dir ? 'folder' : 'file')) throw new StorageError(400, '项目与删除范围不匹配。')
      await this.checkVersion(project)
      if (!dir) {
        const owner = containingProjectFolder(path, this.projects)
        if (path.startsWith('_Attachments/') || isProjectAttachment(path, this.projects) || projectRecord(path, owner)
          || (owner && await info(join(this.root, owner, projectHome)))) {
          throw new StorageError(400, '项目内的记录和附件不能作为独立项目删除。')
        }
      }

      return this.moveToTrash(project, dir ?? path)
    })
  }

  // 在库内分配独占的回收目录。同盘整体改名，保留附件和隐藏文件，不遍历或清空原目录。
  private async moveToTrash(target: FileVersion, removedPath: string) {
    const trash = join(this.root, '.trash')
    if (!await info(trash)) await fs.mkdir(trash)
    if (!await checkDirectory(trash, await fs.lstat(trash))) throw denied()
    const bucket = await fs.mkdtemp(join(trash, 'Space-' + new Date().toLocaleDateString('sv-SE') + '-'))
    const trashPath = '.trash/' + basename(bucket) + '/' + basename(removedPath)
    const destination = join(this.root, trashPath)
    try {
      if (!await checkDirectory(bucket, await fs.lstat(bucket))) throw denied()
      if (await info(destination)) throw conflict()
      await this.checkVersion(target)
      await fs.rename(join(this.root, removedPath), destination)
      return { removedPath, trashPath }
    } catch (error) {
      await fs.rmdir(bucket).catch(() => {})
      if (codeOf(error) === 'ENOENT') throw conflict()
      if (codeOf(error) === 'EBUSY') throw new StorageError(423, '文件或目录正在被占用，请关闭相关文件后重试。')
      throw error
    }
  }

  // 历史目录可能不存在或只读。只枚举当前项目的直属旧任务，不加入允许写入的记录。
  private async legacyTasks(dir: string) {
    const directory = join(this.root, dir, 'TODO')
    const files: SourceFile[] = []
    try {
      const stat = await info(directory)
      if (!stat) return files
      await checkDirectory(directory, stat)
      for (const name of (await fs.readdir(directory)).sort()) {
        const path = dir + '/TODO/' + name
        const kind = projectRecord(path, dir)?.kind
        if (kind !== 'todo' && kind !== 'legacy') continue
        const file = await this.read(path)
        if (file.path !== path) throw conflict()
        files.push(file)
      }
      return files
    } catch (error) {
      if (codeOf(error) === 'ENOENT') throw conflict()
      throw error
    }
  }

  // 在一个队列操作内复核主页和各记录，项目进度、里程碑和历程都走这里。
  projectFiles(homePath: string, version: string,
    work: (home: SourceFile, read: ReadRecord, readLegacy: () => Promise<SourceFile[]>) => Promise<Pick<SourceFile, 'path' | 'raw'>[]>) {
    return this.run(async () => {
      const dir = projectDirectory(homePath, this.projects)
      if (!dir) throw denied()
      await this.checkPath(homePath)
      const home = await this.read(homePath)
      if (home.path !== homePath || version !== home.version) throw conflict()
      if (home.readOnly) throw denied()
      const seen = new Map<string, SourceFile | undefined>([[homePath, home]])
      const read: ReadRecord = async path => {
        if (seen.has(path)) return seen.get(path)
        const kind = projectRecord(path, dir)?.kind
        if (kind !== 'progress' && kind !== 'stage' && kind !== 'history') throw denied()
        await this.checkPath(path, kind !== 'progress')
        const current = await info(join(this.root, path)) ? await this.read(path) : undefined
        if (current?.readOnly || (current && current.path !== path)) throw denied()
        seen.set(path, current)
        return current
      }
      let legacy: SourceFile[] | undefined
      const readLegacy = async () => legacy ??= await this.legacyTasks(dir)
      const result = await work(home, read, readLegacy)
      if (!result.length || new Set(result.map(r => r.path)).size !== result.length) throw denied()
      const changes: Change[] = []
      for (const { path, raw } of result) {
        if (!seen.has(path)) throw denied()
        validateText(raw)
        await this.checkPath(path)
        const previous = seen.get(path)
        if (previous?.raw !== raw) changes.push({ path, raw, previous })
        else await this.unchanged(path, previous)
      }
      await this.checkVersion({ path: homePath, version: home.version })
      const checkSources = async () => {
        const previous = legacy
        if (!previous) return
        const current = await this.legacyTasks(dir)
        if (previous.length !== current.length || current.some((file, i) =>
          file.path !== previous[i].path || file.version !== previous[i].version)) throw conflict()
      }
      for (const file of await this.writeMany(changes, home, checkSources)) seen.set(file.path, file)
      return result.map(r => seen.get(r.path)!)
    })
  }

  create(path: string, raw: string, unique: boolean): Promise<SourceFile> {
    return this.run(async () => {
      validateText(raw)
      await this.checkPath(path, true)
      let target = path
      let suffix = 2
      while (await info(join(this.root, target))) {
        const existing = await this.read(target)
        if (!unique) return existing
        target = path.slice(0, -3) + ' (' + suffix++ + ')' + path.slice(-3)
      }
      return this.write(target, raw)
    })
  }

  // 在同一个队列操作中决定建档或追加。已有标准日记时只读取这一篇。
  upsertDaily(path: string, initial: string, findAlternate: (files: SourceFile[]) => SourceFile | undefined,
    append: (file: SourceFile) => string) {
    return this.run(async () => {
      let previous: SourceFile | undefined
      if (await info(join(this.root, path))) {
        await this.checkPath(path)
        previous = await this.read(path)
      } else {
        previous = findAlternate((await this.inspect()).files)
      }
      if (previous?.readOnly) throw denied()
      const target = previous?.path ?? path
      const raw = previous ? append(previous) : initial
      validateText(raw)
      await this.checkPath(target, !previous)
      return this.write(target, raw, previous)
    })
  }

  update(path: string, version: string, transform: (raw: string, home?: SourceFile) => string, homePath?: string): Promise<SourceFile> {
    return this.run(async () => {
      await this.checkPath(path)
      const previous = await this.read(path)
      if (previous.path !== path || version !== previous.version) throw conflict()
      if (previous.readOnly) throw denied()
      // 编辑项目记录原文也要复核主页，避免项目结束后继续改写子文档。
      let home: SourceFile | undefined
      if (homePath && homePath !== path) {
        await this.checkPath(homePath)
        if (await info(join(this.root, homePath))) home = await this.read(homePath)
      }
      const raw = transform(previous.raw, home)
      validateText(raw)
      if (raw === previous.raw) return previous
      await this.checkPath(path)
      return this.write(path, raw, previous, home)
    })
  }

  private async write(path: string, raw: string, previous?: SourceFile, home?: SourceFile) {
    return (await this.writeMany([{ path, raw, previous }], home))[0]
  }

  private async unchanged(path: string, previous?: SourceFile) {
    const file = join(this.root, path)
    if (!await checkDirectory(dirname(file), await fs.lstat(dirname(file)))) throw denied()
    if (!previous) {
      if (await info(file)) throw conflict()
      return
    }
    const current = await this.read(path)
    if (current.path !== path || current.raw !== previous.raw) throw conflict()
    if (current.readOnly) throw denied()
  }

  // Windows 上其他程序读取画板时，原子替换可能短暂被拒绝。只重试尚未发布的单个画板，
  // 每次都重新检查原件、项目与暂存内容，不重复备份，也不绕过外部编辑冲突。
  private async replaceCanvas(temp: string, file: string, raw: string, previous: SourceFile, home: SourceFile) {
    const waits = [8, 14, 21, 31, 42, 58, 76, 96, 120, 150]
    for (let i = 0; ; i++) {
      try {
        if (i > 0) {
          const staged = await this.read(relative(this.root, temp))
          if (staged.raw !== raw) throw new Error(interrupted)
        }
        await this.unchanged(home.path, home)
        await this.unchanged(previous.path, previous)
        return await fs.rename(temp, file)
      } catch (error) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(codeOf(error) ?? '')) throw error
        if (i === waits.length) throw new StorageError(423, '项目画板正被占用，草稿已保留。请稍后再次保存。')
        await delay(waits[i])
      }
    }
  }

  private async writeMany(changes: Change[], home?: SourceFile, checkSources?: () => Promise<void>): Promise<SourceFile[]> {
    if (!changes.length) return []
    for (const { path, previous } of changes) await this.unchanged(path, previous)
    const id = new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID()
    const pending = join(this.backupRoot, 'write.pending')
    const options = { flag: 'wx', flush: true, mode: 0o600 }
    const items = changes.map(({ path, previous, raw }, i) => {
      const file = join(this.root, path)
      const temp = join(dirname(file), '.xiaomingxing-' + id + '-' + i + '.tmp')
      // 笔迹和图形会让画板快速增长。仅对库外的大画板备份做无损压缩，保留每次写入前的版本。
      const gzipBackup = path.endsWith('/' + canvasFile) && !!previous && Buffer.byteLength(previous.raw) >= 64 * 1024
      return { path, previous, raw, file, temp, staged: false, gzipBackup }
    })
    const records = items.map(({ path, previous, raw, gzipBackup }) => ({
      path, backup: previous && id, before: previous?.version, after: hash(raw),
      ...(gzipBackup && { backupFile: path + '.gz' }),
    }))
    await fs.mkdir(this.backupRoot, { recursive: true })
    await fs.writeFile(pending, JSON.stringify(records.length === 1 ? records[0] : { files: records }), options)

    // 全部备份、暂存和复核成功后再依次发布。若在两个文件之间中断，保留标记和备份，
    // 让下一次扫描暂停写入。
    let published = false
    try {
      for (const item of items) {
        const { file, previous, path, temp, raw } = item
        if (previous) {
          const backup = join(this.backupRoot, id, item.gzipBackup ? path + '.gz' : path)
          await fs.mkdir(dirname(backup), { recursive: true })
          const contents = item.gzipBackup ? await compress(previous.raw, { level: 1 }) : previous.raw
          await fs.writeFile(backup, contents, options)
        }
        const mode = previous ? (await info(file))?.mode : 0o666
        await fs.writeFile(temp, raw, { ...options, mode })
        item.staged = true
      }
      await checkSources?.()
      const replace = items.length === 1 && items[0].previous && items[0].path.endsWith('/' + canvasFile)
      if (home && !replace) await this.unchanged(home.path, home)
      if (items.length > 1) for (const item of items) await this.unchanged(item.path, item.previous)
      const results: SourceFile[] = []
      for (const { path, file, previous, temp, raw } of items) {
        if (replace && home && previous) {
          await this.replaceCanvas(temp, file, raw, previous, home)
        } else {
          await this.unchanged(path, previous)
          // 外部编辑器不使用工作台的队列。继续发布前再确认已写入的文件仍然有效。
          for (const saved of results) await this.unchanged(saved.path, saved)
          if (previous) await fs.rename(temp, file)
          else await fs.link(temp, file)
        }
        published = true
        if (!previous) await fs.unlink(temp)
        const saved = await this.read(path)
        if (saved.raw !== raw) throw new StorageError(503, interrupted)
        results.push(saved)
      }
      // 多文件操作最后统一复核。任一文件在发布过程中改变，都要保留恢复记录。
      if (results.length > 1) for (const saved of results) await this.unchanged(saved.path, saved)
      await fs.unlink(pending)
      return results
    } catch (error) {
      if (published) throw new StorageError(503, interrupted)
      if (error instanceof StorageError || (items.every(item => item.staged) && codeOf(error) === 'EEXIST')) {
        for (const item of items) if (item.staged) await fs.unlink(item.temp)
        await fs.unlink(pending)
        throw error instanceof StorageError ? error : conflict()
      }
      throw new StorageError(503, interrupted)
    }
  }
}
