import { useLayoutEffect, useMemo, useReducer } from 'react'
import type { CanvasDocument } from '../../shared/board-types'
import type { Project } from '../../shared/projects'
import { useUnsaved, type Refresh } from '../useVault'
import { createBoardFile } from './boardAutosave'

export function useBoardFile(project: Project, token: string, disabled: boolean, refresh: Refresh,
  notify: (message: string) => void, onLoad: (doc: CanvasDocument) => void) {
  const [, changed] = useReducer(n => n + 1, 0)
  const { path, version: homeVersion } = project.home
  const access = { token, homeVersion, refresh, notify, onLoad,
    disabled: disabled || !project.dir || project.closed || project.home.readOnly }
  const file = useMemo(() => createBoardFile(path, access, changed), [path])
  useLayoutEffect(() => { file.configure(access) })
  useLayoutEffect(() => {
    void file.load()
    const changed = () => {
      if (document.visibilityState === 'hidden') void file.background()
    }
    document.addEventListener('visibilitychange', changed)
    return () => {
      document.removeEventListener('visibilitychange', changed)
      file.close()
    }
  }, [file])
  const snapshot = file.snapshot()
  useUnsaved(snapshot.dirty || snapshot.saving)
  return snapshot
}
