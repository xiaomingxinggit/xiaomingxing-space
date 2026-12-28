import { expect, it } from 'vitest'
import { changeProgress, parseProgress, type TreeOp } from '../shared/project-tree'

it('按原文行号和缩进建立层级，父项只汇总末级任务，忽略手写父项的勾选状态', () => {
  const raw = ['# 项目进度', '', '- [x] 发布', '  * [ ] 素材', '\t+ [X] 图片 ^img', '\t- [x] 文字',
    '  - [ ] 审核', '- [ ] 归档'].join('\n')
  expect(parseProgress(raw)).toEqual([
    { line: 3, depth: 0, title: '发布', done: false, total: 3, completed: 2 },
    { line: 4, depth: 1, parent: 3, title: '素材', done: true, total: 2, completed: 2 },
    { line: 5, depth: 2, parent: 4, title: '图片', done: true, total: 1, completed: 1 },
    { line: 6, depth: 2, parent: 4, title: '文字', done: true, total: 1, completed: 1 },
    { line: 7, depth: 1, parent: 3, title: '审核', done: false, total: 1, completed: 0 },
    { line: 8, depth: 0, title: '归档', done: false, total: 1, completed: 0 },
  ])
})

it('识别末尾任意次序的日期、优先级和块标识，保留正文内的图标', () => {
  const raw = ['1. [ ] 发送 📅 邀请 🔼 📅2027-01-02 🛫 2026-12-28 ^id-2  ',
    '2. [ ] 查收 ⏫', '3. [x] 归档 🔽'].join('\r\n')
  expect(parseProgress(raw)).toMatchObject([
    { title: '发送 📅 邀请', start: '2026-12-28', due: '2027-01-02', priority: 'medium' },
    { title: '查收', priority: 'high' }, { title: '归档', priority: 'low' },
  ])
})

it('跳过属性、注释、缩进代码和围栏中的示例，正文分隔的列表独立计数', () => {
  const raw = ['\uFEFF---', '- [ ] 属性', '---', '    - [ ] 缩进代码', '~~~~md', '- [ ] 代码', '~~~',
    '- [ ] 仍在代码中', '~~~~', '%%', '- [ ] 注释', '%%', '<!--', '- [ ] 隐藏', '-->', '- [ ] 设计',
    '  ```md', '  - [x] 案例', '  ```', '  - [ ] 绘图', '## 上线', '  - [x] 发布'].join('\n')
  expect(parseProgress(raw)).toMatchObject([
    { title: '设计', depth: 0, total: 1 }, { title: '绘图', depth: 1 }, { title: '发布', depth: 0 },
  ])
})

it('普通列表下的缩进任务仍可勾选，不把列表内的缩进代码当成任务', () => {
  const raw = ['- 背景', '      - [ ] 代码', '    - [ ] 确认', '\t- [x] 汇总',
    '-     [ ] 缩进代码', '- ~~~md', '      ~~~', '  - [ ] 示例', '  ~~~', '- [ ] 准备'].join('\n')
  expect(parseProgress(raw).map(item => item.title)).toEqual(['确认', '汇总', '准备'])
  expect(changeProgress(raw, { kind: 'toggle', line: 3, done: true })).toBe(raw.replace('[ ] 确认', '[x] 确认'))
})

it('从空文档添加任务和子任务，新任务在父项子树末尾，按原缩进和换行写入', () => {
  const first = changeProgress('', { kind: 'add', fields: { title: '  计划  ' } })
  expect(first).toBe('# 项目进度\n\n- [ ] 计划\n')
  expect(changeProgress(first, { kind: 'add', parent: 3, fields: { title: '设计' } }))
    .toBe(first + '  - [ ] 设计\n')
  const raw = '\uFEFF# 计划\r\n- [x] 策划\r\n\t* [X] 方案\r\n- [ ] 下周\r\n\r\n手记'
  const added = changeProgress(raw, { kind: 'add', parent: 2,
    fields: { title: '执行', start: '2026-12-28', due: '2027-01-01', priority: 'high' } })
  expect(added).toBe(raw.replace('[x]', '[ ]').replace('- [ ] 下周',
    '\t- [ ] 执行 🛫 2026-12-28 📅 2027-01-01 ⏫\r\n- [ ] 下周'))
})

