const vscode = require('vscode')
const cp = require('child_process')
const fs = require('fs')
const path = require('path')
const net = require('net')
const { LanguageClient } = require('vscode-languageclient/node')

let client
let serverProcess

function findServerExe(root) {
  const debugExe = path.join(root, 'target', 'debug', process.platform === 'win32' ? 'nscan.exe' : 'nscan')
  const releaseExe = path.join(root, 'target', 'release', process.platform === 'win32' ? 'nscan.exe' : 'nscan')
  if (fs.existsSync(debugExe)) return debugExe
  if (fs.existsSync(releaseExe)) return releaseExe
  return null
}

async function startServer(port) {
  const folders = vscode.workspace.workspaceFolders
  const root = folders && folders.length ? folders[0].uri.fsPath : process.cwd()
  async function ensureServerPath() {
    const cfg = vscode.workspace.getConfiguration('nscan')
    const configuredPath = cfg.get('serverPath', '')
    if (configuredPath && configuredPath.trim().length > 0 && fs.existsSync(configuredPath)) return configuredPath
    const exe = findServerExe(root)
    if (exe) return exe
    const picked = await vscode.window.showOpenDialog({ title: 'Select nscan executable', canSelectFiles: true, canSelectFolders: false, canSelectMany: false, filters: process.platform === 'win32' ? { Executable: ['exe'] } : undefined })
    if (picked && picked.length > 0) {
      const p = picked[0].fsPath
      await cfg.update('serverPath', p, vscode.ConfigurationTarget.Global)
      return p
    }
    throw new Error('nscan executable path not provided')
  }
  const bin = await ensureServerPath()
  serverProcess = cp.spawn(bin, ['--lsp', '--port', String(port)], { cwd: root, stdio: 'pipe', windowsHide: true })
  serverProcess.on('error', err => vscode.window.showErrorMessage(`nscan server failed: ${err.message}`))
  serverProcess.stderr.on('data', d => console.error(`[nscan] ${d}`))
  serverProcess.stdout.on('data', d => console.log(`[nscan] ${d}`))
  await new Promise(r => setTimeout(r, 500))
}

async function activate(context) {
  const config = vscode.workspace.getConfiguration('nscan')
  const port = config.get('port', 9257)
  await startServer(port)
  const serverOptions = () => new Promise((resolve, reject) => {
    const socket = net.connect({ port }, () => resolve({ reader: socket, writer: socket }))
    socket.on('error', err => reject(err))
  })
  const clientOptions = {
    documentSelector: [{ scheme: 'file', language: 'nlang' }],
    synchronize: { fileEvents: vscode.workspace.createFileSystemWatcher('**/*.nlang') }
  }
  client = new LanguageClient('nscan', 'Nlang Language Server', serverOptions, clientOptions)
  context.subscriptions.push(client.start())
}

async function deactivate() {
  if (client) await client.stop()
  if (serverProcess) {
    try { serverProcess.kill() } catch (_) {}
    serverProcess = null
  }
}

module.exports = { activate, deactivate }