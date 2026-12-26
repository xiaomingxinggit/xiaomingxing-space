import { useEffect, useState } from 'react'
import mark from './assets/space.svg'

export default function App() {
  const [version, setVersion] = useState<string | null>()
  const connected = typeof version === 'string'

  useEffect(() => {
    if (version !== undefined) return

    let active = true
    async function connect() {
      try {
        const value = await window.desktop.getVersion()
        if (active) setVersion(value)
      } catch {
        if (active) setVersion(null)
      }
    }
    void connect()
    return () => {
      active = false
    }
  }, [version])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-8 text-center">
      <img src={mark} width="116" height="116" alt="" />
      <h1 className="text-[clamp(2rem,5vw,3.25rem)] leading-tight font-semibold tracking-[-0.055em]">
        Xiaomingxing <em className="font-serif font-normal">Space</em>
      </h1>
      <p role="status" className="flex items-center gap-2 text-sm text-stone-600">
        <span className={`size-2 rounded-full ${connected ? 'bg-emerald-600' : 'bg-amber-500'}`} />
        {connected ? '主进程已连接' : version === null ? '无法连接主进程' : '正在连接主进程'}
        {connected && (
          <span className="ml-2 border-l border-stone-300 pl-4 font-mono">v{version}</span>
        )}
      </p>
      {version === null && (
        <button
          className="cursor-pointer text-sm text-blue-700 underline underline-offset-4"
          onClick={() => setVersion(undefined)}
        >
          重新连接
        </button>
      )}
    </main>
  )
}
