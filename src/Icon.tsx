const paths: Record<string, string> = {
  settings: 'M10 2h4l.6 2.6 2.1 1.2 2.5-.7 2 3.5-1.9 1.8v3.1l1.9 1.9-2 3.4-2.6-.7-2 1.2L14 22h-4l-.6-2.7-2.1-1.2-2.5.7-2-3.5 1.9-1.8v-3L2.8 8.6l2-3.5 2.6.7 2-1.2ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  apps: 'M5 3h4q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 2-1ZM4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1Zm11 0h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1v-5q0-1 1-1ZM17 2l5 5-5 5-5-5Z',
  flag: 'M5 21V4m0 1c5-6 9 4 15-1v10c-6 5-10-5-15 1',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.01',
  infinity: 'M12 12C9 8 8 7 6.5 7a5 5 0 0 0 0 10C8 17 9 16 12 12S16 7 17.5 7a5 5 0 0 1 0 10C16 17 15 16 12 12Z',
  attachments: 'm20 11-8.8 8.8a6 6 0 0 1-8.5-8.5l9-9a4 4 0 1 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L14 6.8',
  upload: 'M12 16V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  image: 'M5 4h14a2 2 0 0 1 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 17l5-5 4 4 4-5 5 5M9.5 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  video: 'M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM10 9l5 3-5 3Z',
  audio: 'M9 17V6l11-3v11M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  archive: 'M3 4h18v5H3zM5 9v11h14V9m-9 4h4',
  trash: 'M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7',
  left: 'm15 6-6 6 6 6',
  copy: 'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2Zm-6 7V5q0-2 2-2h9',
  folderOpen: 'M3 18V6a2 2 0 0 1 2-2h5l2 2h6a2 2 0 0 1 2 2v2M3 19l2.4-8a1.4 1.4 0 0 1 1.3-1h14.1a1 1 0 0 1 1 1.3l-2 7A2.3 2.3 0 0 1 17.6 20H4a1 1 0 0 1-1-1',
  fold: 'M4 4h16M4 20h16M8 8l4 3 4-3M8 16l4-3 4 3',
  sort: 'M7 20V4M3 8l4-4 4 4M17 4v16m-4-4 4 4 4-4',
  chart: 'M4 3v17h17M9 15V9m5 6V5m5 10v-4',
  board: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16m6-16v16M6 8v3m6-3v6m6-6v1',
  list: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  filter: 'M3 6h18M6 12h12M9 18h6',
  home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  grid: 'M3 4q0-1 1-1h6v7H3z M14 3h6q1 0 1 1v6h-7z M3 14h7v7H4q-1 0-1-1z M14 14h7v6q0 1-1 1h-6z',
  panel: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M9 4v16',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  refresh: 'M20.5 9a8.8 8.8 0 0 0-16.8.5M20.5 4v5h-5M3.5 15a8.8 8.8 0 0 0 16.8-.5M3.5 20v-5h5',
  plus: 'M5 12h14M12 5v14',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  chevrons: 'm8 9 4-4 4 4m-8 6 4 4 4-4',
  moon: 'M21 13.5A9 9 0 0 1 10.5 3 9 9 0 1 0 21 13.5z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  play: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 8.5l5.5 3.5-5.5 3.5z',
  tasks: 'M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6q0-2 2-2h10M9 10l3.5 3.5L21 5',
  check: 'm5 12 4.5 4.5L19 7',
  close: 'm6 6 12 12M6 18 18 6',
  daily: 'M5 5h14a2 2 0 0 1 2 2v12q0 2-2 2H5q-2 0-2-2V7a2 2 0 0 1 2-2M7 3v4M17 3v4M3 10h18M8 15h3',
  notes: 'M6 3h11q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM8 3v18M11 8h5M11 12h3',
  file: 'M6 3h8l5 5v11q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM13 3v6h6M8 13h7M8 17h5',
  folder: 'M4 5h6l2 2h8q1.5 0 1.5 1.5v10Q21.5 20 20 20H4q-1.5 0-1.5-1.5V6.5Q2.5 5 4 5ZM3 10h18',
  projects: 'M4.5 6Q10-1 15.5 4.5l2.7 2.7v1.7h1.7L22 11l-4.6 4.6-2.1-2.1v-1.7h-1.7L9.5 7.7Q7.8 6 4.5 6ZM10.2 8.4l-7.5 8.7a2.4 2.4 0 0 0 3.4 3.4l7.3-8.9',
  bookmarks: 'M7 3h10q2 0 2 2v16l-7-4.5L5 21V5q0-2 2-2Z',
  vault: 'm2 8 10-5 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  edit: 'M12 4H6q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-6M16.5 5.5l2 2M10 12l8-8a1.7 1.7 0 1 1 2.5 2.5l-8 8-3.5 1z',
  corner: 'M20 5v8q0 2-2 2H4m5-5-5 5 5 5',
  book: 'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14',
  camera: 'M4 7h4l2-3h4l2 3h4q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  recent: 'M3 10a9 9 0 1 1 2 8M3 5v5h5m4-3v5l3 2',
  inbox: 'M2 14 6 5h12l4 9v6H2zM2 14h6l1.5 3h5l1.5-3h6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
}

export function IconPath({ name }: { name: string }) {
  return <path d={paths[name]} />
}

export function Icon({ name, className }: { name: string, className?: string }) {
  return (
    <svg className={className ? `ico ${className}` : 'ico'} viewBox="0 0 24 24" aria-hidden="true">
      <IconPath name={name} />
    </svg>
  )
}
