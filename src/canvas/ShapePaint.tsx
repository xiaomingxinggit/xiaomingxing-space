import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { CanvasNode, Point } from '../../shared/board-types'
import type { StylePatch } from './boardShortcuts'
import { BoardIcon } from './BoardIcon'
import { AtPoint } from './BoardMenus'
import { CustomColor } from './CustomColor'
import { borderColor, borders, paints, stickies } from './figurePaint'
import { nodeStyle } from './drawing'
import './shapePaint.css'

export type PaintPreview = { id: string; patch: StylePatch }
type Props = {
  node: CanvasNode; mode: 'fill' | 'border'; patch: (value: StylePatch) => void
  change: (value: StylePatch) => void; preview?: (value?: PaintPreview) => void
}

function BorderOptions({ node, patch }: Pick<Props, 'node' | 'patch'>) {
  const style = nodeStyle(node)
  const image = node.type === 'file'
  return <>
    <div>边框样式</div>
    <div className="wb-border-row">
      <button aria-label="无边框" title="无边框" aria-pressed={!style.stroke} onClick={() => patch({ stroke: 0 })}>
        <svg width="18" height="18"><circle cx="9" cy="9" r="7.5" /><path d="M4 4l10 10" /></svg>
      </button>
      {(['solid', 'dashed', 'dotted'] as const).map((dash, i) => {
        const name = ['实线', '虚线', '点线'][i]
        return <button key={dash} aria-label={name} title={name} aria-pressed={style.dash === dash && !!style.stroke}
          onClick={() => patch({ dash, stroke: style.stroke || 2 })}>
          <svg width="20" height="12"><path d="M2 6H18" strokeWidth="2" strokeLinecap="round"
            strokeDasharray={['none', '3 4', '0 5'][i]} /></svg>
        </button>
      })}
    </div>
    <div className="wb-border-row">
      {[1, 2, 4, 6].map((stroke, i) => <button key={stroke} disabled={image && !style.stroke} aria-label={stroke + ' 像素'}
        title={stroke + ' 像素'} aria-pressed={style.stroke === stroke} onClick={() => patch({ stroke })}>
        <span style={{ width: 6 + 2 * i, height: 6 + 2 * i }} />
      </button>)}
    </div>
    <hr />
  </>
}

