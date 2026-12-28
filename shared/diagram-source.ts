export type DiagramSource = { kind: 'mermaid' | 'plantuml'; code: string }

// 在进入引擎之前校验原始文本。导入画板也应用相同约束，不从文件自动执行代码。
export function nativeSource(kind: DiagramSource['kind'], code: string) {
  if (code.length > 48_000) throw new Error('代码最多 48000 个字符。')
  const lines = code.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length > 512) throw new Error('代码最多 512 行。')
  for (const [i, line] of lines.entries()) {
    if (line.length > 2048 || /[\0\ud800-\udfff]/u.test(line)) throw new Error('第 ' + (i + 1) + ' 行过长或字符无效。')
    if (/^\s*(?:!|---\s*$|click\s|href\s)|%%\s*\{|@import|url\s*\(|(?:https?|javascript|file|data|blob):|<(?:script|iframe|img|image|svg|object|a)\b/i.test(line)
      || kind === 'plantuml' && /!(?:include|define|function|procedure|import|pragma)|%\w+\s*\(|\$\w+|\[\[/i.test(line)) {
      throw new Error('第 ' + (i + 1) + ' 行含有外部资源、链接或宏。请仅使用离线绘图语法。')
    }
  }
  const source = lines.join('\n').trim().replace(/^\x60{3}(?:mermaid|plantuml|puml)?\s*\n([\s\S]+)\n\x60{3}$/i, '$1')
  if (!source) throw new Error('请输入绘图代码。')
  if (kind === 'plantuml' && !/^@start/i.test(source)) return '@startuml\n' + source + '\n@enduml'
  return source
}

export function validDiagram(data: DiagramSource) {
  if (!data || typeof data.code !== 'string' || (data.kind !== 'mermaid' && data.kind !== 'plantuml') || Object.keys(data).length !== 2) return false
  try { nativeSource(data.kind, data.code); return true } catch { return false }
}
