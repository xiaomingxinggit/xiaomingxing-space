import index from './iconpark.json' with { type: 'json' }
import { projectSymbols, symbols } from './board-symbols.ts'

export const iconParkIndex: readonly (readonly string[])[] = index
const materials = new Set([
  ...iconParkIndex.map(([name]) => 'iconpark:' + name),
  ...Object.values(projectSymbols).flat().map(symbol => 'marker:' + symbol),
  ...Object.values(symbols).flat().map(symbol => 'emoji:' + symbol),
  ...Array.from({ length: 32 }, (_, i) => 'avatar:' + String(i + 1).padStart(2, '0')),
])

// 素材只能引用程序内的固定目录。文字用于其他阅读器的回退，不能作为资源地址。
export function isMaterial(key: unknown): key is string {
  return typeof key === 'string' && materials.has(key)
}
