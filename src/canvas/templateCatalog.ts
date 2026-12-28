import type { CanvasDocument, CanvasEdge, CanvasNode, Shape } from '../../shared/board-types'
import { bounds, center, emptyBoard, uid } from './boardModel'
import { templates as originals } from './illustrations'

export type Template = typeof originals[number] & { category: string }
type Style = Pick<CanvasNode, 'color' | 'fill' | 'stroke' | 'ink' | 'size' | 'bold' | 'align' | 'layout' |
  'rows' | 'cols' | 'cellStyles' | 'colWidths' | 'squareCorners' | 'merges' | 'material'>
type Add = (kind: Shape, text: string, x: number, y: number, w: number, h: number, style?: Style) => CanvasNode
type Link = (from: CanvasNode, to: CanvasNode, style?: Omit<CanvasEdge, 'id' | 'fromNode' | 'toNode'>) => void

function sample(id: string, category: string, title: string, description: string, draw: (add: Add, link: Link) => void): Template {
  return { id, category, title, description, create(at): CanvasDocument {
    const doc = emptyBoard()
    const add: Add = (shape, text, x, y, width, height, style) => {
      const node: CanvasNode = { id: uid(), type: 'text', shape, x, y, width, height, text, ...style }
      doc.nodes.push(node)
      return node
    }
    draw(add, (a, b, style) => doc.edges.push({
      id: uid(), fromNode: a.id, toNode: b.id, color: '#7C92B5', ...style,
    }))
    const origin = center(bounds(doc.nodes)!)
    for (const node of doc.nodes) {
      node.x += Math.round(at.x - origin.x)
      node.y += Math.round(at.y - origin.y)
    }
    return doc
  } }
}

const groups: Record<string, string> = {
  mind: '流程与结构', brainstorm: '灵感与创意', retro: '总结与复盘',
  swot: '规划与分析', story: '灵感与创意', travel: '规划与分析',
}
const title = { size: 28, bold: true }
const primary = { fill: '#4E72E4', ink: '#FFFFFF', stroke: 0, bold: true }
const tones = [
  { fill: '#E1EDFF', ink: '#204DA8', color: '#7498F5' },
  { fill: '#D8F5E9', ink: '#156A54', color: '#59B89F' },
  { fill: '#FFF1CC', ink: '#995C11', color: '#E6B363' },
  { fill: '#EEE6FF', ink: '#6645A6', color: '#AB8BE4' },
]