const recentColors = 'space.board.customColors.v1'
function readColors(): string[] {
  try {
    const colors: unknown = JSON.parse(localStorage.getItem(recentColors) ?? '[]')
    if (Array.isArray(colors)) {
      return [...new Set(colors.filter(v => typeof v === 'string' && /^#[0-9A-F]{6}$/.test(v)))].slice(0, 5)
    }
  } catch { /* 浏览器禁用本机偏好时仍可调色。 */ }
  return []
}

export function ShapePaint({ node, mode, patch, change, preview }: Props) {
  const [custom, setCustom] = useState<Point>()
  const [sliding, setSliding] = useState<number>()
  const [recent, setRecent] = useState(readColors)
  const drag = useRef(false)
  const style = nodeStyle(node)
  const sticky = node.shape === 'sticky'
  const border = mode === 'border'
  const image = node.type === 'file'
  const disabled = image && !style.stroke
  const color = image ? node.color ?? '#1F2329' : border ? style.color : style.fill
  const material = !!node.material
  const field = material ? 'opacity' : border ? 'strokeOpacity' : 'fillOpacity'
  const alpha = sliding ?? node[field] ?? 1
  const options = material ? borders.filter(([, v]) => v !== 'auto') : sticky ? stickies : border ? borders : paints
  useLayoutEffect(() => () => preview?.(), [preview])
  function choose(value: string, opacity?: number): StylePatch {
    const transparency = opacity === undefined ? {} : { [field]: opacity }
    if (material) return { color: value, ...transparency }
    if (border) return { color: value === 'auto' ? image ? '#1F2329' : borderColor(style.fill) : value, autoBorder: value === 'auto',
      stroke: style.stroke || 2, ...transparency }
    return { fill: value, ...(node.autoBorder && { color: borderColor(value) }), ...transparency }
  }
  function remember(value: string) {
    if (options.some(([, v]) => v === value)) return
    const next = [value, ...recent.filter(x => x !== value)].slice(0, 5)
    setRecent(next)
    try { localStorage.setItem(recentColors, JSON.stringify(next)) } catch { /* 可继续使用当前的色板。 */ }
  }
  function open(el: HTMLButtonElement) {
    if (custom) { setCustom(undefined); preview?.(); return }
    const r = el.closest('.wb-paint')!.getBoundingClientRect()
    const x = r.left > 242 ? r.left - 238 : r.right + 18
    setCustom({ x: x + 230 > innerWidth ? (innerWidth - 220) / 2 : x, y: r.top - 12 })
  }
  function swatch(name: string, value: string) {
    const isAuto = value === 'auto'
    const transparent = value === 'transparent'
    const title = sticky ? name + '色' : name
    const active = border && node.autoBorder ? isAuto : value === color || value === color.toUpperCase()
    return <button key={value} disabled={disabled} aria-label={title} title={title} aria-pressed={active}
      className={transparent ? 'wb-transparent' : undefined} style={{ backgroundColor: isAuto ? undefined : value }}
      onPointerEnter={e => { if (!disabled && e.pointerType === 'mouse' && !custom) preview?.({ id: node.id, patch: choose(value) }) }}
      onPointerLeave={() => preview?.()} onClick={() => { preview?.(); patch(choose(value)) }}>
      {isAuto && <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
        <path d="M8 4q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6M15 1q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3M15 12q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3" />
      </svg>}
    </button>
  }
  return <div className="wb-paint" data-mode={sticky ? 'sticky' : mode}>
    {border && (material ? <div>边框样式</div> : <BorderOptions node={node} patch={image ? change : patch} />)}
    {sticky && <div>填充</div>}
    <div className="wb-paint-swatches">
      {options.map(([name, value]) => swatch(name, value))}
      {!sticky && recent.filter(v => !options.some(([, color]) => color === v)).map(value => swatch(value, value))}
      {!sticky && <button disabled={disabled} title="自定义颜色" className="wb-new-color" aria-label="自定义颜色"
        aria-expanded={!!custom} onClick={e => open(e.currentTarget)}><BoardIcon name="plus" /></button>}
    </div>
    {!sticky && <label>
      <span>不透明度<output>{Math.round(alpha * 100)}%</output></span>
      <input disabled={disabled} aria-label={material ? '素材不透明度' : border ? '边框不透明度' : '填充不透明度'} type="range" min={0} max={100}
        value={Math.round(alpha * 100)} style={{ '--alpha': Math.round(alpha * 100) + '%' } as CSSProperties}
        onPointerDown={() => { drag.current = true }}
        onChange={e => {
          const n = e.target.valueAsNumber / 100
          if (!drag.current) { change({ [field]: n }); return }
          setSliding(n)
          preview?.({ id: node.id, patch: { [field]: n } })
        }} onPointerUp={e => {
          if (!drag.current) return
          drag.current = false
          setSliding(undefined)
          preview?.()
          const n = e.currentTarget.valueAsNumber / 100
          if ((node[field] ?? 1) !== n) change({ [field]: n })
        }} onPointerCancel={() => { drag.current = false; setSliding(undefined); preview?.() }} />
    </label>}
    {custom && <AtPoint name="自定义颜色" className="wb-paint-picker" point={custom}>
      <CustomColor value={color === 'transparent' ? '#FFFFFF' : color} opacity={alpha}
        onReset={() => preview?.()}
        onPreview={(hex, opacity) => preview?.({ id: node.id, patch: choose(hex, opacity) })}
        onApply={(hex, opacity) => {
          preview?.()
          remember(hex)
          change(choose(hex, opacity))
        }}
        onCancel={() => { preview?.(); setCustom(undefined) }} />
    </AtPoint>}
  </div>
}
