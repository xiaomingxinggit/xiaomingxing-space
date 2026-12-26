const paths: Record<string, string> = {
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
  projects: 'M4 5h6l2 2h8q1.5 0 1.5 1.5v10Q21.5 20 20 20H4q-1.5 0-1.5-1.5V6.5Q2.5 5 4 5ZM3 10h18',
  bookmarks: 'M7 3h10q2 0 2 2v16l-7-4.5L5 21V5q0-2 2-2Z',
  vault: 'm2 8 10-5 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  edit: 'M12 4H6q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-6M16.5 5.5l2 2M10 12l8-8a1.7 1.7 0 1 1 2.5 2.5l-8 8-3.5 1z',
  corner: 'M20 5v8q0 2-2 2H4m5-5-5 5 5 5',
  rocket: 'M9 15l-3-3Q12 2 21 3q.5 9-9 15zM8 9l-3 .2L2.5 13l4 1M15 16l-.2 3L11 21.5l-1-4M6.5 17.5 4 20M17 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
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

export function Icon({ name, className }: { name: string, className?: string }) {
  return (
    <svg className={className ? `ico ${className}` : 'ico'} viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
