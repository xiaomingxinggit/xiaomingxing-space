import sheet from './art/iconpark.svg?url'
import { Marker } from './LocalMarkers'
import { materialDrawing } from './materialRaster'

export function MaterialArt({ material, color, title }: { material: string; color?: string; title?: string }) {
  const art = materialDrawing(material, color)
  if (!art) return title ?? null
  if (art.kind === 'marker') return <Marker symbol={art.name} />
  return <svg viewBox="0 0 48 48" width="100%" height="100%" role="img" aria-label={title ?? art.name}
    color={art.kind === 'iconpark' ? art.ink : undefined}>
    {art.kind === 'iconpark' ? <use href={sheet + '#' + art.name} width="48" height="48" />
      : <g strokeLinecap="round" strokeLinejoin="round">
        {art.layers.map(({ d, color, stroke }, i) => <path key={i} d={d} fill={stroke ? 'none' : color}
          stroke={stroke ? color : undefined} strokeWidth={stroke} />)}
      </g>}
  </svg>
}
