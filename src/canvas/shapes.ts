import { basicShapeIds, moreShapeIds, type Point, type Shape, type Side } from '../../shared/board-types'
import { figureColors } from './figureColors'
import { defaultAdjust, figureContour } from './figureGeometry'

type Figure = typeof basicShapeIds[number] | typeof moreShapeIds[number]
type Choice = { shape: Shape; name: string }

// 除了保留绝对圆角的矩形，轮廓都在 100 × 100 的坐标系中用绝对坐标对表示。
// 在这里缩放路径而非画布，宽高变化时线宽、端点和虚线间距才不会跟着变形。
const figures: Record<Figure, [name: string, path: string]> = {
  round: ['圆角矩形', ''],
  capsule: ['胶囊', ''],
  diamond: ['菱形', 'M50 0L100 50 50 100 0 50Z'],
  rect: ['矩形', 'M0 0L100 0 100 100 0 100Z'],
  ellipse: ['椭圆', 'M50 0C77.61 0 100 22.39 100 50S77.61 100 50 100 0 77.61 0 50 22.39 0 50 0Z'],
  cylinder: ['圆柱', 'M0 15C0 -5 100 -5 100 15L100 85C100 105 0 105 0 85ZM100 15C100 35 0 35 0 15'],
  swallowArrow: ['右燕尾箭头', 'M0 0L70 0 100 50 70 100 0 100 26 50Z'],
  pentagonArrow: ['五角箭头', 'M0 0L68 0 100 50 68 100 0 100Z'],
  parallelogram: ['平行四边形', 'M22 0L100 0 78 100 0 100Z'],
  trapezoid: ['梯形', 'M20 0L80 0 100 100 0 100Z'],
  cloudCallout: ['椭圆标注',
    'M18 66C0 66 -6 38 9 30C4 12 21 4 32 10C43 -4 61 -2 67 9C83 2 96 15 91 29C107 38 100 64 85 62'
    + 'C80 75 66 77 57 71C46 82 22 80 18 66ZM23 85C23 78 35 78 35 85S23 92 23 85ZM13 96C13 91 21 91 21 96S13 101 13 96Z'],
  roundCallout: ['圆角矩形标注',
    'M12 0L88 0Q100 0 100 12L100 67Q100 79 88 79L45 79 22 100 26 79 12 79Q0 79 0 67L0 12Q0 0 12 0Z'],
  rightTriangle: ['直角三角形', 'M0 0L100 100 0 100Z'],
  triangle: ['三角形', 'M50 0L100 100 0 100Z'],
  star: ['五角星', 'M50 0L64 35 100 38 72 62 81 100 50 79 19 100 28 62 0 38 36 35Z'],
  hexagon: ['六边形', 'M25 0L75 0 100 50 75 100 25 100 0 50Z'],
  pentagon: ['五边形', 'M50 0L100 38 81 100 19 100 0 38Z'],
  octagon: ['八边形', 'M29 0L71 0 100 29 100 71 71 100 29 100 0 71 0 29Z'],
  leftArrow: ['左箭头', 'M0 50L40 0 40 26 100 26 100 74 40 74 40 100Z'],
  rightArrow: ['右箭头', 'M0 26L60 26 60 0 100 50 60 100 60 74 0 74Z'],
  doubleArrow: ['双向箭头', 'M0 50L30 0 30 26 70 26 70 0 100 50 70 100 70 74 30 74 30 100Z'],
  cloud: ['云朵',
    'M20 100C-6 100 -6 51 14 48C8 25 25 12 35 20C47 -15 81 -1 82 37C105 37 107 100 83 100Z'],
  leftBrace: ['左大括号', 'M100 0C27 0 62 29 42 42Q34 50 0 50Q34 50 42 58C62 71 27 100 100 100'],
  rightBrace: ['右大括号', 'M0 0C73 0 38 29 58 42Q66 50 100 50Q66 50 58 58C38 71 73 100 0 100'],
  plus: ['加号', 'M34 0L66 0 66 34 100 34 100 66 66 66 66 100 34 100 34 66 0 66 0 34 34 34Z'],

  document: ['文档', 'M0 0L100 0 100 86C62 54 38 120 0 92Z'],
  multiDocument: ['多文档', 'M0 22L80 22 80 88C50 62 30 117 0 94Z'
    + 'M10 22L10 11 90 11 90 77 80 77M20 11L20 0 100 0 100 66 90 66'],
  process: ['预定义流程', 'M0 0L100 0 100 100 0 100ZM14 0L14 100M86 0L86 100'],
  manualInput: ['手动输入', 'M0 28L100 0 100 100 0 100Z'],
  manualOperation: ['手动操作', 'M0 0L100 0 80 100 20 100Z'],
  delay: ['延迟', 'M0 0L55 0C115 0 115 100 55 100L0 100Z'],
  display: ['显示', 'M25 0L76 0C108 0 108 100 76 100L25 100 0 50Z'],
  offPage: ['跨页连接符', 'M0 0L100 0 100 70 50 100 0 70Z'],
  preparation: ['准备', 'M14 0L86 0 100 50 86 100 14 100 0 50Z'],
  dataStorage: ['数据存储', 'M20 0L100 0C77 0 77 100 100 100L20 100C-7 100 -7 0 20 0Z'],
  internalStorage: ['内部存储', 'M0 0L100 0 100 100 0 100ZM0 20L100 20M16 0L16 100'],
  paperTape: ['纸带', 'M0 10C33 43 67 -23 100 10L100 90C67 57 33 123 0 90Z'],
  upArrow: ['上箭头', 'M50 0L100 40 74 40 74 100 26 100 26 40 0 40Z'],
  downArrow: ['下箭头', 'M26 0L74 0 74 60 100 60 50 100 0 60 26 60Z'],
  upDownArrow: ['上下箭头', 'M50 0L100 30 74 30 74 70 100 70 50 100 0 70 26 70 26 30 0 30Z'],
  heart: ['心形', 'M50 100C36 86 0 59 0 29C0 -4 31 -10 50 17C69 -10 100 -4 100 29C100 59 64 86 50 100Z'],
  lightning: ['闪电', 'M49 0L94 0 65 37 100 37 21 100 40 57 0 57Z'],
  cross: ['叉号', 'M19 0L50 31 81 0 100 19 69 50 100 81 81 100 50 69 19 100 0 81 31 50 0 19Z'],
  chevron: ['尖括箭头', 'M0 0L45 0 100 50 45 100 0 100 54 50Z'],
  speech: ['椭圆标注', 'M50 0C78 0 100 18 100 42C100 68 75 87 46 84L17 100 23 78C-19 57 -1 0 50 0Z'],
  arc: ['空心弧', 'M100 50C100 77.61 77.61 100 50 100S0 77.61 0 50 22.39 0 50 0L50 22'
    + 'C34.54 22 22 34.54 22 50S34.54 78 50 78 78 65.46 78 50Z'],
  pie: ['饼形', 'M100 50C100 77.61 77.61 100 50 100S0 77.61 0 50 22.39 0 50 0L50 50Z'],
  cube: ['立方体', 'M0 22L22 0 100 0 100 78 78 100 0 100ZM0 22L78 22 100 0M78 22L78 100'],
  foldedNote: ['折角注释', 'M0 0L78 0 100 28 100 100 0 100ZM78 0L78 28 100 28'],
  actor: ['执行者', 'M50 0C63.81 0 75 6.72 75 15S63.81 30 50 30 25 23.28 25 15 36.19 0 50 0Z'
    + 'M50 30L50 65M0 40L100 40M28 100L50 65 72 100'],
  entity: ['实体对象', 'M50 0C77.61 0 100 22.39 100 50S77.61 100 50 100 0 77.61 0 50 22.39 0 50 0ZM0 100L100 100'],
  boundary: ['边界对象', 'M0 0L0 100M0 50L30 50M65 0C84.33 0 100 22.39 100 50'
    + 'S84.33 100 65 100 30 77.61 30 50 45.67 0 65 0Z'],
  control: ['控制对象', 'M50 12C77.61 12 100 31.7 100 56S77.61 100 50 100 0 80.3 0 56 22.39 12 50 12Z'
    + 'M65 0L50 12 65 24'],
  providedInterface: ['提供接口', 'M0 50L44 50M72 0C87.46 0 100 22.39 100 50S87.46 100 72 100 44 77.61 44 50 56.54 0 72 0Z'],
  requiredInterface: ['需求接口', 'M0 50L56 50M100 0C75.7 0 56 22.39 56 50S75.7 100 100 100'],
  component: ['组件', 'M14 0L100 0 100 100 14 100 14 82 0 82 0 66 14 66 14 34 0 34 0 18 14 18Z'
    + 'M14 18L28 18 28 34 14 34M14 66L28 66 28 82 14 82'],
  package: ['包', 'M0 0L40 0 40 20 100 20 100 100 0 100ZM0 20L40 20'],
  openStore: ['开放式数据存储', 'M100 0L0 0 0 100 100 100M18 0L18 100'],
  flowStore: ['数据存储区', 'M0 0L100 0M0 100L100 100'],
  processBox: ['分栏处理过程', 'M10 0L90 0Q100 0 100 14L100 86Q100 100 90 100L10 100Q0 100 0 86L0 14Q0 0 10 0ZM0 28L100 28'],
  interactionTab: ['交互框标签', 'M0 0L100 0 100 55 78 100 0 100Z'],
  // 中间一圈逆向绕行，SVG 和 PNG 使用相同的非零环绕规则，背景可以透明。
  finalState: ['终止状态', 'M50 0C77.61 0 100 22.39 100 50S77.61 100 50 100 0 77.61 0 50 22.39 0 50 0Z'
    + 'M50 6C25.7 6 6 25.7 6 50S25.7 94 50 94 94 74.3 94 50 74.3 6 50 6Z'
    + 'M50 21C66 21 79 34 79 50S66 79 50 79 21 66 21 50 34 21 50 21Z'],
  spark: ['四角星', 'M50 0Q54 46 100 50Q54 54 50 100Q46 54 0 50Q46 46 50 0Z'],
  sixStar: ['六角星', 'M50 0L66.67 25 100 25 83.33 50 100 75 66.67 75 50 100 33.33 75 0 75 16.67 50 0 25 33.33 25Z'],
  burst: ['爆炸形', 'M50 0L59 17 75 7 74 26 93 25 83 41 100 50 83 59 93 75 74 74 75 93 59 83'
    + ' 50 100 41 83 25 93 26 74 7 75 17 59 0 50 17 41 7 25 26 26 25 7 41 17Z'],
  person: ['人物', 'M50 0C65.46 0 78 10.75 78 24S65.46 48 50 48 22 37.25 22 24 34.54 0 50 0Z'
    + 'M0 100C0 41 100 41 100 100Z'],
}

