import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface E2eWorkspace {
  root: string
  userData: string
}

export interface LaunchReaderOptions {
  userData: string
  importPath?: string
  env?: NodeJS.ProcessEnv
  // Keep exact CSS breakpoint sizes on Windows displays with fractional DPI.
  fixedDeviceScale?: boolean
}

export async function createE2eWorkspace(prefix: string): Promise<E2eWorkspace> {
  const root = await mkdtemp(join(tmpdir(), prefix))
  return { root, userData: join(root, 'profile') }
}

export async function launchReader(options: LaunchReaderOptions): Promise<{
  application: ElectronApplication
  page: Page
}> {
  const executablePath = process.env.LLM_READER_E2E_EXECUTABLE
  const hidden = process.env.LLM_READER_E2E_HIDDEN === '1'
  if (hidden && executablePath) throw new Error('Hidden tests only support the local build')
  const entry = hidden ? ['--noerrdialogs', '--user-data-dir=' + options.userData, 'tests/e2e/support/hidden-app.mjs'] : ['.']
  const application = await electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [...(options.fixedDeviceScale ? ['--force-device-scale-factor=1'] : []), ...(executablePath ? [] : entry)],
    env: {
      ...process.env,
      ...options.env,
      LLM_READER_USER_DATA: options.userData,
      LLM_READER_E2E_IMPORT: options.importPath ?? ''
    }
  })
  try {
    // Headless Linux runners may have no OS keyring. Opt in only for disposable
    // test profiles with synthetic credentials; the application never enables this.
    if (process.platform === 'linux' && process.env.LLM_READER_E2E_BASIC_TEXT === '1') {
      await application.evaluate(({ safeStorage }) => {
        if (safeStorage.getSelectedStorageBackend() !== 'basic_text') throw new Error('Expected a test-only basic_text backend')
        safeStorage.setUsePlainTextEncryption(true)
      })
    }
    const page = await application.firstWindow()
    if (hidden && await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()))) {
      throw new Error('The hidden test window was unexpectedly displayed')
    }
    return { application, page }
  } catch (error) {
    // The caller cannot own the process until launchReader returns successfully.
    await disposeReader(application)
    throw error
  }
}

export async function restartReader(
  application: ElectronApplication,
  options: LaunchReaderOptions
): Promise<{ application: ElectronApplication; page: Page }> {
  await application.close()
  return launchReader(options)
}

export async function cleanupE2eWorkspace(
  application: ElectronApplication | undefined,
  root: string
): Promise<void> {
  await disposeReader(application)
  await rm(root, { recursive: true, force: true })
}

async function disposeReader(application: ElectronApplication | undefined): Promise<void> {
  // This profile is being discarded after assertions. Fault-injection tests may
  // leave saves or close acknowledgements blocked, so dispose their windows
  // explicitly. Restarts and close-behavior assertions still use normal close.
  await application?.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) window.destroy()
  }).catch(() => undefined)
  await application?.close().catch(() => undefined)
}
