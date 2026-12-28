import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  colorAt, colorByKey, colorFromHex, colorHex, editHex, rgbChannels,
  type Color, type ColorControl, type ColorField,
} from './colorModel'
import './customColor.css'

type Props = {
  value: string
  opacity?: number
  onPreview: (hex: string, opacity?: number) => void
  onApply: (hex: string, opacity?: number) => void
  onCancel: () => void
  onReset?: () => void
}

const fields = ['HEX', 'R', 'G', 'B'] as const
const percent = (n: number) => Math.round(n * 100) + '%'

export function CustomColor({ value, opacity, onPreview, onApply, onCancel, onReset }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const pointer = useRef<number | undefined>(undefined)
  const [color, setColor] = useState(() => colorFromHex(value, opacity))
  const [preview, setPreview] = useState<Color>()
  const [draft, setDraft] = useState<{ key: ColorField; text: string }>()
  const input = draft && editHex(colorHex(color), draft.key, draft.text)
  const current = preview ?? (input ? colorFromHex(input, color.opacity, color.hue) : color)
  const hex = colorHex(current)
  const values = [hex.slice(1), ...rgbChannels(hex).map(String)]

  useLayoutEffect(() => { panel.current?.focus({ preventScroll: true }) }, [])
  useLayoutEffect(() => {
    // 保持滑块的连续位置，避免从父组件回显的整数 RGB 反复换算。
    if (pointer.current !== undefined) return
    setColor(last => colorHex(last) === value.toUpperCase() && last.opacity === opacity
      ? last : colorFromHex(value, opacity, last.hue))
  }, [value, opacity])

  function apply(next: Color) {
    setColor(next)
    setPreview(undefined)
    setDraft(undefined)
    onApply(colorHex(next), next.opacity)
  }
  function cancel() {
    pointer.current = undefined
    setPreview(undefined)
    setDraft(undefined)
    onCancel()
  }
  function commitInput() {
    if (input) apply(current)
    else { setDraft(undefined); onReset?.() }
  }
  function slider(control: ColorControl, label: string, x: number, y = .5) {
    const isPanel = control === 'panel'
    const max = control === 'hue' ? 360 : 100
    function position(e: PointerEvent<HTMLDivElement>) {
      const rect = e.currentTarget.getBoundingClientRect()
      return colorAt(current, control, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
    }
    function sample(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerId !== pointer.current) return
      const next = position(e)
      setPreview(next)
      onPreview(colorHex(next), next.opacity)
    }
    function interrupt(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerId === pointer.current) cancel()
    }
    return <div role="slider" data-picker={control} tabIndex={0} ref={isPanel ? panel : undefined}
      aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(x * max)}
      aria-valuetext={isPanel ? '饱和度 ' + percent(x) + '，明度 ' + percent(1 - y)
        : control === 'hue' ? Math.round(current.hue) + '°' : percent(x)}
      aria-description={isPanel ? '左右键调整饱和度，上下键调整明度' : undefined}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || pointer.current !== undefined) return
        const next = colorByKey(current, control, e.key)
        if (!next) return
        e.preventDefault()
        apply(next)
      }}
      onPointerDown={e => {
        if (e.button !== 0 || pointer.current !== undefined) return
        e.preventDefault()
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        pointer.current = e.pointerId
        sample(e)
      }}
      onPointerMove={sample} onPointerCancel={interrupt} onLostPointerCapture={interrupt}
      onPointerUp={e => {
        if (e.pointerId !== pointer.current) return
        pointer.current = undefined
        apply(position(e))
      }}>
      <span aria-hidden="true" style={{ left: x * 100 + '%', top: y * 100 + '%' }} />
    </div>
  }

  return <div className="wb-custom-color" role="group" aria-label="自定义颜色"
    style={{ '--picker-hue': 'hsl(' + current.hue + ' 100% 50%)', '--picker-color': hex } as CSSProperties}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); cancel() }
    }}
    onKeyUp={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
    onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}>
    {slider('panel', '饱和度和明度', current.saturation, 1 - current.brightness)}
    {slider('hue', '色相', current.hue / 360)}
    {current.opacity !== undefined && slider('opacity', '不透明度', current.opacity)}
    <div className="wb-color-fields">
      {fields.map((key, index) => <label key={key}>
        <input type="text" aria-label={key} autoComplete="off" spellCheck={false}
          inputMode={key === 'HEX' ? 'text' : 'numeric'} enterKeyHint="done"
          value={draft?.key === key ? draft.text : values[index]}
          aria-invalid={draft?.key === key && !input}
          onFocus={e => e.currentTarget.select()}
          onChange={e => {
            const text = e.currentTarget.value
            setDraft({ key, text })
            const next = editHex(colorHex(color), key, text)
            if (next) onPreview(next, color.opacity)
            else onReset?.()
          }}
          onBlur={() => { if (draft?.key === key) commitInput() }}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            commitInput()
            e.currentTarget.select()
          }} />
        {key}
      </label>)}
    </div>
  </div>
}
