import { basicShapeIds, moreShapeIds, type CanvasEdge, type CanvasNode, type LineEnd,
  type Shape, type Side } from '../../shared/board-types'
import { clamp } from './boardModel'

type Style = Record<string, string>

// 裸名称（ellipse;）和显式属性（shape=ellipse;）都很常见。只输出画板自有的样式字段。
export function drawioStyle(value = '') {
  if (/(?:url\s*\(|javascript:|data:|https?:\/\/)/i.test(value)) throw new Error('Draw.io 离线导入不支持图片或外部资源。')
  const style: Style = Object.create(null)
  for (const part of value.split(';')) {
    const i = part.indexOf('=')
    if (i >= 0) style[part.slice(0, i).trim()] = part.slice(i + 1).trim()
    else if (part.trim()) style.shape ??= part.trim()
  }
  if (style.shape === 'image' || style.image) throw new Error('Draw.io 离线导入不支持图片，请先移除后重试。')
  if (/^stencil\s*\(/i.test(style.shape)) throw new Error('Draw.io 自定义图形定义暂不支持，请先在源文件中转为普通图形。')
  return style
}

const figures = new Map<string, Shape>([...basicShapeIds, ...moreShapeIds].map(shape => [shape.toLowerCase(), shape]))
const equivalents: Record<string, Shape> = {
  text: 'text', edgelabel: 'text', note: 'sticky', note2: 'sticky', sticky: 'sticky', stickynote: 'sticky',
  rhombus: 'diamond', decision: 'diamond', connector: 'ellipse', doubleellipse: 'ellipse',
  cylinder2: 'cylinder', cylinder3: 'cylinder', database: 'cylinder', datastore: 'cylinder',
  startstate: 'ellipse', endstate: 'finalState', terminator: 'capsule', startend: 'capsule',
  group: 'frame', swimlane: 'frame', umlframe: 'frame', table: 'frame', tablerow: 'frame',
  umlactor: 'actor', umlboundary: 'boundary', umlentity: 'entity', umlcontrol: 'control',
  umlstate: 'round', folder: 'package', lollipop: 'providedInterface', requires: 'requiredInterface',
  process2: 'process', predefinedprocess: 'process', offpageconnector: 'offPage', data: 'parallelogram',
  onpagereference: 'ellipse', onpageconnector: 'ellipse', offpagereference: 'offPage',
  start1: 'capsule', end1: 'capsule', storeddata: 'dataStorage', directaccessstorage: 'cylinder',
  sequentialaccessstorage: 'dataStorage', inputoutput: 'parallelogram', card: 'foldedNote',
  usecase: 'ellipse', umlusecase: 'ellipse', umlcomponent: 'component', umlpackage: 'package',
  roundedrect: 'round', roundedrectangle: 'round', doublecircle: 'ellipse', circle: 'ellipse',
  tape: 'paperTape', tapedata: 'dataStorage', isocube: 'cube', isocube2: 'cube',
  curlybracket: 'leftBrace', callout: 'roundCallout', step: 'chevron', arrow: 'rightArrow', singlearrow: 'rightArrow',
}

function shapeOf(s: Style): Shape {
  const path = (s.shape ?? '').toLowerCase().split('.')
  const key = path.at(-1)!.replace(/[-_ ]/g, '')
  const library = path.at(-2)
  if (library === 'er') {
    if (key.endsWith('entity')) return 'rect'
    if (key.endsWith('attribute')) return 'ellipse'
    if (key.endsWith('relationship')) return 'diamond'
  }
  if (library === 'bpmn' || library === 'bpmn2') {
    if (s.background === 'gateway' || key.includes('gateway')) return 'diamond'
    if (key.endsWith('event') || s.background === 'event') return 'ellipse'
    if (key.endsWith('task') || key === 'activity' || key === 'subprocess') return 'round'
    if (key === 'dataobject') return 'foldedNote'
  }
  if (key === 'singlearrow' || key === 'arrow') {
    if (s.direction === 'west') return 'leftArrow'
    if (s.direction === 'north') return 'upArrow'
    if (s.direction === 'south') return 'downArrow'
  }
  if (key === 'doublearrow' && (s.direction === 'north' || s.direction === 'south')) return 'upDownArrow'
  if (Object.hasOwn(equivalents, key)) return equivalents[key]
  return figures.get(key) ?? (s.rounded === '1' ? Number(s.arcSize) >= 50 ? 'capsule' : 'round' : 'rect')
}

const colors: Record<string, string> = {
  black: '#000000', white: '#ffffff', gray: '#808080', silver: '#c0c0c0', red: '#ff0000', maroon: '#800000',
  green: '#008000', lime: '#00ff00', olive: '#808000', yellow: '#ffff00', blue: '#0000ff', navy: '#000080',
  teal: '#008080', aqua: '#00ffff', purple: '#800080', fuchsia: '#ff00ff', orange: '#ffa500',
}

export function drawioColor(value?: string) {
  if (!value) return
  // 画板只保存实色，双主题色取浅色。只读取受限的颜色字面量，不向浏览器注入 CSS。
  value = /^light-dark\(\s*(#[0-9a-f]+)\s*,\s*#[0-9a-f]+\s*\)$/i.exec(value)?.[1] ?? value.trim()
  if (/^#[0-9a-f]{6}$/i.test(value)) return value
  if (/^#[0-9a-f]{3}$/i.test(value)) return '#' + value.slice(1).replace(/./g, '$&$&')
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(value)
  if (rgb && rgb.slice(1).every(n => Number(n) <= 255)) {
    return '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')
  }
  if (Object.hasOwn(colors, value.toLowerCase())) return colors[value.toLowerCase()]
}

function appearance(style: Style) {
  const flags = Number(style.fontStyle)
  const dash = style.dashed !== '1' ? 'solid' : /^1(?:\s|$)/.test(style.dashPattern) ? 'dotted' : 'dashed'
  return {
    color: drawioColor(style.strokeColor) ?? '#000000', ink: drawioColor(style.fontColor) ?? '#000000',
    stroke: clamp(Math.round(Number(style.strokeWidth ?? 1)), 1, 16),
    size: clamp(Math.round(Number(style.fontSize ?? 12)), 8, 128),
    bold: !!(flags & 1), italic: !!(flags & 2), opacity: clamp(Number(style.opacity ?? 100) / 100, 0, 1),
    dash, locked: style.locked === '1',
  } as const
}

// 原生三角形朝上，Draw.io 的默认方向朝右；箭头则直接选择相应朝向的原生轮廓。
export function drawioTurn(shape: Shape, direction?: string) {
  if (shape === 'triangle') return direction === 'west' ? -90 : direction === 'north' ? 0 : direction === 'south' ? 180 : 90
  if (['chevron', 'cylinder', 'hexagon', 'trapezoid', 'pentagon', 'parallelogram', 'delay', 'rightTriangle'].includes(shape)) {
    return direction === 'west' ? 180 : direction === 'north' ? -90 : direction === 'south' ? 90 : 0
  }
  return 0
}

export function drawioNodeStyle(s: Style) {
  const shape = shapeOf(s)
  const turn = drawioTurn(shape, s.direction)
  const textAngle = ((s.horizontal === '0' ? 270 : 360) - turn) % 360 as 0 | 90 | 180 | 270
  const style = appearance(s)
  const plain = shape === 'text' || s.shape === 'group'
  const flags = Number(s.fontStyle)
  const align = s.align === 'left' || s.align === 'right' ? s.align : 'center'
  const vertical = s.verticalAlign === 'top' || s.verticalAlign === 'bottom' ? s.verticalAlign : 'middle'
  return {
    ...style, shape, align, underline: !!(flags & 4), strike: !!(flags & 8),
    fill: s.fillColor === 'none' ? 'transparent' : drawioColor(s.fillColor)
      ?? (plain || shape === 'frame' ? 'transparent' : shape === 'sticky' ? '#FFF2CA' : '#FFFFFF'),
    fillOpacity: clamp(Number(s.fillOpacity ?? 100) / 100, 0, 1),
    strokeOpacity: clamp(Number(s.strokeOpacity ?? 100) / 100, 0, 1),
    stroke: s.strokeColor === 'none' || Number(s.strokeWidth) === 0
      || (plain && !s.strokeColor) ? 0 : style.stroke,
    angle: (Number(s.rotation ?? 0) + turn) % 360, flipX: s.flipH === '1', flipY: s.flipV === '1',
    ...(shape === 'frame' ? { squareCorners: true } : { vertical, textAngle: textAngle || undefined }),
  } as const satisfies Partial<CanvasNode>
}

function marker(kind: string, filled: boolean): LineEnd {
  switch (kind) {
    case 'none': return 'none'
    case 'open': case 'openThin': case 'openAsync': return 'openArrow'
    case 'diamond': case 'diamondThin': return filled ? 'diamond' : 'hollowDiamond'
    case 'oval': case 'circle': return filled ? 'circle' : 'hollowCircle'
    case 'cross': return 'cross'
    case 'dash': case 'baseDash': case 'ERone': return 'bar'
    case 'ERmandOne': return 'one'
    case 'ERmany': return 'many'
    case 'ERoneToMany': return 'oneOrMany'
    case 'ERzeroToMany': case 'manyOptional': return 'zeroOrMany'
    case 'ERzeroToOne': return 'zeroOrOne'
    default: return filled ? 'arrow' : 'hollowArrow'
  }
}

function port(x?: string, y?: string): Side | undefined {
  const dx = Number(x ?? 0.5) - 0.5, dy = Number(y ?? 0.5) - 0.5
  if (!dx && !dy) return
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'bottom' : 'top'
}

export function drawioLabelOpacity(s: Style, parent: Style) {
  if (s.noLabel === '1' || s.fontColor === 'none') return 0
  const inherit = s.inheritText === '1' || s.inheritText?.split(',').includes('textOpacity') || s.textOpacity === 'inherit'
  return clamp(Number((inherit ? parent.textOpacity : s.textOpacity) ?? 100) / 100, 0, 1)
}

export function drawioEdgeStyle(s: Style) {
  const elbow = /orthogonal|elbow|entityRelation|segment|sideToSide|topToBottom/i.test(s.edgeStyle)
  const style = appearance(s)
  // 画板要求边宽至少为 1，零宽与无描边通过线条整体透明度表达，箭头也应随之隐藏。
  const opacity = s.strokeColor === 'none' || Number(s.strokeWidth) === 0
    ? 0 : style.opacity * clamp(Number(s.strokeOpacity ?? 100) / 100, 0, 1)
  return {
    ...style, opacity, fill: s.labelBackgroundColor === 'none' ? 'transparent' : drawioColor(s.labelBackgroundColor),
    fromSide: port(s.exitX, s.exitY), toSide: port(s.entryX, s.entryY),
    fromEnd: marker(s.startArrow ?? 'none', s.startFill !== '0'), toEnd: marker(s.endArrow ?? 'classic', s.endFill !== '0'),
    line: s.curved === '1' ? 'curve' : elbow ? s.rounded === '1' ? 'rounded' : 'elbow' : 'straight',
    jump: !!s.jumpStyle && s.jumpStyle !== 'none',
  } as const satisfies Partial<CanvasEdge>
}
