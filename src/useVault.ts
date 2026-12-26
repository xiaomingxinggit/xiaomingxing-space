import { useCallback, useEffect, useRef, useState } from 'react'
import type { Mutation, Note, Snapshot } from '../shared/vault'

export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

async function request<T>(token = 'vault', mutation?: Mutation): Promise<T> {
  const response = await fetch('/api/vault', {
    method: mutation ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { 'X-Space': token, 'Content-Type': 'application/json' },
    body: mutation && JSON.stringify(mutation),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('未连接到本地服务，请用 npm run dev 或 npm run preview 启动工作台。')
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || '请求失败，请刷新资产库。')
  return data
}

export function useVault() {
  const [vault, setVault] = useState<Snapshot>()
  const [writeError, setError] = useState('')
  const [scanError, setScanError] = useState('')
  const error = scanError ? scanError + (vault ? ' 当前显示上次读取的内容，已暂停写入。' : '') : writeError
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const writing = useRef(false)
  const sequence = useRef(0)
  const scanning = useRef(false)
  const refresh = useCallback(async () => {
    if (writing.current || scanning.current) return
    scanning.current = true
    const id = ++sequence.current
    setPending(true)
    try {
      const next = await request<Snapshot>()
      if (id !== sequence.current) return
      setVault(next)
      setScanError('')
    } catch (e) {
      if (id === sequence.current) {
        setScanError(e instanceof TypeError ? '本地服务连接中断，未保存的内容仍保留在当前页面。' : (e as Error).message)
      }
    } finally {
      if (id === sequence.current) {
        scanning.current = false
        setPending(false)
      }
    }
  }, [])
  useEffect(() => {
    void refresh()
    const sync = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    const timer = window.setInterval(sync, 15000)
    return () => {
      sequence.current++
      scanning.current = false
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
      window.clearInterval(timer)
    }
  }, [refresh])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 2700)
    return () => window.clearTimeout(timeout)
  }, [notice])

  async function write(mutation: Mutation) {
    if (writing.current || !vault || vault.readOnly || scanError) return
    writing.current = true
    scanning.current = false
    sequence.current++
    setPending(false)
    setBusy(true)
    setError('')
    try {
      const saved = await request<Note>(vault.token, mutation)
      setVault(current => current && ({
        ...current, files: [saved, ...current.files.filter(f => f.path !== saved.path)],
      }))
      return saved
    } catch (e) {
      const message = e instanceof TypeError ? '保存结果未知，请检查原文件后再操作。' : (e as Error).message
      writing.current = false
      await refresh()
      setError(message)
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { vault, busy, pending, offline: !!scanError, error, notice, refresh, write, notify: setNotice, clearError: () => setError('') }
}
