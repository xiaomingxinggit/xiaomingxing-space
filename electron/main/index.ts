import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'node:path'
import { GET_VERSION } from '../../shared/desktop'
import { isAppPage } from './navigation'

const devUrl = !app.isPackaged && process.env.VITE_DEV_SERVER_URL
const entry = devUrl || new URL('../../dist/index.html', import.meta.url).href
let mainWindow: BrowserWindow | null = null

ipcMain.handle(GET_VERSION, (event) => {
  const frame = event.senderFrame
  if (
    event.sender !== mainWindow?.webContents ||
    !frame || frame !== event.sender.mainFrame ||
    !isAppPage(frame.url, entry)
  ) {
    throw new Error('Untrusted IPC sender')
  }
  return app.getVersion()
})

async function createWindow() {
  const win = new BrowserWindow({
    width: 960,
    height: 660,
    minWidth: 480,
    minHeight: 360,
    autoHideMenuBar: true,
    backgroundColor: '#f8f8f5',
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })
  mainWindow = win
  win.on('closed', () => {
    mainWindow = null
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => {
    if (!isAppPage(event.url, entry)) event.preventDefault()
  })
  await win.loadURL(entry)
}

app.whenReady().then(async () => {
  await createWindow()
  app.on('activate', () => {
    if (!mainWindow) void createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