export const templates: Template[] = [
  ...originals.map(item => ({ ...item, category: groups[item.id] })),
  sample('flow', '流程与结构', '流程图', '用判断和分支梳理一个决策流程', (add, link) => {
    const start = add('capsule', '收到反馈', 0, 134, 132, 56, primary)
    const issue = add('round', '记录问题', 200, 130, 138, 64, tones[0])
    const decision = add('diamond', '可复现？', 408, 88, 184, 148, tones[2])
    const todo = add('round', '安排修复', 690, 130, 138, 64, tones[1])
    const retry = add('round', '补充信息', 426, 318, 148, 64, tones[3])
    link(start, issue)
    link(issue, decision)
    link(decision, todo, { label: '是' })
    link(decision, retry, { label: '否' })
    link(retry, issue, { line: 'elbow', fromSide: 'left', toSide: 'bottom' })
  }),
  sample('tree', '流程与结构', '组织架构图', '用树状图展开团队分工和职责', (add, link) => {
    const root = add('mind', '项目小组', 386, 0, 164, 64, { layout: 'tree', ...primary, size: 22 })
    const teams = [['研究', '访谈', '数据分析'], ['设计', '交互', '视觉'], ['开发', '前端', '后端']]
    teams.forEach(([team, ...tasks], i) => {
      const x = 320 * i
      const branch = { line: 'elbow', fromSide: 'bottom', toSide: 'top', color: tones[i].color, mind: true } as const
      const group = add('mind', team, x + 72, 150, 152, 58, { layout: 'tree', ...tones[i], stroke: 0, bold: true })
      link(root, group, branch)
      tasks.forEach((task, j) => {
        const leaf = add('mind', task, x + j * 160, 288, 136, 54,
          { layout: 'tree', ...tones[i], fill: '#FFFFFF', stroke: 1 })
        link(group, leaf, branch)
      })
    })
  }),
  sample('timeline', '流程与结构', '时间线', '沿时间顺序安排阶段和里程碑', (add, link) => {
    let previous = add('mind', '新书出版', 0, 128, 144, 64, { layout: 'timeline', ...primary, size: 22 })
    const steps = [['一月', '确定选题'], ['三月', '完成初稿'], ['六月', '修改校对'], ['九月', '正式发行']]
    steps.forEach(([date, event], i) => {
      const x = 206 + i * 182
      const top = i % 2 === 0
      const style = { ...tones[i], layout: 'timeline' } as const
      const month = add('mind', date, x, 132, 130, 56, { ...style, stroke: 0, bold: true })
      const milestone = add('mind', event, x - 14, top ? 0 : 264, 158, 56, { ...style, fill: '#FFFFFF' })
      link(previous, month, { line: 'straight', mind: true, fromSide: 'right', toSide: 'left' })
      link(month, milestone, { line: 'straight', mind: true, color: style.color,
        fromSide: top ? 'top' : 'bottom', toSide: top ? 'bottom' : 'top' })
      previous = month
    })
  }),
  sample('priority', '规划与分析', '优先级矩阵', '按重要和紧急程度排列四象限便签', add => {
    const tasks = [
      ['重要且紧急', '立即处理', '提交报名表'], ['重要不紧急', '安排时间', '每周健身三次'],
      ['紧急不重要', '委托他人', '代取快递'], ['不重要不紧急', '暂时搁置', '整理旧相册'],
    ]
    tasks.forEach(([group, action, note], i) => {
      const x = i % 2 * 388
      const y = Math.floor(i / 2) * 226
      const tone = tones[[2, 1, 0, 3][i]]
      add('frame', group, x, y, 370, 208, { ...tone, stroke: 0, size: 20 })
      add('text', action, x + 14, y + 64, 136, 48, { ...tone, size: 18, bold: true })
      add('sticky', note, x + 160, y + 56, 182, 124, { fill: '#FFFFFF', align: 'center' })
    })
  }),
  sample('journey', '规划与分析', '用户旅程图', '从行为、感受和机会梳理产品体验', add => {
    add('text', '第一次到店取餐', 0, 0, 848, 68, title)
    const steps = [
      ['发现', '浏览菜单', '选择太多', '展示招牌菜'],
      ['下单', '挑选套餐', '担心等太久', '预估等待时间'],
      ['取餐', '前往门店', '找不到取餐口', '增加路线指引'],
      ['回访', '填写评价', '喜欢这次体验', '保存常点套餐'],
    ]
    const rows = ['阶段', '行为', '感受', '机会']
    rows.forEach((text, j) => {
      add('text', text, 0, 88 + j * 92, 88, 70, { bold: true })
    })
    steps.forEach((step, i) => step.forEach((value, j) => {
      add(j ? 'round' : 'chevron', value, 94 + i * 186, 88 + j * 92, 174, 70,
        { ...tones[i], fill: j ? tones[i].fill : tones[i].color, stroke: 0,
          ink: j ? tones[i].ink : '#14233E', bold: !j, size: 17 })
    }))
  }),
  sample('meeting', '总结与复盘', '会议纪要', '记录议题、讨论结论和下一步行动', add => {
    add('text', '展览筹备会', 0, 0, 768, 60, title)
    const notes = [['议题', '确定场地和开放时间'], ['结论', '周末在一楼大厅举办'], ['待确认', '海报印刷数量']]
    notes.forEach(([heading, text], i) => {
      add('frame', heading, i * 264, 80, 240, 132, { ...tones[i], stroke: 0 })
      add('text', text, i * 264, 136, 240, 56, { ink: tones[i].ink, size: 16 })
    })
    add('table', '行动项\t负责人\t完成时间\n确认场地\t策划组\t周一\n绘制海报\t设计组\t周三\n布置展位\t现场组\t周五',
      0, 236, 768, 240, { rows: 4, cols: 3, size: 18, color: '#A9BFDE', stroke: 1, fill: '#F7FAFF' })
  }),
  sample('pyramid', '流程与结构', '金字塔图', '按结论、理由和依据组织演示内容', add => {
    add('text', '社区书房开放时间调整建议', 0, 0, 870, 58, title)
    const layers = [
      ['结论', '周五延长开放至晚上九点', '#3659C2', '#E4ECFF'],
      ['理由', '让下班晚的读者也能借书', '#177D7B', '#DAF4EE'],
      ['依据', '上月有 48 位读者提出晚间借阅需求', '#7252C9', '#EEE7FF'],
    ]
    // 梯形的上底是下底的 60%，相邻两层的边长匹配。
    const sizes = [[162, 136], [270, 90], [450, 150]]
    let y = 82
    layers.forEach(([heading, text, fill, background], i) => {
      const [width, height] = sizes[i]
      add(i ? 'trapezoid' : 'triangle', heading, (450 - width) / 2, y, width, height,
        { fill, ink: '#FFFFFF', size: 21, stroke: 0, bold: true })
      add('round', text, 478, y + height / 2 - (i ? 36 : 12), 406, 72,
        { fill: background, ink: fill, stroke: 0, size: 20, bold: true })
      y += height + 8
    })
  }),
  sample('business', '规划与分析', '商业模式画布', '用九个模块分析客户、价值主张、收入和成本', add => {
    add('text', '社区花店的鲜花订阅服务', 0, 0, 990, 60, title)
    function block(label: string, value: string, x: number, y: number, width: number, height: number, index: number) {
      const tone = tones[index]
      add('frame', label, x, y, width, height, { ...tone, size: 19, stroke: 0 })
      add('round', value, x + 12, y + 48, width - 24, height - 60,
        { fill: '#FFFFFF', stroke: 0, ink: tone.ink, size: 17 })
    }
    block('重要伙伴', '本地花农\n社区配送站', 0, 72, 190, 306, 0)
    block('关键业务', '每周选花与配送', 200, 72, 190, 148, 0)
    block('核心资源', '花艺师与冷藏柜', 200, 230, 190, 148, 0)
    block('价值主张', '每周一束当季花\n送到家门口', 400, 72, 190, 306, 3)
    block('客户关系', '按喜好定期换花', 600, 72, 190, 148, 1)
    block('渠道通路', '门店与社区团购', 600, 230, 190, 148, 1)
    block('客户细分', '附近住户\n小型工作室', 800, 72, 190, 306, 1)
    block('成本结构', '花材采购、包装与配送', 0, 388, 490, 132, 2)
    block('收入来源', '按月订阅及节日礼盒', 500, 388, 490, 132, 2)
  }),
  sample('architecture', '流程与结构', '系统架构图', '分层展示应用、服务和数据存储的依赖关系', (add, link) => {
    add('text', '线上书店系统架构', 0, 0, 842, 60, title)
    const layers = [
      ['应用层', '读者端', '商家后台', '运营看板'],
      ['服务层', '订单服务', '商品服务', '统计服务'],
      ['数据层', '订单库', '商品库', '分析库'],
    ]
    const rows = layers.map(([label, ...items], row) => {
      const tone = tones[[0, 1, 3][row]]
      const y = 74 + row * 166
      add('frame', '', 0, y, 850, 126, { fill: tone.fill, stroke: 0 })
      add('text', label, 12, y + 30, 130, 66, { ink: tone.ink, size: 21, bold: true, align: 'center' })
      return items.map((name, col) => add(row === 2 ? 'cylinder' : 'round', name, 172 + col * 232, y + 21,
        184, 84, { ...tone, fill: '#FFFFFF', size: 19, bold: true }))
    })
    for (const row of [0, 1]) rows[row].forEach((node, i) => {
      link(node, rows[row + 1][i], { fromSide: 'bottom', toSide: 'top', stroke: 3 })
    })
    link(rows[0][0], rows[1][1], { line: 'rounded', fromSide: 'bottom', toSide: 'top' })
  }),
  sample('swimlane', '流程与结构', '泳道图', '按角色划分借阅流程的职责与交接步骤', (add, link) => {
    add('text', '图书预约与取书流程', 0, 0, 960, 60, title)
    const labels = ['读者', '借阅系统', '图书管理员']
    labels.forEach((label, i) => {
      const y = 78 + i * 150
      add('frame', '', 0, y, 990, 146, { fill: tones[i].fill, stroke: 0, squareCorners: true })
      add('rect', label, 0, y, 142, 146, { fill: tones[i].ink, ink: '#FFFFFF', stroke: 0, bold: true })
    })
    const step = (text: string, col: number, row: number, end = false) =>
      add(end ? 'capsule' : 'round', text, 164 + col * 216, 119 + row * 150, 160, 64,
        { ...tones[row], fill: '#FFFFFF', size: 17 })
    const steps = [
      step('提交借阅申请', 0, 0, true), step('核对库存', 0, 1), step('生成取书单', 1, 1),
      step('查找图书', 1, 2), step('放入取书柜', 2, 2), step('发送取书码', 2, 1),
      step('凭码取书', 2, 0), step('借阅成功', 3, 0, true),
    ]
    steps.slice(1).forEach((node, i) => link(steps[i], node, { line: 'straight', stroke: 3, color: '#637FA7' }))
  }),
  sample('gantt', '规划与分析', '项目甘特图', '按周规划项目进度、交付与里程碑', add => {
    add('text', '展览筹备进度表', 0, 0, 920, 60, title)
    const weeks = Array.from({ length: 6 }, (_, i) => '第 ' + (i + 1) + ' 周')
    const schedule: [string, number, string[]][] = [
      ['展览策划', 1, ['选题', '定稿']], ['展品征集', 2, ['发布', '征集', '筛选']],
      ['空间设计', 3, ['测绘', '出图']], ['现场布展', 5, ['搭建', '验收']], ['对外开放', 6, ['开幕']],
    ]
    const cellStyles: CanvasNode['cellStyles'] = {}
    const rows = [['筹备事项', ...weeks]]
    rows[0].forEach((_, col) => { cellStyles['0,' + col] = { fill: '#3659C2', ink: '#FFFFFF', bold: true } })
    schedule.forEach(([label, start, events], i) => {
      const cells = [label, ...weeks.map(() => '')]
      const tone = tones[i % tones.length]
      events.forEach((text, j) => {
        cells[start + j] = text
        cellStyles[(i + 1) + ',' + (start + j)] = { fill: tone.fill, ink: tone.ink, bold: true }
      })
      rows.push(cells)
    })
    add('table', rows.map(row => row.join('\t')).join('\n'), 0, 80, 920, 420,
      { rows: rows.length, cols: weeks.length + 1, colWidths: [170, ...weeks.map(() => 125)], cellStyles,
        align: 'center', stroke: 1, color: '#D3DBEA', size: 18, fill: '#FFFFFF' })
  }),
  sample('kanban', '项目管理', '任务看板', '把便签从待办拖到进行中、待确认和已完成', add => {
    add('text', '周末旧书市集', 0, 0, 934, 60, title)
    const columns = [
      ['待办', '制作摊位地图', '借六张折叠桌', '准备零钱和纸袋'],
      ['进行中', '招募志愿者', '整理捐赠书目'],
      ['待确认', '雨天备用场地'],
      ['已完成', '确定开放时间', '发布招募海报'],
    ]
    columns.forEach(([status, ...cards], i) => {
      const x = i * 238, tone = tones[[0, 2, 3, 1][i]]
      add('frame', status, x, 72, 220, 374, { ...tone, stroke: 0, size: 20, bold: true })
      cards.forEach((card, j) => add('sticky', card, x + 14, 126 + j * 104, 192, 90,
        { stroke: 0, size: 17, fill: '#FFFFFF', ink: tone.ink, align: 'center' }))
    })
  }),
  sample('okr', '项目管理', 'OKR 目标拆解', '从季度目标拆解关键结果和行动计划', (add, link) => {
    const root = add('round', '目标\n让更多人走进书店', 0, 148, 224, 112, { ...primary, size: 21 })
    const rows = [
      ['每周到店人数达到 300 人', '每周举办一次读书会'],
      ['新增 80 位会员', '推出新读者体验卡'],
      ['老顾客回访率达到 40%', '每月寄送一次主题书单'],
    ]
    rows.forEach(([result, action], i) => {
      const y = i * 148
      const kr = add('round', 'KR ' + (i + 1) + '\n' + result, 308, y, 284, 112, { ...tones[i], bold: true })
      const work = add('sticky', action, 676, y, 242, 112, { ...tones[i], stroke: 0, align: 'center' })
      link(root, kr, { line: 'curve', fromSide: 'right', toSide: 'left', color: tones[i].color })
      link(kr, work, { color: tones[i].color })
    })
  }),
  sample('weekly-report', '项目管理', '项目周报', '汇报本周成果、遇到的问题和下周安排', add => {
    add('text', '社区花园改造进展', 0, 0, 880, 60, title)
    const stats = [['已认领花坛', '12 / 16'], ['新增志愿者', '8 人'], ['完成种植', '42 株']]
    stats.forEach(([label, value], i) => {
      const x = 304 * i
      add('frame', label, x, 78, 272, 148, { ...tones[i], size: 18, stroke: 0 })
      add('text', value, x + 12, 130, 248, 72, { ink: tones[i].ink, bold: true, size: 36, align: 'center' })
    })
    add('table', '本周成果\t清理东侧空地，完成第一批移栽\n遇到的问题\t雨水较多，西侧花坛出现积水\n下周安排\t疏通排水沟，组织周六的种植活动',
      0, 252, 880, 210, { rows: 3, cols: 2, colWidths: [188, 692], fill: '#FFFFFF', color: '#C2D2EE', stroke: 1,
        cellStyles: { '0,0': { fill: tones[1].fill }, '1,0': { fill: tones[2].fill }, '2,0': { fill: tones[0].fill } } })
  }),
  sample('roadmap', '产品设计', '产品路线图', '分阶段安排产品功能和验证标准', add => {
    add('text', '社区借物平台', 0, 0, 942, 60, title)
    const steps = [
      ['01   需求调研', '访谈邻居', '整理闲置物品', '找到 3 类常借物品'],
      ['02   小范围试用', '登记物品', '扫码借还', '完成 20 次借还'],
      ['03   公开上线', '附近物品搜索', '到期提醒', '覆盖 5 个小区'],
      ['04   持续改进', '增加评价', '优化预约', '回访 30 位用户'],
    ]
    steps.forEach(([name, a, b, target], i) => {
      const x = i * 238
      add('chevron', name, x, 80, 228, 78, { fill: tones[i].ink, ink: '#FFFFFF', bold: true, stroke: 0, size: 16 })
      for (const [j, text] of [a, b].entries()) add('round', text, x, 180 + j * 86, 216, 72, { ...tones[i], stroke: 0 })
      add('text', target, x, 350, 216, 56, { ink: tones[i].ink, size: 16, bold: true, align: 'center' })
    })
  }),
  sample('wireframe', '产品设计', '手机页面原型', '通过三个可编辑的手机页面展示预约路径', (add, link) => {
    const pages = [
      ['预约场地', '羽毛球馆', '一号场地', '二号场地', '查看场次'],
      ['选择场次', '周六 6 月 12 日', '09:00 – 10:00', '10:00 – 11:00', '确认预约'],
      ['预约成功', '一号场地', '周六 6 月 12 日', '09:00 – 10:00', '查看预约'],
    ]
    const devices = pages.map(([name, heading, a, b, action], i) => {
      const x = i * 332
      const device = add('frame', '', x, 0, 264, 448, { fill: '#F6F8FC', color: '#A4B4CB', stroke: 2 })
      add('text', name, x + 20, 24, 224, 44, { bold: true, size: 20, align: 'center' })
      add('round', heading, x + 20, 90, 224, 92, { ...tones[i], stroke: 0, bold: true })
      for (const [j, text] of [a, b].entries()) add('round', text, x + 20, 204 + j * 64, 224, 52,
        { fill: '#FFFFFF', color: j ? '#D1DAE8' : '#6896FB', stroke: 1, size: 16 })
      add('capsule', action, x + 20, 366, 224, 56, primary)
      return device
    })
    link(devices[0], devices[1], { stroke: 3 })
    link(devices[1], devices[2], { stroke: 3 })
  }),
  sample('persona', '产品设计', '用户画像', '记录访谈对象的使用场景、目标和困扰', add => {
    add('frame', '', 0, 0, 266, 426, { ...tones[0], stroke: 0 })
    add('emoji', '读者', 65, 50, 136, 136, { material: 'avatar:07' })
    add('text', '小林\n通勤读者', 14, 202, 238, 98, { size: 23, bold: true, ink: tones[0].ink, align: 'center' })
    add('text', '每天坐地铁 45 分钟', 14, 322, 238, 56, { size: 17, align: 'center' })
    const notes = [['使用场景', '在通勤路上读完一篇短文'], ['目标', '每天读一点，记住关键内容'],
      ['困扰', '隧道里没有信号，经常加载失败'], ['设计机会', '出门前自动保存未读文章']]
    notes.forEach(([label, text], i) => {
      add('round', label, 290, i * 110, 142, 96, { ...tones[i], bold: true, stroke: 0 })
      add('round', text, 448, i * 110, 382, 96, { ...tones[i], fill: '#FFFFFF', stroke: 1 })
    })
  }),
  sample('erd', '软件建模', '实体关系图', '标注数据库表的主键、外键和一对多关系', (add, link) => {
    add('text', '借阅记录与读者、图书的关系', 0, 0, 890, 64, title)
    const entities = [
      ['读者', 'PK\t读者编号', '\t姓名', '\t联系方式', '\t注册日期'],
      ['借阅记录', 'PK\t记录编号', 'FK\t读者编号', 'FK\t图书编号', '\t借出时间'],
      ['图书', 'PK\t图书编号', '\t书名', '\t作者', '\t出版社'],
    ]
    const tables = entities.map(([name, ...rows], i) => add('table', [name + '\t', ...rows].join('\n'), i * 332, 88, 236, 290,
      { rows: 5, cols: 2, colWidths: [64, 172], merges: { '0,0': [1, 2] }, stroke: 1, size: 17,
        color: tones[i].color, fill: '#FFFFFF', cellStyles: { '0,0': { fill: tones[i].ink, ink: '#FFFFFF', bold: true } } }))
    for (const i of [0, 2]) link(tables[i], tables[1], { fromEnd: 'one', toEnd: 'zeroOrMany', stroke: 2 })
  }),
  sample('fishbone', '规划与分析', '鱼骨图', '梳理问题的可能原因，逐项核对证据', (add, link) => {
    const issue = add('round', '到店取餐\n等待时间长', 760, 166, 166, 108, primary)
    const spine = [0, 246, 492, 738].map(x => add('ellipse', '', x, 214, 12, 12, { fill: '#5474BB', stroke: 0 }))
    const causes = [['人员', '高峰期人手少'], ['流程', '订单重复确认'], ['设备', '打单机偶发卡纸'],
      ['物料', '餐盒补充不及时'], ['环境', '取餐区域拥挤'], ['信息', '叫号屏位置偏高']]
    causes.forEach(([label, reason], i) => {
      const col = i % 3
      const branch = add('round', label + '\n' + reason, 246 * col, i < 3 ? 0 : 344, 202, 96,
        { ...tones[i % 4], size: 17, stroke: 0 })
      link(branch, spine[col + 1], { fromSide: i < 3 ? 'bottom' : 'top', toSide: i < 3 ? 'top' : 'bottom', toEnd: 'none' })
    })
    spine.forEach((from, i) => link(from, spine[i + 1] ?? issue,
      { toEnd: i < 3 ? 'none' : 'arrow', stroke: 4, color: '#5474BB' }))
  }),
  sample('reading', '学习与生活', '读书笔记', '记录一本书的观点、例子和阅读后的行动', (add, link) => {
    const layout = 'mind-right'
    const book = add('mind', '城市里的自然', 0, 188, 186, 76, { ...primary, layout, size: 21 })
    const branches = [['主要观点', '城市也是生态系统', '小片绿地能连接栖息地'], ['书中案例', '屋顶上的小花园', '候鸟停留的河岸'],
      ['读后行动', '记录窗外的鸟类', '画一张街区植物地图']]
    branches.forEach(([heading, ...notes], i) => {
      const tone = tones[i]
      const style = { mind: true, fromSide: 'right', toSide: 'left', line: 'curve', color: tone.color } as const
      const topic = add('mind', heading, 260, i * 160 + 38, 152, 56, { ...tone, layout, bold: true, stroke: 0 })
      link(book, topic, style)
      notes.forEach((note, j) => link(topic, add('mind', note, 492, i * 160 + j * 76, 250, 56,
        { ...tone, layout, size: 17, fill: '#FFFFFF', stroke: 1 }), style))
    })
  }),
  sample('weekly-plan', '学习与生活', '一周计划', '用周计划表安排工作、学习和休息', add => {
    add('text', '本周安排', 0, 0, 870, 60, title)
    const rows = [
      ['时间', '周一', '周二', '周三', '周四', '周五', '周六', '周日'],
      ['上午', '周例会', '写初稿', '', '校对', '发布', '骑行', '采购'],
      ['下午', '查资料', '', '收反馈', '', '周总结', '', '探望家人'],
      ['晚上', '散步', '读书', '游泳', '看电影', '聚餐', '听音乐', '做计划'],
    ]
    const cellStyles: CanvasNode['cellStyles'] = {}
    rows[0].forEach((_, i) => { cellStyles['0,' + i] = { fill: i < 6 ? tones[0].ink : tones[1].ink, ink: '#FFFFFF', bold: true } })
    for (let i = 1; i < rows.length; i++) cellStyles[i + ',0'] = { fill: tones[i].fill, ink: tones[i].ink, bold: true }
    add('table', rows.map(row => row.join('\t')).join('\n'), 0, 84, 944, 328,
      { rows: 4, cols: 8, cellStyles, align: 'center', stroke: 1, color: '#BACEE4', size: 17, fill: '#FFFFFF' })
  }),
]

