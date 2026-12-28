import { usePictureSource } from './boardPictures'
import { ImageOutline } from './imageArt'
import { memo, useMemo, useState, type CSSProperties, type ReactElement } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../../shared/board-types'
import { previewType, extension } from '../../shared/attachments'
import type { Attachment } from '../../shared/vault'
import { displayShape, nodeText, tableLayout, type Box } from './boardModel'
import { alignment } from './editingStyle'
import { textRegion } from './richLayout'
import { RichText } from './RichText'
import { cellTextBox } from './cellTextBox'
import { tableDrawing, tableSelection } from './boardTable'
import {
  mediaArea, dashPattern, edgeGeometry, edgeStyle, edgeTips, imageLayout, nodePath,
  nodeStyle, nodeTransform, tablePath,
} from './drawing'
import { figureContour } from './figureGeometry'
import { isFigure } from './shapes'
import { routeCache } from './routeCache'
import { captionText } from './captionStyle'
import { captionPadding } from './edgeCaption'
import { isProjectSymbol } from '../../shared/board-symbols'
import { Marker } from './LocalMarkers'
import { MaterialArt } from './MaterialArt'
import { materialByKey } from './materialCatalog'
import { BoardIcon } from './BoardIcon'
import { isSection } from './frame'
import { FrameTitle } from './FrameTitle'
import './shapeArt.css'
import './table.css'

export const position = (box: Box) => ({ left: box.x, top: box.y, width: box.width, height: box.height })

function Asset({ node, file, printing }: { node: CanvasNode; file?: Attachment; printing?: boolean }) {
  const [failed, setFailed] = useState(false)
  const [natural, setNatural] = useState<{ width: number; height: number }>()
  const name = nodeText(node)
  const src = usePictureSource(printing ? undefined : file, !!node.svgPreview, setFailed)
  const media = node.svgPreview ? 'image' : previewType(name)?.split('/')[0]
  if (src && !failed && media === 'image') {
    const layout = natural && imageLayout(node, natural.width, natural.height)
    return <><div className="wb-image" style={{ ...(layout && position(layout.target)),
      clipPath: node.cropMode === 'circle' ? 'circle(closest-side)' : undefined }}>
      <img src={src} draggable={false} alt={name} onError={() => setFailed(true)}
        onLoad={({ currentTarget: img }) => setNatural({ width: img.naturalWidth, height: img.naturalHeight })}
        style={layout ? { ...position(layout.image), transform: node.cropAngle ? 'rotate(' + node.cropAngle + 'deg)' : undefined } : { visibility: node.crop ? 'hidden' : undefined }} />
    </div>{layout && <ImageOutline node={node} box={layout.target} />}</>
  }
  if (src && !failed && media === 'video') return <div className="wb-video">
    <video src={src} aria-label={name} playsInline controls preload="metadata" onError={() => setFailed(true)} />
    <span>{name}</span>
  </div>
  return <div className="wb-attachment" title={file?.path ?? (node.type === 'file' ? node.file : '')}>
    <div><BoardIcon name="file" /></div>
    <span><strong>{name}</strong><small>{!file ? '原文件已移动或删除'
      : printing && media === 'image' ? '图片不可用' : extension(name).toUpperCase() || '文件'}</small></span>
  </div>
}

