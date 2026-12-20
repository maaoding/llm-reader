// Playwright-only bootstrap. The app creates all BrowserWindows with show: false.
// Run the real built main process after disabling presentation, not the preload or IPC.
import process from 'node:process'
import { basename, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { app, dialog } from 'electron'

const profile = process.env.LLM_READER_USER_DATA
if (app.isPackaged || process.env.LLM_READER_E2E_HIDDEN !== '1' || !profile ||
    basename(profile) !== 'profile' || resolve(dirname(dirname(profile))) !== resolve(tmpdir()) ||
    process.env.ELECTRON_RENDERER_URL) {
  throw new Error('Hidden tests require a disposable local E2E workspace')
}
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.on('browser-window-created', (_event, win) => {
  for (const key of ['show', 'showInactive', 'focus', 'restore', 'maximize', 'unmaximize', 'setFullScreen']) {
    Object.defineProperty(win, key, { value: () => undefined })
  }
  win.setSkipTaskbar(true)
  win.webContents.setBackgroundThrottling(false)
  win.webContents.on('did-finish-load', () => win.webContents.setBackgroundThrottling(false))
  win.on('show', () => app.exit(1))
})
for (const key of ['showOpenDialog', 'showOpenDialogSync', 'showSaveDialog', 'showSaveDialogSync',
  'showMessageBox', 'showMessageBoxSync', 'showErrorBox', 'showCertificateTrustDialog']) {
  dialog[key] = () => { throw new Error('Unexpected native dialog in a hidden test') }
}
await import('../../../out/main/index.js')