// 用途目录与旧分类共用模板，搜索也能同时匹配这两种分类。
const sections = {
  演示汇报: ['timeline', 'pyramid', 'tree', 'story', 'weekly-report', 'roadmap'],
  协作分析: ['business', 'swot', 'priority', 'journey', 'brainstorm', 'meeting', 'retro', 'kanban', 'okr', 'fishbone', 'persona'],
  研发制图: ['architecture', 'swimlane', 'gantt', 'flow', 'erd', 'wireframe'],
  其他: ['mind', 'travel', 'reading', 'weekly-plan'],
}
export const categories = ['推荐', ...Object.keys(sections), '全部', ...new Set(templates.map(item => item.category))]
const sectionById = new Map(Object.entries(sections).flatMap(([name, ids]) => ids.map(id => [id, name] as const)))
const featured = ['mind', 'timeline', 'swot', 'business', 'tree', 'pyramid', 'architecture', 'swimlane', 'gantt',
  'kanban', 'roadmap', 'fishbone']
const rank = (item: Template) => featured.includes(item.id) ? featured.indexOf(item.id) : featured.length
const recommended = templates.toSorted((a, b) => rank(a) - rank(b))

const aliases: Record<string, string> = {
  mind: '脑图 mindmap mind map', brainstorm: '发散思维 brainstorming', retro: '回顾会 KPT retrospective',
  swot: '优劣势 机会 威胁', story: '分镜 storyboard', travel: '旅游 出行 itinerary',
  flow: '业务流程 flowchart flow chart', tree: '组织结构 org chart', timeline: '时间轴 大事记 timeline',
  priority: '四象限 时间管理 Eisenhower', journey: '用户体验 地图 customer journey map',
  meeting: '会议记录 meeting minutes', pyramid: '金字塔原理 pyramid', business: '商业画布 BMC business model canvas',
  architecture: '技术架构 system architecture', swimlane: '跨职能 swimlane', gantt: '排期表 gantt chart',
  kanban: '敏捷 任务板 看板 kanban', okr: '季度计划 objectives key results', 'weekly-report': '周总结 weekly report',
  roadmap: '产品规划 roadmap', wireframe: '线框图 界面设计 交互 UI wireframe', persona: '用户研究 user persona',
  erd: 'ER ER图 数据模型 entity relationship diagram', fishbone: '因果分析 根因分析 石川图 fishbone',
  reading: '阅读笔记 读书记录 reading notes', 'weekly-plan': '周计划 日程表 weekly planner',
}
const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/[-_]/g, '')
const index = new Map(templates.map(item => {
  const section = sectionById.get(item.id)
  const title = normalize(item.title).replace(/\s+/g, '')
  const text = normalize([title, item.description, item.category, section, item.id, aliases[item.id]].join(' '))
  return [item, { title, text, section, words: text.split(/\s+/) }]
}))

export function findTemplates(query: string, category = '全部') {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  const source = category === '推荐' ? recommended : templates
  const results = source.filter(item => {
    const { section, text, words } = index.get(item)!
    if (category !== '全部' && category !== '推荐' && category !== section && category !== item.category) return false
    // 短英文输入按词首匹配，输入 SW 时显示 SWOT，输入 ER 时排除 user、planner。
    return terms.every(term => /^[a-z]{2}$/.test(term) ? words.some(word => word.startsWith(term)) : text.includes(term))
  })
  if (!terms.length) return results
  const queryTitle = terms.join('')
  const score = (item: Template) => {
    const title = index.get(item)!.title
    return title === queryTitle ? 0 : title.includes(queryTitle) ? 1 : 2
  }
  return results.sort((a, b) => score(a) - score(b))
}