function fontStyle(style: ReturnType<typeof nodeStyle>): CSSProperties {
  return {
    color: style.ink, fontSize: style.size, fontWeight: style.bold ? 700 : 400, textAlign: style.align,
    fontStyle: style.italic ? 'italic' : undefined,
    textDecoration: [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
  }
}

const gridTracks = (stops: number[]) => stops.slice(1).map((end, i) => end - stops[i] + 'px').join(' ')

export function TableArt({ node, cell, preview }: { node: CanvasNode; cell?: string; preview?: CanvasNode }) {
  const { layout, cells, style } = useMemo(() => tableDrawing(node), [node])
  const table = preview ?? node
  const grid = preview ? tableLayout(preview) : layout
  const range = useMemo(() => cell ? tableSelection(node, cell) : undefined, [node, cell])
  const editing = !!preview
  const contents = useMemo(() => cells.map(({ id, r, c, rowSpan, colSpan, textNode, style, box, fillOpacity }) => {
    const active = range?.ids.has(id)
    const area = cellTextBox(textNode, box)
    const offset = textNode.vertical === 'top' ? 0 : textNode.vertical === 'bottom' ? 1 : .5
    const color = style.fill === 'transparent' && !node.ink && !node.cellStyles?.[id]?.ink ? 'var(--wb-ink)' : style.ink
    return <div key={id} data-cell={editing ? undefined : id} data-active={active || undefined}
      style={{ ...fontStyle(style), textDecoration: undefined, color, gridArea: (r + 1) + ' / ' + (c + 1) + ' / span ' + rowSpan + ' / span ' + colSpan,
        backgroundColor: style.fill !== 'transparent' && fillOpacity !== undefined
          ? style.fill + Math.round(fillOpacity * 255).toString(16).padStart(2, '0') : style.fill }}>
      <span style={{ width: area.width, maxHeight: area.height,
        transform: 'rotate(' + (textNode.textAngle ?? 0) + 'deg) translate(-50%,' + (offset - .5) * area.height + 'px) translateY(-' + offset * 100 + '%)' }}>
        <RichText node={textNode} />
      </span>
    </div>
  }), [cells, range, editing, node])
  return <>
    {node.tableTitle && <div data-table-title="" title={node.tableTitle}>{node.tableTitle}</div>}
    <div className="wb-table" style={{ gridTemplateColumns: gridTracks(grid.x), gridTemplateRows: gridTracks(grid.y) }}>
      {contents}
    </div>
    <svg className="wb-vector" width={table.width} height={table.height} fill="none"
      stroke={style.color} strokeOpacity={table.strokeOpacity} strokeWidth={style.stroke} strokeDasharray={dashPattern(style).join(' ') || undefined}
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={nodePath(table)} />
      <path d={tablePath(table, grid)} />
      {range && cells.map(({ id, box }) => range.ids.has(id) && <rect key={id} {...box} stroke="#3370ff"
        strokeWidth={1.5} strokeDasharray="none" fill="#3370ff06" vectorEffect="non-scaling-stroke" />)}
    </svg>
  </>
}

type PrintImages = ReadonlyMap<string, ReactElement>

function MindPicture({ node, asset, printImages }: { node: CanvasNode; asset?: Attachment; printImages?: PrintImages }) {
  const media = node.mindMedia!
  const area = mediaArea(node)
  const item = media.kind === 'icon' && materialByKey(media.symbol)
  return <div className="wb-mind-media" data-mind-media={media.kind}
    style={{ ...position(area), transform: media.flipX || media.flipY ? 'scale(' + (media.flipX ? -1 : 1) + ',' + (media.flipY ? -1 : 1) + ')' : undefined }}>
    {media.kind === 'icon' ? item ? <MaterialArt material={item.key} title={item.name} color={media.color} />
      : <Marker symbol={media.symbol} /> : printImages?.get(node.id) ??
      <Asset node={{ id: node.id, type: 'file', file: media.file, ...area }} key={asset?.id} file={asset} printing={!!printImages} />}
  </div>
}

export function FigurePath({ node, fill }: { node: CanvasNode; fill: string }) {
  const shape = node.adjust && figureContour(node)
  if (!shape?.facets || fill === 'transparent') return <path d={shape?.path ?? nodePath(node)} />
  return <>
    <path d={shape.path} stroke="none" />
    {shape.facets.map(({ path, opacity }) => <path key={path} d={path} stroke="none" fill="#000"
      fillOpacity={opacity * (node.fillOpacity ?? 1)} />)}
    <path d={shape.path} fill="none" />
  </>
}

const Element = memo(function Element({ node, asset, selected, cell, printImages }: {
  node: CanvasNode; asset?: Attachment; selected: boolean; cell?: string; printImages?: PrintImages
}) {
  const { width: w, height: h } = node
  const shape = displayShape(node)
  const style = nodeStyle(node)
  const { color, stroke, fill, opacity } = style
  const text = nodeText(node)
  return <div data-node={node.id} data-swimlane={node.swimlane} data-kind={node.type === 'file' ? 'file' : shape ?? 'text'} className="wb-node"
    title={node.replies?.length ? text : undefined} data-unfilled={fill === 'transparent' && !node.ink || undefined}
    data-picked={selected || undefined} data-locked={node.locked || undefined}
    style={{ ...position(node), opacity, transform: nodeTransform(node) }}>
    {node.type === 'file' ? printImages?.get(node.id) ?? <Asset key={asset?.id + ':' + asset?.mtime} node={node} file={asset} printing={!!printImages} />
      : shape === 'emoji' && node.material ? <MaterialArt material={node.material} color={node.color} title={node.text} />
      : shape === 'emoji' && isProjectSymbol(text) ? <Marker symbol={text} />
      : shape === 'table' ? <TableArt node={node} cell={cell} /> : <>
      <svg className="wb-vector" width={w} height={h} fill={fill} fillOpacity={node.fillOpacity} stroke={color} strokeOpacity={node.strokeOpacity} strokeWidth={stroke}
        strokeDasharray={dashPattern(style).join(' ') || undefined} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <FigurePath node={node} fill={fill} />
      </svg>
      {isSection(node) ? <FrameTitle node={node} /> : shape !== 'pen' && <div className="wb-text-area" style={{
        ...position(textRegion(node)), ...fontStyle(style), textDecoration: 'none',
        transform: node.textAngle ? 'rotate(' + node.textAngle + 'deg)' : undefined,
        alignItems: shape !== 'frame' ? alignment(node) : undefined }}>
        <span className="wb-node-text" data-empty-topic={shape === 'mind' && !text && node.description === undefined || undefined}
          data-empty-figure={selected && !node.locked && !text && (isFigure(shape) || shape === 'sticky') || undefined}
          data-described={node.description !== undefined || undefined} style={{ padding: 0 }}><RichText node={node} /></span>
      </div>}
      {node.mindMedia && <MindPicture {...{ node, asset, printImages }} />}
      {node.signature && <small className="wb-signature" title={node.signature}>
        <BoardIcon name="signature" /><span>{node.signature}</span>
      </small>}
    </>}
  </div>
})

const Line = memo(function Line({ edge, from, to, selected, route }: {
  edge: CanvasEdge; from: CanvasNode; to: CanvasNode; selected: boolean; route?: ReturnType<typeof edgeGeometry>
}) {
  const style = edgeStyle(edge)
  const color = style.color
  const { path, points, label, labelAngle } = route ?? edgeGeometry(edge, from, to)
  const text = edge.label?.replace(/\r\n?/g, '\n')
  return <>
    <svg className="wb-line" data-edge={edge.id} width="1" height="1" aria-hidden="true" style={{ opacity: style.opacity }}>
      {selected && <path d={path} fill="none" stroke="#3370FF" strokeWidth={style.stroke + 5} strokeOpacity="0.17"
        strokeLinejoin="round" strokeLinecap="round" />}
      <path d={path} fill="none" stroke={color} strokeWidth={style.stroke} strokeLinejoin="round" strokeLinecap="round"
        strokeDasharray={dashPattern(style).join(' ') || undefined} />
      {edgeTips(edge, points).map(({ x, y, path, angle, scale, width, filled }, i) => <path key={i} d={path}
        fill={filled ? color : 'none'} stroke={filled ? 'none' : color} strokeWidth={width}
        strokeLinejoin="round" strokeLinecap="round" pointerEvents="visiblePainted"
        transform={'translate(' + x + ' ' + y + ') rotate(' + angle * 180 / Math.PI + ') scale(' + scale + ')'} />)}
      <path className="wb-line-hit" d={path} fill="none" stroke="transparent" strokeWidth="14" vectorEffect="non-scaling-stroke" />
    </svg>
    {text && <span data-edge={edge.id} data-picked={selected || undefined} data-caption-href={style.href} className="wb-line-label" style={{ ...fontStyle(style),
      paddingBlock: captionPadding.y, paddingInline: captionPadding.x,
      textDecoration: edge.runs?.length ? undefined : fontStyle(style).textDecoration,
      transform: labelAngle ? 'translate(-50%, -50%) rotate(' + labelAngle + 'deg)' : undefined,
      left: label.x, top: label.y, background: style.fill, opacity: style.opacity }}>
      {edge.runs?.length ? <RichText node={captionText(edge)} /> : text}{text.endsWith('\n') && <br />}</span>}
  </>
})

// 视口平移和缩放由外层变换完成，画板内容没有变化时复用整棵图形树。
export const BoardArt = memo(function BoardArt({ doc, assets, selection, cell, edgePreview, printImages }: {
  doc: CanvasDocument; assets: Map<string, Attachment>; selection: string[]; cell?: string; edgePreview?: CanvasEdge
  printImages?: PrintImages
}) {
  const chosen = new Set(selection)
  const byId = useMemo(() => new Map(doc.nodes.map(n => [n.id, n])), [doc.nodes])
  const edges = useMemo(() => edgePreview
    ? doc.edges.map(e => e.id === edgePreview.id ? edgePreview : e) : doc.edges, [doc.edges, edgePreview])
  const paths = useMemo(() => routeCache(), [])
  const routes = useMemo(() => paths(edges, byId), [edges, byId, paths])
  const element = (n: CanvasNode) => <Element key={n.id} node={n} selected={chosen.has(n.id)} cell={selection.length === 1 && selection[0] === n.id ? cell : undefined}
    asset={n.type === 'file' ? assets.get(n.file) : n.mindMedia?.kind === 'image' ? assets.get(n.mindMedia.file) : undefined} printImages={printImages} />
  return <>
    {doc.nodes.filter(n => n.shape === 'frame' || n.swimlane).map(element)}
    {edges.map(e => {
      const from = byId.get(e.fromNode), to = byId.get(e.toNode)
      return from && to && <Line key={e.id} edge={e} from={from} to={to} route={routes?.get(e.id)}
        selected={chosen.has(e.id)} />
    })}
    {doc.nodes.filter(n => n.shape !== 'frame' && n.shape !== 'anchor' && !n.swimlane).map(element)}
  </>
})
