import { version } from '../package.json'
import mark from './assets/space.svg'

export default function App() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-4 py-8 text-center">
      <img src={mark} width="116" height="116" alt="" />
      <h1 className="text-[clamp(1.625rem,7vw,3.25rem)] leading-tight font-semibold tracking-[-0.055em]">
        Xiaomingxing <em className="font-serif font-normal">Space</em>
      </h1>
      <p className="font-mono text-sm text-stone-600">v{version}</p>
    </main>
  )
}