const choice = (shape: Figure) => ({ shape, name: figures[shape][0] })
export const basicShapes: readonly Choice[] = basicShapeIds.map(choice)
export const moreShapes: readonly Choice[] = moreShapeIds.map(choice)

export function isFigure(shape?: Shape): shape is Figure {
  return !!shape && Object.hasOwn(figures, shape)
}

// 只有新放置或明确转换的形状会采用新版轮廓。旧画板和导入的图形仍使用上面的路径。
const proportions: Partial<Record<Figure, [number, number]>> = {
  diamond: [120, 120], rect: [120, 120], ellipse: [80, 80], cylinder: [80, 100],
  swallowArrow: [160, 80], pentagonArrow: [160, 80], roundCallout: [120, 72],
  triangle: [108, 76], star: [104, 100], hexagon: [98, 88], pentagon: [88, 86], octagon: [120, 120],
  leftArrow: [168, 96], rightArrow: [168, 96], doubleArrow: [208, 96], cloud: [120, 100],
  leftBrace: [164, 120], rightBrace: [164, 120], plus: [120, 120],
}
const profiles: Partial<Record<Shape, string>> = {
  swallowArrow: 'M0 0L78 0 100 50 78 100 0 100 20 50Z',
  pentagonArrow: 'M0 0L79 0 100 50 79 100 0 100Z',
  star: 'M50 0L65.5 32.5 100 38 75 63.5 81 100 50 83 19 100 25 63.5 0 38 34.5 32.5Z',
  leftArrow: 'M0 50L26 0 26 22.5 100 22.5 100 77.5 26 77.5 26 100Z',
  rightArrow: 'M0 22.5L74 22.5 74 0 100 50 74 100 74 77.5 0 77.5Z',
  doubleArrow: 'M0 50L21 0 21 22.5 79 22.5 79 0 100 50 79 100 79 77.5 21 77.5 21 100Z',
  cloud: 'M10 63C-6 55 -2 30 14 29C13 15 23 7 33 11C40 -4 56 -4 62 12'
    + 'C73 6 86 15 86 31C103 35 106 66 86 74C86 91 73 100 62 90'
    + 'C55 103 41 103 35 90C21 98 3 83 10 63Z',
  leftBrace: 'M100 0Q91.5 0 91.5 12L91.5 38Q91.5 46 85.4 50Q91.5 54 91.5 62L91.5 88Q91.5 100 100 100',
  rightBrace: 'M0 0Q8.5 0 8.5 12L8.5 38Q8.5 46 14.6 50Q8.5 54 8.5 62L8.5 88Q8.5 100 0 100',
  plus: 'M28 0L72 0 72 28 100 28 100 72 72 72 72 100 28 100 28 72 0 72 0 28 28 28Z',
}

