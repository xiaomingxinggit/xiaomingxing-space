import { describe, expect, it } from 'vitest'
import { makeNote, moveTask, parseNote, toggleTask } from '../server/markdown'
import type { Folders, TaskState } from '../shared/vault'

const folders: Folders = {
  inbox: 'Inbox',
  notes: 'Notes',
  projects: 'Projects',
  bookmarks: 'Bookmarks',
  daily: '日志/日记',
  dailyFormat: 'YYYY-MM-DD',
}
const today = '2026-12-26'

function parse(raw: string, path = 'Inbox/草稿.md') {
  return parseNote({ path, raw, mtime: 1, version: 'v1', readOnly: false }, folders)
}

describe('从原文定位任务', () => {
  const prefix = '\uFEFF---\r\ntype: project\r\nstatus: "active" # 状态\r\npinned: true\r\n' +
    '其他: |\r\n  - [ ] 示例\r\n---\r\n# 项目 A\n- [ ] 测试 📅 2026-12-26\r\n'
  const raw = prefix + '  - [ ] 测试 📅 2026-12-26  \r\n* [X] 已完成'

  it('保留正文中同名任务各自的原始行号、日期和状态', () => {
    expect(parse(raw)).toMatchObject({
      raw, title: '项目 A', kind: 'projects', status: 'active', pinned: true,
      tasks: [
        { line: 9, label: '测试', done: false, date: today },
        { line: 10, label: '测试', done: false, date: today },
        { line: 11, label: '已完成', done: true },
      ],
    })
  })

  it('只替换指定复选框，保留 BOM、混合换行、缩进、行尾空格及未知属性', () => {
    expect(toggleTask(raw, 10, true)).toBe(prefix + '  - [x] 测试 📅 2026-12-26  \r\n* [X] 已完成')
    expect(toggleTask(raw, 11, true)).toBe(raw)
    expect(toggleTask('\uFEFF+ [X] 一', 1, false)).toBe('\uFEFF+ [ ] 一')
  })

  it('往返看板各列只改目标行的状态，保留同名任务和日期格式', () => {
    const todo = prefix + '  1) [ ] 测试\t 📅2026-12-26  \r\n* [X] 已完成'
    const doing = prefix + '  1) [ ] 测试 #看板/进行中\t 📅2026-12-26  \r\n* [X] 已完成'
    const done = prefix + '  1) [x] 测试\t 📅2026-12-26  \r\n* [X] 已完成'
    expect(moveTask(todo, 10, 'doing')).toBe(doing)
    expect(moveTask(doing, 10, 'doing')).toBe(doing)
    expect(moveTask(doing, 10, 'todo')).toBe(todo)
    expect(moveTask(doing, 10, 'done')).toBe(done)
    expect(moveTask(done, 10, 'doing')).toBe(doing)
    expect(moveTask(done, 10, 'todo')).toBe(todo)
    expect(moveTask(done, 11, 'done')).toBe(done)
  })

  it('只认正文结尾或有效日期前的独立标签，已勾选任务以复选框为准', () => {
    const tasks = parse([
      '- [ ] 草稿 #看板/进行中 📅 2026-12-26',
      '- [ ] 回复\t#看板/进行中  ',
      '- [x] 发布 #看板/进行中',
      '- [ ] 讨论 #看板/进行中 的用法',
      '- [ ] 主题#看板/进行中',
      '- [ ] 草稿 #看板/进行中 📅 2026-02-29',
    ].join('\n')).tasks
    expect(tasks).toEqual([
      { line: 1, label: '草稿', date: today, done: false, doing: true },
      { line: 2, label: '回复', done: false, doing: true },
      { line: 3, label: '发布', done: true },
      { line: 4, label: '讨论 #看板/进行中 的用法', done: false },
      { line: 5, label: '主题#看板/进行中', done: false },
      { line: 6, label: '草稿 #看板/进行中 📅 2026-02-29', done: false },
    ])
  })

  it('无日期时在行末空白前插入标签，列表勾选后清除标签', () => {
    const todo = '\uFEFF+ [ ] 讨论 #看板/进行中 的用法  '
    const doing = '\uFEFF+ [ ] 讨论 #看板/进行中 的用法 #看板/进行中  '
    const done = '\uFEFF+ [x] 讨论 #看板/进行中 的用法  '
    expect(moveTask(todo, 1, 'doing')).toBe(doing)
    expect(toggleTask(doing, 1, false)).toBe(doing)
    expect(toggleTask(doing, 1, true)).toBe(done)
    expect(toggleTask(done, 1, false)).toBe(todo)
  })

  it('清理手动重复的末尾状态标签，避免移回待办后仍在进行中', () => {
    const repeated = '- [ ] 计划 #看板/进行中  #看板/进行中 📅 2026-12-26'
    expect(parse(repeated).tasks).toEqual([
      { line: 1, label: '计划', date: today, done: false, doing: true },
    ])
    expect(moveTask(repeated, 1, 'todo')).toBe('- [ ] 计划 📅 2026-12-26')
    expect(toggleTask(repeated, 1, true)).toBe('- [x] 计划 📅 2026-12-26')
  })

  it('只剩状态标签时拒绝清空任务，避免移动后无法再识别', () => {
    expect(() => moveTask('- [ ] #看板/进行中', 1, 'todo')).toThrow(/标题/)
    expect(() => toggleTask('- [ ] #看板/进行中', 1, true)).toThrow(/标题/)
    expect(() => makeNote({ kind: 'tasks', title: '#看板/进行中' }, folders, today)).toThrow(/标题/)
  })

  it('只有日期的任务去除状态标签后仍保留复选框所需的空格', () => {
    const raw = '- [ ] #看板/进行中📅2026-12-26'
    const todo = moveTask(raw, 1, 'todo')
    expect(todo).toBe('- [ ] 📅2026-12-26')
    expect(parse(todo).tasks).toEqual([{ line: 1, label: '', done: false, date: today }])
  })

  it.each(['', ' 📅2026-12-26'])('保留 Obsidian 块 ID 在末尾，原样往返任务 %s', date => {
    const original = '- [ ] 归档' + date + '  ^a1-b2  \r\n'
    const doing = moveTask(original, 1, 'doing')
    expect(doing).toBe(original.replace('归档', '归档 #看板/进行中'))
    expect(parse(doing).tasks).toEqual([{
      line: 1, label: '归档', done: false, doing: true, ...(date && { date: today }),
    }])
    expect(moveTask(doing, 1, 'todo')).toBe(original)
    expect(toggleTask(doing, 1, true)).toBe(original.replace('[ ]', '[x]'))
  })

  it('拒绝移动属性、正文、代码围栏中的任务示例及越界行', () => {
    const source = raw + '\n~~~\n- [ ] 示例\n~~~'
    for (const line of [0, 6, 8, 13, 15]) expect(() => moveTask(source, line, 'doing')).toThrow(/任务/)
  })

  it('不会将未知状态当作待办写回任务', () => {
    const state = 'other' as TaskState
    expect(() => moveTask(raw, 11, state)).toThrow(/状态/)
    expect(() => makeNote({ kind: 'tasks', title: '测试', state }, folders, today)).toThrow(/状态/)
  })

  it('跳过代码围栏，包括内部较短的围栏和未闭合的围栏', () => {
    const code = ['````md', '# 示例', '```', '- [ ] A', '````', '- [ ] B', ' ~~~', '- [ ] C'].join('\n')
    expect(parse(code)).toMatchObject({ title: '草稿', tasks: [{ line: 6, label: 'B', done: false }] })
    expect(() => toggleTask(code, 4, true)).toThrow(/任务/)
    expect(() => toggleTask(code, 8, true)).toThrow(/任务/)
  })

  it('跳过缩进代码，保留列表内的缩进子任务', () => {
    const code = '# 标题\n\n    - [ ] 代码\n\t- [ ] 制表符代码\n- 计划\n    - [ ] 子任务\n\t- [ ] 另一项'
    expect(parse(code).tasks).toEqual([
      { line: 6, label: '子任务', done: false },
      { line: 7, label: '另一项', done: false },
    ])
    expect(() => toggleTask(code, 3, true)).toThrow(/任务/)
    expect(toggleTask(code, 6, true)).toBe(code.replace('[ ] 子任务', '[x] 子任务'))
  })

  it('列表内缩进代码不能当作子任务，返回上一级后仍能继续勾选', () => {
    const code = '- 计划\n\n      - [ ] 代码\n  - [ ] 子任务\n\n正文\n\n    - [ ] 代码'
    expect(parse(code).tasks).toEqual([{ line: 4, label: '子任务', done: false }])
    expect(() => toggleTask(code, 3, true)).toThrow(/任务/)
    expect(() => toggleTask(code, 8, true)).toThrow(/任务/)
  })

  it('识别列表项中开启的围栏，不将结束标记当作新围栏', () => {
    const code = '- ~~~md\n  - [ ] 围栏示例\n  ~~~\n- [ ] 真实任务'
    expect(parse(code).tasks).toEqual([{ line: 4, label: '真实任务', done: false }])
    expect(() => toggleTask(code, 2, true)).toThrow(/任务/)
    expect(toggleTask(code, 4, true)).toBe(code.replace('[ ] 真实任务', '[x] 真实任务'))
  })

  it('拒绝改写 YAML、普通段落及越界行', () => {
    for (const line of [0, 6, 8, 12]) expect(() => toggleTask(raw, line, true)).toThrow(/任务/)
  })

  it('跳过 Obsidian 与 HTML 注释块中的任务', () => {
    const comments = '%%\n- [ ] A\n%%\n<!--\n- [ ] B\n-->\n- [x] C'
    expect(parse(comments).tasks).toEqual([{ line: 7, label: 'C', done: true }])
    expect(() => toggleTask(comments, 2, true)).toThrow(/任务/)
  })

  it('跳过从正文行内开始的跨行注释，未闭合时禁止勾选', () => {
    const comments = '正文 <!-- 注释\n- [ ] 示例\n-->\n- [ ] 任务\n正文 %% 注释\n- [ ] 示例'
    expect(parse(comments).tasks).toEqual([{ line: 4, label: '任务', done: false }])
    expect(() => toggleTask(comments, 2, true)).toThrow(/任务/)
    expect(() => toggleTask(comments, 6, true)).toThrow(/任务/)
  })

  it('只提取行末的有效计划日期，其他日期作为任务文字保留', () => {
    const text = '- [ ] 讨论 📅 2026-12-25 的记录\n- [ ] 非闰年 📅 2026-02-29'
    expect(parse(text).tasks).toEqual([
      { line: 1, label: '讨论 📅 2026-12-25 的记录', done: false },
      { line: 2, label: '非闰年 📅 2026-02-29', done: false },
    ])
  })
})

