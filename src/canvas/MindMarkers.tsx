import type { MindMedia } from '../../shared/board-types'
import { MaterialBrowser } from './MaterialBrowser'
import { iconMedia } from './mindMedia'

const projectPage = { scope: '项目管理', query: '' }

export function MindMarkers({ media, choose, back }: {
  media?: MindMedia; choose: (next: MindMedia) => void; back: () => void
}) {
  return <MaterialBrowser page={projectPage} close={back} replace={item => choose(iconMedia(item, media))} />
}