// 只对直接放置和快捷创建的节点提供编辑初值，图库及旧文件沿用其显式布局。
export function creationDefaults(shape: Shape) {
  if (shape === 'sticky') return { width: 160, height: 160, autoSize: true, fill: '#FEF1CE' }
  if (shape === 'text') return { width: 56, height: 20, size: 14, autoWidth: true }
  return figureDefaults(shape)
}

export function figureDefaults(shape: Shape) {
  if (!isFigure(shape)) return
  const [width, height] = proportions[shape] ?? [120, 80]
  const adjust = defaultAdjust(shape)
  return { width, height, figureVersion: 1 as const, ...figureColors(shape), ...(adjust && { adjust }), stroke: 2, size: 14 }
}

export function cornerRadius(shape: Shape, w: number, h: number) {
  const small = Math.min(w, h)
  if (shape === 'capsule') return small / 2
  if (shape === 'round' || shape === 'mind') return Math.min(6, small * 0.2)
  if (shape === 'frame') return Math.min(10, small / 2)
  if (shape === 'sticky') return Math.min(3, small / 2)
  return 0
}

export function shapePath(shape: Shape, width: number, height: number, radius?: number, version?: 1): string {
  const r = radius === undefined ? cornerRadius(shape, width, height) : Math.min(radius, width / 2, height / 2)
  if (r) {
    const arc = 'A' + r + ' ' + r + ' 0 0 1 '
    return 'M' + r + ' 0H' + (width - r) + arc + width + ' ' + r
      + 'V' + (height - r) + arc + (width - r) + ' ' + height
      + 'H' + r + arc + '0 ' + (height - r) + 'V' + r + arc + r + ' 0Z'
  }
  const path = version && profiles[shape] || (Object.hasOwn(figures, shape) ? figures[shape as Figure][1] : figures.rect[1])
  let i = 0
  return path.replace(/-?\d+(?:\.\d+)?/g, n => String(Math.round(Number(n) * (i++ % 2 ? height : width) * 10) / 1000))
}

