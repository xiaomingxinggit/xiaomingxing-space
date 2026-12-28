import type { DiagramSource } from './diagram-source.ts'
export type Point = { x: number; y: number }
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Dash = 'solid' | 'dashed' | 'dotted'
export const lineEnds = [
  'none', 'openArrow', 'arrow', 'hollowArrow', 'diamond', 'hollowDiamond', 'circle',
  'cross', 'hollowCircle', 'bar', 'many', 'oneOrMany', 'one', 'zeroOrMany', 'zeroOrOne',
] as const
export type LineEnd = typeof lineEnds[number]
export const lineTypes = ['rounded', 'elbow', 'straight', 'curve'] as const
export const cropModes = ['square', 'circle', '4:3', '3:4', '16:9', '9:16'] as const
export type CropMode = typeof cropModes[number]
export type ImageCrop = Point & { width: number; height: number }

export const mindLayouts = [
  'mind-right', 'mind-left', 'mind-down', 'mind-both', 'tree-right', 'tree-left', 'tree-both',
  'timeline-horizontal', 'timeline-vertical',
] as const
export type MindLayout = typeof mindLayouts[number]
export const mindLines = ['curve', 'rounded', 'elbow'] as const
export type MindLine = typeof mindLines[number]
export type MindShape = 'text' | 'round' | 'capsule'
export type MindMedia = { flipX?: boolean; flipY?: boolean } & (
  | { kind: 'image'; file: string; width: number; height: number }
  | { kind: 'icon'; symbol: string; color?: string; size: number; position: 'left' | 'bottom' })

export const basicShapeIds = [
  'round', 'capsule', 'diamond', 'rect', 'ellipse',
  'cylinder', 'swallowArrow', 'pentagonArrow', 'parallelogram', 'trapezoid',
  'cloudCallout', 'roundCallout', 'rightTriangle', 'triangle', 'star',
  'hexagon', 'pentagon', 'octagon', 'leftArrow', 'rightArrow',
  'doubleArrow', 'cloud', 'leftBrace', 'rightBrace', 'plus',
] as const
export const moreShapeIds = [
  'document', 'multiDocument', 'process', 'manualInput', 'manualOperation',
  'delay', 'display', 'offPage', 'preparation', 'dataStorage',
  'internalStorage', 'paperTape', 'upArrow', 'downArrow', 'upDownArrow',
  'heart', 'lightning', 'cross', 'chevron', 'speech',
  'arc', 'pie', 'cube', 'foldedNote', 'actor', 'entity', 'boundary', 'control',
  'providedInterface', 'requiredInterface', 'component', 'package', 'openStore', 'flowStore',
  'processBox', 'interactionTab', 'finalState', 'spark', 'sixStar', 'burst', 'person',
] as const
export const shapeIds = [
  ...basicShapeIds, ...moreShapeIds, 'text', 'sticky', 'frame', 'table', 'pen', 'mind', 'emoji', 'comment', 'anchor',
] as const
export type Shape = typeof shapeIds[number]

type Appearance = {
  color?: string; fill?: string; ink?: string; size?: number; bold?: boolean; italic?: boolean
  stroke?: number; dash?: Dash; opacity?: number; locked?: boolean
}

export const inlineKeys = ['bold', 'italic', 'underline', 'strike', 'size', 'ink', 'highlight', 'href'] as const
export type InlineStyle = Pick<Appearance, 'bold' | 'italic' | 'size' | 'ink'> & {
  underline?: boolean; strike?: boolean; highlight?: string; href?: string
}
export type TextRange = { from: number; to: number }
export type TextRun = TextRange & InlineStyle
export type TextLayout = {
  vertical?: 'top' | 'middle' | 'bottom'; textAngle?: 0 | 90 | 180 | 270
}

export const tableStyleKeys = ['fill', 'fillOpacity', 'ink', 'size', 'bold', 'italic', 'underline', 'strike',
  'highlight', 'align', 'list', 'vertical', 'textAngle'] as const
export type TableCellStyle = Omit<InlineStyle, 'href'> & TextLayout & {
  fill?: string; fillOpacity?: number; align?: 'left' | 'center' | 'right'; runs?: TextRun[]
  list?: 'bullet' | 'number' | 'quote' | 'none'
}

export type CanvasNode = Point & Appearance & TextLayout & {
  highlight?: string; runs?: TextRun[]
  fillOpacity?: number; strokeOpacity?: number; autoBorder?: boolean
  id: string; width: number; height: number
  shape?: Shape; underline?: boolean; strike?: boolean; list?: 'bullet' | 'number' | 'quote'
  description?: string; descriptionRuns?: TextRun[]; linkTo?: string
  material?: string
  adjust?: Point
  figureVersion?: 1; customFill?: true
  signature?: string; autoSize?: boolean; autoWidth?: boolean
  align?: 'left' | 'center' | 'right'; points?: [number, number][]; highlighter?: boolean
  group?: string; angle?: number; flipX?: boolean; flipY?: boolean; crop?: ImageCrop; cropMode?: CropMode; cropAngle?: number; diagram?: DiagramSource; svgPreview?: true
  layout?: 'mind' | 'tree' | 'timeline' | MindLayout; mindLine?: MindLine; mindShape?: MindShape; mindMedia?: MindMedia
  collapsed?: boolean; replies?: string[]; resolved?: boolean
  rows?: number; cols?: number; headerRow?: boolean; squareCorners?: boolean
  tableTitle?: string; swimlane?: 'horizontal' | 'vertical'; singleLaneTitle?: true; merges?: Record<string, [number, number]>
  rowHeights?: number[]; colWidths?: number[]; cellStyles?: Record<string, TableCellStyle>
} & ({ type: 'text'; text: string } | { type: 'file'; file: string })

export type CanvasEdge = Appearance & {
  id: string; fromNode: string; toNode: string; label?: string; runs?: TextRun[]
  labelAt?: number; labelOffset?: number; labelAlong?: boolean
  underline?: boolean; strike?: boolean; align?: 'left' | 'center' | 'right'; href?: string
  fromSide?: Side; toSide?: Side; fromEnd?: LineEnd; toEnd?: LineEnd
  line?: typeof lineTypes[number]; mind?: boolean; control?: Point; jump?: boolean; gap?: number
}

export type CanvasDocument = { spaceBoard: 1; nodes: CanvasNode[]; edges: CanvasEdge[] }
export type CanvasState = { version: string | null; document: CanvasDocument | null; readOnly: boolean }