it('改名、清空属性仅替换任务正文，保留手记、标识、缩进和混合换行', () => {
  const raw = '\uFEFF* [ ] 筹备\r\n\t+   [X]   旧名 🔼 📅 2027-01-01   ^id-5  \n\t\t备注 **手写**\r\n尾注'
  const changed = changeProgress(raw, { kind: 'edit', line: 2, fields: { title: '新名' } })
  expect(changed).toBe(raw.replace('旧名 🔼 📅 2027-01-01', '新名').replace('* [ ]', '* [x]'))
})

it('给仅有块标识的任务补标题时，块标识仍能在 Obsidian 中引用', () => {
  const changed = changeProgress('- [ ] ^link\n', { kind: 'edit', line: 1, fields: { title: '核对' } })
  expect(changed).toBe('- [ ] 核对 ^link\n')
})

it('勾选父项同步整个子树，取消末级任务逐级恢复父项，其他分支不受影响', () => {
  const raw = '- [ ] 交付\n  - [ ] 安装\n    - [ ] 开机\n  - [X] 验收\n- [ ] 另一个'
  const done = changeProgress(raw, { kind: 'toggle', line: 1, done: true })
  expect(done).toBe('- [x] 交付\n  - [x] 安装\n    - [x] 开机\n  - [X] 验收\n- [ ] 另一个')
  expect(changeProgress(done, { kind: 'toggle', line: 3, done: false })).toBe(raw)
})

it('只在空树按给定层级和顺序导入，父项由末级决定', () => {
  const op: TreeOp = { kind: 'import', items: [
    { title: '筹备', done: false }, { title: '海报', depth: 1, done: true, due: '2027-01-02' },
    { title: '宣传', done: false, priority: 'low' },
  ] }
  const imported = changeProgress('# 计划\n\n说明\n', op)
  expect(imported).toBe('# 计划\n\n说明\n- [x] 筹备\n  - [x] 海报 📅 2027-01-02\n- [ ] 宣传 🔽\n')
  expect(() => changeProgress(imported, op)).toThrow(/导入/)
})

it('拒绝损坏的操作、无效属性、非任务行号和跳级导入', () => {
  const raw = '# 计划\n- [ ] 准备\n'
  for (const fields of [
    null, {}, { title: 23 }, { title: '   ' }, { title: '多行\n- [ ] 注入' }, { title: '未闭合 <!--' },
    { title: '项目', due: null }, { title: '项目', due: '2027-02-29' }, { title: '项目', start: '1/2' },
    { title: '项目', due: '2027-01-02', start: '2027-02-01' }, { title: '项目', priority: 'bad' },
  ]) expect(() => changeProgress(raw, { kind: 'add', fields } as TreeOp)).toThrow(/[\u4e00-\u9fff]/)
  for (const op of [null, {}, { kind: 'unknown' }, { kind: 'delete', line: '2' }, { kind: 'delete', line: 1 },
    { kind: 'toggle', line: 2, done: 'false' }, { kind: 'add', parent: 3, fields: { title: '项目' } },
    { kind: 'move', line: 2, target: 2, position: 'bad' },
  ]) expect(() => changeProgress(raw, op as TreeOp)).toThrow(/[\u4e00-\u9fff]/)
  for (const items of [null, [], [null], [{ title: '项目' }], [{ title: '项目', done: true, depth: 1 }],
    [{ title: '项目', done: false }, { title: '跳级', done: true, depth: 2 }],
  ]) expect(() => changeProgress('', { kind: 'import', items } as TreeOp)).toThrow(/[\u4e00-\u9fff]/)
})

it('属性、围栏或注释未闭合时给出原文提示，禁止写入', () => {
  for (const raw of ['---\n# 标题', '~~~md\n示例', '%%\n', '<!--\n- [ ] 测试']) {
    expect(() => parseProgress(raw)).toThrow(/原文/)
    expect(() => changeProgress(raw, { kind: 'add', fields: { title: '执行' } })).toThrow(/原文/)
  }
})

it('同步父项时只处理首个复选框，标题内的其他方括号保持原样', () => {
  const raw = '- [ ] 完成 [x] 标记\n- [X] 保留 [ ] 文本\n'
  expect(changeProgress(raw, { kind: 'add', fields: { title: '备注' } })).toBe(raw + '- [ ] 备注\n')
})