// 工具菜单使用新建时的轮廓，保留 shapePath 对已有文件的兼容性。
export function shapeIcon(shape: Shape, width: number, height: number) {
  const adjust = defaultAdjust(shape)
  if (adjust) {
    const contour = figureContour({ type: 'text', id: '', text: '', x: 0, y: 0, shape, adjust, width, height })
    if (contour) return contour.path
  }
  if (shape === 'leftBrace' || shape === 'rightBrace') {
    // 括号工具图标左/右各有三条文字占位线。文字只出现在图标里。
    const x = (v: number) => (shape === 'leftBrace' ? v : 1 - v) * width
    return 'M' + x(1) + ' 0Q' + x(.78) + ' 0 ' + x(.78) + ' ' + height * .32
      + 'L' + x(.65) + ' ' + height * .5 + ' ' + x(.78) + ' ' + height * .68
      + 'Q' + x(.78) + ' ' + height + ' ' + x(1) + ' ' + height
      + [.26, .5, .74].map((y, i) => 'M' + x(0) + ' ' + height * y + 'H' + x(.48 - .11 * i)).join('')
  }
  return shapePath(shape, width, height, undefined, 1)
}

// 端口取中心射线与轮廓的交点。单值是中心到端口的长度占比，坐标对描述不在中轴上的端口。
const horizontal = (x: number) => ({ left: x, right: x })
const vertical = (y: number) => ({ top: y, bottom: y })
type Ports = Partial<Record<Side, number | [number, number]>>
const ports: Partial<Record<Shape, Ports>> = {
  swallowArrow: { left: 0.24 }, parallelogram: horizontal(0.39), trapezoid: horizontal(0.4),
  cloudCallout: { bottom: 0.26 }, roundCallout: { bottom: 0.29 },
  rightTriangle: { top: [-0.25, -0.25], right: [0.25, 0.25] },
  triangle: horizontal(0.25), star: { ...horizontal(0.36), bottom: 0.29 }, pentagon: horizontal(0.463),
  leftArrow: vertical(0.24), rightArrow: vertical(0.24), doubleArrow: vertical(0.24),
  cloud: { left: 0.41, right: 0.47, top: 0.48 },
  leftBrace: { top: [0.5, -0.5], bottom: [0.5, 0.5], right: [-0.08, -0.08] },
  rightBrace: { top: [-0.5, -0.5], bottom: [-0.5, 0.5], left: [0.08, -0.08] },
  document: { bottom: 0.38 }, multiDocument: { bottom: 0.34 }, manualInput: { top: 0.36 }, manualOperation: horizontal(0.4),
  dataStorage: { right: 0.3275 }, paperTape: vertical(0.4),
  upArrow: horizontal(0.24), downArrow: horizontal(0.24), upDownArrow: horizontal(0.24),
  heart: { ...horizontal(0.44), top: 0.33 }, cross: { ...horizontal(0.19), ...vertical(0.19) },
  lightning: { left: 0.44, right: 0.337, bottom: 0.269 },
  chevron: { left: -0.04, ...vertical(0.455) }, speech: { bottom: 0.34 },
  actor: { left: [-0.5, -0.1], right: [0.5, -0.1], bottom: [0.22, 0.5] },
  boundary: { top: [0.15, -0.5], bottom: [0.15, 0.5] },
  control: { top: 0.38, left: [-0.5, 0.06], right: [0.5, 0.06] },
  providedInterface: { top: [0.22, -0.5], bottom: [0.22, 0.5] },
  requiredInterface: { right: 0.06, top: [0.5, -0.5], bottom: [0.5, 0.5] },
  component: { left: 0.36 }, package: { top: 0.3 },
  openStore: { right: [0.5, 0.5] }, flowStore: { left: [-0.5, -0.5], right: [0.5, 0.5] },
  sixStar: horizontal(1 / 3), person: { left: [-0.28, -0.26], right: [0.28, -0.26] },
}

