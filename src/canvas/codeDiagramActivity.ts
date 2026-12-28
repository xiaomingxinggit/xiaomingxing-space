import type { Shape } from '../../shared/board-types'
import type { TextNode } from './boardModel'
import { caption, Diagram, fail, type SourceLine } from './codeDiagramLayout'

type Tail = { node: TextNode; label?: string }
type Branch = { kind: 'if' | 'while'; no: number; test: TextNode; then?: Tail[]; finished?: Tail[] }
  | { kind: 'repeat'; no: number; first: number }
  | { kind: 'partition'; no: number }
  | { kind: 'fork' | 'split'; no: number; first: number; entry: Tail[]; finished: Tail[]; count: number }
  | { kind: 'switch'; no: number; first?: number; test: TextNode; finished: Tail[] }

// 传统写法可以显式写出起点，或从上一行的一个或多个出口继续。
function legacyStep(graph: Diagram, text: string, tails: Tail[], stack: Branch[]) {
  function action(spec: string, start: boolean) {
    if (/^\(\*(?:top)?\)$/i.test(spec)) {
      const key = start ? '(start)' : '(end)'
      return graph.names.get(key) ?? graph.named(key, start ? '开始' : '结束', 'capsule')
    }
    const item = spec.match(/^("[^"]+"|[\p{L}\p{N}_.-]+)(?:\s+as\s+([\p{L}\p{N}_.-]+))?$/iu)
    if (!item) fail(graph.line, '请用双引号写出步骤名，或使用步骤别名。')
    const label = caption(item[1])
    const key = item[2] ?? label
    return graph.named(key, item[2] ? label : undefined)
  }
  const arrow = text.match(/^(?:("[^"]+"|\(\*(?:top)?\)|[\p{L}\p{N}_.]+)\s*)?-(?:(?:up|down|left|right|u|d|l|r)?-)*>\s*(?:\[([^\]]*)\]\s*)?(.+)$/iu)
  const test = (arrow?.[3] ?? text).match(/^if\s+"([^"]+)"\s+then$/i)
  if (!arrow && !test) fail(graph.line, '请用 --> 连接步骤，例如 (*) --> "提交"。')
  if (arrow?.[1]) tails = [{ node: action(arrow[1], true) }]
  if (!tails.length) fail(graph.line, '请先指定连线起点。')
  const node = test ? graph.create(caption(test[1]), 'diamond') : action(arrow![3], false)
  for (const tail of tails) {
    const label = arrow?.[2] ? caption(arrow[2]) : tail.label
    graph.connect(tail.node, node, label ? { label } : {})
  }
  if (test) {
    stack.push({ kind: 'if', no: graph.line, test: node })
    return [{ node, label: '是' }]
  }
  return node === graph.names.get('(end)') ? [] : [{ node }]
}

// 分支出口暂存到下一条指令，再一起连接。stop 清空本分支的出口，不能继续接到汇合点。
export function activity(lines: SourceLine[], legacy: boolean, horizontal: boolean) {
  const graph = new Diagram()
  const stack: Branch[] = []
  let tails: Tail[] = []
  function step(text: string, shape: Shape) {
    const node = graph.create(caption(text), shape)
    for (const tail of tails) graph.connect(tail.node, node, tail.label ? { label: tail.label } : {})
    tails = [{ node }]
    return node
  }
  function synchronize() {
    const bar = step('', 'rect')
    Object.assign(bar, { width: horizontal ? 8 : 84, height: horizontal ? 84 : 8, fill: '#20324E', stroke: 0 })
  }
  for (const { text, no } of lines) {
    graph.line = no
    const top = stack.at(-1)
    const branch = text.match(/^(if|elseif|while)\s*\((.+?)\)(?:\s+(?:then|is|equals)(?:\s*\(([^)]*)\))?(?:\s+then)?)?$/i)
    const otherwise = text.match(/^else(?:\s*\(([^)]*)\))?$/i)
    const loop = text.match(/^endwhile(?:\s*\(([^)]*)\))?$/i)
    const repeat = text.match(/^repeat while\s*\((.+?)\)(?:\s+is\s*\(([^)]*)\))?(?:\s+not\s*\(([^)]*)\))?$/i)
    const partition = text.match(/^(?:partition|group)\s+(.+)\{$/i)
    const choice = text.match(/^switch\s*\((.+)\)$/i)
    const option = text.match(/^case\s*\((.+)\)$/i)
    const parallel = text.match(/^(fork|split)$/i)
    const again = text.match(/^(fork|split)\s+again$/i)
    const join = text.match(/^end\s+(fork|merge|split)$/i)
    if (top?.kind === 'switch' && top.first === undefined && !option) fail(no, '请在 switch 之后添加 case (条件)。')
    if (legacy && !otherwise && !/^endif$/i.test(text)) {
      tails = legacyStep(graph, text, tails, stack)
    } else if (partition) {
      graph.openGroup(caption(partition[1]))
      stack.push({ kind: 'partition', no })
    } else if (text === '}') {
      if (top?.kind !== 'partition') fail(no, '请检查分区和内部分支是否成对结束。')
      graph.closeGroup()
      stack.pop()
    } else if (parallel) {
      const kind = parallel[1].toLowerCase() === 'fork' ? 'fork' : 'split'
      if (kind === 'fork') synchronize()
      stack.push({ kind, no, first: graph.doc.nodes.length, entry: tails, finished: [], count: 1 })
    } else if (again || join) {
      const action = (again ?? join)![1].toLowerCase()
      const kind = action === 'split' ? 'split' : 'fork'
      if (top?.kind !== kind) fail(no, '缺少对应的 ' + kind + '。')
      if (top.first === graph.doc.nodes.length) fail(no, '并行分支中需要至少一个活动。')
      top.finished.push(...tails)
      if (again) {
        top.count++
        top.first = graph.doc.nodes.length
        tails = top.entry
      } else {
        if (top.count < 2) fail(no, '请用 ' + kind + ' again 添加并行分支。')
        tails = top.finished
        if (tails.length && action === 'fork') synchronize()
        if (tails.length && action === 'merge') step('', 'diamond')
        stack.pop()
      }
    } else if (choice) {
      stack.push({ kind: 'switch', no, test: step(choice[1], 'diamond'), finished: [] })
    } else if (option || /^endswitch$/i.test(text)) {
      if (top?.kind !== 'switch') fail(no, '缺少对应的 switch。')
      if (top.first === graph.doc.nodes.length) fail(no, 'case 中需要至少一个活动。')
      if (top.first !== undefined) top.finished.push(...tails)
      if (option) {
        top.first = graph.doc.nodes.length
        tails = [{ node: top.test, label: caption(option[1]) }]
      } else {
        tails = top.finished
        stack.pop()
      }
    } else if (/^start$/i.test(text)) {
      if (graph.doc.nodes.length) fail(no, 'start 只能用于活动图开头。')
      step('开始', 'capsule')
    } else if (/^(?:stop|end|kill|detach)$/i.test(text)) {
      step('结束', 'capsule')
      tails = []
    } else if (text.startsWith(':')) {
      if (!text.endsWith(';') || text.slice(1, -1).includes(';')) fail(no, '请每行写一个活动，以分号结束。')
      step(text.slice(1, -1), 'round')
    } else if (/^repeat$/i.test(text)) {
      stack.push({ kind: 'repeat', no, first: graph.doc.nodes.length })
    } else if (repeat) {
      if (top?.kind !== 'repeat') fail(no, '缺少对应的 repeat。')
      const first = graph.doc.nodes[top.first]
      if (first?.type !== 'text' || !tails.length) fail(no, '循环体中需要至少一个能继续执行的活动。')
      const test = step(repeat[1], 'diamond')
      graph.connect(test, first, { label: caption(repeat[2] || '是') })
      tails = [{ node: test, label: caption(repeat[3] || '否') }]
      stack.pop()
    } else if (branch?.[1].toLowerCase() === 'elseif') {
      if (top?.kind !== 'if' || top.then) fail(no, '请把 elseif 放在 if 和 else 或 endif 之间。')
      top.finished = [...(top.finished ?? []), ...tails]
      tails = [{ node: top.test, label: '否' }]
      top.test = step(branch[2], 'diamond')
      tails = [{ node: top.test, label: caption(branch[3] || '是') }]
    } else if (branch) {
      const test = step(branch[2], 'diamond')
      stack.push({ kind: branch[1].toLowerCase() === 'if' ? 'if' : 'while', no, test })
      tails = [{ node: test, label: caption(branch[3] || '是') }]
    } else if (otherwise) {
      if (top?.kind !== 'if' || top.then) fail(no, '请把 else 放在对应的 if 和 endif 之间。')
      top.then = tails
      tails = [{ node: top.test, label: caption(otherwise[1] || '否') }]
    } else if (/^endif$/i.test(text)) {
      if (top?.kind !== 'if') fail(no, '缺少对应的 if。')
      tails = top.then ? [...top.then, ...tails] : [...tails, { node: top.test, label: '否' }]
      if (top.finished) tails.unshift(...top.finished)
      stack.pop()
    } else if (loop) {
      if (top?.kind !== 'while') fail(no, '缺少对应的 while。')
      for (const tail of tails) graph.connect(tail.node, top.test, tail.label ? { label: tail.label } : {})
      tails = [{ node: top.test, label: caption(loop[1] || '否') }]
      stack.pop()
    } else {
      fail(no, '未识别的活动语法，可使用 :步骤;、if、switch、fork、split、partition、while、repeat 和 stop。')
    }
  }
  const unclosed = stack.at(-1)
  if (unclosed) {
    const closing = { if: 'endif', while: 'endwhile', repeat: 'repeat while', partition: '}',
      fork: 'end fork', split: 'end split', switch: 'endswitch' }
    fail(unclosed.no, '缺少 ' + closing[unclosed.kind] + '。')
  }
  return graph.layout(horizontal ? 'LR' : 'TD')
}
