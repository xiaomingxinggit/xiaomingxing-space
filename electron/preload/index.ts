import { contextBridge, ipcRenderer } from 'electron'
import { GET_VERSION, type DesktopApi } from '../../shared/desktop'

const desktop: DesktopApi = {
  getVersion: () => ipcRenderer.invoke(GET_VERSION),
}

contextBridge.exposeInMainWorld('desktop', desktop)
