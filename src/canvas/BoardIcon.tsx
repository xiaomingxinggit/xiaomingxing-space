const strokes = {
  close: 'm5 5 14 14M19 5 5 19',
  shapes: 'M5 5h14a2.4 2.4 0 0 1 2.4 2.4v10A2.4 2.4 0 0 1 19 20H5a2.4 2.4 0 0 1-2.4-2.4v-10A2.4 2.4 0 0 1 5 5Z',
  text: 'M4 6V3.5h16V6M12 4v16m-4 0h8',
  signature: 'M15 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0M11.5 19H3q0-5 8-5m3 3.5 5.5-5.5 2 2-5.5 5.5-3 .9z',
  sticky: 'M5 3h14q2 0 2 2v10l-6 6H5q-2 0-2-2V5q0-2 2-2Zm10 18v-4q0-2 2-2h4',
  arrow: 'M2.5 20.5h4q2.5 0 2.5-2.5v-6q0-3 3-3h9m-4.6-4.6L21 9l-4.6 4.6',
  frame: 'M3 3h10v7H3zM8 14v3q0 2 2 2h10q1 0 1-1V7q0-1-1-1h-3',
  table: 'M4 3.5h16q1 0 1 1v15q0 1-1 1H4q-1 0-1-1v-15q0-1 1-1ZM9 4v16m6-16v16M3 12h18',
  pen: 'm3 16 1-4 10-10a2 2 0 0 1 3 3L7 15Zm9-12 3 3M2.5 19q12-5 8.5 0t4.5 1T21 22',
  mind: 'M7 3h-.5Q4 3 4 6v3q0 3-2.5 3Q4 12 4 15v3q0 3 3 3m4-18h10M11 12h10M11 21h10',
  emoji: 'M10 21a9.4 9.4 0 1 1 11-10M8.5 9.5v.6m6-.6v.6M8 14a4 4 0 0 0 4.5 1.6M18.5 15v7m-3.5-3.5h7',
  image: 'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM3 17l5-5 3 3 5-6 5 6M8 7a1 1 0 1 0 .1 0',
  attach: 'm8 12 7.5-7.5a3.6 3.6 0 0 1 5.1 5.1L10.5 19.7a5.4 5.4 0 1 1-7.6-7.6l10-10m4.4 5.6-9.2 9.2a1.7 1.7 0 0 1-2.4-2.4L8 12',
  share: 'm10 14 4-4m-3-3 3-3a4 4 0 1 1 6 6l-3.2 3.2m-3.8 3.8-3 3a4.24 4.24 0 0 1-6-6l3-3',
  edit: 'm5 17 1-4L16 3l3 3L9 16Zm9-12 3 3M3 21h18',
  down: 'm6 9 6 6 6-6',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm6 14 5 5',
  undo: 'm7 4-4.5 5L7 14M3 9h11q6 0 6 6t-6 6h-3',
  redo: 'm17 4 4.5 5-4.5 5m4-5H10q-6 0-6 6t6 6h3',
  hand: 'M7 13V5a1.5 1.5 0 1 1 3 0v5M10 6V3a1.5 1.5 0 1 1 3 0v7m0-5a1.5 1.5 0 1 1 3 0v6m0-4a1.5 1.5 0 1 1 3 0v7c0 5-2 8-6 8-4 0-5-1-7-4l-4-6c-1-2 1-4 3-2l2 3',
  minus: 'M4 12h16',
  addContent: 'M2.5 12a9.5 9.5 0 1 0 19 0 9.5 9.5 0 1 0-19 0M8 12h8M12 8v8',
  describe: 'M3 5h14M3 11h10M3 17h7m4 3 .5-4 6-9 2 1.4-6 9Z',
  plus: 'M4 12h16M12 4v16',
  help: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM9.5 9q.5-2 2.5-2c3.3 0 3.3 3 1.5 4.2Q12 12 12 13.7m0 3h.01',
  eye: 'M2 12Q6 4.5 12 4.5T22 12q-4 7.5-10 7.5T2 12Zm13.5 0a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  select: 'M3 3l17 8-7 2-2 7L3 3Z',
  fullSize: 'M4 14v6h6m-6 0 6-6M14 4h6v6m0-6-6 6',
  fit: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 9h8v6H8z',
  lock: 'M5 10H19v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  save: 'M3 3h14l4 4v14H3zM8 3v6h8V3M7 21v-7h10v7',
  duplicate: 'M9 9h12v12H9zM5 16H3V3h13v2',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  front: 'M8 8h13v13H8zM3 15V3h12m-3 11.5h5M14.5 12v5',
  check: 'm4 12 5 5L20 6',
  file: 'M5 3h9l5 5v13H5zM14 3v5h5M9 13h6m-6 4h5',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  reload: 'M20 10a8 8 0 1 0-1 7m1-13v6h-6',
  bold: 'M7 4h6a4 4 0 1 1 0 8H7zm0 8h7a4 4 0 1 1 0 8H7z',
  align: 'M4 5h16M4 10h10M4 15h16M4 20h10',
  alignCenter: 'M4 5h16M7 10h10M4 15h16M7 20h10',
  alignRight: 'M4 5h16M10 10h10M4 15h16M10 20h10',
  italic: 'M10 4h10M4 20h10M15 4 9 20',
  underline: 'M6 3v7a6 6 0 0 0 12 0V3M4 21h16',
  strike: 'M18 7q-1-4-6-4C6 3 4 8 10 10m4 3c7 2 4 8-2 8q-5 0-6-4M3 12h18',
  group: 'M3 3h4v4H3zM17 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4zM7 5h10M7 19h10M5 7v10M19 7v10M9 9h6v6H9z',
  ungroup: 'M3 3h11v6H9v5H3zM10 15h5v-5h6v11H10z',
  unlock: 'M5 10H19v11H5zM8 10V7a4 4 0 0 1 8 0',
  paste: 'M9 3h6v4H9zM9 5H5v16h14V5h-4M9 12h6m-6 4h4',
  cut: 'M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 8l12 12M9 16 21 4',
  back: 'M9 9h12v12H9zM5 16H3V3h13v2M12 14h6M12 17h6',
  grid: 'M8 3v18M16 3v18M3 8h18M3 16h18',
  quick: 'M3 5h9v9H3zM8 18v2h12V8h-3M17 4h5M19.5 1.5v5',
  precise: 'M3 7V3h4M17 3h4v4M3 17v4h4M17 21h4v-4M3 11v2m18-2v2M11 3h2M11 21h2M8 8h8v8H8z',
  size: 'M4 5h16v14H4zM8 12h8m-6-2-2 2 2 2m4-4 2 2-2 2',
  toolbar: 'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM9 3v18M6 7h.1M6 11h.1',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  right: 'm9 6 6 6-6 6',
  up: 'm6 15 6-6 6 6',
  marker: 'm3 13 10-10 8 8-10 10-8-8ZM7 2l7 7M4 13h14M21 18q-4 5 0 5 4 0 0-5Z',
  stroke: 'm3 18 1-4 12-12 4 4L8 18Zm10-13 4 4M3 22h18',
  numbered: 'M8 5h13M8 12h13M8 19h13M3 4l1-1v4M2.5 11q1.5-2 2.5 0l-2.4 3H5M2.5 17H5l-1.7 1.6Q7 19 3 21',
  quote: 'M10 6Q4 8 4 15v2h5v-5H4.7M21 6q-6 2-6 9v2h5v-5h-4.3',
  paragraph: 'M2 20 8 4l6 16M4 15h8M14 5h8M16 10h6M18 15h4M20 20h2',
  top: 'M3 4h18M5 9h14M5 13h8',
  middle: 'M3 3h18M5 10h14M5 14h8M3 21h18',
  bottom: 'M5 10h14M5 14h8M3 19h18',
  font: 'm4 18 8-15 8 15M7 13h10M3 22h18',
  rotate: 'M5 10a8 8 0 1 1 1 8M5 3v7h7',
  crop: 'M6 2v16h16M2 6h16v16',
  flip: 'M12 2v2m0 4v2m0 4v2m0 4v2M8 6v12H2zM16 6v12h6z',
  opacity: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0ZM12 3v18m4-14v10m3-7v4',
  list: 'M3 5h.3M3 12h.3M3 19h.3M8 5h13M8 12h13M8 19h13',
  swap: 'M3 7h18l-4-4M21 17H3l4 4',
  copyImage: 'M4 15H3V3h12v1M7 7h14v14H7zM7 18l4-5 3 3 3-4 4 4',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h.1',
}
export type SymbolName = keyof typeof strokes | 'board' | 'templates' | 'start' | 'more'
export function BoardIcon({ name }: { name: SymbolName }) {
  return <svg className={'wb-icon wb-icon-' + name} viewBox="0 0 24 24" fill="none" aria-hidden="true"
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={name === 'bold' ? 2.7 : 1.85}>
    {name === 'board' ? <g stroke="#23C719" strokeWidth="2.5">
      <path d="M3 15V5q0-2 2-2h12q2 0 2 2v1M3 21h4" />
      <path d="m10 19 1-4 7-7q1.5-1.5 3 0 1.5 1.5 0 3l-7 7Z" fill="#23C719" strokeWidth="1.4" />
    </g> : name === 'templates' ? <>
      <rect x="10" y="2" width="11" height="12" rx="2" transform="rotate(17 15 8)" stroke="#FFB600" />
      <circle cx="7.7" cy="13.1" r="5.8" stroke="#577BFF" fill="white" />
      <path d="M16 11 10 21h12Z" stroke="#FF6767" fill="white" />
    </> : name === 'start' ? <g stroke="none">
      <rect width="12" height="14" x="9" y="2" rx="2" transform="rotate(15 15 9)" fill="#FFB600" />
      <circle cx="7" cy="13" r="6.6" fill="#536DFE" />
      <path d="m16 9-7 12h14Z" fill="#FF555B" stroke="#FFF" strokeWidth=".7" />
    </g> : name === 'more' ? <path d="M4.5 12h.1m7.4 0h.1m7.4 0h.1" strokeWidth="4" /> : <path d={strokes[name]} />}
  </svg>
}