describe('按目录和属性还原笔记', () => {
  it('忽略正文中的属性写法，按完整目录匹配子目录', () => {
    expect(parse('type: daily', 'Projects/旧版.md').kind).toBe('projects')
    expect(parse('type: daily', 'Projects/旧版/A.md')).toMatchObject({ kind: 'notes', title: 'A' })
    expect(parse('', 'Projects/城市摄影/项目主页.md')).toMatchObject({ kind: 'projects', title: '城市摄影' })
    expect(parse('---\ntype: project\n---', 'Projects/旧版/A.md').kind).toBe('projects')
    expect(parse('url: https://example.org', 'Projects2/A.md').kind).toBe('notes')
    expect(parse('', '日志/日记/2026/12/2026-12-26.md').kind).toBe('daily')
  })

  it('读取带引号的书签网址和锚点', () => {
    const raw = "---\ntype: bookmark\nurl: 'https://example.org/#top'\n---\n"
    expect(parse(raw)).toMatchObject({ kind: 'bookmarks', url: 'https://example.org/#top' })
  })
})

describe('生成新文件', () => {
  it.each([
    ['YYYY-MM-DD', '日志/日记/2026-12-26.md'],
    ['YYYY/MM/YYYY-MM-DD', '日志/日记/2026/12/2026-12-26.md'],
  ] as const)('日记遵循 %s 并固定使用本机日期', (dailyFormat, path) => {
    const note = makeNote({ kind: 'daily', title: '忽略' }, { ...folders, dailyFormat }, today)
    expect(note.path).toBe(path)
    expect(parse(note.raw)).toMatchObject({ kind: 'daily', title: today })
  })

  it('首次建卡直接生成带 TODO 的今日日记', () => {
    const task = makeNote({ kind: 'tasks', title: '采购' }, folders, today)
    expect(task.path).toBe('日志/日记/2026-12-26.md')
    expect(task.raw).toBe('---\ntype: daily\n---\n\n# 2026-12-26\n\n## TODO\n- [ ] 采购 📅 2026-12-26\n')
    expect(parse(task.raw).tasks).toMatchObject([{ label: '采购', date: today, done: false }])
  })

  it.each([
    ['todo', '- [ ] 采购 📅 2026-12-26\n'],
    ['doing', '- [ ] 采购 #看板/进行中 📅 2026-12-26\n'],
    ['done', '- [x] 采购 📅 2026-12-26\n'],
  ] as const)('在 %s 列新建今日任务', (state, raw) => {
    expect(makeNote({ kind: 'tasks', title: '采购', state }, folders, today)).toEqual({
      path: '日志/日记/2026-12-26.md', raw: '---\ntype: daily\n---\n\n# 2026-12-26\n\n## TODO\n' + raw,
    })
  })

  it('用首行命名随手记，保留完整原文', () => {
    const body = '  计划\r\n- [ ] 记录  '
    expect(makeNote({ kind: 'memo', title: '', body }, folders, today)).toEqual({ path: 'Inbox/计划.md', raw: body })
  })

  it('用安全的文件名保存项目，保留标题中的标点和正文中的任务', () => {
    const title = '方案 A/B: 讨论'
    const note = makeNote({ kind: 'projects', title, body: '- [ ] 评审' }, folders, today)
    expect(note.path).toBe('Projects/方案 A B 讨论/项目主页.md')
    expect(note.raw).toContain('created: ' + today)
    expect(note.raw).toContain('## 项目目标')
    expect(note.raw).not.toContain('## 任务')
    expect(parse(note.raw)).toMatchObject({ title, kind: 'projects', status: 'active', tasks: [{ label: '评审' }] })
  })

  it('两种项目的新建校验都使用项目简介这个字段名', () => {
    for (const mode of ['goal', 'ongoing'] as const) {
      expect(() => makeNote({ kind: 'projects', mode, title: '摄影', body: '## 选片' }, folders, today))
        .toThrow('项目简介请用普通段落填写。')
    }
  })

  it('避免隐藏文件、越界路径和 Windows 保留文件名', () => {
    for (const title of ['../.obsidian\\工具', 'CON.txt', 'NUL', 'CONOUT$', '.隐藏']) {
      const { path } = makeNote({ kind: 'notes', title }, folders, today)
      expect(path).toMatch(/^Notes\/(?!\.|con\.|nul\.|conout\$\.)[^/\\]+\.md$/i)
    }
  })

  it('拒绝空白的速记和多行任务标题', () => {
    expect(() => makeNote({ kind: 'memo', title: '', body: ' ' }, folders, today)).toThrow(/内容/)
    expect(() => makeNote({ kind: 'tasks', title: 'A\n- [ ] B' }, folders, today)).toThrow(/标题/)
  })

  it('书签保留网址、摘要和标题', () => {
    const url = 'https://example.org/a?q=1#topic'
    const note = makeNote({ kind: 'bookmarks', title: '资料', url, body: '摘要' }, folders, today)
    expect(note.path).toBe('Bookmarks/资料.md')
    expect(note.raw).toContain('摘要')
    expect(parse(note.raw)).toMatchObject({ kind: 'bookmarks', title: '资料', url })
  })

  it.each(['javascript:alert(1)', 'file:///C:/test', 'https://', 'https://example.org\ntype: project'])(
    '拒绝创建不安全的书签，已有文件中也不提供该链接 %s', url => {
      expect(() => makeNote({ kind: 'bookmarks', title: '链接', url }, folders, today)).toThrow(/网址/)
      expect(parse(`---\ntype: bookmark\nurl: "${url}"\n---`).url).toBeUndefined()
    },
  )
})

