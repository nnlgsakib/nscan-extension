const vscode = require('vscode')
const cp = require('child_process')
const fs = require('fs')
const net = require('net')
const { LanguageClient } = require('vscode-languageclient/node')

let client
let serverProcess

function checkNscan(bin) {
  const res = cp.spawnSync(bin, ['--help'], { encoding: 'utf8' })
  return res.status === 0
}

async function startServer(port) {
  async function ensureServerPath() {
    const cfg = vscode.workspace.getConfiguration('nscan')
    const configuredPath = cfg.get('serverPath', '')
    if (configuredPath && configuredPath.trim().length > 0 && fs.existsSync(configuredPath) && checkNscan(configuredPath)) return configuredPath
    if (checkNscan('nscan')) return 'nscan'
    const input = await vscode.window.showInputBox({ title: 'Enter nscan executable path', placeHolder: process.platform === 'win32' ? 'C:\\path\\to\\nscan.exe' : '/usr/local/bin/nscan' })
    if (input && input.trim().length > 0 && fs.existsSync(input) && checkNscan(input)) {
      await cfg.update('serverPath', input, vscode.ConfigurationTarget.Global)
      return input
    }
    throw new Error('nscan executable path not provided or invalid')
  }
  const bin = await ensureServerPath()
  serverProcess = cp.spawn(bin, ['--lsp', '--port', String(port)], { stdio: 'pipe', windowsHide: true })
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