const profilePorts: Partial<Record<Shape, Ports>> = {
  swallowArrow: { left: .3 }, star: { ...horizontal(.382), bottom: .33 },
  leftArrow: vertical(.275), rightArrow: vertical(.275), doubleArrow: vertical(.275),
  cloud: { left: .49, right: .5, top: .496, bottom: .496 },
  leftBrace: { right: [.415, -.12] }, rightBrace: { left: [-.415, -.12] },
}

export function portOffset(shape: Shape | undefined, side: Side, adjust?: Point, version?: 1) {
  const horizontal = side === 'left' || side === 'right'
  let distance = shape && !adjust ? ports[shape]?.[side] ?? 0.5 : 0.5
  if (version && shape) distance = profilePorts[shape]?.[side] ?? distance
  if (adjust && shape === 'trapezoid' && horizontal) distance = .5 - adjust.x / 1.5
  if (adjust && shape === 'cube') {
    const dx = 1 - adjust.x, dy = adjust.y
    if (horizontal && dy > 0.5) distance = .5 - dx * (1 - .5 / dy)
    if (!horizontal && dx > 0.5) distance = .5 - dy * (1 - .5 / dx)
  }
  if (Array.isArray(distance)) return { x: distance[0], y: distance[1] }
  if (side === 'left' || side === 'right') return { x: side === 'left' ? -distance : distance, y: 0 }
  return { x: 0, y: side === 'top' ? -distance : distance }
}