it('串行移动整棵子树到另一项内、前、后，重置缩进并更新两侧汇总', () => {
  const raw = '- [ ] 一\n  - [x] 甲\n  * [ ] 乙 ^id\n    - [ ] 子\n- [x] 二\n\t- [x] 丙\n- [ ] 三\n'
  const inside = changeProgress(raw, { kind: 'move', line: 3, target: 5, position: 'inside' })
  expect(inside).toBe('- [x] 一\n  - [x] 甲\n- [ ] 二\n\t- [x] 丙\n\t* [ ] 乙 ^id\n\t  - [ ] 子\n- [ ] 三\n')
  const before = changeProgress(inside, { kind: 'move', line: 5, target: 1, position: 'before' })
  expect(before).toBe('* [ ] 乙 ^id\n  - [ ] 子\n- [x] 一\n  - [x] 甲\n- [x] 二\n\t- [x] 丙\n- [ ] 三\n')
  const after = changeProgress(before, { kind: 'move', line: 1, target: 5, position: 'after' })
  expect(after).toBe('- [x] 一\n  - [x] 甲\n- [x] 二\n\t- [x] 丙\n* [ ] 乙 ^id\n  - [ ] 子\n- [ ] 三\n')
})

it('可移出祖先子树，但不能把父项移到自身或任一后代旁边', () => {
  const raw = '- [ ] 一\n  - [ ] 二\n    - [ ] 三\n'
  expect(changeProgress(raw, { kind: 'move', line: 3, target: 1, position: 'after' }))
    .toBe('- [ ] 一\n  - [ ] 二\n- [ ] 三\n')
  for (const position of ['before', 'inside', 'after'] as const) {
    for (const target of [1, 2, 3]) {
      expect(() => changeProgress(raw, { kind: 'move', line: 1, target, position })).toThrow(/自身|子任务/)
    }
  }
})

it('只删选中任务和后代，保留备注、同级、其他段落并重算父项', () => {
  const raw = '\uFEFF- [ ] 计划\n  手记\n  - [ ] 甲\n    - [ ] 子\n  - [x] 乙\n\n## 说明\n原文'
  expect(changeProgress(raw, { kind: 'delete', line: 3 }))
    .toBe('\uFEFF- [x] 计划\n  手记\n  - [x] 乙\n\n## 说明\n原文')
  expect(() => changeProgress(raw, { kind: 'delete', line: 1 })).toThrow(/原文/)
  expect(() => changeProgress(raw + '\n- [ ] 新项', { kind: 'move', line: 1, target: 9, position: 'after' })).toThrow(/原文/)
})

it('层级过深导致 Markdown 缩进累计超过本地请求上限时拒绝导入', () => {
  const items = Array.from({ length: 2100 }, (_, depth) => ({ title: '节点', depth, done: true }))
  expect(() => changeProgress('', { kind: 'import', items })).toThrow(/过大|超过/)
})

it('移走最后一个子任务后，原父项保留移动前显示的完成状态', () => {
  const raw = '- [ ] 准备\n  - [x] 采集\n- [ ] 制作\n'
  expect(changeProgress(raw, { kind: 'move', line: 2, target: 3, position: 'inside' }))
    .toBe('- [x] 准备\n- [x] 制作\n  - [x] 采集\n')
})

it('根任务沿用最后一组的缩进', () => {
  const raw = '  - [ ] 计划\n# 另一组\n- [ ] 采购\n'
  expect(changeProgress(raw, { kind: 'add', fields: { title: '提交' } })).toBe(raw + '- [ ] 提交\n')
})

it.each([
  ['列表', '  - A 的说明\n'],
  ['段落', '  A 的说明\n  第二行\n'],
  ['围栏', '  ~~~md\n  - [ ] A 的示例\n  ~~~\n'],
])('追加根任务时，最后一个子任务之后的手写%s仍归原父项', (_, note) => {
  const group = '- [ ] A\n  - [ ] 子\n' + note
  const footer = '\n## 其他\n原文'
  expect(changeProgress(group + footer, { kind: 'add', fields: { title: 'B' } }))
    .toBe(group + '- [ ] B\n' + footer)
})

it('移动时拒绝造成旁边任务意外降级的混合缩进', () => {
  const mixed = '- [ ] 待移动\n1. [ ] 事项\n  - [ ] 同级\n'
  expect(() => changeProgress(mixed, { kind: 'move', line: 1, target: 2, position: 'after' })).toThrow(/原文/)
})
