import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import type { Stats } from 'node:fs'
import * as fs from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SourceFile } from '../shared/vault'

export class StorageError extends Error {
  constructor(readonly status: 400 | 403 | 409 | 503, message: string) {
    super(message)
  }
}

const conflict = () => new StorageError(409, '文件已被修改、移走或删除，请刷新并核对原文。')
const denied = () => new StorageError(403, '无法安全访问此路径，请检查只读设置、链接和目录权限。')
const interrupted = '检测到中断的写入，请核对原件、库外备份和临时文件后再恢复写入。'
const hash = (raw: string) => createHash('sha256').update(raw).digest('hex')
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code
const safeName = (name: string) => !!name && !/^[.]|[. ]$|[<>:"/\\|?*\x00-\x1f\ud800-\udfff]/u.test(name)
  && !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(?:\.|$)/i.test(name)
  && !/^(?:\$recycle\.bin|recycler|recycled|回收站)$/i.test(name)

function validateText(raw: string) {
  if (/[\0\ud800-\udfff]/u.test(raw)) {
    throw new StorageError(400, '内容包含空字符或无法保存为 UTF-8 的字符。')
  }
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

  constructor(private root: string, private backupRoot: string) {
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
    const warnings: string[] = []
    const backup = await this.backupWarning()
    if (backup) warnings.push(backup)
    const rootWritable = await checkDirectory(this.root, await fs.lstat(this.root))
    if (!rootWritable) warnings.push('资料库当前只读，请检查文件夹权限。')
    let hasTemp = false
    const visit = async (folder: string, readOnly: boolean) => {
      for (const item of await fs.readdir(join(this.root, folder), { withFileTypes: true })) {
        const path = folder ? folder + '/' + item.name : item.name
        if (/^\.xiaomingxing-.*\.tmp$/.test(item.name)) hasTemp = true
        if (!safeName(item.name)) continue
        try {
          if (item.isDirectory()) {
            const dir = join(this.root, path)
            const canWrite = await checkDirectory(dir, await fs.lstat(dir))
            await visit(path, readOnly || !canWrite)
          } else if (item.isFile() && /\.md$/i.test(path)) {
            files.push(await this.read(path, readOnly))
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
    return { files, warnings, readOnly: !rootWritable || !!backup || hasTemp }
  }

  private async checkPath(path: string, create = false) {
    const names = path.split('/')
    if (!names.every(safeName) || !/\.md$/i.test(path)) {
      throw new StorageError(400, '请使用库内可见的 Markdown 相对路径。')
    }
    if (this.unfinished === undefined) await this.inspect()
    if (this.unfinished) throw new StorageError(403, interrupted)
    const warning = await this.backupWarning()
    if (warning) throw new StorageError(403, warning)
    let dir = this.root
    if (!await checkDirectory(dir, await fs.lstat(dir))) throw denied()
    for (const name of names.slice(0, -1)) {
      dir = join(dir, name)
      let stat = await info(dir)
      if (!stat && create) {
        await fs.mkdir(dir)
        stat = await fs.lstat(dir)
      }
      if (!stat) throw conflict()
      if (!await checkDirectory(dir, stat)) throw denied()
    }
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

  update(path: string, version: string, transform: (raw: string) => string): Promise<SourceFile> {
    return this.run(async () => {
      await this.checkPath(path)
      const previous = await this.read(path)
      if (previous.path !== path || version !== previous.version) throw conflict()
      if (previous.readOnly) throw denied()
      const raw = transform(previous.raw)
      validateText(raw)
      if (raw === previous.raw) return previous
      await this.checkPath(path)
      return this.write(path, raw, previous)
    })
  }

  private async write(path: string, raw: string, previous?: SourceFile) {
    const file = join(this.root, path)
    const id = new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID()
    const temp = join(dirname(file), '.xiaomingxing-' + id + '.tmp')
    const pending = join(this.backupRoot, 'write.pending')
    const options = { flag: 'wx', flush: true, mode: 0o600 }
    const record = { path, backup: previous && id, before: previous?.version, after: hash(raw) }
    await fs.mkdir(this.backupRoot, { recursive: true })
    await fs.writeFile(pending, JSON.stringify(record), options)

    // 未知结果保留中断标记，禁止下一次写入自动覆盖。已知冲突只清理自己的暂存。
    let staged = false
    let committed = false
    try {
      if (previous) {
        const backup = join(this.backupRoot, id, path)
        await fs.mkdir(dirname(backup), { recursive: true })
        await fs.writeFile(backup, previous.raw, options)
      }
      const mode = previous ? (await info(file))?.mode : 0o666
      await fs.writeFile(temp, raw, { ...options, mode })
      staged = true
      if (previous) {
        const current = await this.read(path)
        if (current.path !== path || current.raw !== previous.raw) throw conflict()
        if (current.readOnly) throw denied()
        await fs.rename(temp, file)
      } else {
        // 若外部程序抢先创建同名文件，link 不会覆盖它。
        await fs.link(temp, file)
      }
      committed = true
      if (!previous) await fs.unlink(temp)
      const saved = await this.read(path)
      if (saved.raw !== raw) throw new StorageError(503, interrupted)
      await fs.unlink(pending)
      return saved
    } catch (error) {
      if (committed) throw new StorageError(503, interrupted)
      if (error instanceof StorageError || (staged && codeOf(error) === 'EEXIST')) {
        if (staged) await fs.unlink(temp)
        await fs.unlink(pending)
        throw error instanceof StorageError ? error : conflict()
      }
      throw new StorageError(503, interrupted)
    }
  }
}