it('日记任务默认归入文件名当天，明确指定日期优先，状态回写不向原文补日期', () => {
  const path = '日志/日记/2024/02/2024-02-29 写生.md'
  const raw = '# 写生\r\n想法\r\n- [ ] 订车 ^trip\r\n- [ ] 选地点 📅 2024-03-01\r\n- [x] 整理\r\n'
    + '~~~md\r\n- [ ] 示例\r\n~~~\r\n%%\r\n- [ ] 暂不安排\r\n%%'
  expect(parse(raw, path).tasks).toEqual([
    { label: '订车', line: 3, date: '2024-02-29', done: false },
    { label: '选地点', line: 4, date: '2024-03-01', done: false },
    { label: '整理', line: 5, date: '2024-02-29', done: true },
  ])
  const doing = moveTask(raw, 3, 'doing')
  expect(doing).toBe(raw.replace('订车 ^trip', '订车 #看板/进行中 ^trip'))
  expect(moveTask(doing, 3, 'done')).toBe(raw.replace('[ ] 订车', '[x] 订车'))
  expect(parse(doing, path).tasks[0]).toMatchObject({ doing: true, date: '2024-02-29' })
  for (const other of ['Inbox/2024-02-29.md', '日志/日记/2025-02-29.md', '日志/日记/随笔.md']) {
    expect(parse(raw, other).tasks[0].date).toBeUndefined()
  }
})
